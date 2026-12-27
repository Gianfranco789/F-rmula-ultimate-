// FORMULA ULTIMATE — Puente entre los datos de temporada (puros) y el motor de carrera.
// Convierte inscritos de un evento en coches: equipo visual (colores, abreviatura y dorsal del piloto),
// prestaciones del monoplaza (según el coche del equipo en el mundo, incluido su desarrollo) y pericia de la IA
// (según la dificultad elegida y los atributos reales del piloto). Puro: probado en Node.
import { ability, carRating } from './world.js';
import { F2_COCHE } from '../reglajeF2.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const SKILL_RANGES = [[.845, .895], [.92, .935], [.95, .965]]; // Novato · Profesional · Leyenda (mismo rango que Carrera rápida)

export const driverLabel = (d) => `${d.nombre[0]}. ${d.apellido}`;

// equipo visual + estadísticas físicas: parte del equipo base (TEAMS / F2_TEAMS) y aplica el coche del mundo
export function raceTeam(wTeam, d) {
  const f2 = wTeam.cat === 'F2', base = carRating(wTeam);
  const k = !f2 && base > 0 && wTeam.car ? wTeam.car / base : 1;
  const T = f2 ? { potencia: F2_COCHE, aero: F2_COCHE, manejo: F2_COCHE } : wTeam;      // monomarca: también en partidas guardadas con valores antiguos
  return {
    id: wTeam.id, nombre: wTeam.nombre, abrev: d ? d.abrev : wTeam.abrev, num: d ? d.num : wTeam.num,
    piloto: d ? driverLabel(d) : wTeam.piloto, c1: wTeam.c1, c2: wTeam.c2, c3: wTeam.c3, cat: wTeam.cat, crest: wTeam.crest, nivel: wTeam.nivel, codigo: wTeam.codigo, logoUrl: wTeam.logoUrl,
    isPlayer: !!d?.isPlayer,
    potencia: Math.round(T.potencia * k * 10) / 10, aero: Math.round(T.aero * k * 10) / 10, manejo: Math.round(T.manejo * k * 10) / 10,
    ...(f2 ? { trabajo: Math.round((wTeam.car || base) * 10) / 10 } : null)
  };
}

// pericia IA: el piloto con mejores atributos del campo usa el techo del rango; el peor, el suelo
export function aiSkill(d, difficulty, field) {
  const [lo, hi] = SKILL_RANGES[clamp(difficulty | 0, 0, 2)];
  const abs = field.map(ability), mn = Math.min(...abs), mx = Math.max(...abs);
  const x = mx - mn > 1 ? (ability(d) - mn) / (mx - mn) : .5;
  return Math.round((lo + (hi - lo) * clamp(x, 0, 1)) * 1000) / 1000;
}

// inscritos de un evento → lista para el motor (driverId, equipo de carrera, pericia, jugador)
export function raceEntries(world, entries, difficulty = 1) {
  const field = entries.map(e => world.drivers[e.driverId]);
  return entries.map(e => {
    const d = world.drivers[e.driverId], t = world.teams[e.teamId];
    return { driverId: d.id, teamId: t.id, isPlayer: !!d.isPlayer, skill: d.isPlayer ? null : aiSkill(d, difficulty, field), team: raceTeam(t, d) };
  });
}

// orden de salida de una sesión cronometrada: el jugador sale primero del garaje y la IA en orden aleatorio determinista
export function timedReleaseOrder(entries, seed = 1) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ai = entries.filter(e => !e.isPlayer).map(e => ({ e, k: r() })).sort((a, b) => a.k - b.k).map(x => x.e);
  return [...entries.filter(e => e.isPlayer), ...ai];
}

// clasificación de una sesión cronometrada a partir de mejores vueltas válidas (sin tiempo: al final, por orden previo)
export function orderByBest(ids, best, fallback = []) {
  const rank = (id) => { const i = fallback.indexOf(id); return i < 0 ? 999 : i; };
  return [...ids].sort((a, b) => {
    const ta = best[a], tb = best[b];
    const fa = isFinite(ta) && ta > 0, fb = isFinite(tb) && tb > 0;
    if (fa && fb) return ta - tb || rank(a) - rank(b);
    if (fa) return -1; if (fb) return 1;
    return rank(a) - rank(b);
  });
}

// estimación del tiempo de una tanda que la IA disputa sin el jugador en pista (eliminado en Q1/Q2 o sesión terminada):
// parte de las vueltas REALES que ese coche ya ha marcado en la sesión, con la mejora de pista habitual y una dispersión
// según su pericia; si aún no tiene vuelta, usa la referencia del campo ajustada por pericia y coche
export function estimateStageTime({ ownBest, refBest, skill, carK = 1, stage = 0, rnd }) {
  const evo = 1 - 0.0025 * stage;                    // la pista mejora en cada tanda
  const spread = (1.0 - skill) * 0.012 + 0.0015;     // pilotos más hábiles: menos dispersión
  const noise = (rnd() - 0.45) * spread;
  if (isFinite(ownBest) && ownBest > 0) return ownBest * evo * (1 + noise - 0.002);
  if (!isFinite(refBest) || refBest <= 0) return Infinity;
  return refBest * evo * (1 + (1 - skill) * 0.09 + (1 - carK) * 0.5 + noise);
}

// estadísticos de ritmo del jugador para el desarrollo de atributos (coeficiente de variación de las vueltas válidas)
export function lapCv(times) {
  const v = times.filter(t => isFinite(t) && t > 0);
  if (v.length < 3) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
  return sd / m;
}
