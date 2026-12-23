// Capturas de comparación visual (antes/después) del juego real en game/.
// Uso: node scripts/capture-visual.mjs <carpeta-salida> [calidad=alta] [solo=lista,separada,por,comas]
// Ejemplo: node scripts/capture-visual.mjs /tmp/shots/before alta
// Render por software (SwiftShader) salvo APEX_GPU=1. No modifica archivos del juego.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const [, , outDir = 'shots', q = 'alta', only = ''] = process.argv;
const ONLY = only ? new Set(only.split(',')) : null;
fs.mkdirSync(outDir, { recursive: true });
const server = await startServer(0, '127.0.0.1');
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const args = process.env.APEX_GPU ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args });
const report = [];

const DESK = { width: 1920, height: 1080 };
const PORTRAIT = { width: 393, height: 852 };
const LANDSCAPE = { width: 852, height: 393 };

async function page(vp, query, { touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errors.push(m.text()); });
  await p.goto(`${BASE}?q=${q}&shot=1&dynres=0${query}${touch ? '&touch=1' : ''}`);
  await p.waitForFunction(() => !!window.__game, null, { timeout: 240000, polling: 300 });
  return { p, ctx, errors };
}
async function raceReady(p) {
  await p.waitForFunction(() => window.__game.race && window.__game.race.phase, null, { timeout: 240000, polling: 300 });
}
async function shot(name, p, errors, settle = 2500) {
  await p.waitForTimeout(settle);
  const file = path.join(outDir, name + '.png');
  await p.screenshot({ path: file });
  // Coste de escena: acumula la info de todas las pasadas de un fotograma (no solo el quad final del postproceso).
  const info = await p.evaluate(() => new Promise(res => {
    const r = window.__game?.renderer; if (!r) return res({});
    r.info.autoReset = false; r.info.reset();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const o = { calls: r.info.render.calls, tris: r.info.render.triangles };
      r.info.autoReset = true; res(o);
    }));
  }));
  report.push({ name, errors: errors.slice(), ...info });
  console.log(`${name}: ${errors.length ? 'ERRORES ' + errors.join(' | ') : 'ok'} · calls=${info.calls} tris=${info.tris}`);
}
const want = n => !ONLY || ONLY.has(n);

try {
  if (want('01_menu')) { const { p, ctx, errors } = await page(DESK, '&screen=menu'); await shot('01_menu', p, errors, 4000); await ctx.close(); }
  if (['02_garage', '03_car_front', '04_car_side', '05_car_rear', '06_car_top'].some(want)) {
    const { p, ctx, errors } = await page(DESK, '&screen=garage');
    if (want('02_garage')) await shot('02_garage', p, errors, 4000);
    for (const [n, v] of [['03_car_front', 'frontal'], ['04_car_side', 'lateral'], ['05_car_rear', 'trasera'], ['06_car_top', 'superior']]) {
      if (!want(n)) continue;
      await p.evaluate(v => window.__game.showroom.setView(v), v);
      await shot(n, p, errors, 3500);
    }
    await ctx.close();
  }
  if (['07_race_start', '08_race_hud', '09_circuit', '10_cockpit'].some(want)) {
    const { p, ctx, errors } = await page(DESK, '&auto=race&autopilot=1&track=0');
    await raceReady(p);
    if (want('07_race_start')) {
      await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 40 && g.race.phase === 'intro'; i++) g.sim(0.5); g.sim(1.6); });
      await shot('07_race_start', p, errors, 3000);
    }
    await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 60 && g.race.phase !== 'race'; i++) g.sim(0.5); g.sim(26); });
    if (want('08_race_hud')) await shot('08_race_hud', p, errors, 3000);
    if (want('09_circuit')) { await p.evaluate(() => { window.__game.race.cam = 1; window.__game.sim(9); }); await shot('09_circuit', p, errors, 3000); }
    if (want('10_cockpit')) { await p.evaluate(() => { window.__game.race.cam = 2; window.__game.sim(3); }); await shot('10_cockpit', p, errors, 3000); }
    await ctx.close();
  }
  if (want('11_spa_env')) {
    const { p, ctx, errors } = await page(DESK, '&auto=race&autopilot=1&track=3');
    await raceReady(p);
    await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 60 && g.race.phase !== 'race'; i++) g.sim(0.5); g.sim(40); });
    await shot('11_spa_env', p, errors, 3000); await ctx.close();
  }
  if (want('12_night_env')) {
    const { p, ctx, errors } = await page(DESK, '&auto=race&autopilot=1&track=6');
    await raceReady(p);
    await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 60 && g.race.phase !== 'race'; i++) g.sim(0.5); g.sim(30); });
    await shot('12_night_env', p, errors, 3000); await ctx.close();
  }
  if (want('13_mobile_menu')) { const { p, ctx, errors } = await page(PORTRAIT, '&screen=menu', { touch: true }); await shot('13_mobile_menu', p, errors, 4000); await ctx.close(); }
  if (want('14_mobile_race')) {
    const { p, ctx, errors } = await page(PORTRAIT, '&auto=race&autopilot=1&track=0', { touch: true });
    await raceReady(p);
    await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 60 && g.race.phase !== 'race'; i++) g.sim(0.5); g.sim(20); });
    await shot('14_mobile_race', p, errors, 3000); await ctx.close();
  }
  if (want('15_landscape_race')) {
    const { p, ctx, errors } = await page(LANDSCAPE, '&auto=race&autopilot=1&track=0', { touch: true });
    await raceReady(p);
    await p.evaluate(() => { const g = window.__game; for (let i = 0; i < 60 && g.race.phase !== 'race'; i++) g.sim(0.5); g.sim(20); });
    await shot('15_landscape_race', p, errors, 3000); await ctx.close();
  }
} finally {
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close(); server.close();
}
