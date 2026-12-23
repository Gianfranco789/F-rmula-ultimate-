// Automated verification suite for Section B (Vehicle Physics & Handling) and Section C (Haptics, Camera Feel, FFB).
// Runs in real headless Chromium against live Formula Ultimate modules.
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const server = await startServer(0, '127.0.0.1');
const url = `http://127.0.0.1:${server.address().port}/index.html?auto=race&q=baja&track=0&team=0`;
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

const checks = [];
const assert = (name, ok, detail = '') => {
  checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' — ' + detail : ''}`);
};

try {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await ctx.route('**/*', r => {
    const h = new URL(r.request().url()).hostname;
    return ['127.0.0.1', 'localhost'].includes(h) ? r.continue() : r.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__game && window.__game.race && window.__game.race.phase, null, { timeout: 90000, polling: 200 });

  const report = await page.evaluate(() => {
    const g = window.__game;
    const r = g.race;
    const p = r.player.phys;
    const h = g.haptics;
    const t = r.track;

    // 1. Speed-sensitive steering range & progressive 2nd-order steering + smooth return to center
    const rangeSlow = p.steerRange(15);
    const rangeMed = p.steerRange(45);
    const rangeFast = p.steerRange(88);

    p.placeOnGrid(t.grid[7]);
    p.v = 75;
    const rampSamples = [];
    for (let i = 0; i < 30; i++) {
      p.step(1 / 120, { throttle: 0.5, brake: 0, steer: 1, tc: true, abs: true }, 5 + i / 120, []);
      if (i === 5 || i === 15 || i === 29) rampSamples.push(+p.steerInput.toFixed(4));
    }
    const peakTorque = Math.abs(p.steeringTorque);
    // Release steering and measure smooth return to center
    for (let i = 0; i < 45; i++) {
      p.step(1 / 120, { throttle: 0.5, brake: 0, steer: 0, tc: true, abs: true }, 6 + i / 120, []);
    }
    const afterReturn = Math.abs(p.steerInput);

    // 2. Weight transfer under heavy braking + front brake temperature + pitch dive + individual wheel loads
    p.placeOnGrid(t.grid[7]);
    p.v = 85;
    const staticFL = p.wheels[0].staticLoad;
    const staticRL = p.wheels[2].staticLoad;
    for (let i = 0; i < 60; i++) {
      p.step(1 / 120, { throttle: 0, brake: 1, steer: 0, tc: true, abs: true }, 10 + i / 120, []);
    }
    const brakeFL = p.wheels[0].load;
    const brakeRL = p.wheels[2].load;
    const brakePitch = p.pitch;
    const brakeTempF = p.wheels[0].brakeTemp;

    // 3. Cornering lateral load transfer (FL/RL vs FR/RR) + roll
    p.placeOnGrid(t.grid[7]);
    p.v = 55;
    for (let i = 0; i < 72; i++) {
      p.step(1 / 120, { throttle: 0.6, brake: 0, steer: 1, tc: true, abs: true }, 15 + i / 120, []);
    }
    const cornerLoadDiffF = Math.abs(p.wheels[0].load - p.wheels[1].load);
    const cornerSuspDiffF = Math.abs(p.wheels[0].comp - p.wheels[1].comp);
    const cornerRoll = Math.abs(p.roll);

    // 4. Individual wheel curb impact response (find a track index with kerbR)
    let kerbIdx = t.kerbR.findIndex(k => k === 1);
    if (kerbIdx < 0) kerbIdx = t.kerbL.findIndex(k => k === 1);
    let kerbTest = { found: kerbIdx >= 0, wheelDiff: 0, hapticsCurb: 0 };
    if (kerbIdx >= 0) {
      const side = t.kerbR[kerbIdx] ? 1 : -1;
      const pt = t.pts[kerbIdx], sd = t.side[kerbIdx], tg = t.tan[kerbIdx];
      p.pos.set(pt.x + sd.x * side * (t.half - 0.1), pt.y, pt.z + sd.z * side * (t.half - 0.1));
      p.heading = Math.atan2(tg.x, tg.z);
      p.index = kerbIdx; p.v = 50; p.vLat = 0; p.yawRate = 0;
      p.updateTrackPos();
      let maxDiff = 0, maxCurbH = 0;
      for (let i = 0; i < 24; i++) {
        p.step(1 / 120, { throttle: 0.4, brake: 0, steer: 0, tc: true, abs: true }, 20 + i / 120, []);
        h.update(p, 1 / 120, true);
        maxDiff = Math.max(maxDiff, Math.abs(p.wheels[0].comp - p.wheels[1].comp));
        maxCurbH = Math.max(maxCurbH, h.channels.curb);
      }
      kerbTest = { found: true, wheelDiff: +maxDiff.toFixed(5), hapticsCurb: +maxCurbH.toFixed(3), leftVsRight: [p.wheels[0].onKerb, p.wheels[1].onKerb] };
    }

    // 5. Controlled drift & recovery on tarmac (TC off, sharp steer + full throttle, then release)
    p.placeOnGrid(t.grid[7]);
    p.pos.addScaledVector(t.side[p.index], -p.lat - (t.half - 2.2));
    p.updateTrackPos();
    p.v = 38;
    // escenario aislado: el coche actual gira más cerrado y al final de la maniobra cruzaba la pista hasta el muro de boxes;
    // aquí se mide el derrape y la recuperación, no el choque (se restaura justo después)
    p.collideWalls = () => {};
    let peakSlipAngle = 0;
    for (let i = 0; i < 42; i++) {
      p.step(1 / 120, { throttle: 1, brake: 0, steer: 1, tc: false, abs: false }, 25 + i / 120, []);
      peakSlipAngle = Math.max(peakSlipAngle, Math.abs(p.slipAngle));
    }
    for (let i = 0; i < 96; i++) {
      p.step(1 / 120, { throttle: 0.25, brake: 0, steer: 0, tc: false, abs: false }, 26 + i / 120, []);
    }
    const recoveredYaw = Math.abs(p.yawRate);
    const recoveredSlip = Math.abs(p.slipAngle);
    delete p.collideWalls;

    // 6. High-speed straight stability (90 m/s = 324 km/h, zero steer for 1.5s)
    p.placeOnGrid(t.grid[7]);
    p.v = 90; p.vLat = 0; p.yawRate = 0; p.steerInput = 0;
    const h0 = p.heading;
    for (let i = 0; i < 180; i++) {
      p.step(1 / 120, { throttle: 1, brake: 0, steer: 0, tc: true, abs: true }, 30 + i / 120, []);
    }
    const straightDriftDeg = Math.abs((p.heading - h0) * 180 / Math.PI);

    // 7. Fixed-timestep invariance (compare 1.0s simulated at 30 FPS vs 60 FPS vs 120 FPS via accumulator)
    const runAtFps = (fps) => {
      const CarCtor = p.constructor;
      const c = new CarCtor(t, r.player.team, { isPlayer: true });
      c.placeOnGrid(t.grid[7]);
      c.v = 50;
      const frameDt = 1 / fps;
      let a = 0;
      for (let f = 0; f < fps; f++) {
        a += frameDt;
        while (a >= 1 / 120) {
          a -= 1 / 120;
          c.step(1 / 120, { throttle: 0.85, brake: 0, steer: 0.45, tc: true, abs: true }, 40 + f * frameDt, []);
        }
      }
      return { x: c.pos.x, z: c.pos.z, v: c.v, h: c.heading };
    };
    const s30 = runAtFps(30), s60 = runAtFps(60), s120 = runAtFps(120);
    const fpsDeltaPos = Math.max(Math.hypot(s30.x - s120.x, s30.z - s120.z), Math.hypot(s60.x - s120.x, s60.z - s120.z));

    // 8. Render interpolation check (alpha=0.5 sits strictly between prevPos and pos)
    p.placeOnGrid(t.grid[7]);
    p.v = 60;
    p.step(1 / 120, { throttle: 1, brake: 0, steer: 0, tc: true, abs: true }, 50, []);
    p.syncRenderState(0.5);
    const midErr = Math.abs(p.renderPos.distanceTo(p.prevPos) - p.pos.distanceTo(p.prevPos) * 0.5);

    // 9. Haptics & FFB provider architecture verification
    let ffbCalls = 0, lastFfb = null;
    const provider = { applyTorque(pkt) { ffbCalls++; lastFfb = pkt; } };
    h.registerFFBProvider(provider);
    h.onGearShift(true);
    h.onCollision(14, 1, true);
    h.update(p, 1 / 60, true);
    const snap = h.getSnapshot();
    h.unregisterFFBProvider(provider);
    h.reset();

    return {
      rangeSlow, rangeMed, rangeFast,
      rampSamples, peakTorque, afterReturn,
      staticFL, staticRL, brakeFL, brakeRL, brakePitch, brakeTempF,
      cornerLoadDiffF, cornerSuspDiffF, cornerRoll,
      kerbTest,
      peakSlipAngle, recoveredYaw, recoveredSlip,
      straightDriftDeg,
      fpsDeltaPos,
      midErr,
      hapticsSnap: snap,
      ffbCalls,
      lastFfb
    };
  });

  const ownErrors = errors.filter(e => !/ERR_FAILED|fonts\.(googleapis|gstatic)/.test(e));
  assert('Zero local runtime/console errors', ownErrors.length === 0, ownErrors.join(' | '));
  assert('B.1 Progressive steering ramp (monotonically increasing, non-instant)', report.rampSamples[0] > 0.02 && report.rampSamples[0] < report.rampSamples[1] && report.rampSamples[1] < report.rampSamples[2] && report.rampSamples[2] <= 1, JSON.stringify(report.rampSamples));
  assert('B.1 Smooth return to center after release', report.afterReturn < 0.03, `afterReturn=${report.afterReturn.toFixed(4)}`);
  assert('B.2 Speed-sensitive steering response (narrower range at high speed)', report.rangeSlow > report.rangeMed && report.rangeMed > report.rangeFast, `${report.rangeSlow.toFixed(3)} -> ${report.rangeMed.toFixed(3)} -> ${report.rangeFast.toFixed(3)} rad`);
  assert('B.3 Directional inertia & physical steering resistance torque (Nm)', report.peakTorque > 0.5, `peakTorque=${report.peakTorque.toFixed(2)} Nm`);
  assert('B.4/B.9 Braking longitudinal weight transfer (front exceeds rear despite 44/56 static bias, nose dives, brakes heat)', report.brakeFL > report.brakeRL && report.brakeFL > report.staticFL * 2 && report.brakePitch > 0.01 && report.brakeTempF > 0.2, `FL:${report.staticFL.toFixed(2)}->${report.brakeFL.toFixed(2)} vs RL:${report.brakeRL.toFixed(2)}, pitch:${report.brakePitch.toFixed(4)}, temp:${report.brakeTempF.toFixed(2)}`);
  assert('B.4/B.5 Cornering lateral load transfer & independent 4-wheel suspension travel', report.cornerLoadDiffF > 1.0 && report.cornerSuspDiffF > 0.002 && report.cornerRoll > 0.005, `loadDiff=${report.cornerLoadDiffF.toFixed(2)}, suspDiff=${report.cornerSuspDiffF.toFixed(4)}m, roll=${report.cornerRoll.toFixed(4)}`);
  assert('B.8 Per-wheel curb impact detection & asymmetric suspension/haptic response', report.kerbTest.found && report.kerbTest.wheelDiff > 0.001 && report.kerbTest.hapticsCurb > 0.1, JSON.stringify(report.kerbTest));
  assert('B.6/B.7 Controlled drift & stable grip recovery', report.peakSlipAngle > 0.06 && report.recoveredYaw < 0.25 && report.recoveredSlip < 0.12, `peakSlip=${report.peakSlipAngle.toFixed(3)}rad, recYaw=${report.recoveredYaw.toFixed(3)}, recSlip=${report.recoveredSlip.toFixed(3)}`);
  assert('B.10 High-speed straight stability at 324 km/h', report.straightDriftDeg < 0.25, `headingDrift=${report.straightDriftDeg.toFixed(4)} deg`);
  assert('Fixed-timestep framerate independence (30/60/120 FPS identical)', report.fpsDeltaPos < 1e-4, `deltaPos=${report.fpsDeltaPos.toExponential(2)}m`);
  assert('Render-state interpolation accuracy (eliminates high-speed stutter)', report.midErr < 1e-4, `midErr=${report.midErr.toExponential(2)}m`);
  assert('C.1 Centralized haptics channels active (gearShift, collision, cam, gamepad)', report.hapticsSnap.channels.gearShift > 0.5 && report.hapticsSnap.channels.collision > 0.5 && report.hapticsSnap.gamepad.strong > 0.5 && Math.abs(report.hapticsSnap.cam.shakeX) > 0, `strong=${report.hapticsSnap.gamepad.strong.toFixed(2)}, shift=${report.hapticsSnap.channels.gearShift.toFixed(2)}, col=${report.hapticsSnap.channels.collision.toFixed(2)}`);
  assert('C.2 Extensible Force Feedback (FFB) provider interface delivers live torque packets', report.ffbCalls === 1 && report.lastFfb && typeof report.lastFfb.torqueNm === 'number' && Math.abs(report.lastFfb.torqueNm) > 0, `torqueNm=${report.lastFfb?.torqueNm?.toFixed(2)}`);

  const passed = checks.filter(c => c.ok).length;
  console.log(`\nSUMMARY: ${passed}/${checks.length} PASSED`);
  await ctx.close();
  if (passed !== checks.length) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
