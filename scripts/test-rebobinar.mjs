// Rebobinar: la carrera vuelve de verdad al instante guardado (todos los coches), se limita a 3 usos y no rompe lo que sigue.
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';
const server = await startServer(0, '127.0.0.1'), br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`); };
const p = await br.newPage({ viewport: { width: 640, height: 360 } }), errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja&auto=race&track=0&clima=seco&autopilot=1&nointro=1`); await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 90000 });
const r = await p.evaluate(() => {
  window.__freeze = true; const g = __game, R = g.race, B = R.reb, S = (n) => g.sim(n, 1 / 60), F = () => R.cars.map(c => [c.phys.progress + c.phys.frac, c.phys.v, c.phys.tyre.w[0].wear, c.phys.damage.total, c.phys.overtakeEnergy, c.phys.fuel]);
  while (R.phase !== 'race') S(1); const pronto = B.puede; S(25); const out = { pronto };
  // foto de referencia tomada junto a la copia del juego
  B.t = 9; S(1 / 60); const ref = F(), tRef = R.time, marca = B.L.length, sellos = B.L.at(-1);
  S(3); R.player.phys.damage.fw = .9; R.player.phys.damage.wheelOff[1] = true; R.player.phys.penalty = 5; out.gomaRef = R.player.phys.tyre.compound; out.gomaOtra = R.player.phys.tyre.compound = out.gomaRef === 'duro' ? 'blando' : 'duro'; const q = R.cars.find(c => !c.isPlayer); q.dnf = true; q.phys.retired = true; q.garage = true; q.model.root.visible = false; R.vsc = { t: 0, dur: 15, over: 0, car: q, k: .62, ending: 0 }; S(2.9);
  const antes = R.time; out.ok = B.empezar(); let k = 0; while (B.act && k++ < 400) S(1 / 60); const v = F();
  out.t = [tRef, antes, R.time]; out.volvio = antes - R.time; out.difPos = Math.max(...v.map((x, i) => Math.abs(x[0] - ref[i][0]) * R.track.ds)); out.dano = R.player.phys.damage.fw; out.rueda = R.player.phys.damage.wheelOff[1]; out.pen = R.player.phys.penalty; out.goma = R.player.phys.tyre.compound; out.n = R.cars.length; out.vuelve = !q.dnf && !q.phys.retired && !q.garage && q.model.root.visible && !R.vsc;
  S(20); out.sigue = R.cars.every(c => [c.phys.pos.x, c.phys.pos.z, c.phys.v].every(Number.isFinite)) && R.time > antes; out.corren = R.cars.filter(c => c.phys.v > 15).length; const p0 = R.player.phys.progress; S(3); out.avanza = R.player.phys.progress > p0;
  let usos = 1; while (usos < 9) { S(4); if (!B.empezar()) break; usos++; while (B.act) S(1 / 60); } out.usos = usos;
  const t0 = performance.now(); for (let i = 0; i < 40; i++) { B.t = 9; B.quedan = 1; B.guardar(.01); } out.ms = (performance.now() - t0) / 40; return out;
});
ok('Al largar todavía no hay adónde volver', r.pronto === false);
ok('Vuelve unos 6 s atrás', r.ok && r.volvio > 5 && r.volvio < 7.2, r.volvio.toFixed(2) + ' s'); ok('Todos los coches quedan donde estaban', r.difPos < 60, `${r.n} coches, diferencia máx. ${r.difPos.toFixed(1)} m con la foto de referencia (Δt ${(r.t[2] - r.t[0]).toFixed(2)} s)`);
ok('Deshace daños, sanción y cambio de goma', r.dano < .5 && !r.rueda && r.pen === 0 && r.goma === r.gomaRef && r.goma !== r.gomaOtra, [r.dano, r.rueda, r.pen, r.goma, r.gomaRef]);
ok('Vuelve el rival retirado y se levanta la neutralización', r.vuelve); ok('La carrera sigue normal', r.sigue && r.avanza && r.corren >= r.n - 2, `${r.corren}/${r.n} a ritmo`); ok('Solo 3 por carrera', r.usos === 3, String(r.usos)); ok('Guardar no frena el juego', r.ms < 6, r.ms.toFixed(2) + ' ms cada medio segundo'); ok('Sin errores', !errs.length, errs.slice(0, 2));
console.log(`${pass}/${pass + fail} comprobaciones de rebobinar`); await br.close(); server.close(); process.exit(fail ? 1 : 0);
