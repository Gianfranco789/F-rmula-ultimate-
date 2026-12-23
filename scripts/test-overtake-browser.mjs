// Overtake (reglamento 2026) con la física real del juego, en una carrera de 10 coches con IA:
//  · un único punto de detección antes de la última curva; habilitado solo si se pasa a < 1 s del coche de delante
//  · nada en la 1.ª vuelta; la detección al final de la vuelta 1 ya habilita para la 2.ª
//  · la energía solo se gasta con el modo activo y la no usada se pierde en la siguiente detección
//  · cruzar la meta no recarga nada; activar/pausar con doble toque (jugador) reparte la carga
// Uso: node scripts/test-overtake-browser.mjs
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja&auto=race&autopilot=1&track=0`);
await page.waitForFunction(() => window.__game?.race && ['intro', 'lights', 'race'].includes(window.__game.race.phase), null, { timeout: 120000 });
let pass = 0, fail = 0;
const ok = (n, c, info) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${info === undefined ? '' : JSON.stringify(info)}`); };

const R = await page.evaluate(() => {
  const g = window.__game, race = g.race, t = race.track;
  const st = new Map();
  const out = { det: t.otDetect, N: t.N, crossings: 0, armed: 0, notArmed: 0, badArm: [], lap1Arm: 0, lineRefill: 0, drainInactive: 0, activeUnarmed: 0, carryOver: 0, activations: 0, used: 0 };
  for (const c of race.cars) st.set(c, { k: c.phys.otK, e: c.phys.overtakeEnergy, lap: c.phys.lap, armed: c.phys.otArmed });
  const step = 1 / 120;
  const total = 7.5 + 5 + 3 * 95;   // intro + semáforo + 3 vueltas de Monza con margen
  for (let s = 0; s < total && race.phase !== 'done'; s += step) {
    g.sim(step, step);
    if (!g.race) break;
    for (const c of race.cars) {
      const p = c.phys, o = st.get(c);
      if (p.otK !== o.k && o.k !== undefined) {
        out.crossings++;
        if (o.lap >= 1 && !p.finished) {
          const shouldArm = p.otGapAtDetect < 1 && !!p.carAhead;
          if (p.otArmed !== shouldArm) out.badArm.push({ gap: p.otGapAtDetect, armed: p.otArmed });
          if (p.otArmed) { out.armed++; if (Math.abs(p.overtakeEnergy - 1) > 1e-6) out.badArm.push({ refill: p.overtakeEnergy }); }
          else { out.notArmed++; if (o.e > .02 && p.overtakeEnergy > 0) out.carryOver++; }
        }
      } else {
        if (p.lap !== o.lap && p.overtakeEnergy > o.e + 1e-6) out.lineRefill++;
        if (p.overtakeEnergy < o.e - 1e-9 && !p.overtakeActive && !o.active) { if (p.finished) out.finishReset = (out.finishReset || 0) + 1; else { out.drainInactive++; (out.di = out.di || []).push({ e0: +o.e.toFixed(3), e1: +p.overtakeEnergy.toFixed(3), lap: p.lap, armed: p.otArmed, fin: p.finished }); } }   // (el paso en que se agota lo apaga)
      }
      if (p.lap <= 1 && p.otArmed && o.k === p.otK && o.lap <= 1 && !o.armed && p.otK === undefined) out.lap1Arm++;
      if (p.overtakeActive && !p.otArmed) out.activeUnarmed++;
      if (p.overtakeActive && !o.active) out.activations++;
      if (p.overtakeEnergy < o.e) out.used += o.e - p.overtakeEnergy;
      o.k = p.otK; o.e = p.overtakeEnergy; o.lap = p.lap; o.armed = p.otArmed; o.active = p.overtakeActive;
    }
  }
  // en la 1.ª vuelta nadie puede tener Overtake: se comprueba con una carrera nueva antes de la 1.ª detección
  return out;
});
ok('Punto de detección antes de la última curva (segunda mitad de la vuelta)', R.det > R.N * .45 && R.det < R.N, { det: R.det, N: R.N });
ok('Cada cruce de la detección habilita solo con < 1 s y carga nueva completa (0,5 MJ)', R.crossings > 10 && R.badArm.length === 0, { crossings: R.crossings, armed: R.armed, notArmed: R.notArmed, bad: R.badArm.slice(0, 3) });
ok('Con > 1 s en la detección la energía sobrante se pierde', R.carryOver === 0, R.carryOver);
ok('Cruzar la meta no recarga energía', R.lineRefill === 0, R.lineRefill);
ok('La energía solo baja con el modo activo; nunca activo sin habilitar', R.drainInactive === 0 && R.activeUnarmed === 0, { drainInactive: R.drainInactive, activeUnarmed: R.activeUnarmed, finishReset: R.finishReset || 0, ej: (R.di || []).slice(0, 4) });
ok('La IA usa el Overtake habilitado', R.activations > 0 && R.used > .3, { activations: R.activations, used: +R.used.toFixed(2) });

// 1.ª vuelta sin Overtake + jugador: doble toque activa y pausa, el gasto sigue al acelerador
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja&auto=race&track=0`);
await page.waitForFunction(() => window.__game?.race && window.__game.race.phase === 'intro', null, { timeout: 120000 });
const P = await page.evaluate(async () => {
  const { AIDriver } = await import('./js/ai.js');
  const g = window.__game, race = g.race, p = race.player.phys, t = race.track;
  race.player.ai = new AIDriver(p, .97, 0);
  const out = { lap1: [] };
  // durante toda la 1.ª vuelta (incluida la recta de meta tras la 1.ª detección) nadie puede activarlo
  for (let s = 0; s < 200; s += 1 / 60) {
    g.sim(1 / 60, 1 / 120);
    for (const c of race.cars) if (c.phys.lap <= 1 && (c.phys.overtakeActive || c.phys.overtakeAvailable)) out.lap1.push(c.team.abrev);
    if (race.cars.every(c => c.phys.lap >= 2)) break;
  }
  out.armedForLap2 = race.cars.filter(c => c.phys.otArmed).length;
  return out;
});
ok('Nadie puede usar Overtake en la 1.ª vuelta (sí queda habilitado para la 2.ª)', P.lap1.length === 0, { usos: P.lap1.slice(0, 3), habilitadosParaV2: P.armedForLap2 });

// jugador: doble toque (input.overtake = true durante un paso) activa y vuelve a pausar; sin acelerar casi no gasta
const T = await page.evaluate(() => {
  const g = window.__game, race = g.race, p = race.player.phys, others = race.cars.map(c => c.phys);
  race.player.ai = null;
  const run = (n, thr, ot) => { for (let i = 0; i < n; i++) { p.step(1 / 120, { throttle: thr, brake: 0, steer: 0, overtake: ot && i === 0, tc: true, abs: true }, race.time + 30, others); } };
  p.otArmed = true; p.overtakeEnergy = 1; p.overtakeActive = false; p.otK = 1e9; p.lap = Math.max(2, p.lap);   // sin cruzar detecciones durante la prueba
  run(1, 1, false); const before = p.overtakeActive;
  run(120, 1, true); const onAfterTap = p.overtakeActive, eFull = p.overtakeEnergy;           // 1 s a fondo
  run(1, 1, true); const offAfterTap = !p.overtakeActive, eAfterOff = p.overtakeEnergy;
  run(120, 1, false); const keptWhilePaused = Math.abs(p.overtakeEnergy - eAfterOff) < 1e-9;   // pausado: no gasta
  run(1, 1, true); run(119, 0, false); const eLift = p.overtakeEnergy;                          // activo sin acelerar
  return { before, onAfterTap, eFull: +eFull.toFixed(3), offAfterTap, keptWhilePaused, liftUse: +(eAfterOff - eLift).toFixed(3), fullUse: +(1 - eFull).toFixed(3) };
});
ok('Jugador: doble toque activa, segundo doble toque pausa y conserva la energía', !T.before && T.onAfterTap && T.offAfterTap && T.keptWhilePaused, T);
ok('Gasto ligado al acelerador (a fondo ≈ 1/6 por segundo; sin acelerar mucho menos)', Math.abs(T.fullUse - 1 / 6) < .02 && T.liftUse < T.fullUse * .3, T);

ok('Sin errores de página', errs.length === 0, errs.slice(0, 3));
console.log(`\n${pass}/${pass + fail} comprobaciones correctas`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
