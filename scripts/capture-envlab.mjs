// [envLab] Capturas comparativas ORIGINAL vs EXPERIMENTAL del modo de pruebas de entorno (solo desarrollo).
// Uso: node scripts/capture-envlab.mjs <carpeta-salida> [calidad=alta] [plan=default] [w=1600] [h=900]
//   plan: "default" o lista "pista:cat+cat,pista:cat" (p. ej. "0:veg+land,7:night")
// Para cada vista se congela la simulación y se captura el MISMO fotograma con la categoría apagada y encendida
// (misma cámara, hora, clima y ajustes). Vistas: "drive" = cámara de conducción del jugador (piloto automático
// hasta el punto de interés), más vistas fijas del entorno. Registra llamadas de dibujo y triángulos por
// fotograma (todas las pasadas, sombras incluidas) y tiempos de render de SwiftShader (SOLO comparativos:
// no representan una GPU real). No modifica archivos del juego.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const [, , outDir = 'shots-envlab', q = 'alta', planArg = 'default', W = '1600', H = '900'] = process.argv;
const DEFAULT = '0:veg+land+arch+water,3:veg+land,4:arch+water,7:night+arch,6:night+water,8:water+veg';
const plan = (planArg === 'default' ? DEFAULT : planArg).split(',').map(s => { const [t, c] = s.split(':'); return { t: +t, cats: c.split('+') }; });
fs.mkdirSync(outDir, { recursive: true });
const server = await startServer(0, '127.0.0.1');
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const args = process.env.APEX_GPU ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args });
const report = [];

// ---------------------------------------------------------------- funciones en página
const pageFns = () => {
  window.__cap = {
    P(i, lat, dy) { const t = window.__game.race.track, N = t.N; i = ((i % N) + N) % N; const a = t.pts[i], s = t.side[i]; return [a.x + s.x * lat, a.y + dy, a.z + s.z * lat]; },
    look(from, to, fov = 60) {
      const g = window.__game, cam = g.camera;
      cam.position.set(...from); cam.up.set(0, 1, 0); cam.lookAt(...to); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      g.race.env?.follow?.(cam.position);
    },
    async frames(n = 3) { for (let k = 0; k < n; k++) await new Promise(r => requestAnimationFrame(() => r())); },
    stats() {
      const g = window.__game, r = g.renderer, gl = r.getContext();
      r.info.autoReset = false; r.info.reset();
      g.post.setScene(g.scene, g.camera); g.post.render();
      const o = { calls: r.info.render.calls, tris: r.info.render.triangles, geo: r.info.memory.geometries, tex: r.info.memory.textures };
      r.info.autoReset = true;
      const t1 = performance.now(); for (let i = 0; i < 3; i++) { g.post.render(); gl.finish(); } o.swMs = +((performance.now() - t1) / 3).toFixed(1);
      return o;
    },
    // cámara de conducción: piloto automático hasta llegar cerca del índice objetivo
    async driveTo(target) {
      const g = window.__game, t = g.race.track, N = t.N, p = g.race.player.phys;
      const circ = (a, b) => { const d = Math.abs(a - b) % N; return Math.min(d, N - d); };
      for (let k = 0; k < 900; k++) { if (g.race.phase === 'race' && circ(p.index, target) < 10) break; g.sim(.2); }
      g.sim(.1);
      return { index: p.index, target };
    }
  };
};

async function shot(p, name, cat, states, meta) {
  const rows = [];
  for (const [label, on] of states) {
    await p.evaluate(async ({ cat, on }) => {
      const L = window.__envlab;
      for (const c of ['night', 'veg', 'land', 'arch', 'water']) await L.set(c, cat === 'all' ? on : (c === cat ? on : false));
      await L.ready(); await window.__cap.frames(3);
    }, { cat, on });
    await p.waitForTimeout(400);
    const file = path.join(outDir, `${name}_${label}.png`);
    await p.screenshot({ path: file });
    const st = await p.evaluate(() => window.__cap.stats());
    rows.push({ label, file: path.basename(file), ...st });
  }
  const rec = { shot: name, cat, ...meta, states: rows };
  report.push(rec);
  console.log(`${name}: ` + rows.map(r => `${r.label} calls=${r.calls} tris=${r.tris} sw=${r.swMs}ms`).join(' | '));
}

try {
  for (const { t, cats } of plan) {
    const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    const t0 = Date.now();
    await p.goto(`${BASE}?q=${q}&shot=1&dynres=0&auto=race&autopilot=1&track=${t}&envlab=1&labui=0`);
    await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 300000, polling: 300 });
    const loadMs = Date.now() - t0;
    await p.evaluate(pageFns);
    await p.addStyleTag({ content: '#hud,#touch,.hud,.touch,#fps{display:none!important}' });
    // construir las categorías del plan (tiempos de construcción) y apagarlas: la referencia es el original
    const build = await p.evaluate(async (cats) => { const L = window.__envlab; for (const c of cats) await L.set(c, true); for (const c of cats) await L.set(c, false); await L.ready(); return { notes: L.notes(), info: L.info() }; }, cats);
    const id = await p.evaluate(() => window.__game.race.track.def.id);
    const pre = `${String(t).padStart(2, '0')}_${id}_${q}`;
    console.log(`== ${pre} load=${(loadMs / 1000).toFixed(1)}s`, JSON.stringify(build.notes));
    const info = build.info;
    // ---- vistas de conducción (en orden de vuelta) y fijas por categoría
    const N = await p.evaluate(() => window.__game.race.track.N);
    const driveTargets = [];
    for (const c of cats) {
      let idx = Math.round(N * .3);
      if (c === 'land' && info.land?.banking) idx = await p.evaluate((f) => { const t = window.__game.race.track; return t.nearest(f[0], f[2], 40).i; }, info.land.banking.focus);
      else if (c === 'land') idx = Math.round(N * .07);
      else if (c === 'arch' && info.arch?.focus?.length) idx = info.arch.focus[0][0];
      else if (c === 'water' && info.water) idx = info.water.waterIdx >= 0 && info.water.waterGap < 120 ? info.water.waterIdx : info.water.gravelIdx;
      else if (c === 'veg') idx = await p.evaluate(() => { // tramo con más árboles a menos de 60 m
        const t = window.__game.race.track, cnt = new Float32Array(t.N); const m = new (window.__game.camera.matrix.constructor)();
        t.group.traverse(o => { if (o.isInstancedMesh && o.name === 'pista_arboles') for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m); const e = m.elements; const nn = t.nearest(e[12], e[14], 3); if (nn.i >= 0 && nn.d < 60) cnt[nn.i]++; } });
        let best = 0, bi = 0; for (let i = 0; i < t.N; i += 5) { let s = 0; for (let k = 0; k < 60; k++) s += cnt[(i + k) % t.N]; if (s > best) { best = s; bi = i; } } return bi + 20;
      });
      driveTargets.push({ c, idx: ((idx - 45) % N + N) % N });
    }
    driveTargets.sort((a, b) => a.idx - b.idx);
    for (const { c, idx } of driveTargets) {
      const r = await p.evaluate(async (i) => { const o = await window.__cap.driveTo(i); window.__freeze = true; return o; }, idx);
      await shot(p, `${pre}_${c}_drive`, c, [['orig', false], ['exp', true]], { view: 'drive', ...r });
    }
    // vistas fijas
    for (const c of cats) {
      const views = await p.evaluate(({ c, info }) => {
        const g = window.__game, t = g.race.track, N = t.N, P = window.__cap.P, out = [];
        const tight = () => { let i = 0, best = 0; for (let k = 0; k < N; k++) { const dd = Math.min(k, N - k) * t.ds; if (dd > 250 && Math.abs(t.curv[k]) > best) { best = Math.abs(t.curv[k]); i = k; } } return i; };
        if (c === 'night') {
          const i = Math.round(N * .985); out.push(['A', P(i, -t.half * .35, 2.4), P(i + 40, t.half * .1, 1.2), 60]);
          const j = Math.round(N * .45); out.push(['W', P(j - 120, 0, 70), P(j + 40, 0, 0), 55]);
        } else if (c === 'veg') {
          let i = Math.round(N * .3), best = 0; for (let k = Math.round(N * .22); k < N * .42; k++) if (Math.abs(t.curv[k]) > best) { best = Math.abs(t.curv[k]); i = k; }
          const s = t.curv[i] > 0 ? -1 : 1; out.push(['B', P(i - 45, s * (t.half + 45), 24), P(i + 10, 0, 0), 60]);
          const j = Math.round(N * .6); const sw = t.wallR[j] > t.wallL[j] ? 1 : -1; out.push(['T', P(j, -sw * t.half * .5, 2.2), P(j + 35, sw * (t.half + 40), 6), 60]);
        } else if (c === 'land') {
          if (info.land?.banking) {
            const f = info.land.banking.focus, nn = t.nearest(f[0], f[2], 40), i = nn.i;
            const sd = t.side[i], dx = f[0] - t.pts[i].x, dz = f[2] - t.pts[i].z, s = dx * sd.x + dz * sd.z > 0 ? 1 : -1;
            out.push(['L', P(i - 25, -s * t.half * .3, 2.2), [f[0], f[1] - 2, f[2]], 60]);
            out.push(['LW', P(i - 60, -s * 80, 55), [f[0], f[1] - 6, f[2]], 55]);
          } else {
            const i = Math.round(N * .09); out.push(['SW', P(i - 60, 180, 70), P(i + 30, -150, 0), 55]);
            let k = Math.round(N * .5), best = 0; for (let m = Math.round(N * .4); m < N * .6; m++) { const sl = Math.abs(t.slope?.[m] || 0); if (sl > best) { best = sl; k = m; } }
            out.push(['SL', P(k - 30, t.half + 30, 12), P(k + 40, -120, 0), 60]);
          }
        } else if (c === 'arch') {
          const fi = info.arch?.focus || [];
          if (fi.length) { const [i, s] = fi[Math.floor(fi.length * .25)]; const W = s > 0 ? t.wallR[i] : t.wallL[i]; out.push(['S', P(i - 38, -s * t.half * .5, 2.2), P(i, s * (W + 10), 7), 65]); }
          const i = tight(); const s = t.curv[i] > 0 ? -1 : 1;
          out.push(['D', P(i - 20, -s * (t.half + 1), 7), P(i - 5, s * (t.half + 30), 8), 60]);
          out.push(['E', P(i - 60, s * (t.half + 90), 40), P(i - 5, s * (t.half + 25), 5), 60]);
        } else if (c === 'water') {
          const wi = info.water?.waterIdx ?? -1;
          if (wi >= 0 && info.water.waterGap < 160) {
            const lab = t.lab, sd = t.side[wi]; let s = 1; { const a = P(wi, 40, 0), b = P(wi, -40, 0); s = lab.waterD(a[0], a[2]) < lab.waterD(b[0], b[2]) ? 1 : -1; }
            out.push(['Wa', P(wi - 20, -s * t.half * .2, 3.2), P(wi + 25, s * (t.half + 70), -1), 60]);
            out.push(['Wh', P(wi - 40, -s * 30, 30), P(wi + 10, s * 90, 0), 60]);
          }
          const gi = info.water?.gravelIdx ?? -1;
          if (gi >= 0) { const s = info.water.gravelSide; out.push(['G', P(gi - 14, s * (t.half + 4), 1.7), P(gi + 8, s * (t.half + 9), 0), 60]); out.push(['Gh', P(gi - 30, -s * t.half, 9), P(gi, s * (t.half + 8), 0), 60]); }
        }
        return out;
      }, { c, info });
      for (const [v, from, to, fov] of views) {
        await p.evaluate(({ from, to, fov }) => window.__cap.look(from, to, fov), { from, to, fov });
        await shot(p, `${pre}_${c}_${v}`, c, [['orig', false], ['exp', true]], { view: v });
      }
    }
    // todas las categorías del plan a la vez, cámara de conducción
    await p.evaluate(async (i) => { window.__freeze = false; const o = await window.__cap.driveTo(i); window.__freeze = true; return o; }, Math.round(N * .55));
    await shot(p, `${pre}_all_drive`, 'all', [['orig', false], ['exp', true]], { view: 'drive' });
    report.push({ track: t, id, q, loadMs, build, errors });
    if (errors.length) console.log('ERRORS', errors);
    await ctx.close();
  }
} finally {
  fs.writeFileSync(path.join(outDir, `report_${q}.json`), JSON.stringify(report, null, 2));
  await browser.close(); server.close();
}
