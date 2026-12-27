// FORMULA ULTIMATE — Temporada de competición común (Historia y Campeonato). Pura: sin THREE ni DOM.
// Calendario → eventos → sesiones; aplica resultados una sola vez (idempotente por clave de sesión),
// mantiene clasificación de pilotos y equipos, estadísticas por piloto y determina el campeón.
import { weekendSessions, sprintRounds, pointsFor, gridFrom, standingsTable, knockoutCuts } from './rules.js';
import { TRACKS } from '../tracks.js';

export function createSeason({ id, cat, year, calendar, lengthKey = 'corta', sprints = true, practice = 1, lineup }) {
  const sr = cat === 'F1' ? sprintRounds(calendar.length, sprints) : [];
  const events = calendar.map((track, round) => {
    const isSprint = cat === 'F2' ? true : sr.includes(round);
    return { round, track, sprint: cat === 'F1' && isSprint, done: false, entries: null,
      sessions: weekendSessions(cat, isSprint, lengthKey, { practice, track: TRACKS[track] }).map(s => ({ ...s, done: false, skipped: false, result: null })) };
  });
  const s = { id, cat, year, lengthKey, calendar: calendar.slice(), events, round: 0, points: {}, teamPoints: {}, results: [], stats: {}, done: false, champion: null, teamChampion: null, lineup: lineup.map(e => ({ ...e })) };
  for (const e of lineup) { s.points[e.driverId] = 0; s.teamPoints[e.teamId] = s.teamPoints[e.teamId] || 0; ensureStats(s, e.driverId); }
  return s;
}

function ensureStats(s, id) {
  return s.stats[id] || (s.stats[id] = { starts: 0, wins: 0, podiums: 0, poles: 0, fl: 0, dnf: 0, warnings: 0, penalties: 0, penaltySec: 0, quali: [], race: [], h2h: { w: 0, l: 0 }, pointsRaces: 0 });
}

export const currentEvent = (s) => s.events[s.round] || null;
export const nextSession = (ev) => ev ? ev.sessions.find(x => !x.done) || null : null;

// alineación vigente del evento (se congela al empezar el evento: los cambios del mercado aplican a la siguiente ronda)
export function eventEntries(s, ev = currentEvent(s)) {
  if (!ev.entries) ev.entries = s.lineup.map(e => ({ ...e }));
  for (const e of ev.entries) { if (!(e.driverId in s.points)) s.points[e.driverId] = 0; if (!(e.teamId in s.teamPoints)) s.teamPoints[e.teamId] = 0; ensureStats(s, e.driverId); }
  return ev.entries;
}

// parrilla para una sesión de carrera según su regla y la clasificación previa del evento
export function sessionGrid(s, ev, sess, fallbackOrder) {
  if (sess.type !== 'race') return fallbackOrder.slice();
  const ref = sess.grid ? sess.grid.replace('reverse:', '') : null;
  const q = ref ? ev.sessions.find(x => x.key === ref) : null;
  const order = q && q.result ? q.result.order : null;
  const ids = new Set(eventEntries(s, ev).map(e => e.driverId));
  const base = gridFrom(sess.grid, order ? order.filter(id => ids.has(id)) : null, fallbackOrder);
  for (const id of fallbackOrder) if (!base.includes(id)) base.push(id);
  return base.filter(id => ids.has(id));
}

// result:
//  practice → { order, times }
//  quali    → { order, times, stages?: [[ids que pasan]] }
//  race     → { order (clasificados, ya con sanciones), dnf: [ids], dsq: [ids], fastest, penalties: {id: s}, warnings: {id: n}, times: {id: total} }
// Devuelve false si la sesión ya estaba aplicada (no duplica).
export function applySession(s, key, result, round = s.round) {
  const ev = s.events[round];
  if (!ev) return false;
  const sess = ev.sessions.find(x => x.key === key);
  if (!sess || sess.done) return false;
  const entries = eventEntries(s, ev);
  const teamOf = Object.fromEntries(entries.map(e => [e.driverId, e.teamId]));
  sess.done = true; sess.result = result || null; sess.skipped = !result;
  if (result && sess.type === 'quali') {
    result.order.forEach((id, i) => { const st = ensureStats(s, id); st.quali.push(i + 1); });
    const pole = result.order[0];
    if (pole) {
      ensureStats(s, pole).poles++;
      const pp = s.cat === 'F2' && sess.format === 'single' ? 2 : 0; // F2: 2 puntos por la pole
      if (pp) { s.points[pole] = (s.points[pole] || 0) + pp; s.teamPoints[teamOf[pole]] = (s.teamPoints[teamOf[pole]] || 0) + pp; result.polePoints = pp; }
    }
  }
  if (result && sess.type === 'race') {
    const posMap = {};
    const awarded = {};
    const fuera = new Set([...(result.dnf || []), ...(result.dsq || [])]);      // el orden puede traerlos al final: ni puntúan ni salen dos veces
    result.order.forEach((id, i) => {
      if (fuera.has(id)) return;
      const pos = i + 1; posMap[id] = pos;
      const st = ensureStats(s, id);
      st.starts++; st.race.push(pos);
      if (pos === 1) st.wins++; if (pos <= 3) st.podiums++;
      const pts = pointsFor(s.cat, sess.kind, pos, { fastest: result.fastest === id });
      if (pts > 0) st.pointsRaces++;
      awarded[id] = pts;
      s.points[id] = (s.points[id] || 0) + pts;
      s.teamPoints[teamOf[id]] = (s.teamPoints[teamOf[id]] || 0) + pts;
    });
    for (const id of result.dnf || []) { const st = ensureStats(s, id); st.starts++; st.dnf++; st.race.push(entries.length); posMap[id] = entries.length; awarded[id] = 0; }
    for (const id of result.dsq || []) { const st = ensureStats(s, id); st.starts++; st.penalties++; st.race.push(entries.length); posMap[id] = entries.length; awarded[id] = 0; }
    if (result.fastest) ensureStats(s, result.fastest).fl++;
    for (const [id, n] of Object.entries(result.warnings || {})) ensureStats(s, id).warnings += n;
    for (const [id, sec] of Object.entries(result.penalties || {})) if (sec > 0) { const st = ensureStats(s, id); st.penalties += Math.max(1, Math.round(sec / 0.5)); st.penaltySec += sec; }
    // duelo con el compañero de equipo
    const byTeam = {};
    for (const e of entries) (byTeam[e.teamId] = byTeam[e.teamId] || []).push(e.driverId);
    for (const ids of Object.values(byTeam)) if (ids.length === 2 && posMap[ids[0]] && posMap[ids[1]]) {
      const [a, b] = posMap[ids[0]] < posMap[ids[1]] ? ids : [ids[1], ids[0]];
      ensureStats(s, a).h2h.w++; ensureStats(s, b).h2h.l++;
    }
    result.points = awarded;
    s.results.push(posMap);
  }
  if (ev.sessions.every(x => x.done)) {
    ev.done = true;
    s.round = Math.min(s.events.length, round + 1);
    if (s.round >= s.events.length) finishSeason(s);
  }
  return true;
}

export function finishSeason(s) {
  if (s.done) return;
  s.done = true;
  const d = driverStandings(s), t = teamStandings(s);
  s.champion = d[0] ? d[0].id : null;
  s.teamChampion = t[0] ? t[0].id : null;
}

export const driverStandings = (s) => standingsTable(s.points, s.results);
export function teamStandings(s) {
  return Object.entries(s.teamPoints).map(([id, pts]) => ({ id, pts })).sort((a, b) => b.pts - a.pts || a.id.localeCompare(b.id));
}

// ---------- simulación de sesiones sin el jugador (otras categorías o cuando el jugador no corre) ----------
// rating(id, type) → número (más alto = más rápido). rng() → [0,1).
export function simulateSession(sess, entries, rating, rng, gridOrder = null) {
  const ids = entries.map(e => e.driverId);
  const noise = (sd) => { let u = 0; for (let i = 0; i < 4; i++) u += rng(); return (u - 2) * sd; };
  if (sess.type === 'practice' || sess.type === 'quali') {
    const sc = ids.map(id => ({ id, v: rating(id, 'quali') + noise(2.2) }));
    sc.sort((a, b) => b.v - a.v);
    const times = Object.fromEntries(sc.map((x, i) => [x.id, +(80 + (100 - x.v) * 0.12 + i * 0.01).toFixed(3)]));
    const res = { order: sc.map(x => x.id), times, simulated: true };
    if (sess.format === 'knockout') { const [a, b] = knockoutCuts(ids.length); res.stages = [res.order.slice(0, a), res.order.slice(0, b)]; }
    return res;
  }
  const start = gridOrder || ids;
  const sc = start.map((id, gi) => ({ id, v: rating(id, 'race') + noise(3) - gi * 0.18, dnf: rng() < 0.035 + Math.max(0, 70 - rating(id, 'control')) * 0.002 }));
  const fin = sc.filter(x => !x.dnf).sort((a, b) => b.v - a.v);
  const fastest = fin.slice(0, 6)[Math.floor(rng() * Math.min(6, fin.length))]?.id || null;
  return { order: fin.map(x => x.id), dnf: sc.filter(x => x.dnf).map(x => x.id), fastest, penalties: {}, warnings: {}, simulated: true };
}

// simula todas las sesiones pendientes del evento actual (para una categoría en la que no corre el jugador)
export function simulateEvent(s, rating, rng, fallbackOrder) {
  const ev = currentEvent(s); if (!ev) return false;
  const entries = eventEntries(s, ev);
  for (const sess of ev.sessions) {
    if (sess.done) continue;
    if (sess.type === 'practice') { applySession(s, sess.key, null, ev.round); continue; }
    const grid = sessionGrid(s, ev, sess, fallbackOrder || entries.map(e => e.driverId));
    applySession(s, sess.key, simulateSession(sess, entries, rating, rng, grid), ev.round);
  }
  return true;
}
