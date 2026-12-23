// uso: node shoti.js "<query>" out.png esperaMs "<expr JS o ''>" [w] [h] [esperaTrasExpr]
const { chromium } = require('playwright');
(async () => {
  const [,, q = '', out = 'shot.png', wait = '8000', expr = '', w = '1280', h = '720', wait2 = '1500'] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const mob = +w < 600 || process.env.MOB; const p = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: !!mob, isMobile: !!mob, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('ERR ' + m.text()); });
  await p.goto('http://localhost:8765/index.html' + q);
  if (q.includes('auto=race')) await p.waitForFunction(() => window.__game && window.__game.race && document.querySelector('#hud.show'), null, { timeout: 90000, polling: 500 });
  await p.waitForTimeout(+wait);
  if (expr) console.log(await p.evaluate(expr));
  await p.waitForTimeout(+wait2);
  await p.screenshot({ path: out });
  await b.close();
})();
