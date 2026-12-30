// Historia F2 → F1 (Node): recorre muchas temporadas con pilotos de distinto nivel y decisiones al azar.
// Comprueba que todas las escenas son válidas, que los finales varían según lo hecho y que la superlicencia se respeta.
import { TEAMS, TRACKS, N_ACTUALES } from '../game/js/tracks.js';
import * as C from '../game/js/modes/career.js'; import * as H from '../game/js/modes/historia.js'; import * as W from '../game/js/modes/world.js';
import { simulateSession, sessionGrid, eventEntries } from '../game/js/modes/season.js';
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${i}`); };
const vistas = new Set(), errs = [], tabla = {}, campeones = [0, 0];
function temporada(seed, nivel, calendar) {
  const cs = C.newCareer({ nombre: 'Lía', apellido: 'Prueba', nat: 'Argentina', num: 27, calendar, seed }, { f1Teams: TEAMS, nTracks: N_ACTUALES }); let z = seed; const rr = () => (z = (z * 16807) % 2147483647) / 2147483647;
  const esc = () => { let n = 0; while (H.pendiente(cs) && n++ < 9) { const g = H.escena(cs); if (!g) { errs.push('sin escena ' + H.pendiente(cs).id); cs.historia.cola.shift(); continue; } vistas.add(g.id + (H.pendiente(cs).ctx.r || '')); for (const l of g.l) if (!l[1] || /undefined|NaN|null/.test(l[1])) errs.push(g.id + ': ' + l[1]); H.resolver(cs, Math.floor(rr() * g.o.length)); } };
  C.signOffer(cs, cs.offers[seed % 3].id); esc(); C.beginCompetition(cs); esc();
  while (cs.phase === 'temporada') {
    const cat = C.playerCat(cs), s = cs.seasons[cat], ev = C.currentEvent(s), se = C.nextSession(ev), E = eventEntries(s, ev), pid = cs.world.playerId; if (se.type === 'practice') { C.skipSession(cs, se.key); continue; }
    const grid = se.type === 'race' ? sessionGrid(s, ev, se, E.map(e => e.driverId)) : null, f = C.ratingFn(cs), res = simulateSession(se, E, (id, t) => f(id, t) + (id === pid ? nivel : 0), () => W.rnd(cs.world), grid);
    H.planes(cs, se, grid); H.elegirPlan(cs, rr() < .5 ? 1 : 0); const po = id => res.order.indexOf(id) + 1 || null, mate = E.find(e => e.teamId === C.playerRacing(cs).teamId && e.driverId !== pid), pos = po(pid), exp = (W.carRank(cs.world, C.playerRacing(cs).teamId) - 1) * 2 + 2;
    const i = { type: se.type, kind: se.kind, key: se.key, pos, grid: grid ? grid.indexOf(pid) + 1 : null, expPos: exp, beatTeammate: pos && po(mate.driverId) ? pos < po(mate.driverId) : null, warnings: 0, dnf: (res.dnf || []).includes(pid), rivalPos: po(cs.historia.rivalId) };
    C.recordPlayerSession(cs, se.key, res, i, () => H.trasSesion(cs, i)); esc();
  }
  const of = cs.offers.filter(o => o.status === 'abierta'), t = of.find(o => o.cat === 'F1' && o.role === 'titular'); if (t && H.estado(cs).sl < 40) errs.push('titular F1 sin superlicencia');
  if (cs.history[0].champPos === 1) { campeones[0]++; if (t) campeones[1]++; }
  if (t) { C.signOffer(cs, t.id); esc(); C.closeMarket(cs); esc(); if (C.playerCat(cs) !== 'F1' || C.playerRacing(cs)?.teamId !== t.teamId) errs.push('no corre en F1'); W.validateWorld(cs.world); }
  JSON.parse(JSON.stringify(cs)); return { r: t ? 'F1' : of.some(o => o.cat === 'F1' || cs.world.teams[o.teamId].cat === 'F1') ? 'reserva' : of.length || W.player(cs.world).contract?.to > cs.history[0].year ? 'F2' : 'nada', pos: cs.history[0].champPos };
}
for (const [n, l] of [[-3, 'flojo'], [0, 'medio'], [1, 'bueno'], [2, 'muy bueno'], [4, 'dominante']]) for (const cal of ['reducido', 'completo']) {
  const c = { F1: 0, reserva: 0, F2: 0, nada: 0 }; let p = 0; for (let k = 1; k <= 60; k++) { const q = temporada(k * 7919 + 13, n, cal); c[q.r]++; p += q.pos; } tabla[l + ' ' + cal] = c; console.log(l.padEnd(10), cal.padEnd(9), 'puesto medio', (p / 60).toFixed(1).padStart(4), JSON.stringify(c));
}
ok('Sin errores en escenas ni ofertas', !errs.length, [...new Set(errs)].slice(0, 6).join(' | '));
ok('Todas las escenas aparecen', ['firma', 'ingeniero', 'rival', 'prensa', 'pieza', 'choque', 'mitad', 'agente', 'libre1', 'orden', 'final', 'ascenso', 'cierref1', 'cierrereserva', 'cierreotra'].every(k => vistas.has(k)), [...vistas].join(' '));
for (const cal of ['reducido', 'completo']) { const g = (l) => tabla[l + ' ' + cal]; ok(`Llegar depende de lo hecho (${cal})`, g('dominante').F1 >= 45 && g('muy bueno').F1 > g('medio').F1 && g('medio').F1 <= 25 && g('flojo').F1 <= 3); }
ok('El campeón de F2 siempre tiene un asiento de titular en F1', campeones[0] > 50 && campeones[0] === campeones[1], campeones.join(' campeones, titulares: '));
// reparto: el rival cambia entre historias, cada equipo tiene su jefe y el ingeniero te acompaña
{
  const nueva = (seed, evitar = [], k = 0) => { const cs = C.newCareer({ nombre: 'Lía', apellido: 'Prueba', nat: 'Argentina', num: 27, calendar: 'reducido', seed }, { f1Teams: TEAMS, nTracks: N_ACTUALES }); cs.evitar = evitar; C.signOffer(cs, cs.offers[k].id); return cs; };
  let ev = []; const L = []; for (let i = 0; i < 12; i++) { const cs = nueva(20260101 + i * 97, ev), a = cs.world.drivers[cs.historia.rivalId].apellido; L.push(a); ev = [a, ...ev].slice(0, 4); }
  ok('El rival no se repite en 5 historias seguidas', L.every((a, i) => !L.slice(Math.max(0, i - 4), i).includes(a)), L.join(' '));
  const cs = nueva(77), w = cs.world, p = W.player(w), r1 = H.reparto(cs), t1 = W.raceTeamId(p); ok('Cuatro caras distintas en la historia', new Set([0, r1.ing.cabeza, r1.jefe.cabeza, r1.rival.cabeza]).size === 4, JSON.stringify(r1));
  const t2 = W.teamsOf(w, 'F2').find(t => t.id !== t1), rv = w.drivers[cs.historia.rivalId]; W.release(w, W.lineupOf(w, t2.id)[0], 'x'); W.release(w, p, 'x'); W.sign(w, p, t2, { role: 'titular', years: 2, salary: 100 }); const r2 = H.reparto(cs);
  ok('Al cambiar de equipo cambia el jefe y sigue el ingeniero', r2.jefe.nombre !== r1.jefe.nombre && r2.jefe.cabeza !== r1.jefe.cabeza && r2.ing.nombre === r1.ing.nombre, r1.jefe.nombre + ' → ' + r2.jefe.nombre);
  cs.historia.cola = []; w.year++; cs.phase = 'temporada'; W.release(w, rv, 'x'); H.comienzoTemporada(cs); const nr = w.drivers[cs.historia.rivalId], ids = cs.historia.cola.map(c => c.id);
  ok('Si el rival deja la F2 hay otro que sí corre', nr.id !== rv.id && w.teams[W.raceTeamId(nr)].cat === 'F2' && W.raceTeamId(nr) !== t2.id && ids.join() === 'firma,rival', `${rv.apellido} → ${nr.apellido} ${ids}`);
  const g = H.escena(cs); ok('El jefe nuevo se presenta', g.t === 'Un equipo nuevo' && g.l[0][1].includes(r2.jefe.nombre) && g.reparto.jefe.nombre === r2.jefe.nombre, g.l[0][1]);
  const viejo = JSON.parse(JSON.stringify(nueva(5))); viejo.historia.v = 1; delete viejo.historia.equipo; ok('Una partida guardada antes sigue abriendo', !!H.escena(viejo)?.reparto && H.reparto(viejo).ing.nombre === 'Samuel Adeyemi');
}
process.exit(bad ? 1 : 0);
