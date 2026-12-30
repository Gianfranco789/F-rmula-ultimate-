// FORMULA ULTIMATE — Modos sueltos: Campeonato (temporada completa sin carrera profesional),
// Clasificación y Carrera. Comparten el mundo de pilotos (semilla fija → mismas parrillas) y el reglamento.
import { sortearCalendario, sorpresaHistorica } from './calendario.js';
import { buildCalendar, SEASON_YEAR0 } from './rules.js';
import { createSeason, currentEvent, applySession, driverStandings, teamStandings } from './season.js';
import { createWorld, lineupOf, teamsOf, teamValue, release, sign, salaryFor, player } from './world.js';

export const GRID_SEED = 1906;

// mundo de referencia de los modos sueltos (sin carrera profesional); el jugador ocupa un asiento del equipo elegido
export function standaloneWorld({ f1Teams, cat, teamId, driver = {}, seatId = null }) {
  // seatId: el jugador corre como ese piloto de la parrilla (su nombre, número y asiento)
  if (seatId) { const o = gridDrivers(f1Teams, cat).find(d => d.id === seatId); if (o) { driver = { nombre: o.nombre, apellido: o.apellido, abrev: o.abrev, num: o.num, nat: o.nat }; teamId = o.teamId; } else seatId = null; }
  const w = createWorld({ seed: GRID_SEED, year: SEASON_YEAR0, f1Teams, player: { nombre: driver.nombre || 'Piloto', apellido: driver.apellido || 'Jugador', nat: driver.nat || 'España', num: driver.num || 7, abrev: driver.abrev } });
  const p = player(w);
  const t = w.teams[teamId] || teamsOf(w, cat)[0];
  const seat = seatId && w.drivers[seatId] || lineupOf(w, t.id).sort((a, b) => teamValue(w, t, a) - teamValue(w, t, b))[0];
  if (seat) release(w, seat, 'sustituido');
  sign(w, p, t, { role: 'titular', years: 1, salary: salaryFor(w, p, t, 'titular') });
  p.cat = t.cat;
  // el jugador hereda atributos medios de un titular de la categoría (su pericia real es la que cuenta en pista)
  return w;
}
// parrilla de referencia, sin jugador (elegir piloto y carreras en línea: igual en todos los aparatos)
const refW = new Map();
export function refWorld(f1Teams) { const k = f1Teams.map(t => t.id).join(); if (!refW.has(k)) { if (refW.size > 6) refW.clear(); refW.set(k, createWorld({ seed: GRID_SEED, year: SEASON_YEAR0, f1Teams })); } return refW.get(k); }
export function gridDrivers(f1Teams, cat) { const w = refWorld(f1Teams); return entriesFor(w, cat).map(e => ({ ...w.drivers[e.driverId], teamId: e.teamId, team: w.teams[e.teamId] })); }
export function entriesFor(w, cat) {
  const out = [];
  for (const t of teamsOf(w, cat)) for (const d of lineupOf(w, t.id).slice(0, 2)) out.push({ driverId: d.id, teamId: t.id });
  return out;
}

export function createChampionship(cfg, { f1Teams, nTracks, nTodos = nTracks }) {
  const w = standaloneWorld({ f1Teams, cat: cfg.cat, teamId: cfg.teamId, driver: cfg.driver });
  const seed = cfg.seed ?? (Date.now() & 0x7fffffff), previo = cfg.previo || [], historicos = Array.from({ length: nTodos - nTracks }, (_, i) => nTracks + i);
  const cal = cfg.calendar === 'personalizado' ? buildCalendar(nTodos, cfg.calendar, cfg.custom) : sorpresaHistorica(sortearCalendario(nTracks, cfg.calendar, { seed, previo }), cfg.calendar, { seed, previo, historicos });
  const season = createSeason({ id: `CH-${cfg.cat}-${Date.now()}`, cat: cfg.cat, year: SEASON_YEAR0, calendar: cal, lengthKey: cfg.length, sprints: cfg.sprints, practice: cfg.practice ?? 1, lineup: entriesFor(w, cfg.cat) });
  if (cfg.noPractice) for (const ev of season.events) ev.sessions = ev.sessions.filter(s => s.type !== 'practice');
  if (cfg.noQuali) for (const ev of season.events) ev.sessions = ev.sessions.filter(s => s.type === 'race');
  return { kind: 'championship', version: 1, world: w, season, config: { ...cfg, nTracks }, processed: {}, created: Date.now() };
}
export function recordChampionshipSession(save, key, result, round) {
  const s = save.season, ev = round == null ? currentEvent(s) : s.events[round];
  if (!ev) return false;
  const pk = `${ev.round}:${key}`;
  if (save.processed[pk]) return false;
  const ok = applySession(s, key, result, ev.round);
  if (ok) save.processed[pk] = true;
  return ok;
}
export { driverStandings, teamStandings, currentEvent };
