// Reglamento de F2 2026 en pista: coche idéntico, dos compuestos, parada obligatoria válida, goma fría, ala y reglajes.
// Uso: node scripts/test-f2-reglas.mjs
import { makeRace, stepRace, runRace, headlessTrack, CarPhysics, AIDriver, TEAMS, DT } from './headless-race.mjs';
import { tyreRule, tyreRuleMet, paradaNula } from '../game/js/modes/rules.js';
import { F2_TEAMS, createWorld, teamsOf, lineupOf } from '../game/js/modes/world.js';
import { raceTeam } from '../game/js/modes/bridge.js';
import { createSeason, applySession, driverStandings } from '../game/js/modes/season.js';
import { REGLAJES, cargaDe, perfilCircuito } from '../game/js/aeroCircuito.js';
import { AJUSTES_F2, sanitizeReglaje, reglajeDeAjustes, secosF2, secoCercano, paradaExtra, cuidadoGoma } from '../game/js/reglajeF2.js';
import { PHYS_BY_CAT } from '../game/js/physics.js';
import { pitDecision, planStrategy } from '../game/js/pit.js';
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(`${c ? 'OK   ' : 'FALLO'} ${n}${d === undefined ? '' : ' · ' + JSON.stringify(d)}`); }, r2 = v => Math.round(v * 100) / 100;
const monza = await headlessTrack(0);

// 1. coche idéntico
{ ok('Los once equipos tienen el mismo coche', F2_TEAMS.length === 11 && F2_TEAMS.every(t => t.potencia === 86 && t.aero === 86 && t.manejo === 86) && new Set(F2_TEAMS.map(t => t.trabajo)).size > 2);
  const w = createWorld({ seed: 5, year: 2026, f1Teams: TEAMS }), viejo = { ...w.teams['f2-campos'], potencia: 87, aero: 87, manejo: 87, car: 87.4 }; delete viejo.trabajo;
  const P = [...teamsOf(w, 'F2'), viejo].map(t => new CarPhysics(monza, raceTeam(t, lineupOf(w, t.id)[0]), { category: 'F2', upgrades: { power: 3, aero: 3, chassis: 3, brakes: 3 } }));
  ok('Potencia, carga, agarre y frenos iguales en pista (también con partidas y mejoras antiguas)', P.every(p => p.statPower === P[0].statPower && p.statAero === P[0].statAero && p.statGrip === P[0].statGrip && p.statBrake === 1 && p.statOtEff === 1));
  ok('Partida antigua: conserva la fuerza del equipo como trabajo', raceTeam(viejo, null).trabajo === 87.4 && raceTeam(viejo, null).potencia === 86);
  const f1 = new CarPhysics(monza, TEAMS[0], { category: 'F1', upgrades: { power: 3, brakes: 3 } }), f0 = new CarPhysics(monza, TEAMS[0], { category: 'F1' }); ok('F1: las mejoras siguen igual', Math.abs(f1.statPower / f0.statPower - 1.015) < 1e-9 && Math.abs(f1.statBrake - 1.075) < 1e-9);
  ok('El equipo se nota en boxes y en la goma, poco', paradaExtra(83) > paradaExtra(87) && paradaExtra(80) - paradaExtra(90) < .7 && cuidadoGoma(83) > cuidadoGoma(87) && cuidadoGoma(80) < 1.07); }

// 3 y 5. norma
{ const R = tyreRule('F2', 'feature', 170 / 305, { laps: 30 });
  ok('Principal: dos compuestos, una parada, desde la 6.ª y no en la última; descalificación', R.dsq && R.minDry === 2 && R.minStops === 1 && R.desde === 6 && R.hasta === 29, R);
  ok('Sprint sin parada y F1 sin cambios', tyreRule('F2', 'sprint', .39, { laps: 21 }).minStops === 0 && !tyreRule('F1', 'race', 1).dsq);
  const L = tyreRule('F2', 'feature', 10 / 53, { laps: 10 }); ok('Carrera corta: ventana en proporción', L.desde === 2 && L.hasta === 9, L);
  ok('Parada nula: pronto, con VSC y en la última', paradaNula(R, 5) === 'pronto' && paradaNula(R, 6) === null && paradaNula(R, 12, true) === 'vsc' && paradaNula(R, 30) === 'ultima' && paradaNula(R, 29, true) === null);
  ok('Con goma de agua no hacen falta los dos secos, pero sí parar', tyreRuleMet(R, { stops: 1, dryUsed: 1, wetUsed: true }) && !tyreRuleMet(R, { stops: 0, dryUsed: 1, wetUsed: true }) && !tyreRuleMet(R, { stops: 1, dryUsed: 1 }) && tyreRuleMet(R, { stops: 1, dryUsed: 2 }));
  ok('Dos especificaciones secas por circuito', Object.keys(REGLAJES).every(id => { const s = secosF2(id); return s.length === 2 && s[0] !== s[1]; }) && secoCercano(['blando', 'medio'], 'duro') === 'medio' && secoCercano(['medio', 'duro'], 'blando') === 'medio');
  let peor = 0; for (let s = 1; s < 400; s++) { let a = s * 7919 % 2147483647; const rnd = () => (a = a * 16807 % 2147483647) / 2147483647, laps = 4 + s % 40, rule = tyreRule('F2', 'feature', .5, { laps }), secos = s % 2 ? ['blando', 'medio'] : ['medio', 'duro'], p = planStrategy({ laps, km: 5.8, scale: 1 + s % 3, lapT: 95, loss: 22, rule, canPit: true, rnd, secos }); if (!p.stops.some(x => x.lap >= rule.desde && x.lap <= rule.hasta) || new Set([p.start, ...p.stops.map(x => x.compound)]).size < 2 || [p.start, ...p.stops.map(x => x.compound)].some(c => !secos.includes(c))) peor++; }
  ok('Planes de la IA: siempre dentro de la norma (400 carreras)', peor === 0, peor);
  // decisión de emergencia: sin plan útil, para en la penúltima vuelta válida; con VSC espera y usa la última
  const ty = new CarPhysics(monza, TEAMS[0], { category: 'F2', compound: 'medio' }), base = { laps: 10, wet: 0, rain: 0, scale: 1, km: 5.8, loss: 22, lapT: 95, rule: L, secos: ['medio', 'duro'], cumplida: false }; ty.usedTyres = new Set(['medio']); ty.stopsOk = 0; ty.stops = 1;
  const d = (lap, vsc) => pitDecision(ty, { stops: [] }, { ...base, lap, vsc, nula: paradaNula(L, lap, vsc) });
  ok('IA sin plan: para antes de que se cierre la ventana y con el otro compuesto', d(4) === null && d(8) === 'duro' && d(8, true) === null && d(9, true) === 'duro', [d(4), d(8), d(8, true), d(9, true)]); }

// temporada: descalificado sin puntos y sin contar dos veces
{ const lineup = ['a', 'b', 'c', 'd'].map((id, i) => ({ driverId: id, teamId: 't' + (i >> 1) })), s = createSeason({ id: 'x', cat: 'F2', year: 2026, calendar: [0], lineup }), k = s.events[0].sessions.find(x => x.kind === 'feature').key;
  applySession(s, k, { order: ['b', 'c', 'd', 'a'], dnf: ['d'], dsq: ['a'], fastest: 'a' }); ok('Descalificado: sin puntos, última plaza, no cuenta como abandono', s.points.a === 0 && s.points.b === 25 && s.stats.a.starts === 1 && s.stats.a.dnf === 0 && s.stats.d.starts === 1 && s.stats.d.dnf === 1 && s.points.d === 0, s.points); }

// 6. alerones
{ const ids = Object.keys(REGLAJES); ok('Alerón de máxima carga solo en Mónaco', ids.every(id => id === 'montecarlo' || cargaDe('F2', id) <= .6 && cargaDe('F2', id, 2) <= .6) && cargaDe('F2', 'montecarlo') === 1 && cargaDe('F1', 'zandvoort') === .85 && perfilCircuito(PHYS_BY_CAT.F2, 'zandvoort').reglaje.carga === .6); }

// 2. reglajes con compromiso: ninguno regala tiempo
{ const vuelta = (reglaje) => { const p = new CarPhysics(monza, F2_TEAMS[0], { category: 'F2', compound: 'medio', tyreTemp: 100, reglaje, seed: 3 }), ai = new AIDriver(p, .96, 3); ai.mistakeTimer = 1e9; ai.rand = () => .5; p.placeOnGrid(monza.grid[0]); let t = 0; const L = [], C = []; while (L.length < 3 && t < 400) { t += DT; ai.mistakeTimer = 1e9; p.step(DT, ai.control(DT, [p], t), t, [p]); for (const e of p.events) if (e.type === 'vuelta') { L.push(e.time ?? p.lapTimes.at(-1)); } p.events.length = 0; } return Math.min(...p.lapTimes.slice(1)); };
  const b = vuelta(null), out = { base: r2(b) }; let peor = 0; for (const a of AJUSTES_F2) for (const v of [-2, 2]) { const d = vuelta({ [a.key]: v }) - b; out[a.key + v] = r2(d); if (d < peor) peor = d; }
  { const d = vuelta({ ala: -2, muelles: 2, barras: -2, dif: -2, frenos: -2 }) - b; out.juntos = r2(d); peor = Math.min(peor, d); }
  ok('Reglajes: cambian el coche y ninguno da una ventaja clara (< 0,15 s por vuelta), ni todos juntos', peor > -.15 && Object.values(out).filter(v => Math.abs(v) > .005).length > 5, out);
  ok('Reglaje guardado roto o ausente: base', AJUSTES_F2.every(a => reglajeDeAjustes(() => undefined)[a.key] === 0) && sanitizeReglaje({ ala: '9', dif: 'x', frenos: '-1' }).ala === 2 && sanitizeReglaje({ dif: 'x' }).dif === 0 && sanitizeReglaje({ frenos: '-1' }).frenos === -1); }

// carreras completas: nadie descalificado, paradas válidas, goma fría que se calienta
for (const [idx, laps, o] of [[0, 10, {}], [0, 14, { settings: { weather: 'variable' }, seed: 8 }], [10, 10, { seed: 5 }]]) {
  const T = [], paradas = [], r = await makeRace(idx, { category: 'F2', kind: 'feature', laps, n: 22, ...o, on: (c, e) => { if (e.type === 'pitSalida') { paradas.push(c.phys.lap); c.tS = r.time; c.t0 = c.phys.tyre.temp; } } }); const ini = r.cars.map(c => c.phys.tyre.temp), g0 = [];
  while (r.time < 2600 && r.cars.some(c => !c.phys.finished && !c.dnf)) { stepRace(r); if (r.time > 3 && !g0.length) g0.push(...r.cars.map(c => c.phys.kGrip)); for (const c of r.cars) if (c.tS && r.time - c.tS > 60) { T.push([c.t0, c.phys.tyre.temp]); c.tS = 0; } }
  const m = a => a.reduce((x, y) => x + y, 0) / a.length;
  ok(`${r.def.id} ${laps} v. ${o.settings?.weather || 'seco'}: todos cumplen la norma y nadie queda descalificado`, r.cars.every(c => c.dnf || c.phys.finished && r.rc.ruleOk(c) && !c.dsq) && r.cars.filter(c => !c.dnf).length > 17, { acaban: r.cars.filter(c => !c.dnf).length, vueltas_parada: paradas.sort((a, b) => a - b).join(), T: Math.round(r.time) });
  if (!o.settings) ok('  goma fría en parrilla y al salir de boxes; se calienta rodando', m(ini) < 65 && m(T.map(x => x[0])) < 60 && m(T.map(x => x[1])) > m(T.map(x => x[0])) + 15, { parrilla: r2(m(ini)), agarre_3s: r2(m(g0)), box: r2(m(T.map(x => x[0]))), a_60s: r2(m(T.map(x => x[1]))) });
}
// coche de seguridad virtual en plena ventana (incluso hasta la última vuelta válida): la IA espera, repite si la pilla entrando y cumple
for (const [idx, seed, v0, v1] of [[0, 21, 2.2, 4.5], [10, 22, 4.6, 8.9], [0, 23, 5.0, 5.6]]) {
  let nulas = 0, conVsc = 0; const r = await makeRace(idx, { category: 'F2', kind: 'feature', laps: 10, n: 16, seed, on: (c, e) => { if (e.type === 'pitSalida' && r0.vsc) conVsc++; } }), r0 = r, V = r.rc.vsc.bind(r.rc);
  r.rc.vsc = d => { const L = Math.max(...r.cars.map(c => c.phys.progress / r.track.N)); if (L > v0 - 1 && L < v1 - 1) { r.vsc ||= { t: 0, dur: 1e9, over: 0, car: r.cars[r.cars.length - 1], k: .62, ending: 0 }; r.vsc.dur = 1e9; } else if (r.vsc && r.vsc.dur === 1e9) r.vsc = null; if (!r.vsc) V(d); };
  runRace(r, 2600); nulas = r.cars.reduce((s, c) => s + (c.phys.stops - c.phys.stopsOk), 0);
  ok(`VSC de la vuelta ${v0} a la ${v1}: la IA cumple igual`, r.cars.every(c => c.dnf || c.phys.finished && !c.dsq && c.phys.stopsOk >= 1), { nulas, dnf: r.cars.filter(c => c.dnf).length, paradas: r.cars.map(c => c.phys.stops).join('') });
}
// el jugador que no para, descalificado; el que para demasiado pronto, avisado
{ const r = await makeRace(0, { category: 'F2', kind: 'feature', laps: 10, n: 6, seed: 4 }), me = r.player, d = r.rc.decide.bind(r.rc); r.rc.decide = c => c === me ? null : d(c); runRace(r, 1600);
  ok('Sin parada obligatoria: descalificado y avisado antes', me.dsq === true && r.cars.filter(c => c.dsq).length === 1 && ['Una parada obligatoria', 'Ya cuenta la parada', 'Última vuelta para parar'].every(t => r.log.some(l => l[2] === t)) && r.log.some(l => /DESCALIFICADO/.test(l[3])), r.log.filter(l => l[1] !== 'VOZ').map(l => l.slice(2).join(' | '))); }
console.log(bad ? `FALLOS ${bad}` : 'TODO OK'); process.exit(bad ? 1 : 0);
