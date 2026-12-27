// FORMULA ULTIMATE — Fórmula 2: coche único, reglajes permitidos y neumáticos del evento (puro: sin THREE ni DOM).
// Reglamento 2026: chasis, motor y aerodinámica idénticos para todos (técnico, art. 1.5 y 3.3.2); solo se tocan las
// configuraciones del manual, muelles, barras, diferencial y reparto de frenada. Cada ajuste da algo y quita algo: no hay mejoras.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export const F2_COCHE = 86;            // valoración única del Dallara: la misma para los once equipos
export const F2_CARGA_MAX = .6;        // tope de ala en carrera; el alerón de máxima carga (HDF) solo se permite en Mónaco

export const AJUSTES_F2 = [
  { key: 'ala', name: 'Alerones', menos: 'Menos carga', mas: 'Más carga', desc: 'Más ala: más agarre en curva rápida y menos punta en recta. La carga máxima solo se permite en Mónaco.' },
  { key: 'muelles', name: 'Muelles', menos: 'Blandos', mas: 'Duros', desc: 'Duros y bajos: respuesta más directa, pero sufren en baches y pianos.' },
  { key: 'barras', name: 'Barras estabilizadoras', menos: 'Más giro', mas: 'Más estable', desc: 'Más delante: el coche es estable y gira menos. Más detrás: gira más y se suelta antes.' },
  { key: 'dif', name: 'Diferencial', menos: 'Abierto', mas: 'Cerrado', desc: 'Cerrado: mejor tracción al salir. Abierto: entra mejor en la curva y patina antes.' },
  { key: 'frenos', name: 'Reparto de frenada', menos: 'Detrás', mas: 'Delante', desc: 'Delante: frenada estable, bloquea antes las ruedas delanteras. Detrás: al revés.' }
];
export const REGLAJE_MAX = 2;
export function sanitizeReglaje(r) { const o = {}; for (const a of AJUSTES_F2) o[a.key] = clamp(Math.round(Number(r?.[a.key]) || 0), -REGLAJE_MAX, REGLAJE_MAX); return o; }
// en los ajustes guardados cada valor va suelto: f2_ala, f2_muelles…
export const reglajeDeAjustes = (get) => { const o = {}; for (const a of AJUSTES_F2) o[a.key] = get('f2_' + a.key); return sanitizeReglaje(o); };
export const nivelTxt = (a, v) => !v ? 'Base' : `${v < 0 ? a.menos : a.mas} ${Math.abs(v)}`;

// muelles, barras, diferencial y reparto sobre el perfil del circuito (el ala la resuelve perfilCircuito). Devuelve uno nuevo.
export function aplicarReglaje(P, r) {
  const s = sanitizeReglaje(r); if (!s.muelles && !s.barras && !s.dif && !s.frenos) return P;
  // alejarse de la base saca al neumático de su ventana: por eso ningún extremo es «mejor» en todo
  const fuera = 1 - .0009 * (s.barras ** 2 + s.dif ** 2 + s.frenos ** 2) - .0002 * s.muelles ** 2;
  return { ...P, reglaje: { ...P.reglaje, rigidez: P.reglaje.rigidez * (1 + .09 * s.muelles), altura: P.reglaje.altura * (1 - .035 * s.muelles) },
    arbFront: P.arbFront + .03 * s.barras, muFront: P.muFront * (1 - .0025 * s.dif) * fuera, muRear: P.muRear * fuera, innerSpin: P.innerSpin * (1 - .28 * s.dif), brakeBias: P.brakeBias + .012 * s.frenos };
}

// Dos especificaciones secas por evento (prime y option). La FIA y el proveedor las anuncian en cada cita; aquí son una
// estimación propia según lo que castiga cada circuito.
const SECOS = { monza: ['blando', 'medio'], montecarlo: ['blando', 'medio'], marinabay: ['blando', 'medio'], montreal: ['blando', 'medio'], yasmarina: ['blando', 'medio'], albertpark: ['blando', 'duro'], interlagos: ['blando', 'duro'],
  silverstone: ['medio', 'duro'], spa: ['medio', 'duro'], suzuka: ['medio', 'duro'], sakhir: ['medio', 'duro'], zandvoort: ['medio', 'duro'] };
export const secosF2 = (id) => SECOS[id] || ['blando', 'medio'];
/** compuesto pedido por el jugador → el más parecido de los dos que hay en el evento */
export const secoCercano = (secos, c) => secos.includes(c) ? c : c === 'duro' ? secos[secos.length - 1] : secos[0];

// lo que sí distingue a los equipos: oficio en la parada y puesta a punto. trabajo: 80–90, 85 = medio
export const paradaExtra = (trabajo) => .75 + clamp((87 - (trabajo ?? 85)) * .07, -.1, .5);      // s: seis personas en la cuadrilla y destreza
export const cuidadoGoma = (trabajo) => trabajo == null ? 1 : clamp(1 + (85 - trabajo) * .012, .95, 1.05);
