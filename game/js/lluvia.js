// FORMULA ULTIMATE — Probabilidad de lluvia por circuito, según los Grandes Premios de F1 disputados allí.
// [carreras con lluvia o pista mojada, carreras disputadas] hasta 2025. Mojadas: recuento carrera por carrera de
// tudosobreformula1.com.br («Victories in the rain or on a wet track»); disputadas: base Ergast/Jolpica (api.jolpi.ca).
// Se cuenta desde 1990, cuando los trazados ya eran parecidos a los de hoy; Zandvoort solo volvió en 2021, así que lleva toda
// su historia (desde 1952). Límite: ese recuento deja fuera lloviznas sin efecto y Spa 2021 (sin vueltas de carrera).
export const LLUVIA = {
  interlagos: [10, 35], spa: [9, 34], silverstone: [8, 37], suzuka: [6, 32], montecarlo: [6, 35], zandvoort: [6, 35],
  marinabay: [2, 16], montreal: [4, 33], albertpark: [2, 28], monza: [2, 36], sakhir: [0, 22], yasmarina: [0, 17], imola: [3, 22]
};
export const probLluvia = (id) => { const x = LLUVIA[id]; return x ? x[0] / x[1] : .15; };
export const nivelLluvia = (id) => { const p = probLluvia(id); return p === 0 ? 'Nunca llovió' : p < .1 ? 'Llueve muy poco' : p < .2 ? 'Llueve a veces' : 'Llueve seguido'; };
// clima «según el circuito»: se decide con la semilla de la carrera, así todos los que corren en línea tienen el mismo
export function climaSegunCircuito(id, seed = 1) {
  let a = (seed * 48271 + 0x9E3779B9) >>> 0; const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const p = probLluvia(id), x = r(), y = r();
  return x < p ? (y < .5 ? 'lluvia' : 'variable') : p > 0 && y < .15 + p ? 'nublado' : 'seco';
}
