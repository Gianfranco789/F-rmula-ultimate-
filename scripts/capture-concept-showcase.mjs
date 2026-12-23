import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startConceptServer } from '../concept-showcase/server.mjs';
import { startServer as startOldServer } from '../server.mjs';

const ART = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/dc7be1db-335e-4816-8e6d-90ca08cbde16';
const OUT_DIR = path.join(ART, 'concept_shots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const W = 1280, H = 720;
const launchArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

async function snap(page, filename) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  await cdp.detach();
  fs.writeFileSync(path.join(OUT_DIR, filename), Buffer.from(data, 'base64'));
  console.log('CAPTURED', filename);
}

const conceptSrv = await startConceptServer(0, '127.0.0.1');
const oldSrv = await startOldServer(0, '127.0.0.1');
const cBase = `http://127.0.0.1:${conceptSrv.address().port}/index.html`;
const oBase = `http://127.0.0.1:${oldSrv.address().port}/index.html`;

const browser = await chromium.launch({ args: launchArgs });

try {
  // -------------------------------------------------------------------------
  // A. CAPTURE NEW VISUAL CONCEPT SHOWCASE (1280x720, clean=1, static=1)
  // -------------------------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await ctx.route('**/*', (r) => {
      const h = new URL(r.request().url()).hostname;
      return ['127.0.0.1', 'localhost'].includes(h) ? r.continue() : r.abort();
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });

    await page.goto(`${cBase}?mode=menu&clean=1&static=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__concept && window.__concept.ready, null, { timeout: 60000 });
    await page.waitForTimeout(800);

    // 1. New Hero Menu
    await snap(page, 'NEW_01_menu.png');

    // 2. New Atelier Studio Garage
    await page.evaluate(() => { window.__concept.setMode('garage', 'front34'); window.__concept.renderNow(); });
    await page.waitForTimeout(400);
    await snap(page, 'NEW_02_garage.png');

    // 3. Clean Vehicle Studio Shots (Front 3/4, Side, Rear 3/4, Wheel Macro, Body/Aero Macro)
    await page.evaluate(() => { window.__concept.setMode('studio', 'front34'); window.__concept.renderNow(); });
    await page.waitForTimeout(300);
    await snap(page, 'NEW_03_car_front34.png');

    await page.evaluate(() => { window.__concept.setCamera('side'); window.__concept.renderNow(); });
    await page.waitForTimeout(250);
    await snap(page, 'NEW_04_car_side.png');

    await page.evaluate(() => { window.__concept.setCamera('rear34'); window.__concept.renderNow(); });
    await page.waitForTimeout(250);
    await snap(page, 'NEW_05_car_rear34.png');

    await page.evaluate(() => { window.__concept.setCamera('wheel'); window.__concept.renderNow(); });
    await page.waitForTimeout(250);
    await snap(page, 'NEW_06_car_wheel.png');

    await page.evaluate(() => { window.__concept.setCamera('aero'); window.__concept.renderNow(); });
    await page.waitForTimeout(250);
    await snap(page, 'NEW_07_car_aero.png');

    // 4. Grand Prix Racing Circuit + 3 Distinct HUD Modes
    await page.evaluate(() => { window.__concept.setMode('race', 'raceChase'); window.__concept.setHud('essential'); window.__concept.renderNow(); });
    await page.waitForTimeout(400);
    await snap(page, 'NEW_08_hud_essential.png');

    await page.evaluate(() => { window.__concept.setHud('competition'); window.__concept.renderNow(); });
    await page.waitForTimeout(250);
    await snap(page, 'NEW_09_hud_competition.png');

    await page.evaluate(() => { window.__concept.setHud('telemetry'); window.__concept.renderNow(); });
    await page.waitForTimeout(250);
    await snap(page, 'NEW_10_hud_telemetry.png');

    // 5. Clean Circuit Environment Shots (Wide S-Curve, Asphalt Macro, Kerbs & Trackside)
    await page.evaluate(() => { document.getElementById('uiHud').style.display = 'none'; window.__concept.setCamera('trackWide'); window.__concept.renderNow(); });
    await page.waitForTimeout(300);
    await snap(page, 'NEW_11_track_wide.png');

    await page.evaluate(() => { window.__concept.setCamera('trackAsphalt'); window.__concept.renderNow(); });
    await page.waitForTimeout(300);
    await snap(page, 'NEW_12_track_asphalt.png');

    await page.evaluate(() => { window.__concept.setCamera('trackKerbs'); window.__concept.renderNow(); });
    await page.waitForTimeout(300);
    await snap(page, 'NEW_13_track_kerbs.png');

    console.log('CONCEPT ERRORS:', errs.length, errs);
    await ctx.close();
  }

  // -------------------------------------------------------------------------
  // B. CAPTURE OLD BASELINE GAME AT IDENTICAL 1280x720 RESOLUTION FOR COMPARISON
  // -------------------------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await ctx.route('**/*', (r) => {
      const h = new URL(r.request().url()).hostname;
      return ['127.0.0.1', 'localhost'].includes(h) ? r.continue() : r.abort();
    });
    const page = await ctx.newPage();

    await page.goto(`${oBase}?screen=menu&q=media`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game && document.getElementById('menu') && getComputedStyle(document.getElementById('menu')).display !== 'none', null, { timeout: 60000 });
    await page.waitForTimeout(900);
    await snap(page, 'OLD_01_menu.png');

    await page.evaluate(() => window.__game.show('garage'));
    await page.waitForTimeout(1000);
    await snap(page, 'OLD_02_garage.png');
    await ctx.close();
  }

  {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await ctx.route('**/*', (r) => {
      const h = new URL(r.request().url()).hostname;
      return ['127.0.0.1', 'localhost'].includes(h) ? r.continue() : r.abort();
    });
    const page = await ctx.newPage();
    await page.goto(`${oBase}?auto=race&autopilot=1&q=media&track=0&team=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game && window.__game.race && window.__game.race.phase, null, { timeout: 90000 });
    await page.evaluate(() => {
      const g = window.__game;
      for (let i = 0; i < 30 && g.race.phase !== 'race'; i++) g.sim(0.5);
      g.sim(3.2);
    });
    await page.waitForTimeout(700);
    await snap(page, 'OLD_03_race_hud.png');
    await ctx.close();
  }
} finally {
  await browser.close();
  conceptSrv.close();
  oldSrv.close();
}
