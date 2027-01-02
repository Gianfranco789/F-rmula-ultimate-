// FORMULA ULTIMATE — Objetos chicos de boxes (carros de herramientas, matafuegos, gomas apiladas, mangueras, gatos y antenas del muro).
// Se funden con las piezas que ya se dibujan en cada box ('pit_equipo' y 'muro_equipo'): ni un dibujo ni una textura de más.
import { KitGeo, fin, fundirKit } from './worldKit.js';
import { getLight } from './textures.js';

const T = (f) => ({ ...f, u: f.u + 1 });      // pieza teñida con el color del equipo
function caja(G, x, y, z, w, h, d, m) {
  const a = w / 2, c = d / 2;
  for (const [nx, ny, nz, q] of [[0, 0, 1, [[-a, 0, c], [a, 0, c], [a, h, c], [-a, h, c]]], [0, 0, -1, [[a, 0, -c], [-a, 0, -c], [-a, h, -c], [a, h, -c]]], [1, 0, 0, [[a, 0, c], [a, 0, -c], [a, h, -c], [a, h, c]]], [-1, 0, 0, [[-a, 0, -c], [-a, 0, c], [-a, h, c], [-a, h, -c]]], [0, 1, 0, [[-a, h, c], [a, h, c], [a, h, -c], [-a, h, -c]]]])
    G.q(...q.map(([i, j, k]) => G.v(x + i, y + j, z + k, nx, ny, nz, m, ny ? 1 : j ? .95 : .7)));
}
function cilindro(G, x, y, z, r, h, m, n = 10, r2 = r) {
  if (getLight()) n = Math.max(5, Math.round(n * .6));      // teléfono: menos lados
  const V = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); V.push([G.v(x + c * r, y, z + s * r, c, 0, s, m, .7), G.v(x + c * r2, y + h, z + s * r2, c, 0, s, m, .95)]); }
  for (let i = 0; i < n; i++) G.q(V[i + 1][0], V[i][0], V[i][1], V[i + 1][1]);
  const o = G.v(x, y + h, z, 0, 1, 0, m), T = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; T.push(G.v(x + Math.cos(a) * r2, y + h, z + Math.sin(a) * r2, 0, 1, 0, m)); } for (let i = 0; i < n; i++) G.i.push(o, T[i + 1], T[i]);
}
// manguera apoyada en el piso: tres caras siguiendo los puntos
function manguera(G, P, r, m) {
  let pr = null; for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / l, sz = (b[0] - a[0]) / l, [x, y, z] = P[i];
    const f = [[1, 0, 0], [.5, .87, 1.7], [-.5, .87, 1.7], [-1, 0, 0]].map(([k, ny, h]) => G.v(x + sx * r * k, y + h * r, z + sz * r * k, sx * k, ny, sz * k, m, h ? 1 : .55));
    if (pr) for (let q = 0; q < 3; q++) G.q(pr[q], pr[q + 1], f[q + 1], f[q]); pr = f;
  }
}
const curva = (x0, z0, x1, z1, amp, n, k) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [x0 + (x1 - x0) * t, .006, z0 + (z1 - z0) * t + Math.sin(t * k) * amp * Math.sin(t * Math.PI)]; });

export function utileria() {
  const EQ = T(fin('#ffffff', .42, .1)), NEG = fin('#15171a', .6), GOMA = fin('#1a1a1c', .85), ACERO = fin('#8b9197', .35, .85), ROJO = fin('#b3121a', .35), AMA = fin('#d9b300', .5), BL = fin('#e4e6e8', .4);
  fundirKit('pit_equipo', () => {
    const G = new KitGeo();
    // carro de herramientas: cajones, tapa de goma, manija y ruedas
    for (const [x, z, h] of [[1.85, -.1, .92], [-.35, -.35, .8]]) {
      caja(G, x, .11, z, .78, h - .11, .46, EQ); caja(G, x, h, z, .82, .035, .5, GOMA); for (let k = 0; k < 4; k++) { const y = .17 + k * (h - .2) / 4; caja(G, x, y, z + .232, .7, (h - .2) / 4 - .025, .012, NEG); caja(G, x, y + (h - .2) / 4 - .06, z + .246, .5, .016, .014, ACERO); }
      for (const a of [-.3, .3]) for (const b of [-.16, .16]) cilindro(G, x + a, 0, z + b, .05, .1, GOMA, 6); caja(G, x + .44, h - .12, z, .03, .03, .36, ACERO);
    }
    caja(G, 1.7, .955, -.1, .22, .07, .16, ACERO); caja(G, 2.0, .955, -.14, .2, .1, .14, ROJO);
    // gomas apiladas
    for (let k = 0; k < 3; k++) { const y = k * .315; cilindro(G, -1.7, y, -.05, .31, .035, GOMA, 14, .35); cilindro(G, -1.7, y + .035, -.05, .35, .2, GOMA, 14); cilindro(G, -1.7, y + .235, -.05, .35, .04, GOMA, 14, .31); cilindro(G, -1.7, y + .276, -.05, .3, .003, AMA, 14); cilindro(G, -1.7, y + .28, -.05, .27, .003, GOMA, 14); } cilindro(G, -1.7, .913, -.05, .2, .012, ACERO, 12); cilindro(G, -1.7, .925, -.05, .06, .02, NEG, 8);
    // matafuegos
    for (const x of [2.78, -2.8]) { cilindro(G, x, 0, .08, .08, .46, ROJO, 9); cilindro(G, x, .46, .08, .05, .06, ROJO, 8, .025); caja(G, x, .52, .1, .035, .05, .12, NEG); manguera(G, [[x + .09, .36, .1], [x + .12, .2, .12], [x + .1, .06, .13]], .012, NEG); }
    // mangueras de aire de las pistolas y cable de datos, del poste a la plaza
    manguera(G, curva(-3.05, .15, -.9, .5, .16, 14, 9), .018, AMA); manguera(G, curva(3.05, .15, .7, .55, .18, 14, 8), .018, AMA); manguera(G, curva(-3, -.25, 1.5, -.5, .1, 16, 13), .012, NEG);
    // gato delantero
    caja(G, .55, .06, .25, .05, .05, .9, ACERO); caja(G, .55, .08, .68, .42, .05, .06, EQ); for (const a of [-.17, .17]) cilindro(G, .55 + a, 0, .5, .055, .09, GOMA, 7); caja(G, .55, .06, -.2, .3, .03, .03, ACERO);
    return G;
  });
  fundirKit('muro_equipo', () => {
    const G = new KitGeo();
    for (const [x, h, r] of [[-3.0, 1.7, .018], [-2.6, 1.05, .014], [.55, 1.35, .016], [2.75, 1.9, .018], [3.05, 1.1, .014]]) { cilindro(G, x, 2.88, -.35, r, h, BL, 5, r * .5); cilindro(G, x, 2.88, -.35, .05, .07, NEG, 7); }
    cilindro(G, -1.3, 2.89, -.3, .16, .09, BL, 12, .12); cilindro(G, 1.7, 2.89, -.25, .13, .08, BL, 12, .1);      // receptores de posición
    caja(G, 0, .5, -.2, 6.1, .09, .16, NEG);      // bandeja de cables bajo la mesa
    for (const x of [-3.0, 3.0]) { cilindro(G, x, .5, .52, .07, .4, ROJO, 8); cilindro(G, x, .9, .52, .04, .06, NEG, 7, .02); }
    return G;
  });
}
