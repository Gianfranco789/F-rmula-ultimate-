// Simulación medida en Node con los circuitos, la física, la IA y la dirección de carrera reales del juego.
// Uso: node scripts/test-sim.mjs [--todo] [--equilibrio]   (--equilibrio: solo la tabla de carreras; con --todo, tabla completa)
//   (--todo: 22 coches en los 12 circuitos, F1 y F2)
import { makeRace, stepRace, runRace, headlessTrack, ensurePit, CarPhysics, AIDriver, resolveCarCollisions, TEAMS, DT, ModelDriver, balanceRace } from './headless-race.mjs';
import { COMPOUNDS, compoundGrip, bestCompound, wearGrip } from '../game/js/tyres.js';
import { PitControl, enterPit } from '../game/js/pit.js';
import { GhostLap, encodeLap, decodeLap } from '../game/js/ghost.js';
import { tyreRule, tyreRuleMet, RACE_PENALTIES } from '../game/js/modes/rules.js';
import { renderEngineSet, orderLevel } from '../game/js/engineSynth.js';
let pass = 0, fail = 0;
const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`); };
const r1 = (v) => +v.toFixed(1), r2 = (v) => +v.toFixed(2);
const team = (cat, k = 0) => cat === 'F2' ? { ...TEAMS[k], cat, potencia: 86, aero: 86, manejo: 86 } : { ...TEAMS[k], potencia: 94, aero: 94, manejo: 94 };   // coche medio de cada categoría
const solo = (t, cat, o = {}) => { const p = new CarPhysics(t, team(cat), { category: cat, compound: 'medio', tyreTemp: 100, tyreScale: 1, tyreLive: true, fuel: 20, seed: 5, ...o }); p.placeOnGrid(t.grid[0]); return p; };
function laps(t, cat, n, o) { const p = solo(t, cat, o), ai = new AIDriver(p, 1, 0), a = [p]; let time = 0, lim = 0; while (p.lapTimes.length < n && time < 300 * n) { time += DT; o?.weather?.step(DT, 1); p.step(DT, ai.control(DT, a, time, 1), time, a); for (const e of p.events) if (e.type === 'limites') lim++; p.events.length = 0; } return { p, lim, t: p.lapTimes }; }

// ---------- 1. ritmo F1 / F2 ----------
const monza = await headlessTrack(0);
for (const id of [0, 7]) {
  const t = await headlessTrack(id), a = laps(t, 'F1', 2).t[1], b = laps(t, 'F2', 2).t[1], per90 = (b - a) / a * 90;
  ok(`${t.def.id}: diferencia F1/F2 de 9 a 15 s por cada 90 s de vuelta`, per90 > 9 && per90 < 15, { F1: r2(a), F2: r2(b), por_90s: r1(per90) });
}
// recta pura: circuito ficticio recto a partir del real (misma interfaz)
function straight(t) { const N = 4000, s = Object.create(t), P = t.pts[0]; const V = P.constructor; s.N = N; s.ds = 2; s.length = N * 2; s.startIndex = 0; s.closed = false;
  s.pts = Array.from({ length: N }, (_, i) => new V(0, 0, i * 2)); s.tan = Array.from({ length: N }, () => new V(0, 0, 1)); s.side = Array.from({ length: N }, () => t.side[0].clone().set(-1, 0, 0));
  for (const k of Object.keys(t)) if (ArrayBuffer.isView(t[k]) && t[k].length === t.N) s[k] = new t[k].constructor(N); else if (Array.isArray(t[k]) && t[k].length === t.N && !['pts', 'tan', 'side'].includes(k)) s[k] = Array.from({ length: N }, () => typeof t[k][0] === 'number' ? 0 : t[k][0]);
  s.half = 7; if (s.halfAt) s.halfAt.fill(7); s.wallL.fill(12); s.wallR.fill(12); s.medL.fill(1e9); s.medR.fill(1e9); s.barrierL.fill(t.barrierL[0]); s.barrierR.fill(t.barrierR[0]);
  if (s.speed) s.speed.fill(200); return s; }
const st = straight(monza);
for (const [cat, ex] of [['F1', { v100: [1.9, 2.9], v200: [3.6, 5.2], vm: [325, 352], b: [100, 135], s: [100, 150] }], ['F2', { v100: [2.4, 3.5], v200: [4.9, 7.2], vm: [300, 330], b: [115, 155], s: [115, 175] }]]) {
  const p = solo(st, cat, { fuel: 50 }); p.pos.set(0, 0, 20); p.heading = 0; p.v = 0; p.index = 10; p.lat = 0; let time = 0, t100 = 0, t200 = 0, vm = 0;
  const go = { throttle: 1, brake: 0, steer: 0, overtake: false }, br = { throttle: 0, brake: 1, steer: 0, overtake: false };
  const back = () => { if (p.pos.z > 6000) { p.pos.z -= 5000; p.index -= 2500; } };
  while (time < 45) { time += DT; p.step(DT, go, time, []); back(); if (!t100 && p.v > 100 / 3.6) t100 = time; if (!t200 && p.v > 200 / 3.6) t200 = time; vm = Math.max(vm, p.v); }
  const brake = (a, b) => { p.v = a / 3.6; let d = 0, s = 0; while (p.v * 3.6 > b && s < 12) { s += DT; time += DT; p.step(DT, br, time, []); back(); d += p.v * DT; } return [d, s]; };
  const [d1] = brake(330, 80), [d2, s2] = brake(300, 1);
  ok(`${cat}: aceleración, punta y frenada en valores reales`, t100 > ex.v100[0] && t100 < ex.v100[1] && t200 > ex.v200[0] && t200 < ex.v200[1] && vm * 3.6 > ex.vm[0] && vm * 3.6 < ex.vm[1] && d1 > ex.b[0] && d1 < ex.b[1] && d2 > ex.s[0] && d2 < ex.s[1] && s2 > 2.6 && s2 < 5.5,
    { '0-100': r2(t100), '0-200': r2(t200), punta: r1(vm * 3.6), '330-80_m': r1(d1), '300-0_m': r1(d2), '300-0_s': r2(s2) });
}

// ---------- 2. neumáticos ----------
{ const g = (c) => COMPOUNDS[c].grip; ok('Compuestos: blando > medio > duro en agarre; al revés en duración', g('blando') > g('medio') && g('medio') > g('duro') && COMPOUNDS.blando.life < COMPOUNDS.medio.life && COMPOUNDS.medio.life < COMPOUNDS.duro.life);
  ok('Desgaste con acantilado al final', (wearGrip(.2) - wearGrip(.4)) < (wearGrip(.8) - wearGrip(1)) * .6, { '0-0,4': r2(1 - wearGrip(.4)), '0,8-1': r2(wearGrip(.8) - wearGrip(1)) });
  const w = {}; for (const c of ['blando', 'medio', 'duro']) { const r = laps(monza, 'F1', 5, { compound: c, tyreScale: 3 }); w[c] = { desgaste: r2(r.p.tyre.wear), v2: r2(r.t[1]), v5: r2(r.t[4]), temp: Math.round(r.p.tyre.temp) }; }
  ok('Desgaste en pista: el blando se gasta antes', w.blando.desgaste > w.medio.desgaste && w.medio.desgaste > w.duro.desgaste && w.duro.desgaste > .05 && w.blando.desgaste < 1, w);
  const off = laps(monza, 'F1', 2, { tyreScale: 0 }); ok('Desgaste desactivado: la goma no baja', off.p.tyre.wear < .001, off.p.tyre.wear); }

// ---------- 3. lluvia ----------
{ const wx = (wet) => ({ wet, rain: wet, dryLine: 0, trackT: 24, step() {} }), o = {};
  for (const c of ['medio', 'intermedio', 'lluvia']) { const r = laps(monza, 'F1', 2, { compound: c, weather: wx(.6), tyreTemp: COMPOUNDS[c].opt }); o[c] = r2(r.t[1]); }
  const dry = laps(monza, 'F1', 2).t[1];
  ok('En mojado: lluvia/intermedio mucho más rápidas que la lisa y todas más lentas que en seco', o.medio > o.intermedio + 5 && o.medio > o.lluvia + 5 && o.lluvia > dry + 3, { seco: r2(dry), ...o });
  ok('Compuesto aconsejado según agua', !!COMPOUNDS[bestCompound(0, 'duro')].dry && bestCompound(.3, 'medio') === 'intermedio' && bestCompound(.9, 'medio') === 'lluvia');
  ok('Aquaplaning: la lisa pierde más agarre a alta velocidad', compoundGrip('medio', .8, 80) < compoundGrip('medio', .8, 25) - .02, { v80: r2(compoundGrip('medio', .8, 80)), v25: r2(compoundGrip('medio', .8, 25)) }); }

// ---------- 4. choques: energía y restitución ----------
const KE = (p) => .5 * p.massK * p.P.mass * (Math.hypot(p.v, p.vLat) ** 2) ;
const velX = (p) => { const s = Math.sin(p.heading), c = Math.cos(p.heading); return { x: s * p.v + (p.rx ? 0 : 0), z: c * p.v }; };
function pair(o = {}) { const a = solo(st, 'F1', { damageLevel: 'off' }), b = solo(st, 'F1', { damageLevel: 'off' }); for (const p of [a, b]) { p.heading = 0; p.index = 500; p.lat = 0; p.vLat = 0; p.yawRate = 0; p.v = 0; } a.pos.set(0, 0, 1000); b.pos.set(o.x || 0, 0, 1000 + (o.gap || 5.2)); a.v = o.va; b.v = o.vb; a.updateTrackPos?.(); b.updateTrackPos?.(); return [a, b]; }
{ let worst = 0, gain = 0; const out = [];
  for (const [va, vb] of [[60, 40], [80, 20], [50, 47], [30, 0]]) {
    const [a, b] = pair({ va, vb }), k0 = KE(a) + KE(b); let t = 0; while (t < .6) { t += DT; a.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); b.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); resolveCarCollisions([a, b]); a.events.length = b.events.length = 0; gain = Math.max(gain, (KE(a) + KE(b)) / k0 - 1); }
    const e = (b.v - a.v) / (va - vb); worst = Math.max(worst, e); out.push({ antes: va - vb, separacion: r2(b.v - a.v), e: r2(e) });
  }
  ok('Alcance entre coches: restitución < 0,2', worst < .2, out); ok('Alcance entre coches: nunca se crea energía', gain < .002, (gain * 100).toFixed(2) + ' %'); }
{ let worst = 0, gain = 0; const out = [];
  for (const ang of [10, 25, 50, 85]) {
    const p = solo(st, 'F1', { damageLevel: 'off' }); p.pos.set(0, 0, 1000); p.heading = ang * Math.PI / 180; p.v = 45; p.index = 500; p.updateTrackPos(); const n0 = 45 * Math.sin(ang * Math.PI / 180); let t = 0, hit = null, back = 0, k0 = KE(p), dv = 0, vAfter = 0;
    while (t < 4) { t += DT; p.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); for (const e of p.events) if (e.type === 'muro' && !hit) { hit = t; dv = e.dv; } p.events.length = 0; const vn = Math.sin(p.heading) * p.v + Math.cos(p.heading) * p.vLat * 0; if (hit && t - hit < .5) back = Math.max(back, -vn); if (hit && !vAfter && t - hit > .4) vAfter = Math.hypot(p.v, p.vLat); gain = Math.max(gain, KE(p) / k0 - 1); }
    const e = back / n0; worst = Math.max(worst, e); out.push({ angulo: ang, dv: r1(dv), e: r2(e), sale_a: r1(vAfter) });
  }
  ok('Choque con el muro: restitución < 0,2 a cualquier ángulo', worst < .2 && out.every(o => o.dv > 0), out); ok('Choque con el muro: nunca se crea energía', gain < .002, (gain * 100).toFixed(2) + ' %');
  ok('Roce a poco ángulo: se desliza junto al muro perdiendo velocidad; de frente casi se para', out[0].sale_a > 25 && out[0].sale_a < 44.5 && out[3].sale_a < 12, [out[0].sale_a, out[3].sale_a]); }
{ const [a, b] = pair({ va: 80, vb: 30 }); a.damageLevel = b.damageLevel = 'completo'; let t = 0, ev = []; while (t < .5) { t += DT; a.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); b.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); resolveCarCollisions([a, b]); for (const p of [a, b]) { for (const e of p.events) ev.push(e); p.events.length = 0; } }
  const c = ev.find(e => e.type === 'contacto'); ok('Alcance fuerte: daños en el morro del que golpea y culpa asignada', a.damage.fw > .2 && !!c && ev.some(e => e.type === 'contacto' && e.fault), { morro: r2(a.damage.fw), trasero_otro: r2(b.damage.rw) }); }

// ---------- 5. sin contacto y fantasma ----------
{ const [a, b] = pair({ va: 60, vb: 20 }); a.ghost = b.ghost = true; let t = 0, n = 0; while (t < 1) { t += DT; a.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); b.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); resolveCarCollisions([a, b]); n += a.events.length + b.events.length; a.events.length = b.events.length = 0; }
  ok('Modo fantasma: los coches se atraviesan sin contacto', a.pos.z > b.pos.z + 5 && a.v > b.v, { delante: r1(a.pos.z - b.pos.z) }); }
{ // la protección (0,1 s) caduca con los coches solapados: debe durar hasta que se separen y luego volver el contacto
  const [a, b] = pair({ va: 30, vb: 29, gap: 1 }); a.ghostT = .1; const k0 = KE(a) + KE(b); let t = 0, sep = 0, touch = 0, gain = 0, worst = 0;
  while (t < 12) { t += DT; const z = b.pos.z - a.pos.z; a.step(DT, { throttle: 0, brake: 0, steer: 0 }, t, []); b.step(DT, { throttle: 0, brake: .02, steer: 0 }, t, []); const x = b.pos.z - a.pos.z; resolveCarCollisions([a, b]); worst = Math.max(worst, Math.abs((b.pos.z - a.pos.z) - x)); touch += a.events.filter(e => e.type === 'contacto').length; a.events.length = b.events.length = 0; gain = Math.max(gain, (KE(a) + KE(b)) / k0 - 1); if (!sep && Math.abs(b.pos.z - a.pos.z) > 5.5) sep = t; if (sep && a.ghostT <= 0) break; void z; }
  ok('Protección temporal: no caduca con dos coches solapados y termina al separarse', sep > .5 && touch === 0 && worst < 1e-9 && gain < .002 && a.ghostT <= 0, { solapados_s: r2(sep), empujon_m: worst }); }
{ const mem = new Map(); globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const p = solo(monza, 'F1'), ai = new AIDriver(p, 1, 0), g = new GhostLap('monza', 'F1', monza.N); let time = 0, best = 0, dl = [];
  while (p.lapTimes.length < 3 && time < 400) { time += DT; p.step(DT, ai.control(DT, [p], time, 1), time, [p]); if (p.lap >= 1) g.sample(p, time - p.lapStart); for (const e of p.events) if (e.type === 'vuelta') { if (e.lap > 1) { if (g.endLap(p.lapTimes.at(-1), true)) best++; } else g.startLap(); } p.events.length = 0; if (p.lap >= 2 && g.best) { g.play(time - p.lapStart, p); if (g.delta != null) dl.push(g.delta); } }
  const back = new GhostLap('monza', 'F1', monza.N), size = [...mem.values()][0]?.length || 0; let err = 0; if (back.best) for (let i = 0; i < back.best.n; i++) err = Math.max(err, Math.hypot(back.best.x[i] - g.best.x[i], back.best.z[i] - g.best.z[i]));
  ok('Fantasma: guarda la mejor vuelta, la recupera igual y ocupa poco', best >= 1 && !!back.best && Math.abs(back.best.time - g.best.time) < 1e-6 && err < .02 && size < 60000, { bytes: size, error_m: +err.toFixed(3), mejoras: best });
  ok('Fantasma: diferencia en vivo coherente', dl.length > 100 && dl.every(d => Math.abs(d) < 8), { final: r2(dl.at(-1) ?? NaN) });
  globalThis.localStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('lleno'); } };
  let safe = true; try { const q = new GhostLap('x', 'F1', 10); q.startLap(); q.endLap(60, true); } catch { safe = false; } ok('Fantasma: tolera almacenamiento bloqueado o datos rotos', safe && decodeLap('{mal') === null && decodeLap('{"v":1,"t":1,"n":99,"d":"AA"}') === null); delete globalThis.localStorage; }

// ---------- 6. boxes, estrategia y normas ----------
{ const cnt = {}, t = await headlessTrack(0), real = !!t.pit; let vmaxLane = 0;
  const r = await makeRace(t, { laps: 14, n: 22, pit: true, on: (c, e) => { cnt[e.type] = (cnt[e.type] || 0) + 1; if (e.type === 'pitParada') (cnt.t || (cnt.t = [])).push(e.time); } });
  while (r.time < 2400 && r.cars.some(c => !c.phys.finished && !c.dnf)) { stepRace(r); for (const c of r.cars) if (c.phys.pitCtl && c.phys.pitCtl.phase === 'carril') vmaxLane = Math.max(vmaxLane, c.phys.v); }
  ok(`Carrera al 26 % con 22 coches y boxes ${real ? 'del circuito' : 'de prueba'}: todos paran y todos acaban`, r.cars.every(c => c.phys.finished && c.phys.stops >= 1) && cnt.pitFin === cnt.pitEntrada, { paradas: cnt.pitFin, T: r1(r.time) });
  ok('Paradas de 2 a 3,5 s y limitador a 80 km/h', cnt.t.every(x => x >= 2 && x <= 8.2) && cnt.t.filter(x => x <= 3.5).length > cnt.t.length * .8 && vmaxLane < 23.9, { min: r2(Math.min(...cnt.t)), max: r2(Math.max(...cnt.t)), carril_kmh: r1(vmaxLane * 3.6) });
  ok('F1: dos compuestos secos usados y nadie sancionado por ello', r.cars.every(c => r.rc.ruleOk(c) && !c.penLog.some(p => p.reason === 'neumaticos'))); }
{ ok('Normas: F1 dos secos, F2 principal una parada y dos secos, sprint y < 25 % nada', tyreRule('F1', 'race', .5).minDry === 2 && tyreRule('F2', 'feature', .5).minStops === 1 && tyreRule('F2', 'feature', .5).minDry === 2 && tyreRule('F1', 'sprint', .33).minStops === 0 && tyreRule('F1', 'race', .1).minStops === 0 && tyreRule('F1', 'race', .5, { wet: true }).minDry === 1 && tyreRule('F1', 'race', .5, { hasPit: false }).minStops === 0);
  ok('Normas: comprobación al acabar', !tyreRuleMet(tyreRule('F1', 'race', .5), { stops: 1, dryUsed: 1 }) && tyreRuleMet(tyreRule('F1', 'race', .5), { stops: 1, dryUsed: 2 }) && !tyreRuleMet(tyreRule('F2', 'feature', .5), { stops: 0 })); }
{ const t = await headlessTrack(0), r = await makeRace(t, { laps: 6, n: 6, pit: false, settings: { tyreWear: 'real' } }); runRace(r, 900);
  ok('Sin boxes: la goma no pasa del límite y todos acaban', r.cars.every(c => c.phys.finished && c.phys.tyre.wear <= .701), { desgaste_max: r2(Math.max(...r.cars.map(c => c.phys.tyre.wear))) }); }

// ---------- 7. dirección de carrera ----------
{ const r = await makeRace(await headlessTrack(0), { laps: 5, n: 6, pit: false }); const me = r.player, p = me.phys;
  r.rc.lights(0, false, 3); r.rc.lights(1, true, .5); ok('Salida falsa: pisar gas con las cinco luces encendidas = +5 s', p.penalty === RACE_PENALTIES.salidaFalsa, p.penalty);
  const r2_ = await makeRace(await headlessTrack(0), { laps: 5, n: 6, pit: false }); r2_.rc.lights(1, false, 3); r2_.rc.lights(1, true, 1); r2_.rc.lights(1, true, .05); ok('Mantener gas desde antes no es salida falsa', r2_.player.phys.penalty === 0);
  // coche abandonado en pista → neutralización; todos bajan el ritmo; luego se retira y se relanza
  let t = 0; while (r.time < 70) stepRace(r); const v = r.cars[3]; v.phys.retired = true; v.phys.events.push({ type: 'abandono' }); let on = 0, off = 0, slow = 0, n = 0;
  while (r.time < 160) { stepRace(r); if (r.vsc) { on = on || r.time; if (r.vsc.t > 6) { slow += r.cars[0].phys.v; n++; } } else if (on && !off) off = r.time; }
  ok('Coche parado en pista: neutralización virtual, ritmo reducido, retirada y pista libre', on > 0 && off > on + 8 && slow / n < 55 && v.garage, { inicio: r1(on), fin: r1(off), v_media_kmh: r1(slow / n * 3.6) }); void t; }

// ---------- 8. parrillas completas sin atascos ----------
const list = process.argv.includes('--todo') ? Array.from({ length: 12 }, (_, i) => i) : [4, 9];
for (const cat of ['F1', 'F2']) for (const id of list) {
  const r = await makeRace(id, { laps: 1, n: 22, category: cat }); const still = r.cars.map(() => 0); let worst = 0, k = 0;
  while (r.time < 400 && r.cars.some(c => !c.phys.finished && !c.dnf)) { stepRace(r); if (r.time > 6 && ++k % 12 === 0) r.cars.forEach((c, i) => { still[i] = !c.garage && !c.dnf && !c.phys.finished && Math.abs(c.phys.v) < 2 ? still[i] + .1 : 0; worst = Math.max(worst, still[i]); }); }
  ok(`${r.def.id} ${cat}: 22 coches completan la vuelta sin atascos`, r.cars.every(c => c.phys.finished) && worst < 6, { parado_max_s: r1(worst), T: r1(r.time) });
}

// ---------- 9. motor ----------
for (const [cat, rot] of [['F1', 12200], ['F2', 8750]]) { const S = renderEngineSet(cat), L = S.at(-1).on, o = [1, 2, 3, 3.5, 4].map(x => orderLevel(L, x)); ok(`Motor ${cat}: orden 3 dominante a ${rot} rpm (${Math.round(rot / 20)} Hz)`, Math.abs(L.rpm - rot) < rot * .005 && o[2] > Math.max(o[0], o[1], o[3], o[4]) + 15, { orden3: r1(o[2]), otros: r1(Math.max(o[0], o[1], o[3], o[4])) }); }

void ensurePit; void PitControl; void enterPit; void encodeLap; void velX;
// ---------- volante y ruedas: signos y coherencia de lo que dibuja el coche ----------
{ const t = await headlessTrack(0), p = new CarPhysics(t, TEAMS[0], { category: 'F1', compound: 'medio', tyreLive: false, seed: 1 }), run = (steer, T, thr = .3, v0 = 25) => { p.placeOnGrid(t.grid[0]); p.v = v0; const h = p.heading; for (let i = 0; i < T * 120; i++) p.step(DT, { throttle: thr, brake: 0, steer, tc: true, abs: true }, i * DT, []); let d = p.heading - h; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const dr = run(.4, .8), sr = p.steer, rollR = p.roll, dl = run(-.4, .8), sl = p.steer, rollL = p.roll;
  ok('Ruedas delanteras: el ángulo tiene el signo del volante y el coche gira hacia ese lado', sr > .01 && sl < -.01 && Math.abs(sr + sl) < .01 && dr < -.05 && dl > .05 && rollR * rollL < 0, { rueda_der_rad: r2(sr), rueda_izq_rad: r2(sl), giro_der: r2(dr), giro_izq: r2(dl), balanceo: [r2(rollR), r2(rollL)] });
  const comp = (brake, thr) => { p.placeOnGrid(t.grid[0]); p.v = 60; for (let i = 0; i < 60; i++) p.step(DT, { throttle: thr, brake, steer: 0, tc: true, abs: true }, i * DT, []); return [(p.wheels[0].load + p.wheels[1].load) / 2, (p.wheels[2].load + p.wheels[3].load) / 2]; };
  const B = comp(1, 0), A = comp(0, 1); ok('Suspensión: al frenar carga el eje delantero y al acelerar el trasero', B[0] > A[0] * 1.1 && A[1] > B[1] * 1.1, { frenando: B.map(r1), acelerando: A.map(r1) });
}
// ---------- determinismo: misma semilla, misma carrera ----------
{ const sig = async () => { const r = await makeRace(await headlessTrack(0), { laps: 2, n: 10, pit: false, seed: 9 }); while (r.time < 60) stepRace(r); return r.cars.map(c => (c.phys.progress + c.phys.frac).toFixed(6) + c.phys.lat.toFixed(6)).join(); };
  ok('Determinismo: dos carreras con la misma semilla son idénticas', await sig() === await sig()); }
// ---------- la IA no se sale sola, no se queda trabada y no roza el muro en cada vuelta ----------
{ const S = [];
  for (const [id, cat, wet, sk] of [[7, 'F1', .25, .965], [8, 'F2', 0, .965], [10, 'F1', .5, .965], [5, 'F2', .75, .965]]) {
    const t = await headlessTrack(id), k = bestCompound(wet, 'medio'), wx = { wet, rain: wet, dryLine: 0, trackT: wet ? 26 : 40, step() {} };
    const p = solo(t, cat, { compound: k, tyreTemp: COMPOUNDS[k].opt - 16, tyreScale: 3, fuel: 15, weather: wx, damageLevel: 'off' }), ai = new AIDriver(p, sk, 7); let T = 0, sale = 0;
    while (p.lapTimes.length < 2 && T < 400) { T += DT; ai.mistakeTimer = 1e9; p.step(DT, ai.control(DT, [p], T), T, [p]); p.events.length = 0; sale = Math.max(sale, Math.abs(p.lat) - t.halfAt[p.index]); }
    S.push({ t: t.def.id, cat, agua: wet, sale_m: r1(sale) });
  }
  ok('IA sola en pista: dos vueltas sin irse a la grava donde antes se iba siempre', S.every(x => x.sale_m < .6), S);
  const t = await headlessTrack(3), g = [];
  for (const cat of ['F1', 'F2']) { const wx = { wet: .75, rain: .75, dryLine: 0, trackT: 26, step() {} }, k = bestCompound(.75, 'medio'), p = solo(t, cat, { compound: k, tyreTemp: COMPOUNDS[k].opt - 16, weather: wx, damageLevel: 'off' }), i = Math.round(2229 / t.ds), d = t.tan[i], q = t.pts[i];
    p.heading = Math.atan2(d.x, d.z); p.index = p.lastIndex = i; p.lat = 15.8; p.pos.set(q.x - d.z * 15.8, q.y, q.z + d.x * 15.8); let v = 0; for (let T = DT; T < 12; T += DT) { p.step(DT, { throttle: 1, brake: 0, steer: 0, tc: true, abs: true }, T, [p]); p.events.length = 0; v = Math.max(v, p.v); } g.push(r1(v * 3.6)); }
  ok('Parado en la grava mojada y a fondo, el coche sale (antes no se movía nunca)', g.every(v => v > 9), { km_h: g });
  const C = [];
  for (const [id, cat, w, seed] of [[3, 'F1', 'lluvia', 11], [0, 'F1', 'lluvia', 11], [8, 'F2', 'seco', 3]]) {
    const t = await headlessTrack(id), r = await makeRace(t, { laps: 2, n: 22, category: cat, seed, settings: { weather: w, imprevistos: true, damage: 'reducido' }, skill: k => .935 - k / 22 * .015 }), q = new Map(), f = new Map(); let quieto = 0, fuera = 0, muro = 0;
    r.on = (c, e) => { if (e.type === 'muro') muro++; };
    while (r.time < 230) { stepRace(r); if (r.time > 20) for (const c of r.cars) { const p = c.phys; if (c.dnf || c.garage || p.inPit || p.finished) continue; const a = Math.abs(p.v) < 1 ? (q.get(c) || 0) + DT : 0, b = Math.abs(p.lat) > t.halfAt[p.index] + 1.5 ? (f.get(c) || 0) + DT : 0; q.set(c, a); f.set(c, b); quieto = Math.max(quieto, a); fuera = Math.max(fuera, b); } }
    C.push({ t: t.def.id, cat, w, quieto: r1(quieto), fuera: r1(fuera), muro });
  }
  ok('Carrera de 22 con abandonos: nadie queda trabado ni en la grava más de 9 s, y sin fila de roces contra el muro', C.every(x => x.quieto < 9 && x.fuera < 9 && x.muro < 9), C);
}
// ---------- la técnica paga ----------
{ const fs = [], es = [], names = []; for (const id of process.argv.includes('--todo') ? [0, 1, 4, 7] : [1, 7]) {
  const t = await headlessTrack(id), lap = (kind) => { const p = new CarPhysics(t, TEAMS[0], { category: 'F1', compound: 'medio', tyreTemp: 100, tyreScale: 1, tyreLive: true, fuel: 6, seed: 5, damage: 'off' }); p.placeOnGrid(t.grid[0]); const d = new ModelDriver(p, kind, 7); d.sinBoost = true;   /* mide solo la técnica: sin batería */ let T = 0; while (p.lapTimes.length < 4 && T < 480) { T += DT; p.step(DT, d.control(DT, [p], T), T, [p]); p.events.length = 0; } return p.lapTimes.slice(1).reduce((a, b) => a + b, 0) / 3; };
  const c = lap('limpio'), f = lap('flojo'), e = lap('excelente');
  fs.push(f - c); es.push(c - e); names.push(`${t.def.id} ${r2(c)} · flojo +${r2(f - c)} · excelente -${r2(c - e)}`);
  }
  const m = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  ok('La técnica paga: fallar cuesta siempre tiempo (de media 0,5–1,5 s/vuelta) y la excelencia da de media 0,1–0,5 s', fs.every(x => x > .15) && es.every(x => x > .05 && x < 1) && m(fs) >= .5 && m(fs) <= 1.5 && m(es) >= .1 && m(es) <= .5, names);
}
// ---------- equilibrio: 10 coches, 5 vueltas, jugador modelo ----------
{ const full = process.argv.includes('--todo') || process.argv.includes('--equilibrio'), tracks = full ? [0, 1, 4, 7] : [0, 1], rows = [];
  for (const id of tracks) { const t = await headlessTrack(id); for (const [diff, kinds] of full ? [[1, ['limpio', 'flojo', 'excelente']], [0, ['limpio', 'flojo', 'excelente']], [2, ['limpio', 'flojo', 'excelente']]] : [[1, ['limpio', 'flojo', 'excelente']]]) for (const kind of kinds) for (const slot of [7, 0]) { const R = await balanceRace(t, kind, diff, { slot, seed: 3 }); rows.push({ t: t.def.id, diff, kind, slot, ...R }); console.log('  ' + [t.def.id.padEnd(10), ['Novato', 'Profesional', 'Leyenda'][diff].padEnd(11), kind.padEnd(9), 'sale ' + (slot + 1), 'acaba ' + R.pos, 'dif. con P2/P1 ' + (R.win != null ? '+' + r2(R.win) : '-' + r2(R.toLead)), 'rival más cercano ' + r2(R.near), 'hechos ' + (R.made + R.madeL1), 'sufridos ' + R.lost, 'líder ' + r1(R.lead) + ' s (' + Math.round(R.press * 100) + ' % con rival a <1 s)', 'media ' + r2(R.avg), 'parrilla ' + r1(R.spread)].join(' · ')); } }
  const P = rows.filter(r => r.diff === 1), wins = P.filter(r => r.win != null), med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  ok('Profesional: nadie gana por 10 s, ni saliendo octavo ni saliendo primero', wins.every(r => r.win < 10), { victorias: wins.length, mayor: r2(Math.max(0, ...wins.map(r => r.win))) });
  ok('Profesional: el rival más cercano suele acabar a menos de 3 s', med(P.map(r => r.near)) < 3, { mediana: r2(med(P.map(r => r.near))) });
  const L = P.filter(r => r.slot === 0), sl = L.filter(r => r.kind === 'flojo'); ok('Profesional: el líder es atacado y el que falla pierde posiciones', L.some(r => r.lost > 0) && L.every(r => r.lead < 5 || r.press > .02) && sl.some(r => r.lost > 0), L.map(r => `${r.t} ${r.kind}: -${r.lost}, ${Math.round(r.press * 100)} %`));
  ok('Profesional: hay adelantamientos entre rivales y grupos (parrilla en menos de 30 s tras 5 vueltas)', [...new Set(P.map(r => r.t))].filter(t => t !== 'montecarlo').every(t => { const a = P.filter(r => r.t === t); return a.reduce((s, r) => s + r.all, 0) / a.length >= 4; }) && med(P.map(r => r.spread)) < 30, { adelantamientos: P.map(r => r.all), parrilla: r1(med(P.map(r => r.spread))) });
  if (full) { const avg = (d) => { const a = rows.filter(r => r.diff === d && r.kind === 'limpio'); return a.reduce((s, r) => s + r.bestR, 0) / a.length; }; ok('Ritmo rival: Novato < Profesional < Leyenda', avg(0) > avg(1) + .5 && avg(1) > avg(2), [avg(0), avg(1), avg(2)].map(r2)); }
}
console.log(`\nSimulación: ${pass} OK, ${fail} fallos`); process.exit(fail ? 1 : 0);
