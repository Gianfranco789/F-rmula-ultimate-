// Overtake según el reglamento deportivo FIA F1 2026 (art. B7.2), con la física real del juego y 10 coches con IA:
//  · una Línea de Detección antes de la última curva y una de Activación a su salida: solo se activa en la segunda, y solo si
//    se pasó la primera a < 1 s del coche de delante; dura hasta volver a cruzar la activación sin cumplirlo
//  · nada antes de que el líder cruce la detección por primera vez; nada con pista mojada ni con la carrera neutralizada;
//    libre en sesiones cronometradas
//  · una sola batería que dura toda la carrera: solo baja con el modo activo, solo sube al frenar o levantar el pie (o al
//    activarse el Overtake) y lo no usado se conserva
//  · sin Overtake habilitado el mismo botón da el Boost: menos potencia y menos gasto; la IA no lo usa
// Uso: node scripts/test-overtake-browser.mjs
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja&auto=race&autopilot=1&track=0&clima=seco`);
await page.waitForFunction(() => window.__game?.race && ['intro', 'lights', 'race'].includes(window.__game.race.phase), null, { timeout: 120000 });
let pass = 0, fail = 0;
const ok = (n, c, info) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${info === undefined ? '' : JSON.stringify(info)}`); };

const R = await page.evaluate(() => {
  const g = window.__game, race = g.race, t = race.track;
  const st = new Map();
  const out = { det: t.otDetect, act: t.otActiva, N: t.N, crossings: 0, activ: 0, armed: 0, notArmed: 0, badArm: [], early: 0, badPlace: [], badGain: [], lost: [], drainInactive: 0, aiBoost: 0, activations: 0, used: 0, regen: 0 };
  for (const c of race.cars) st.set(c, { k: c.phys.otK, ka: c.phys.otKA, e: c.phys.overtakeEnergy, armed: c.phys.otArmed });
  const step = 1 / 120, total = 7.5 + 5 + 3 * 95;   // intro + semáforo + 3 vueltas de Monza con margen
  let leader = false;
  for (let s = 0; s < total && race.phase !== 'done'; s += step) {
    g.sim(step, step);
    if (!g.race) break;
    for (const c of race.cars) {
      const p = c.phys, o = st.get(c), det = o.k !== undefined && p.otK !== o.k, act = o.ka !== undefined && p.otKA !== o.ka;
      if (det) { out.crossings++; o.gap = p.otGapAtDetect; o.ahead = !!p.carAhead; o.neu = p.otNeutral; if (p.lap >= 1) leader = true; }
      if (act && !p.finished && p.lap >= 1) {
        out.activ++; const should = o.gap < 1 && o.ahead && !o.neu && !p.otNeutral;
        if (p.otArmed !== should) out.badArm.push({ gap: o.gap, armed: p.otArmed });
        if (p.otArmed) { out.armed++; if (p.overtakeEnergy < .98) out.badArm.push({ carga: p.overtakeEnergy }); } else { out.notArmed++; if (p.overtakeEnergy < o.e - .01) out.lost.push([o.e, p.overtakeEnergy]); }
      } else if (p.otArmed && !o.armed) out.badPlace.push(p.index);         // se habilitó fuera de la línea de activación
      if (p.otArmed && !leader) out.early++;
      const de = p.overtakeEnergy - o.e;
      if (de < -1e-9 && !p.overtakeActive && !o.active) out.drainInactive++;
      if (de > 1e-9 && !act) { out.regen += de; if (p.brake <= .05 && p.throttle >= .1) out.badGain.push([p.brake, p.throttle, de]); }
      if (p.overtakeActive && !p.otArmed && !c.isPlayer) out.aiBoost++;
      if (p.overtakeActive && !o.active) out.activations++;
      if (de < 0) out.used -= de;
      o.k = p.otK; o.ka = p.otKA; o.e = p.overtakeEnergy; o.armed = p.otArmed; o.active = p.overtakeActive;
    }
  }
  return out;
});
ok('Detección antes de la última curva y activación después de ella', R.det > R.N * .45 && R.det < R.N && R.act > R.det + 5 && R.act < R.N * 1.1, { det: R.det, act: R.act, N: R.N });
ok('En la activación: habilitado solo con < 1 s en la detección y con la batería llena', R.crossings > 10 && R.armed > 0 && R.notArmed > 0 && R.badArm.length === 0, { cruces: R.crossings, armed: R.armed, notArmed: R.notArmed, bad: R.badArm.slice(0, 3) });
ok('Nunca se habilita fuera de la línea de activación ni antes de que el líder cruce la detección', R.badPlace.length === 0 && R.early === 0, { fuera: R.badPlace.slice(0, 3), antes: R.early });
ok('La energía no usada se conserva aunque se pase a > 1 s', R.lost.length === 0, R.lost.slice(0, 3));
ok('La batería solo sube frenando o levantando el pie, y solo baja con el modo activo', R.regen > 1 && R.badGain.length === 0 && R.drainInactive === 0, { recarga: +R.regen.toFixed(2), mal: R.badGain.slice(0, 3), bajaSola: R.drainInactive });
ok('La IA usa el Overtake habilitado y nunca el Boost', R.activations > 0 && R.used > .3 && R.aiBoost === 0, { activations: R.activations, used: +R.used.toFixed(2), boost: R.aiBoost });

// 1.ª vuelta sin Overtake + jugador: doble toque activa y pausa, el gasto sigue al acelerador
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja&auto=race&track=0&clima=seco`);
await page.waitForFunction(() => window.__game?.race && window.__game.race.phase === 'intro', null, { timeout: 120000 });
const P = await page.evaluate(async () => {
  const { AIDriver } = await import('./js/ai.js');
  const g = window.__game, race = g.race, p = race.player.phys, t = race.track;
  race.player.ai = new AIDriver(p, .97, 0);
  const out = { lap1: [] };
  // durante toda la 1.ª vuelta (incluida la recta de meta tras la 1.ª detección) nadie puede activarlo
  for (let s = 0; s < 200; s += 1 / 60) {
    g.sim(1 / 60, 1 / 120);
    for (const c of race.cars) if (c.phys.lap <= 1 && c.phys.progress + c.phys.frac < race.track.otDetect && (c.phys.otArmed || (c.phys.overtakeActive && c !== race.player))) out.lap1.push(c.team.abrev);
    if (race.cars.every(c => c.phys.lap >= 2)) break;
  }
  out.armedForLap2 = race.cars.filter(c => c.phys.otArmed).length;
  return out;
});
ok('Nadie tiene Overtake en la 1.ª vuelta antes de la detección (sí queda habilitado para la 2.ª)', P.lap1.length === 0 && P.armedForLap2 > 0, { usos: P.lap1.slice(0, 3), habilitadosParaV2: P.armedForLap2 });

// jugador: doble toque (input.overtake = true durante un paso) activa y vuelve a pausar; sin acelerar casi no gasta
const T = await page.evaluate(() => {
  const g = window.__game, race = g.race, p = race.player.phys, others = race.cars.map(c => c.phys);
  race.player.ai = null;
  const run = (n, thr, ot) => { for (let i = 0; i < n; i++) { p.step(1 / 120, { throttle: thr, brake: 0, steer: 0, overtake: ot && i === 0, tc: true, abs: true }, race.time + 30, others); } };
  p.otArmed = true; p.overtakeEnergy = 1; p.overtakeActive = false; p.otK = p.otKA = 1e9; p.otNeutral = false; p.lap = Math.max(2, p.lap);   // sin cruzar detecciones durante la prueba
  run(1, 1, false); const before = p.overtakeActive;
  run(120, 1, true); const onAfterTap = p.overtakeActive, eFull = p.overtakeEnergy;           // 1 s a fondo
  run(1, 1, true); const offAfterTap = !p.overtakeActive, eAfterOff = p.overtakeEnergy;
  run(120, 1, false); const keptWhilePaused = Math.abs(p.overtakeEnergy - eAfterOff) < 1e-9;   // pausado: no gasta
  run(1, 1, true); run(119, 0, false); const eLift = p.overtakeEnergy;                          // activo sin acelerar
  return { before, onAfterTap, eFull: +eFull.toFixed(3), offAfterTap, keptWhilePaused, liftUse: +(eAfterOff - eLift).toFixed(3), fullUse: +(1 - eFull).toFixed(3) };
});
ok('Jugador: doble toque activa, segundo doble toque pausa y conserva la energía', !T.before && T.onAfterTap && T.offAfterTap && T.keptWhilePaused, T);
ok('Gasto ligado al acelerador (a fondo ≈ 1/6 por segundo; sin acelerar mucho menos)', Math.abs(T.fullUse - 1 / 6) < .02 && T.liftUse < T.fullUse * .3, T);

// lo que se pidió: se puede volver a usar vuelta tras vuelta porque la batería se recarga
const B = await page.evaluate(() => {
  const g = window.__game, race = g.race, p = race.player.phys, others = race.cars.map(c => c.phys), D = 1 / 120, W = p.weather;
  const run = (s, i, ot) => { for (let n = 0; n < s / D; n++) { p.v = Math.max(p.v, 60); p.step(D, { throttle: 0, brake: 0, steer: 0, tc: true, abs: true, ...i, overtake: !!ot && n === 0 }, race.time + 30, others); } };
  const reset = () => { p.finished = false; p.otK = p.otKA = 1e9; p.overtakeActive = false; p.otNeutral = false; p.otArmed = false; }, o = {};
  reset(); p.overtakeEnergy = 1; run(1, { throttle: 1 }, true); o.boost = p.overtakeActive; o.gastoBoost = 1 - p.overtakeEnergy; o.potBoost = p.otPow / p.P.otPower;
  reset(); p.otArmed = true; p.overtakeEnergy = 1; run(1, { throttle: 1 }, true); o.gastoOT = 1 - p.overtakeEnergy; o.potOT = p.otPow / p.P.otPower;
  reset(); p.overtakeEnergy = 0; run(.1, { throttle: 1 }, true); o.vacia = p.overtakeActive; run(6, { brake: 1 }); o.recarga6s = p.overtakeEnergy; run(.1, { throttle: 1 }, true); o.otraVez = p.overtakeActive;
  reset(); p.otArmed = true; p.weather = { ...(W || {}), wet: .6, rain: .5, dryLine: 0, trackT: 24 }; run(.1, { throttle: 1 }); o.mojado = p.otArmed; p.weather = W;
  reset(); p.otArmed = true; p.overtakeEnergy = 1; p.otNeutral = true; run(.1, { throttle: 1 }, true); o.neutral = p.otArmed || p.overtakeActive;
  reset(); const ts = p.timedSession; p.timedSession = true; run(.1, { throttle: 1 }); o.crono = p.otArmed; p.timedSession = ts; return o;
});
ok('Sin Overtake el botón da el Boost: menos potencia y menos gasto', B.boost && B.potBoost > .3 && B.potBoost < .7 && B.potOT === 1 && B.gastoBoost < B.gastoOT * .7 && B.gastoBoost > 0, B);
ok('Batería vacía no activa; tras frenar se recarga y se puede usar otra vez', !B.vacia && B.recarga6s > .3 && B.otraVez, { recarga: B.recarga6s });
ok('Sin Overtake con pista mojada ni neutralización; libre en sesión cronometrada', !B.mojado && !B.neutral && B.crono, { mojado: B.mojado, neutral: B.neutral, crono: B.crono });

ok('Sin errores de página', errs.length === 0, errs.slice(0, 3));
console.log(`\n${pass}/${pass + fail} comprobaciones correctas`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
