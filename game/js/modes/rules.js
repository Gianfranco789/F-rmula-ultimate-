// FORMULA ULTIMATE — Reglamento deportivo configurable por categoría (puro: sin THREE ni DOM).
// Las reglas del juego son coherentes con los formatos reales de F2 y F1, adaptadas a la escala del juego
// (parrilla de 20 coches, 12 circuitos y sesiones de duración reducida configurable).
import { lapsForDistance } from '../tracks.js';

export const SEASON_YEAR0 = 2026;

export const POINTS = {
  F1: { race: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], sprint: [8, 7, 6, 5, 4, 3, 2, 1], pole: 0, fastestLap: 0 },
  F2: { feature: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], sprint: [10, 8, 6, 5, 4, 3, 2, 1], pole: 2, fastestLap: 1 }
};

// duración de sesiones (s de sesión) y vueltas de carrera según la opción «Duración del fin de semana»
export const LENGTHS = {
  corta: { label: 'Corta', practice: 240, qualiSingle: 360, q: [240, 180, 180], sq: [180, 150, 150], F1: { race: 4, sprint: 2 }, F2: { feature: 4, sprint: 2 } },
  estandar: { label: 'Estándar', practice: 420, qualiSingle: 600, q: [360, 300, 240], sq: [240, 200, 180], F1: { race: 8, sprint: 4 }, F2: { feature: 6, sprint: 3 } },
  larga: { label: 'Larga', practice: 600, qualiSingle: 900, q: [540, 420, 360], sq: [360, 300, 240], F1: { race: 14, sprint: 6 }, F2: { feature: 10, sprint: 5 } },
  // distancia real (circuitos 1:1): GP 305 km (Mónaco 260 km), sprint F1 100 km, F2 principal ~170 km y sprint ~120 km.
  // Las vueltas se calculan por circuito; F1/F2 indican la referencia de Monza para mostrarla en los menús.
  completa: { label: 'Distancia real', practice: 900, qualiSingle: 1200, q: [1080, 900, 720], sq: [720, 600, 480], F1: { race: 53, sprint: 18 }, F2: { feature: 30, sprint: 21 },
    pct: { F1: { race: 1, sprint: 100 / 305 }, F2: { feature: 170 / 305, sprint: 120 / 305 } } }
};
// vueltas de una carrera según la duración elegida y el circuito (si la duración usa distancia real)
function raceLaps(L, cat, kind, track) {
  const fixed = L[cat][kind];
  if (!L.pct || !track) return fixed;
  return lapsForDistance(track, L.pct[cat][kind]);
}

export const CATEGORY = {
  F2: { id: 'F2', name: 'Fórmula 2', short: 'F2', reverseTop: 10, practice: 1, sprintEvery: 'all' },
  F1: { id: 'F1', name: 'Fórmula 1', short: 'F1', practice: 1, sprintEvery: 'selected' }
};

// calendario: completo = todos los circuitos; reducido = 6 rondas repartidas por el calendario (mezcla de tipos y horarios)
export function buildCalendar(nTracks, kind = 'completo', custom = null) {
  if (kind === 'personalizado' && Array.isArray(custom) && custom.length) return [...new Set(custom)].filter(i => i >= 0 && i < nTracks);
  if (kind === 'reducido') { const out = []; for (let i = 0; i < nTracks && out.length < 6; i += 2) out.push(i); return out; }
  return Array.from({ length: nTracks }, (_, i) => i);
}

// fines de semana sprint de F1: ~1 de cada 3 rondas, nunca la primera ni la última
export function sprintRounds(nRounds, enabled = true) {
  if (!enabled || nRounds < 3) return [];
  const want = Math.max(1, Math.round(nRounds / 3.5));
  const out = [];
  for (let k = 1; k <= want; k++) out.push(Math.min(nRounds - 2, Math.round(k * nRounds / (want + 1))));
  return [...new Set(out)];
}

// sesiones de un fin de semana. Cada sesión: { key, type: practice|quali|race, label, format?, kind?, grid?, duration?, laps? }
export function weekendSessions(cat, isSprint, lengthKey = 'corta', opts = {}) {
  const L = LENGTHS[lengthKey] || LENGTHS.corta;
  const nPractice = opts.practice ?? 1;
  const fp = [];
  for (let i = 1; i <= nPractice; i++) fp.push({ key: 'fp' + i, type: 'practice', label: nPractice > 1 ? `Libres ${i}` : 'Libres', duration: L.practice, optional: true });
  if (cat === 'F2') return [
    ...fp,
    { key: 'q', type: 'quali', format: 'single', label: 'Clasificación', duration: L.qualiSingle },
    { key: 'sprint', type: 'race', kind: 'sprint', label: 'Carrera al sprint', laps: raceLaps(L, 'F2', 'sprint', opts.track), grid: 'reverse:q' },
    { key: 'feature', type: 'race', kind: 'feature', label: 'Carrera principal', laps: raceLaps(L, 'F2', 'feature', opts.track), grid: 'q' }
  ];
  if (isSprint) return [
    ...fp.slice(0, 1),
    { key: 'sq', type: 'quali', format: 'knockout', label: 'Clasificación sprint', stages: L.sq },
    { key: 'sprint', type: 'race', kind: 'sprint', label: 'Sprint', laps: raceLaps(L, 'F1', 'sprint', opts.track), grid: 'sq' },
    { key: 'q', type: 'quali', format: 'knockout', label: 'Clasificación', stages: L.q },
    { key: 'race', type: 'race', kind: 'race', label: 'Gran Premio', laps: raceLaps(L, 'F1', 'race', opts.track), grid: 'q' }
  ];
  return [
    ...fp,
    { key: 'q', type: 'quali', format: 'knockout', label: 'Clasificación', stages: L.q },
    { key: 'race', type: 'race', kind: 'race', label: 'Gran Premio', laps: raceLaps(L, 'F1', 'race', opts.track), grid: 'q' }
  ];
}

// eliminatoria de clasificación para un campo de n coches (20 → Q1 elimina 5, Q2 elimina 5, Q3 con 10)
export function knockoutCuts(n) {
  const e = Math.max(1, Math.round(n / 4));
  return [n - e, n - 2 * e]; // coches que pasan a Q2 y a Q3
}

// puntos de una sesión de carrera. order: ids clasificados (los no clasificados/abandonos al final con dnf: true)
export function pointsFor(cat, kind, pos, { pole = false, fastest = false } = {}) {
  const T = POINTS[cat];
  const table = cat === 'F2' ? (kind === 'sprint' ? T.sprint : T.feature) : (kind === 'sprint' ? T.sprint : T.race);
  let p = table[pos - 1] || 0;
  if (fastest && T.fastestLap && pos <= 10) p += T.fastestLap;
  if (pole && kind !== 'sprint' && T.pole) p += T.pole;
  return p;
}

// parrilla de salida a partir de una clasificación previa ('q', 'reverse:q') o del rendimiento si no la hay
export function gridFrom(rule, qualiOrder, fallback) {
  if (!qualiOrder || !qualiOrder.length) return fallback.slice();
  if (rule && rule.startsWith('reverse:')) {
    const top = qualiOrder.slice(0, 10).reverse();
    return [...top, ...qualiOrder.slice(10)];
  }
  return qualiOrder.slice();
}

// tabla de clasificación: puntos, victorias, podios… con desempate por mejores resultados (cuenta atrás)
export function standingsTable(points, results) {
  const ids = Object.keys(points);
  const finishes = {};
  for (const id of ids) finishes[id] = [];
  for (const r of results) for (const [id, pos] of Object.entries(r)) if (finishes[id]) finishes[id].push(pos);
  return ids.map(id => {
    const f = finishes[id];
    return { id, pts: points[id] || 0, wins: f.filter(p => p === 1).length, podiums: f.filter(p => p <= 3).length, best: f.length ? Math.min(...f) : 99, f };
  }).sort((a, b) => b.pts - a.pts || b.wins - a.wins || b.podiums - a.podiums || a.best - b.best || a.id.localeCompare(b.id));
}

// ---------- neumáticos y paradas obligatorias ----------
// F1, Gran Premio en seco: al menos dos compuestos secos distintos (≥ 1 parada); en mojado la norma no se aplica.
// F2, carrera principal (deportivo 2026, art. 24.15 y 38.9): una parada obligatoria, que no cuenta antes de la sexta vuelta, con
// coche de seguridad virtual ni en la última vuelta; y los dos compuestos secos del evento, salvo que se use goma de agua.
// Incumplirlo es descalificación. Sprints: ninguna. Solo se exige con al menos el 25 % de la distancia real de esa carrera.
export const PIT_RULE_MIN_DISTANCE = 0.25;
export const PIT_RULE_PENALTY = 30;      // s si se termina sin cumplirla (F1)
export const F2_FEATURE = 170 / 305;     // la principal de F2 dura 170 km
export const F2_VUELTA_MIN = 6;
export function tyreRule(cat, kind, pct, { wet = false, hasPit = true, laps = 99 } = {}) {
  const f2 = cat === 'F2', k = f2 ? pct / F2_FEATURE : pct;
  if (!hasPit || k < PIT_RULE_MIN_DISTANCE - .005 || kind === 'sprint' || f2 && laps < 4) return { minStops: 0, minDry: 1 };
  // en carreras más cortas la ventana se reduce en proporción (6 vueltas de 30 → 2 de 10)
  if (f2) return { minStops: 1, minDry: 2, dsq: true, desde: Math.max(1, Math.min(laps - 2, Math.round(F2_VUELTA_MIN * Math.min(1, k)))), hasta: laps - 1 };
  return wet ? { minStops: 0, minDry: 1 } : { minStops: 1, minDry: 2 };
}
export function tyreRuleMet(rule, { stops = 0, dryUsed = 1, wetUsed = false } = {}) {
  if (rule.dsq) return stops >= rule.minStops && (wetUsed || dryUsed >= rule.minDry);
  if (rule.minDry > 1) return wetUsed || (stops >= rule.minStops && dryUsed >= rule.minDry);
  return stops >= rule.minStops;
}
// ¿cuenta como obligatoria una parada en esta vuelta? Devuelve null si cuenta o el motivo. En la última vuelta válida se
// admite aunque haya VSC: sin esa tolerancia nadie podría cumplir la norma.
export function paradaNula(rule, lap, vsc) {
  if (!rule.dsq) return null;
  if (lap < rule.desde) return 'pronto'; if (lap > rule.hasta) return 'ultima';
  return vsc && lap < rule.hasta ? 'vsc' : null;
}
// sanciones de tiempo que aplica dirección de carrera (s)
export const RACE_PENALTIES = { salidaFalsa: 5, velocidadBoxes: 5, colision: 5, colisionGrave: 10, vsc: 5, banderaAzul: 5 };
