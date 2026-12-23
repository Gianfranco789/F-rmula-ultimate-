// [envLab] Coste del modo de pruebas de entorno por categoría y calidad (mismo método que perf-env.mjs).
// Uso: node scripts/perf-envlab.mjs [pistas=0,3,4,6,7,8] [calidades=alta,ultra] [salida.json]
// Estados medidos en la MISMA cámara de conducción (piloto automático, simulación congelada):
//   base      → juego sin ?envlab (referencia real; el módulo ni se descarga)
//   lab-off   → ?envlab=1 con todo apagado (coste de los ganchos: debe ser ≈ base)
//   <cat>     → una categoría encendida · all → las cinco
// Métricas: tiempo de carga hasta la parrilla, llamadas de dibujo y triángulos por fotograma (todas las pasadas),
// geometrías/texturas vivas, heap JS (Chromium) y ms de render por SwiftShader (SOLO comparativo, no es una GPU).
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const [, , tr = '0,3,4,6,7,8', qs = 'alta,ultra', out = 'perf-envlab.json'] = process.argv;
const server = await startServer(0, '127.0.0.1');
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const CATS = ['night', 'veg', 'land', 'arch', 'water'];
const rows = [];
const measure = () => {
  const g = window.__game, r = g.renderer, gl = r.getContext();
  r.info.autoReset = false; r.info.reset();
  g.post.setScene(g.scene, g.camera); g.post.render();
  const o = { calls: r.info.render.calls, tris: r.info.render.triangles, geo: r.info.memory.geometries, tex: r.info.memory.textures, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null };
  r.info.autoReset = true;
  const t1 = performance.now(); for (let i = 0; i < 5; i++) { g.post.render(); gl.finish(); } o.swMs = +((performance.now() - t1) / 5).toFixed(1);
  return o;
};
const drive = async () => {
  const g = window.__game, t = g.race.track, p = g.race.player.phys, target = Math.round(t.N * .3);
  const circ = (a, c) => { const d = Math.abs(a - c) % t.N; return Math.min(d, t.N - d); };
  for (let k = 0; k < 900; k++) { if (g.race.phase === 'race' && circ(p.index, target) < 10) break; g.sim(.2); }
  window.__freeze = true;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
};
for (const t of tr.split(',')) for (const q of qs.split(',')) {
  for (const mode of ['base', 'lab']) {
    const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    const t0 = Date.now();
    await p.goto(`${BASE}?q=${q}&shot=1&dynres=0&auto=race&autopilot=1&track=${t}${mode === 'lab' ? '&envlab=1&labui=0' : ''}`);
    await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 300000, polling: 200 });
    const load = Date.now() - t0;
    await p.evaluate(drive);
    if (mode === 'base') {
      const m = await p.evaluate(measure);
      rows.push({ track: t, q, state: 'base', load, ...m, errs: errs.length });
      console.log(JSON.stringify(rows.at(-1)));
    } else {
      rows.push({ track: t, q, state: 'lab-off', load, ...(await p.evaluate(measure)), errs: errs.length });
      console.log(JSON.stringify(rows.at(-1)));
      for (const c of [...CATS, 'all']) {
        const r = await p.evaluate(async (c) => {
          const L = window.__envlab, t1 = performance.now();
          for (const k of ['night', 'veg', 'land', 'arch', 'water']) await L.set(k, c === 'all' || k === c);
          await L.ready();
          const ms = performance.now() - t1;
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          return { toggleMs: +ms.toFixed(0) };
        }, c);
        const m = await p.evaluate(measure);
        const info = await p.evaluate((c) => c === 'all' ? null : window.__envlab.info()[c], c);
        rows.push({ track: t, q, state: c, ...r, ...m, errs: errs.length, info });
        console.log(JSON.stringify({ ...rows.at(-1), info: undefined }));
      }
    }
    await ctx.close();
  }
}
fs.writeFileSync(out, JSON.stringify(rows, null, 2));
await b.close(); server.close();
