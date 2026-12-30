// FORMULA ULTIMATE — Horizonte de cada circuito: una sola malla sin textura (≈4.000 triángulos) con cuatro planos de profundidad:
//  arboleda que cierra el terreno · lomas con el relieve real cercano · relieve real lejano · montañas y ciudad en su acimut verdadero.
// Rumbos y alturas angulares calculados con coordenadas públicas (cumbre − circuito) y descontando la curvatura de la Tierra:
//  Referencias aproximadas (sin foto desde el circuito que las confirme). Monza: Grigne 2410 m a ~43 km al N, Resegone 1875 m a ~35 km al NNE, macizo del Monte Rosa 4634 m al ONO. Suzuka: sierra de Suzuka (Gozaisho, 1212 m, ~23 km al NO).
import * as THREE from 'three';
import { getPreset } from './env.js';
import { bosqueEn } from './bosques.js';

// montes: [rumbo desde, hasta, alto en grados, aspereza]   ciudad: [rumbo desde, hasta, cuántos, alto mín, alto máx (grados)]   luces: puntos de pueblo de noche
const H = {
  monza: { montes: [[292, 332, 1.5, 1.3], [342, 62, 2.7, 1]], bosque: 1.1 },
  montecarlo: { bosque: .5 },
  silverstone: { bosque: .5 },
  spa: { bosque: 1.5, conifera: 1 },
  suzuka: { montes: [[258, 352, 2.7, .8]], bosque: 1, ciudad: [[20, 130, 26, .15, .5]] },
  interlagos: { bosque: .7, ciudad: [[300, 95, 150, .5, 1.9], [95, 200, 60, .3, 1], [200, 300, 30, .25, .8]] },
  marinabay: { bosque: 0, luces: 160 },
  sakhir: { bosque: 0, luces: 110 },
  albertpark: { bosque: .7, ciudad: [[60, 170, 40, .2, .7]] },
  montreal: { bosque: .9, ciudad: [[150, 260, 40, .2, .6]] },
  zandvoort: { bosque: .45 },
  imola: { bosque: .55 },
  yasmarina: { bosque: 0, luces: 130, ciudad: [[215, 275, 34, .3, 1.3]] }
};
const r01 = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const ruido = (x) => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return r01(i) * (1 - t) + r01(i + 1) * t; };

export function buildHorizonte(c) {
  const { track, def = track.def, suelo, night, dusk, cx, cz, inner, waterLevel, tema, quality } = c, me = track.group.getObjectByName('pista_horizonte'); if (!me) return;
  const cfg = H[track.def.id] || { bosque: .6 }, pre = getPreset(track.def.hora, track.def.id), C = (h) => new THREE.Color(h), fog = C(pre.fog), hz = C(pre.horizon), aire = fog.clone().lerp(hz, .45), baja = quality === 'baja';
  const seco = suelo === 'desierto', verde = C(cfg.conifera ? '#1d2c21' : suelo === 'dunas' ? '#4a5438' : '#2c3d22'), loma = C(seco ? '#a89272' : suelo === 'dunas' ? '#6d7350' : suelo === 'ciudad' ? '#5f6a68' : cfg.conifera ? '#26382a' : '#3d4f33'), roca = C('#53647c');
  const P = [], K = [], I = [], dem = track.demAt || (() => 0); let ym = 0; for (const p of track.pts) ym += p.y; ym /= track.pts.length;
  const az = THREE.MathUtils.degToRad(180 - (pre.azim ?? 0)), luz = (a) => .5 - .5 * Math.cos(a - az);              // a: rumbo; de frente al sol la ladera queda en sombra
  const v = (x, y, z, k) => { P.push(x, y, z); K.push(k.r, k.g, k.b); return P.length / 3 - 1; }, dir = (a) => [Math.sin(a), -Math.cos(a)], q = (a, b, d, e) => I.push(a, b, d, a, d, e);
  const masa = bosqueEn(track.def.id), noche = night ? .1 : 1, tono = (k, m, a, f = 1) => { const o = k.clone().multiplyScalar((.72 + .55 * luz(a)) * f * noche); return o.lerp(aire, m); };
  // anillo: alto(a, k) → [y0, y1] o null (hueco: agua o claro)
  const anillo = (rad, n, alto, k, m, pie = .22) => { let pr = null; for (let j = 0; j <= n; j++) { const a = j / n * Math.PI * 2, r = typeof rad === 'function' ? rad(a) : rad, [dx, dz] = dir(a), x = cx + dx * r, z = cz + dz * r, h = alto(a, x, z, j); if (!h) { pr = null; continue; } const f = .86 + .28 * r01(j * 1.7 + n), e = [v(x, h[0], z, tono(k, Math.min(1, m + pie), a, f)), v(x, h[1], z, tono(k, m, a, f))]; if (pr) q(pr[0], e[0], e[1], pr[1]); pr = e; } };
  const agua = (x, z) => dem(x, z) < waterLevel + 1.5 && (def.tema?.agua || track.def.tema?.cotaAgua || track.def.tema?.agua), kq = baja ? .5 : 1;
  // montañas lejanas y ciudad (de lejos a cerca, aunque la profundidad ya ordena)
  for (const [a0, a1, g, asp] of cfg.montes || []) { const d = ((a1 - a0) + 360) % 360, n = Math.round(d * 1.6), R = 6700; let pr = null; for (let j = 0; j <= n; j++) { const t = j / n, a = (a0 + d * t) * Math.PI / 180, e = Math.min(1, t * 5, (1 - t) * 5), s = .34 + .4 * ruido(t * 7 + a0) + .3 * ruido(t * 19 * asp + 7) + .16 * ruido(t * 60 * asp), [dx, dz] = dir(a), y = Math.tan(g * Math.PI / 180) * R * s * e, x = cx + dx * R, z = cz + dz * R, w = [v(x, ym - 60, z, tono(roca, .97, a)), v(x, ym + y * .45, z, tono(roca, .9, a)), v(x, ym + y, z, tono(roca, .74 - .1 * r01(j), a))]; if (pr) { q(pr[0], w[0], w[1], pr[1]); q(pr[1], w[1], w[2], pr[2]); } pr = w; } }
  // relieve real: el punto más alto que se ve en cada rumbo
  const lejos = new Map(), pico = (a, r0, r1) => { let m = -1e9; for (let r = r0; r <= r1; r += 380) { const [dx, dz] = dir(a), h = dem(cx + dx * r, cz + dz * r); m = Math.max(m, h + (h > waterLevel + 1.5 ? (cfg.bosque > .6 ? 16 : 6) : 0)); } return m; }; void lejos;
  anillo(5600, Math.round(300 * kq), (a, x, z, j) => { const h = pico(a, 3000, 6400); return h < waterLevel + 3 && waterLevel > -500 && agua(x, z) ? null : [ym - 80, h + 5 * ruido(j * .9)]; }, loma, night ? .8 : .66, .2);
  const r2 = inner + 1050; anillo(r2, Math.round(420 * kq), (a, x, z, j) => agua(x, z) ? null : [ym - 80, Math.max(dem(x, z), track.heightAt(x, z)) + (cfg.bosque > .3 ? 9 + 9 * ruido(j * .37) + 5 * r01(j) : seco ? 3 * ruido(j * .2) : 6)], loma, night ? .7 : .5, .2);
  for (const [a0, a1, n, h0, h1] of cfg.ciudad || []) { const d = ((a1 - a0) + 360) % 360, muro = ['#b9bdbf', '#c9c2b4', '#a7b0b8', '#d2cdc4', '#9aa6b1'].map(C); for (let k = 0; k < n * kq; k++) { const s = k * 3.7 + a0, a = (a0 + d * (k + r01(s)) / n) * Math.PI / 180, R = inner + 1200 + r01(s + 1) * 2300, [dx, dz] = dir(a), x = cx + dx * R, z = cz + dz * R; if (agua(x, z)) continue; const c0 = ruido(k / n * 9 + a0), al = Math.tan((h0 + (h1 - h0) * r01(s + 2) ** 1.6 * (.35 + .9 * c0)) * Math.PI / 180) * R, y0 = Math.min(dem(x, z), ym) - 10, y1 = Math.max(dem(x, z), ym) + al, w = 9 + r01(s + 3) * 15, m = .38 + .4 * (R - inner - 1200) / 2300, t = muro[k % 5], cl = tono(t, m, a, 1), os = tono(t, m, a, .62), pie = .15, ab = (k) => k.clone().lerp(aire, pie); const A = [x - dz * w, z + dx * w], B = [x + dz * w * .25, z - dx * w * .25], D = [x + dz * w + dx * w, z - dx * w + dz * w]; const e = [v(A[0], y0, A[1], ab(cl)), v(B[0], y0, B[1], ab(cl)), v(B[0], y1, B[1], cl), v(A[0], y1, A[1], cl), v(B[0], y0, B[1], ab(os)), v(D[0], y0, D[1], ab(os)), v(D[0], y1, D[1], os), v(B[0], y1, B[1], os)]; q(e[1], e[0], e[3], e[2]); q(e[5], e[4], e[7], e[6]); } }
  if (cfg.luces && (night || dusk)) for (let k = 0; k < cfg.luces; k++) { const a = r01(k * 2.3) * 6.283, R = inner + 900 + r01(k + .4) * 3200, [dx, dz] = dir(a), x = cx + dx * R, z = cz + dz * R; if (agua(x, z)) continue; const y = track.heightAt(x, z) + 6 + 16 * r01(k * 5.1), w = R * .0011, t = C(k % 4 ? '#ffc48a' : '#dfe8ff').multiplyScalar(dusk ? .8 : .35 + .5 * r01(k * 7)), e = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, h]) => v(x + dz * w * u, y + h * w * 1.6, z - dx * w * u, t)); q(e[0], e[1], e[2], e[3]); }
  // arboleda que cierra el terreno cercano: borde de copas irregular, con claros donde el paisaje es abierto
  if (cfg.bosque > .3) { const h0 = suelo === 'dunas' ? 5 : cfg.conifera ? 21 : 15, hue = Math.max(0, 1.05 - cfg.bosque); anillo((a) => inner + 380 + 130 * Math.sin(a * 5 + 1) + 60 * Math.sin(a * 13), Math.round(860 * kq), (a, x, z, j) => { if (agua(x, z)) return null; const m = (masa && !masa(x, z) ? .55 : 1) * ruido(a * 14) * .7 + ruido(a * 45 + 9) * .3; if (m < hue * .62) return null; const y = track.heightAt(x, z); return [y - 6, y + h0 * (.55 + .35 * ruido(j * .31) + (cfg.conifera ? .42 * (j % 2) * r01(j) : .22 * r01(j)))]; }, verde, night ? .5 : .24, .1); }
  // dosel: donde el mapa marca bosque y no llega la fila de árboles, la masa se cierra con una manta de copas (celdas de 80 m con borde)
  if (masa && !baja) {
    const L = 80, M = 58, on = new Uint8Array(M * M), D = new Float32Array(M * M), x0 = cx - M * L / 2, z0 = cz - M * L / 2, bajo = suelo === 'dunas', alto = bajo ? 1.6 : cfg.conifera ? 7.5 : 6.5, mata = C(bajo ? '#4f5836' : cfg.conifera ? '#1f3022' : '#2e4022'), V = new Map();
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = x0 + (i + .5) * L, z = z0 + (j + .5) * L; let n = 0; for (const a of [-20, 20]) for (const b of [-20, 20]) n += masa(x + a, z + b); if (n < 3) continue; const nn = track.nearest(x, z, 60), d = nn.i < 0 ? 1500 + Math.hypot(x - cx, z - cz) * .2 : nn.d; if (d < 125 || !c.freeAt(x, z, 38)) continue; on[j * M + i] = 1; D[j * M + i] = d; }
    const pt = (i, j, d) => { const k = j * (M + 1) + i; let e = V.get(k); if (e === undefined) { const x = x0 + i * L + (r01(k) - .5) * 30, z = z0 + j * L + (r01(k + 7) - .5) * 30, y = track.heightAt(x, z), t = tono(mata, Math.min(.5, .04 + d / 3400), Math.atan2(x - cx, cz - z), .8 + .5 * r01(k * 3)); e = [v(x, y + alto * (.7 + .6 * r01(k + 3)), z, t), x, y, z, t]; V.set(k, e); } return e; };
    const falda = (a, b) => { const o = a[4].clone().multiplyScalar(.62), u = b[4].clone().multiplyScalar(.62); q(v(a[1], a[2] - 3, a[3], o), v(b[1], b[2] - 3, b[3], u), b[0], a[0]); };
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = j * M + i; if (!on[k]) continue; const d = D[k], a = pt(i, j, d), b = pt(i + 1, j, d), e = pt(i + 1, j + 1, d), f = pt(i, j + 1, d); q(a[0], b[0], e[0], f[0]); if (!i || !on[k - 1]) falda(a, f); if (i === M - 1 || !on[k + 1]) falda(b, e); if (!j || !on[k - M]) falda(a, b); if (j === M - 1 || !on[k + M]) falda(f, e); }
  }
  me.geometry.dispose(); const g = me.geometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius += 50;
  const m = me.material; m.side = THREE.DoubleSide; m.fog = true; const l0 = fog.r * .3 + fog.g * .6 + fog.b * .1;
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvFogDepth *= .2;'); }; m.customProgramCacheKey = () => 'fuHorizonte'; m.needsUpdate = true;      // los colores ya llevan el aire: la niebla sólo pesa con lluvia
  if (dusk) me.onBeforeRender = (r, sc) => { const f = sc.fog?.color; if (f) m.color.setScalar(Math.min(1, (f.r * .3 + f.g * .6 + f.b * .1) / l0)); };  // al caer la noche se apaga con el cielo
  me.name = 'pista_horizonte'; void tema;
}
