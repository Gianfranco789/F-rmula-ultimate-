// Construcción procedural del circuito (ronda 2, estilo simulación y presupuesto de móvil).
// Todo se agrupa por material en pocas mallas grandes (≈ 20 llamadas de dibujo para el circuito entero):
// terreno + arcenes de hierba, asfalto, pianos, escapatorias, grava, barreras, vallas, estructuras,
// atlas (público, boxes, pancartas, pintura), fachadas, árboles (instanciados), agua y horizonte.
// La densidad de escenografía depende de la calidad ('baja' | 'media' | 'alta').
import { luzDe } from './luzHorneada.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { PHYS } from './physics.js';
import { getPreset } from './env.js';
import * as A from './envArt.js';
import { worldReady } from './worldKit.js';
import { superficie, roadMaterial, groundMaterial, kerbMaterial, paintMaterial } from './roadSurface.js';
import { planPit, buildWorld, worldDef } from './worldBuilder.js';
import { ficha, pianosReales, murosReales, escapatorias, pintarEscapatorias, colorDe } from './circuitData.js';   // ficha: hora, asfalto, pianos y escapatorias reales

const QUALITY = {
  baja: { roadCols: 6, terrain: 120, trees: 1000, tufts: 0, fence: false, build: .45, lamps: 36, stands: .6 },
  media: { roadCols: 8, terrain: 150, trees: 3000, tufts: 2500, fence: true, build: .75, lamps: 28, stands: .85 },
  alta: { roadCols: 10, terrain: 180, trees: 6000, tufts: 6000, fence: true, build: 1, lamps: 22, stands: 1 },
  ultra: { roadCols: 12, terrain: 220, trees: 9000, tufts: 11000, fence: true, build: 1, lamps: 18, stands: 1 }
};

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Zonas de DRS de la F2: metros de la vuelta donde empieza la recta (y, si la recta tiene quiebros, donde termina). Son las rectas que
// llevan zona en la realidad; la posición exacta de cada línea la fija el director de carrera, así que aquí sale del trazado.
const DRS_RECTAS = {
  monza: [[5126], [2600]], montecarlo: [[3075, 215]], silverstone: [[1056], [3996]], spa: [[1413], [6699]], suzuka: [[5478]], interlagos: [[737], [4053]],
  marinabay: [[930, 1690], [3597], [4537]], sakhir: [[4865], [799], [2607]], albertpark: [[4827], [513], [2477], [3703]],
  montreal: [[2325], [3057], [4169]], zandvoort: [[3958], [2656]], yasmarina: [[1375], [2795]], imola: [[4420, 440]]
};
/** Zonas de DRS: { det, ini, fin } en índices. La detección va antes de la curva que da a la recta; se abre ~60 m después de salir de ella. */
export function zonasDRS(id, ks, N, ds) {
  const recta = i => Math.abs(ks[(i + N * 2) % N]) < .005, idx = m => Math.round(m / ds) % N;
  let R = DRS_RECTAS[id];
  if (!R) {       // circuito sin dato: las dos rectas más largas
    R = []; let a = 0; while (a < N && recta(a)) a++;
    for (let k = 0, s = -1; k <= N; k++) { const c = recta(a + k); if (c && s < 0) s = k; if ((!c || k === N) && s >= 0) { if ((k - s) * ds > 380) R.push([((a + s) % N) * ds, 0, k - s]); s = -1; } }
    R = R.sort((p, q) => q[2] - p[2]).slice(0, 2).map(r => [r[0]]);
  }
  return R.map(([m0, m1]) => {
    let i = idx(m0), n = 0; while (!recta(i) && n++ < 60) i = (i + 1) % N;            // primer punto recto
    let f = m1 ? idx(m1) : i; if (!m1) { n = 0; while (recta(f) && n++ < N) f = (f + 1) % N; }
    let d = i; n = 0;                                                                   // vuelve hasta la entrada de la curva anterior
    while (n++ < 400 / ds && !(Math.abs(ks[(d - 1 + N) % N]) < .003 && n * ds > 60)) d = (d - 1 + N) % N;
    return { det: (d - Math.round(40 / ds) + N) % N, ini: (i + Math.round(60 / ds)) % N, fin: f };
  }).sort((a, b) => a.ini - b.ini);
}

export function buildTrack(def, quality = 'alta', opts = {}) {
  const Q = QUALITY[quality] || QUALITY.alta;
  def.calidad = quality; // env.js lo usa para el tamaño del mapa de sombras y el destello
  const tema = def.tema || {};
  const pts3 = def.points.map(p => new THREE.Vector3(p[0], p[2] || 0, p[1]));
  const curve = new THREE.CatmullRomCurve3(pts3, true, 'centripetal');
  curve.arcLengthDivisions = Math.max(400, pts3.length * 8);   // con las 200 por defecto los puntos quedaban mal repartidos en las curvas lentas
  const length = curve.getLength();
  const N = Math.round(length / 2);
  const ds = length / N;
  const pts = [], tan = [], side = [], dist = new Float32Array(N);
  const sp = curve.getSpacedPoints(N);
  for (let i = 0; i < N; i++) {
    const p = sp[i], q = sp[(i + 1) % N], o = sp[(i - 1 + N) % N];
    const th = new THREE.Vector3(q.x - o.x, 0, q.z - o.z).normalize();
    pts.push(p.clone()); tan.push(th);
    side.push(new THREE.Vector3(-th.z, 0, th.x));
    dist[i] = i * ds;
  }
  // suavizar alturas
  const ys = pts.map(p => p.y);
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < N; i++) {
    let s = 0; for (let k = -6; k <= 6; k++) s += ys[(i + k + N) % N]; pts[i].y = s / 13;
  }
  const slope = new Float32Array(N);
  for (let i = 0; i < N; i++) slope[i] = (pts[(i + 1) % N].y - pts[(i - 1 + N) % N].y) / (2 * ds);
  // curvatura con signo (+ = gira a la derecha / hacia "side")
  const curv = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = tan[(i - 1 + N) % N], b = tan[(i + 1) % N];
    curv[i] = ((b.x - a.x) * side[i].x + (b.z - a.z) * side[i].z) / (2 * ds);
  }
  const smooth = (arr, w, passes = 1) => {
    let src = arr;
    for (let p = 0; p < passes; p++) {
      const out = new Float32Array(N);
      let s = 0;
      for (let k = -w; k <= w; k++) s += src[(k + N) % N];
      for (let i = 0; i < N; i++) {
        out[i] = s / (2 * w + 1);
        s += src[(i + w + 1) % N] - src[(i - w + N) % N];
      }
      src = out;
    }
    return src;
  };
  const ks = smooth(curv, 4, 2);
  const urbano = def.tipo === 'urbano';
  // ---- ancho y peralte reales por punto (def.points.w / .b). En la zona de meta y boxes el ancho se mantiene constante: `half`
  // es la semianchura de esa zona (la usan boxes, parrilla y podio); fuera de ella manda halfAt[i].
  const PW = def.points.w, PB = def.points.b, NP = pts3.length;
  let halfAt = new Float32Array(N).fill((def.width || 13) / 2), bank = new Float32Array(N), half = (def.width || 13) / 2;
  if (PW) {
    for (let i = 0; i < N; i++) { const u = curve.getUtoTmapping(i / N) * NP, a = Math.floor(u), f = u - a; halfAt[i] = (PW[a % NP] * (1 - f) + PW[(a + 1) % NP] * f) / 2; bank[i] = PB[a % NP] * (1 - f) + PB[(a + 1) % NP] * f; }
    halfAt = smooth(halfAt, 4, 2); bank = smooth(bank, 4, 2);
    const bx = worldDef(def.id).boxes || [1, -250, 150], z0 = Math.round((bx[1] - 25) / ds), z1 = Math.round((Math.max(bx[2], bx[1] + 345) + 25) / ds), q = [];
    for (let k = Math.round(-150 / ds); k < 60 / ds; k++) q.push(halfAt[(k + N) % N]);
    half = Math.round(q.sort((a, b) => a - b)[q.length >> 1] * 20) / 20;
    const bl = Math.round(45 / ds);
    for (let k = z0 - bl; k <= z1 + bl; k++) { const i = ((k % N) + N) % N, t = smoothstep(z0 - bl, z0, k) * (1 - smoothstep(z1, z1 + bl, k)); halfAt[i] += (half - halfAt[i]) * t; }
  }
  const width = half * 2;
  // cota del suelo respecto al eje: el plano peraltado llega hasta el final del piano; más allá sigue a nivel
  const tilt = (i, lat) => { const b = bank[i]; if (!b) return 0; const m = halfAt[i] + 1.7; return b * (lat > m ? m : lat < -m ? -m : lat); };

  // trazada ideal
  const kBig = smooth(curv, 14, 3);
  // trazada de mínima curvatura: entra por fuera, roza el vértice y sale por fuera, usando todo el ancho. Se resuelve de lo
  // grueso a lo fino (cada 64 m, 32…): así también se reparte bien en enlazadas largas. Pesa un poco la distancia recorrida.
  const line = new Float32Array(N);
  for (let st = 32; st >= 1; st >>= 1) {
    const M = Math.floor(N / st), id = (k) => Math.min(N - 1, Math.round(((k % M) + M) % M * N / M)), o = new Float32Array(M), X = new Float64Array(M), Z = new Float64Array(M), ix = new Int32Array(M);
    for (let k = 0; k < M; k++) { const n = ix[k] = id(k); o[k] = line[n]; X[k] = pts[n].x + side[n].x * o[k]; Z[k] = pts[n].z + side[n].z * o[k]; }
    const lam = .012 * (st * ds / 8) ** 2 * .25;
    for (let it = 0; it < 160; it++) for (let q = 0; q < M; q++) {
      const k = it & 1 ? M - 1 - q : q, a = (k - 1 + M) % M, b = (k + 1) % M, a2 = (k - 2 + M) % M, b2 = (k + 2) % M, n = ix[k], w = 6 + 2 * lam;
      const x = ((4 + lam) * (X[a] + X[b]) - X[a2] - X[b2]) / w, z = ((4 + lam) * (Z[a] + Z[b]) - Z[a2] - Z[b2]) / w;
      const maxOff = halfAt[n] - 1.55, v = Math.max(-maxOff, Math.min(maxOff, (x - pts[n].x) * side[n].x + (z - pts[n].z) * side[n].z)); o[k] = v; X[k] = pts[n].x + side[n].x * v; Z[k] = pts[n].z + side[n].z * v;
    }
    for (let k = 0; k < M; k++) { const a = ix[k], e = k + 1 < M ? ix[k + 1] : N, v1 = o[(k + 1) % M]; for (let i = a; i < e; i++) line[i] = o[k] + (v1 - o[k]) * (i - a) / (e - a); }
  }
  const lineS = smooth(line, 3, 2);

  // perfil de velocidad
  const speed = new Float32Array(N);
  const g = 9.81, mu = (PHYS.mu || 1.6) * .93, kd = PHYS.kDown || .0027;
  const vmax = PHYS.vmax || 100, bB = PHYS.brakeBase || 16, bA = PHYS.brakeAero || .003;
  for (let i = 0; i < N; i++) {
    const k = Math.abs(ks[i]) * .78 + 1e-5;
    const bi = -Math.sign(ks[i]) * bank[i], denom = k * (1 - mu * bi) - mu * kd;      // bi: peralte a favor de la curva
    speed[i] = denom > 0 ? Math.min(vmax, Math.sqrt(Math.max(.2, mu + bi) * g / denom)) : vmax;
  }
  for (let pass = 0; pass < 2; pass++) for (let j = 2 * N; j >= 0; j--) {
    const i = j % N, n = (i + 1) % N;
    const v = speed[n];
    const ab = (bB + bA * v * v) * .82;
    speed[i] = Math.min(speed[i], Math.sqrt(v * v + 2 * ab * ds));
  }

  // pianos
  const kerbL = new Uint8Array(N), kerbR = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const k = ks[i];
    if (Math.abs(k) > 0.0045) {
      for (let d = -8; d <= 8; d++) {
        const j = (i + d + N) % N;
        if (k > 0) kerbR[j] = 1; else kerbL[j] = 1;
        if (Math.abs(k) > 0.011) { if (k > 0) kerbL[j] = 1; else kerbR[j] = 1; }
      }
    }
  }

  if (!opts.lab) pianosReales(def, N, ds, kerbL, kerbR);   // ficha: pianos de salida reales

  // índice espacial
  const cell = 25;
  const sgrid = new Map();
  const key = (cx, cz) => (cx + 4096) * 10000 + (cz + 4096);
  for (let i = 0; i < N; i++) {
    const k = key(Math.floor(pts[i].x / cell), Math.floor(pts[i].z / cell));
    if (!sgrid.has(k)) sgrid.set(k, []);
    sgrid.get(k).push(i);
  }
  function nearest(x, z, radiusCells = 3, y = null, dy = 4) {
    let best = Infinity, bi = -1;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let a = -radiusCells; a <= radiusCells; a++) for (let b = -radiusCells; b <= radiusCells; b++) {
      const arr = sgrid.get(key(cx + a, cz + b));
      if (!arr) continue;
      for (const i of arr) {
        if (y !== null && Math.abs(pts[i].y - y) > dy) continue;
        const dx = pts[i].x - x, dz = pts[i].z - z, d = dx * dx + dz * dz;
        if (d < best) { best = d; bi = i; }
      }
    }
    return { d: Math.sqrt(best), i: bi };
  }
  const circ = (a, b) => { const d = Math.abs(a - b); return Math.min(d, N - d); };

  // muros: distancia deseada según tipo y curva, limitada por el eje medio con otras partes del trazado
  const runoffBase = urbano ? (tema.muros === 'cerca' ? 6 : 2.2) : 13;
  const wantL = new Float32Array(N), wantR = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let wl = halfAt[i] + runoffBase, wr = halfAt[i] + runoffBase;
    if (!urbano) {
      const k = kBig[i];
      const extra = Math.min(30, Math.abs(k) * 3200);
      if (k > 0) wl += extra; else wr += extra; // exterior de la curva
    }
    wantL[i] = wl; wantR[i] = wr;
  }
  if (urbano && !opts.lab) murosReales(def, N, ds, halfAt, wantL, wantR);   // ficha: escapatorias donde la barrera se aleja
  const wl2 = smooth(wantL, 12, 2), wr2 = smooth(wantR, 12, 2);
  const limL = new Float32Array(N), limR = new Float32Array(N);
  const medL = new Float32Array(N).fill(1e9), medR = new Float32Array(N).fill(1e9);
  for (let i = 0; i < N; i++) {
    const hw = halfAt[i], minWall = hw + (urbano ? 1.8 : 2.4);
    for (const s of [-1, 1]) {
      const want = s < 0 ? wl2[i] : wr2[i];
      let lim = want;
      // interior de la curva: no pasar del centro de curvatura
      const kk = ks[i] * s; // >0 si este lado es el interior
      if (kk > 1e-4) lim = Math.min(lim, Math.max(minWall, .75 / kk));
      for (let d = hw + 2; d <= want + 24; d += 2) {
        const x = pts[i].x + side[i].x * s * d, z = pts[i].z + side[i].z * s * d;
        const nn = nearest(x, z, 2);
        if (nn.i >= 0 && circ(nn.i, i) > 4) { lim = Math.min(lim, Math.max(minWall, d * .5 + hw * .5 - .5)); if (s < 0) medL[i] = d; else medR[i] = d; break; }
      }
      if (s < 0) limL[i] = lim; else limR[i] = lim;
    }
  }
  // mínimo deslizante para que el muro no tenga picos
  const minFilter = (arr, w) => { const out = new Float32Array(N); for (let i = 0; i < N; i++) { let m = Infinity; for (let k = -w; k <= w; k++) m = Math.min(m, arr[(i + k + N) % N]); out[i] = m; } return out; };
  const wallL = smooth(minFilter(limL, 6), 4, 2), wallR = smooth(minFilter(limR, 6), 4, 2);
  for (let i = 0; i < N; i++) { const minWall = halfAt[i] + (urbano ? 1.8 : 2.4); wallL[i] = Math.max(minWall, Math.min(wallL[i], limL[i] + .5)); wallR[i] = Math.max(minWall, Math.min(wallR[i], limR[i] + .5)); }

  const box = new THREE.Box3().setFromPoints(pts);
  const groundY = box.min.y - 0.35;

  // punto de detección de Overtake (reglamento 2026: uno solo, antes de la última curva)
  let otDetect = Math.round(N * .9), otActiva = otDetect + Math.round(60 / ds);   // activación: al salir de esa curva (puede pasar de N)
  for (let i = N - 1; i > N * .5; i--) {
    if (Math.abs(ks[i]) > .006) {
      let e = i; while (e > N * .45 && Math.abs(ks[e - 1]) > .003) e--;
      otDetect = Math.max(Math.round(N * .45), e - Math.round(40 / ds)); otActiva = i + Math.round(25 / ds);
      break;
    }
  }
  const drsZonas = zonasDRS(def.id, ks, N, ds);
  const track = {
    def, curve, N, ds, length, pts, tan, side, dist, curv: ks, slope, width, half, halfAt, bank, tilt, yAt: (i, lat) => pts[i].y + tilt(i, lat), otDetect, otActiva, drsZonas,
    line: lineS, speed, wallL, wallR, kerbL, kerbR, nearest, box, groundY, urbano, medL, medR,
    group: new THREE.Group(), startLights: [], animated: [], startIndex: 0
  };
  buildScenery(track, Q, quality, tema, opts);
  return track;
}

// Relieve real alrededor del circuito: devuelve cota(x, z) (m sobre el punto más bajo de la pista) a partir de las dos mallas de trackData.js
function relieveReal(D) {
  if (!D?.cerca) return () => 0;
  const abrir = (g) => { const s = atob(g.h), n = s.length >> 1, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = ((s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8) << 16 >> 16) / 10; return { ...g, a, nz: n / g.nx }; };
  const A = abrir(D.cerca), B = abrir(D.lejos), c01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
  const leer = (g, x, z) => {
    const u = Math.max(0, Math.min(g.nx - 1.001, (x - g.x0) / g.st)), v = Math.max(0, Math.min(g.nz - 1.001, (z - g.z0) / g.st)), i = u | 0, j = v | 0, f = u - i, h = v - j, k = j * g.nx + i;
    return (g.a[k] * (1 - f) + g.a[k + 1] * f) * (1 - h) + (g.a[k + g.nx] * (1 - f) + g.a[k + g.nx + 1] * f) * h;
  };
  return (x, z) => {
    const m = Math.min(x - A.x0, A.x0 + (A.nx - 1) * A.st - x, z - A.z0, A.z0 + (A.nz - 1) * A.st - z), t = c01(m / 160);   // el borde de la malla fina se funde con la lejana
    return t >= 1 ? leer(A, x, z) : t <= 0 ? leer(B, x, z) : leer(A, x, z) * t + leer(B, x, z) * (1 - t);
  };
}

// =====================================================================================
// utilidades de geometría
// =====================================================================================
class Geo {
  // E: valor escalar por vértice (atributo aExtra) que se aplica a los vértices siguientes (p. ej. cercanía a la pista)
  constructor(E = 0) { this.p = []; this.uv = []; this.c = []; this.i = []; this.e = []; this.E = E; }
  v(x, y, z, u = 0, w = 0, r = 1, g = 1, b = 1) { this.p.push(x, y, z); this.uv.push(u, w); this.c.push(r, g, b); this.e.push(this.E); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  // cuadrilátero con la normal orientada hacia (nx, ny, nz)
  quadF(a, b, c, d, nx, ny, nz) {
    const P = this.p;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nx + cy * ny + cz * nz >= 0) this.i.push(a, b, c, a, c, d); else this.i.push(a, c, b, a, d, c);
  }
  get count() { return this.p.length / 3; }
  build(normals = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.useE) g.setAttribute('aExtra', new THREE.Float32BufferAttribute(this.e, 1));
    g.setIndex(this.i);
    if (normals) g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// Malla del suelo por trozos: sólo se dibuja lo que entra en cámara, en UNA llamada (multi-draw). Los triángulos se reordenan por zonas del plano
// (reparto en árbol, ≤ TROZO por hoja) y en cada pasada se unen las hojas visibles contiguas. Vale para cualquier cámara (aérea, reflejo, sombras) y
// para trazados que se cruzan: el corte es por espacio, no por distancia a lo largo de la pista. Los vértices no se copian ni se tocan.
let _t0 = null;
const TROZO = 900, _fr = new THREE.Frustum(), _pv = new THREE.Matrix4(), CON_TROZOS = new Set(['ground', 'grass', 'runoff', 'paint', 'gravel', 'road', 'kerb']);
function mallaPorTrozos(geo, mat) {
  const src = geo.index.array, P = geo.attributes.position.array, nt = src.length / 3, cx = new Float32Array(nt), cz = new Float32Array(nt), ord = new Uint32Array(nt), hojas = [];
  for (let t = 0; t < nt; t++) { ord[t] = t; const a = src[t * 3] * 3, b = src[t * 3 + 1] * 3, c = src[t * 3 + 2] * 3; cx[t] = (P[a] + P[b] + P[c]) / 3; cz[t] = (P[a + 2] + P[b + 2] + P[c + 2]) / 3; }
  const parte = (i0, i1, prof) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, sx = 0, sz = 0;
    for (let i = i0; i < i1; i++) { const t = ord[i], x = cx[t], z = cz[t]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; sx += x; sz += z; }
    if (i1 - i0 > TROZO && prof < 14) {
      const X = x1 - x0 > z1 - z0, q = X ? cx : cz, m = (X ? sx : sz) / (i1 - i0); let a = i0, b = i1 - 1;
      while (a <= b) { if (q[ord[a]] < m) a++; else { const t = ord[a]; ord[a] = ord[b]; ord[b--] = t; } }
      if (a > i0 && a < i1) { parte(i0, a, prof + 1); parte(a, i1, prof + 1); return; }
    }
    hojas.push([i0, i1]);
  };
  parte(0, nt, 0);
  const idx = new src.constructor(src.length), cajas = [];
  for (let i = 0; i < nt; i++) { const t = ord[i] * 3; idx[i * 3] = src[t]; idx[i * 3 + 1] = src[t + 1]; idx[i * 3 + 2] = src[t + 2]; }
  for (const [a, b] of hojas) { const bx = new THREE.Box3(), v = new THREE.Vector3(); for (let i = a * 3; i < b * 3; i++) { const k = idx[i] * 3; bx.expandByPoint(v.set(P[k], P[k + 1], P[k + 2])); } cajas.push(bx); }
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.BatchedMesh(hojas.length, 1, 1, mat), by = 3 * idx.BYTES_PER_ELEMENT;
  m.geometry.dispose(); m.geometry = geo; m.boundingSphere = geo.boundingSphere;
  // todas las hojas usan la matriz 0 (identidad): dos texturas mínimas compartidas por todas las mallas
  if (!_t0) { _t0 = [m._matricesTexture, m._indirectTexture]; _t0[1].image = { data: new Uint32Array(1024), width: 32, height: 32 }; _t0[0].image.data.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); for (const t of _t0) { t.needsUpdate = true; (t.userData ||= {}).shared = true; } }
  [m._matricesTexture, m._indirectTexture] = _t0;
  m.onBeforeRender = (r, sc, cam) => {
    _fr.setFromProjectionMatrix(_pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), r.coordinateSystem);
    const S = m._multiDrawStarts, C = m._multiDrawCounts; let n = 0, fin = -1;
    for (let i = 0; i < hojas.length; i++) { if (!_fr.intersectsBox(cajas[i])) continue; const [a, b] = hojas[i]; if (a === fin) C[n - 1] += (b - a) * 3; else { S[n] = a * by; C[n++] = (b - a) * 3; } fin = b; }
    m._multiDrawCount = n;
  };
  return m;
}

// caja orientada (con yaw) añadida a un Geo; uvFn opcional por cara; color común
function addBox(G, cx, cy, cz, w, h, d, yaw, col, uvs = null) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // ejes locales: x' = (c, 0, -s) (ancho), z' = (s, 0, c) (fondo)
  const P = (lx, ly, lz) => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
  const hw = w / 2, hd = d / 2;
  const faces = [
    // [normal local, 4 esquinas], orden de esquinas: abajo-izq, abajo-der, arriba-der, arriba-izq (visto desde fuera)
    ['pz', [0, 0, 1], [[-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd]], w, h],
    ['nz', [0, 0, -1], [[hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd]], w, h],
    ['px', [1, 0, 0], [[hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd]], d, h],
    ['nx', [-1, 0, 0], [[-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd]], d, h],
    ['py', [0, 1, 0], [[-hw, h, hd], [hw, h, hd], [hw, h, -hd], [-hw, h, -hd]], w, d],
    ['ny', [0, -1, 0], [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd]], w, d]
  ];
  for (const [name, n, q, fw, fh] of faces) {
    const nx = n[0] * c + n[2] * s, nz = -n[0] * s + n[2] * c, ny = n[1];
    if (name === 'ny' && !addBox.bottom) continue;
    const uv = uvs ? uvs(name, fw, fh) : null;
    if (uv === false) continue;
    const ids = q.map((p, k) => {
      const [x, y, z] = P(p[0], p[1], p[2]);
      const u = uv ? (k === 0 || k === 3 ? uv[0] : uv[2]) : 0, v = uv ? (k < 2 ? uv[1] : uv[3]) : 0;
      return G.v(x, y, z, u, v, col.r, col.g, col.b);
    });
    G.quadF(ids[0], ids[1], ids[2], ids[3], nx, ny, nz);
  }
}

function rng(seed) { return T.rng(seed); }

// =====================================================================================
// escenografía
// =====================================================================================
function buildScenery(track, Q, quality, tema, opts = {}) {
  const { def, N, pts, side, tan, half, halfAt, bank, tilt, wallL, wallR, ds, urbano, width } = track;
  const night = def.hora === 'noche';
  const dusk = def.hora === 'crepusculo';
  const suelo = tema.suelo || (urbano ? 'ciudad' : 'prado');
  const R = rng(def.id.length * 977 + def.id.charCodeAt(0));
  const circ = (a, b) => { const d = Math.abs(a - b); return Math.min(d, N - d); };
  const group = track.group;
  const C = (hex) => new THREE.Color(hex);

  // ------------------------------------------------ materiales (uno por "capa", adaptados a calidad baja/media/alta)
  // aspecto del terreno por tipo de suelo: variación macro (seco/fresco), tono lejano y siega junto a la pista
  const terrainLook = {
    prado: { macroA: [1.1, 1.04, .82], macroB: [.8, .93, .8], far: [1.03, .98, .84], stripe: 1 },
    dunas: { macroA: [1.07, 1.04, .9], macroB: [.84, .9, .8], far: [1.02, 1, .94], stripe: 0 },
    desierto: { macroA: [1.08, 1.02, .93], macroB: [.86, .84, .8], far: [1.02, .99, .95], stripe: 0 },
    ciudad: { macroA: [1.05, 1.04, 1.02], macroB: [.86, .87, .88], far: [1, 1, 1], stripe: 0 }
  }[suelo] || {};
  terrainLook.mowDir = [tan[0].x, tan[0].z];
  // identidad por circuito (sobre el sistema común): tonos del paddock, asientos de las gradas y paleta del terreno
  // según clima y vegetación del lugar real. body/canopy: volumen y marquesina de boxes; seats: asientos de gradas.
  const ID = {
    monza: { body: '#d8cfbf', canopy: '#e8e2d6', seats: ['#8c1c22', '#9a2329', '#3a3d44'], look: { macroA: [1.12, 1.04, .8], far: [1.05, .99, .82] } },
    montecarlo: { body: '#e6dccb', canopy: '#f0ece4', seats: ['#8c1c22', '#f0eee8', '#2c3e66'] },
    silverstone: { body: '#c9cdd3', canopy: '#eef0f2', seats: ['#1f3f7a', '#2c4a7a', '#3a3d44'], look: { macroA: [1.02, 1.03, .9], macroB: [.78, .92, .82], far: [.98, 1, .94] } },
    spa: { body: '#b9bcbf', canopy: '#d4d6d8', seats: ['#b8862b', '#3a3d44', '#2d5a3c'], look: { macroA: [1, 1.02, .9], macroB: [.72, .86, .76], far: [.94, .98, .92] } },
    suzuka: { body: '#e4e6e8', canopy: '#f2f3f4', seats: ['#a31f2c', '#2c4a7a', '#e8e8ea'], look: { macroB: [.8, .92, .78] } },
    interlagos: { body: '#d4d0c4', canopy: '#e6e2d8', seats: ['#1d6b3a', '#d8b52a', '#2c4a7a'], look: { macroA: [1.1, 1.0, .78], macroB: [.78, .92, .72], far: [1.04, .97, .82] } },
    marinabay: { body: '#9aa3ad', canopy: '#c9d1d9', seats: ['#a31f2c', '#3a3d44', '#e8e8ea'] },
    sakhir: { body: '#d9c7a1', canopy: '#efe6d2', seats: ['#a31f2c', '#e8e8ea', '#b8862b'] },
    albertpark: { body: '#cfd3d6', canopy: '#e9ebec', seats: ['#1d5a8a', '#2d5a3c', '#d8b52a'], look: { macroA: [1.14, 1.05, .8], macroB: [.84, .9, .76], far: [1.07, 1.0, .82] } },
    montreal: { body: '#c4c8cd', canopy: '#e4e6e9', seats: ['#a31f2c', '#e8e8ea', '#3a3d44'] },
    zandvoort: { body: '#d0d3d6', canopy: '#f0f0ee', seats: ['#e06a10', '#e06a10', '#3a3d44'] },
    yasmarina: { body: '#c8d0d8', canopy: '#e6ebf0', seats: ['#2c4a7a', '#e8e8ea', '#3a3d44'] },
    imola: { body: '#d9d5cb', canopy: '#eceae4', seats: ['#2f7a55', '#a31f2c', '#3a3d44'], look: { macroA: [1.12, 1.03, .78], macroB: [.8, .9, .72], far: [1.04, .98, .82] } }
  }[def.id] || {};
  if (ID.look) Object.assign(terrainLook, ID.look);
  const idC = (hex, fb) => C(hex || fb);
  const lam = (o) => new THREE.MeshLambertMaterial(o);
  const pbrTrack = quality !== 'baja';
  // KIT: mundo 3D de Blender (world_kit/world_trees) con superficies horneadas. Sin él (o en el laboratorio de entorno) se usa la versión procedural.
  const KIT = !opts.lab && worldReady();
  const roadPBR = pbrTrack && !KIT ? T.simAsphaltPBR(def.width || 13) : null;
  // con el kit no se pintan los lienzos de la versión procedural, que nunca llegaban a verse
  const M = KIT ? { ground: 0, road: 0, kerb: 0, runoff: 0, paint: 0, gravel: 0, grass: 0, struct: lam({ vertexColors: true }), lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .96, .88).multiplyScalar(night ? 5 : 3) }) } : {
    ground: A.patchTerrain(lam({ map: T.simGround(suelo === 'ciudad' ? 'ciudad' : suelo), vertexColors: true }), terrainLook),
    road: pbrTrack
      ? new THREE.MeshStandardMaterial({
          map: roadPBR.map,
          roughnessMap: roadPBR.roughnessMap,
          normalMap: roadPBR.normalMap,
          normalScale: new THREE.Vector2((quality === 'alta' || quality === 'ultra') ? 0.72 : 0.52, (quality === 'alta' || quality === 'ultra') ? 0.72 : 0.52),
          vertexColors: true,
          roughness: 1.0,
          metalness: 0.04
        })
      : new THREE.MeshStandardMaterial({ map: T.simAsphalt(def.width || 13), vertexColors: true, roughness: .86, metalness: 0 }),
    kerb: pbrTrack
      ? new THREE.MeshStandardMaterial({
          map: T.simKerb(...(tema.kerb || ['#c8102e', '#f2f2ee'])),
          normalMap: T.simKerbNormal(),
          normalScale: new THREE.Vector2(0.78, 0.78),
          roughness: 0.74,
          metalness: 0.02,
          vertexColors: true,
          polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2
        })
      : lam({ map: T.simKerb(...(tema.kerb || ['#c8102e', '#f2f2ee'])), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    runoff: lam({ map: T.simRunoff(), vertexColors: true }),
    paint: lam({ map: T.simRunoffPaint(), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    gravel: lam({ map: T.simGravel(), vertexColors: true }),
    grass: A.patchTerrain(lam({ map: T.simGround(suelo === 'ciudad' ? 'prado' : suelo), vertexColors: true }), terrainLook),
    edge: lam({ map: A.edgeAtlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 }),
    pit: lam({ map: A.pitAtlas(night).map, vertexColors: true, emissiveMap: A.pitAtlas(night).emissive, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: night ? 1.15 : dusk ? .7 : .35 }),
    barrier: lam({ map: T.simBarrier(), vertexColors: true }),
    fence: lam({ map: T.simFence(), alphaTest: .5, side: THREE.DoubleSide, transparent: false }),
    struct: lam({ vertexColors: true }),
    atlas: lam({ map: T.simAtlas(night || dusk), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    facade: lam({ map: T.simFacade(false, tema.fachada || (def.id === 'montecarlo' ? 'med' : tema.rascacielos ? 'cristal' : 'moderno')), vertexColors: true }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .96, .88).multiplyScalar(night ? 5 : 3) })
  };
  if (!KIT && (night || dusk)) { M.facade.emissiveMap = T.simFacade(true, tema.fachada || (def.id === 'montecarlo' ? 'med' : tema.rascacielos ? 'cristal' : 'moderno')); M.facade.emissive = new THREE.Color(1, 1, 1); M.facade.emissiveIntensity = night ? 1.1 : .55; }
  if (!KIT) M.road.userData.ownEnv = pbrTrack ? .58 : .35;
  if (pbrTrack && !KIT) M.kerb.userData.ownEnv = .38;
  if (KIT) {
    const hqS = quality !== 'baja', sr = suelo === 'desierto' ? 'arena' : 'hierba', L = terrainLook;
    const tintG = { prado: [1, 1, 1], dunas: [1.22, 1.08, .92], desierto: [1, 1, 1], ciudad: [1, 1, 1] }[suelo];
    M.ground = groundMaterial(suelo === 'ciudad' ? 'asfalto' : sr, { hq: hqS, tint: suelo === 'ciudad' ? [1.35, 1.33, 1.28] : tintG, macroA: L.macroA, macroB: L.macroB, mowDir: L.mowDir, mow: 0, key: 'T' });
    M.grass = groundMaterial(sr, { hq: hqS, tint: tintG, macroA: L.macroA, macroB: L.macroB, mow: L.stripe ? 1 : 0, mowDir: L.mowDir, key: 'G' });
    const FA = ficha(def.id)?.asf, gr = FA?.grava || (suelo === 'desierto' ? [1.1, 1, .85] : [1, 1, 1]), tr = (superficie(def.id)?.tono || FA?.tono || [1, 1, 1]).map(v => .4 + .6 * v);   // ficha: tono de la grava y del asfalto exterior
    M.gravel = groundMaterial('grava', { hq: hqS, tint: gr, macroA: [1.05, 1.03, 1], macroB: [.92, .92, .93] });
    M.runoff = groundMaterial('asfalto', { hq: hqS, tint: [1.12 * tr[0], 1.11 * tr[1], 1.09 * tr[2]], macroA: [1.08, 1.07, 1.05], macroB: [.86, .87, .88], key: 'R' });
    M.road = roadMaterial({ width, hq: hqS, asf: ficha(def.id)?.asf, sup: superficie(def.id) }); M.kerb = kerbMaterial(...(tema.kerb || ['#c8102e', '#f2f2ee']), hqS, /* ficha */ ficha(def.id)?.piano, superficie(def.id)?.cola); M.paint = paintMaterial(hqS); M.kpaint = paintMaterial(hqS);
  }
  const G = {}; for (const k of [...Object.keys(M), 'edge', 'pit', 'barrier', 'fence', 'atlas', 'facade']) G[k] ||= new Geo();
  if (KIT) for (const k of ['runoff', 'gravel']) G[k].useE = true;
  G.ground.useE = G.grass.useE = true; if (KIT) G.road.useE = true; G.grass.E = 1;

  // ------------------------------------------------ datos auxiliares
  const wallMax = (i) => Math.max(wallL[i], wallR[i]);
  const P = (i, lat, dy = 0) => { const p = pts[i], s = side[i]; return [p.x + s.x * lat, p.y + dy + tilt(i, lat), p.z + s.z * lat]; };
  const ymin = track.box.min.y;
  // [envLab] solo en el modo de pruebas de entorno (?envlab=1): metadatos para las capas experimentales.
  // Sin el indicador, LAB es null y la construcción es idéntica a la original.
  const LAB = opts.lab ? { M, lamps: [], stands: [], Q, quality, night, dusk, suelo } : null;
  if (LAB) track.lab = LAB;
  // láminas de agua: círculo deformado [x, z, r] o polígono { poli: [[x, z], ...] }; orilla irregular con ruido
  const aguas = (tema.agua || []).map((a, k) => {
    const ph = [k * 1.7 + .3, k * 2.9 + 1.1, k * .7 + 2.3];
    if (Array.isArray(a)) return { x: a[0], z: a[1], r: a[2], ph, x0: a[0] - a[2] * 1.3, x1: a[0] + a[2] * 1.3, z0: a[1] - a[2] * 1.3, z1: a[1] + a[2] * 1.3 };
    const pl = a.poli; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of pl) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return { poli: pl, ph, x: (x0 + x1) / 2, z: (z0 + z1) / 2, x0, x1, z0, z1 };
  });
  const shoreN = (x, z, ph) => 9 * Math.sin(x * .011 + z * .006 + ph[0]) + 5 * Math.sin(x * -.023 + z * .029 + ph[1]) + 2.5 * Math.sin(x * .061 - z * .047 + ph[2]);
  // distancia con signo a la orilla (negativa dentro del agua)
  const waterD = (x, z) => {
    let best = 1e9;
    for (const a of aguas) {
      if (x < a.x0 - 300 || x > a.x1 + 300 || z < a.z0 - 300 || z > a.z1 + 300) continue;
      let d;
      if (a.poli) {
        const pl = a.poli; let dm = 1e18, inside = false;
        for (let i = 0, j = pl.length - 1; i < pl.length; j = i++) {
          const [xi, zi] = pl[i], [xj, zj] = pl[j];
          const ex = xj - xi, ez = zj - zi, t = Math.max(0, Math.min(1, ((x - xi) * ex + (z - zi) * ez) / (ex * ex + ez * ez)));
          const dx = x - xi - ex * t, dz = z - zi - ez * t; dm = Math.min(dm, dx * dx + dz * dz);
          if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
        }
        d = (inside ? -1 : 1) * Math.sqrt(dm);
      } else {
        const th = Math.atan2(z - a.z, x - a.x);
        const rr = a.r * (1 + .16 * Math.sin(3 * th + a.ph[0]) + .08 * Math.sin(5 * th + a.ph[1]) + .04 * Math.sin(9 * th + a.ph[2]));
        d = Math.hypot(x - a.x, z - a.z) - rr;
      }
      best = Math.min(best, d + shoreN(x, z, a.ph));
    }
    return best;
  };
  const waterLevel = ymin - 1.4;
  // oscurecer dentro del túnel
  const dark = new Float32Array(N).fill(1);
  if (tema.tunel) {
    const [f0, f1] = tema.tunel;
    for (let i = 0; i < N; i++) { const f = i / N; if (f > f0 && f < f1) dark[i] = .28 + .72 * (1 - Math.min(smoothstep(f0, f0 + .01, f), smoothstep(f1, f1 - .01, f))); }
  }
  // tramos con otra parte del trazado por debajo (puente de Suzuka): sin talud
  // sólo cruces de verdad (el eje de otro tramo pasa justo por debajo): una cuesta fuerte o una horquilla en ladera no cuentan
  const underpass = new Uint8Array(N), cruces = [];
  for (let i = 0; i < N; i++) { const nn = track.nearest(pts[i].x, pts[i].z, 1, pts[i].y - 8, 4.5); if (nn.i >= 0 && nn.d < 3 && circ(nn.i, i) * ds > 200) cruces.push(i); }
  track.cruces = cruces;
  if (cruces.length) for (let i = 0; i < N; i++) {
    if (!cruces.some(c => circ(c, i) * ds < 60)) continue;
    const nn = track.nearest(pts[i].x, pts[i].z, 2, pts[i].y - 8, 4.5);
    if (nn.i >= 0 && nn.d < 34 && circ(nn.i, i) * ds > 200) underpass[i] = 1;
  }

  // recta principal (boxes y grada principal)
  let a0 = 0, b0 = 0;
  while (a0 < 120 && Math.abs(track.curv[(N - a0 - 1) % N]) < .003) a0++;
  while (b0 < 160 && Math.abs(track.curv[(b0 + 1) % N]) < .003) b0++;
  // lado de boxes: el que tenga más espacio libre
  let freeL = 0, freeR = 0;
  for (let k = -a0; k <= b0; k += 4) { const i = (k + N) % N; freeL += wallL[i]; freeR += wallR[i]; }
  const pitSide = freeR >= freeL ? 1 : -1;
  const pitA = -Math.min(a0, 90), pitB = Math.min(b0, 120);
  // en el lado de boxes, el muro es el muro de boxes (cerca de la pista)
  const pitWall = half + 2.6;
  const pitW = pitSide > 0 ? wallR : wallL;
  const pitIdx = [], pz = KIT ? planPit(track, urbano) : null;
  if (KIT) { /* boxes del kit: planPit ya ha abierto el muro */ }
  else for (let k = pitA; k <= pitB; k++) {
    const i = (k + N) % N;
    const t = Math.min(1, Math.min(k - pitA, pitB - k) / 15);
    pitW[i] = pitW[i] + (pitWall - pitW[i]) * t;
    pitIdx.push(i);
  }

  // ------------------------------------------------ zonas ocupadas (para no plantar árboles/edificios encima)
  const occ = [];
  const freeAt = (x, z, rad) => {
    const nn = track.nearest(x, z, Math.ceil((rad + 60) / 25));
    if (nn.i >= 0 && nn.d < wallMax(nn.i) + rad + 4) return false;
    for (const o of occ) if (Math.hypot(o.x - x, o.z - z) < o.r + rad) return false;
    return true;
  };
  const inWater = (x, z, m = 0) => aguas.length > 0 && waterD(x, z) < m;
  if (LAB) Object.assign(LAB, { aguas, waterD, waterLevel, inWater, freeAt, occ, pitSide, pitA, pitB, pitWall, pitIdx });

  // ================================================= TERRENO
  const cx = (track.box.min.x + track.box.max.x) / 2, cz = (track.box.min.z + track.box.max.z) / 2;
  const inner = Math.max(track.box.max.x - track.box.min.x, track.box.max.z - track.box.min.z) / 2 + 700;
  const outer = 7000;
  const GR = Q.terrain;
  const innerFrac = .86;
  const coord = (k) => { // k ∈ [0, GR] → desplazamiento
    const u = k / GR * 2 - 1, a = Math.abs(u);
    const d = a < innerFrac ? a / innerFrac * inner : inner + (a - innerFrac) / (1 - innerFrac) * (outer - inner);
    return Math.sign(u) * d;
  };
  const gx = new Float32Array(GR + 1), gz = new Float32Array(GR + 1);
  for (let k = 0; k <= GR; k++) { gx[k] = cx + coord(k); gz[k] = cz + coord(k); }
  const NV = (GR + 1) * (GR + 1), TALUD = 46;
  const H = new Float32Array(NV), dN = new Float32Array(NV).fill(1e9), iN = new Int32Array(NV).fill(-1);
  // semillas: vértices alrededor de cada punto de la pista
  const findK = (arr, v) => { let lo = 0, hi = GR; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; };
  for (let i = 0; i < N; i += 1) {
    const kx = findK(gx, pts[i].x), kz = findK(gz, pts[i].z);
    for (let a = -1; a <= 2; a++) for (let b = -1; b <= 2; b++) {
      const x = kx + a, z = kz + b; if (x < 0 || z < 0 || x > GR || z > GR) continue;
      const v = z * (GR + 1) + x, d = Math.hypot(gx[x] - pts[i].x, gz[z] - pts[i].z);
      if (d < dN[v]) { dN[v] = d; iN[v] = i; }
    }
  }
  // propagación del punto más cercano (dos barridos)
  const tryN = (v, x, z, w) => { const j = iN[w]; if (j < 0) return; const d = Math.hypot(gx[x] - pts[j].x, gz[z] - pts[j].z); if (d < dN[v]) { dN[v] = d; iN[v] = j; } };
  for (let it = 0; it < 2; it++) {
    for (let z = 0; z <= GR; z++) for (let x = 0; x <= GR; x++) {
      const v = z * (GR + 1) + x;
      if (x > 0) tryN(v, x, z, v - 1);
      if (z > 0) { tryN(v, x, z, v - GR - 1); if (x > 0) tryN(v, x, z, v - GR - 2); if (x < GR) tryN(v, x, z, v - GR); }
    }
    for (let z = GR; z >= 0; z--) for (let x = GR; x >= 0; x--) {
      const v = z * (GR + 1) + x;
      if (x < GR) tryN(v, x, z, v + 1);
      if (z < GR) { tryN(v, x, z, v + GR + 1); if (x < GR) tryN(v, x, z, v + GR + 2); if (x > 0) tryN(v, x, z, v + GR); }
    }
  }
  let ymean = 0; for (const p of pts) ymean += p.y; ymean /= N;
  const colina = tema.colina ?? (suelo === 'desierto' ? .4 : suelo === 'ciudad' ? .2 : .6);
  // relieve real del entorno (modelos digitales del terreno, trackData.js): malla cercana (40 m) y lejana (500 m)
  const dem = relieveReal(def.points.relieve);
  // cota objetivo del suelo a d metros del eje junto al punto j: la pista cerca del muro y el terreno real al alejarse
  const lado = (j, X, Z) => { const p = pts[j], s = side[j]; return (X - p.x) * s.x + (Z - p.z) * s.z; };
  const suelo0 = (X, Z, j, d) => {
    const w = wallMax(j), ye = pts[j].y + tilt(j, lado(j, X, Z)) - .45;
    let h = ye + (dem(X, Z) - ye) * smoothstep(w + 3, w + 42, d);
    if (aguas.length || tema.cotaAgua) h = Math.max(h, waterLevel + 1.2);   // sin charcos sueltos en las vaguadas: el agua solo donde se define
    return h;
  };
  track.demAt = dem;
  for (let z = 0; z <= GR; z++) for (let x = 0; x <= GR; x++) {
    const v = z * (GR + 1) + x, X = gx[x], Z = gz[z], j = iN[v], d = dN[v];
    let h = j >= 0 ? suelo0(X, Z, j, d) : dem(X, Z); if (tema.cotaAgua) h = Math.max(h, waterLevel + 1.2);
    if (aguas.length) {
      const wd = waterD(X, Z), wm = j >= 0 ? wallMax(j) : 20;
      if (wd < 60) h += (waterLevel - 3.5 - h) * smoothstep(40, -25, wd) * smoothstep(wm + 4, wm + 30, d);
    }
    H[v] = h;
  }
  // entre dos tramos a distinta altura el terreno baja en ladera, no en escalón: se relajan solo las pendientes imposibles
  { const W1 = GR + 1, lib = []; for (let z = 1; z < GR; z++) for (let x = 1; x < GR; x++) { const v = z * W1 + x, j = iN[v]; if (j >= 0 && dN[v] < 170 && dN[v] > wallMax(j) + 6) lib.push(v); }
    for (let it = 0; it < 28; it++) for (const v of lib) { const a = H[v - 1], b = H[v + 1], c = H[v - W1], e = H[v + W1], h = H[v], m = (a + b + c + e) / 4; if (Math.max(Math.abs(a - h), Math.abs(b - h), Math.abs(c - h), Math.abs(e - h)) > 5.5) H[v] = h + (m - h) * .6; } }
  // pasillo de la pista: el terreno nunca por encima del asfalto
  // Se abre una celda completa de la malla: lo que suba o baje de verdad junto al muro lo dibuja el talud (más fino).
  const celda = gx[(GR >> 1) + 1] - gx[GR >> 1];
  for (let i = 0; i < N; i++) {
    const rad = Math.max(wallL[i], wallR[i]) + Math.max(9, celda * 1.45);
    const k0 = findK(gx, pts[i].x - rad), k1 = findK(gx, pts[i].x + rad) + 1;
    const m0 = findK(gz, pts[i].z - rad), m1 = findK(gz, pts[i].z + rad) + 1;
    const yl = pts[i].y - Math.abs(bank[i]) * (halfAt[i] + 1.7) - .45;
    for (let z = m0; z <= Math.min(GR, m1); z++) for (let x = k0; x <= Math.min(GR, k1); x++) {
      const v = z * (GR + 1) + x;
      const d = Math.hypot(gx[x] - pts[i].x, gz[z] - pts[i].z);
      if (d < rad && H[v] > yl) { H[v] = yl; }
    }
  }
  track.heightAt = (x, z) => {
    if (x <= gx[0] || x >= gx[GR] || z <= gz[0] || z >= gz[GR]) return ymean;
    const kx = findK(gx, x), kz = findK(gz, z);
    const fx = (x - gx[kx]) / (gx[kx + 1] - gx[kx]), fz = (z - gz[kz]) / (gz[kz + 1] - gz[kz]);
    const v = kz * (GR + 1) + kx;
    const h = (H[v] * (1 - fx) + H[v + 1] * fx) * (1 - fz) + (H[v + GR + 1] * (1 - fx) + H[v + GR + 2] * fx) * fz;
    // junto a la pista manda el talud (franja fina detrás del muro), que puede ir por encima de la malla
    const nn = track.nearest(x, z, 3); if (nn.i < 0 || nn.d > wallMax(nn.i) + TALUD || nn.d < wallMax(nn.i)) return h;
    const s = lado(nn.i, x, z) > 0 ? 1 : -1; if ((s > 0 ? track.medR : track.medL)[nn.i] < (s > 0 ? wallR : wallL)[nn.i] + TALUD * 2) return h;
    return Math.max(h, suelo0(x, z, nn.i, nn.d));
  };
  track.landRect = { x0: gx[0], x1: gx[GR], z0: gz[0], z1: gz[GR] };
  if (LAB) Object.assign(LAB, { cx, cz, inner, outer, ymean, colina });
  {
    const T0 = G.ground, tint = rng(5);
    const base = T0.count;
    for (let z = 0; z <= GR; z++) for (let x = 0; x <= GR; x++) {
      const v = z * (GR + 1) + x, X = gx[x], Z = gz[z];
      const n = .9 + .08 * Math.sin(X * .013 + Z * .007) + .05 * Math.sin(X * .051 - Z * .043) + (tint() - .5) * .04;
      // parcelas: tonos más secos / más oscuros a escala de cientos de metros
      const pz = Math.sin(X * .0042 + Math.sin(Z * .0031) * 2) * Math.cos(Z * .0037 - Math.sin(X * .0023) * 1.5);
      const dry = suelo === 'prado' ? Math.max(0, pz) * .35 : 0, shade = suelo === 'prado' ? Math.max(0, -pz) * .18 : pz * .06;
      const wet = H[v] < waterLevel + .6 ? .8 : 1;
      const r0 = n * (1 + dry * .9 - shade) * wet, g0 = n * (1 + dry * .25 - shade) * wet, b0 = n * (.96 - dry * .1 - shade) * wet;
      T0.E = 1 - smoothstep(30, 190, dN[v]);
      if (KIT) { const nl = night ? .1 + .9 * Math.exp(-Math.max(0, dN[v] - 16) / 26) : 1, w2 = .94 + .12 * (n - .9) + (wet - 1); T0.v(X, H[v], Z, 0, 0, w2 * nl, w2 * nl, w2 * nl); continue; }
      T0.v(X, H[v], Z, X / 16, Z / 16, r0, g0, b0);
    }
    for (let z = 0; z < GR; z++) for (let x = 0; x < GR; x++) {
      const v = base + z * (GR + 1) + x;
      T0.quadF(v, v + 1, v + GR + 2, v + GR + 1, 0, 1, 0);
    }
  }

  // ================================================= CINTAS A LO LARGO DE LA PISTA
  // cols: lista de laterales crecientes; yFn(i, lat) → dy; uvFn(i, lat, k) → [u, v]; colFn(i, lat) → número
  function ribbon(Gx, i0, i1, cols, { dy = () => 0, uv, col = () => 1 }) {
    let prev = null;
    for (let j = i0; j <= i1; j++) {
      const i = ((j % N) + N) % N;
      const row = [];
      const lats = cols(i, j);
      for (let k = 0; k < lats.length; k++) {
        const lat = lats[k];
        const [x, y, z] = P(i, lat, dy(i, lat, k));
        const [u, v] = uv(i, lat, k, j);
        const c = col(i, lat, k);
        if (c.length) { row.push(Gx.v(x, y, z, u, v, c[0] * dark[i], c[1], c[2])); continue; }
        row.push(Gx.v(x, y, z, u, v, c * dark[i], c * dark[i], c * dark[i]));
      }
      if (prev) for (let k = 0; k < row.length - 1; k++) Gx.quadF(prev[k], prev[k + 1], row[k + 1], row[k], 0, 1, 0);
      prev = row;
    }
  }
  const dAt = (i, j) => (j !== undefined ? j : i) * ds;

  // luz de los focos sobre el asfalto: uniforme, con un leve charco bajo cada foco (misma separación que en worldBuilder)
  const conMapa = !!luzDe(def.id);
  const lampGap = Math.round((urbano ? 30 : quality === 'baja' ? 58 : 48) / ds), poolAt = (i, lat) => { if (conMapa) return 1; const k = (i - Math.round(lampGap / 2)) / lampGap, r = Math.round(k), e = (k - r) * 2, s = r % 2 ? 1 : -1; return .66 + .62 * Math.exp(-e * e * 3.2) * (.72 + .28 * s * lat / halfAt[i]); };
  // ---- asfalto (con goma en la trazada)
  {
    const nc = Q.roadCols || 8;
    // frenada: zonas donde la velocidad de referencia cae → goma y marcas de bloqueo en las roderas
    const brk = new Float32Array(N);
    for (let i = 0; i < N; i++) brk[i] = THREE.MathUtils.clamp((track.speed[i] - track.speed[(i + 25) % N]) / 18, 0, 1);
    let brkS = brk;
    for (let pass = 0; pass < 2; pass++) { const o = new Float32Array(N); for (let i = 0; i < N; i++) { let t = 0; for (let k = -6; k <= 6; k++) t += brkS[(i + k + N) % N]; o[i] = t / 13; } brkS = o; }
    ribbon(G.road, 0, N, (i) => { const a = []; const h = halfAt[i]; for (let k = 0; k <= nc; k++) a.push(-h + 2 * h * k / nc); return a; }, {
      dy: (i, lat) => 0.02 + .07 * (1 - (lat / halfAt[i]) ** 2),
      uv: KIT ? (i, lat, k, j) => [lat, dAt(i, j)] : (i, lat, k, j) => [k / nc, dAt(i, j) / 16],
      col: KIT ? (i, lat) => { G.road.E = halfAt[i]; return [night ? poolAt(i, lat) : 1, Math.min(1, brkS[i] * 1.5), .5 + .5 * track.line[i] / halfAt[i]]; } : (i, lat) => {
        const dl = lat - track.line[i], dd = i * ds;
        const patch = 1 + .05 * Math.sin(dd * .011 + 1.3) * Math.sin(dd * .0041) + .03 * Math.sin(dd * .053 + lat * .4);
        const rubber = .17 * Math.exp(-dl * dl / 5) + .1 * Math.exp(-dl * dl / 1.2);
        const skid = brkS[i] * .2 * (Math.exp(-((dl - .85) ** 2) / .3) + Math.exp(-((dl + .85) ** 2) / .3)) * (.6 + .4 * Math.sin(dd * .9 + lat));
        return patch * (1 - rubber - skid) + .05 * Math.abs(lat / halfAt[i]);
      }
    });
  }
  // ---- pianos (tramos marcados por la física)
  const runs = (flags) => {
    const out = []; let start = -1;
    for (let j = 0; j <= N; j++) {
      const on = j < N && flags[j];
      if (on && start < 0) start = j;
      if (!on && start >= 0) { out.push([start, j - 1]); start = -1; }
    }
    if (out.length > 1 && out[0][0] === 0 && out[out.length - 1][1] === N - 1) { const l = out.pop(); out[0][0] = l[0] - N; }
    return out;
  };
  const KW = 1.55, PAINTC = (() => { const c = C(tema.franja || { spa: '#8d1b22', monza: '#1f6b3f', suzuka: '#b9b9b4', interlagos: '#c9a81c', sakhir: '#8d1b22', yasmarina: '#1d5f9c', zandvoort: '#c85a10', silverstone: '#1f3f7a', imola: '#138060' }[def.id] || '#2a6b45'); return [c.r, c.g, c.b]; })();
  for (const s of [-1, 1]) {
    for (const [i0, i1] of runs(s > 0 ? track.kerbR : track.kerbL)) {
      if (KIT) { // piano 3D: rampa, corona y caída trasera; se hunde en los extremos
        let kk = 0; for (let j = i0; j <= i1; j++) kk += track.curv[((j % N) + N) % N]; const ext = kk * s < 0 ? 1 : 0;   // ficha: juego de color exterior/interior
        const K0 = [-.1, .04, .75, 1.25, 1.5, 1.62], H0 = [.015, .03, .062, .085, .07, -.03], L0 = i1 + 1 - i0;
        ribbon(G.kerb, i0, i1 + 1, (i) => s > 0 ? K0.map(v => halfAt[i] + v) : K0.map(v => -halfAt[i] - v).reverse(), {
          dy: (i, lat, k) => { const q = s > 0 ? k : 5 - k; let e = ((i - i0) % N + N) % N; e = Math.min(e, L0 - e); return .012 + (H0[q] - .012) * Math.min(1, .25 + e / 4); },
          uv: (i, lat, k, j) => { const q = s > 0 ? k : 5 - k; return [(K0[q] + .1) / 1.72, dAt(i, j)]; }, col: () => [1, ext, 0] });
        continue;
      }
      ribbon(G.kerb, i0, i1 + 1, (i) => { const h = halfAt[i]; return s > 0 ? [h - .12, h + .6, h + KW] : [-h - KW, -h - .6, -h + .12]; }, {
        dy: (i, lat, k) => [.035, .07, .05][s > 0 ? k : 2 - k],
        uv: (i, lat, k, j) => [s > 0 ? k / 2 : 1 - k / 2, dAt(i, j) / 2.4],
        col: () => 1
      });
    }
  }
  // ---- arcenes: franja de asfalto (o acera en ciudad), zona exterior (hierba / grava / escapatoria)
  const escStyle = tema.escapatoria || (['monza', 'suzuka', 'zandvoort', 'interlagos', 'spa', 'imola'].includes(def.id) ? 'grava' : 'asfalto');
  const esc = LAB ? null : escapatorias(track); track.esc = esc; track.dark = dark; if (esc && !urbano) track.apronG = 3.2;
  if (esc) for (const k of ['L', 'R']) { track['esc' + k + 'a'] = esc[k].a; track['esc' + k + 'b'] = esc[k].b; for (let q = 0; q < 3; q++) track['esc' + k + q] = esc[k].t[q]; }   // la física las lee sueltas   // ficha: perfil real de escapatorias por estación
  const apron = urbano && !esc ? 0 : esc ? 2.1 : 3.2;
  track.apron = apron;
  if (LAB) LAB.escStyle = escStyle;
  for (const s of [-1, 1]) {
    const W = pz && pz.side === s ? pz.vis : s > 0 ? wallR : wallL;
    const type = new Uint8Array(N); // 0 hierba, 1 grava, 2 asfalto
    for (let i = 0; i < N; i++) {
      const outside = (track.curv[i] * s < 0) || Math.abs(track.curv[i]) < .002;
      const k = Math.abs(smoothKAt(i));
      if (urbano) type[i] = 2;
      else if (k > .006 && track.curv[(i + 10) % N] * s <= 0) type[i] = escStyle === 'grava' && k > .009 ? 1 : 2;
      else type[i] = 0;
      void outside;
    }
    // ampliar zonas (frenadas y salidas)
    const t2 = type.slice();
    for (let i = 0; i < N; i++) if (type[i]) for (let d = -25; d <= 12; d++) { const j = (i + d + N) % N; if (t2[j] < type[i]) t2[j] = type[i]; }
    if (s === pitSide) for (const i of pitIdx) t2[i] = 0;
    if (pz && s === pz.side) for (let i = 0; i < N; i++) if (pz.zone[i]) t2[i] = 2;
    if (s > 0) track.surfR = t2; else track.surfL = t2;
    const mid = (i) => Math.min(W[i] - .3, halfAt[i] + apron);
    if (esc) { // ficha: tres franjas por estación (asfalto/arcén · intermedia · hasta la barrera) con el tipo real de superficie
      const e = s > 0 ? esc.R : esc.L, wM = (i) => W[i] + .1 - halfAt[i], AR = colorDe('arena').map(v => v / .125), GRD = suelo === 'ciudad' ? 2 : 0;
      for (let i = 0; i < N; i++) {
        if (pz && s === pz.side && pz.zone[i]) for (let q = 0; q < 3; q++) e.t[q][i] = 2; else if (s === pitSide && pitIdx.includes(i)) { e.t[1][i] = e.t[2][i] = GRD; }
        const m = [e.t[1][i] % 4, e.t[2][i] % 4], cerca = e.a[i] < 4; t2[i] = m.includes(1) ? (cerca ? 1 : 2) : m[0] === 0 && m[1] === 0 ? 0 : m[1] === 0 && e.b[i] < 6 ? 0 : 2;
      }
      const lim = [() => 0, (i) => Math.min(wM(i), e.a[i]), (i) => Math.min(wM(i), Math.max(e.a[i], e.b[i])), wM], Gs = [G.grass, G.gravel, G.runoff, G.runoff, G.grass], VERDE = [.3, .5, .26];
      // m hasta el borde exterior del asfalto si allí empieza hierba/tierra (100 − m) o grava (200 − m); 0 = sin borde
      const orilla = (i, q, d) => { for (let n = q + 1; n < 3; n++) { if (lim[n + 1](i) - lim[n](i) < .06) continue; const t = e.t[n][i]; return t === 1 ? Math.max(100.6, 200 - d) : t === 0 || t === 4 ? Math.max(0, 100 - d) : 0; } return 0; };
      for (let q = 0; q < 3; q++) for (let tp = 0; tp < 5; tp++) {
        const Gx = Gs[tp], fl = new Uint8Array(N); let hay = 0; for (let i = 0; i < N; i++) if (e.t[q][i] === tp && Math.max(lim[q + 1](i) - lim[q](i), lim[q + 1]((i + 1) % N) - lim[q]((i + 1) % N)) > .06) { fl[i] = 1; hay = 1; }
        if (hay) for (const [i0, i1] of runs(fl)) ribbon(Gx, i0, i1 + 1, (i) => { const a = halfAt[i] + lim[q](i), b = halfAt[i] + lim[q + 1](i), w = b - a, c = tp % 4 > 1 ? [a, b] : [a, a + Math.min(1.1, w * .3), b - Math.min(1.4, w * .3), b]; return s > 0 ? c : c.map(v => -v).reverse(); }, {
          dy: (i, lat, k) => tp === 1 && (k === 1 || k === 2) ? -.02 : tp % 4 > 1 ? (urbano && !q ? .045 : .035) : .025, uv: (i, lat) => { const [x, , z] = P(i, lat); return KIT ? [0, 0] : [x / 8, z / 8]; },
          col: (i, lat, k) => { Gx.E = tp === 0 ? (k === 0 || k === 3 ? 2 : 1) : tp === 4 ? 1 : tp === 2 ? orilla(i, q, (s > 0 ? k : 1 - k) ? 0 : lim[q + 1](i) - lim[q](i)) : 0; return tp === 3 ? AR : tp === 4 ? VERDE : 1; } });
      }
      pintarEscapatorias(track, { G: G.paint, P, W: (i) => W[i], halfAt, kw: KW - .02, libre: (j) => !(pz && pz.side === s && pz.zone[j % N]) && !(s === pitSide && pitIdx.includes(j % N)), lado: s });
    } else
    // franja interior (asfalto o acera)
    if (urbano) {
      ribbon(G.runoff, 0, N, (i) => s > 0 ? [halfAt[i], W[i]] : [-W[i], -halfAt[i]], { dy: () => .1, uv: (i, lat, k, j) => { const [x, , z] = P(i, lat); return [x / 8, z / 8]; } });
    } else {
      ribbon(G.runoff, 0, N, (i) => s > 0 ? [halfAt[i], mid(i)] : [-mid(i), -halfAt[i]], { dy: () => .04, uv: (i, lat) => { const [x, , z] = P(i, lat); return [x / 8, z / 8]; } });
      for (const [tp, Gx] of [[0, G.grass], [1, G.gravel], [2, G.runoff]]) {
        const fl = new Uint8Array(N); for (let i = 0; i < N; i++) fl[i] = t2[i] === tp;
        for (const [i0, i1] of runs(fl)) {
          if (KIT) { // cuatro bandas: borde pisado, centro y pie de barrera (aExtra > 1 = tierra)
            const cols = (i) => { const a = mid(i), b = W[i] + .1, w = b - a, q = [a, a + Math.min(1.1, w * .3), b - Math.min(1.4, w * .3), b]; return s > 0 ? q : q.map(v => -v).reverse(); };
            ribbon(Gx, i0, i1 + 1, cols, { dy: (i, lat, k) => tp === 1 && (k === 1 || k === 2) ? -.02 : .025, uv: () => [0, 0], col: (i, lat, k) => { Gx.E = tp === 0 ? (k === 0 || k === 3 ? 2 : 1) : 0; return 1; } });
            continue;
          }
          ribbon(Gx, i0, i1 + 1, (i) => s > 0 ? [mid(i), W[i]] : [-W[i], -mid(i)], {
            dy: () => tp === 1 ? .0 : .03,
            uv: (i, lat) => { const [x, , z] = P(i, lat); return tp === 1 ? [x / 4, z / 4] : tp === 2 ? [x / 8, z / 8] : [x / 16, z / 16]; },
            col: (i, lat) => tp === 0 ? .92 + .08 * Math.sin(i * .37 + lat) : 1
          });
        }
      }
      // franja pintada (verde, a franjas) tras el piano en las zonas de escapatoria asfaltada
      const fl2 = new Uint8Array(N); for (let i = 0; i < N; i++) fl2[i] = t2[i] === 2 && !(pz && pz.side === s && pz.zone[i]);
      for (const [i0, i1] of runs(fl2)) {
        ribbon(G.paint, i0, i1 + 1, (i) => { const a = halfAt[i] + KW - .02, b = Math.max(a + .2, Math.min(W[i] - .4, halfAt[i] + KW + 3)); return s > 0 ? [a, b] : [-b, -a]; }, {
          dy: () => .055, uv: (i, lat, k, j) => [s > 0 ? k : 1 - k, dAt(i, j) / 4], col: KIT ? () => PAINTC : undefined
        });
      }
    }
    // ---- transiciones (atlas con alfa): fundir materiales en lugar de cortes rectos
    if (!KIT) {
      const strip = (i0, i1, hard, soft, row, dy = .075, period = 8) => ribbon(G.edge, i0, i1, (i, j) => [s * hard(i), s * soft(i)], {
        dy: () => dy, uv: (i, lat, k, j) => [dAt(i, j) / period, A.edgeV(row, k)]
      });
      const R_ = { grava: 0, tierra: 1, polvo: 2, sombra: 3 };
      // goma y polvo acumulados en el borde del asfalto (fuera de la trazada)
      strip(0, N, (i) => halfAt[i] - .1, (i) => halfAt[i] - 1.9, R_.polvo, .095);
      // sombra de contacto al pie del muro / barrera (todas las superficies)
      strip(0, N, (i) => W[i] - .03, (i) => W[i] - 1.3, R_.sombra, urbano ? .13 : .08, 6);
      if (!urbano) {
        for (const [tp, row, hard, soft] of [
          [0, R_.tierra, (i) => mid(i) - .05, (i) => Math.min(W[i] - .4, mid(i) + 1.9)], // hierba pisada junto al asfalto
          [0, R_.tierra, (i) => W[i] - .05, (i) => Math.max(mid(i) + .5, W[i] - 1.6)],   // tierra al pie del muro
          [1, R_.grava, (i) => mid(i) + .25, (i) => mid(i) - 2.2]                           // grava derramada sobre el arcén
        ]) {
          const fl = new Uint8Array(N); for (let i = 0; i < N; i++) fl[i] = t2[i] === tp;
          for (const [i0, i1] of runs(fl)) strip(i0, i1 + 1, hard, soft, row);
        }
      }
    }
    // detrás del muro: franja de suelo y talud hasta el terreno
    const behind = urbano && suelo === 'ciudad' ? G.runoff : G.ground;
    behind.E = KIT && night ? .85 : .85; const nb = KIT && night ? .8 : 1;
    const uvW = urbano && suelo === 'ciudad' ? 8 : 16;
    let prev = null, prevT = null;
    const luz = (d) => KIT ? .94 * (night ? .1 + .9 * Math.exp(-Math.max(0, d - 16) / 26) : 1) : .9;      // misma caída de luz que la malla del terreno
    const talud = (i, s, d, x, z) => { const nn = track.nearest(x, z, 4), h = suelo0(x, z, i, d); if (nn.i < 0 || nn.d > d - 6) return h; return h + (suelo0(x, z, nn.i, nn.d) - h) * smoothstep(4, 22, d - nn.d); };   // si otra parte del trazado queda más cerca, manda su suelo (si no, el talud quedaba volando sobre la de abajo)
    for (let j = 0; j <= N; j++) {
      const i = j % N;
      const med = (s > 0 ? track.medR : track.medL)[i];
      const capped = med < W[i] + 18;
      const l0 = W[i] + .4, l1 = capped ? Math.max(W[i] + .5, Math.min(W[i] + 7, med - .2)) : W[i] + 7;
      const [x0, y0, z0] = P(i, s * l0, .03), [x1, y1, z1] = P(i, s * l1, .03);
      const l2 = capped ? l1 + .1 : W[i] + 16;
      const [x2, , z2] = P(i, s * l2);
      const y2 = underpass[i] || capped ? y1 - .6 : talud(i, s, W[i] + 16, x2, z2);
      const row = [behind.v(x0, y0, z0, x0 / uvW, z0 / uvW, .95 * nb, .95 * nb, .95 * nb), behind.v(x1, y1, z1, x1 / uvW, z1 / uvW, .95 * nb, .95 * nb, .95 * nb), behind.v(x2, y2, z2, x2 / uvW, z2 / uvW, luz(l2), luz(l2), luz(l2))];
      if (j % 3 === 0) { // talud exterior: desde W+16 hasta el terreno real (cada ~6 m)
        const o = !capped && !underpass[i] && med > W[i] + 60 && !(aguas.length && waterD(x2, z2) < 34) ? [] : null;
        if (o) for (const [dl, hund] of [[0, 0], [15, 0], [29, 0], [TALUD, 1.2]]) { const [x, , z] = P(i, s * (W[i] + 16 + dl * .97)), y = talud(i, s, W[i] + 16 + dl * .97, x, z) - hund, d = W[i] + 16 + dl, c = luz(d); behind.E = 1 - smoothstep(30, 190, d); o.push(behind.v(x, y, z, x / uvW, z / uvW, c, c, c)); } behind.E = .85;
        if (o && prevT) for (let k = 0; k < 3; k++) behind.quadF(prevT[k], prevT[k + 1], o[k + 1], o[k], 0, 1, 0);
        prevT = o;
      }
      if (prev) { behind.quadF(prev[0], prev[1], row[1], row[0], 0, 1, 0); if (!underpass[i] || !underpass[(i - 1 + N) % N]) behind.quadF(prev[1], prev[2], row[2], row[1], 0, 1, 0); }
      prev = row;
    }
  }
  function smoothKAt(i) { return track.curv[i] * .5 + track.curv[(i + 6) % N] * .25 + track.curv[(i - 6 + N) % N] * .25; }

  // ---- barreras y vallas
  if (!KIT) {
    const hW = urbano ? 1.15 : 1.05;
    for (const s of [-1, 1]) {
      const W = s > 0 ? wallR : wallL;
      // tipo de barrera por tramos de ~120 m: 0 hormigón+publicidad, 1 bloques+publicidad, 2 neumáticos, 3 hormigón liso
      const band = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        const seg = Math.floor(i * ds / 120);
        if (urbano) band[i] = seg % 3 === 2 ? 3 : 0;
        else if (W[i] > halfAt[i] + 22) band[i] = 2;
        else band[i] = (seg * 7 + (s > 0 ? 1 : 0)) % 3 === 0 ? 3 : 1;
      }
      track[s > 0 ? 'barrierR' : 'barrierL'] = band;   // para el sonido del golpe según el tipo de barrera
      let prev = null, fprev = null, prevB = -1;
      let u = 0;
      for (let j = 0; j <= N; j++) {
        const i = j % N, ip = (i - 1 + N) % N;
        const lat = s * W[i];
        const [x0, y0, z0] = P(i, lat, 0);
        if (j > 0) { const [px, , pz] = P(ip, s * W[ip]); u -= s * Math.hypot(x0 - px, z0 - pz) / 24; }
        const dk = dark[i];
        const [x1, , z1] = P(i, lat + s * .45, 0);
        const mkRow = (b) => {
          const v0 = 1 - (b + 1) * .25 + .004, v1 = 1 - b * .25 - .004;
          return [
            G.barrier.v(x0, y0 - .3, z0, u, v0, dk, dk, dk), G.barrier.v(x0, y0 + hW, z0, u, v1, dk, dk, dk),
            G.barrier.v(x1, y0 + hW, z1, u, v1 - .01, dk * .8, dk * .8, dk * .8), G.barrier.v(x1, y0 - .3, z1, u, v0, dk * .7, dk * .7, dk * .7),
            // cara trasera: hormigón liso (sin publicidad, que se vería espejada: puente de Suzuka, curvas enlazadas)
            G.barrier.v(x1, y0 + hW, z1, u * .7, .246, dk * .75, dk * .75, dk * .75), G.barrier.v(x1, y0 - .3, z1, u * .7, .004, dk * .65, dk * .65, dk * .65)
          ];
        };
        const nx = -side[i].x * s, nz = -side[i].z * s;
        const link = (pr, rw) => {
          G.barrier.quadF(pr[0], rw[0], rw[1], pr[1], nx, 0, nz);
          G.barrier.quadF(pr[1], rw[1], rw[2], pr[2], 0, 1, 0);
          G.barrier.quadF(pr[4], rw[4], rw[5], pr[5], -nx, 0, -nz);
        };
        const b = band[i];
        let row = mkRow(b);
        if (prev) {
          // cambio de tipo de barrera: cerrar el tramo anterior con su propia franja (sin estirar la textura)
          if (prevB !== b) link(prev, mkRow(prevB)); else link(prev, row);
        }
        prevB = b;
        prev = row;
        if (s === pitSide && pitIdx.includes(i)) fprev = null;
        else if (Q.fence) {
          const fh = urbano ? 3.6 : 3.2;
          const [fx, , fz] = P(i, lat + s * .2, 0);
          const fu = Math.abs(u) * 6;
          const fr = [G.fence.v(fx, y0 + hW, fz, fu, 0), G.fence.v(fx, y0 + hW + fh, fz, fu, 1)];
          if (fprev) G.fence.quadF(fprev[0], fr[0], fr[1], fprev[1], -side[i].x * s, 0, -side[i].z * s);
          fprev = fr;
        }
      }
    }
  }

  // ================================================= SALIDA: pintura, parrilla, pórtico
  const atlasUV = {
    checker: [0, .25, .25, .5], white: [.26, .26, .49, .49], crowd: [0, .5, .5, 1], garage: [.5, .75, 1, 1],
    banner: [.5, .625, 1, .75], glass: [.5, .5, .75, .625], metal: [.75, .5, 1, .625], brands: [0, 0, 1, .25]
  };
  const WHITEP = [.78, .78, .75], BLACKP = [.03, .03, .035];
  function decal(i, s0, s1, l0, l1, reg) {
    if (KIT) { // pintura vectorial (nítida a cualquier distancia)
      const t = tan[i], sd = side[i], p = pts[i], cuad = (a0, a1, b0, b1, c) => { const V = (s, l) => G.kpaint.v(p.x + t.x * s + sd.x * l, p.y + tilt(i, l) + .036 + .07 * (1 - Math.min(1, (l / halfAt[i]) ** 2)), p.z + t.z * s + sd.z * l, 0, 0, c[0], c[1], c[2]); G.kpaint.quadF(V(a0, b0), V(a0, b1), V(a1, b1), V(a1, b0), 0, 1, 0); };
      if (reg !== atlasUV.checker) return cuad(s0, s1, l0, l1, WHITEP);
      const nl = Math.max(1, Math.round((l1 - l0) / .4)), ns = 4; for (let a = 0; a < nl; a++) for (let b = 0; b < ns; b++) cuad(s0 + (s1 - s0) * b / ns, s0 + (s1 - s0) * (b + 1) / ns, l0 + (l1 - l0) * a / nl, l0 + (l1 - l0) * (a + 1) / nl, (a + b + Math.round(l0 / (l1 - l0))) % 2 ? WHITEP : BLACKP);
      return;
    }
    // rectángulo sobre la pista: s a lo largo (m), l lateral (m)
    const t = tan[i], sd = side[i], p = pts[i];
    const yAt = (lat) => p.y + tilt(i, lat) + .03 + .07 * (1 - Math.min(1, (lat / half) ** 2)) + .012;
    const V = (s, l, u, v) => G.atlas.v(p.x + t.x * s + sd.x * l, yAt(l), p.z + t.z * s + sd.z * l, u, v);
    const a = V(s0, l0, reg[0], reg[1]), b = V(s0, l1, reg[2], reg[1]), c = V(s1, l1, reg[2], reg[3]), d = V(s1, l0, reg[0], reg[3]);
    G.atlas.quadF(a, b, c, d, 0, 1, 0);
  }
  const cajon = (i, s0, s1, l0, l1, c) => { const t = tan[i], sd = side[i], p = pts[i], V = (s, l) => G.kpaint.v(p.x + t.x * s + sd.x * l, p.y + tilt(i, l) + .036 + .07 * (1 - Math.min(1, (l / halfAt[i]) ** 2)), p.z + t.z * s + sd.z * l, 0, 0, c[0], c[1], c[2]); G.kpaint.quadF(V(s0, l0), V(s0, l1), V(s1, l1), V(s1, l0), 0, 1, 0); };
  // línea de meta a cuadros (en varias tiras para seguir el bombeo)
  for (let k = 0; k < 4; k++) decal(0, -.8, .8, -half + k * width / 4, -half + (k + 1) * width / 4, atlasUV.checker);
  track.grid = [];
  for (let k = 0; k < 24; k++) { // 24 plazas: parrillas reales de 22 coches + escudería propia del garaje
    const back = 12 + k * 8;
    const idx = (N - Math.round(back / ds)) % N;
    const lat = (k % 2 ? 1 : -1) * 2.9;
    const p = pts[idx], sd = side[idx], t = tan[idx];
    track.grid.push({ index: idx, lat, pos: new THREE.Vector3(p.x + sd.x * lat, p.y, p.z + sd.z * lat), heading: Math.atan2(t.x, t.z) });
    if (KIT) { // cajón reglamentario actual: 2,7 m de ancho, laterales largos y guía amarilla que sale hacia los lados
      cajon(idx, 2.96, 3.1, lat - 1.35, lat + 1.35, WHITEP); for (const q of [-1, 1]) { cajon(idx, .5, 2.96, lat + q * 1.29 - .06, lat + q * 1.29 + .06, WHITEP); cajon(idx, 2.86, 2.94, lat + q * 1.95 - .6, lat + q * 1.95 + .6, [.62, .4, .05]); }
      continue;
    }
    decal(idx, 2.9, 3.1, lat - 1.2, lat + 1.2, atlasUV.white);
    decal(idx, 1.9, 2.9, lat - 1.2, lat - 1.0, atlasUV.white);
    decal(idx, 1.9, 2.9, lat + 1.0, lat + 1.2, atlasUV.white);
  }
  // pórtico
  if (!KIT) {
    const i = 3, p = pts[i], t = tan[i], yaw = Math.atan2(t.x, t.z);
    const spanL = wallL[i] + 1.2, spanR = wallR[i] + 1.2;
    const Hh = 7.4, steel = C('#6a7078'), white = C('#d8dade'); // acero gris medio: la cara inferior en sombra no queda negra plana
    const at = (lat, along = 0) => [p.x + side[i].x * lat + t.x * along, p.z + side[i].z * lat + t.z * along];
    for (const lat of [-spanL, spanR]) { const [x, z] = at(lat); addBox(G.struct, x, p.y - .2, z, 1, Hh + 2.4, 1, yaw, white); }
    const [mx, mz] = at((spanR - spanL) / 2);
    addBox(G.struct, mx, p.y + Hh, mz, spanL + spanR, 2, 1.2, yaw, steel);
    // pancarta (cara hacia la parrilla, que llega desde atrás: -t)
    const bw = Math.min(16, spanL + spanR - 3), bh = bw * .25;
    const [bx, bz] = at((spanR - spanL) / 2, -.62);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const reg = atlasUV.banner;
    const q = [[-bw / 2, 0], [bw / 2, 0], [bw / 2, bh], [-bw / 2, bh]].map(([lx, ly], k) => G.atlas.v(bx + lx * c, p.y + Hh + 2 + ly, bz - lx * s, k === 0 || k === 3 ? reg[2] : reg[0], k < 2 ? reg[1] : reg[3]));
    G.atlas.quadF(q[0], q[1], q[2], q[3], -t.x, 0, -t.z);
    addBox(G.struct, bx + t.x * .35, p.y + Hh + 1.9, bz + t.z * .35, bw + .4, bh + .3, .5, yaw, steel);
    // semáforo: 5 columnas × 2 luces, mirando a la parrilla
    const [lx0, lz0] = at(0, -.7);
    addBox(G.struct, lx0 + t.x * .3, p.y + Hh - 2.2, lz0 + t.z * .3, 5.8, 2.2, .45, yaw, steel);
    for (let col = 0; col < 5; col++) {
      const m = new THREE.MeshStandardMaterial({ color: '#1a0303', emissive: '#ff1a0a', emissiveIntensity: 0, roughness: .3 });
      const geos = [];
      for (let rr = 0; rr < 2; rr++) {
        const cg = new THREE.CircleGeometry(.32, 14);
        cg.rotateY(Math.PI); // mira hacia -z local
        cg.translate(-2.2 + col * 1.1, Hh - 1.6 - rr * .85, 0);
        geos.push(cg);
      }
      const lg = mergeGeometries(geos);
      const mesh = new THREE.Mesh(lg, m);
      mesh.position.set(lx0, p.y, lz0); mesh.rotation.y = yaw;
      group.add(mesh);
      track.startLights.push([m]);
    }
  }

  // ================================================= MUNDO 3D (kit de Blender)
  if (KIT) buildWorld({ track, Q, quality, tema, night, dusk, suelo, R, P, G, M, occ, freeAt, inWater, waterD, waterLevel, underpass, dark, aguas, cx, cz, inner, outer, ID, urbano, pz, circ });

  // ================================================= BOXES Y PIT LANE
  if (!KIT) {
    const s = pitSide;
    const l0 = pitWall + .6, l1 = pitWall + 13; // pit lane
    const taper = (k) => Math.min(1, Math.min(k - pitA, pitB - k) / 20);
    ribbon(G.runoff, pitA, pitB, (i) => { const k = pitIdx.indexOf(i) + pitA; const w = (l1 - l0) * taper(k); return s > 0 ? [l0, l0 + w + .01] : [-(l0 + w + .01), -l0]; },
      { dy: () => .05, uv: (i, lat) => { const [x, , z] = P(i, lat); return [x / 8, z / 8]; } });
    // edificio de boxes por módulos de 24 m (4 garajes de 6 m): planta baja con garajes abiertos / cerrados
    // (atlas propio con interior iluminado), planta de hospitality acristalada con balcón volado,
    // remate con banda de marca, marquesina sobre el pit lane e instalaciones en cubierta.
    const segL = 24;
    const nSeg = Math.floor((pitB - pitA - 24) * ds / segL);
    const PU = A.PIT_UV;
    const facing = -s; // la fachada mira a la pista
    // cuadrilátero vertical en la fachada: a lo largo [a0, a1] (m, respecto al centro), altura [y0, y1], región del atlas
    const fquad = (fx, y, fz, t, sd, a0, a1, y0, y1, rg, uRep = null) => {
      const u0 = uRep ? uRep[0] : rg[0], u1 = uRep ? uRep[1] : rg[2];
      const q = [[a0, y0], [a1, y0], [a1, y1], [a0, y1]].map(([la, yy], kk) => G.pit.v(fx + t.x * la, y + yy, fz + t.z * la,
        (kk === 0 || kk === 3) === (facing > 0) ? u0 : u1, kk < 2 ? rg[1] : rg[3]));
      G.pit.quadF(q[0], q[1], q[2], q[3], sd.x * facing, 0, sd.z * facing);
    };
    const kinds = ['garageOpen', 'garageOpen2', 'garageHalf', 'garageShut'];
    for (let k = 0; k < nSeg; k++) {
      const along = (pitA + 12) * ds + k * segL + segL / 2;
      const i = ((Math.round(along / ds)) % N + N) % N;
      const t = tan[i], sd = side[i], yaw = Math.atan2(t.x, t.z);
      const [x, y, z] = P(i, s * (l1 + 11));
      // volumen (planta baja + alta) y forjados
      addBox(G.struct, x, y - .3, z, segL, 6.8, 20, yaw + Math.PI / 2, idC(ID.body, '#c3c7cc'));
      addBox(G.struct, x - sd.x * s * 1.2, y + 6.5, z - sd.z * s * 1.2, segL, 5.6, 22.4, yaw + Math.PI / 2, idC(ID.body, '#b5bac0').multiplyScalar(.93));
      const [fx, , fz] = P(i, s * (l1 + .95));
      for (let b = 0; b < 4; b++) {
        const kk = (k * 4 + b + (k % 3)) % 7;
        const kind = kinds[kk < 3 ? 0 : kk < 5 ? 1 : kk === 5 ? 2 : 3];
        fquad(fx, y, fz, t, sd, -segL / 2 + b * 6, -segL / 2 + (b + 1) * 6, 0, 6.5, PU[kind]);
      }
      // balcón volado (losa) con barandilla de vidrio
      const [bx, , bz] = P(i, s * (l1 - 1.4));
      addBox(G.struct, bx, y + 6.45, bz, segL + .02, .38, 4.8, yaw + Math.PI / 2, C('#e9ebee'));
      const [rx, , rz] = P(i, s * (l1 - 3.75));
      addBox(G.struct, rx, y + 6.83, rz, segL, 1.05, .06, yaw + Math.PI / 2, C('#9fb2c0'));
      // cristal de hospitality (se repite cada 24 m)
      const [gx2, , gz2] = P(i, s * (l1 - 1.46));
      fquad(gx2, y, gz2, t, sd, -segL / 2, segL / 2, 6.85, 11.6, PU.glass, [0, 1]);
      // remate con banda de marca y marquesina sobre el pit lane
      const [mx, , mz] = P(i, s * (l1 - 5.26));
      fquad(mx, y, mz, t, sd, -segL / 2, segL / 2, 12.05, 13.6, PU.fascia, [(k % 2) * .5, (k % 2) * .5 + .5]);
      const [cx2, , cz2] = P(i, s * (l1 + 6.6));
      addBox(G.struct, cx2, y + 11.6, cz2, segL + .02, .45, 22.6 + 1, yaw + Math.PI / 2, idC(ID.canopy, '#d9dce0'));
      addBox(G.struct, mx + sd.x * s * .22, y + 12, mz + sd.z * s * .22, segL, 1.6, .3, yaw + Math.PI / 2, C('#2a2d33'));
      // pilares finos de la marquesina
      for (const al of [-segL / 2 + .2, segL / 2 - .2]) { const [px, , pz] = P(i, s * (l1 - 3.9)); addBox(G.struct, px + t.x * al, y + 7.2, pz + t.z * al, .22, 4.5, .22, yaw, C('#c9ccd1')); }
      // instalaciones en cubierta (climatización, antenas)
      if (k % 2 === 0) { const [ux, , uz] = P(i, s * (l1 + 14)); addBox(G.struct, ux + t.x * 5, y + 12.05, uz + t.z * 5, 4.5, 1.8, 3, yaw, C('#9aa0a7')); }
      if (k % 3 === 1) { const [ux, , uz] = P(i, s * (l1 + 17)); addBox(G.struct, ux - t.x * 6, y + 12.05, uz - t.z * 6, .25, 6, .25, yaw, C('#3b3f45')); }
      occ.push({ x, z, r: 22 });
    }
    // muro de boxes: pórticos de los equipos con pantallas (cada 24 m), mirando al pit lane
    for (let k = 0; k < nSeg; k++) {
      const along = (pitA + 12) * ds + k * segL + segL / 2;
      const i = ((Math.round(along / ds)) % N + N) % N;
      const t = tan[i], sd = side[i], yaw = Math.atan2(t.x, t.z);
      const [wx, wy, wz] = P(i, s * (pitWall + .9));
      addBox(G.struct, wx, wy + 1.05, wz, 1.4, .18, 7, yaw, C('#26292e'));
      for (const al of [-3, 3]) addBox(G.struct, wx + t.x * al, wy + .2, wz + t.z * al, .14, 2.9, .14, yaw, C('#3b3f45'));
      addBox(G.struct, wx, wy + 2.95, wz, 1.6, .14, 7.4, yaw, C('#2a2d33'));
      const [sx, , sz] = P(i, s * (pitWall + 1.55));
      fquad(sx, wy, sz, t, sd, -3, 3, 1.35, 2.25, PU.screen);
    }
    // muro de boxes con pantallas (estructura blanca baja sobre la barrera)
  }

  // ================================================= GRADAS
  // [envLab] las gradas van a mallas propias (mismos materiales) para poder ocultarlas y compararlas
  if (LAB) { G.labStandS = new Geo(); G.labStandA = new Geo(); }
  function stand(i0, s, len, depth = 14, rise = 9, gap = 3) {
    if (LAB) { const gS = G.struct, gA = G.atlas; G.struct = G.labStandS; G.atlas = G.labStandA; try { standImpl(i0, s, len, depth, rise, gap); } finally { G.struct = gS; G.atlas = gA; } }
    else standImpl(i0, s, len, depth, rise, gap);
  }
  function standImpl(i0, s, len, depth, rise, gap) {
    // grada a lo largo de la pista desde el índice i0, en el lado s, detrás del muro
    const segL = 24, n = Math.max(1, Math.round(len / segL));
    for (let k = 0; k < n; k++) {
      const i = ((i0 + Math.round((k * segL + segL / 2) / ds)) % N + N) % N;
      const W = s > 0 ? wallR[i] : wallL[i];
      const t = tan[i], yaw = Math.atan2(t.x, t.z);
      const latF = s * (W + gap), latB = s * (W + gap + depth);
      const [fx, fy0, fz] = P(i, latF), [bx, , bz] = P(i, latB);
      const fy = Math.max(fy0, track.heightAt(fx, fz));
      if (!freeAt((fx + bx) / 2, (fz + bz) / 2, 6)) continue;
      // gradas escalonadas: gradas de hormigón con asientos de color y una fila de público por grada
      // (tarjeta vertical a media huella: las cabezas de cada fila tapan parcialmente la siguiente, como en la realidad)
      const yA = fy + 1.4, yB = fy + 1.4 + rise;
      const nTier = Math.max(6, Math.round(rise / .55)), rh = rise / nTier, dd = depth / nTier;
      const seats = ID.seats || ['#2c4a7a', '#7a1f24', '#2d5a3c', '#3a3d44', '#b8862b'];
      const seat = C(seats[((i0 >> 3) + (s > 0 ? 1 : 0)) % seats.length]);
      const nx = -side[i].x * s, nz = -side[i].z * s;
      const yawS = yaw + Math.PI / 2;
      for (let r2 = 0; r2 < nTier; r2++) {
        const lat0 = latF + s * r2 * dd;
        const [tx, , tz] = P(i, lat0 + s * dd / 2);
        const top = yA + (r2 + 1) * rh;
        addBox(G.struct, tx, fy - .3, tz, segL, top - fy + .3, dd + .02, yawS, r2 % 2 ? seat : seat.clone().multiplyScalar(.86));
        // pasillo de escalera en un extremo del módulo
        const [ax, , az] = P(i, lat0 + s * dd / 2);
        addBox(G.struct, ax + t.x * (segL / 2 - .7), top - .02, az + t.z * (segL / 2 - .7), 1.3, .05, dd, yaw, C('#c9ccd0'));
        // fila de público
        const row = (r2 * 5 + k * 3) % 12, v0 = 1 - (row + 1) / 24 + .003, v1 = 1 - row / 24 - .003;
        const u0 = ((k * 7 + r2 * 3) % 4) * .125, u1 = u0 + .5;
        const [px, , pz] = P(i, lat0 + s * dd * .62);
        const flip = s < 0;
        const q = [[-1, 0, flip ? u1 : u0, v0], [1, 0, flip ? u0 : u1, v0], [1, 1, flip ? u0 : u1, v1], [-1, 1, flip ? u1 : u0, v1]].map(([a2, b2, uu, vv]) =>
          G.atlas.v(px + t.x * a2 * (segL / 2 - 1.4), top + b2 * .95, pz + t.z * a2 * (segL / 2 - 1.4), uu, vv, .95, .95, .95));
        G.atlas.quadF(q[0], q[1], q[2], q[3], nx, 0, nz);
      }
      // estructura: muro trasero, pilares, vigas en voladizo y cubierta con faldón publicitario
      const mid = (latF + latB) / 2;
      const [mx, , mz] = P(i, mid);
      const [wx, , wz] = P(i, latB + s * .3);
      addBox(G.struct, wx, fy, wz, segL, rise + 3.2, .5, yawS, C('#7d8188'));
      const roofY = yB + 5.2;
      for (const al of [-segL / 2 + .3, 0, segL / 2 - .3]) {
        addBox(G.struct, wx + t.x * al, fy + rise + 2, wz + t.z * al, .45, roofY - fy - rise - 2, .45, yaw, C('#d4d7db'));
        // viga en voladizo bajo la cubierta (hacia la pista)
        addBox(G.struct, mx + t.x * al - nx * 1.2, roofY - .55, mz + t.z * al - nz * 1.2, .3, .55, depth + 5, yaw, C('#cfd2d6'));
      }
      addBox(G.struct, mx - nx * 1.2, roofY, mz - nz * 1.2, segL + .2, .35, depth + 5.4, yawS, C('#8e949b'));
      // cerramientos laterales en los extremos de la grada
      if (k === 0 || k === n - 1) {
        const al = (k === 0 ? -1 : 1) * (segL / 2);
        addBox(G.struct, mx + t.x * al, fy - .3, mz + t.z * al, .35, rise + 2.2, depth, yaw, C('#9a9ea4'));
      }
      {
        // faldón publicitario en el borde delantero de la cubierta (mira a la pista)
        const kb = (k + i) % 4, u0 = (kb % 2) * .5, rg = kb >> 1 ? [u0 + .002, .006, u0 + .498, .123] : [u0 + .002, .129, u0 + .498, .246];
        const [ex, , ez] = P(i, latF - s * 3.96);
        const rx = nz, rz = -nx, y0 = roofY - 1.02;
        const q = [[-1, 0, rg[0], rg[1]], [1, 0, rg[2], rg[1]], [1, 1, rg[2], rg[3]], [-1, 1, rg[0], rg[3]]].map(([a2, b2, uu, vv]) => G.atlas.v(ex + rx * a2 * segL / 2, y0 + b2 * 1.4, ez + rz * a2 * segL / 2, uu, vv));
        G.atlas.quadF(q[0], q[1], q[2], q[3], nx, 0, nz);
      }
      occ.push({ x: mx, z: mz, r: segL * .7 });
      if (LAB) LAB.stands.push({ i, s, k, n, i0, W, latF, latB, fy, rise, depth, segL, yaw, nTier, seat: seat.getHex(), roofY });
    }
  }
  // grada principal frente a boxes
  if (!KIT) stand(Math.round(pitA * .6), -pitSide, Math.min(220, (pitB - pitA) * ds * .7) * Q.stands, 16, 11, 3);
  // gradas en las curvas más marcadas (exterior)
  if (!KIT) {
    const cand = [];
    for (let i = 0; i < N; i++) {
      const k = Math.abs(track.curv[i]);
      if (k > .012 && k >= Math.abs(track.curv[(i + 1) % N]) && k >= Math.abs(track.curv[(i - 1 + N) % N])) cand.push(i);
    }
    cand.sort((a, b) => Math.abs(track.curv[b]) - Math.abs(track.curv[a]));
    const chosen = [];
    const nSt = Math.round((tema.gradas ?? 3) * Q.stands);
    for (const i of cand) {
      if (chosen.length >= nSt) break;
      if (chosen.some(j => circ(i, j) * ds < 350)) continue;
      if (circ(i, 0) * ds < 250) continue;
      chosen.push(i);
      const s = track.curv[i] > 0 ? -1 : 1;
      stand(i - Math.round(60 / ds), s, 96, 12, 7, 4);
    }
  }

  // ================================================= ELEMENTOS DE PISTA: carteles, puentes publicitarios, comisarios
  // (todo va a las mallas comunes struct/atlas: no añade llamadas de dibujo)
  if (!KIT) {
    const regBrand = (k) => { k = ((k % 4) + 4) % 4; const u0 = (k % 2) * .5; return k >> 1 ? [u0 + .002, .006, u0 + .498, .123] : [u0 + .002, .129, u0 + .498, .246]; };
    const regBoard = (k) => [.5 + k * .125 + .002, .377, .5 + (k + 1) * .125 - .002, .498];
    const regPost = [.877, .377, .998, .498];
    // cartel vertical en el atlas que mira hacia (nx, nz); u crece hacia la derecha del espectador
    const sign = (cx, y0, cz, nx, nz, w, h, reg) => {
      const rx = nz, rz = -nx;
      const q = [[-1, 0, reg[0], reg[1]], [1, 0, reg[2], reg[1]], [1, 1, reg[2], reg[3]], [-1, 1, reg[0], reg[3]]].map(([a, b, u, v]) => G.atlas.v(cx + rx * a * w / 2, y0 + b * h, cz + rz * a * w / 2, u, v));
      G.atlas.quadF(q[0], q[1], q[2], q[3], nx, 0, nz);
    };
    const steel = C('#4a4e55'), white = C('#dcdfe3');
    const inPit = (i) => pitIdx.includes(i);
    const nearTunnel = (i) => tema.tunel && i / N > tema.tunel[0] - .02 && i / N < tema.tunel[1] + .02;
    // --- carteles de distancia antes de las frenadas fuertes
    const apex = [];
    for (let i = 0; i < N; i++) {
      const v = track.speed[i];
      if (v > track.speed[(i + 1) % N] || v > track.speed[(i - 1 + N) % N]) continue;
      let vmax = v; for (let k = 1; k < 200; k++) vmax = Math.max(vmax, track.speed[(i - k + N) % N]);
      if (vmax - v > 22) apex.push([i, vmax - v]);
    }
    apex.sort((a, b) => b[1] - a[1]);
    const usedA = [];
    for (const [ia] of apex) {
      if (usedA.length >= 7) break;
      if (usedA.some(j => circ(j, ia) * ds < 300)) continue;
      usedA.push(ia);
      // entrada a la curva: retroceder hasta que la curvatura sea pequeña
      let e = ia; for (let k = 0; k < 120 && Math.abs(track.curv[(e - 1 + N) % N]) > .0035; k++) e = (e - 1 + N) % N;
      const s = track.curv[ia] > 0 ? -1 : 1; // exterior de la curva
      for (let b = 0; b < 3; b++) {
        const i = (e - Math.round((b + 1) * 100 / ds) + N * 4) % N;
        if (inPit(i) || underpass[i] || nearTunnel(i)) continue;
        const W = s > 0 ? wallR[i] : wallL[i];
        const lat = W - halfAt[i] > 7 ? halfAt[i] + apron + 2.2 : W + .3;
        const [x, y, z] = P(i, s * lat);
        const yb = lat > W ? y + 1.2 : y;
        const nx = -tan[i].x, nz = -tan[i].z, yaw = Math.atan2(tan[i].x, tan[i].z);
        addBox(G.struct, x + tan[i].x * .08, yb - .2, z + tan[i].z * .08, .12, 1.2, .12, yaw, steel);
        sign(x, yb + .9, z, nx, nz, 1.4, 1.4, regBoard(2 - b));
      }
    }
    // --- puestos de comisarios (cada ~300 m, alternando lado)
    {
      const step = Math.round(300 / ds);
      for (let i = Math.round(150 / ds), k = 0; i < N; i += step, k++) {
        if (inPit(i) || underpass[i] || nearTunnel(i)) continue;
        const s = k % 2 ? 1 : -1, W = s > 0 ? wallR[i] : wallL[i];
        const [x, y, z] = P(i, s * (W + 2.2));
        if (!freeAt(x, z, 2) && urbano) continue;
        const gy = Math.max(y, track.heightAt(x, z)) - .1;
        const yaw = Math.atan2(tan[i].x, tan[i].z);
        addBox(G.struct, x, gy, z, 2.2, 2.3, 2, yaw, white);
        addBox(G.struct, x, gy + 2.3, z, 2.6, .15, 2.4, yaw, C('#e06a10'));
        const [fx, , fz] = P(i, s * (W + 1.08));
        sign(fx, gy + .9, fz, -side[i].x * s, -side[i].z * s, 1.8, 1.3, regPost);
        occ.push({ x, z, r: 3 });
      }
    }
    // --- vallas publicitarias elevadas detrás de la valla (exterior de las curvas, cada ~350 m)
    {
      const step = Math.round(350 / ds);
      for (let i = Math.round(220 / ds), k = 0; i < N; i += step, k++) {
        if (inPit(i) || underpass[i] || nearTunnel(i)) continue;
        const s = Math.abs(track.curv[i]) > .002 ? (track.curv[i] > 0 ? -1 : 1) : (k % 2 ? 1 : -1);
        const W = s > 0 ? wallR[i] : wallL[i];
        const [x, y, z] = P(i, s * (W + 7));
        if (!freeAt(x, z, 9) || inWater(x, z, 6)) continue;
        const gy = Math.max(y, track.heightAt(x, z)) - .2;
        // mirando a la pista y algo girada hacia los coches que llegan
        let nx = -side[i].x * s * .85 - tan[i].x * .5, nz = -side[i].z * s * .85 - tan[i].z * .5;
        const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
        const yawP = Math.atan2(nz, -nx); // eje del panel (horizontal) = (nz, -nx)
        const w = 15, h = 3.75, y0 = gy + 4.2;
        sign(x, y0, z, nx, nz, w, h, regBrand(k));
        addBox(G.struct, x - nx * .25, y0 - .15, z - nz * .25, w + .3, h + .3, .3, Math.atan2(nx, nz) + Math.PI / 2 - Math.PI / 2 + 0, steel);
        for (const a of [-.38, 0, .38]) addBox(G.struct, x - nx * .5 + nz * a * w, gy, z - nz * .5 - nx * a * w, .3, 4.3, .3, yawP, steel);
        occ.push({ x, z, r: 9 });
      }
    }
    // --- puentes publicitarios sobre la pista (rectas largas)
    {
      const nBr = quality === 'baja' ? 1 : 2;
      const cand = [];
      for (let i = 0; i < N; i++) {
        let ok = true;
        for (let k = -20; k <= 20 && ok; k += 2) { const j = (i + k + N) % N; if (Math.abs(track.curv[j]) > .0025 || underpass[j] || inPit(j) || nearTunnel(j)) ok = false; }
        if (ok && circ(i, 0) * ds > 350) cand.push(i);
      }
      const chosen = [];
      for (let t = 0; t < cand.length && chosen.length < nBr; t++) {
        const i = cand[Math.floor((t * 0.6180339 % 1) * cand.length)];
        if (chosen.some(j => circ(i, j) * ds < 800)) continue;
        chosen.push(i);
        const yaw = Math.atan2(tan[i].x, tan[i].z);
        const lL = -wallL[i] - 1.4, lR = wallR[i] + 1.4, span = lR - lL, Hh = 7.2;
        for (const l of [lL, lR]) { const [x, y, z] = P(i, l); addBox(G.struct, x, y - .3, z, 1, Hh + 3.2, 1.2, yaw, white); }
        const [mx, my, mz] = P(i, (lL + lR) / 2);
        addBox(G.struct, mx, my + Hh, mz, span, 2.9, .9, yaw + Math.PI / 2 - Math.PI / 2, steel);
        // pancartas en ambas caras (cada una legible desde su lado)
        const nb = Math.max(1, Math.round(span / 11)), bw = (span - .4) / nb;
        for (const f of [-1, 1]) for (let b = 0; b < nb; b++) {
          const l = lL + .2 + bw * (b + .5);
          const [x, y, z] = P(i, l);
          sign(x + tan[i].x * f * .47, y + Hh + .1, z + tan[i].z * f * .47, tan[i].x * f, tan[i].z * f, bw - .1, 2.6, regBrand(b + (f > 0 ? 1 : 0) + chosen.length));
        }
      }
    }
  }

  // ================================================= EDIFICIOS (ciudad) Y SKYLINE
  const nB = Math.round((tema.edificios || 0) * 260 * Q.build);
  if (nB > 0 && !KIT) {
    const rascas = tema.rascacielos ? 1 : 0;
    let placed = 0;
    for (let tries = 0; tries < nB * 6 && placed < nB; tries++) {
      const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1;
      const W = s > 0 ? wallR[i] : wallL[i];
      const far = R();
      const d = W + 8 + far * far * (rascas ? 500 : 260);
      const [x, y, z] = P(i, s * d);
      const w = 14 + R() * 22, dp = 12 + R() * 20;
      const rr = Math.hypot(w, dp) / 2;
      if (inWater(x, z, rr + 5) || !freeAt(x, z, rr)) continue;
      let h = 10 + R() * 26;
      if (rascas && d > W + 80) h = 30 + R() * R() * 170;
      if (tema.colina && def.id === 'montecarlo') h = 10 + R() * 30;
      const gy = Math.min(y, track.heightAt(x, z)) - .5;
      const yaw = Math.atan2(tan[i].x, tan[i].z) + (R() - .5) * .3;
      const tone = (.75 + R() * .3) * (night ? .5 : 1);
      let col = new THREE.Color(tone, tone * (.95 + R() * .05), tone * (.88 + R() * .1));
      if (def.id === 'montecarlo') col = C(['#f0e2c4', '#e6c48e', '#e3b19a', '#efe3b0', '#f2eee4', '#e7c2b4', '#d8c8a8'][Math.floor(R() * 7)]).multiplyScalar(.85 + R() * .2);
      else if (tema.rascacielos && h > 40) col = C(['#d8e4f0', '#c8d8d4', '#e0e0e6', '#b8c8dc'][Math.floor(R() * 4)]).multiplyScalar((.85 + R() * .25) * (night ? .55 : 1));
      const top = h + (y - gy);
      addBox(G.facade, x, gy, z, w, top, dp, yaw, col, (name, fw, fh) => name === 'py' ? [.01, .01, .02, .02] : [0, 0, fw / 12, fh / 12]);
      // remates de cubierta: ático retranqueado o casetones (perfil menos "caja")
      const rk = R();
      if (rk < .45) addBox(G.facade, x, gy + top, z, w * (.55 + R() * .25), 3 + R() * 3, dp * (.55 + R() * .25), yaw, col.clone().multiplyScalar(.92), (name, fw, fh) => name === 'py' ? [.01, .01, .02, .02] : [0, .5, fw / 12, .5 + fh / 12]);
      else if (rk < .75) addBox(G.struct, x + (R() - .5) * w * .4, gy + top, z + (R() - .5) * dp * .4, 3 + R() * 3, 2 + R() * 1.5, 3 + R() * 3, yaw, C(night ? '#2a2b2e' : '#8f9296'));
      occ.push({ x, z, r: rr });
      placed++;
    }
  }
  if (!KIT && (tema.ciudad || tema.rascacielos)) {
    // perfil lejano de ciudad (bloques baratos)
    const n = Math.round(60 * Q.build);
    const dir = R() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const a = dir + (R() - .5) * 1.1, rd = inner + 300 + R() * 900;
      const x = cx + Math.cos(a) * rd, z = cz + Math.sin(a) * rd;
      if (inWater(x, z, 30)) continue;
      const w = 25 + R() * 35, h = 25 + R() * R() * 140, gy = track.heightAt(x, z) - 1;
      const tone = (.7 + R() * .25) * (night ? .5 : 1);
      addBox(G.facade, x, gy, z, w, h, w * (.6 + R() * .6), R() * 3, new THREE.Color(tone, tone, tone * .97), (name, fw, fh) => name === 'py' ? [.01, .01, .02, .02] : [0, 0, fw / 12, fh / 12]);
    }
  }

  // ================================================= TÚNEL (Montecarlo)
  if (tema.tunel) {
    const [f0, f1] = tema.tunel;
    const i0 = Math.floor(f0 * N), i1 = Math.ceil(f1 * N);
    const TG = new Geo();
    let prev = null;
    for (let j = i0; j <= i1; j++) {
      const i = j % N;
      const lL = -wallL[i] - .5, lR = wallR[i] + .5, hh = 6.8;
      const A = P(i, lL, 0), B = P(i, lL, hh), Cc = P(i, lR, hh), D = P(i, lR, 0);
      const Bt = P(i, lL - 1, hh + 1.2), Ct = P(i, lR + 1, hh + 1.2);
      const g1 = .32, row = [TG.v(...A, 0, 0, g1, g1, g1), TG.v(...B, 0, 0, g1, g1, g1), TG.v(...Cc, 0, 0, g1, g1, g1), TG.v(...D, 0, 0, g1, g1, g1),
        TG.v(...Bt, 0, 0, .6, .6, .58), TG.v(...Ct, 0, 0, .6, .6, .58)];
      if (prev) {
        const sd = side[i];
        TG.quadF(prev[0], row[0], row[1], prev[1], sd.x, 0, sd.z);
        TG.quadF(prev[1], row[1], row[2], prev[2], 0, -1, 0);
        TG.quadF(prev[2], row[2], row[3], prev[3], -sd.x, 0, -sd.z);
        TG.quadF(prev[4], row[4], row[5], prev[5], 0, 1, 0);
        TG.quadF(prev[4], row[4], row[1], prev[1], -sd.x, 0, -sd.z);
        TG.quadF(prev[5], row[5], row[2], prev[2], sd.x, 0, sd.z);
      }
      prev = row;
      // luces del túnel
      if (j % 4 === 0) for (const l of [lL + .1, lR - .1]) {
        const [x, y, z] = P(i, l, 5.2);
        addBox(G.lamp, x, y, z, .25, .12, 1.4, Math.atan2(tan[i].x, tan[i].z) + Math.PI / 2, C('#ffffff'));
      }
    }
    const tm = new THREE.Mesh(TG.build(), lam({ vertexColors: true }));
    tm.castShadow = true; tm.receiveShadow = true;
    group.add(tm);
  }

  // ================================================= PUENTE (cruce de Suzuka)
  for (let i = 0; i < N; i++) {
    if (!underpass[i]) continue; const an = halfAt[i] + 6.2;
    const t = tan[i], yaw = Math.atan2(t.x, t.z);
    const [x, y, z] = P(i, 0);
    addBox.bottom = true;
    addBox(G.struct, x, y - 1.4, z, an * 2 + 3, 1.3, ds + .25, yaw, C('#b4b6b6'));
    addBox.bottom = false;
  }

  // ================================================= AGUA Y BARCOS
  if (aguas.length) {
    if (!_waterN) { _waterN = T.waterNormalTexture(7); (_waterN.userData ||= {}).shared = true; }
    const wn = _waterN;
    wn.repeat.set(240, 240);
    // rugosidad moderada: el reflejo del sol se reparte en destellos (antes, lámina blanca tipo papel de aluminio)
    const wm = new THREE.MeshStandardMaterial({ color: night ? '#0b1720' : '#132a33', roughness: .2, metalness: .02, normalMap: wn, normalScale: new THREE.Vector2(.22, .22), envMapIntensity: .55 });
    const wg = new THREE.PlaneGeometry(outer * 2, outer * 2, 1, 1); wg.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, wm);
    water.position.set(cx, waterLevel, cz); water.renderOrder = 2; water.receiveShadow = false;
    water.name = 'pista_agua';
    group.add(water);
    track.animated.push((t) => { wn.offset.set(t * .004, t * .0025); });
    // barcos en la primera lámina de agua (puertos)
    if (!KIT && (tema.barcos ?? (urbano && suelo === 'ciudad'))) {
      const a = aguas[0];
      const n = Math.round(30 * Q.build);
      const bx0 = Math.max(a.x0, track.box.min.x - 300), bx1 = Math.min(a.x1, track.box.max.x + 300);
      const bz0 = Math.max(a.z0, track.box.min.z - 300), bz1 = Math.min(a.z1, track.box.max.z + 300);
      for (let k = 0, tries = 0; k < n && tries < n * 8; tries++) {
        const x = bx0 + R() * (bx1 - bx0), z = bz0 + R() * (bz1 - bz0);
        if (waterD(x, z) > -12 || !freeAt(x, z, 14) || track.heightAt(x, z) > waterLevel - .5) continue;
        k++;
        const L = 14 + R() * 30, yaw = R() < .7 ? 0.3 : R() * 3;
        addBox(G.struct, x, waterLevel - .6, z, L * .28, 2.6, L, yaw, C('#eceeef'));
        addBox(G.struct, x, waterLevel + 2, z, L * .2, 2.2, L * .5, yaw, C('#d6d9dc'));
        occ.push({ x, z, r: L / 2 });
      }
    }
  }

  // ================================================= FOCOS (noche / crepúsculo)
  // torres con baterías de focos orientadas a la pista (emisivas → bloom) + charcos de luz aditivos
  // sobre el asfalto y las escapatorias (una sola malla), para que la pista se vea iluminada por focos.
  if (!KIT && (night || dusk)) {
    const every = Math.round(Q.lamps * (night ? 1 : 1.5));
    const PG = new Geo();
    const panel = (cx, cy, cz, rx, rz, w, h, tilt, toX, toZ) => {
      // panel w x h centrado en c, eje horizontal (rx, rz), inclinado hacia (toX, toZ) y hacia abajo
      const ux = -toX * Math.sin(tilt), uy = Math.cos(tilt), uz = -toZ * Math.sin(tilt);
      const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => G.lamp.v(cx + rx * a * w / 2 + ux * b * h / 2, cy + uy * b * h / 2, cz + rz * a * w / 2 + uz * b * h / 2));
      G.lamp.quadF(v[0], v[1], v[2], v[3], toX, -.3, toZ);
      addBox(G.struct, cx - toX * .25, cy - h / 2 - .1, cz - toZ * .25, w + .3, h + .2, .35, Math.atan2(rx, rz), C('#2c2f34'));
    };
    for (let i = 0, k = 0; i < N; i += every, k++) {
      const s = k % 2 ? 1 : -1;
      const W = s > 0 ? wallR[i] : wallL[i];
      const yaw = Math.atan2(tan[i].x, tan[i].z);
      const toX = -side[i].x * s, toZ = -side[i].z * s; // hacia la pista
      const rx = tan[i].x, rz = tan[i].z;
      if (urbano) {
        // farola alta con brazo sobre el muro (tipo circuito urbano nocturno)
        const hP = 11;
        const [x, y, z] = P(i, s * (W + 1.4));
        addBox(G.struct, x, y - .3, z, .3, hP, .3, yaw, C('#55595f'));
        const [ax, , az] = P(i, s * (W - .6));
        addBox(G.struct, (x + ax) / 2, y + hP - .5, (z + az) / 2, .2, .2, 2.4, yaw + Math.PI / 2, C('#55595f'));
        panel(ax, y + hP - .6, az, rx, rz, 3.2, 1.1, 1.2, toX, toZ);
      } else {
        const hP = 19;
        const [x, y, z] = P(i, s * (W + 3));
        addBox(G.struct, x, y - .3, z, .5, hP, .5, yaw, C('#6a6e74'));
        addBox(G.struct, x, y + hP - .8, z, 5.6, .25, .5, yaw + Math.PI / 2, C('#3a3d42'));
        const [hx, , hz] = P(i, s * (W + 2.6));
        panel(hx, y + hP, hz, rx, rz, 5.2, 2.2, .75, toX, toZ);
      }
      if (LAB) { const hP = urbano ? 11 : 19; const [hx, hy, hz] = P(i, s * (urbano ? W - .6 : W + 2.6)); LAB.lamps.push({ i, s, x: hx, y: hy + hP - (urbano ? .6 : 0), z: hz, toX, toZ, urbano }); }
      // charco de luz
      const lampLat = s * Math.max(half * .2, W - (urbano ? 4 : 8)), R0 = urbano ? 16 : 26;
      const span = Math.round(R0 * 1.1 / ds);
      ribbon(PG, i - span, i + span, (ii) => { const a = []; for (let q = 0; q <= 6; q++) a.push(-wallL[ii] + (wallL[ii] + wallR[ii]) * q / 6); return a; }, {
        dy: (ii, lat) => .1 + .07 * (1 - Math.min(1, (lat / half) ** 2)),
        uv: (ii, lat, q, j) => [.5 + (lat - lampLat) / (R0 * 2.1), .5 + (j - i) * ds / (R0 * 2.4)]
      });
    }
    if (PG.count) {
      const pm = new THREE.Mesh(PG.build(false), new THREE.MeshBasicMaterial({
        map: T.simLightPool(), color: new THREE.Color(night ? '#fff1dc' : '#ffd9b0').multiplyScalar(night ? (urbano ? .3 : .19) : .12), // fuera de la ciudad los focos se solapan más
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4
      }));
      pm.renderOrder = 1; pm.name = 'pista_charcos';
      group.add(pm);
    }
  }

  // ================================================= LANDMARKS
  if (tema.noria && !KIT) {
    // noria (Suzuka): junto a la recta principal, fuera del trazado
    const i = Math.round(N * .04), s = -pitSide;
    let x = 0, z = 0, ok = false;
    for (let d = 160; d < 600 && !ok; d += 40) { [x, , z] = P(i, s * d); ok = freeAt(x, z, 45) && !inWater(x, z, 40); }
    if (ok) {
      const gy = track.heightAt(x, z), yaw = Math.atan2(tan[i].x, tan[i].z);
      const ring = new THREE.TorusGeometry(34, .7, 6, 48); ring.translate(0, 40, 0);
      const ring2 = ring.clone(); ring.translate(0, 0, -1.5); ring2.translate(0, 0, 1.5);
      const parts = [ring, ring2];
      for (let k = 0; k < 16; k++) { const b = new THREE.BoxGeometry(.3, 34, .3); b.translate(0, 17, 0); b.rotateZ(k / 16 * Math.PI * 2); b.translate(0, 40, 0); parts.push(b); }
      for (let k = 0; k < 32; k++) { const b = new THREE.BoxGeometry(2.2, 2.4, 2.2); const a = k / 32 * Math.PI * 2; b.translate(Math.cos(a) * 34, 40 + Math.sin(a) * 34 - 1.6, 0); parts.push(b); }
      for (const sx of [-1, 1]) { const l = new THREE.BoxGeometry(1, 44, 1); l.translate(0, 22, 0); l.rotateZ(sx * .32); l.translate(sx * 7, 0, 0); parts.push(l); }
      const mg = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p));
      mg.rotateY(yaw); mg.translate(x, gy, z);
      const col = new Float32Array(mg.attributes.position.count * 3).fill(.92);
      mg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pos = mg.attributes.position.array;
      const base = G.struct.count;
      for (let k = 0; k < pos.length; k += 3) G.struct.v(pos[k], pos[k + 1], pos[k + 2], 0, 0, .93, .93, .95);
      for (let k = 0; k < pos.length / 3; k += 3) G.struct.tri(base + k, base + k + 1, base + k + 2);
      occ.push({ x, z, r: 45 });
    }
  }
  if (tema.hotel && !KIT) {
    // hotel junto al puerto deportivo (Yas Marina): bloque alargado con fachada de cristal
    const i = Math.round(N * .8);
    for (const s of [1, -1]) {
      const W = s > 0 ? wallR[i] : wallL[i];
      const [x, y, z] = P(i, s * (W + 30));
      if (!freeAt(x, z, 22)) continue;
      addBox(G.facade, x, track.heightAt(x, z) - 1, z, 30, 42, 120, Math.atan2(tan[i].x, tan[i].z), C('#c8d0d8'), (name, fw, fh) => name === 'py' ? [.01, .01, .02, .02] : [0, 0, fw / 12, fh / 12]);
      occ.push({ x, z, r: 60 });
    }
  }

  // ================================================= ÁRBOLES (instanciados)
  if (!KIT) {
    const kind = tema.bosque || (suelo === 'desierto' ? 'palmera' : 'caduco');
    const nT = Math.round(Q.trees * (tema.arboles ?? .6));
    const placed = [];
    const tryPlace = (x, z, s) => {
      if (inWater(x, z, 8)) return false;
      const gy = track.heightAt(x, z);
      if (gy < waterLevel + .5) return false;
      if (!freeAt(x, z, 4 * s)) return false;
      placed.push([x, gy, z, s]); return true;
    };
    // Distribución natural: masas forestales (máscara de ruido de baja frecuencia) con claros, cortinas de árboles
    // en el cinturón de 25-90 m tras los muros, sotobosque en los bordes de masa y pocos ejemplares sueltos.
    const fseed = def.id.charCodeAt(1) * .37;
    const forestM = (x, z) => .5 + .5 * (.55 * Math.sin(x * .0047 + fseed) * Math.cos(z * .0041 - fseed * .7)
      + .3 * Math.sin(x * .0113 - z * .0089 + fseed * 2.1) + .15 * Math.sin(x * .031 + z * .027 + 1.3));
    const dens = tema.arboles ?? .6;
    const thr = THREE.MathUtils.clamp(.62 - dens * .16, .3, .6); // más árboles → más superficie de bosque
    const shrubs = [];
    const span = inner + 650;
    for (let tries = 0; tries < nT * 30 && placed.length < nT; tries++) {
      const f = R();
      if (f < .7) { // masa forestal
        const x = cx + (R() * 2 - 1) * span, z = cz + (R() * 2 - 1) * span;
        const m = forestM(x, z);
        if (m < thr) continue;
        // densidad concentrada en lo que se ve desde la pista (el horizonte lo cubre la hilera de bosque lejana)
        const nn = track.nearest(x, z, 12), dT = nn.i >= 0 ? nn.d : 1400; // sin vecino en 300 m: lejos
        if (R() > Math.exp(-Math.max(0, dT - 70) / 420)) continue;
        const edge = m < thr + .06; // borde de la masa: más bajo y con sotobosque
        // bosquete: varios árboles juntos (copas que se tocan) en lugar de ejemplares equiespaciados
        const nC = 2 + Math.floor(R() * (edge ? 3 : 6));
        for (let c2 = 0; c2 < nC && placed.length < nT; c2++) {
          const a2 = R() * 6.283, d2 = c2 ? 4 + R() * 7 : 0;
          if (tryPlace(x + Math.cos(a2) * d2, z + Math.sin(a2) * d2, edge ? .7 + R() * .3 : .85 + R() * .45) && edge && R() < .6) shrubs.push([x + (R() - .5) * 14, z + (R() - .5) * 14]);
        }
      } else if (f < .97) { // cortina tras el muro
        const i = Math.floor(R() * N), sd = R() < .5 ? -1 : 1;
        const W = sd > 0 ? wallR[i] : wallL[i];
        const [x, , z] = P(i, sd * (W + 24 + Math.pow(R(), 1.6) * 70));
        if (forestM(x, z) < thr - .14) continue; // también la cortina tiene huecos
        if (tryPlace(x, z, .8 + R() * .4) && R() < .35) { const [x2, , z2] = P(i, sd * (W + 16 + R() * 6)); shrubs.push([x2, z2]); }
      } else { // ejemplares sueltos en praderas
        const a = R() * Math.PI * 2, rd = Math.sqrt(R()) * (inner + 600);
        tryPlace(cx + Math.cos(a) * rd, cz + Math.sin(a) * rd, .9 + R() * .5);
      }
    }
    // sotobosque: árboles jóvenes / arbustos (mismo atlas, escala pequeña), solo fuera del desierto
    if (kind !== 'palmera' && quality !== 'baja') for (const [x, z] of shrubs) tryPlace(x, z, .22 + R() * .18);
    // dos mallas: árboles cerca de la pista (proyectan sombra sobre ella) y lejanos (sin pase de sombras)
    const near = [], far = [];
    for (const p of placed) { const nn = track.nearest(p[0], p[2], 4); (nn.i >= 0 && nn.d < 62 ? near : far).push(p); }
    const tint = night ? .55 : dusk ? .85 : 1;
    if (near.length) group.add(treeMesh(kind, near, R, quality, tint, quality !== 'baja'));
    if (far.length) group.add(treeMesh(kind, far, R, quality, tint, false));
    // sombra de contacto bajo cada árbol (fuera de la caja de sombras dinámica los árboles no "flotan"),
    // desplazada y alargada según la dirección del sol del preset
    if (placed.length && quality !== 'baja') {
      const pre = getPreset(def.hora, def.id);   // ficha: sol real
      const el = THREE.MathUtils.degToRad(night ? 80 : Math.max(12, pre.elev)), az = THREE.MathUtils.degToRad(pre.azim);
      const sd = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - el, az);
      const hl = new THREE.Vector2(-sd.x, -sd.z); const hlen = hl.length() || 1; hl.divideScalar(hlen);
      const stretch = Math.min(2.4, 1 / Math.tan(el));
      const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
      const bm = new THREE.MeshBasicMaterial({ map: A.blobTexture(), color: night ? '#000000' : '#0a1208', transparent: true, depthWrite: false, opacity: night ? .55 : dusk ? .6 : .72, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
      const im = new THREE.InstancedMesh(g, bm, placed.length);
      const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(hl.x, hl.y)), sc = new THREE.Vector3(), pp = new THREE.Vector3();
      placed.forEach(([x, y, z, s2], k) => {
        const hgt = 15 * s2, w = hgt * .62;
        const off = night ? 0 : hgt * .45 * Math.min(1.4, stretch * .5);
        pp.set(x + hl.x * off, y + .12, z + hl.y * off);
        sc.set(w, 1, w * (night ? 1 : 1 + stretch * .45));
        m4.compose(pp, qq, sc); im.setMatrixAt(k, m4);
      });
      im.computeBoundingSphere(); im.frustumCulled = false; im.renderOrder = 1; im.name = 'pista_sombras_arboles';
      group.add(im);
    }
  }

  // ================================================= MATAS DE HIERBA en los arcenes (tarjetas cruzadas instanciadas)
  if (Q.tufts && !urbano && !KIT) {
    const list = [];
    for (let t = 0; t < Q.tufts * 3 && list.length < Q.tufts; t++) {
      const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1;
      const surf = s > 0 ? track.surfR : track.surfL;
      if (!surf || surf[i] !== 0) continue;
      const W = s > 0 ? wallR[i] : wallL[i];
      const l0 = halfAt[i] + apron + .4, l1 = W - .5;
      if (l1 <= l0) continue;
      // más densas junto al muro y en el borde del asfalto
      const f = R(), lat = f < .35 ? l1 - R() * 1.5 : f < .6 ? l0 + R() * 1.2 : l0 + R() * (l1 - l0);
      const [x, y, z] = P(i, s * lat);
      list.push([x, y + .03, z]);
    }
    if (list.length) {
      const parts = [];
      for (let k = 0; k < 2; k++) { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, .5, 0); g.rotateY(k * Math.PI / 2 + .4); parts.push(g); }
      const geo = mergeGeometries(parts);
      const nr = geo.attributes.normal; for (let k = 0; k < nr.count; k++) nr.setXYZ(k, 0, 1, 0);
      const mat = new THREE.MeshLambertMaterial({ map: T.grassTuftTexture(), alphaTest: .5, side: THREE.DoubleSide, alphaToCoverage: (quality === 'alta' || quality === 'ultra') });
      mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
      mat.customProgramCacheKey = () => 'matas';
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
      const base = suelo === 'desierto' ? [.62, .54, .36] : suelo === 'dunas' ? [.52, .56, .36] : [.27, .33, .19];
      const nt = night ? .6 : 1;
      list.forEach(([x, y, z], k) => {
        q.setFromAxisAngle(up, R() * 6.28);
        const w = .5 + R() * .6, h = suelo === 'dunas' ? .5 + R() * .45 : .22 + R() * .3;
        sc.set(w, h, w); pos.set(x, y, z); m4.compose(pos, q, sc); im.setMatrixAt(k, m4);
        const v = (.8 + R() * .35) * nt; col.setRGB(base[0] * v, base[1] * v, base[2] * v); im.setColorAt(k, col);
      });
      im.computeBoundingSphere();
      im.frustumCulled = false; im.name = 'pista_matas';
      group.add(im);
    }
  }

  // ================================================= HORIZONTE: capas con perspectiva aérea + hilera de bosque
  // tres anillos de relieve a distintas distancias (cada vez más fundidos con la niebla/horizonte) y, en circuitos
  // arbolados, una hilera de bosque texturizada que cierra la vista entre el terreno cercano y los montes.
  {
    const pre = getPreset(def.hora, def.id);   // ficha
    const fogC = new THREE.Color(pre.fog), hzC = new THREE.Color(pre.horizon);
    const baseC = suelo === 'desierto' || suelo === 'dunas' ? C('#a89272') : suelo === 'ciudad' ? C('#6a7078') : C('#3f4f3c');
    const HG = new Geo();
    const amp = tema.montes ?? (def.id === 'montecarlo' ? 520 : suelo === 'desierto' ? 40 : suelo === 'dunas' ? 30 : def.id === 'spa' ? 220 : 140 * colina + 40);
    const seg = 160;
    const ph = def.id.charCodeAt(0) * .13;
    const layers = [[outer * .92, 1, .58], [outer * .7, .62, .4], [outer * .5, .36, .24]]; // [radio, amplitud, mezcla con niebla]
    for (const [rad, ka, fogMix] of layers) {
      const col = baseC.clone().lerp(fogC, fogMix).lerp(hzC, fogMix * .3);
      if (night) col.multiplyScalar(.25);
      let prev = null;
      for (let k = 0; k <= seg; k++) {
        const a = k / seg * Math.PI * 2;
        const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
        // silueta: ondulación + crestas (valor absoluto) para perfiles más naturales
        let h = .45 + .3 * Math.sin(a * 3 + 1.1 + ph * ka) + .16 * Math.sin(a * 7 + .3 + ph) + .1 * (1 - Math.abs(Math.sin(a * 13 + ph * 2))) + .05 * Math.sin(a * 31 + ph);
        h = Math.max(-40, dem(x, z) - ymean) + h * (suelo === 'desierto' || suelo === 'dunas' ? 5 : 16) * (dem(x, z) < waterLevel + 1 ? 0 : 1); void amp; // relieve real lejano + arbolado
        const top = col.clone().multiplyScalar(1.04), bot = col.clone().lerp(fogC, .25);
        const row = [HG.v(x, ymean - 60, z, 0, 0, bot.r, bot.g, bot.b), HG.v(x, ymean + h, z, 0, 0, top.r, top.g, top.b)];
        if (prev) HG.quadF(prev[0], row[0], row[1], prev[1], cx - x, 0, cz - z);
        prev = row;
      }
    }
    const hm = new THREE.Mesh(HG.build(false), new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }));
    hm.geometry.computeVertexNormals(); hm.name = 'pista_horizonte';
    group.add(hm);
    // hilera de bosque lejana (cinta vertical que sigue el terreno), solo en circuitos con arbolado no urbano
    const kindB = tema.bosque || (suelo === 'desierto' ? 'palmera' : 'caduco');
    if (suelo !== 'ciudad' && (tema.arboles ?? .6) > .3 && quality !== 'baja' && !KIT) {
      const BG = new Geo();
      for (const [rad0, hgt, shade] of [[inner + 260, 26, .78], [inner + 820, 34, .62]]) {
        let prev = null, u = 0;
        const segB = 220;
        for (let k = 0; k <= segB; k++) {
          const a = k / segB * Math.PI * 2;
          const rr = rad0 * (1 + .06 * Math.sin(a * 5 + ph) + .03 * Math.sin(a * 11));
          const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
          if (prev) u += Math.hypot(x - prev[2], z - prev[3]) / 90;
          const gy = track.heightAt(x, z), hh = hgt * (.8 + .35 * Math.sin(a * 9 + ph * 3));
          const c0 = shade * (night ? .35 : dusk ? .8 : 1);
          const ids = [BG.v(x, gy - 2, z, u, 0, c0, c0, c0), BG.v(x, gy + hh, z, u, 1, c0, c0, c0)];
          if (prev) BG.quadF(prev[0], ids[0], ids[1], prev[1], cx - x, 0, cz - z);
          prev = [ids[0], ids[1], x, z];
        }
      }
      const bm = new THREE.MeshLambertMaterial({ map: A.forestBandTexture(kindB), vertexColors: true, alphaTest: .45, side: THREE.DoubleSide, alphaToCoverage: quality === 'alta' || quality === 'ultra' });
      const bmesh = new THREE.Mesh(BG.build(false), bm);
      { const nr = new Float32Array(BG.count * 3); for (let k = 0; k < BG.count; k++) nr[k * 3 + 1] = 1; bmesh.geometry.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); }
      bmesh.name = 'pista_bosque_lejano';
      group.add(bmesh);
    }
  }

  // ================================================= volcar capas
  const order = ['ground', 'grass', 'runoff', 'paint', 'gravel', 'edge', 'road', 'kerb', 'kpaint', 'barrier', 'fence', 'struct', 'pit', 'atlas', 'facade', 'lamp'];
  for (const k of order) {
    if (!G[k]?.count) continue;
    const geo = G[k].build();
    const mesh = KIT && CON_TROZOS.has(k) ? mallaPorTrozos(geo, M[k]) : new THREE.Mesh(geo, M[k]);
    mesh.receiveShadow = ['ground', 'grass', 'runoff', 'paint', 'gravel', 'edge', 'road', 'kerb', 'kpaint', 'barrier', 'struct', 'pit', 'atlas'].includes(k);
    if (k === 'edge') mesh.renderOrder = 1;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.name = 'pista_' + k;
    group.add(mesh);
  }
  if (LAB) for (const [k, mk] of [['labStandS', 'struct'], ['labStandA', 'atlas']]) {
    if (!G[k].count) continue;
    const mesh = new THREE.Mesh(G[k].build(), M[mk]);
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.name = 'pista_gradas_' + mk; mesh.userData.labCat = 'arch';
    group.add(mesh);
  }
  group.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.name.startsWith('pista_')) o.frustumCulled = true; });
}

let _waterN = null;
// ---------------- árboles: tarjetas cruzadas (3 planos a 60°) instanciadas sobre un atlas con alfa.
// Cada instancia elige celda del atlas (atributo aCell) según la especie del circuito; normales
// "esféricas" para que la copa se sombree como un volumen (lado al sol más claro).
const TREE_SETS = {
  caduco: [0, 0, 1, 1, 0, 1, 7], conifera: [4, 4, 5, 4, 5, 4, 1], mixto: [0, 1, 5, 5, 4, 0, 1],
  palmera: [6], eucalipto: [2, 2, 2, 0, 2], tropical: [3, 3, 0, 6, 1, 3]
};
const TREE_H = [13, 15, 21, 14, 21, 17, 13, 19];
let _cardGeo = null;
function treeCardGeo() {
  if (_cardGeo) return _cardGeo;
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(1, 1, 2, 2);
    g.translate(0, .5, 0); g.rotateY(k * Math.PI / 3);
    parts.push(g);
  }
  const g = mergeGeometries(parts);
  const pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const v = new THREE.Vector3(x * 1.6, (y - .45) * 1.3 + .35, z * 1.6).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeBoundingSphere();
  _cardGeo = g;
  return g;
}
function treeMaterialPatch(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCanopy = uv.y;\n#ifdef USE_MAP\nvMapUv = vMapUv * vec2(.25, .5) + aCell;\n#endif')
      .replace('#include <common>', '#include <common>\nvarying float vCanopy;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCanopy;');
    // oclusión de copa: base e interior más oscuros, cima algo más clara (volumen sin coste de geometría)
    if (sh.fragmentShader.includes('#include <map_fragment>'))
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(.52, 1.1, smoothstep(.04, .9, vCanopy));');
    if (sh.fragmentShader.includes('#include <normal_fragment_begin>'))
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'arbolAtlas';
  return mat;
}
function treeMesh(kind, placed, R, quality, tint = 1, shadows = false) {
  const set = TREE_SETS[kind] || TREE_SETS.caduco;
  const atlas = T.simTreeAtlas();
  const mat = treeMaterialPatch(new THREE.MeshLambertMaterial({ map: atlas, side: THREE.DoubleSide, alphaTest: (quality === 'alta' || quality === 'ultra') ? .4 : .45, alphaToCoverage: (quality === 'alta' || quality === 'ultra') }));
  const geo = treeCardGeo().clone();
  const cells = new Float32Array(placed.length * 2);
  const im = new THREE.InstancedMesh(geo, mat, placed.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const colr = new THREE.Color();
  placed.forEach(([x, y, z, s], k) => {
    const cell = set[Math.floor(R() * set.length)];
    cells[k * 2] = (cell % 4) * .25; cells[k * 2 + 1] = cell < 4 ? .5 : 0;
    q.setFromAxisAngle(up, R() * 6.28);
    const h = TREE_H[cell] * s * (.85 + R() * .3), w = h * (.9 + R() * .25);
    sc.set(w, h, w); pos.set(x, y - .3, z);
    m4.compose(pos, q, sc); im.setMatrixAt(k, m4);
    const v = (.82 + R() * .3) * tint; colr.setRGB(v * (.94 + R() * .14), v * (.97 + R() * .06), v * (.9 + R() * .12));
    im.setColorAt(k, colr);
  });
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.frustumCulled = false;
  if (shadows) {
    im.castShadow = true;
    im.customDepthMaterial = treeMaterialPatch(new THREE.MeshDepthMaterial({ map: atlas, alphaTest: .5, depthPacking: THREE.RGBADepthPacking }));
  }
  im.receiveShadow = false;
  im.name = 'pista_arboles';
  return im;
}
