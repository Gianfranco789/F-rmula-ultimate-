const { chromium } = require('playwright');
const fs=require('fs');
(async () => {
  const [,, q, wait, expr, out] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  await p.goto('http://localhost:8765/index.html' + q);
  await p.waitForTimeout(+wait);
  const r = await p.evaluate(expr);
  if (r && r.startsWith('data:image')) fs.writeFileSync(out, Buffer.from(r.split(',')[1], 'base64')); else console.log(r);
  await b.close();
})();
