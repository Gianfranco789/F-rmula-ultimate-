// Medición de coste de los entornos por preset de calidad (compara antes/después con el mismo método).
// Uso: node scripts/perf-env.mjs [rutaServidor=../server.mjs] [pistas=0,6] [calidades=baja,media,alta,ultra] [vp=desk|mob]
// Métricas: tiempo de construcción hasta la parrilla, llamadas de dibujo y triángulos por fotograma (todas las pasadas,
// sombras incluidas), geometrías/texturas en memoria y tiempo medio de render (SwiftShader: solo comparativo).
import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [, , srv = '../server.mjs', tr = '0,6', qs = 'baja,media,alta,ultra', vpA = 'desk'] = process.argv;
const { startServer } = await import(srv.startsWith('.') ? new URL(srv, import.meta.url).href : pathToFileURL(path.resolve(srv)).href);
const server = await startServer(0, '127.0.0.1');
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const VP = vpA === 'mob' ? { width: 852, height: 393 } : { width: 1920, height: 1080 };
const rows = [];
for (const t of tr.split(',')) for (const q of qs.split(',')) {
  const ctx = await b.newContext({ viewport: VP, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const t0 = Date.now();
  await p.goto(`${BASE}?q=${q}&shot=1&dynres=0&auto=race&track=${t}`);
  await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 300000, polling: 200 });
  const build = Date.now() - t0;
  const m = await p.evaluate(async () => {
    const g = window.__game; for (let i = 0; i < 40 && g.race.phase === 'intro'; i++) g.sim(.5); g.sim(6); window.__freeze = true;
    const r = g.renderer, gl = r.getContext();
    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    r.info.autoReset = false; r.info.reset();
    g.post.setScene(g.scene, g.camera); g.post.render();
    const calls = r.info.render.calls, tris = r.info.render.triangles; r.info.autoReset = true;
    const N = 6, t1 = performance.now();
    for (let i = 0; i < N; i++) { g.post.render(); gl.finish(); }
    const ms = (performance.now() - t1) / N;
    let inst = 0; g.race.track.group.traverse(o => { if (o.isInstancedMesh) inst += o.count; });
    return { calls, tris, geo: r.info.memory.geometries, tex: r.info.memory.textures, ms: +ms.toFixed(1), inst };
  });
  rows.push({ track: t, q, build, ...m, errs: errs.length });
  console.log(JSON.stringify(rows.at(-1)));
  await ctx.close();
}
await b.close(); server.close();
