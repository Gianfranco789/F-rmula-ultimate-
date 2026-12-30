// FORMULA ULTIMATE — Guardado persistente versionado de los modos (localStorage; sin backend).
// Cada partida guarda { schema, savedAt, data }. Al cargar se migra paso a paso hasta SCHEMA actual.
import { LEGACY_TEAM_IDS } from './world.js';
import { renovarCalendario } from './calendario.js';
export const SCHEMA = 4;
const KEYS = { career: 'fu.save.career', championship: 'fu.save.championship', records: 'fu.save.records', last: 'fu.save.last', raceForm: 'fu.save.raceForm' };

let storage = (typeof localStorage !== 'undefined') ? localStorage : null;
export function setStorage(s) { storage = s; } // pruebas en Node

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
  3: (d) => { if (d.kind === 'career') try { renovarCalendario(d); } catch (e) { console.warn('Calendario', e); } return d; }
};
export function isLegacyGrid(d) { const t = d?.world?.teams; return !!t && Object.keys(t).some(id => LEGACY_TEAM_IDS.includes(id)); }
export function migrate(rec) {
  if (!rec || typeof rec !== 'object') return null;
  let { schema = 1, data } = rec;
  if (data == null) return null;
  while (schema < SCHEMA) { const m = MIGRATIONS[schema]; if (m) data = m(data) || data; schema++; }
  return data;
}

export function saveSlot(kind, data) {
  if (!storage) return false;
  try { storage.setItem(KEYS[kind], JSON.stringify({ schema: SCHEMA, savedAt: Date.now(), data })); return true; }
  catch (e) { console.warn('No se pudo guardar', e); return false; }
}
export function loadSlot(kind) {
  if (!storage) return null;
  try { const raw = storage.getItem(KEYS[kind]); if (!raw || raw[0] !== '{') return null; /* (versiones antiguas guardaban aquí un texto suelto) */ const data = migrate(JSON.parse(raw)); return data; }
  catch (e) { console.warn('Partida dañada', e); return null; }
}
export function clearSlot(kind) { if (storage) storage.removeItem(KEYS[kind]); }
export function lastSlot() { return loadSlot('last')?.mode || null; }
export function savedAt(kind) { try { return JSON.parse(storage.getItem(KEYS[kind]) || 'null')?.savedAt || null; } catch { return null; } }

// récords de clasificación / carrera sueltas
export function loadRecords() { return loadSlot('records') || { quali: {}, races: [] }; }
export function saveRecord(kind, key, entry) {
  const r = loadRecords();
  if (kind === 'quali') { const prev = r.quali[key]; if (!prev || entry.time < prev.time) r.quali[key] = entry; r.lastQuali = { key, ...entry }; }
  else { r.races.unshift(entry); r.races.length = Math.min(r.races.length, 20); }
  saveSlot('records', r);
  return r;
}
