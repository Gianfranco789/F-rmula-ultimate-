// FORMULA ULTIMATE — Calendario de cada temporada (pura). El orden y, en el reducido, los circuitos cambian todos los años:
// los que quedaron afuera la temporada anterior entran sí o sí en la siguiente, ninguno repite ronda dos años seguidos,
// y no se abre donde se abrió ni donde terminó la anterior. La semilla lo hace repetible dentro de una misma partida.
import { buildCalendar } from './rules.js';
import { createSeason } from './season.js';

const azar = (n) => { let s = (n ^ 0x9e3779b9) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const mezclar = (a, r) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };

// previo: circuitos de la temporada anterior, en orden · fijos: rondas ya corridas de esta (no se tocan) · n: rondas totales
export function sortearCalendario(nTracks, kind, { seed = 1, previo = [], fijos = [], n = buildCalendar(nTracks, kind).length } = {}) {
  const r = azar(seed | 0), quedan = Array.from({ length: nTracks }, (_, i) => i).filter(i => !fijos.includes(i)), faltan = n - fijos.length;
  const nuevos = mezclar(quedan.filter(i => !previo.includes(i)), r), otros = mezclar(quedan.filter(i => previo.includes(i)), r), elegidos = [...nuevos, ...otros].slice(0, faltan);
  let mejor = null, menos = Infinity;
  for (let k = 0; k < 200 && menos; k++) {
    const c = [...fijos, ...mezclar(elegidos, r)], malas = c.reduce((s, t, i) => s + (i >= fijos.length && t === previo[i] ? 1 : 0), 0) + (!fijos.length && c[0] === previo.at(-1) ? 1 : 0);
    if (malas < menos) { menos = malas; mejor = c; }
  }
  return mejor;
}
// Circuitos históricos (Imola…): sorpresa al azar, en la historia desde 2029 y en el campeonato con sorteo. En el reducido ocupa uno de los 8
// lugares (nunca saca a los que habían quedado afuera el año anterior, que entran sí o sí, sino a uno de los repetidos); en el completo se suma
// como una carrera más.
export const HISTORICO_DESDE = 2029, HISTORICO_PROB = .5;
export function sorpresaHistorica(cal, kind, { seed, year = HISTORICO_DESDE, previo = [], historicos = [], prob = HISTORICO_PROB }) {
  if (year < HISTORICO_DESDE || !historicos.length || kind === 'personalizado') return cal;
  const r = azar((seed ^ 0x5bd1e995) | 0); if (r() >= prob) return cal;
  const h = historicos[Math.floor(r() * historicos.length)], uno = a => a[Math.floor(r() * a.length)], choca = c => c.reduce((s, t, i) => s + (t === previo[i] ? 1 : 0), 0) + (c[0] === previo.at(-1) ? 1 : 0);
  const op = kind === 'reducido' ? cal.map((t, i) => i).filter(i => !previo.length || previo.includes(cal[i])).map(i => cal.map((t, k) => k === i ? h : t)) : [...cal, h].map((_, i) => [...cal.slice(0, i), h, ...cal.slice(i)]);
  if (!op.length) return cal; const m = Math.min(...op.map(choca)); return uno(op.filter(c => choca(c) === m));
}
export const semillaTemporada = (mundo, year) => (Math.imul((mundo?.seed ?? 1) | 0, 31) + Math.imul(year, 2654435761 | 0)) | 0;

// Partidas guardadas con el calendario de siempre: se vuelven a sortear las rondas que todavía no empezaron, sin tocar las corridas ni la cantidad.
export function renovarCalendario(save) {
  const S = Object.values(save.seasons || {}), n = save.config?.nTracks; if (!S.length || !n || S.some(s => s.done)) return save;
  const viejo = S[0].calendar; if (!viejo?.length || S.some(s => s.calendar.join() !== viejo.join())) return save;
  const hechas = Math.max(...S.map(s => s.events.reduce((m, e, i) => e.done || e.sessions.some(x => x.done) ? i + 1 : m, s.round))); if (hechas >= viejo.length) return save;
  const cal = sortearCalendario(n, save.config.calendar, { seed: semillaTemporada(save.world, save.world.year), previo: viejo, fijos: viejo.slice(0, hechas), n: viejo.length });
  for (const s of S) { const t = createSeason({ id: s.id, cat: s.cat, year: s.year, calendar: cal, lengthKey: s.lengthKey, sprints: save.config.sprints, lineup: s.lineup }); s.calendar = cal.slice(); s.events = s.events.map((e, i) => i < hechas ? e : t.events[i]); }
  return save;
}
