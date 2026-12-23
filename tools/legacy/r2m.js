const { chromium } = require('playwright');
(async () => {
  const [,, tr = '0', q = 'alta', sim = '60', expr = ''] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  await p.goto(`http://localhost:8765/index.html?auto=race&autopilot=1&track=${tr}&q=${q}&dynres=0`);
  await p.waitForFunction(() => window.__game && window.__game.race && document.querySelector('#hud.show'), null, { timeout: 120000, polling: 500 });
  await p.waitForTimeout(1000);
  console.log(await p.evaluate(([s, e]) => new Promise(res => { const g = window.__game; g.sim(+s); const r = g.renderer; 
    requestAnimationFrame(() => { r.info.autoReset = false; r.info.reset(); const f0 = r.info.render.frame;
    const orig = r.render.bind(r); const log = []; r.render = (sc, cam) => { const c0 = r.info.render.calls; orig(sc, cam); log.push((sc.type||sc.constructor.name) + ':' + (r.info.render.calls - c0)); };
    requestAnimationFrame(() => { r.render = orig; const i = r.info.render; res(JSON.stringify({ calls: i.calls, tris: i.triangles, log, e: e ? eval(e) : '' })); r.info.autoReset = true; }); }); }), [sim, expr]));
  await b.close();
})();
