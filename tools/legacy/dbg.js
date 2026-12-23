const { chromium } = require('playwright');
(async () => {
  const [,, q, wait='15000', expr='1'] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  p.on('console', m => { if (m.type()==='error') console.log('ERR', m.text()); });
  await p.goto('http://localhost:8765/index.html' + q);
  await p.waitForTimeout(+wait);
  console.log(await p.evaluate(expr));
  await b.close();
})();
