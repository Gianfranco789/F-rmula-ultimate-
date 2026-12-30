// FORMULA ULTIMATE — Modo historia: orquestación de la carrera profesional (pura: sin THREE ni DOM).
// Fases de cada temporada: pretemporada → temporada (eventos y mercado durante la temporada) →
// conclusión (evaluación, continuidad contractual) → mercado (ofertas, negociación) → siguiente temporada.
// El jugador empieza en F2 y compite de verdad; su progresión depende de lo que hace en pista.
import { buildCalendar, SEASON_YEAR0 } from './rules.js';
import { createSeason, currentEvent, nextSession, applySession, simulateEvent, eventEntries, driverStandings, teamStandings } from './season.js';
import {
  createWorld, rnd, player, teamsOf, lineupOf, raceTeamId, effRole, carRank, ability, sign, release, salaryFor, makeObjectives,
  evaluateObjectives, seasonScore, applySeasonEvaluation, developAI, continuityDecision, generateOffers, negotiate, acceptOffer,
  runMarket, vacancies, newRookie, validateWorld, teamValue
  , negoProfile } from './world.js';
import * as H from './historia.js';
import { sortearCalendario, semillaTemporada, sorpresaHistorica } from './calendario.js';
import { HISTORICOS } from '../tracks.js';

export const CAREER_VERSION = 1;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v, d = 0) => { const k = 10 ** d; return Math.round(v * k) / k; };
const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;

// ---------- creación ----------
export function newCareer({ nombre, apellido, nat, num, abrev, calendar = 'completo', length = 'corta', difficulty = 1, sprints = true, seed }, { f1Teams, nTracks }) {
  const world = createWorld({ seed: seed ?? (Date.now() & 0x7fffffff), year: SEASON_YEAR0, f1Teams, player: { nombre, apellido, nat, num, abrev } });
  const save = {
    kind: 'career', version: CAREER_VERSION, world, config: { calendar, length, difficulty, sprints, nTracks },
    phase: 'contrato_inicial', seasons: {}, inbox: [], offers: [], history: [], processed: {}, pdata: newPData(), created: Date.now()
  };
  save.offers = initialOffers(save);
  msg(save, 'Agencia de pilotos', 'Primeras ofertas en Fórmula 2', `Tres equipos de F2 te ofrecen un asiento para tu temporada de debut. Compara condiciones y objetivos antes de firmar: el coche condiciona lo que se esperará de ti.`, 'ofertas');
  return save;
}
const newPData = () => ({ tests: 0, testGaps: [], sessions: 0, notes: [] });

function initialOffers(save, ya = []) {
  const w = save.world, p = player(w), nRaces = racesPerSeason(save, 'F2');
  const ts = teamsOf(w, 'F2').sort((a, b) => b.car - a.car).slice(3); // equipos medios y modestos apuestan por un debutante
  const chosen = [], otros = ts.filter(t => !ya.includes(t.id)); if (otros.length >= 3) ts.splice(0, ts.length, ...otros);
  while (chosen.length < 3 && ts.length) chosen.push(ts.splice(Math.floor(rnd(w) * ts.length), 1)[0]);
  return chosen.map(t => {
    const salary = salaryFor(w, p, t, 'titular');
    const o = { id: 'of' + (w.nextId++), teamId: t.id, cat: 'F2', role: 'titular', salary, years: 1 + Math.floor(rnd(w) * 2), level: 'estandar', interest: round(.45 + rnd(w) * .4, 2), rounds: 0, patience: negoProfile(t).patience, status: 'abierta', year: w.year, nRaces, initial: true };
    o.objectives = makeObjectives(w, t.id, 'titular', nRaces, 'estandar');
    return o;
  });
}

export function racesPerSeason(save, cat) {
  const n = save.seasons[cat]?.events?.length || buildCalendar(save.config.nTracks, save.config.calendar).length;
  return cat === 'F2' ? n * 2 : n; // F2: sprint + principal en cada ronda
}

export function msg(save, from, subject, body, kind = 'info', action = null) {
  const w = save.world;
  save.inbox.unshift({ id: 'm' + (w.nextId++), year: w.year, round: save.seasons.F2 ? save.seasons[playerCat(save) || 'F2']?.round ?? 0 : 0, from, subject, body, kind, action, read: false });
  if (save.inbox.length > 120) save.inbox.length = 120;
}

// ---------- estado del jugador ----------
export const playerDriver = (save) => player(save.world);
export function playerCat(save) {
  const p = playerDriver(save); const c = p.contract;
  if (!c) return p.cat || 'F2';
  return c.loan ? save.world.teams[c.loan.toTeamId].cat : save.world.teams[c.teamId].cat;
}
export function playerRacing(save) {
  const p = playerDriver(save);
  if (p.tempSeat) return { teamId: p.tempSeat, temp: true };
  if (p.contract && effRole(p) === 'titular' && p.contract.from <= save.world.year) return { teamId: raceTeamId(p), temp: false };
  return null;
}

// ---------- firma del contrato inicial / ofertas ----------
export function signOffer(save, offerId) {
  const w = save.world, o = save.offers.find(x => x.id === offerId);
  if (!o || !['abierta', 'aceptada_por_equipo'].includes(o.status)) return { ok: false, error: 'Oferta no disponible' };
  if (o.initial) {
    // debut: el equipo libera el asiento del piloto con menor valor para el jugador
    const t = w.teams[o.teamId];
    const seat = lineupOf(w, t.id).sort((a, b) => teamValue(w, t, a) - teamValue(w, t, b))[0];
    if (seat) release(w, seat, 'sustituido');
    const p = player(w);
    sign(w, p, t, { role: 'titular', years: o.years, salary: o.salary, objectives: o.objectives, level: o.level, from: w.year });
    for (const x of save.offers) if (x !== o) x.status = 'rechazada';
    o.status = 'firmada';
    msg(save, t.nombre, `Bienvenido a ${t.nombre}`, `Contrato firmado: ${o.years} temporada(s), ${o.salary} k€/temporada. Objetivos: ${o.objectives.map(x => x.label + ' ' + fmtTarget(x)).join(' · ')}.`, 'contrato');
    H.iniciar(save);
    startSeason(save);
    return { ok: true };
  }
  acceptOffer(w, o); H.trasFirma(save, o);
  for (const x of save.offers) if (x !== o && x.status !== 'firmada') x.status = 'rechazada';
  const t = w.teams[o.teamId];
  msg(save, t.nombre, 'Contrato firmado', `${o.role === 'titular' ? 'Piloto titular' : 'Piloto reserva'}${o.loan ? ` cedido a ${w.teams[o.loan.toTeamId].nombre}` : ''} · ${o.years} temporada(s) · ${o.salary} k€/temporada.`, 'contrato');
  return { ok: true };
}
export function fmtTarget(o) {
  if (o.type === 'pointsPct' || o.type === 'teammate') return '≥ ' + Math.round(o.target * 100) + ' %';
  if (o.type === 'champPos') return 'P' + o.target + ' o mejor';
  if (o.type === 'dnf') return '≤ ' + o.target;
  if (o.type === 'testPace') return '≤ ' + o.target + ' %';
  return '≥ ' + o.target;
}
export function negotiateOffer(save, offerId, ask) {
  const o = save.offers.find(x => x.id === offerId);
  if (!o) return { result: 'cerrada', notes: ['Oferta no encontrada'] };
  if (o.initial) { // los equipos de F2 negocian igual que el resto
    const r = negotiate(save.world, o, ask);
    if (r.result === 'acepta') o.status = 'abierta', o.agreed = true;
    reponerIniciales(save); return r;
  }
  return negotiate(save.world, o, ask);
}
export function rejectOffer(save, offerId) {
  const o = save.offers.find(x => x.id === offerId); if (o && o.status !== 'firmada') o.status = 'rechazada';
  if (o?.initial) reponerIniciales(save);
}
// en el debut, si rechazaste o perdiste las tres ofertas, llegan otras: sin equipo no se podría empezar
function reponerIniciales(save) {
  if (save.phase !== 'contrato_inicial' || save.offers.some(o => o.status === 'abierta' || o.status === 'aceptada_por_equipo')) return;
  save.offers = initialOffers(save, save.offers.map(o => o.teamId));
  msg(save, 'Agencia de pilotos', 'Nuevas ofertas en Fórmula 2', 'Otros equipos preguntaron por ti. Compara condiciones y objetivos antes de firmar.', 'ofertas');
}

// ---------- temporada ----------
function lineupFor(w, cat) {
  const out = [], alineados = (t) => lineupOf(w, t.id).sort((a, b) => (b.isPlayer && !!b.tempSeat) - (a.isPlayer && !!a.tempSeat)).slice(0, t.seats);   // si el jugador aceptó la sustitución, ese asiento es suyo
  for (const t of teamsOf(w, cat)) {
    let ds = alineados(t);
    // plaza vacía (lesión, despido…): entra el reserva del equipo o un agente libre con contrato temporal
    while (ds.length < t.seats) {
      const reserve = Object.values(w.drivers).find(d => !d.isPlayer && d.contract && d.contract.teamId === t.id && d.contract.role === 'reserva' && !d.contract.loan && !d.tempSeat && d.injuredRounds <= 0);
      const fill = reserve || Object.values(w.drivers).find(d => !d.isPlayer && !d.contract && d.status === 'libre' && !d.tempSeat) || newRookie(w, cat);
      fill.tempSeat = t.id; ds = alineados(t);
    }
    for (const d of ds) out.push({ driverId: d.id, teamId: t.id });
  }
  return out;
}

export function startSeason(save) {
  const w = save.world;
  const key = 'inicio-' + w.year;
  if (save.processed[key]) return false;
  save.processed[key] = true;
  const seed = semillaTemporada(w, w.year), previo = save.seasons.F2?.calendar || [], cal = sorpresaHistorica(sortearCalendario(save.config.nTracks, save.config.calendar, { seed, previo }), save.config.calendar, { year: w.year, seed, previo, historicos: HISTORICOS });
  for (const cat of ['F2', 'F1']) save.seasons[cat] = createSeason({ id: `${cat}-${w.year}`, cat, year: w.year, calendar: cal, lengthKey: save.config.length, sprints: save.config.sprints, lineup: lineupFor(w, cat) });
  save.pdata = newPData();
  save.phase = 'pretemporada';
  const p = player(w), c = p.contract;
  if (c) {
    const t = w.teams[c.teamId], rt = c.loan ? w.teams[c.loan.toTeamId] : t;
    msg(save, rt.nombre, `Pretemporada ${w.year} · Presentación del equipo`,
      `${rt.nombre} (${rt.cat}) ${rt.cat === 'F2' ? `presenta su temporada ${w.year}: el coche es idéntico para todos y es el ${carRank(w, rt.id)}.º equipo mejor preparado según los test de invierno.` : `presenta su coche para ${w.year}: ${carRank(w, rt.id)}.º mejor monoplaza de la parrilla según los datos de invierno.`} Tu rol: ${roleLabel(effRole(p))}${c.loan ? ` (cedido por ${t.nombre})` : ''}. Objetivos firmados: ${c.objectives.map(x => x.label + ' ' + fmtTarget(x)).join(' · ') || 'sin objetivos específicos'}.`, 'pretemporada');
  } else msg(save, 'Agencia de pilotos', `Temporada ${w.year} sin asiento`, 'Empiezas el año como agente libre. Sigue entrenando: los equipos vigilan el mercado durante la temporada y habrá nuevas oportunidades al final del año.', 'info');
  validateWorld(w);
  return true;
}
export const roleLabel = (r) => r === 'titular' ? 'piloto titular' : r === 'reserva' ? 'piloto reserva' : 'sin rol';

export function beginCompetition(save) { if (save.phase === 'pretemporada') { save.phase = 'temporada'; H.comienzoTemporada(save); } }

// valoración numérica para simular sesiones de la IA (coche + piloto)
export function ratingFn(save) {
  const w = save.world;
  return (id, type) => {
    const d = w.drivers[id]; const tid = d.tempSeat || raceTeamId(d) || d.teamId;
    const car = tid ? w.teams[tid].car : 80;
    const a = type === 'quali' ? d.attrs.quali : type === 'control' ? d.attrs.control : d.attrs.race * .8 + d.attrs.tyre * .2;
    return (w.teams[tid]?.cat === 'F2' ? 85 + (car - 85) * .6 : car) * 0.6 + a * 0.4;      // F2: mismo coche, el equipo pesa menos
  };
}

// el jugador terminó una sesión jugada en pista (resultado real del motor de carrera)
export function recordPlayerSession(save, key, result, pinfo, antes = null) {
  const s = save.seasons[playerCat(save)];
  const ev = currentEvent(s);
  if (!ev || nextSession(ev)?.key !== key) return false; // solo la sesión que toca: un resultado repetido no se cuela en la ronda siguiente
  const pk = `${s.id}:${ev.round}:${key}`;
  if (save.processed[pk]) return false; // nunca se duplica una sesión completada
  const ok = applySession(s, key, result, ev.round);
  if (!ok) return false;
  save.processed[pk] = true;
  if (pinfo) developPlayer(save, pinfo);
  antes?.(); // la historia toma nota antes de que la ronda se cierre
  if (ev.done) afterRound(save, ev.round);
  return true;
}
// sesión saltada (libres opcionales) o ronda en la que el jugador no compite (reserva / agente libre)
export function skipSession(save, key) {
  const s = save.seasons[playerCat(save)], ev = currentEvent(s);
  const sess = ev && ev.sessions.find(x => x.key === key);
  if (!sess || sess.done || sess.type !== 'practice') return false;
  applySession(s, key, null, ev.round);
  return true;
}
export function simulatePlayerRound(save) {
  if (playerRacing(save)) return false;
  const cat = playerCat(save), s = save.seasons[cat], ev = currentEvent(s);
  if (!ev) return false;
  const r = ev.round;
  simulateEvent(s, ratingFn(save), () => rnd(save.world));
  afterRound(save, r);
  return true;
}

// tras cada ronda: la otra categoría disputa la misma ronda, lesiones, sustituciones y mercado durante la temporada
export function afterRound(save, roundIdx) {
  const w = save.world, key = `ronda-${w.year}-${roundIdx}`;
  if (save.processed[key]) return;
  save.processed[key] = true;
  const pc = playerCat(save);
  for (const cat of ['F2', 'F1']) {
    const s = save.seasons[cat];
    while (s.round <= roundIdx && !s.done) { if (cat === pc && s.round === roundIdx && currentEvent(s)?.done) break; simulateEvent(s, ratingFn(save), () => rnd(w)); }
  }
  // fin de sustitución temporal del jugador
  const p = player(w);
  if (p.tempSeat && p.tempUntil != null && roundIdx >= p.tempUntil) { const t = w.teams[p.tempSeat]; const fd = w.drivers[p.tempFor]; if (fd && fd.injuredRounds <= 0) fd.tempOut = false; p.tempSeat = null; p.tempUntil = null; msg(save, t.nombre, 'Fin de la sustitución', 'El titular vuelve a estar disponible. El equipo ha tomado nota de tu fin de semana.', 'info'); }
  // recuperación de lesionados
  for (const d of Object.values(w.drivers)) if (d.injuredRounds > 0) { d.injuredRounds--; if (d.injuredRounds <= 0) { d.tempOut = false; for (const x of Object.values(w.drivers)) if (x.tempSeat === raceTeamId(d) && !x.isPlayer && x.tempFor === d.id) { x.tempSeat = null; x.tempFor = null; } } }
  vencerSustituciones(save, roundIdx);
  const nRounds = save.seasons[pc].events.length;
  if (roundIdx < nRounds - 1) midSeasonMarket(save, roundIdx);
  H.trasRonda(save, roundIdx); refreshLineups(save);      // la historia puede bajarte o subirte del auto
  if (save.seasons.F1.done && save.seasons.F2.done) concludeSeason(save);
}

function midSeasonMarket(save, roundIdx) {
  const w = save.world, p = player(w);
  // lesiones / indisposiciones (deterministas por semilla): baja de 1–2 rondas
  for (const cat of ['F1', 'F2']) for (const e of lineupFor(w, cat)) {
    const d = w.drivers[e.driverId];
    if (d.isPlayer || d.tempSeat || rnd(w) > 0.018) continue;
    d.injuredRounds = 1 + Math.floor(rnd(w) * 2); d.tempOut = true;
    const t = w.teams[e.teamId];
    const isPlayerTeam = p.contract && p.contract.teamId === t.id && p.contract.role === 'reserva' && !p.contract.loan;
    if (isPlayerTeam) {
      msg(save, t.nombre, `Oportunidad: sustituir a ${d.nombre} ${d.apellido}`, `${d.nombre} ${d.apellido} no podrá correr ${d.injuredRounds === 1 ? 'la próxima ronda' : 'las próximas 2 rondas'}. El equipo te ofrece su asiento: libres, clasificación y carrera completas.`, 'sustitucion', { type: 'replacement', teamId: t.id, forId: d.id, rounds: d.injuredRounds, until: roundIdx + d.injuredRounds, status: 'pendiente' });
    } else {
      const reserve = Object.values(w.drivers).find(x => !x.isPlayer && x.contract && x.contract.teamId === t.id && x.contract.role === 'reserva' && !x.contract.loan && !x.tempSeat);
      const fill = reserve || Object.values(w.drivers).find(x => !x.isPlayer && !x.contract && x.status === 'libre' && !x.tempSeat);
      if (fill) { fill.tempSeat = t.id; fill.tempFor = d.id; }
      w.log.push({ year: w.year, round: roundIdx, text: `${t.nombre}: ${d.apellido} baja; le sustituye ${fill ? fill.apellido : '—'}` });
    }
  }
  // a mitad de temporada: evaluación provisional del reserva del jugador (sus tests) → posible fin de semana de evaluación
  const half = Math.floor(save.seasons[playerCat(save)].events.length / 2);
  if (roundIdx === half - 1 && p.contract && p.contract.role === 'reserva' && !p.contract.loan && !p.tempSeat) {
    const t = w.teams[p.contract.teamId];
    const gaps = save.pdata.testGaps;
    const titulars = lineupOf(w, t.id);
    const weak = titulars.sort((a, b) => a.perf - b.perf)[0];
    if (gaps.length >= 2 && avg(gaps) < 0.8 && weak && weak.perf < 72) {
      msg(save, t.nombre, 'Fin de semana de evaluación', `Tus datos de test están a ${avg(gaps).toFixed(2)} % del titular. El equipo quiere verte en carrera y te cede el asiento de ${weak.apellido} en la próxima ronda.`, 'sustitucion', { type: 'replacement', teamId: t.id, forId: weak.id, rounds: 1, until: roundIdx + 1, status: 'pendiente', evaluation: true });
    }
  }
  // despido a mitad de temporada (IA): solo con rendimiento muy por debajo de lo firmado y cláusula activa
  if (roundIdx === half) for (const cat of ['F1']) {
    const s = save.seasons[cat], st = driverStandings(s);
    for (const e of lineupFor(w, cat)) {
      const d = w.drivers[e.driverId]; if (d.isPlayer || !d.contract || d.tempSeat) continue;
      const ss = s.stats[d.id]; if (!ss || ss.starts < 3) continue;
      const ev = evaluateObjectives(d.contract, ss, st.findIndex(x => x.id === d.id) + 1);
      if (ev.score < 0.2 && d.contract.clauses.dismissal > 0 && w.teams[e.teamId].prestige >= 70 && rnd(w) < 0.5) {
        const t = w.teams[e.teamId]; release(w, d, 'despedido'); w.log.push({ year: w.year, round: roundIdx, text: `${t.nombre} despide a ${d.apellido} a mitad de temporada` });
        msg(save, 'Prensa del paddock', `${t.nombre} despide a ${d.nombre} ${d.apellido}`, 'Movimiento en el mercado a mitad de temporada: el equipo busca reemplazo inmediato.', 'mercado');
      }
    }
  }
}

// actualiza las alineaciones; si el evento en curso aún no ha empezado, su lista de inscritos se rehace
function refreshLineups(save) {
  const w = save.world;
  for (const cat of ['F2', 'F1']) {
    const s = save.seasons[cat]; if (!s) continue;
    s.lineup = lineupFor(w, cat);
    const ev = currentEvent(s);
    if (ev && ev.entries && !ev.sessions.some(x => x.done)) ev.entries = null;
  }
}

// una sustitución vale solo para las rondas en que falta el titular: sin respuesta a tiempo, se vence (también al cambiar de año o si ya no eres reserva)
export function vencerSustituciones(save, roundIdx = Infinity) {
  const w = save.world, p = player(w), c = p.contract;
  for (const m of save.inbox) {
    const a = m.action; if (a?.type !== 'replacement' || a.status !== 'pendiente') continue;
    if (m.year !== w.year || roundIdx >= a.until || p.tempSeat || !c || c.teamId !== a.teamId || c.role !== 'reserva' || c.loan) a.status = 'vencida';
  }
}
export function answerReplacement(save, msgId, accept) {
  vencerSustituciones(save, (save.seasons[playerCat(save)]?.round ?? 0) - 1);
  const m = save.inbox.find(x => x.id === msgId); const a = m && m.action;
  if (!a || a.type !== 'replacement' || a.status !== 'pendiente') return false;
  const w = save.world, p = player(w);
  a.status = accept ? 'aceptada' : 'rechazada';
  if (accept) {
    // el sustituto provisional que el equipo había colocado mientras el jugador decidía deja la plaza
    for (const x of Object.values(w.drivers)) if (!x.isPlayer && x.tempSeat === a.teamId && (!x.tempFor || x.tempFor === a.forId)) { x.tempSeat = null; x.tempFor = null; }
    p.tempSeat = a.teamId; p.tempUntil = a.until; p.tempFor = a.forId; w.drivers[a.forId].tempOut = true; save.pdata.replacements = (save.pdata.replacements || 0) + 1;
    vencerSustituciones(save);      // un solo asiento a la vez
  } else { const t = w.teams[a.teamId]; const fill = Object.values(w.drivers).find(x => !x.isPlayer && !x.contract && x.status === 'libre' && !x.tempSeat); if (fill) { fill.tempSeat = t.id; fill.tempFor = a.forId; } }
  refreshLineups(save);
  return true;
}

// ---------- reserva: test privado con datos reales del titular ----------
export function recordTest(save, { playerBest, refBest, laps, validLaps, trackIdx }) {
  const gap = isFinite(playerBest) && isFinite(refBest) && refBest > 0 ? (playerBest - refBest) / refBest * 100 : null;
  const pd = save.pdata; pd.tests++;
  if (gap !== null) pd.testGaps.push(round(gap, 2));
  const p = playerDriver(save);
  p.attrs.exp = round(clamp(p.attrs.exp + 0.8, 0, 99), 1);
  if (gap !== null) { // adaptación y ritmo medidos contra el titular
    const measured = clamp(ability(p) + (0.8 - gap) * 4, 35, 99);
    p.attrs.quali = round(p.attrs.quali + (measured - p.attrs.quali) * 0.06, 1);
  }
  const tId = p.contract?.teamId;
  msg(save, tId ? save.world.teams[tId].nombre : 'Equipo', 'Informe de ingeniería del test', gap === null ? `Test completado (${laps} vueltas) sin una vuelta válida de referencia.` : `Mejor vuelta válida a ${gap >= 0 ? '+' : ''}${gap.toFixed(2)} % del titular en ${validLaps}/${laps} vueltas válidas.`, 'test');
  return gap;
}

// desarrollo del jugador con datos medidos en pista (complementa su pericia real, no la sustituye)
export function developPlayer(save, d) {
  const p = playerDriver(save), A = p.attrs, k = 0.12;
  const toward = (key, measured, kk = k) => { A[key] = round(A[key] + (clamp(measured, 35, 99) - A[key]) * kk, 1); };
  if (d.type === 'quali' && d.pos) toward('quali', 70 + (d.expPos - d.pos) * 2.2 + (d.beatTeammate === true ? 3 : d.beatTeammate === false ? -3 : 0));
  if (d.type === 'race' && d.pos) {
    toward('race', 70 + (d.expPos - d.pos) * 1.8 + ((d.grid || d.pos) - d.pos) * 0.6);
    if (d.lapCv != null) toward('tyre', 94 - d.lapCv * 900, 0.08);
  }
  if (d.type !== 'practice') toward('control', 90 - (d.warnings || 0) * 4 - (d.wallHits || 0) * 2 - (d.dnf ? 15 : 0), 0.08);
  A.exp = round(clamp(A.exp + 0.6, 0, 99), 1);
  save.pdata.sessions++;
}

// ---------- conclusión de temporada: evaluación y continuidad ----------
export function concludeSeason(save) {
  const w = save.world, key = 'fin-' + w.year;
  if (save.processed[key]) return false;
  save.processed[key] = true;
  const p = player(w);
  const summary = { year: w.year, cat: playerCat(save) };
  const evals = {};
  for (const cat of ['F2', 'F1']) {
    const s = save.seasons[cat], st = driverStandings(s);
    for (const d of Object.values(w.drivers)) {
      if (d.status === 'retirado' || !(d.id in s.stats)) continue;
      d.lastTeamId = raceTeamId(d) || d.tempSeat || d.lastTeamId;
      const ev = seasonScore(w, d, s, st);
      if (!ev) continue;
      evals[d.id] = { ...ev, cat };
      applySeasonEvaluation(w, d, ev, cat);
    }
  }
  for (const d of Object.values(w.drivers)) if (d.status !== 'retirado' && !evals[d.id] && !d.isPlayer) applySeasonEvaluation(w, d, null);
  // jugador: evaluación, objetivos y decisión del equipo
  const pe = evals[p.id];
  const pcat = playerCat(save);
  const st = driverStandings(save.seasons[pcat]);
  const champPos = st.findIndex(x => x.id === p.id) + 1;
  const pst = save.seasons[pcat].stats[p.id] || { starts: 0, podiums: 0, pointsRaces: 0, h2h: { w: 0, l: 0 }, dnf: 0, race: [], quali: [], wins: 0 };
  const gaps = save.pdata.testGaps;
  const obj = p.contract ? evaluateObjectives(p.contract, pst, champPos || null, { tests: save.pdata.tests, testGap: gaps.length ? Math.min(...gaps) : null }) : { items: [], score: 0 };
  if (!pe && p.contract) applySeasonEvaluation(w, p, null);
  // la reserva sin carreras: su rendimiento se valora con los tests
  if (!pe && p.contract && p.contract.role === 'reserva') p.perf = round(clamp(p.perf + (gaps.length ? (0.8 - avg(gaps)) * 6 : -2), 10, 99));
  summary.evaluation = pe || null; summary.objectives = obj; summary.champPos = champPos || null;
  summary.team = p.contract ? w.teams[raceTeamId(p) || p.contract.teamId].nombre : null; summary.role = p.contract ? effRole(p) : null;
  summary.stats = { ...pst }; summary.rep = p.rep; summary.perf = p.perf; summary.pot = p.pot;
  summary.champion = save.seasons[pcat].champion; summary.teamChampion = save.seasons[pcat].teamChampion;
  H.antesDeMercado(save, champPos, pcat);
  // decisión contractual para todos (jugador incluido) con las mismas reglas
  p.lastSalary = 0;
  const decisions = [];
  for (const d of Object.values(w.drivers)) {
    if (!d.contract || d.status === 'retirado') continue;
    const cat = w.teams[raceTeamId(d) || d.contract.teamId].cat;
    const s = save.seasons[cat];
    const dst = s.stats[d.id];
    const f = d.isPlayer ? obj.score : dst ? evaluateObjectives(d.contract, dst, driverStandings(s).findIndex(x => x.id === d.id) + 1).score : 0.5;
    const dec = d.salida === w.year ? { outcome: 'no_renueva', detail: 'El equipo busca otro perfil para ese asiento' } : continuityDecision(w, d, f, evals[d.id]);
    if (!dec) continue;
    decisions.push({ d, dec, f });
  }
  // primero se resuelven las plazas ya ocupadas (renovaciones, salidas); después vuelven los cedidos y por último
  // las nuevas cesiones, que solo pueden usar asientos que sigan libres para la temporada siguiente
  const order = (o) => o === 'fin_cesion' ? 1 : o === 'cesion' ? 2 : 0;
  decisions.sort((a, b) => order(a.dec.outcome) - order(b.dec.outcome));
  for (const { d, dec, f } of decisions) applyDecision(save, d, dec, f);
  // salario de la temporada
  if (p.contract || summary.role) p.money = round((p.money || 0) + (p.lastSalary || 0), -1);
  // retiradas y rotación generacional
  for (const d of Object.values(w.drivers)) if (!d.isPlayer && d.status !== 'retirado' && !d.contract && (d.age >= 38 || (d.age >= 35 && d.perf < 62))) { d.status = 'retirado'; w.log.push({ year: w.year, text: `${d.nombre} ${d.apellido} anuncia su retirada` }); }
  for (const d of Object.values(w.drivers)) { d.tempSeat = null; d.tempUntil = null; d.tempFor = null; d.tempOut = false; d.injuredRounds = 0; }
  for (const d of Object.values(w.drivers)) if (!d.isPlayer && d.status !== 'retirado') developAI(w, d);
  vencerSustituciones(save);
  save.history.push(summary);
  p.history.push({ year: w.year, cat: pcat, team: summary.team, role: summary.role, champPos: summary.champPos, wins: pst.wins || 0, podiums: pst.podiums || 0, starts: pst.starts || 0, points: save.seasons[pcat].points[p.id] || 0 });
  // ofertas del mercado para el jugador (además de la renovación o cesión que proponga su equipo)
  const nR = racesPerSeason(save, 'F1');
  const market = H.aplicarMercado(save, generateOffers(w, { nRaces: nR }), nR);
  save.offers = [...(save.offers.filter(o => o.status === 'abierta' && o.fromTeamDecision)), ...market];
  if (!summary.role && !p.contract && !save.offers.length) volverAEmpezar(save, nR);
  save.phase = 'mercado';
  const lines = [];
  if (pe) lines.push(`Clasificación final: P${champPos}. Rendimiento ${p.perf} · Reputación ${p.rep} · Potencial ${p.pot}.`);
  lines.push(`Objetivos: ${Math.round(obj.score * 100)} % cumplidos.`);
  msg(save, 'Dirección deportiva', `Balance de la temporada ${w.year}`, lines.join(' '), 'evaluacion');
  if (!save.offers.some(o => o.status === 'abierta')) msg(save, 'Agencia de pilotos', 'Sin ofertas por ahora', p.contract && p.contract.to > w.year ? 'Sigues con contrato vigente para la próxima temporada.' : 'Ningún equipo ha presentado una oferta. Puedes seguir como agente libre: el mercado se mueve durante la temporada y tu reputación se mantiene.', 'mercado');
  else msg(save, 'Agencia de pilotos', `${save.offers.filter(o => o.status === 'abierta').length} oferta(s) para ${w.year + 1}`, 'Revisa cada oferta: puedes aceptarla, rechazarla o negociar salario, duración, rol y nivel de objetivos.', 'ofertas');
  H.cierre(save);
  return true;
}

// después de un año entero sin asiento el equipo más modesto de F2 con un asiento vacante da otra oportunidad. Si ese invierno no hay ninguno, llega al siguiente
function volverAEmpezar(save, nRaces) {
  const w = save.world, p = player(w), y = w.year + 1, t = teamsOf(w, 'F2').filter(x => vacancies(w, x, y).titular > 0).sort((a, b) => a.prestige - b.prestige)[0]; if (!t) return;
  const o = { id: 'of' + (w.nextId++), teamId: t.id, cat: 'F2', role: 'titular', salary: salaryFor(w, p, t, 'titular'), years: 1, level: 'estandar', interest: .4, rounds: 0, patience: 2, status: 'abierta', year: y, nRaces };
  o.objectives = makeObjectives(w, t.id, 'titular', nRaces, 'estandar'); save.offers.push(o); ((w.heldSeats ||= {})[t.id] ||= { titular: 0, reserva: 0 }).titular++;
}

function applyDecision(save, d, dec, f) {
  const w = save.world, c = d.contract, t = w.teams[c.teamId];
  const P = d.isPlayer;
  if (P) d.lastSalary = c.salary;
  const yNext = w.year + 1;
  switch (dec.outcome) {
    case 'renovacion': {
      const better = f >= 0.85;
      if (P) {
        const o = { id: 'of' + (w.nextId++), teamId: t.id, cat: t.cat, role: c.role, salary: round(c.salary * (better ? 1.25 : 1.05), -1), years: 2, level: 'estandar', interest: better ? .85 : .6, rounds: 0, patience: 3, status: 'abierta', year: yNext, renewal: true, fromTeamDecision: true, nRaces: racesPerSeason(save, t.cat) };
        o.objectives = makeObjectives(w, t.id, o.role, o.nRaces, 'estandar');
        save.offers.push(o);
        (w.playerHolds = w.playerHolds || []).push({ teamId: t.id, role: o.role });
        // el contrato vigente termina este año; si no firma la renovación, queda libre
        msg(save, t.nombre, 'Oferta de renovación', `${dec.detail}: ${o.salary} k€/temporada durante ${o.years} temporadas.`, 'renovacion');
      } else { c.to = yNext + (d.age < 26 ? 1 : 0); c.salary = round(c.salary * (better ? 1.2 : 1.03), -1); c.objectives = makeObjectives(w, t.id, c.role, racesPerSeason(save, t.cat)); }
      break;
    }
    case 'no_renueva':
      if (P) msg(save, t.nombre, 'Fin de contrato', `${t.nombre} no renovará tu contrato. ${dec.detail}. Quedas libre para negociar con otros equipos.`, 'contrato');
      d.history.push({ year: w.year, teamId: t.id, role: c.role, end: 'no renovado' });
      c.to = Math.min(c.to, w.year); // vence al final de esta temporada
      break;
    case 'despido': {
      const remaining = Math.max(0, c.to - w.year);
      const comp = round(c.salary * remaining * c.clauses.compensation, -1);
      if (P) { d.money = round((d.money || 0) + comp, -1); msg(save, t.nombre, 'Rescisión de contrato', `${dec.detail}. El equipo rescinde tu contrato y abona una indemnización de ${comp} k€.`, 'contrato'); }
      release(w, d, 'despedido');
      break;
    }
    case 'cesion': {
      // solo hacia un equipo menos exigente de la misma categoría o de F1 a F2, nunca de F2 a F1
      const dest = Object.values(w.teams).filter(x => x.id !== t.id && (x.cat === t.cat ? x.prestige < t.prestige : t.cat === 'F1') && vacancies(w, x, yNext).titular > 0).sort((a, b) => (b.cat === t.cat) - (a.cat === t.cat) || b.car - a.car)[0];
      if (!dest) { if (P) msg(save, t.nombre, 'Sigues en el equipo', 'El equipo valoró una cesión, pero no hay asiento disponible: continúas con tu contrato.', 'contrato'); c.to = Math.max(c.to, yNext); break; }
      const loan = { toTeamId: dest.id, role: 'titular', from: yNext, until: yNext, returnRole: c.role === 'titular' ? 'titular' : 'reserva', permanentOption: dest.cat === t.cat };
      if (P) {
        const o = { id: 'of' + (w.nextId++), teamId: t.id, cat: dest.cat, role: c.role, salary: c.salary, years: Math.max(1, c.to - w.year) || 1, level: 'estandar', interest: .7, rounds: 0, patience: 2, status: 'abierta', year: yNext, loan, fromTeamDecision: true, isLoan: true, nRaces: racesPerSeason(save, dest.cat) };
        o.years = Math.max(1, Math.max(c.to, yNext) - w.year);
        o.objectives = makeObjectives(w, dest.id, 'titular', o.nRaces, 'estandar');
        save.offers.push(o);
        (w.playerHolds = w.playerHolds || []).push({ teamId: dest.id, role: 'titular' });
        msg(save, t.nombre, `Propuesta de cesión a ${dest.nombre}`, `${dec.detail}. Correrías una temporada como titular en ${dest.nombre} (${dest.cat}); al terminar, volverías como ${loan.returnRole}${loan.permanentOption ? ' o podrías fichar en propiedad por el equipo receptor' : ''}. Puedes aceptar o pedir salir del equipo.`, 'cesion');
      } else { c.loan = loan; c.to = Math.max(c.to, yNext); d.cat = dest.cat; }
      break;
    }
    case 'fin_cesion': {
      const loanTeam = w.teams[c.loan.toTeamId];
      const ss = save.seasons[loanTeam.cat].stats[d.id];
      const strong = d.perf >= 66 || (ss && ss.podiums > 0);
      const backSeat = vacancies(w, t, yNext).titular > 0;
      const perm = c.loan.permanentOption && d.perf >= 60;
      if (P) {
        const opts = [];
        const back = { id: 'of' + (w.nextId++), teamId: t.id, cat: t.cat, role: strong && backSeat ? 'titular' : 'reserva', salary: c.salary, years: Math.max(1, c.to - w.year) || 1, level: 'estandar', interest: .7, rounds: 0, patience: 2, status: 'abierta', year: yNext, fromTeamDecision: true, returnFromLoan: true, nRaces: racesPerSeason(save, t.cat) };
        back.objectives = makeObjectives(w, t.id, back.role, back.nRaces);
        opts.push(back);
        if (perm) { const o = { id: 'of' + (w.nextId++), teamId: loanTeam.id, cat: loanTeam.cat, role: 'titular', salary: salaryFor(w, d, loanTeam, 'titular'), years: 2, level: 'estandar', interest: .75, rounds: 0, patience: 3, status: 'abierta', year: yNext, fromTeamDecision: true, permanent: true, nRaces: racesPerSeason(save, loanTeam.cat) }; o.objectives = makeObjectives(w, loanTeam.id, 'titular', o.nRaces); opts.push(o); }
        save.offers.push(...opts);
        (w.playerHolds = w.playerHolds || []).push(...opts.map(o => ({ teamId: o.teamId, role: o.role })));
        msg(save, t.nombre, 'Fin de la cesión', `Vuelves a ${t.nombre} como ${back.role}.${perm ? ` ${loanTeam.nombre} quiere ficharte en propiedad.` : ''}`, 'cesion');
        d.history.push({ year: w.year, teamId: loanTeam.id, role: 'cedido', end: 'fin de cesión' });
        d.contract.loan = null; d.contract.to = Math.min(d.contract.to, w.year);
      } else {
        d.history.push({ year: w.year, teamId: loanTeam.id, role: 'cedido', end: 'fin de cesión' });
        c.loan = null; c.role = strong && backSeat ? 'titular' : 'reserva'; d.cat = t.cat;
        if (c.role === 'reserva' && t.reserveSlots < 1) c.to = Math.min(c.to, w.year);
      }
      break;
    }
    default: break;
  }
}

// ---------- mercado y nueva temporada ----------
export function closeMarket(save) {
  const w = save.world, key = 'mercado-' + w.year;
  if (save.phase !== 'mercado' || save.processed[key]) return false; // una sola transición por temporada
  save.processed[key] = true;
  for (const o of save.offers) if (o.status === 'abierta') o.status = 'expirada';
  w.playerHolds = [];
  // nueva generación: cada temporada entran jóvenes al mercado (pruebas de academia / karting)
  for (let i = 0; i < 4; i++) newRookie(w, 'F2');
  const moves = runMarket(w, w.year + 1);
  const p = player(w);
  const pd = { ...p };
  for (const m of moves.slice(0, 40)) w.log.push({ year: w.year + 1, text: `${w.drivers[m.driverId].nombre} ${w.drivers[m.driverId].apellido} → ${w.teams[m.teamId].nombre} (${m.role}${m.from ? ', desde ' + m.from : ''})` });
  const f1Moves = moves.filter(m => w.teams[m.teamId].cat === 'F1' && m.role === 'titular').slice(0, 6);
  if (f1Moves.length) msg(save, 'Prensa del paddock', 'Mercado de pilotos: movimientos confirmados', f1Moves.map(m => `${w.drivers[m.driverId].apellido} → ${w.teams[m.teamId].nombre}`).join(' · '), 'mercado');
  // contratos que vencen: liberar
  for (const d of Object.values(w.drivers)) if (d.contract && d.contract.to < w.year + 1) release(w, d, 'fin de contrato');
  for (const d of Object.values(w.drivers)) d.age++;
  w.year++;
  void pd;
  save.offers = [];
  save.phase = 'pretemporada'; H.nuevaTemporada(save);
  startSeasonForce(save);
  return true;
}
function startSeasonForce(save) { startSeason(save); }

// negativa a una cesión: el jugador pide salir → queda libre y entra en el mercado
export function refuseLoan(save, offerId) {
  const w = save.world, o = save.offers.find(x => x.id === offerId), p = player(w);
  if (!o || !o.isLoan) return false;
  o.status = 'rechazada';
  if (p.contract && p.contract.teamId === o.teamId) { release(w, p, 'salida pactada'); msg(save, w.teams[o.teamId].nombre, 'Salida pactada', 'Rechazas la cesión y pactas tu salida del equipo. Eres agente libre.', 'contrato'); }
  const more = generateOffers(w, { nRaces: racesPerSeason(save, 'F1') }).filter(x => !save.offers.some(y => y.teamId === x.teamId && y.status === 'abierta'));
  save.offers.push(...more);
  return true;
}

export function careerSummary(save) {
  const w = save.world, p = player(w), cat = playerCat(save), s = save.seasons[cat];
  return { p, cat, season: s, ev: s ? currentEvent(s) : null, sess: s ? nextSession(currentEvent(s)) : null, racing: playerRacing(save), standings: s ? driverStandings(s) : [], teams: s ? teamStandings(s) : [] };
}
export { eventEntries, currentEvent, nextSession, driverStandings, teamStandings };
