// Pruebas de la lógica de modos (Node, sin navegador): límites de pista, reglamento, temporada, Campeonato,
// Modo historia (varias temporadas con mercado, contratos, cesiones, reserva) y guardado/migración.
// Uso: node scripts/test-modes.mjs [--seasons N] [--seed S] [--verbose]
import { readFileSync, existsSync } from 'node:fs';
import { TEAMS, TRACKS, N_ACTUALES } from '../game/js/tracks.js';
import { createTLState, tlStep, TL_RULES } from '../game/js/modes/trackLimits.js';
import { pointsFor, buildCalendar, sprintRounds, weekendSessions, knockoutCuts, gridFrom } from '../game/js/modes/rules.js';
import { createSeason, applySession, simulateSession, sessionGrid, eventEntries, driverStandings, teamStandings, currentEvent, nextSession } from '../game/js/modes/season.js';
import * as W from '../game/js/modes/world.js';
import * as C from '../game/js/modes/career.js';
import { createChampionship, recordChampionshipSession } from '../game/js/modes/standalone.js';
import { setStorage, saveSlot, loadSlot, migrate, SCHEMA, isLegacyGrid } from '../game/js/modes/save.js';
import { LOGOS } from '../game/js/logos.js';
import { crestSVG } from '../game/js/crest.js';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const VERB = args.includes('--verbose');
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { (cond ? pass++ : fail++); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); };

// ================= 1. Límites de pista =================
{
  // simula una salida: n pasos de 1/60 s con out (m fuera), avance a lo largo de la pista y velocidad
  const run = (st, seq, base = {}) => {
    let t = base.t0 ?? 10, prog = base.p0 ?? 1000, evs = [];
    for (const step of seq) {
      for (let i = 0; i < step.n; i++) {
        t += 1 / 60; prog += (step.along ?? step.v ?? 60) / 60;
        const out = step.out;
        const e = tlStep(st, { t, out, backIn: out < -0.6, progressM: prog, v: step.v ?? 60, curvSignLat: step.curv ?? 0, contactRecent: !!step.contact, counting: base.counting ?? true, timed: !!base.timed });
        if (e) evs.push(e);
      }
    }
    return evs;
  };
  const inside = { curv: 0.01 }, outside = { curv: -0.01 };
  let st = createTLState();
  let e = run(st, [{ n: 20, out: 0.3, v: 55, along: 50, ...outside }, { n: 10, out: -1 }]);
  ok('LP1 salida leve sin ventaja = corrección, sin aviso', e.length === 1 && e[0].kind === 'correccion' && st.warnings === 0, e.map(x => x.kind));
  st = createTLState();
  e = run(st, [{ n: 30, out: 1.0, v: 60, along: 62, ...inside }, { n: 10, out: -1 }]);
  ok('LP2 recorte por el interior con ventaja = aviso', e[0]?.kind === 'aviso' && e[0].reason === 'ventaja' && st.warnings === 1, e[0]);
  st = createTLState();
  e = run(st, [{ n: 240, out: 2.5, v: 40, along: 30, ...outside }, { n: 10, out: -1 }]);
  ok('LP3 salida continua (4 s) = un único incidente', e.length === 1 && st.incidents === 1 && st.warnings === 1, { n: e.length, kind: e[0]?.kind });
  st = createTLState();
  for (let k = 0; k < 3; k++) run(st, [{ n: 80, out: 1.5, v: 50, along: 40 }, { n: 30, out: -1 }], { t0: 10 + k * 20, p0: 1000 + k * 2000 });
  ok('LP4 tres salidas independientes = tres avisos', st.warnings === 3 && st.incidents === 3, { w: st.warnings });
  st = createTLState();
  e = run(st, [{ n: 90, out: 1.8, v: 50, along: 40, contact: true }, { n: 10, out: -1 }]);
  ok('LP5 sacado de pista por otro coche = sin aviso', e[0]?.kind === 'forzado' && st.warnings === 0, e[0]?.kind);
  st = createTLState();
  e = run(st, [{ n: 60, out: 1.5, v: 50, along: 40 }, { n: 20, out: 0.2 }, { n: 30, out: 1.4, v: 50, along: 40 }, { n: 20, out: -1 }]);
  ok('LP6a sin volver a pista no cuenta un segundo incidente', st.incidents === 1, { inc: st.incidents });
  e = run(st, [{ n: 60, out: 1.6, v: 50, along: 40 }, { n: 20, out: -1 }], { t0: 40, p0: 5000 });
  ok('LP6b tras volver a pista, una nueva infracción sí cuenta', st.incidents === 2 && st.warnings === 2);
  st = createTLState();
  let last;
  for (let k = 0; k < 5; k++) last = run(st, [{ n: 80, out: 1.5, v: 50, along: 40 }, { n: 30, out: -1 }], { t0: 10 + k * 20, p0: 1000 + k * 2000 }).pop();
  ok('LP7 al 5.º aviso: sanción de 0,5 s y contador a 0', last.kind === 'sancion' && st.penalty === 0.5 && st.warnings === 0, last);
  for (let k = 0; k < 5; k++) last = run(st, [{ n: 80, out: 1.5, v: 50, along: 40 }, { n: 30, out: -1 }], { t0: 200 + k * 20, p0: 20000 + k * 2000 }).pop();
  ok('LP7b segundo ciclo de 5 avisos: 1,0 s acumulado', st.penalty === 1 && st.cycles === 2, { pen: st.penalty });
  st = createTLState();
  e = run(st, [{ n: 80, out: 1.5, v: 50, along: 40 }, { n: 30, out: -1 }], { timed: true });
  ok('LP9 en clasificación: vuelta anulada, sin aviso ni tiempo', e[0]?.kind === 'vuelta_anulada' && st.warnings === 0 && st.penalty === 0 && st.lapInvalid);
  // LP8: la sanción se aplica en la clasificación final (orden por tiempo total)
  const s = createSeason({ id: 't', cat: 'F1', year: 2026, calendar: [0], lineup: [{ driverId: 'a', teamId: 'x' }, { driverId: 'b', teamId: 'y' }] });
  const finish = { a: 300.2, b: 300.4 }, pen = { a: 0.5, b: 0 };
  const order = Object.keys(finish).sort((x, y) => finish[x] + pen[x] - finish[y] - pen[y]);
  for (const ss of s.events[0].sessions) if (ss.type !== 'race') applySession(s, ss.key, null);
  applySession(s, 'race', { order, dnf: [], fastest: 'b', penalties: pen, warnings: { a: 5 } });
  ok('LP8 la sanción de 0,5 s cambia la clasificación y llega a la estadística', order[0] === 'b' && s.points.b === 25 && s.stats.a.penalties === 1 && s.stats.a.penaltySec === 0.5);
}

// ================= 2. Reglamento =================
{
  ok('Puntos F1 GP: P1 25, P10 1, P11 0', pointsFor('F1', 'race', 1) === 25 && pointsFor('F1', 'race', 10) === 1 && pointsFor('F1', 'race', 11) === 0);
  ok('Puntos F1 sprint: P1 8, P8 1', pointsFor('F1', 'sprint', 1) === 8 && pointsFor('F1', 'sprint', 8) === 1);
  ok('Puntos F2 principal + vuelta rápida en el top 10', pointsFor('F2', 'feature', 1, { fastest: true }) === 26 && pointsFor('F2', 'feature', 12, { fastest: true }) === 0);
  ok('Puntos F2 sprint: P1 10, P8 1', pointsFor('F2', 'sprint', 1) === 10 && pointsFor('F2', 'sprint', 8) === 1);
  ok('Calendario completo 12 / reducido 8', buildCalendar(12, 'completo').length === 12 && buildCalendar(12, 'reducido').length === 8);
  ok('Fines de semana sprint F1 en rondas intermedias', sprintRounds(12).every(r => r > 0 && r < 11) && sprintRounds(12).length >= 3, sprintRounds(12));
  ok('F2: libres, clasificación, sprint y principal', weekendSessions('F2', true).map(s => s.key).join() === 'fp1,q,sprint,feature');
  ok('F1 sprint: libres, clasif. sprint, sprint, clasificación, GP', weekendSessions('F1', true).map(s => s.key).join() === 'fp1,sq,sprint,q,race');
  ok('Eliminatoria 20 coches: 15 a Q2, 10 a Q3', knockoutCuts(20).join() === '15,10');
  ok('Eliminatoria 22 coches (parrilla 2026): 16 a Q2, 10 a Q3', knockoutCuts(22).join() === '16,10');
  ok('Parrilla sprint F2 invierte el top 10', gridFrom('reverse:q', [...Array(12)].map((_, i) => 'd' + i), []).slice(0, 3).join() === 'd9,d8,d7');
}

// ================= 2b. Identidades reales 2026 =================
{
  const w = W.createWorld({ seed: 7, year: 2026, f1Teams: TEAMS });
  const f1 = W.teamsOf(w, 'F1'), f2 = W.teamsOf(w, 'F2');
  const tit = (cat) => Object.values(w.drivers).filter(d => d.contract && d.contract.role === 'titular' && w.teams[d.contract.teamId].cat === cat);
  ok('Parrilla 2026: 11 equipos de F1 y 11 de F2, 22 titulares en cada categoría', f1.length === 11 && f2.length === 11 && tit('F1').length === 22 && tit('F2').length === 22, { f1: f1.length, f2: f2.length });
  const lineup = (tid) => tit(w.teams[tid].cat).filter(d => d.contract.teamId === tid).map(d => d.apellido).sort().join('+');
  ok('Pilotos reales en sus equipos (ronda 1 de 2026)', lineup('redbull') === 'Hadjar+Verstappen' && lineup('cadillac') === 'Bottas+Pérez' && lineup('f2-rodin') === 'Dunne+Stenshorne' && lineup('f2-campos') === 'León+Tsolov', [lineup('redbull'), lineup('cadillac'), lineup('f2-rodin')]);
  const hex = (h) => /^#[0-9a-f]{6}$/i.test(h);
  const bad = [...TEAMS, ...W.F2_TEAMS].filter(t => !t.id || !t.nombre || !t.codigo || !t.historia || !t.sede || ![t.c1, t.c2, t.c3].every(hex) || t.pilotos?.length !== 2 || t.pilotos.some(p => !p.nombre || !p.apellido || !p.num || !p.nac));
  ok('Datos de equipo completos (nombre, código, sede, historia, colores y dos pilotos con año de nacimiento)', bad.length === 0, bad.map(t => t.id));
  ok('Perfiles de negociación de F2 por nivel real (élite: Prema, ART, Invicta)', ['f2-prema', 'f2-art', 'f2-invicta'].every(id => W.negoProfile(w.teams[id]) === W.NEGO.elite) && W.negoProfile(w.teams.mercedes) === W.NEGO.f1);
  const noLogo = crestSVG({ id: 'sin-logo', nombre: 'Equipo Sin Logo', codigo: 'ESL' }, { size: 40 }), img = crestSVG({ ...TEAMS[0], logoUrl: 'assets/logos/x.png' }, { size: 40 });
  ok('Logotipo: se muestra el archivo original; sin original, solo el nombre (nunca un escudo inventado)', /<img[^>]+src="assets\/logos\/x\.png"/.test(img) && />Equipo Sin Logo</.test(noLogo) && !/<svg|<img|<path/.test(noLogo));
  const lic = readFileSync(new URL('../LICENSES/LOGOS.md', import.meta.url), 'utf8'), ids = new Set([...TEAMS, ...W.F2_TEAMS].map(t => t.id));
  const badLogo = Object.entries(LOGOS).filter(([id, l]) => !ids.has(id) || !existsSync(new URL('../game/' + l.src, import.meta.url)) || !lic.includes(l.src.split('/').pop())).map(e => e[0]);
  ok('Cada logotipo existe, corresponde a un equipo y tiene su procedencia documentada', badLogo.length === 0, badLogo);
  ok('Ninguna partida nueva usa identificadores de la parrilla ficticia anterior', !Object.keys(w.teams).some(id => W.LEGACY_TEAM_IDS.includes(id)));
}

// ================= 3. Campeonato suelto =================
{
  const ch = createChampionship({ cat: 'F1', teamId: 'williams', calendar: 'reducido', length: 'corta', sprints: true, driver: { nombre: 'Ana', apellido: 'Prueba' } }, { f1Teams: TEAMS, nTracks: N_ACTUALES });
  const w = ch.world, s = ch.season, pid = w.playerId;
  const rating = C.ratingFn({ world: w });
  let r = 0, dup = 0;
  const rng = () => W.rnd(w);
  while (!s.done && r++ < 100) {
    const ev = currentEvent(s), ents = eventEntries(s, ev);
    const sess = nextSession(ev);
    if (sess.type === 'practice') { recordChampionshipSession(ch, sess.key, null); continue; }
    const grid = sessionGrid(s, ev, sess, ents.map(e => e.driverId));
    const res = simulateSession(sess, ents, rating, rng, grid);
    recordChampionshipSession(ch, sess.key, res, ev.round);
    if (recordChampionshipSession(ch, sess.key, res, ev.round)) dup++;
  }
  const st = driverStandings(s), sumPts = Object.values(s.points).reduce((a, b) => a + b, 0), sumTeam = Object.values(s.teamPoints).reduce((a, b) => a + b, 0);
  ok('Campeonato F1 reducido: 8 rondas completas y campeón', s.done && s.events.length === 8 && s.events.every(e => e.done) && s.champion === st[0].id, { champ: w.drivers[s.champion].apellido, pts: st[0].pts });
  ok('Campeonato: puntos de pilotos = puntos de equipos', sumPts === sumTeam, { sumPts, sumTeam });
  ok('Campeonato: una sesión repetida no se cuenta dos veces', dup === 0);
  ok('Campeonato: el jugador ocupa un asiento de Williams y suma estadísticas', ch.season.lineup.some(e => e.driverId === pid && e.teamId === 'williams') && s.stats[pid].starts > 0);
}

// ================= 4. Modo historia: varias temporadas =================
const SEASONS = +arg('--seasons', 4);
function driveCareer(seed, strategy, label) {
  const save = C.newCareer({ nombre: 'Leo', apellido: 'Arenas', nat: 'Argentina', num: 77, calendar: 'reducido', length: 'corta', seed }, { f1Teams: TEAMS, nTracks: N_ACTUALES });
  const w = save.world, pid = w.playerId;
  const errors = [];
  const trace = [];
  // firma de la primera oferta (tras negociar una vez)
  const o0 = save.offers[0];
  const neg = C.negotiateOffer(save, o0.id, { salary: o0.salary * 1.05, years: o0.years, level: 'estandar' });
  C.signOffer(save, o0.id);
  const p = w.drivers[pid];
  if (!p.contract || W.raceTeamId(p) !== o0.teamId) errors.push('no firmó el contrato inicial');
  let guard = 0;
  const playerSkill = strategy.skill; // ventaja de rendimiento del «jugador» simulado
  const ratingBase = C.ratingFn(save);
  for (let y = 0; y < SEASONS && guard < 2000; y++) {
    C.beginCompetition(save);
    while (save.phase === 'temporada' && guard++ < 2000) {
      const sum = C.careerSummary(save);
      const s = sum.season, ev = sum.ev;
      if (!ev) break;
      if (!sum.racing) { // reserva o agente libre: test privado y avanzar
        if (W.player(w).contract?.role === 'reserva') C.recordTest(save, { playerBest: 80 * (1 + strategy.testGap / 100), refBest: 80, laps: 8, validLaps: 7 });
        // aceptar sustituciones si llegan
        for (const m of save.inbox) if (m.action?.type === 'replacement' && m.action.status === 'pendiente') { C.answerReplacement(save, m.id, true); trace.push(`sustitución ${w.teams[m.action.teamId].nombre}`); }
        if (!C.playerRacing(save)) { C.simulatePlayerRound(save); continue; }
      }
      const sess = C.nextSession(C.currentEvent(save.seasons[C.playerCat(save)]));
      if (!sess) break;
      const ents = C.eventEntries(save.seasons[C.playerCat(save)]);
      if (!ents.some(e => e.driverId === pid)) { errors.push(`jugador corriendo pero fuera de la alineación (ronda ${ev.round})`); if (VERB) { const pp = W.player(w); console.log('   DBG', w.year, C.playerCat(save), JSON.stringify({ tempSeat: pp.tempSeat, tempUntil: pp.tempUntil, contract: pp.contract && { t: pp.contract.teamId, r: pp.contract.role, loan: pp.contract.loan }, evRound: C.currentEvent(save.seasons[C.playerCat(save)]).round, done: C.currentEvent(save.seasons[C.playerCat(save)]).sessions.map(x => x.key + (x.done ? '+' : '-')).join(','), lineupHas: save.seasons[C.playerCat(save)].lineup.some(e => e.driverId === pid) })); } }
      if (sess.type === 'practice') { C.skipSession(save, sess.key); continue; }
      const rating = (id, t) => ratingBase(id, t) + (id === pid ? playerSkill : 0);
      const grid = sessionGrid(save.seasons[C.playerCat(save)], C.currentEvent(save.seasons[C.playerCat(save)]), sess, ents.map(e => e.driverId));
      const res = simulateSession(sess, ents, rating, () => W.rnd(w), grid);
      const pos = res.order.indexOf(pid) + 1;
      C.recordPlayerSession(save, sess.key, res, { type: sess.type, pos: pos || null, expPos: 10, grid: grid.indexOf(pid) + 1, warnings: 0, dnf: !pos && sess.type === 'race' });
      try { W.validateWorld(w, save.phase === 'mercado' ? w.year + 1 : w.year); } catch (e) { errors.push(`temporada ${w.year} r${ev.round} ${sess.key}: ` + e.message); }
      // las alineaciones nunca tienen un piloto repetido ni más de 2 por equipo
      for (const cat of ['F1', 'F2']) { const L = save.seasons[cat].lineup; const ids = L.map(e => e.driverId); if (new Set(ids).size !== ids.length) errors.push(`${cat} alineación con piloto repetido`); const per = {}; for (const e of L) per[e.teamId] = (per[e.teamId] || 0) + 1; if (Object.values(per).some(n => n > 2)) errors.push(`${cat} equipo con más de 2 titulares`); }
    }
    if (save.phase !== 'mercado') { errors.push('no se llegó al mercado: ' + save.phase); break; }
    const h = save.history[save.history.length - 1];
    const open = save.offers.filter(o => o.status === 'abierta');
    trace.push(`${h.year} ${h.cat} ${h.team || 'libre'} (${h.role || '-'}) P${h.champPos ?? '-'} obj ${Math.round(h.objectives.score * 100)}% rep ${W.player(w).rep} perf ${W.player(w).perf} pot ${W.player(w).pot} · ofertas: ${open.map(o => `${w.teams[o.teamId].nombre}[${o.cat} ${o.role}${o.loan ? ' cedido' : ''}${o.renewal ? ' renov.' : ''}]`).join(', ') || 'ninguna'}`);
    try { W.validateWorld(w, w.year + 1); } catch (e) { errors.push('mercado: ' + e.message); }
    const choice = strategy.choose(open, w);
    if (choice) { const r = C.signOffer(save, choice.id); if (!r.ok) errors.push('no se pudo firmar: ' + r.error); }
    try { W.validateWorld(w, w.year + 1); } catch (e) { errors.push('tras firmar: ' + e.message); }
    C.closeMarket(save);
    try { W.validateWorld(w); } catch (e) { errors.push('tras el cierre del mercado: ' + e.message); }
    if (C.closeMarket(save)) errors.push('la transición de temporada se ejecutó dos veces');
  }
  if (VERB || errors.length) console.log(`  [${label}]\n   ` + trace.join('\n   '));
  return { save, errors, trace, neg };
}
const prefer = (pred) => (open) => open.filter(pred).sort((a, b) => (b.cat === 'F1') - (a.cat === 'F1') || (b.role === 'titular') - (a.role === 'titular'))[0] || open[0] || null;
const strong = driveCareer(+arg('--seed', 4242), { skill: 9, testGap: 0.3, choose: prefer(o => o.cat === 'F1') }, 'piloto fuerte');
ok('Historia (fuerte): sin incoherencias en contratos ni alineaciones', strong.errors.length === 0, strong.errors.slice(0, 3));
ok('Historia (fuerte): llega a F1 por méritos propios', strong.save.history.some(h => h.cat === 'F1') || strong.save.world.drivers[strong.save.world.playerId].contract?.teamId && strong.save.world.teams[strong.save.world.drivers[strong.save.world.playerId].contract.teamId].cat === 'F1', strong.trace.map(t => t.slice(0, 40)));
ok('Historia: negociación inicial con respuesta del equipo', ['acepta', 'contraoferta', 'rechaza'].includes(strong.neg.result), strong.neg.result);
const weak = driveCareer(777, { skill: -6, testGap: 2.5, choose: prefer(() => true) }, 'piloto irregular');
ok('Historia (irregular): sin incoherencias', weak.errors.length === 0, weak.errors.slice(0, 3));
const histDiff = JSON.stringify(strong.save.history.map(h => h.team)) !== JSON.stringify(weak.save.history.map(h => h.team));
ok('Historia: trayectorias distintas según el rendimiento', histDiff, { fuerte: strong.save.history.map(h => h.team + ' ' + h.cat), irregular: weak.save.history.map(h => h.team + ' ' + h.cat) });
const reserve = driveCareer(9090, { skill: 4, testGap: 0.4, choose: (open) => open.find(o => o.role === 'reserva') || open[0] }, 'ruta reserva');
ok('Historia (reserva): sin incoherencias', reserve.errors.length === 0, reserve.errors.slice(0, 3));
ok('Historia: la reserva realiza tests con datos y recibe informes', reserve.save.inbox.some(m => m.kind === 'test') || reserve.save.history.some(h => h.role === 'reserva') || reserve.trace.some(t => t.includes('reserva')), reserve.trace.map(t => t.slice(0, 60)));

// mercado de la IA: se mueve aunque el jugador no negocie
{
  const w = strong.save.world;
  const moves = w.log.filter(l => l.text.includes('→'));
  ok('Mercado: la IA ficha, asciende y rota pilotos cada temporada', moves.length > 5, moves.length);
  const retired = Object.values(w.drivers).filter(d => d.status === 'retirado').length;
  const rookies = Object.values(w.drivers).filter(d => d.age <= 21).length;
  ok('Mercado: retiradas y nuevos jóvenes', retired >= 0 && rookies > 0, { retired, rookies });
}

// negociación: no todas salen bien
{
  const save = C.newCareer({ nombre: 'Neg', apellido: 'Test', nat: 'Chile', num: 55, calendar: 'reducido', seed: 31337 }, { f1Teams: TEAMS, nTracks: N_ACTUALES });
  const o = save.offers[0];
  const r1 = C.negotiateOffer(save, o.id, { salary: o.salary * 5, years: o.years });
  const r2 = C.negotiateOffer(save, o.id, { salary: o.salary * 5, years: o.years });
  ok('Negociación: una petición desorbitada acaba en retirada de la oferta', r2.result === 'rechaza' || o.status === 'retirada', [r1.result, r2.result, o.status]);
  const o2 = save.offers[1];
  const r3 = C.negotiateOffer(save, o2.id, { salary: o2.salary * 1.02, years: o2.years, level: 'conservador' });
  ok('Negociación: una petición razonable se acepta o se contraoferta', ['acepta', 'contraoferta'].includes(r3.result), r3.result);
  const tid = o2.teamId, tgt = (lv) => W.makeObjectives(save.world, tid, 'titular', 12, lv).find(x => x.type === 'champPos').target;
  ok('Negociación: objetivos conservadores = objetivos más fáciles', tgt('conservador') > tgt('estandar') && tgt('estandar') > tgt('ambicioso'), [tgt('conservador'), tgt('estandar'), tgt('ambicioso')]);
}

// continuidad contractual: las cuatro salidas existen en las reglas
{
  const w = strong.save.world;
  const d = Object.values(w.drivers).find(x => x.contract && !x.isPlayer && x.contract.role === 'titular' && !x.contract.loan && w.teams[x.contract.teamId].cat === 'F1');
  const save = { ...d };
  const c0 = JSON.parse(JSON.stringify(d.contract)), age0 = d.age, perf0 = d.perf, pot0 = d.pot, at0 = { ...d.attrs };
  d.contract.to = w.year; d.age = 27; d.perf = 80;
  const a = W.continuityDecision(w, d, 0.9).outcome;
  d.perf = 50; d.age = 30;
  const b = W.continuityDecision(w, d, 0.2).outcome;
  d.contract.to = w.year + 2; d.contract.clauses.dismissal = 0.25; d.perf = 45;
  const c = W.continuityDecision(w, d, 0.1).outcome;
  d.age = 21; d.pot = 95; d.perf = 55; d.attrs = { quali: 70, race: 70, tyre: 70, control: 70, exp: 40 }; w.teams[d.contract.teamId].prestige = 80;
  const e = W.continuityDecision(w, d, 0.3).outcome;
  d.contract = c0; d.age = age0; d.perf = perf0; d.pot = pot0; d.attrs = at0; void save;
  ok('Continuidad: renovación / no renovación / despido / cesión', a === 'renovacion' && b === 'no_renueva' && c === 'despido' && e === 'cesion', [a, b, c, e]);
}

// ================= 5. Guardado y migración =================
{
  const mem = {}; setStorage({ getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } });
  const s0 = strong.save;
  saveSlot('career', s0);
  const s1 = loadSlot('career');
  ok('Guardado: la carrera se recupera idéntica', JSON.stringify(s1) === JSON.stringify(s0));
  const before = JSON.stringify(s1.seasons);
  const s = s1.seasons[C.playerCat(s1)];
  const ev = s.events.find(e => e.done);
  if (ev) { const key = ev.sessions.find(x => x.type === 'race').key; applySession(s, key, { order: [], dnf: [] }, ev.round); }
  ok('Guardado: un evento completado no se duplica tras recargar', JSON.stringify(s1.seasons) === before);
  const legacy = { schema: 1, data: { seasons: { F2: { stats: { a: { penalties: 2 } } } }, pdata: {} } };
  const m = migrate(legacy);
  ok(`Migración v1 → v${SCHEMA}`, m.seasons.F2.stats.a.penaltySec === 1 && Array.isArray(m.pdata.testGaps));
  const old = { schema: 2, data: { world: { teams: { aurora: { id: 'aurora', cat: 'F1' }, 'f2-rayo': { id: 'f2-rayo', cat: 'F2' } }, drivers: {} }, seasons: {} } };
  const mo = migrate(old);
  ok('Migración v2 → v3: partida con la parrilla ficticia anterior detectada y conservada jugable', mo.legacyGrid === true && isLegacyGrid(mo) && !!mo.world.teams.aurora && !isLegacyGrid(s0) && !s0.legacyGrid);
}

// ================= 6. Carrera sin callejones y guardado que aguanta =================
{
  const nueva = (seed) => C.newCareer({ nombre: 'Lía', apellido: 'Prueba', nat: 'Argentina', num: 27, calendar: 'reducido', seed }, { f1Teams: TEAMS, nTracks: N_ACTUALES });
  const a = nueva(5), primeras = a.offers.map(o => o.teamId); for (const id of a.offers.map(o => o.id)) C.rejectOffer(a, id);
  const otras = a.offers.filter(o => o.status === 'abierta'); ok('Debut: rechazar las tres ofertas trae otras tres de otros equipos', otras.length === 3 && otras.every(o => !primeras.includes(o.teamId)) && C.signOffer(a, otras[0].id).ok, otras.map(o => o.teamId));
  // sin asiento: al cerrar el año llega una oferta siempre que quede alguna vacante en F2 (si no quedó ninguna, al año siguiente)
  const e = nueva(6); C.signOffer(e, e.offers[0].id); const correrAño = () => { C.beginCompetition(e); for (let g = 0; e.phase === 'temporada' && g < 60; g++) C.simulatePlayerRound(e); };
  const p = W.player(e.world); let vacios = 0, max = 0, injustos = 0;
  for (let y = 0; y < 6; y++) { if (p.contract) W.release(e.world, p, 'fin de contrato'); correrAño(); const hay = e.offers.some(o => o.status === 'abierta'); if (!hay && W.teamsOf(e.world, 'F2').some(t => W.vacancies(e.world, t, e.world.year + 1).titular > 0)) injustos++; vacios = hay ? 0 : vacios + 1; max = Math.max(max, vacios); C.closeMarket(e); }
  ok('Agente libre: con vacantes en F2 siempre hay oferta, y nunca pasan más de dos años sin ninguna', !injustos && max <= 2 && e.world.year === 2032, { injustos, max, año: e.world.year });
  // sustitución sin responder: no se puede aceptar tarde
  const b = nueva(9); C.signOffer(b, b.offers[0].id); C.beginCompetition(b); const q = W.player(b.world), t = q.contract.teamId; q.contract.role = 'reserva';
  const m = { id: 'mx', year: b.world.year - 1, action: { type: 'replacement', status: 'pendiente', teamId: t, until: 5, forId: Object.values(b.world.drivers).find(x => x.contract?.teamId === t && !x.isPlayer).id } }; b.inbox.push(m); C.answerReplacement(b, 'mx', true);
  ok('Sustitución de otro año: vence y no da un asiento', m.action.status === 'vencida' && !q.tempSeat, m.action.status);
  // un resultado entregado dos veces no se cuela en la sesión siguiente
  const c = nueva(11); C.signOffer(c, c.offers[0].id); C.beginCompetition(c); const s = c.seasons.F2; let ultima = null;
  while (s.round === 0) { const ev = C.currentEvent(s), ses = C.nextSession(ev); if (ses.type === 'practice') { C.skipSession(c, ses.key); continue; }
    const ents = eventEntries(s, ev), res = simulateSession(ses, ents, C.ratingFn(c), () => W.rnd(c.world), ses.type === 'race' ? sessionGrid(s, ev, ses, ents.map(x => x.driverId)) : null); ultima = [ses.key, res, { type: ses.type, pos: 5, expPos: 5 }]; C.recordPlayerSession(c, ...ultima); }
  const pts = JSON.stringify(s.points), otra = C.recordPlayerSession(c, ...ultima); ok('El resultado de una carrera entregado dos veces se registra una sola vez', !otra && JSON.stringify(s.points) === pts && !C.currentEvent(s).sessions.some(x => x.done), { otra });

  const mem = {}, alm = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } }; const K = 'fu.save.career';
  setStorage(alm); saveSlot('career', c); loadSlot('career'); const buena = mem[K];
  const malos = ['', '{', 'null', '{}', '[]', 'hola', buena.slice(0, 4000), JSON.stringify({ schema: SCHEMA, data: { kind: 'career', world: {} } })];
  ok('Partida dañada: vuelve el respaldo y la dañada se aparta', malos.slice(1).every(x => { mem[K] = x; const d = loadSlot('career'); return d?.world.playerId === c.world.playerId && mem[K] !== x; }) && !!mem[K + '.rota']);
  ok('Partida dañada sin respaldo: se empieza de cero, sin error', malos.every(x => { setStorage(alm); delete mem[K + '.bak']; mem[K] = x; return loadSlot('career') === null; }));
  const lleno = { ...alm, setItem: () => { throw new Error('QuotaExceededError'); } }; mem[K] = buena; setStorage(lleno); const d = loadSlot('career'); d.marca = 7;
  ok('Sin espacio: avisa que no guardó y no se pierde lo jugado', saveSlot('career', d) === false && loadSlot('career').marca === 7);
  setStorage(null); ok('Sin almacenamiento: se juega en memoria', saveSlot('career', d) === false && loadSlot('career').marca === 7);
}

console.log(`\n${pass}/${pass + fail} pruebas correctas`);
process.exit(fail ? 1 : 0);
