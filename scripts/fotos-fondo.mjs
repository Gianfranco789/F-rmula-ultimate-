// Saca del propio juego (calidad Alta) las fotos de fondo de los menús → PNG en OUT; después: python3 tools/fondos.py OUT
// uso: node scripts/fotos-fondo.mjs OUT menus|autosA|autosB|f2A|f2B|pistas0..2
import { chromium } from 'playwright'; import { startServer } from '../server.mjs'; import { mkdirSync } from 'node:fs';
const [OUT, que, solo] = process.argv.slice(2); mkdirSync(OUT, { recursive: true });
const sv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); p.setDefaultTimeout(150000); p.on('pageerror', e => console.log('ERR', e.message));
const U = `http://127.0.0.1:${sv.address().port}/index.html?q=alta&dynres=0`, foto = n => p.screenshot({ path: `${OUT}/${n}.png`, timeout: 90000 });
const css = () => p.addStyleTag({ content: 'body>*:not(#gl){display:none!important} #gl{opacity:1!important;animation:none!important}' });
if (/^pistas/.test(que)) {
  const P = [[0, 40, 4], [1, 700, 5], [2, 120, 5], [3, 830, 5], [4, 2230, 4], [5, 60, 6], [6, 3990, 3], [7, 280, 4], [8, 1450, 5], [9, 850, 4], [10, 4080, 4], [11, 4270, 4], [12, 2585, 4]], id = ['monza', 'montecarlo', 'silverstone', 'spa', 'suzuka', 'interlagos', 'marinabay', 'sakhir', 'albertpark', 'montreal', 'zandvoort', 'yasmarina', 'imola'];
  for (const [t, m, h] of P.filter((q, i) => solo ? id[q[0]] === solo : i % 3 === +que.at(-1))) {
    await p.goto(`${U}&auto=race&track=${t}`); await p.waitForFunction(() => window.__game?.race); await css();
    await p.evaluate(async ([m, h]) => { window.__freeze = true; const g = __game, T = g.race.track, R = g.renderer, o = R.render.bind(R), i = Math.round(m / T.length * T.N) % T.N, a = T.pts[i], d = T.pts[(i + Math.round(70 / T.ds)) % T.N], cam = g.camera;
      R.render = (s, k) => { if (k === cam) { cam.position.set(a.x, a.y + h, a.z); cam.lookAt(d.x, d.y + 2.5, d.z); cam.fov = 58; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); T.updateWorld?.(cam, .1); } o(s, k); };
      let n = 0; await new Promise(r => { const s = () => ++n > 4 ? r() : requestAnimationFrame(s); s(); }); }, [m, h]); await foto('pista-' + id[t]); console.log(id[t]);
  }
} else {
  await p.goto(U + '&cine=vivo'); await p.waitForFunction(() => window.__game?.cine.ready); await css();
  await p.evaluate(() => { window.requestAnimationFrame = () => 0; const g = __game; window.__pinta = (sx, sy, n = 1, dt = .02) => { g.cine.setShift(sx, sy); g.post.look(...g.cine.look); g.renderer.toneMappingExposure = g.cine.exposure; for (let i = 0; i < n; i++) g.cine.update(dt); g.post.setScene(g.cine.scene, g.cine.camera); g.post.render(); }; });
  await new Promise(r => setTimeout(r, 1500));
  if (que === 'menus') {
    await p.evaluate(() => { __game.cine.setMode('accion'); const s = __game.cine.state; __pinta(.17, 0, 90); }); await foto('portada');
    await p.evaluate(() => __game.cine.setMode('foto')); for (let i = 0; i < 6; i++) { await p.evaluate(i => { const s = __game.cine.state; if (i) s.shotT = 99; __pinta(.17, .05, 2, .4); }, i); await foto('menu-' + i); }
  } else {
    const ids = await p.evaluate(async () => { const { TEAMS } = await import('./js/tracks.js'), W = await import('./js/modes/world.js'); window.__T = [...TEAMS.filter(t => t.cat !== 'F2'), ...W.F2_TEAMS.map(t => ({ ...t, cat: 'F2' }))]; await (await import('./js/car.js')).preloadCars(); return __T.map(t => t.id); });
    for (const id of ids.filter(i => !que.startsWith('f2') || i.startsWith('f2-')).filter((_, i) => i % 2 === (que.endsWith('B') ? 1 : 0))) { await p.evaluate(id => { __game.cine.setMode('auto', { team: __T.find(t => t.id === id), livery: null }); __pinta(0, 0, 3, .5); }, id); await foto('auto-' + id); console.log(id); }
  }
}
await b.close(); process.exit(0);
