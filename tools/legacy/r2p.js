// uso: node r2p.js track q simSec out.png [w h] [expr]
const { chromium } = require('playwright');
(async () => {
  const [,, tr = '0', q = 'alta', sim = '12', out = 'o.png', w = '1280', h = '720', expr = ''] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('ERR ' + m.text()); });
  await p.goto(`http://localhost:8765/index.html?auto=race&autopilot=1&track=${tr}&q=${q}&dynres=0`);
  await p.waitForFunction(() => window.__game && window.__game.race && document.querySelector('#hud.show'), null, { timeout: 120000, polling: 500 });
  await p.waitForTimeout(1000);
  if (process.env.VIEW) await p.evaluate((v) => { window.__view = v.split(',').map(Number); }, process.env.VIEW);
  const r = await p.evaluate(([s, e]) => { const g = window.__game; const st = g.sim(+s); if (e) eval(e); if (window.__view) { const v = window.__view; const r = g.renderer, o = r.render.bind(r); r.render = (sc, cam) => { if (sc === g.scene) { cam.position.set(v[0], v[1], v[2]); cam.lookAt(v[3], v[4], v[5]); cam.updateMatrixWorld(); } o(sc, cam); }; } return JSON.stringify(st); }, [sim, expr]);
  await p.waitForTimeout(2500);
  const m = () => p.evaluate(() => new Promise(res => { const r = window.__game.renderer; requestAnimationFrame(() => { r.info.autoReset = false; r.info.reset(); requestAnimationFrame(() => { const i = r.info.render; const o = { calls: i.calls, tris: i.triangles }; r.info.autoReset = true; res(o); }); }); }));
  const info = await m();
  await p.screenshot({ path: out });
  await p.evaluate(() => { window.__game.race.track.group.visible = false; });
  const info2 = await m();
  console.log(tr, q, r, 'total', JSON.stringify(info), 'sinPista', JSON.stringify(info2));
  await b.close();
})();
