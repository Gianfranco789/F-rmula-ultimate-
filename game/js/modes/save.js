// FORMULA ULTIMATE — Guardado persistente versionado de los modos (localStorage; sin backend).
// Cada partida guarda { schema, savedAt, data }. Al cargar se migra paso a paso hasta SCHEMA actual.
import { LEGACY_TEAM_IDS } from './world.js';
import { renovarCalendario } from './calendario.js';
export const SCHEMA = 5;
const KEYS = { career: 'fu.save.career', championship: 'fu.save.championship', records: 'fu.save.records', last: 'fu.save.last', raceForm: 'fu.save.raceForm' };

let storage = null; try { storage = globalThis.localStorage || null; } catch { /* navegador con el almacenamiento bloqueado: se juega igual, en memoria */ }
export function setStorage(s) { storage = s; mem.clear(); respaldado.clear(); } // pruebas en Node
// mem: lo que no entró en el almacenamiento (lleno o bloqueado) se conserva mientras la página siga abierta y manda sobre lo guardado antes
const mem = new Map(), respaldado = new Set();

// migraciones: de la versión n a la n+1
const MIGRATIONS = {
  // v1 → v2: los avisos de límites de pista pasan a contarse por ciclos (penalización de 0,5 s al 5.º aviso)
  1: (d) => {
    for (const s of Object.values(d.seasons || (d.season ? { x: d.season } : {}))) for (const st of Object.values(s.stats || {})) { if (st.penaltySec == null) st.penaltySec = (st.penalties || 0) * 0.5; }
    if (d.pdata && !d.pdata.testGaps) d.pdata.testGaps = [];
    return d;
  },
  // v2 → v3: las parrillas pasan a ser los equipos y pilotos reales de 2026. Una partida creada con los equipos
  // ficticios anteriores sigue siendo jugable (cada partida guarda sus propios equipos), pero se marca para que la
  // interfaz avise de que usa la parrilla antigua y ofrezca empezar una nueva con la parrilla real.
  2: (d) => { if (isLegacyGrid(d)) d.legacyGrid = true; return d; },
  // v3 → v4: el calendario deja de ser igual todos los años; lo que falta correr de la temporada en curso se sortea de nuevo
  3: (d) => { if (d.kind === 'career') try { renovarCalendario(d); } catch (e) { console.warn('Calendario', e); } return d; },
  // v4 → v5: sustituciones viejas que quedaron pendientes o aceptadas fuera de término dejaban al jugador con un asiento de otro equipo
  4: (d) => {
    const w = d.world, p = w?.drivers?.[w.playerId]; if (d.kind !== 'career' || !p) return d; const c = p.contract;
    for (const m of d.inbox || []) if (m.action?.type === 'replacement' && m.action.status === 'pendiente' && (m.year !== w.year || c?.teamId !== m.action.teamId || c.role !== 'reserva')) m.action.status = 'vencida';
    if (p.tempSeat && c?.teamId !== p.tempSeat) { const f = w.drivers[p.tempFor]; if (f && !(f.injuredRounds > 0)) f.tempOut = false; p.tempSeat = p.tempUntil = p.tempFor = null; }
    return d;
  }
};
export function isLegacyGrid(d) { const t = d?.world?.teams; return !!t && Object.keys(t).some(id => LEGACY_TEAM_IDS.includes(id)); }
export function migrate(rec) {
  if (!rec || typeof rec !== 'object') return null;
  let { schema = 1, data } = rec;
  if (data == null) return null;
  while (schema < SCHEMA) { const m = MIGRATIONS[schema]; if (m) data = m(data) || data; schema++; }
  return data;
}

const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// ¿se puede seguir jugando con esto? Completa listas que falten; false = la partida está dañada
function usable(kind, d) {
  if (!obj(d)) return false; if (kind !== 'career' && kind !== 'championship') { if (kind === 'records') { if (!obj(d.quali)) d.quali = {}; if (!Array.isArray(d.races)) d.races = []; } return true; }
  const w = d.world, temporada = (s) => obj(s) && Array.isArray(s.events) && s.events.length > 0 && s.events.every(e => Array.isArray(e?.sessions)) && Array.isArray(s.lineup) && obj(s.points) && obj(s.stats) && Array.isArray(s.results) && s.round >= 0;
  if (!obj(w) || !obj(w.teams) || !obj(w.drivers) || !w.drivers[w.playerId]?.attrs || !obj(d.config)) return false; if (!Array.isArray(w.log)) w.log = [];
  if (kind === 'championship') return temporada(d.season);
  for (const k of ['inbox', 'offers', 'history']) if (!Array.isArray(d[k])) d[k] = []; for (const k of ['processed', 'seasons']) if (!obj(d[k])) d[k] = {}; if (!obj(d.pdata)) d.pdata = { tests: 0, testGaps: [], sessions: 0, notes: [] }; if (!Array.isArray(d.pdata.testGaps)) d.pdata.testGaps = [];
  return d.phase === 'contrato_inicial' ? d.offers.length > 0 : ['pretemporada', 'temporada', 'mercado'].includes(d.phase) && temporada(d.seasons.F1) && temporada(d.seasons.F2);
}
const leer = (k) => { try { return storage?.getItem(k) ?? null; } catch { return null; } };
const marca = (raw) => raw ? /"savedAt":(\d+)/.exec(raw.slice(0, 80))?.[1] || '?' : null;
export function saveSlot(kind, data) {
  const raw = JSON.stringify({ schema: SCHEMA, savedAt: Date.now(), data });
  try { storage.setItem(KEYS[kind], raw); mem.delete(kind); return true; } catch (e) {
    // lleno: se sueltan las copias de respaldo y se prueba de nuevo
    try { for (const k of Object.values(KEYS)) { storage.removeItem(k + '.bak'); storage.removeItem(k + '.rota'); } storage.setItem(KEYS[kind], raw); mem.delete(kind); return true; } catch { mem.set(kind, raw); console.warn('No se pudo guardar', e); return false; }
  }
}
const abrir = (kind, raw) => { try { if (!raw || raw[0] !== '{') return null; /* (versiones antiguas guardaban aquí un texto suelto) */ const d = migrate(JSON.parse(raw)); return usable(kind, d) ? d : null; } catch (e) { console.warn('Partida dañada', e); return null; } };
export function loadSlot(kind) {
  const raw = mem.get(kind) ?? leer(KEYS[kind]); if (!raw) return null;
  const d = abrir(kind, raw), copia = KEYS[kind] + '.bak', grande = kind === 'career' || kind === 'championship';
  if (!grande || mem.has(kind)) return d;
  // la primera lectura buena de cada visita queda como respaldo; si la partida aparece dañada se vuelve a él y la dañada se aparta, no se borra
  if (d) { if (!respaldado.has(kind)) { respaldado.add(kind); try { storage.setItem(copia, raw); } catch { /* sin lugar: se sigue sin respaldo */ } } return d; }
  const b = abrir(kind, leer(copia)); if (raw[0] === '{') try { storage.setItem(KEYS[kind] + '.rota', raw); } catch { /* sin lugar */ }
  if (b) { respaldado.add(kind); saveSlot(kind, b); } return b;
}
export function clearSlot(kind) { mem.delete(kind); respaldado.delete(kind); for (const x of ['', '.bak', '.rota']) try { storage?.removeItem(KEYS[kind] + x); } catch { /* sin almacenamiento */ } }
export const sinGuardar = () => mem.size > 0;
export function lastSlot() { return loadSlot('last')?.mode || null; }
/** Cuándo se guardó por última vez, aquí o en otra pestaña. */
export function savedAt(kind) { return +marca(mem.get(kind) ?? leer(KEYS[kind])) || null; }

// récords de clasificación / carrera sueltas
export function loadRecords() { return loadSlot('records') || { quali: {}, races: [] }; }
export function saveRecord(kind, key, entry) {
  const r = loadRecords();
  if (kind === 'quali') { const prev = r.quali[key]; if (!prev || entry.time < prev.time) r.quali[key] = entry; r.lastQuali = { key, ...entry }; }
  else { r.races.unshift(entry); r.races.length = Math.min(r.races.length, 20); }
  saveSlot('records', r);
  return r;
}
