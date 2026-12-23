const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('ERR ' + m.text()); });
  await p.goto('http://localhost:8765/index.html?q=baja');
  await p.waitForTimeout(7000);
  await p.click('.tile[data-go=garage]'); await p.waitForTimeout(1500);
  await p.click('#nextCar'); await p.waitForTimeout(1500);
  await p.click('#garage .cta'); await p.waitForTimeout(1500);
  await p.click('.tcard[data-i="3"]'); await p.click('#optLaps button[data-v="1"]');
  await p.click('#startRace');
  await p.waitForFunction(() => window.__game && __game.race && document.querySelector('#hud.show'), null, { timeout: 90000, polling: 500 });
  await p.keyboard.press('KeyW'); // salta la intro
  await p.waitForTimeout(800);
  console.log('fase tras saltar:', await p.evaluate(() => __game.race.phase));
  console.log(await p.evaluate(() => { __game.race.player.ai = null; return 1; }));
  await p.evaluate(() => { const g = window.__game; g.race.player.ai = new (g.race.cars.find(c=>c.ai).ai.constructor)(g.race.player.phys, .97, 0); return JSON.stringify(g.sim(200)); }).then(console.log);
  await p.waitForTimeout(2500);
  console.log('pantalla:', await p.evaluate(() => document.querySelector('.screen.show')?.id));
  await p.screenshot({ path: S + '/flow_res.png' });
  await p.click('#toMenu'); await p.waitForTimeout(2500);
  console.log('pantalla:', await p.evaluate(() => document.querySelector('.screen.show')?.id), await p.evaluate(() => document.getElementById('career').innerText.replace(/\n/g,' ')));
  await p.screenshot({ path: S + '/flow_menu.png' });
  await b.close();
})();
