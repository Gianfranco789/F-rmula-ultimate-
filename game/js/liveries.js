// Reparto de color de cada escudería, tomado de las fotos de parrilla 2026 (formula1.com y fiaformula2.com).
// A/B/C son los colores del equipo (editables en el garaje); K es carbono visto. Los patrocinadores salen de sponsors.js.
// d(q, lay, P): q = { z adelante, y altura, ax = |x|, top = vista en planta, sd = lado (+1 izquierdo, -1 derecho) }; lay(color, distancia) pinta donde distancia > 0.
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const { min, max, abs } = Math;
const nose = (q, z0, rake = .8) => q.z - z0 - (q.y - .3) * rake;                    // punta del morro
const tail = (q, z0, rake = 1.2) => z0 + (q.y - .45) * rake - q.z;                  // trasera, corte inclinado
const pod = q => min(.62 - q.y, .95 - q.z);                                          // zona del pontón
const airbox = (q, y0 = .74) => min(q.y - y0, q.z + .75);                            // toma de aire
const band = (d, w) => w - abs(d);

export const OFFICIAL = {
  // ---- F1
  mercedes: { d(q, l, P) {
    l(P.C, min(nose(q, 1.25, .5), q.y - .2)); l(P.K, min(nose(q, 1.9, .6), .37 - q.y + (q.z - 2) * .04));
    const w = q.y - (.60 - .16 * ss(.7, -1.6, q.z)); l(P.B, min(band(w, .013 + .02 * ss(-.3, -1.6, q.z)), .9 - q.z)); l(P.B, min(band(w + .045, .005), .7 - q.z));
    if (q.top) l(P.B, min(band(q.ax - .10 - (2.4 - q.z) * .03, .008), q.z - .9));
  }, fw: 'C', tip: 'A', rw: 'A', tip2: 'B', rp: 'A', rp2: 'A', fp: 'A', halo: 'A' },
  ferrari: { d(q, l, P) {
    const e = q.y - (.615 + .05 * ss(-.4, -1.5, q.z)); l(P.B, min(e, .12 - q.z, q.z + 1.28 - (q.y - .6) * .9));
  }, fw: 'A', tip: 'K', rw: 'K', tip2: 'A', rp: 'K', rp2: 'A', fp: 'A', halo: 'K' },
  redbull: { d(q, l, P) {
    l(P.C, min(airbox(q, .70), .12 - q.z, q.z + .46));                                  // toma amarilla; el toro va en grande sobre el azul
    l(P.B, nose(q, 2.05, .5)); l(P.C, nose(q, 2.22, .5)); l(P.A, nose(q, 2.42, .5));
  }, fw: 'A', tip: 'A', rw: 'A', tip2: 'B', rp: 'A', rp2: 'A', fp: 'A', halo: 'K' },
  mclaren: { d(q, l, P) {
    l(P.B, min(tail(q, .02, -.35), q.z + 1.52 - (q.y - .5) * 1.1, q.top ? q.ax - .06 : 1)); l(P.B, min(.44 - .10 * ss(-.2, .8, q.z) - q.y, .98 - q.z, q.z + 1.15 + (q.y - .4)));
    l(P.D, min(airbox(q, .74 - .10 * ss(-.75, -.45, q.z)), .1 - q.z, q.z + .72 - (q.y - .74)));
  }, D: '#1f6d8f', fw: 'A', tip: 'B', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'A', halo: 'K' },
  racingbulls: { d(q, l, P) {
    const t = .535 + .05 * ss(-.5, -1.5, q.z) - .07 * ss(.3, .95, q.z), v = min(t - .035 - q.y - .16 * ss(.45, .85, q.z), .62 - q.z, q.z + 1.02 + (q.y - .4) * .9);
    l(P.B, min(t - q.y, .98 - q.z)); l(P.A, v);                                             // óvalo blanco del pontón, rodeado de azul
    l(P.D, min(airbox(q, .72), .12 - q.z, q.z + .46)); l(P.C, min(band(nose(q, 2.0, .5), .05), q.y - .2)); l(P.B, nose(q, 2.3, .5));
  }, D: '#f2c400', fw: 'A', tip: 'B', rw: 'K', tip2: 'A', rp: 'K', rp2: 'B', fp: 'A', halo: 'K' },
  alpine: { d(q, l, P) {
    const e = tail(q, -.92, -1.1); l(P.B, band(e - .10, .16)); l(P.A, band(e - .13, .035)); l(P.C, e - .24);
    l(P.B, nose(q, 1.95, .7)); l(P.B, min(airbox(q, .66), q.z - .05, .8 - q.z));
  }, fw: 'B', tip: 'C', rw: 'B', tip2: 'C', rp: 'B', rp2: 'C', fp: 'B', halo: 'B' },
  haas: { d(q, l, P) {
    l(P.B, min(airbox(q, .74), .1 - q.z, q.z + .66 - (q.y - .74))); const e = q.y - (.60 - .10 * ss(-.5, -1.7, q.z)); l(P.C, min(band(e, .022), -.35 - q.z)); l(P.B, min(band(e + .04, .018), .1 - q.z));
    l(P.B, min(band(q.y - .50 - (q.z - 1) * -.06, .022), q.z - .95, 2.1 - q.z)); l(P.C, min(.50 - q.y, tail(q, -1.30, .9)));
  }, fw: 'A', tip: 'C', rw: 'A', tip2: 'B', rp: 'A', rp2: 'C', fp: 'A', halo: 'A' },
  audi: { d(q, l, P) {
    const e = tail(q, -.32, .05); l(P.C, e); l(P.B, min(e, .60 - .10 * ss(-.4, -1.5, q.z) - q.y, q.z + 1.35)); l(P.C, nose(q, 2.1, .7));
  }, fw: 'C', tip: 'B', rw: 'C', tip2: 'B', rp: 'C', rp2: 'C', fp: 'C', halo: 'A' },
  williams: { d(q, l, P) {
    const w = .50 - q.y + .06 * ss(-.5, -1.6, q.z) - .10 * ss(.1, .95, q.z), k = q.z + .30 - (.42 - q.y) * 1.6; l(P.B, min(w, k > 0 ? .02 : 1, .75 - q.z)); l(P.C, min(w - .012, k, .72 - q.z));
    l(P.K, min(airbox(q, .74), .1 - q.z, q.z + .72 - (q.y - .74))); l(P.K, nose(q, 2.0, 1.2));
  }, fw: 'K', tip: 'A', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'K', halo: 'K' },
  astonmartin: { d(q, l, P) {
    const w = .37 + .17 * ss(-.6, -1.8, q.z) - .2 * ss(.2, 1.0, q.z) - q.y; l(P.C, min(w, 1 - q.z)); l(P.B, min(band(w + .006, .006), .95 - q.z)); l(P.C, nose(q, 2.0, 1));
    l(P.B, min(band(nose(q, 2.0, 1), .012), .4 - q.y)); l(P.B, min(airbox(q, .93), .1 - q.z));
  }, fw: 'C', tip: 'A', rw: 'A', tip2: 'B', rp: 'A', rp2: 'A', fp: 'C', halo: 'A' },
  cadillac: { asym: true, d(q, l, P) {                                                 // un costado negro y el otro blanco
    if (q.sd > 0) l(P.B, 1); l(q.sd > 0 ? P.A : P.C, nose(q, 1.95, .8)); const n = tail(q, -1.2, .8); for (const k of [0, .10, .19]) l(P.C, band(n - k, .022 - k * .06));
  }, fw: 'C', tip: 'A', rw: 'C', tip2: 'A', rp: 'C', rp2: 'A', fp: 'A', halo: 'K' },
  // ---- F2
  'f2-invicta': { d(q, l, P) { l(P.B, min(.34 - q.y, 1 - q.z)); l(P.B, min(airbox(q, .80), .1 - q.z, q.z + .85)); l(P.B, tail(q, -1.55, .9)); l(P.B, min(nose(q, 1.0, .6), .33 - q.y)); },
    fw: 'B', tip: 'A', rw: 'B', tip2: 'A', rp: 'B', rp2: 'A', fp: 'A', halo: 'A' },
  'f2-hitech': { d(q, l, P) {
    const e = tail(q, -1.0, -.8); l(P.B, e - .32); if (e > -.14 && e < .34) { const c = .075, i = Math.floor(q.z / c), j = Math.floor(q.y / c); if ((i + j) & 1) l(P.B, .03); }   // damero que se deshace
    l(P.B, min(nose(q, 1.0, .4), .36 - q.y)); l(P.C, min(airbox(q, .82), .1 - q.z));
  }, fw: 'B', tip: 'A', rw: 'B', tip2: 'A', rp: 'B', rp2: 'A', fp: 'B', halo: 'B' },
  'f2-campos': { d(q, l, P) {
    const e = tail(q, -1.22, 1.1); l(P.B, band(e, .035)); l(P.C, band(e - .06, .028)); l(P.K, e - .085); l(P.B, nose(q, 1.75, 1.2)); l(P.K, nose(q, 2.0, 1.2));
  }, fw: 'K', tip: 'B', rw: 'K', tip2: 'B', rp: 'K', rp2: 'B', fp: 'K', halo: 'A' },
  'f2-dams': { d(q, l, P) {
    const e = tail(q, .05, .7); for (const k of [.10, .19]) l(P.B, band(e + k, .022)); l(P.B, e); l(P.C, min(band(e + .03, .006))); l(P.A, tail(q, -1.35, -1)); l(P.B, min(band(q.y - .42, .03), q.z - 1.2));
  }, fw: 'A', tip: 'B', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'A', halo: 'A' },
  'f2-mp': { d(q, l, P) {
    l(P.B, min(.30 + .05 * Math.sin(q.z * 2.2) - q.y, 2.1 - q.z)); const e = tail(q, -.75, -1.2); l(P.B, min(band(e, .035), .55 - q.y)); l(P.B, min(tail(q, -1.45, .6), .6 - q.y)); l(P.B, nose(q, 2.1, 1));
  }, fw: 'B', tip: 'A', rw: 'B', tip2: 'A', rp: 'B', rp2: 'A', fp: 'B', halo: 'B' },
  'f2-prema': { d(q, l, P) {
    const w = q.y - (.46 + .06 * ss(-.4, .9, q.z)); l(P.B, min(w, 1.7 - q.z, .20 - (q.y - .72))); const g = q.y - (.70 - .22 * ss(-.7, -1.7, q.z)); l(P.C, min(g, -.72 - q.z)); l(P.C, min(tail(q, -1.1, 1.4), .52 - q.y));
    l(P.B, min(band(nose(q, 1.7, 1), .05), 1)); l(P.C, min(band(nose(q, 1.6, 1), .03), 1));
  }, fw: 'A', tip: 'B', rw: 'A', tip2: 'C', rp: 'A', rp2: 'C', fp: 'A', halo: 'A' },
  'f2-rodin': { d(q, l, P) { l(P.B, min(q.y - .645 + .05 * ss(-.8, -1.7, q.z), .2 - q.z)); l(P.B, min(band(q.y - .52, .006), .6 - q.z)); l(P.C, min(band(q.y - .50, .004), .6 - q.z)); },
    fw: 'A', tip: 'B', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'A', halo: 'B' },
  'f2-art': { d(q, l, P) {
    const e = tail(q, -.86, -1.1); l(P.B, min(band(e - .06, .085), .62 - q.y)); l(P.B, min(band(e - .19, .018), .62 - q.y)); l(P.B, min(band(q.y - .47 + (q.z - 1.2) * .10, .035), q.z - .7, 2.3 - q.z)); l(P.C, min(band(q.y - .415 + (q.z - 1.2) * .10, .007), q.z - .7));
  }, fw: 'A', tip: 'B', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'A', halo: 'A' },
  'f2-aix': { d(q, l, P) {
    const e = tail(q, -.95, -.9); l(P.B, e); const r = Math.hypot((q.z + .98) * .8, q.y - .66); if (!q.top) { l(P.D, .13 - r); l(P.C, .085 - r); l(P.B, .045 - r); }
    l(P.B, min(.33 - q.y, 1 - q.z)); l(P.B, min(.62 - q.y, band(q.z - .78, .10)));
  }, D: '#e8632c', fw: 'A', tip: 'B', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'A', halo: 'A' },
  'f2-var': { d(q, l, P) {
    const e = tail(q, -.55, -1.6); l(P.B, min(band(e, .055), .58 - q.y)); l(P.B, min(band(e - .13, .014), .7 - q.y)); l(P.B, min(q.y - .40 + (q.z - 1.2) * .10, q.z - .75, 2.0 - q.z)); l(P.A, min(q.y - .56, q.z - .7)); l(P.B, min(tail(q, -1.6, .9), .5 - q.y));
  }, fw: 'A', tip: 'B', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'A', halo: 'A' },
  'f2-trident': { d(q, l, P) {
    const w = q.y - (.475 + .06 * ss(-.4, -1.6, q.z) - .08 * ss(.8, 2.2, q.z)); l(P.B, w); l(P.C, min(band(w, .006), 1.2 - q.z)); l(P.C, min(q.y - .68 + .06 * ss(-.8, -1.6, q.z), -.05 - q.z));
  }, fw: 'A', tip: 'B', rw: 'A', tip2: 'B', rp: 'A', rp2: 'B', fp: 'A', halo: 'B' }
};
export const hasOfficial = id => !!OFFICIAL[id];
