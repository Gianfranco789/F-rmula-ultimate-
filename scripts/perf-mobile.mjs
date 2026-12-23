// Medición del perfil gráfico móvil frente al perfil de escritorio en un iPhone emulado (852×393 CSS px, DPR 3).
// Uso: node scripts/perf-mobile.mjs [pista=0] [calidades=baja,media,alta,ultra] [perfiles=desktop,mobile]
// Mide por calidad: tamaño real del búfer de dibujo, MSAA del objetivo HDR, sombras, llamadas de dibujo, triángulos y
// tiempo medio de render. IMPORTANTE: corre en Chromium headless con SwiftShader (GPU por software): los milisegundos
// solo sirven para comparar perfiles entre sí en esta máquina; NO representan el rendimiento de un teléfono real.
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const [, , track = '0', qs = 'baja,media,alta,ultra', profs = 'desktop,mobile'] = process.argv;
const server = await startServer(0, '127.0.0.1');
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const rows = [];
try {
  for (const prof of profs.split(',')) for (const q of qs.split(',')) {
    const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA });
    await ctx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`${BASE}?q=${q}&gfx=${prof}&dynres=0&auto=race&track=${track}`);
    await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 300000, polling: 250 });
    const m = await p.evaluate(async () => {
      const g = window.__game; g.settings.dynRes = false;
      for (let i = 0; i < 40 && g.race.phase === 'intro'; i++) g.sim(.5); g.sim(6);
      const r = g.renderer;
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      const db = { w: r.getContext().drawingBufferWidth, h: r.getContext().drawingBufferHeight };
      let shadow = 0; g.scene.traverse(o => { if (o.isLight && o.castShadow && o.shadow) shadow = Math.max(shadow, o.shadow.mapSize.x); });
      r.info.autoReset = false; r.info.reset();
      g.post.setScene(g.scene, g.camera); g.post.render();
      const calls = r.info.render.calls, tris = r.info.render.triangles; r.info.autoReset = true;
      const gl = r.getContext(); const N = 8; gl.finish();
      const t1 = performance.now();
      for (let i = 0; i < N; i++) { g.post.render(); gl.finish(); }
      const ms = (performance.now() - t1) / N;
      return { pr: +r.getPixelRatio().toFixed(2), db, shadow, calls, tris, ms: +ms.toFixed(1), samples: g.post.samples ?? null };
    });
    rows.push({ perfil: prof, calidad: q, ...m, errores: errs.length });
    console.log(`${prof.padEnd(7)} ${q.padEnd(5)} pr ${m.pr} · búfer ${m.db.w}×${m.db.h} (${(m.db.w * m.db.h / 1e6).toFixed(2)} Mpx) · MSAA ${m.samples}x · sombra ${m.shadow || "—"} · ${m.calls} llamadas · ${(m.tris / 1e3).toFixed(0)}k tri · ${m.ms} ms (SwiftShader) · errores ${errs.length}`);
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
