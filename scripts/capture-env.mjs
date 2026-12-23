// Capturas deterministas de los entornos de circuito (antes/después con cámaras idénticas).
// Uso: node scripts/capture-env.mjs <carpeta-salida> [calidad=alta] [pistas=0,1,...] [vistas=A,B,C] [vp=desk|mob]
// Cámaras fijas definidas sobre la línea central del trazado (independientes del coche); simulación congelada.
// Render por software (SwiftShader) salvo APEX_GPU=1. No modifica archivos del juego.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const [, , outDir = 'shots-env', q = 'alta', tracksArg = '', viewsArg = 'A,B,C', vpArg = 'desk'] = process.argv;
const TRACKS = tracksArg ? tracksArg.split(',').map(Number) : [...Array(12).keys()];
const VIEWS = viewsArg.split(',');
fs.mkdirSync(outDir, { recursive: true });
const server = await startServer(0, '127.0.0.1');
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const args = process.env.APEX_GPU ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args });
const VP = vpArg === 'mob' ? { width: 852, height: 393 } : { width: 1920, height: 1080 };
const report = [];

try {
  for (const ti of TRACKS) {
    const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 1, hasTouch: vpArg === 'mob', isMobile: vpArg === 'mob' });
    const p = await ctx.newPage();
    const errors = [], failed = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errors.push(m.text()); });
    p.on('requestfailed', r => { if (!/fonts\.g/.test(r.url())) failed.push(r.url()); });
    const t0 = Date.now();
    await p.goto(`${BASE}?q=${q}&shot=1&dynres=0&auto=race&track=${ti}${vpArg === 'mob' ? '&touch=1' : ''}`);
    await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 300000, polling: 300 });
    const loadMs = Date.now() - t0;
    await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 40 && g.race.phase === 'intro'; i++) g.sim(.5); window.__freeze = true; });
    await p.addStyleTag({ content: '#hud,#touch,.hud,.touch,#fps{display:none!important}' });
    const id = await p.evaluate(() => window.__game.race.track.def.id);
    for (const v of VIEWS) {
      await p.evaluate((v) => {
        const g = window.__game, t = g.race.track, cam = g.camera, N = t.N;
        const P = (i, lat, dy) => { i = ((i % N) + N) % N; const a = t.pts[i], s = t.side[i]; return [a.x + s.x * lat, a.y + dy, a.z + s.z * lat]; };
        let from, to;
        if (v === 'A') { // a ras de pista en la recta principal, mirando hacia delante
          const i = Math.round(N * .985); from = P(i, -t.half * .35, 2.4); to = P(i + 40, t.half * .1, 1.2);
        } else if (v === 'B') { // vista elevada de un tramo con curva
          let i = Math.round(N * .3), best = 0; for (let k = Math.round(N * .22); k < N * .42; k++) if (Math.abs(t.curv[k]) > best) { best = Math.abs(t.curv[k]); i = k; }
          const s = t.curv[i] > 0 ? -1 : 1; from = P(i - 45, s * (t.half + 45), 24); to = P(i + 10, 0, 0);
        } else if (v === 'D') { // grada de la curva más cerrada, vista desde el interior
          let i = 0, best = 0; for (let k = 0; k < N; k++) { const dd = Math.min(k, N - k) * t.ds; if (dd > 250 && Math.abs(t.curv[k]) > best) { best = Math.abs(t.curv[k]); i = k; } }
          const s = t.curv[i] > 0 ? -1 : 1; from = P(i - 20, -s * (t.half + 1), 7); to = P(i - 5, s * (t.half + 30), 8);
        } else if (v === 'E') { // misma grada desde detrás y arriba
          let i = 0, best = 0; for (let k = 0; k < N; k++) { const dd = Math.min(k, N - k) * t.ds; if (dd > 250 && Math.abs(t.curv[k]) > best) { best = Math.abs(t.curv[k]); i = k; } }
          const s = t.curv[i] > 0 ? -1 : 1; from = P(i - 60, s * (t.half + 90), 40); to = P(i - 5, s * (t.half + 25), 5);
        } else { // detalle: piano, escapatoria y hierba en el exterior de una curva
          const kr = t.kerbR, kl = t.kerbL; let i = Math.round(N * .55), s = 1;
          for (let k = 0; k < N; k++) { const j = (Math.round(N * .5) + k) % N; if (kr[j] || kl[j]) { i = j; s = kr[j] ? 1 : -1; break; } }
          from = P(i - 14, s * (t.half + 6), 1.7); to = P(i + 6, s * (t.half - 1), 0);
        }
        cam.position.set(...from); cam.up.set(0, 1, 0); cam.lookAt(...to);
        cam.fov = 60; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        // el seguidor de sombras usa al jugador: centrarlo en la cámara para que el detalle tenga sombras
        g.race.env?.follow?.(cam.position);
      }, v);
      await p.waitForTimeout(2200);
      const file = path.join(outDir, `${String(ti).padStart(2, '0')}_${id}_${v}.png`);
      await p.screenshot({ path: file });
      const info = await p.evaluate(() => new Promise(res => {
        const r = window.__game.renderer; r.info.autoReset = false; r.info.reset();
        requestAnimationFrame(() => requestAnimationFrame(() => { const o = { calls: r.info.render.calls, tris: r.info.render.triangles, tex: r.info.memory.textures, geo: r.info.memory.geometries }; r.info.autoReset = true; res(o); }));
      }));
      report.push({ track: ti, id, view: v, loadMs, errors: errors.slice(), failed: failed.slice(), ...info });
      console.log(`${ti} ${id} ${v}: ${errors.length || failed.length ? 'ERR ' + [...errors, ...failed].join(' | ') : 'ok'} · load=${(loadMs / 1000).toFixed(1)}s calls=${info.calls} tris=${info.tris}`);
    }
    await ctx.close();
  }
} finally {
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close(); server.close();
}
