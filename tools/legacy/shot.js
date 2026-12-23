// uso: node shot.js "<query>" out.png [esperaMs] [w] [h]
const { chromium } = require('playwright');
(async () => {
  const [,, q = '', out = 'shot.png', wait = '6000', w = '1280', h = '720'] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  const logs = [];
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => logs.push('PAGEERROR: ' + e.message));
  await p.goto('http://localhost:8765/index.html' + q);
  await p.waitForTimeout(+wait);
  await p.screenshot({ path: out });
  const info = await p.evaluate(() => ({ fps: window.__fps, race: window.__game && window.__game.race ? { phase: window.__game.race.phase, t: window.__game.race.time, v: window.__game.race.player.phys.v, lap: window.__game.race.player.phys.lap, pos: window.__game.race.player.pos, prog: window.__game.race.player.phys.progress, lat: window.__game.race.player.phys.lat } : null }));
  console.log(JSON.stringify(info));
  console.log(logs.slice(0, 15).join('\n'));
  await b.close();
})();
