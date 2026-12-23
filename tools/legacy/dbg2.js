const { chromium } = require('playwright');
(async () => {
  const [,, q, wait, expr, out] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  await p.goto('http://localhost:8765/index.html' + q);
  await p.waitForTimeout(+wait);
  console.log(await p.evaluate(expr));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out });
  await b.close();
})();
