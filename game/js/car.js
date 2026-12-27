// API de los coches. Los modelos buenos se hacen en Blender (carGlb.js, assets/car_f1.glb y car_f2.glb: F1 2026 y F2);
// main.js espera a preloadCars() y buildCar() los usa. Si el GLB no está, se construye el coche procedural de este archivo.
//
// Monoplaza procedural de la era efecto suelo (reglamento 2022-2025), pensado para rendimiento.
// Medidas reales: 5,60 m de largo, 2,00 m de ancho, batalla 3,60 m, altura 0,95 m, ruedas 18" (Ø 720 mm).
//
// Rendimiento (por coche):
// - 3 LOD de carrocería (THREE.LOD): alto (< 18 m), medio (< 60 m) y lejano (1 sola malla, 1 draw call).
// - Alto: pintura + carbono + "trim" (paleta) + luces + escape + ruedas instanciadas + sombra = 7 draw calls.
// - Sin onBeforeCompile ni shaders propios: la librea se proyecta por cara (vista superior / laterales) en
//   UV normales; la oclusión ambiental va horneada en colores de vértice; los negros/metales/cristales
//   comparten un material con una textura-paleta diminuta (color + rugosidad/metalicidad).
// - Geometría compartida entre los 10 coches; texturas por equipo: 1024 px (jugador) / 512 px (rivales).
import { OFFICIAL } from './liveries.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures.js';
import { mostrarReglaje } from './aeroCircuito.js';
import { preloadGlb, glbReady, preloadLogos, glbKit, buildGlbCar, setCompoundV2, applyDamageV2, debrisMesh, COMPOUNDS, compoundName, setStockDriverV2 } from './carGlb.js';

const FONT = '"Titillium Web", "Saira", "Arial", sans-serif';
const R_WHEEL = .36, R_RIM = .2286;                   // neumático 720 mm, llanta 18"
const Z_FA = 1.8, Z_RA = -1.8;                        // ejes (batalla 3,6 m)
const X_FW = .8, W_FW = .305, X_RW = .78, W_RW = .405; // vías y anchos de neumático
// distancias de LOD según calidad (metros con un campo de visión de 50°); se leen al construir cada coche
const LOD_DIST = { baja: [9, 26], media: [13, 36], alta: [16, 46], ultra: [26, 90] };
const lodDist = () => LOD_DIST[T.getQuality()] || LOD_DIST.alta;

// ======================================================================================
// utilidades de geometría
// ======================================================================================
let LODQ = 1;
const q = (n, min = 3, mult = 1) => Math.max(min, Math.round(n * LODQ / mult) * mult);
const cr = (p0, p1, p2, p3, t) => {
  const t2 = t * t, t3 = t2 * t;
  return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
};
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const KEYDEF = { x: 0, nT: 2.5, nB: 2.5, uc: 0, ucp: 1, sl: 0, dz: 0 };
const norm = keys => keys.map(k => ({ ...KEYDEF, ...k }));

function interpKeys(keys, sub) {
  const out = [], names = Object.keys(keys[0]), K = keys.length;
  for (let i = 0; i < K - 1; i++) {
    const n = i === K - 2 ? sub + 1 : sub;
    for (let j = 0; j < n; j++) {
      const t = j / sub, r = {};
      for (const k of names) {
        const g = qq => keys[Math.max(0, Math.min(K - 1, qq))][k];
        r[k] = cr(g(i - 1), g(i), g(i + 1), g(i + 2), t);
      }
      out.push(r);
    }
  }
  return out;
}
// interpolación lineal de claves en z (para pintar la librea con la misma forma que la geometría)
function keyAt(keys, z) {
  if (z > keys[0].z || z < keys[keys.length - 1].z) return null;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (z <= a.z && z >= b.z) {
      const t = (a.z - z) / (a.z - b.z), r = {};
      for (const k in a) r[k] = lerp(a[k], b[k], t);
      return r;
    }
  }
  return null;
}

// loft superelíptico: mitades superior/inferior independientes, socavado (uc), pendiente lateral (sl)
function loft(keys, { seg = 32, sub = 4, cap0 = true, cap1 = true } = {}) {
  seg = q(seg, 8, 4); sub = q(sub, 1);
  const rings = interpKeys(keys, sub);
  const pos = [], idx = [], row = seg + 1;
  rings.forEach(s => {
    const w = Math.max(.002, s.w), hT = Math.max(.002, s.hT), hB = Math.max(.002, s.hB);
    for (let k = 0; k <= seg; k++) {
      const th = -Math.PI / 2 + (k / seg) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      let px, py, pz = s.z;
      if (sn >= 0) {
        px = Math.sign(c) * Math.pow(Math.abs(c), 2 / s.nT) * w;
        py = Math.pow(sn, 2 / s.nT) * hT;
        if (s.sl) py += s.sl * hT * (px / w) * Math.min(1, sn * 3);
      } else {
        const as = -sn;
        px = Math.sign(c) * Math.pow(Math.abs(c), 2 / s.nB) * w * (1 - s.uc * Math.pow(as, s.ucp));
        py = -Math.pow(as, 2 / s.nB) * hB;
        if (s.dz) pz -= s.dz * Math.pow(as, .7);
      }
      pos.push(px + s.x, s.y + py, pz);
    }
  });
  for (let ri = 0; ri < rings.length - 1; ri++) for (let k = 0; k < seg; k++) {
    const a = ri * row + k, b = a + row;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const cap = (ri, flip) => {
    const base = pos.length / 3;
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < seg; k++) { cx += pos[(ri * row + k) * 3]; cy += pos[(ri * row + k) * 3 + 1]; cz += pos[(ri * row + k) * 3 + 2]; }
    pos.push(cx / seg, cy / seg, cz / seg);
    for (let k = 0; k < seg; k++) {
      const a = ri * row + k, b = ri * row + k + 1;
      if (flip) idx.push(base, b, a); else idx.push(base, a, b);
    }
  };
  if (cap0) cap(0, false);
  if (cap1) cap(rings.length - 1, true);
  return finishGeo(pos, idx);
}
function finishGeo(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// perfil alar cerrado (NACA 4 dígitos simplificado)
function airfoilLoop(thick = .12, camber = .05, N = 8) {
  N = q(N, 3);
  const up = [], lo = [];
  for (let i = 0; i <= N; i++) {
    const b = i / N, x = (1 - Math.cos(b * Math.PI)) / 2;
    const t = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4) + .004;
    const c = camber * 4 * x * (1 - x);
    up.push([x, c + t]); lo.push([x, c - t]);
  }
  const loop = [];
  for (let i = 0; i <= N; i++) loop.push(up[i]);
  for (let i = N - 1; i >= 1; i--) loop.push(lo[i]);
  return loop;
}
// ala: estaciones {x,y,z (borde de ataque), c (cuerda), p (ángulo, + = salida arriba)}
function wing(stations, loop, { caps = true } = {}) {
  const n = stations.length, L = loop.length, pos = [], idx = [];
  const P = stations.map(s => V(s.x, s.y, s.z)), tmp = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const s = stations[i];
    const Tn = V(0, 0, 0).subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
    const d0 = V(0, Math.sin(s.p), -Math.cos(s.p));
    const d = d0.clone().addScaledVector(Tn, -Tn.dot(d0)).normalize();
    const u = V(0, 0, 0).crossVectors(d, Tn).normalize();
    if (u.y < 0 || (Math.abs(u.y) < .3 && u.dot(V(0, Math.cos(s.p), Math.sin(s.p))) < 0)) u.negate();
    for (let k = 0; k <= L; k++) {
      const qq = loop[k % L];
      tmp.copy(P[i]).addScaledVector(d, qq[0] * s.c).addScaledVector(u, qq[1] * s.c);
      pos.push(tmp.x, tmp.y, tmp.z);
    }
  }
  const row = L + 1;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < L; k++) {
    const a = i * row + k, b = a + row;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  if (caps) for (const [i, flip] of [[0, true], [n - 1, false]]) {
    for (let k = 1; k < L - 1; k++) {
      const a = i * row, b = i * row + k, c = i * row + k + 1;
      if (flip) idx.push(a, b, c); else idx.push(a, c, b);
    }
  }
  return finishGeo(pos, idx);
}
function spanStations(x0, x1, n, fn) {
  n = q(n, 2);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = (1 - Math.cos(i / n * Math.PI)) / 2, x = x0 + (x1 - x0) * t;
    out.push({ x, ...fn(x) });
  }
  return out;
}
function ellipseTube(curve, segs, a, b, radial = 8, closed = false) {
  segs = q(segs, 4); radial = q(radial, 4);
  const fr = curve.computeFrenetFrames(segs, closed), pos = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const p = curve.getPointAt(i / segs), N = fr.normals[i], B = fr.binormals[i];
    for (let k = 0; k <= radial; k++) {
      const an = k / radial * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
      pos.push(p.x + N.x * ca * a + B.x * sa * b, p.y + N.y * ca * a + B.y * sa * b, p.z + N.z * ca * a + B.z * sa * b);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < segs; i++) for (let k = 0; k < radial; k++) {
    const o = i * row + k;
    idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1);
  }
  return finishGeo(pos, idx);
}
const _Z = V(0, 0, 1), _X = V(1, 0, 0);
function strut(a, b, thick, chord, segs = 6) {
  segs = q(segs, 4);
  const d = V(0, 0, 0).subVectors(b, a), len = d.length(); d.normalize();
  const g = new THREE.CylinderGeometry(1, 1, len, segs, 1, true);
  g.scale(thick / 2, 1, chord / 2);
  let z = _Z.clone().addScaledVector(d, -d.dot(_Z));
  if (z.lengthSq() < 1e-4) z = _X.clone().addScaledVector(d, -d.dot(_X));
  z.normalize();
  const x = V(0, 0, 0).crossVectors(d, z).normalize();
  const m = new THREE.Matrix4().makeBasis(x, d, z);
  m.setPosition(a.clone().add(b).multiplyScalar(.5));
  g.applyMatrix4(m);
  return g;
}
// placa extruida en el plano z-y (shape.x = -z, shape.y = y), grosor en x
function plate(drawFn, thick, xc, bevel = .003) {
  const sh = new THREE.Shape();
  drawFn(sh);
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(.001, thick - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: q(6, 2) });
  g.rotateY(Math.PI / 2);
  g.translate(xc - (thick - bevel * 2) / 2, 0, 0);
  return g;
}
function prep(g) {
  if (!g.index) {
    const n = g.attributes.position.count, a = new Uint32Array(n);
    for (let i = 0; i < n; i++) a[i] = i;
    g.setIndex(new THREE.BufferAttribute(a, 1));
  }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.clearGroups();
  return g;
}
function mirrorX(g) {
  const m = prep(g.clone());
  m.scale(-1, 1, 1);
  const ix = m.index.array;
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  m.computeVertexNormals();
  return m;
}

// ======================================================================================
// FORMAS PRINCIPALES (compartidas por geometría y librea)
// ======================================================================================
const CHASSIS = norm([
  // morro ancho y plano (tipo "cuchara") que apoya sobre el plano principal del alerón
  { z: 2.93, y: .122, w: .062, hT: .026, hB: .02, nT: 3, nB: 2.4 },
  { z: 2.88, y: .13, w: .09, hT: .044, hB: .032, nT: 3.4, nB: 2.6 },
  { z: 2.7, y: .162, w: .11, hT: .064, hB: .05, nT: 3.4, nB: 2.8 },
  { z: 2.45, y: .215, w: .125, hT: .085, hB: .066, nT: 3.2, nB: 3 },
  { z: 2.2, y: .275, w: .138, hT: .105, hB: .082, nT: 3, nB: 3 },
  { z: 1.85, y: .355, w: .16, hT: .15, hB: .12, nT: 3.1, nB: 3.2 },
  { z: 1.45, y: .405, w: .2, hT: .17, hB: .16, nT: 3.4, nB: 3.6 },
  { z: 1.0, y: .435, w: .25, hT: .195, hB: .21, nT: 3.4, nB: 4.2 },
  { z: .6, y: .45, w: .31, hT: .2, hB: .27, nT: 3.6, nB: 5 },
  { z: .2, y: .455, w: .36, hT: .205, hB: .3, nT: 4, nB: 5.5 },
  { z: -.25, y: .455, w: .38, hT: .21, hB: .31, nT: 4, nB: 5.5 },
  { z: -.75, y: .44, w: .36, hT: .2, hB: .3, nT: 3.8, nB: 5 },
  { z: -1.1, y: .42, w: .3, hT: .17, hB: .27, nT: 3.4, nB: 5 }
]);
const COVER = norm([
  { z: -.15, y: .868, w: .07, hT: .06, hB: .08, nT: 2.2, nB: 2.6 },
  { z: -.22, y: .862, w: .1, hT: .08, hB: .12, nT: 2.4, nB: 2.8 },
  { z: -.45, y: .79, w: .18, hT: .125, hB: .22, nT: 2.6, nB: 3.2 },
  { z: -.75, y: .7, w: .25, hT: .155, hB: .29, nT: 2.8, nB: 3.6 },
  { z: -1.15, y: .61, w: .25, hT: .145, hB: .28, nT: 2.8, nB: 3.6 },
  { z: -1.6, y: .53, w: .18, hT: .115, hB: .24, nT: 2.6, nB: 3.2 },
  { z: -2.0, y: .47, w: .115, hT: .082, hB: .18, nT: 2.4, nB: 3 },
  { z: -2.3, y: .43, w: .068, hT: .055, hB: .11, nT: 2.2, nB: 2.6 },
  { z: -2.42, y: .42, w: .03, hT: .028, hB: .055, nT: 2.2, nB: 2.2 }
]);
// pontones "downwash": hombro alto delante que cae hacia atrás, socavado profundo y boca estrecha
const POD = norm([
  { z: .6, x: .585, y: .51, w: .14, hT: .085, hB: .1, nT: 4, nB: 2.6, uc: .3, sl: 0, dz: .1 },
  { z: .5, x: .595, y: .5, w: .18, hT: .12, hB: .2, nT: 4.4, nB: 2.6, uc: .5, sl: -.05, dz: .06 },
  { z: .2, x: .6, y: .475, w: .2, hT: .145, hB: .27, nT: 4.4, nB: 2.4, uc: .63, sl: -.15 },
  { z: -.2, x: .575, y: .44, w: .2, hT: .14, hB: .275, nT: 4, nB: 2.4, uc: .65, sl: -.3 },
  { z: -.65, x: .5, y: .38, w: .19, hT: .1, hB: .25, nT: 3.6, nB: 2.4, uc: .56, sl: -.35 },
  { z: -1.1, x: .4, y: .32, w: .16, hT: .075, hB: .21, nT: 3.2, nB: 2.4, uc: .4, sl: -.3 },
  { z: -1.5, x: .3, y: .28, w: .11, hT: .06, hB: .17, nT: 2.8, nB: 2.4, uc: .22, sl: -.1 },
  { z: -1.8, x: .22, y: .255, w: .055, hT: .04, hB: .13, nT: 2.4, nB: 2.4, uc: 0, sl: 0 }
]);
const topOf = (k, dx) => { const a = Math.abs(dx); if (!k || a >= k.w) return -1; return k.y + k.hT * Math.pow(1 - Math.pow(a / k.w, k.nT), 1 / k.nT); };

// alerón delantero: 4 elementos que suben y se curvan hacia la placa
const FW_TIP = x => Math.pow(ss(.4, .97, Math.abs(x)), 1.5);
const FW_ELS = [
  x => ({ y: .07 + .02 * FW_TIP(x), z: 2.92 - .05 * Math.abs(x), c: .3 - .05 * FW_TIP(x), p: .03 + .08 * FW_TIP(x) }),
  x => ({ y: .112 + .06 * FW_TIP(x), z: 2.66 - .08 * Math.abs(x), c: .17, p: .22 + .3 * FW_TIP(x) }),
  x => ({ y: .15 + .09 * FW_TIP(x), z: 2.53 - .1 * Math.abs(x), c: .14, p: .38 + .32 * FW_TIP(x) }),
  x => ({ y: .188 + .115 * FW_TIP(x), z: 2.42 - .11 * Math.abs(x), c: .11, p: .55 + .32 * FW_TIP(x) })
];
// alerón trasero
const RW_MAIN = x => ({ y: .745 + .025 * (1 - ss(.3, .5, Math.abs(x))), z: -2.2, c: .3, p: .14 });
const RW_FLAP = x => ({ y: .8 + .01 * (1 - ss(.3, .5, Math.abs(x))), z: -2.43, c: .22, p: .7 });

// ======================================================================================
// GEOMETRÍA DE LA CARROCERÍA
// roles: paint (librea proyectada), helmet, carbon, trim:<celda>, light, exhaust, tyre (sólo lejano)
// ======================================================================================
const TEMPLATES = {};
function bodyTemplate(level) {
  if (TEMPLATES[level]) return TEMPLATES[level];
  // 'hero': coche protagonista del menú/garaje (mismo diseño que 'hi' con el doble de teselado: sin facetas visibles)
  const HERO = level === 'hero', HI = level === 'hi' || HERO, FAR = level === 'far';
  LODQ = HERO ? 2.2 : HI ? 1 : FAR ? .2 : .45;
  const parts = [];
  const add = (role, g) => parts.push({ role, g: prep(g) });
  const both = (role, g) => { add(role, g); add(role, mirrorX(g)); };

  // ---------- monocasco + morro ----------
  add('paint', loft(CHASSIS, { seg: 32, sub: 4 }));
  // ---------- cubierta motor con toma sobre el piloto ----------
  add('paint', loft(COVER, { seg: 28, sub: 4 }));
  if (!FAR) {
    const s = new THREE.Shape();
    s.moveTo(-.06, .82); s.quadraticCurveTo(-.07, .925, 0, .935); s.quadraticCurveTo(.07, .925, .06, .82); s.quadraticCurveTo(0, .805, -.06, .82);
    const g = new THREE.ShapeGeometry(s, q(6, 2)); g.translate(0, 0, -.148); add('trim:matte', g);
    // aleta de tiburón (baja, como en 2022+): sigue el techo de la cubierta
    add('paint', plate(sh => {
      const zs = [-.42, -.7, -1.0, -1.3, -1.6, -1.85];
      zs.forEach((z, i) => { const y = topOf(keyAt(COVER, z), 0) + (i === 0 ? .005 : .055 - i * .004); i ? sh.lineTo(-z, y) : sh.moveTo(-z, y); });
      for (let i = zs.length - 1; i >= 0; i--) sh.lineTo(-zs[i], topOf(keyAt(COVER, zs[i]), 0) - .04);
      sh.closePath();
    }, .01, 0, 0));
  }
  // ---------- pontones ----------
  both('paint', loft(POD, { seg: 28, sub: 4, cap0: false, cap1: true }));
  if (!FAR) {
    // garganta oscura de la toma (boca estrecha)
    const k0 = POD[0], k1 = POD[1];
    both('trim:matte', loft([
      { ...k0, z: .585, w: k0.w * .9, hT: k0.hT * .85, hB: k0.hB * .85, sl: 0 },
      { ...k1, z: .45, w: k1.w * .75, hT: k1.hT * .7, hB: k1.hB * .65, dz: 0, sl: 0 },
      { ...k1, z: .3, w: k1.w * .5, hT: k1.hT * .5, hB: k1.hB * .4, dz: 0, sl: 0 }
    ], { seg: 16, sub: 2, cap0: true, cap1: true }));
  }
  if (HI) {
    // labio de la boca del pontón
    const lip = [], s = POD[0], seg = 28;
    for (let k = 0; k < seg; k++) {
      const th = -Math.PI / 2 + (k / seg) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      let px, py, pz = s.z;
      if (sn >= 0) { px = Math.sign(c) * Math.pow(Math.abs(c), 2 / s.nT) * s.w; py = Math.pow(sn, 2 / s.nT) * s.hT; }
      else { const as = -sn; px = Math.sign(c) * Math.pow(Math.abs(c), 2 / s.nB) * s.w * (1 - s.uc * Math.pow(as, s.ucp)); py = -Math.pow(as, 2 / s.nB) * s.hB; pz -= s.dz * Math.pow(as, .7); }
      lip.push(V(px + s.x, s.y + py, pz));
    }
    both('paint', ellipseTube(new THREE.CatmullRomCurve3(lip, true), 36, .01, .01, 5, true));
  }

  // ---------- espejos con soporte ----------
  if (!FAR) {
    const hous = new RoundedBoxGeometry(.2, .058, .09, HI ? 2 : 1, .024);
    { const a = hous.attributes.position; for (let i = 0; i < a.count; i++) { const z = a.getZ(i), y = a.getY(i), x = a.getX(i); const k = z > 0 ? 1 - z * 3.2 : 1; a.setY(i, y * k); a.setX(i, x * (z > 0 ? 1 - z * .9 : 1)); } hous.computeVertexNormals(); }
    hous.rotateZ(-.1); hous.translate(.66, .73, .5);
    both('paint', hous);
    const gl = new THREE.PlaneGeometry(.18, .042); gl.rotateY(Math.PI); gl.rotateZ(-.1); gl.translate(.66, .73, .4545);
    both('trim:glass', gl);
    both('carbon', strut(V(.56, .61, .55), V(.63, .72, .51), .008, .06));
    if (HI) both('carbon', strut(V(.66, .6, .58), V(.7, .715, .52), .008, .05));
  }

  // ---------- cockpit ----------
  {
    const ell = [];
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ell.push(V(Math.cos(a) * .25, .66 + Math.max(0, Math.sin(a)) * .015, .05 + Math.sin(a) * .42)); }
    if (!FAR) add('trim:matte', ellipseTube(new THREE.CatmullRomCurve3(ell, true), 40, .026, .02, 6, true));
    const hole = new THREE.CircleGeometry(1, q(32, 8)); hole.scale(.245, .415, 1); hole.rotateX(-Math.PI / 2); hole.translate(0, .667, .05);
    add('trim:matte', hole);
    if (!FAR) for (const sx of [-1, 1]) { const hr = new RoundedBoxGeometry(.1, .085, .3, 1, .03); hr.translate(sx * .175, .685, -.12); add('trim:matte', hr); }
    if (HI) {
      const SW = g => { g.rotateX(-.5); g.translate(0, .705, .4); return g; };
      add('carbon', SW(new RoundedBoxGeometry(.2, .09, .03, 1, .012)));
      for (const sx of [-1, 1]) {
        const gr = new THREE.CapsuleGeometry(.024, .08, 2, 6); gr.rotateZ(sx * .18); gr.translate(sx * .118, -.004, -.004); add('trim:suit', SW(gr));
      }
      const scr = new THREE.PlaneGeometry(.1, .05); scr.rotateY(Math.PI); scr.translate(0, .005, -.0165); add('trim:screen', SW(scr));
      add('trim:matte', strut(V(0, .69, .41), V(0, .58, .75), .03, .03));
    }
  }

  // ---------- halo de titanio (carenado) ----------
  {
    const c = new THREE.CatmullRomCurve3([
      V(-.29, .655, -.38), V(-.31, .79, -.2), V(-.282, .875, .02), V(-.18, .915, .22), V(0, .925, .3),
      V(.18, .915, .22), V(.282, .875, .02), V(.31, .79, -.2), V(.29, .655, -.38)
    ], false, 'centripetal');
    add('paint', ellipseTube(c, 36, .036, .024, 8));
    const p = new THREE.CatmullRomCurve3([V(0, .925, .3), V(0, .895, .4), V(0, .775, .5), V(0, .64, .56)]);
    add('paint', ellipseTube(p, 10, .03, .022, 8));
  }

  // ---------- piloto ----------
  {
    const h = new THREE.SphereGeometry(.135, q(20, 6), q(12, 4));
    h.scale(1, 1.02, 1.14); h.translate(0, .783, 0);
    add('helmet', h);
    if (!FAR) {
      const v = new THREE.SphereGeometry(.137, q(16, 6), 4, -Math.PI * .34, Math.PI * .68, Math.PI * .4, Math.PI * .17);
      v.scale(1, 1.02, 1.14); v.translate(0, .783, 0);
      add('trim:visor', v);
      const sh = new RoundedBoxGeometry(.36, .1, .2, 1, .04); sh.translate(0, .665, -.04); add('trim:suit', sh);
    }
  }
  // T-cam (color en la librea) y antena
  if (!FAR) {
    const g = new RoundedBoxGeometry(.075, .042, .12, 1, .014); g.translate(0, .965, -.28); add('paint', g);
    if (HI) { const a = new THREE.CylinderGeometry(.006, .006, .14, 4); a.translate(0, 1.0, -.44); add('trim:gloss', a); }
  }
  if (HI) { // cámaras del morro y Pitot
    for (const sx of [-1, 1]) { const cp = new THREE.CapsuleGeometry(.02, .06, 2, 6); cp.rotateX(Math.PI / 2); cp.translate(sx * .19, .47, 1.8); add('trim:gloss', cp); }
    const pt = new THREE.CylinderGeometry(.004, .006, .16, 4); pt.rotateX(Math.PI / 2); pt.translate(0, .17, 2.92); add('trim:metal', pt);
  }

  // ---------- suelo, borde, vallas, plano y difusor (carbono) ----------
  {
    const s = new THREE.Shape();
    const half = [[.2, 1.25], [.5, 1.12], [.74, .86], [.88, .45], [.92, 0], [.93, -.9], [.9, -1.3], [.66, -1.42], [.6, -1.6], [.58, -2.0], [.55, -2.3]];
    s.moveTo(-half[0][0], half[0][1]);
    for (const [x, z] of half) s.lineTo(x, z);
    for (let i = half.length - 1; i >= 0; i--) s.lineTo(-half[i][0], half[i][1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: false, curveSegments: 2 });
    g.rotateX(Math.PI / 2); g.translate(0, .09, 0);
    add('carbon', g);
    if (!FAR) for (const sx of [-1, 1]) {
      // borde del suelo enrollado (edge wing)
      const c = new THREE.CatmullRomCurve3([V(sx * .87, .11, .45), V(sx * .91, .125, .05), V(sx * .935, .13, -.4), V(sx * .935, .125, -.9), V(sx * .9, .115, -1.28)]);
      add('carbon', ellipseTube(c, 14, .03, .012, 6));
      if (HI) add('carbon', wing(spanStations(sx > 0 ? .66 : -.9, sx > 0 ? .9 : -.66, 3, () => ({ y: .15, z: -1.18, c: .18, p: .35 })), airfoilLoop(.1, .06, 4)));
    }
    if (HI) for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = sx * (.27 + i * .11);
      add('carbon', plate(sh => {
        sh.moveTo(-1.25, .09); sh.quadraticCurveTo(-1.08, .27 - i * .02, -.7, .28 - i * .025); sh.lineTo(-.4, .28 - i * .025); sh.lineTo(-.4, .09); sh.closePath();
      }, .008, x, 0));
    }
    if (!FAR) { const pl = new THREE.BoxGeometry(.3, .025, 2.6); pl.translate(0, .068, -.2); add('trim:matte', pl); }
    // techo del difusor (sale a 0,35 m)
    const dpos = [], didx = [], NZ = HI ? 8 : 3, NX = HI ? 8 : 2;
    for (let i = 0; i <= NZ; i++) {
      const t = i / NZ, z = -1.45 - t * .85, y = .09 + Math.pow(t, 1.6) * .26;
      for (let j = 0; j <= NX; j++) { const x = -.57 + j / NX * 1.14; dpos.push(x, y + (HI ? Math.cos(x * 10.8) * .012 * t : 0), z); }
    }
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NX; j++) { const a = i * (NX + 1) + j, b = a + NX + 1; didx.push(a, b, a + 1, a + 1, b, b + 1); }
    add('carbon', finishGeo(dpos, didx));
    if (!FAR) for (const x of (HI ? [-.58, -.29, 0, .29, .58] : [-.58, .58])) {
      add('carbon', plate(sh => {
        sh.moveTo(1.45, .09); sh.quadraticCurveTo(1.9, .095, 2.3, .35 + (Math.abs(x) > .5 ? .05 : 0)); sh.lineTo(2.3, .07); sh.lineTo(1.45, .07); sh.closePath();
      }, Math.abs(x) > .5 ? .014 : .008, x, 0));
    }
  }

  // ---------- estructura trasera, escape, luces ----------
  add('carbon', loft(norm([
    { z: -1.8, y: .34, w: .15, hT: .11, hB: .13, nT: 2.6, nB: 2.6 },
    { z: -2.25, y: .35, w: .095, hT: .08, hB: .095, nT: 2.6, nB: 2.6 },
    { z: -2.55, y: .34, w: .065, hT: .06, hB: .07, nT: 2.8, nB: 2.8 },
    { z: -2.6, y: .34, w: .06, hT: .055, hB: .065, nT: 2.8, nB: 2.8 }
  ]), { seg: 16, sub: 2 }));
  if (!FAR) {
    const ex = new THREE.CylinderGeometry(.04, .046, .16, q(14, 6), 1, true); ex.rotateX(Math.PI / 2); ex.translate(0, .47, -2.42); add('trim:metal', ex);
    const exi = new THREE.CircleGeometry(.038, q(14, 6)); exi.rotateY(Math.PI); exi.translate(0, .47, -2.48); add('exhaust', exi);
    const lt = new THREE.BoxGeometry(.11, .05, .02); lt.translate(0, .34, -2.605); add('light', lt);
    if (HI) { const hs = new THREE.CylinderGeometry(.06, .07, .3, 8, 1, true, Math.PI * .5, Math.PI); hs.rotateX(Math.PI / 2); hs.translate(0, .49, -2.2); add('trim:gold', hs); }
  }

  // ---------- alerón delantero ----------
  {
    const lp = airfoilLoop(.075, .05, 6);
    const els = FAR ? [FW_ELS[0], FW_ELS[2]] : FW_ELS;
    const nSt = HI ? 26 : 16;
    // plano principal en carbono visto; flaps pintados con la librea
    els.forEach((fn, i) => add(i === 0 ? 'carbon' : 'paint', wing(spanStations(-.975, .975, nSt, fn), lp)));
    if (HI) for (const sx of [-1, 1]) {
      // canard exterior junto a la placa y ajustador de flap (detalle fino)
      add('carbon', wing(spanStations(sx > 0 ? .74 : -.95, sx > 0 ? .95 : -.74, 4, x => ({ y: .27 + .03 * ss(.74, .95, Math.abs(x)), z: 2.62, c: .09, p: .6 })), airfoilLoop(.08, .05, 4)));
      add('trim:metal', strut(V(sx * .34, .13, 2.5), V(sx * .34, .2, 2.4), .006, .03, 4));
    }
    // pilares del morro sobre el plano principal
    if (!FAR) for (const sx of [-1, 1]) add('carbon', plate(sh => { sh.moveTo(-2.9, .085); sh.lineTo(-2.62, .085); sh.lineTo(-2.66, .15); sh.lineTo(-2.86, .13); sh.closePath(); }, .012, sx * .075, 0));
    for (const sx of [-1, 1]) {
      add('paint', plate(sh => {
        sh.moveTo(-2.96, .03); sh.quadraticCurveTo(-2.98, .17, -2.83, .21); sh.lineTo(-2.46, .34); sh.quadraticCurveTo(-2.28, .37, -2.29, .29); sh.lineTo(-2.33, .035); sh.closePath();
      }, .016, sx * .985, HI ? .004 : 0));
      if (!FAR) add('carbon', plate(sh => { sh.moveTo(-2.92, .028); sh.lineTo(-2.36, .028); sh.lineTo(-2.36, .044); sh.lineTo(-2.92, .044); sh.closePath(); }, .08, sx * .945, 0));
    }
    if (!FAR) for (const sx of [-1, 1]) add('carbon', strut(V(sx * .05, .095, 2.8), V(sx * .045, .14, 2.72), .012, .09));
  }

  // ---------- alerón trasero (placas lisas 2022+) y beam wing ----------
  {
    const lp = airfoilLoop(.12, .07, 7);
    add('paint', wing(spanStations(-.505, .505, 16, RW_MAIN), lp));
    add('paint', wing(spanStations(-.505, .505, 16, RW_FLAP), airfoilLoop(.11, .08, 7)));
    for (const sx of [-1, 1]) {
      add('paint', plate(sh => {
        sh.moveTo(2.14, .46); sh.lineTo(2.15, .86); sh.quadraticCurveTo(2.18, .955, 2.32, .955); sh.lineTo(2.66, .95); sh.quadraticCurveTo(2.71, .93, 2.7, .85); sh.lineTo(2.62, .46); sh.quadraticCurveTo(2.4, .4, 2.14, .46);
      }, .018, sx * .515, HI ? .005 : 0));
      if (!FAR) { const led = new THREE.BoxGeometry(.022, .2, .012); led.translate(sx * .515, .7, -2.66); add('light', led); }
    }
    if (!FAR) {
      const lb = airfoilLoop(.12, .06, 5);
      add('carbon', wing(spanStations(-.44, .44, 8, x => ({ y: .39 + .015 * Math.abs(x), z: -2.32, c: .15, p: .12 })), lb));
      add('carbon', wing(spanStations(-.44, .44, 8, x => ({ y: .45 + .02 * Math.abs(x), z: -2.47, c: .12, p: .38 })), lb));
      // pilón "cuello de cisne"
      for (const sx of [-1, 1]) {
        const c = new THREE.CatmullRomCurve3([V(sx * .035, .41, -2.24), V(sx * .035, .6, -2.29), V(sx * .035, .8, -2.33), V(sx * .035, .835, -2.26)]);
        add('carbon', ellipseTube(c, 10, .028, .008, 6));
      }
    }
  }

  // ---------- suspensión ----------
  if (!FAR) {
    const zc = Z_FA, fx = X_FW - .16;
    for (const sx of [-1, 1]) {
      const hu = V(sx * fx, .5, zc), hl = V(sx * (fx + .02), .23, zc);
      add('carbon', strut(V(sx * .15, .49, zc + .3), hu, .022, .055));
      add('carbon', strut(V(sx * .16, .47, zc - .3), hu, .022, .055));
      add('carbon', strut(V(sx * .13, .25, zc + .3), hl, .022, .055));
      add('carbon', strut(V(sx * .15, .25, zc - .3), hl, .022, .055));
      if (HI) {
        add('carbon', strut(V(sx * (fx - .02), .25, zc - .04), V(sx * .14, .52, zc - .2), .02, .045));
        add('carbon', strut(V(sx * .14, .36, zc + .14), V(sx * fx, .36, zc + .1), .016, .035));
      }
      // deflector de estela sobre la rueda delantera y toma del conducto de freno
      if (HI) {
        const st = [];
        for (let i = 0; i <= 5; i++) { const t = i / 5, x = sx * (X_FW - .19 + t * .36); st.push({ x, y: .705 + Math.sin(t * Math.PI) * .012, z: zc + .2 - Math.sin(t * Math.PI) * .02, c: .13, p: .1 }); }
        add('carbon', wing(st, airfoilLoop(.12, .08, 4)));
        add('carbon', strut(V(sx * (X_FW - .2), .45, zc + .08), V(sx * (X_FW - .17), .7, zc + .18), .012, .06));
        const sc = new THREE.CylinderGeometry(.045, .06, .1, 8, 1, true); sc.scale(1, 1, 1.5); sc.rotateX(Math.PI / 2); sc.translate(sx * (X_FW - .21), .38, zc + .2);
        add('carbon', sc);
      }
    }
    const zr = Z_RA, rx = X_RW - .22;
    for (const sx of [-1, 1]) {
      const hu = V(sx * rx, .52, zr), hl = V(sx * (rx + .02), .21, zr);
      add('carbon', strut(V(sx * .2, .47, zr + .28), hu, .022, .055));
      add('carbon', strut(V(sx * .15, .47, zr - .22), hu, .022, .055));
      add('carbon', strut(V(sx * .2, .22, zr + .32), hl, .022, .055));
      add('carbon', strut(V(sx * .14, .22, zr - .2), hl, .022, .055));
      if (HI) {
        add('carbon', strut(V(sx * (rx - .02), .5, zr + .02), V(sx * .16, .2, zr + .25), .02, .045));
        for (const [y, p] of [[.6, .25], [.67, .45]]) add('carbon', wing(spanStations(sx > 0 ? .42 : -.57, sx > 0 ? .57 : -.42, 2, () => ({ y, z: zr + .12, c: .16, p })), airfoilLoop(.12, .07, 4)));
      }
    }
  }

  // ---------- ruedas (sólo en el LOD lejano: estáticas, dentro de la malla única) ----------
  if (FAR) {
    for (const [x, z, w] of [[X_FW, Z_FA, W_FW], [-X_FW, Z_FA, W_FW], [X_RW, Z_RA, W_RW], [-X_RW, Z_RA, W_RW]]) {
      const c = new THREE.CylinderGeometry(R_WHEEL, R_WHEEL, w, 10, 1, false); c.rotateZ(Math.PI / 2); c.translate(x, R_WHEEL, z);
      add('tyre', c);
    }
  }

  TEMPLATES[level] = finalize(parts, FAR);
  LODQ = 1;
  return TEMPLATES[level];
}

// ======================================================================================
// UV + AO horneada
// ======================================================================================
// atlas de la librea (v = 0 arriba del lienzo; flipY = false)
const ZF = 2.98, ZL = 5.76;
const V_TOP0 = .02, V_TOPH = .38, V_SP = .42, V_SN = .66, V_SH = .22, XH = 1.05, YT = 1.05, YH = 1.1;
const uOf = z => Math.min(.998, Math.max(.002, (ZF - z) / ZL));
const vTop = x => V_TOP0 + Math.min(1, Math.max(0, (x + XH) / (2 * XH))) * V_TOPH;
const vSide = (y, s) => (s > 0 ? V_SP : V_SN) + Math.min(1, Math.max(0, (YT - y) / YH)) * V_SH;
const SW_DK = [.615, .945], SW_BK = [.785, .945];
// paleta del material "trim": 8 celdas en una fila
const TRIM_CELLS = { matte: 0, gloss: 1, metal: 2, glass: 3, visor: 4, suit: 5, screen: 6, gold: 7 };

function aoAt(x, y, z, nx, ny, nz) {
  let ao = lerp(.4, 1, ss(-.8, .3, ny));
  const ax = Math.abs(x);
  const inside = 1 - ss(.8, 1, ax);
  ao *= lerp(1, lerp(.5, 1, ss(.07, .34, y)), inside);
  if (z > -1.6 && z < .7 && y < .62) ao *= 1 - (1 - ss(0, .06, Math.abs(ax - .37 + (y - .45) * .35))) * .35;
  if (y < .7) { const d = Math.hypot(x / .25, (z - .05) / .42); ao *= 1 - .55 * (1 - ss(0, .06, d - .95)); }
  void nz;
  return Math.min(1, Math.max(.15, ao));
}

function finalize(parts, far) {
  const groups = {};
  const _a = V(0, 0, 0), _b = V(0, 0, 0), _c = V(0, 0, 0), _n = V(0, 0, 0);
  for (const { role, g: g0 } of parts) {
    const g = g0.toNonIndexed();
    const p = g.attributes.position, uv = g.attributes.uv, nrm = g.attributes.normal;
    let mat = role;
    if (role === 'paint' || (far && (role === 'carbon' || role.startsWith('trim') || role === 'tyre' || role === 'light' || role === 'exhaust'))) {
      const dark = role !== 'paint';
      for (let i = 0; i < p.count; i += 3) {
        _a.fromBufferAttribute(p, i); _b.fromBufferAttribute(p, i + 1); _c.fromBufferAttribute(p, i + 2);
        _n.subVectors(_c, _b).cross(_b.clone().sub(_a)).normalize().negate();
        if (dark || _n.y < -.6) {
          const sw = role === 'carbon' || role === 'paint' ? SW_DK : SW_BK;
          for (let k = 0; k < 3; k++) uv.setXY(i + k, sw[0], sw[1]);
          continue;
        }
        const cx = (_a.x + _b.x + _c.x) / 3;
        if (_n.y > .55) {
          for (let k = 0; k < 3; k++) uv.setXY(i + k, uOf(p.getZ(i + k)), vTop(p.getX(i + k)));
        } else {
          const s = Math.abs(_n.x) > .08 ? Math.sign(_n.x) : (cx >= 0 ? 1 : -1);
          for (let k = 0; k < 3; k++) uv.setXY(i + k, uOf(p.getZ(i + k)), vSide(p.getY(i + k), s));
        }
      }
      mat = 'paint';
    } else if (role === 'helmet') {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .5, .902 + (1 - uv.getY(i)) * .086);
      mat = 'paint';
    } else if (role === 'carbon') {
      for (let i = 0; i < p.count; i += 3) {
        _a.fromBufferAttribute(p, i); _b.fromBufferAttribute(p, i + 1); _c.fromBufferAttribute(p, i + 2);
        _n.subVectors(_c, _b).cross(_b.clone().sub(_a));
        const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
        for (let k = 0; k < 3; k++) {
          const x = p.getX(i + k) * 4, y = p.getY(i + k) * 4, z = p.getZ(i + k) * 4;
          if (ax >= ay && ax >= az) uv.setXY(i + k, z, y); else if (ay >= az) uv.setXY(i + k, x, z); else uv.setXY(i + k, x, y);
        }
      }
    } else if (role.startsWith('trim:')) {
      const cell = TRIM_CELLS[role.slice(5)];
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (cell + .5) / 8, .5);
      mat = 'trim';
    }
    (groups[mat] || (groups[mat] = [])).push(g);
  }
  const merged = {};
  let tris = 0;
  for (const [mat, list] of Object.entries(groups)) {
    const g = mergeGeometries(list);
    const p = g.attributes.position, n = g.attributes.normal;
    if (mat !== 'light' && mat !== 'exhaust') {
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const a = aoAt(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = a;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    g.computeBoundingSphere();
    g.userData.shared = true;
    merged[mat] = g;
    tris += p.count / 3;
  }
  return { merged, tris };
}

// ======================================================================================
// LIBREA (atlas proyectado)
// ======================================================================================
const rgb = hex => { const c = new THREE.Color(hex); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; };
const lumA = a => (a[0] * .299 + a[1] * .587 + a[2] * .114) / 255;
const hexOf = a => '#' + a.map(v => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('');
// colores "de parrilla": sin neones (saturación y luminosidad contenidas)
function sober(hex, sMax = .72) {
  const c = new THREE.Color(hex), h = {};
  c.getHSL(h);
  const l = h.s > .45 ? Math.min(h.l, .5) : h.l;
  c.setHSL(h.h, Math.min(h.s, sMax), Math.min(.9, Math.max(.07, l)));
  return '#' + c.getHexString();
}
const MATTE = new Set();
const SPONSORS = Array(12).fill('FORMULA ULTIMATE');   // modelo de reserva: sin marcas inventadas
const DK = rgb('#16171b'), BK = rgb('#0b0b0d');

const FINISH_PROPS = {
  brillante: { roughness: .34, metalness: .06, clearcoat: .9, clearcoatRoughness: .08, matte: false },
  satinado: { roughness: .48, metalness: .14, clearcoat: .32, clearcoatRoughness: .28, matte: false },
  mate: { roughness: .62, metalness: .03, clearcoat: 0, clearcoatRoughness: 0, matte: true },
  metalico: { roughness: .26, metalness: .58, clearcoat: .85, clearcoatRoughness: .1, matte: false }
};
// diseño por equipo (sólo coches de serie): reparto a mano para que en parrilla no se repita el mismo trazo con colores parecidos
const TEAM_PATTERN = {
  mercedes: 0, ferrari: 2, redbull: 1, mclaren: 0, racingbulls: 3, alpine: 1, haas: 2, audi: 1, williams: 0, astonmartin: 2, cadillac: 4,
  'f2-invicta': 0, 'f2-hitech': 2, 'f2-campos': 1, 'f2-dams': 4, 'f2-mp': 3, 'f2-prema': 0, 'f2-rodin': 2, 'f2-art': 1, 'f2-aix': 3, 'f2-var': 1, 'f2-trident': 4
};
const PATTERN_IDX = { clasico: 0, bloque: 1, franja: 2, chevron: 3, bicolor: 4, oficial: 5 };
const NUM_FONT_MAP = {
  barlow: '"Barlow Condensed", "Arial Narrow", sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
  classic: 'Impact, "Arial Black", sans-serif',
  geo: '"IBM Plex Sans", system-ui, sans-serif'
};

function teamStyle(team, livery = null) {
  const rawC1 = livery?.c1 || team.c1;
  const rawC2 = livery?.c2 || team.c2;
  const rawC3 = livery?.c3 || team.c3;
  const c1 = livery ? sober(rawC1, .84) : sober(rawC1);
  const c2 = livery ? sober(rawC2, .84) : sober(rawC2);
  const c3 = livery ? sober(rawC3, .82) : sober(rawC3, .7);
  const idx = livery && livery.pattern in PATTERN_IDX
    ? PATTERN_IDX[livery.pattern]
    : Math.abs([...team.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)) % 3;
  const fin = livery && FINISH_PROPS[livery.finish]
    ? FINISH_PROPS[livery.finish]
    : (MATTE.has(team.id) ? FINISH_PROPS.mate : null);
  return { c1, c2, c3, A: rgb(c1), B: rgb(c2), C: rgb(c3), style: idx, matte: fin ? fin.matte : MATTE.has(team.id), finish: fin };
}

// color base de la librea en un punto (z, altura h) — mismo diseño para vista superior y laterales
function design(st, z, h, x, isTop) {
  const { A, B, C, style } = st;
  // alerón delantero + punta del morro
  if (z > 2.32) {
    if (isTop && Math.abs(x) > .14) return z > 2.6 ? DK : B;
    return B;
  }
  // alerón trasero
  if (z < -2.12 && (isTop ? Math.abs(x) < .53 && h > .6 : h > .45)) {
    if (isTop) return z > -2.47 ? B : A;
    return B;
  }
  // zona baja en carbono visto (pontón inferior, socavado, laterales bajos del chasis)
  const low = z > .75 ? .17 : z > -1.9 ? .27 : .2;
  if (h < low) return DK;
  if (style === 0) {
    const b = .28 + (2.3 - z) * .075;
    if (h < b) return B;
    if (h < b + .014) return C;
    return A;
  }
  if (style === 1) {
    const zb = -.25 - (.92 - h) * 1.5;
    if (z < zb - .016) return B;
    if (z < zb) return C;
    return A;
  }
  if (style === 3) {
    // chevrón aerodinámico de competición
    const vSweep = isTop ? Math.abs(x) * 1.15 : (.85 - h) * 1.35;
    const zc = .45 - vSweep;
    if (Math.abs(z - zc) < .16) return B;
    if (Math.abs(z - zc) < .21) return C;
    if (z < zc - .85) return B;
    return A;
  }
  if (style === 4) {
    // bicolor longitudinal con filete terciario central
    if (isTop) {
      if (Math.abs(x) < .055) return C;
      if (Math.abs(x) < .22) return B;
      return A;
    }
    const split = .48;
    if (Math.abs(h - split) < .018) return C;
    return h < split ? B : A;
  }
  const hc = .4 + Math.min(3, Math.max(0, .6 - z)) * .065;
  const d = Math.abs(h - hc);
  if (d < .045) return B;
  if (d < .055) return C;
  return A;
}
// altura de la superficie vista desde arriba
function hTopCol(z) {
  return { ch: keyAt(CHASSIS, z), cv: keyAt(COVER, z), pd: keyAt(POD, z) };
}
function hTopAt(cols, x) {
  let h = -1;
  if (cols.ch) h = Math.max(h, topOf(cols.ch, x));
  if (cols.cv) h = Math.max(h, topOf(cols.cv, x));
  if (cols.pd) h = Math.max(h, topOf(cols.pd, Math.abs(x) - cols.pd.x));
  return h;
}

const liveryCache = new Map();
function liveryTexture(team, S, isPlayer, livery = null) {
  const isCustom = !!livery;
  const key = team.id + S + (isPlayer ? 'p' : '');
  if (!isCustom && liveryCache.has(key)) return liveryCache.get(key);
  const st = teamStyle(team, livery);
  const [cv, ctx] = T.makeCanvas(S, S);
  const img = ctx.createImageData(S, S), d = img.data;
  const set = (i, c) => { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
  const yTop0 = Math.floor(V_TOP0 * S), yTop1 = Math.ceil((V_TOP0 + V_TOPH) * S);
  for (let px = 0; px < S; px++) {
    const z = ZF - (px + .5) / S * ZL;
    const cols = hTopCol(z);
    for (let py = 0; py < Math.floor(.9 * S); py++) {
      const v = (py + .5) / S, i = (py * S + px) * 4;
      if (v < V_SP) {
        if (py < yTop0 - 2 || py > yTop1 + 2) { set(i, st.A); continue; }
        const x = ((v - V_TOP0) / V_TOPH) * 2 * XH - XH;
        let h = hTopAt(cols, x);
        if (h < 0) h = (z > 2.32) ? .2 : (z < -2.12 ? .9 : -1);
        set(i, h < 0 ? DK : design(st, z, h, x, true));
      } else {
        const v0 = v < V_SN ? V_SP : V_SN;
        const y = YT - (v - v0) / V_SH * YH;
        set(i, design(st, z, y, 0, false));
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  const kx = S / ZL, kyS = V_SH * S / YH, kyT = V_TOPH * S / (2 * XH);
  const P = {
    top: (z, x) => [(ZF - z) / ZL * S, vTop(x) * S],
    side: (z, y, s) => [(ZF - z) / ZL * S, vSide(y, s) * S]
  };
  const colAt = (z, h, x = 0, top = false) => design(st, z, h, x, top);
  const ink = c => lumA(c) > .55 ? '#121316' : '#f4f4f4';
  const numFont = (livery && NUM_FONT_MAP[livery.numFont]) || FONT;
  const raceNum = String(livery?.num ?? team.num);
  const txt = (str, [px, py], rot, size, color, maxW, { mirror = false, weight = 700, sx = 1, font = FONT } = {}) => {
    if (!str || str === 'NINGUNO') return;
    ctx.save(); ctx.translate(px, py); ctx.rotate(rot); ctx.scale((mirror ? -1 : 1) * sx, 1);
    ctx.font = `${weight} ${size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color; ctx.fillText(str, 0, 0, maxW);
    ctx.restore();
  };
  const rnd = T.rng((team.num || 7) * 131 + 7);
  const sp = SPONSORS.slice().sort(() => rnd() - .5);
  const spSide = livery?.sponsors?.side;
  const spRear = livery?.sponsors?.rear;
  const spNose = livery?.sponsors?.nose;
  const sideName = spSide ? spSide.name : sp[0];
  const sideZ = spSide ? spSide.z : -.3;
  const sideY = spSide ? spSide.y : .45;
  const sideSc = spSide ? spSide.scale : 1;
  const rearName = spRear ? spRear.name : sp[1];
  const rearZ = spRear ? spRear.z : -2.42;
  const rearY = spRear ? spRear.y : .8;
  const rearSc = spRear ? spRear.scale : 1;
  const noseName = spNose ? spNose.name : sp[4];
  const noseZ = spNose ? spNose.z : 1.45;
  const noseSc = spNose ? spNose.scale : 1;
  const aspect = kx / kyS;
  // ---- laterales ----
  for (const s of [1, -1]) {
    const m = s < 0;
    const sideTxt = (str, z, y, size, maxW, o = {}) => txt(str, P.side(z, y, s), 0, size * kyS, o.color || ink(colAt(z, y)), maxW * kx, { mirror: m, sx: aspect, ...o });
    // persianas laterales de la cubierta motor
    ctx.fillStyle = 'rgba(6,7,9,.9)';
    for (let i = 0; i < 7; i++) { const [a, b] = P.side(-1.02 - i * .06, .66, s); ctx.fillRect(a - .012 * kx, b, .018 * kx, .05 * kyS); }
    sideTxt(sideName, sideZ, sideY, .085 * sideSc, .85 * sideSc, { weight: 900 });
    sideTxt(team.nombre.toUpperCase(), -1.3, .6, .045, .55, { weight: 600 });
    // aleta: número con tipografía elegida
    sideTxt(raceNum, -.74, .77, .105, .32, { weight: 900, font: numFont });
    // placas del alerón trasero y delantero
    sideTxt(rearName, rearZ, rearY, .075 * rearSc, .48 * rearSc, { weight: 900 });
    sideTxt(team.nombre.split(' ')[0].toUpperCase(), -2.42, .62, .045, .45, { weight: 600 });
    sideTxt(sp[2], 2.62, .2, .06, .5, { weight: 800 });
    sideTxt(team.abrev, .78, .58, .05, .3, { weight: 700 });
    sideTxt(sp[3], 1.6, .4, .04, .35, { weight: 700 });
    // líneas de panel
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1, S / 1024);
    const line = pts => { ctx.beginPath(); pts.forEach(([z, y], k) => { const [a, b] = P.side(z, y, s); k ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.stroke(); };
    line([[1.36, .22], [1.4, .62]]);
    line([[-.2, .74], [-.6, .69], [-1.2, .58], [-1.9, .48], [-2.3, .43]]);
    line([[.55, .34], [-.2, .31], [-1.1, .26]]);
    // T-cam
    ctx.fillStyle = isPlayer ? '#E10A1E' : '#141518';
    { const [a, b] = P.side(-.215, 1.0, s), [c, e] = P.side(-.345, .93, s); ctx.fillRect(Math.min(a, c), b, Math.abs(c - a), e - b); }
  }
  // ---- vista superior ----
  {
    const topTxt = (str, z, x, size, maxW, rot, o = {}) => txt(str, P.top(z, x), rot, size * kyT, o.color || ink(colAt(z, hTopAt(hTopCol(z), x), x, true)), maxW * kyT, o);
    const BACK = -Math.PI / 2, FRONT = Math.PI / 2;
    topTxt(raceNum, 1.95, 0, .125, .24, FRONT, { weight: 900, font: numFont });
    topTxt(noseName, noseZ, 0, .06 * noseSc, .32 * noseSc, BACK, { weight: 800 });
    topTxt(rearName, -2.56, 0, .1 * rearSc, .85 * rearSc, BACK, { weight: 900 });
    topTxt(sp[5], -1.65, 0, .045, .2, BACK, { weight: 700 });
    for (const sx of [-1, 1]) {
      topTxt(sideName, -.4, sx * .6, .07 * Math.min(1.15, sideSc), .32 * Math.min(1.15, sideSc), BACK, { weight: 900 });
      topTxt('FU', 2.48, sx * .58, .07, .5, BACK, { weight: 800 });
      // persianas sobre pontón/cubierta
      ctx.fillStyle = 'rgba(5,6,8,.85)';
      for (let i = 0; i < 6; i++) { const [a, b] = P.top(-.82 - i * .085, sx * .235); ctx.fillRect(a - .012 * kx, b - .065 * kyT, .016 * kx, .13 * kyT); }
    }
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1, S / 1024);
    { const [a, b] = P.top(1.36, -.25), [c, e] = P.top(1.36, .25); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, e); ctx.stroke(); }
    // T-cam
    ctx.fillStyle = isPlayer ? '#E10A1E' : '#141518';
    { const [a, b] = P.top(-.215, -.045), [c, e] = P.top(-.345, .045); ctx.fillRect(a, b, c - a, e - b); }
  }
  // ---- casco (u 0..0.5, v .9..1) y muestras ----
  {
    const x0 = 0, y0 = .9 * S, w = .5 * S, h = .09 * S;
    const base = lumA(st.A) > .85 ? st.c2 : st.c1, b2 = base === st.c1 ? st.c2 : st.c1;
    ctx.fillStyle = base; ctx.fillRect(x0, y0, w, h + 2);
    ctx.fillStyle = b2; ctx.fillRect(x0, y0, w, h * .22);
    ctx.fillStyle = st.c3; ctx.fillRect(x0, y0 + h * .45, w, h * .06);
    ctx.fillStyle = '#0d0e11'; ctx.fillRect(x0, y0 + h * .78, w, h * .25);
    ctx.font = `900 ${h * .28}px ${numFont}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ink(rgb(base));
    for (const u of [.5, 0, 1]) { ctx.save(); ctx.translate(x0 + u * w, y0 + h * .32); ctx.scale(-1, 1); ctx.fillText(raceNum, 0, 0); ctx.restore(); }
    ctx.fillStyle = hexOf(DK); ctx.fillRect(.55 * S, .9 * S, .14 * S, .1 * S);
    ctx.fillStyle = hexOf(BK); ctx.fillRect(.72 * S, .9 * S, .14 * S, .1 * S);
  }
  const t = T.tex(cv, { wrap: false });
  t.flipY = false;
  t.anisotropy = isPlayer ? 4 : 2;
  if (!isCustom) {
    (t.userData ||= {}).shared = true;
    liveryCache.set(key, t);
  }
  return t;
}

// paleta del trim: color (map) y rugosidad/metalicidad (G/B)
function trimTextures() {
  const cells = [
    ['#0c0c0e', .9, 0], ['#0a0b0d', .28, .2], ['#9c978f', .3, 1], ['#8b949c', .05, 1],
    ['#121418', .08, .7], ['#22242a', .75, 0], ['#1b4a33', .3, 0], ['#b08a3a', .35, 1]
  ];
  const [c1, x1] = T.makeCanvas(8, 1), [c2, x2] = T.makeCanvas(8, 1);
  cells.forEach(([col, r, m], i) => {
    x1.fillStyle = col; x1.fillRect(i, 0, 1, 1);
    x2.fillStyle = `rgb(0,${Math.round(r * 255)},${Math.round(m * 255)})`; x2.fillRect(i, 0, 1, 1);
  });
  const mk = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    (t.userData ||= {}).shared = true;
    return t;
  };
  return [mk(c1, true), mk(c2, false)];
}

// fibra de carbono PBR: sarga 2x2 con mapa de color, normales y rugosidad (compartidos Phase 1 safe)
// hero: 512 px y el doble de celdas (mismo tamaño físico de mecha más fino) + mapa de anisotropía por trenza
function carbonPBR(hero = false) {
  const S = hero ? 512 : 256, n = hero ? 32 : 16, s = S / n;
  const [ac, actx] = hero ? T.makeCanvas(S, S) : [null, null];
  const [c, ctx] = T.makeCanvas(S, S);
  const [nc, nctx] = T.makeCanvas(S, S);
  const [rc, rctx] = T.makeCanvas(S, S);
  ctx.fillStyle = '#0e1014'; ctx.fillRect(0, 0, S, S);
  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(132,132,132)'; rctx.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const hor = ((i - j) % 4 + 4) % 4 < 2, x = i * s, y = j * s;
    const g = hor ? ctx.createLinearGradient(x, y, x, y + s) : ctx.createLinearGradient(x, y, x + s, y);
    g.addColorStop(0, '#0c0d10'); g.addColorStop(.38, hor ? '#383d46' : '#23262d'); g.addColorStop(.62, hor ? '#2f343d' : '#1e2128'); g.addColorStop(1, '#0c0d10');
    ctx.fillStyle = g; ctx.fillRect(x, y, s, s);
    // relieve de fibra para normales (pendiente direccional por trenza)
    const ng = hor ? nctx.createLinearGradient(x, y, x, y + s) : nctx.createLinearGradient(x, y, x + s, y);
    if (hor) {
      ng.addColorStop(0, 'rgb(128,82,235)'); ng.addColorStop(.5, 'rgb(128,128,255)'); ng.addColorStop(1, 'rgb(128,174,235)');
    } else {
      ng.addColorStop(0, 'rgb(82,128,235)'); ng.addColorStop(.5, 'rgb(128,128,255)'); ng.addColorStop(1, 'rgb(174,128,235)');
    }
    nctx.fillStyle = ng; nctx.fillRect(x, y, s, s);
    // variación anisotrópica de rugosidad en sarga (laca satinada sobre hilo más pulido)
    rctx.fillStyle = hor ? 'rgb(96,96,96)' : 'rgb(142,142,142)';
    rctx.fillRect(x + 1, y + 1, s - 2, s - 2);
    // anisotropía: dirección de la mecha en espacio tangente (R,G en [-1,1]) e intensidad en B
    if (actx) { actx.fillStyle = hor ? 'rgb(255,128,200)' : 'rgb(128,255,200)'; actx.fillRect(x, y, s, s); }
  }
  const map = T.tex(c, { wrap: true, srgb: true });
  const normalMap = T.tex(nc, { wrap: true, srgb: false });
  const roughnessMap = T.tex(rc, { wrap: true, srgb: false });
  const anisotropyMap = ac ? T.tex(ac, { wrap: true, srgb: false }) : null;
  if (anisotropyMap) { anisotropyMap.generateMipmaps = false; anisotropyMap.minFilter = THREE.LinearFilter; }
  for (const t of [map, normalMap, roughnessMap, anisotropyMap]) if (t) (t.userData ||= {}).shared = true;
  return { map, normalMap, roughnessMap, anisotropyMap };
}

// rueda PBR: banda de rodadura + flanco + llanta multirradio de competición con disco perforado y pinza
const wheelTexCache = {};
let wheelPBRMaps = null;
// banda del neumático (franja superior del atlas, v ∈ [0, .25]): el perfil va de llanta (0) a llanta (1)
// pasando por el flanco exterior (0–.4), la banda de rodadura (.4–.6) y el flanco interior (.6–1).
// mode: albedo (color) | rough (rugosidad) | normal (relieve). Mismo trazado en los tres para que casen.
function tyreBand(ctx, S, H, compound, mode) {
  const rnd = T.rng(4242), A = mode === 'albedo', R = mode === 'rough', N = mode === 'normal';
  const v = (f) => H * f;
  if (A) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#121316'); g.addColorStop(.05, '#18191c'); g.addColorStop(.3, '#1b1c1f'); g.addColorStop(.37, '#202124');
    g.addColorStop(.41, '#26272a'); g.addColorStop(.5, '#2c2c2e'); g.addColorStop(.59, '#26272a');
    g.addColorStop(.63, '#202124'); g.addColorStop(.7, '#1b1c1f'); g.addColorStop(.95, '#18191c'); g.addColorStop(1, '#121316');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, H + 2);
  } else if (R) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgb(150,150,150)'); g.addColorStop(.34, 'rgb(168,168,168)'); g.addColorStop(.4, 'rgb(222,222,222)');
    g.addColorStop(.6, 'rgb(222,222,222)'); g.addColorStop(.66, 'rgb(168,168,168)'); g.addColorStop(1, 'rgb(150,150,150)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, H + 2);
  }
  // anillos moldeados del flanco (finos, concéntricos) y talón junto a la llanta
  for (const f of [.04, .07, .26, .33, .67, .74, .93, .96]) {
    if (A) { ctx.fillStyle = 'rgba(255,255,255,.035)'; ctx.fillRect(0, v(f), S, 1.5); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, v(f) + 1.5, S, 1.2); }
    if (N) { ctx.fillStyle = 'rgb(128,150,250)'; ctx.fillRect(0, v(f), S, 1.5); ctx.fillStyle = 'rgb(128,106,250)'; ctx.fillRect(0, v(f) + 1.5, S, 1.2); }
  }
  // banda de rodadura: goma trabajada (graining fino en sentido de giro), zona central más pulida
  const streaks = A ? 9000 : 5000;
  for (let i = 0; i < streaks; i++) {
    const y = v(.405 + rnd() * .19), x = rnd() * S, w = 4 + rnd() * 22, lv = rnd();
    const centre = 1 - Math.abs((y / H - .5) / .095);
    if (A) { const k = 30 + Math.floor(lv * 26 + centre * 10); ctx.fillStyle = `rgba(${k},${k},${k + 1},${.18 + lv * .2})`; ctx.fillRect(x, y, w, 1); }
    else if (R) { const k = 200 + Math.floor((lv - .5) * 40 - centre * 18); ctx.fillStyle = `rgb(${k},${k},${k})`; ctx.fillRect(x, y, w, 1); }
    else if (N) { const k = 128 + Math.floor((lv - .5) * 34); ctx.fillStyle = `rgb(128,${k},252)`; ctx.fillRect(x, y, w, 1); }
  }
  // "marbles" y goma recogida en los hombros: grumos irregulares
  for (let i = 0; i < 900; i++) {
    const side = rnd() < .5 ? .392 + rnd() * .03 : .578 + rnd() * .03;
    const x = rnd() * S, y = v(side), r = 1 + rnd() * 2.6;
    ctx.beginPath(); ctx.ellipse(x, y, r * (1.4 + rnd()), r, 0, 0, Math.PI * 2);
    ctx.fillStyle = A ? `rgba(${rnd() < .5 ? '14,14,15' : '52,50,48'},${.5 + rnd() * .4})` : R ? 'rgb(245,245,245)' : `rgb(${110 + rnd() * 36 | 0},${110 + rnd() * 36 | 0},235)`;
    ctx.fill();
  }
  // líneas de desgaste largas (bandas más claras) y ampollas ocasionales
  for (let i = 0; i < 26; i++) {
    const y = v(.43 + rnd() * .14), x = rnd() * S, w = 60 + rnd() * 260;
    if (A) { ctx.fillStyle = `rgba(70,70,72,${.08 + rnd() * .1})`; ctx.fillRect(x, y, w, 1.6); }
    if (R) { ctx.fillStyle = 'rgb(186,186,186)'; ctx.fillRect(x, y, w, 1.6); }
  }
  // franja del compuesto en ambos flancos (con borde fino blanco como en los neumáticos reales)
  for (const f of [.17, .79]) {
    if (A) { ctx.fillStyle = compound; ctx.fillRect(0, v(f), S, v(.034)); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(0, v(f) - 1, S, 1); ctx.fillRect(0, v(f + .034), S, 1); }
    if (R) { ctx.fillStyle = 'rgb(120,120,120)'; ctx.fillRect(0, v(f), S, v(.034)); }
    if (N) { ctx.fillStyle = 'rgb(128,156,248)'; ctx.fillRect(0, v(f), S, 1.5); ctx.fillStyle = 'rgb(128,100,248)'; ctx.fillRect(0, v(f + .034), S, 1.5); }
  }
  // rotulación del flanco en relieve: marca grande (en el color del compuesto), modelo y medida
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const labels = [['F-ULTIMATE', 'big'], ['305/720 R18', 'small'], ['APEX CORSA', 'mid'], ['↻  ROTATION', 'small']];
  for (let i = 0; i < 8; i++) {
    const [txt, kind] = labels[i % 4];
    const size = kind === 'big' ? H * .12 : kind === 'mid' ? H * .085 : H * .05;
    ctx.font = `${kind === 'small' ? 600 : 800} ${size}px ${FONT}`;
    for (const [vv, rot] of [[.885, false], [.115, true]]) {
      ctx.save(); ctx.translate((i + .5) / 8 * S, H * vv); if (rot) ctx.rotate(Math.PI); ctx.scale(-1, 1);
      const maxW = S / 8 * .9;
      if (A) {
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(txt, 0, 1.6, maxW);
        ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillText(txt, 0, -1.2, maxW);
        ctx.fillStyle = kind === 'big' ? compound : kind === 'mid' ? '#eceae4' : '#9a9da3'; ctx.fillText(txt, 0, 0, maxW);
      } else if (R) { ctx.fillStyle = kind === 'small' ? 'rgb(140,140,140)' : 'rgb(110,110,110)'; ctx.fillText(txt, 0, 0, maxW); }
      else { ctx.fillStyle = 'rgb(128,162,246)'; ctx.fillText(txt, 0, -1.4, maxW); ctx.fillStyle = 'rgb(128,96,246)'; ctx.fillText(txt, 0, 1.4, maxW); ctx.fillStyle = 'rgb(128,128,255)'; ctx.fillText(txt, 0, 0, maxW); }
      ctx.restore();
    }
  }
}

function getWheelPBRMaps() {
  if (wheelPBRMaps) return wheelPBRMaps;
  const S = 1024, H = S * .25;
  const [rc, rctx] = T.makeCanvas(S, S);
  const [nc, nctx] = T.makeCanvas(S, S);
  // rugosidad: goma trabajada en banda (mate), flanco satinado con letras algo más brillantes, llanta pulida
  tyreBand(rctx, S, H, '#fff', 'rough');
  rctx.fillStyle = 'rgb(74,74,74)'; rctx.fillRect(0, H, S, S - H);
  const cx = .375 * S, cy = .625 * S, R = .365 * S;
  rctx.fillStyle = 'rgb(150,150,150)'; rctx.beginPath(); rctx.arc(cx, cy, R * .84, 0, Math.PI * 2); rctx.fill();
  rctx.strokeStyle = 'rgb(62,62,62)'; rctx.lineWidth = R * .09;
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    rctx.beginPath(); rctx.moveTo(cx + Math.cos(a) * R * .22, cy + Math.sin(a) * R * .22); rctx.lineTo(cx + Math.cos(a) * R * .92, cy + Math.sin(a) * R * .92); rctx.stroke();
  }
  rctx.fillStyle = 'rgb(48,48,48)'; rctx.beginPath(); rctx.arc(cx, cy, R * .19, 0, Math.PI * 2); rctx.fill();

  // normales: relieve de banda, letras en relieve del flanco y radios de la llanta
  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, S, S);
  tyreBand(nctx, S, H, '#fff', 'normal');
  nctx.strokeStyle = 'rgb(158,158,245)'; nctx.lineWidth = R * .06;
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    nctx.beginPath(); nctx.moveTo(cx + Math.cos(a) * R * .22, cy + Math.sin(a) * R * .22); nctx.lineTo(cx + Math.cos(a) * R * .91, cy + Math.sin(a) * R * .91); nctx.stroke();
  }
  nctx.strokeStyle = 'rgb(176,128,240)'; nctx.lineWidth = R * .045;
  nctx.beginPath(); nctx.arc(cx, cy, R * .94, 0, Math.PI * 2); nctx.stroke();

  const roughnessMap = T.tex(rc, { wrap: false, srgb: false });
  const normalMap = T.tex(nc, { wrap: false, srgb: false });
  roughnessMap.flipY = false; normalMap.flipY = false;
  roughnessMap.userData.shared = true; normalMap.userData.shared = true;
  wheelPBRMaps = { roughnessMap, normalMap };
  return wheelPBRMaps;
}

function wheelTexture(compound, hero = false) {
  const ck = compound + (hero ? '_h' : '');
  if (wheelTexCache[ck]) return wheelTexCache[ck];
  if (hero) return (wheelTexCache[ck] = heroWheelTexture(compound));
  const S = 1024;
  const [c, ctx] = T.makeCanvas(S, S);
  const H = S * .25;
  tyreBand(ctx, S, H, compound, 'albedo');
  // llanta forjada 10 radios + disco carbono-cerámico interior + pinza de freno + tuerca central
  const cx = .375 * S, cy = .625 * S, R = .365 * S;
  ctx.fillStyle = '#0d0f13'; ctx.fillRect(0, H, S, S - H);
  // aro metálico exterior mecanizado
  const gm = ctx.createRadialGradient(cx, cy, R * .84, cx, cy, R * 1.02);
  gm.addColorStop(0, '#464b54'); gm.addColorStop(.52, '#b0b7c2'); gm.addColorStop(.82, '#626873'); gm.addColorStop(1, '#262930');
  ctx.fillStyle = gm; ctx.beginPath(); ctx.arc(cx, cy, R * 1.02, 0, Math.PI * 2); ctx.fill();
  // cavidad profunda interior (disco de freno carbono-cerámico + ventilación)
  const gc = ctx.createRadialGradient(cx, cy, R * .15, cx, cy, R * .88);
  gc.addColorStop(0, '#181a1f'); gc.addColorStop(.45, '#2b2e35'); gc.addColorStop(.72, '#3a3e46'); gc.addColorStop(.85, '#191b20'); gc.addColorStop(1, '#101216');
  ctx.fillStyle = gc; ctx.beginPath(); ctx.arc(cx, cy, R * .88, 0, Math.PI * 2); ctx.fill();
  // perforaciones de refrigeración del disco
  ctx.fillStyle = 'rgba(10,11,14,0.68)';
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    for (const rr of [.48, .6, .72]) {
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * R * rr, cy + Math.sin(a) * R * rr, R * .018, 0, Math.PI * 2); ctx.fill();
    }
  }
  // pinza de freno monobloque (acento competición)
  ctx.save();
  ctx.strokeStyle = '#E85B32'; ctx.lineWidth = R * .16; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, R * .64, -0.45, 0.45); ctx.stroke();
  ctx.strokeStyle = 'rgba(20,22,26,0.6)'; ctx.lineWidth = R * .025;
  ctx.beginPath(); ctx.arc(cx, cy, R * .64, -0.35, 0.35); ctx.stroke();
  ctx.restore();
  // 10 radios forjados en grafito/titanio con borde especular
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    const x0 = cx + Math.cos(a) * R * .18, y0 = cy + Math.sin(a) * R * .18;
    const x1 = cx + Math.cos(a + .08) * R * .9, y1 = cy + Math.sin(a + .08) * R * .9;
    ctx.strokeStyle = '#181b21'; ctx.lineWidth = R * .095; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = '#5f6673'; ctx.lineWidth = R * .042;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  // aro interior fino del compuesto
  ctx.strokeStyle = compound; ctx.lineWidth = R * .034; ctx.beginPath(); ctx.arc(cx, cy, R * .84, 0, Math.PI * 2); ctx.stroke();
  // tuerca central de titanio anodizado
  const gn = ctx.createRadialGradient(cx - R * .04, cy - R * .04, 0, cx, cy, R * .21);
  gn.addColorStop(0, '#eef1f6'); gn.addColorStop(.55, '#868d99'); gn.addColorStop(.82, '#2d3138'); gn.addColorStop(1, '#16181d');
  ctx.fillStyle = gn; ctx.beginPath(); ctx.arc(cx, cy, R * .2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = compound; ctx.lineWidth = R * .022; ctx.beginPath(); ctx.arc(cx, cy, R * .11, 0, Math.PI * 2); ctx.stroke();

  const t = T.tex(c, { wrap: false });
  t.flipY = false;
  (t.userData ||= {}).shared = true;
  wheelTexCache[ck] = t;
  return t;
}

// variante del coche protagonista: la cara de la llanta muestra el disco carbono-cerámico ventilado y el fondo del
// barril; radios, tuerca y pinza son geometría real (la pinza no gira con la rueda)
function heroWheelTexture(compound) {
  const S = 2048, H = S * .25;
  const [c, ctx] = T.makeCanvas(S, S);
  tyreBand(ctx, S, H, compound, 'albedo');
  const cx = .375 * S, cy = .625 * S, R = .365 * S;
  ctx.fillStyle = '#0b0c0f'; ctx.fillRect(0, H, S, S - H);
  // barril interior de la llanta (aluminio oscuro mecanizado)
  const gb = ctx.createRadialGradient(cx, cy, R * .78, cx, cy, R * 1.02);
  gb.addColorStop(0, '#1a1c21'); gb.addColorStop(.6, '#3d424a'); gb.addColorStop(.9, '#22252b'); gb.addColorStop(1, '#141619');
  ctx.fillStyle = gb; ctx.beginPath(); ctx.arc(cx, cy, R * 1.02, 0, Math.PI * 2); ctx.fill();
  // disco carbono-cerámico: gris antracita con pista de fricción más clara y textura granulada
  const gd = ctx.createRadialGradient(cx, cy, R * .3, cx, cy, R * .8);
  gd.addColorStop(0, '#1c1d20'); gd.addColorStop(.25, '#3a3b3e'); gd.addColorStop(.55, '#4a4b4e'); gd.addColorStop(.85, '#38393c'); gd.addColorStop(1, '#151618');
  ctx.fillStyle = gd; ctx.beginPath(); ctx.arc(cx, cy, R * .8, 0, Math.PI * 2); ctx.fill();
  const rnd = T.rng(99);
  for (let i = 0; i < 14000; i++) {
    const a = rnd() * Math.PI * 2, r = R * (.42 + rnd() * .36), v = 40 + rnd() * 40 | 0;
    ctx.fillStyle = `rgba(${v},${v},${v + 2},.35)`; ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.5, 1.5);
  }
  // marcas concéntricas de fricción
  ctx.lineWidth = 1;
  for (let i = 0; i < 40; i++) { const r = R * (.44 + rnd() * .33); ctx.strokeStyle = `rgba(${rnd() < .5 ? '90,90,94' : '20,20,22'},.25)`; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
  // taladros de ventilación (cientos, como en los discos reales de 32 mm)
  ctx.fillStyle = 'rgba(6,6,8,.9)';
  for (let ring = 0; ring < 6; ring++) {
    const rr = R * (.46 + ring * .055), n = 48 + ring * 6;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + ring * .07; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, R * .0085, 0, Math.PI * 2); ctx.fill(); }
  }
  // campana central
  const gh = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * .36);
  gh.addColorStop(0, '#2a2c31'); gh.addColorStop(.8, '#1a1b1f'); gh.addColorStop(1, '#0e0f12');
  ctx.fillStyle = gh; ctx.beginPath(); ctx.arc(cx, cy, R * .36, 0, Math.PI * 2); ctx.fill();
  const t = T.tex(c, { wrap: false });
  t.flipY = false;
  (t.userData ||= {}).shared = true;
  return t;
}

// geometría de la llanta forjada del coche protagonista (espacio unitario de la instancia: eje X, ancho 1)
let HERO_RIM_GEO = null;
function heroRimGeometry() {
  if (HERO_RIM_GEO) return HERO_RIM_GEO;
  const parts = [];
  for (const side of [1, -1]) {
    // 10 radios forjados con sección en "V", siguiendo la concavidad del plato (centro hundido)
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      const g = new THREE.BoxGeometry(.05, .155, .026, 1, 4, 1);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k), t = (y + .0775) / .155;           // 0 cubo → 1 aro
        p.setZ(k, p.getZ(k) * (1.25 - t * .55));                // se afina hacia el aro
        p.setX(k, p.getX(k) * (1 - t * .25) + (.352 + t * .058) - .0);
      }
      g.computeVertexNormals();
      g.translate(0, .045 + .0775, 0);
      g.rotateX(a);
      if (side < 0) g.scale(-1, 1, 1);
      parts.push(prep(side < 0 ? flipWinding(g) : g));
    }
    // tuerca central y buje
    const hub = new THREE.CylinderGeometry(.05, .058, .06, 32); hub.rotateZ(Math.PI / 2); hub.translate(side * .38, 0, 0);
    parts.push(prep(hub));
    const nut = new THREE.CylinderGeometry(.028, .028, .05, 6); nut.rotateZ(Math.PI / 2); nut.translate(side * .425, 0, 0);
    parts.push(prep(nut));
    // pestaña exterior del aro, pulida
    const lip = new THREE.TorusGeometry(R_RIM - .004, .009, 8, 96); lip.rotateY(Math.PI / 2); lip.translate(side * .418, 0, 0);
    parts.push(prep(lip));
  }
  HERO_RIM_GEO = mergeGeometries(parts);
  HERO_RIM_GEO.computeBoundingSphere();
  HERO_RIM_GEO.userData.shared = true;
  return HERO_RIM_GEO;
}
function flipWinding(g) {
  const ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  g.computeVertexNormals();
  return g;
}

// ======================================================================================
// RUEDAS (geometría unitaria en el eje: la instancia escala el ancho)
// ======================================================================================
const WHEEL_GEO = {};
function wheelGeometry(level) {
  if (WHEEL_GEO[level]) return WHEEL_GEO[level];
  const HERO = level === 'hero', HI = level === 'hi' || HERO;
  const rI = R_RIM, R = R_WHEEL;
  const prof = HI ? [
    [rI, -.42, 0], [.25, -.47, .07], [.29, -.5, .14], [.33, -.49, .22], [.35, -.44, .28], [.358, -.36, .33], [R, -.2, .4],
    [R, .2, .6], [.358, .36, .67], [.35, .44, .72], [.33, .49, .78], [.29, .5, .86], [.25, .47, .93], [rI, .42, 1]
  ] : [[rI, -.42, 0], [.3, -.5, .15], [.35, -.44, .28], [R, -.2, .4], [R, .2, .6], [.35, .44, .72], [.3, .5, .85], [rI, .42, 1]];
  if (HERO) { // perfil redondeado: subdivisión Catmull-Rom del perfil (hombros y talón sin facetas)
    const src = prof.slice(), out = [];
    for (let i = 0; i < src.length - 1; i++) {
      const p0 = src[Math.max(0, i - 1)], p1 = src[i], p2 = src[i + 1], p3 = src[Math.min(src.length - 1, i + 2)];
      for (let j = 0; j < 4; j++) { const t = j / 4; out.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t), lerp(p1[2], p2[2], t)]); }
    }
    out.push(src[src.length - 1]);
    prof.length = 0; prof.push(...out);
  }
  const segs = HERO ? 96 : HI ? 32 : 12;
  const tyre = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), segs);
  const uv = tyre.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), prof[i % prof.length][2] * .25);
  tyre.rotateZ(Math.PI / 2);
  // asegurar normales hacia fuera
  {
    const p = tyre.attributes.position, n = tyre.attributes.normal;
    const j = prof.length >> 1;
    const r = Math.hypot(p.getY(j), p.getZ(j)), dot = (n.getY(j) * p.getY(j) + n.getZ(j) * p.getZ(j)) / r;
    if (dot < 0) { const ix = tyre.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } tyre.computeVertexNormals(); }
  }
  // caras de la llanta (ambos lados, cóncavas con orientación de normales garantizada — corrige llantas huecas)
  const face = side => {
    const rings = HI ? [[0.004, .34], [.075, .365], [.165, .395], [rI, .42]] : [[0.004, .36], [rI, .42]];
    const seg = HERO ? 72 : HI ? 24 : 10, pos = [], uvs = [], idx = [];
    rings.forEach(([r, x]) => {
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2;
        pos.push(side * x, Math.sin(a) * r, Math.cos(a) * r);
        uvs.push(.375 + side * Math.cos(a) * r / rI * .36, .625 + Math.sin(a) * r / rI * .36);
      }
    });
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + seg + 1;
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx); g.computeVertexNormals();
    // comprobar normal en un anillo exterior no degenerado (nunca el polo r≈0)
    const n = g.attributes.normal;
    const probeIdx = (rings.length - 1) * (seg + 1) + 1;
    if (n.getX(probeIdx) * side < 0) {
      const ix = g.index.array;
      for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      g.computeVertexNormals();
    }
    return g;
  };
  const geo = mergeGeometries([prep(tyre), prep(face(1)), prep(face(-1))]);
  geo.computeBoundingSphere();
  geo.userData.shared = true;
  WHEEL_GEO[level] = geo;
  return geo;
}

// ======================================================================================
// MATERIALES
// ======================================================================================
let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const [tm, torm] = trimTextures();
  const carb = carbonPBR();
  const blobTex = T.softParticle();
  (blobTex.userData ||= {}).shared = true;
  const brakeDiscGeo = new THREE.RingGeometry(0.085, 0.175, 18);
  brakeDiscGeo.rotateY(Math.PI / 2);
  brakeDiscGeo.userData.shared = true;
  SHARED = {
    carbon: new THREE.MeshStandardMaterial({
      map: carb.map,
      normalMap: carb.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: carb.roughnessMap,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.22,
      envMapIntensity: 1.15
    }),
    trim: new THREE.MeshStandardMaterial({ map: tm, roughnessMap: torm, metalnessMap: torm, roughness: 1, metalness: 1, vertexColors: true }),
    wheels: {},
    brakeDiscGeo,
    blobGeo: new THREE.PlaneGeometry(2.4, 6.0).rotateX(-Math.PI / 2),
    blobMat: new THREE.MeshBasicMaterial({ map: blobTex, color: '#000', transparent: true, opacity: .62, depthWrite: false })
  };
  for (const r of [SHARED.carbon, SHARED.trim, SHARED.blobGeo, SHARED.blobMat]) r.userData.shared = true;
  return SHARED;
}
// materiales del coche protagonista (menú/garaje): carbono lacado con anisotropía, metales y pinzas reales
let HERO_SHARED = null;
function heroShared() {
  if (HERO_SHARED) return HERO_SHARED;
  const carb = carbonPBR(true);
  HERO_SHARED = {
    carbon: new THREE.MeshPhysicalMaterial({
      map: carb.map, normalMap: carb.normalMap, normalScale: new THREE.Vector2(0.32, 0.32), roughnessMap: carb.roughnessMap,
      vertexColors: true, roughness: 0.62, metalness: 0.15, envMapIntensity: 1.0,
      clearcoat: 0.85, clearcoatRoughness: 0.09,
      anisotropy: 0.55, anisotropyMap: carb.anisotropyMap
    }),
    rim: new THREE.MeshPhysicalMaterial({ color: '#50555e', roughness: 0.28, metalness: 1.0, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.1 }),
    caliper: new THREE.MeshPhysicalMaterial({ color: '#b30f1c', roughness: 0.42, metalness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
    caliperGeo: (() => {
      const g = new THREE.TorusGeometry(.15, .034, 10, 24, 1.1); g.scale(1, 1, .8); // arco de ~57° (pinza monobloque de 6 pistones)
      g.rotateY(Math.PI / 2); g.rotateX(.3); // centrada a 45° arriba-detrás del eje
      g.userData.shared = true; return g;
    })()
  };
  for (const m of [HERO_SHARED.carbon, HERO_SHARED.rim, HERO_SHARED.caliper]) m.userData.shared = true;
  return HERO_SHARED;
}
function wheelMaterial(compound, hero = false) {
  if (hero) {
    const S = shared(), k = compound + '_h';
    if (!S.wheels[k]) {
      const pbr = getWheelPBRMaps();
      S.wheels[k] = new THREE.MeshPhysicalMaterial({
        map: wheelTexture(compound, true), roughnessMap: pbr.roughnessMap, normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.9, metalness: 0.1, envMapIntensity: 0.8,
        sheen: 0.25, sheenRoughness: 0.8, sheenColor: new THREE.Color('#3a3b3f') // brillo rasante de la goma
      });
      S.wheels[k].userData.shared = true;
    }
    return S.wheels[k];
  }
  const S = shared();
  if (!S.wheels[compound]) {
    const pbr = getWheelPBRMaps();
    S.wheels[compound] = new THREE.MeshStandardMaterial({
      map: wheelTexture(compound),
      roughnessMap: pbr.roughnessMap,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughness: 0.92,
      metalness: 0.14,
      envMapIntensity: 0.95
    });
    S.wheels[compound].userData.shared = true;
  }
  return S.wheels[compound];
}
const teamCache = new Map();
function teamMaterials(team, isPlayer, livery = null, hero = false) {
  const isCustom = !!livery;
  const key = team.id + (isPlayer ? '_p' : '') + (hero ? '_h' : '');
  if (!isCustom && teamCache.has(key)) return teamCache.get(key);
  const st = teamStyle(team, livery);
  const tex = liveryTexture(team, hero ? 2048 : isPlayer ? 1024 : 512, isPlayer, livery);
  if (hero) tex.anisotropy = T.getMaxAniso();
  const fp = st.finish;
  let hi, lo;
  if (fp) {
    hi = fp.matte
      ? new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, color: '#ececec', roughness: fp.roughness, metalness: fp.metalness, envMapIntensity: 0.9 })
      : new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, color: '#f0f0f0', roughness: fp.roughness, metalness: fp.metalness, clearcoat: fp.clearcoat, clearcoatRoughness: fp.clearcoatRoughness * .6, envMapIntensity: 1.65 });
    lo = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, color: '#eaeaea', roughness: fp.roughness, metalness: fp.metalness });
  } else {
    hi = st.matte
      ? new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, color: '#ececec', roughness: .56, metalness: .04, envMapIntensity: 0.9 })
      : new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, color: '#efefef', roughness: .3, metalness: .1, clearcoat: 1, clearcoatRoughness: .035, envMapIntensity: 1.7 });
    lo = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, color: '#eaeaea', roughness: st.matte ? .58 : .32, metalness: .06 });
  }
  if (hero && hi.isMeshPhysicalMaterial) {
    // laca de competición: capa transparente casi espejo sobre una base algo más satinada (reflejos con profundidad)
    hi.clearcoat = Math.max(hi.clearcoat, .9); hi.clearcoatRoughness = Math.min(hi.clearcoatRoughness, .035);
    hi.roughness = Math.max(hi.roughness, .3); hi.envMapIntensity = 1.0;
  } else if (hero) hi.envMapIntensity = .85;
  if (!isCustom) {
    hi.userData.shared = true;
    lo.userData.shared = true;
    const r = { hi, lo, st };
    teamCache.set(key, r);
    return r;
  }
  return { hi, lo, st };
}

// Mejoras del garaje sobre los modelos de Blender: chapas curvas de carbono con canto redondeado que apoyan en la carrocería nueva
const GUPG = {};
function curved(key, w, h, d, bend, { taper = 1, axis = 'x', sweep = 0 } = {}) {   // chapa w×h×d; 'bend' la arquea y 'taper' la afila hacia atrás
  if (GUPG[key]) return GUPG[key];
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * .45); const src = new THREE.BoxGeometry(w, h, d, axis === 'x' ? 10 : 2, axis === 'y' ? 10 : 2, 14); g.dispose();
  const p = src.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const t = .5 - z / d, k = lerp(1, taper, t);
    const e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), 6)), .35);        // cantos de ataque y salida afinados
    if (h <= w) y = y * Math.max(.18, e) + bend * Math.sin(t * Math.PI * .5) * (1 - Math.pow(2 * x / w, 2) * .35); else x = x * Math.max(.18, e) + bend * Math.sin(t * Math.PI * .5);
    if (h <= w) x *= k; else y = (y + h / 2) * k - h / 2; if (sweep) z -= sweep * (h <= w ? Math.abs(x) / w : (y + h / 2) / h);
    p.setXYZ(i, x, y, z);
  }
  src.computeVertexNormals(); src.userData.shared = true; return (GUPG[key] = src);
}
function glbUpgrades(addM, cat, { pwr, aero, cha, brk }, M) {
  const F1 = cat === 'F1', both = f => { f(1); f(-1); };
  if (pwr >= 1) {   // escape de titanio con salidas de las válvulas y aleta dorsal
    const y = F1 ? .462 : .47, z = F1 ? -2.45 : -2.41;
    addM(GUPG.tube || (GUPG.tube = shareG(new THREE.LatheGeometry([[.040, -.11], [.049, -.105], [.053, .05], [.050, .11], [.045, .108], [.040, .05]].map(q => new THREE.Vector2(...q)), 28).rotateX(-Math.PI / 2))), M.getTitanium(), 0, y, z);
    both(s => addM(GUPG.wg || (GUPG.wg = shareG(new THREE.CylinderGeometry(.014, .016, .16, 16, 1, false).rotateX(Math.PI / 2))), M.getTitanium(), s * .05, y - .035, z));
    if (pwr >= 2) {   // aleta dorsal asentada sobre el lomo (altura y pendiente medidas en el modelo de Blender)
      const z0 = F1 ? -1.12 : -1.02, y0 = F1 ? .833 : .868, rx = F1 ? -.258 : -.275, up = F1 ? .035 : -.004;   // en F2, que ya lleva aleta de serie, queda como refuerzo de la raíz
      addM(curved('fin' + cat, .010, .10, .72, 0, { taper: .55, sweep: .08 }), M.getCarbon(), 0, y0 + up, z0, rx);
      if (pwr >= 3) addM(curved('finc' + cat, .013, .012, .60, 0, { taper: .7 }), M.getAccent(), 0, y0 + up + .030, z0 - .02, rx - .062);
    }
  }
  if (aero >= 1) both(s => {
    addM(curved('dive', .085, .006, .26, .045, { taper: .75 }), M.getAccent(), s * .945, .20, 2.55, .10, 0, s * .20);
    if (aero >= 2) addM(curved('barge', .008, .15, .46, .03, { taper: .6, sweep: .05 }), M.getCarbon(), s * (F1 ? .80 : .74), .175, .52, 0, s * -.10, 0);
    if (aero >= 3) { addM(curved('rst', .008, .05, .36, .012, { taper: .6 }), M.getCarbon(), s * (F1 ? .527 : .487), .56, -2.42); addM(curved('dive2', .07, .005, .22, .035, { taper: .7 }), M.getAccent(), s * .945, .265, 2.47, .16, 0, s * .22); }
  });
  if (cha >= 1) both(s => {
    addM(curved('flo' + cat, .075, .006, 1.25, .014, { taper: .9 }), M.getCarbon(), s * (F1 ? .80 : .745), .142, -.40, 0, 0, s * .22);
    if (cha >= 2) addM(curved('push', .24, .007, .10, .006, { taper: .8 }), M.getAccent(), s * .40, .525, 1.72, .06, 0, s * -.05);
    if (cha >= 3) addM(curved('floc' + cat, .014, .010, 1.18, .014), M.getAccent(), s * (F1 ? .838 : .783), .154, -.40);
  });
  if (brk >= 1) {
    both(s => {
      addM(curved('duct', .055, .17, .20, .02, { taper: .7 }), M.getDisc(), s * .615, .37, Z_FA + .02);
      if (brk >= 2) addM(curved('duct', .055, .17, .20, .02, { taper: .7 }), M.getDisc(), s * .535, .37, Z_RA + .04);
    });
    if (brk >= 2) for (const x of [-.24, 0, .24]) addM(curved('dst', .007, .12, .30, 0, { taper: .8 }), M.getCarbon(), x, .17, -2.42);
    if (brk >= 3) addM(curved('acc', .36, .012, .03, 0), M.getAccent(), 0, .355, -2.445);
  }
}
const shareG = g => { g.userData.shared = true; return g; };

// Geometrías compartidas para mejoras visuales del garaje (Phase 1 safe: userData.shared = true)
let UPG_GEO = null;
function upgradeGeos() {
  if (UPG_GEO) return UPG_GEO;
  const mk = (g) => { g.userData.shared = true; return g; };
  UPG_GEO = {
    // Motor: escape de titanio + aleta dorsal ampliada
    exhaustShroud: mk(new THREE.CylinderGeometry(.062, .072, .22, 14, 1, true).rotateX(Math.PI / 2)),
    dorsalFin: mk(new THREE.BoxGeometry(.018, .16, .88)),
    // Aero: diveplanes delanteros, bargeboards laterales y placas/aletas traseras
    diveplane: mk(new THREE.BoxGeometry(.16, .018, .34)),
    bargeboard: mk(new THREE.BoxGeometry(.024, .22, .68)),
    rearStrake: mk(new THREE.BoxGeometry(.02, .28, .44)),
    // Chasis: bordes de suelo en carbono + aros aerodinámicos
    floorWing: mk(new THREE.BoxGeometry(.14, .016, 1.55)),
    pushrodFin: mk(new THREE.BoxGeometry(.36, .018, .08)),
    // Frenos: conductos de freno + aletas de difusor trasero + tira de acento
    brakeDuct: mk(new THREE.BoxGeometry(.07, .22, .24)),
    diffStrake: mk(new THREE.BoxGeometry(.018, .13, .36)),
    accentBar: mk(new THREE.BoxGeometry(.44, .022, .03)),
    // lámina superior fija del alerón trasero
    wingTopBlade: mk(new THREE.BoxGeometry(.96, .016, .085))
  };
  return UPG_GEO;
}

function attachVisualUpgrades(body, upgrades, S, accentHex, cat = null) {
  if (!upgrades || cat === 'F2') return null;      // F2 monomarca: todos llevan las mismas piezas; las mejoras son sólo reglaje
  const pwr = upgrades.power || 0, aero = upgrades.aero || 0, cha = upgrades.chassis || 0, brk = upgrades.brakes || 0;
  if (!pwr && !aero && !cha && !brk) return null;
  const G = upgradeGeos();
  const group = new THREE.Group();
  group.name = 'visualUpgrades';
  let accentMat = null, titaniumMat = null, carbonMat = null, discMat = null;
  const getAccent = () => accentMat || (accentMat = new THREE.MeshStandardMaterial({ color: accentHex || '#E10A1E', roughness: .35, metalness: .35 }));
  const getTitanium = () => titaniumMat || (titaniumMat = new THREE.MeshStandardMaterial({ color: '#8f9aa8', roughness: .26, metalness: .88, emissive: '#2c1808', emissiveIntensity: .25 * pwr }));
  const getCarbon = () => carbonMat || (carbonMat = new THREE.MeshStandardMaterial({ color: '#1b1d21', roughness: .38, metalness: .22 }));
  const getDisc = () => discMat || (discMat = new THREE.MeshStandardMaterial({ color: '#32363c', roughness: .32, metalness: .72, emissive: '#E10A1E', emissiveIntensity: .12 * brk }));
  const addM = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  };
  if (cat) glbUpgrades(addM, cat, { pwr, aero, cha, brk }, { getAccent, getTitanium, getCarbon, getDisc });
  else {
  if (pwr >= 1) {
    addM(G.exhaustShroud, getTitanium(), 0, .35, -2.52);
    if (pwr >= 2) addM(G.dorsalFin, getCarbon(), 0, .93, -1.28);
    if (pwr >= 3) addM(G.dorsalFin, getAccent(), 0, 1.01, -1.28).scale.set(1.1, .22, .95);
  }
  if (aero >= 1) {
    for (const sx of [-1, 1]) {
      addM(G.diveplane, getAccent(), sx * .96, .24, 2.52, .12, 0, sx * -.18);
      if (aero >= 2) addM(G.bargeboard, getCarbon(), sx * .82, .25, .72, 0, sx * .14, 0);
      if (aero >= 3) {
        addM(G.rearStrake, getCarbon(), sx * .535, .76, -2.44);
        addM(G.diveplane, getAccent(), sx * .86, .34, .72, .08, sx * .12, 0).scale.set(.85, 1, 1.25);
      }
    }
  }
  if (cha >= 1) {
    for (const sx of [-1, 1]) {
      addM(G.floorWing, getCarbon(), sx * .84, .11, -.35, 0, 0, sx * .1);
      if (cha >= 2) addM(G.pushrodFin, getAccent(), sx * .48, .38, 1.62, .1, 0, sx * -.18);
      if (cha >= 3) addM(G.floorWing, getAccent(), sx * .91, .125, -.35, 0, 0, sx * .12).scale.set(.24, 1.2, .92);
    }
  }
  if (brk >= 1) {
    for (const sx of [-1, 1]) {
      addM(G.brakeDuct, getDisc(), sx * .66, .36, Z_FA);
      if (brk >= 2) addM(G.brakeDuct, getDisc(), sx * .66, .36, Z_RA);
    }
    if (brk >= 2) {
      for (const sx of [-.24, 0, .24]) addM(G.diffStrake, getCarbon(), sx, .16, -2.56);
    }
    if (brk >= 3) {
      addM(G.accentBar, getAccent(), 0, .25, -2.66);
    }
  }
  }
  body.add(group);
  return group;
}

export function updateCarUpgrades(model, upgrades, accentHex, disposeFn) {
  if (!model || !model.body) return;
  const prev = model.body.getObjectByName('visualUpgrades');
  if (prev) {
    model.body.remove(prev);
    if (disposeFn) disposeFn(prev);
  }
  attachVisualUpgrades(model.body, upgrades, shared(), accentHex, model.glb ? model.category : null);
}

// ======================================================================================
// API
// ======================================================================================
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _m4 = new THREE.Matrix4();
const _s3 = new THREE.Vector3(), _yAx = V(0, 1, 0), _xAx = V(1, 0, 0);
const _zAx = V(0, 0, 1), _q4 = new THREE.Quaternion();
const _p5 = new THREE.Vector3();
// desgaste, giro y aplastamiento viajan juntos en instanceColor (ver wheelMat): sólo se sube al cambiar
function packWheels(model) {
  const a = model.wearAttr, A = a.array; let ch = false, sp = false;
  for (let i = 0; i < 4; i++) {
    const w = model.wheels[i], b = Math.round(w.blur * 8), x = w.tw[0] * .98 + 2 * b, z = w.tw[2] * .98 + 2 * Math.round(Math.max(0, w.squash) * 1000); if (b) sp = true;
    if (Math.abs(A[i * 3] - x) > .004 || A[i * 3 + 1] !== w.tw[1] || Math.abs(A[i * 3 + 2] - z) > .004) { A[i * 3] = x; A[i * 3 + 1] = w.tw[1]; A[i * 3 + 2] = z; ch = true; }
  }
  if (ch) a.needsUpdate = true; model.spinDisc.visible = sp;
}
function syncWheels(model) {
  const inst = model.wheelInst;
  if (!inst) return;
  const fix = model.fixInst;
  model.wheels.forEach((w, k) => {
    const left = w.steer.position.x < 0;
    const ang = w.steer.rotation.y + (w.toe || 0); _q1.setFromAxisAngle(_yAx, ang); _p5.copy(w.steer.position);
    // la dirección gira sobre el pivote de la mangueta, que está por dentro de la rueda: el centro describe un arco
    if (w.front && model.glb && ang) { const kp = (left ? -1 : 1) * w.width * .42; _p5.x += kp * (Math.cos(ang) - 1); _p5.z -= kp * Math.sin(ang); }
    if (w.camber) _q1.multiply(_q4.setFromAxisAngle(_zAx, w.camber));
    if (left) _q1.multiply(_q2.setFromAxisAngle(_yAx, Math.PI));
    const on = w.off ? 1e-5 : 1;                    // rueda arrancada: la instancia se colapsa
    if (fix) { _m4.compose(_p5, _q1, _s3.set(w.width * on, on, on)); fix.setMatrixAt(k, _m4); }
    _q1.multiply(_q3.setFromAxisAngle(_xAx, left ? -w.spin.rotation.x : w.spin.rotation.x));
    _m4.compose(_p5, _q1, _s3.set(w.width * on, on, on));
    inst.setMatrixAt(k, _m4);
  });
  if (model.glb) packWheels(model);
  inst.instanceMatrix.needsUpdate = true;
  if (fix) fix.instanceMatrix.needsUpdate = true;
}

// ---- modelos de Blender: precarga y contratos con el resto del juego
/** Carga car_f1.glb y car_f2.glb (una sola vez). Llamar con await antes de buildCar(); si falla, queda el coche procedural. */
export const preloadCars = (cats, hero) => Promise.all([preloadGlb(cats, hero).catch(() => null), preloadLogos().then(() => { logosListos = true; })]);
let logosListos = false;
/** true si buildCar() ya puede usar el modelo de esa categoría ('F1' | 'F2') */
export const carsReady = (cat, hero) => logosListos && glbReady(cat, hero);
export { COMPOUNDS };
/** Cambia el compuesto que lleva el coche: 'blando'|'medio'|'duro'|'intermedio'|'lluvia' (o su color #hex). */
export function setCompound(model, compound) {
  if (!model) return;
  if (model.glb) { setCompoundV2(model, compound); return; }
  const m = wheelMaterial(COMPOUNDS[compoundName(compound)], !!model.hero); if (model.materials) model.materials.wheels = m;
  if (model.wheelMeshes) for (const w of model.wheelMeshes) w.material = m;
}
/** Desgaste visible 0..1 por rueda (w: [{wear,temp}×4] como phys.tyre.w, o un número para las cuatro). */
export function setTyreWear(model, w, temp = 90) {
  if (!model?.wearAttr) return;
  for (let i = 0; i < 4; i++) {
    const q = typeof w === 'number' ? null : w?.[i], k = Math.min(1, Math.max(0, q ? q.wear || 0 : typeof w === 'number' ? w : 0)), t = q && q.temp != null ? q.temp : temp;
    const cold = Math.min(1, Math.max(0, (82 - t) / 22)), hot = Math.min(1, Math.max(0, (t - 108) / 22)), o = model.wheels[i].tw;
    o[0] = k; o[1] = Math.min(1, k * .55 + hot * .6) * (k > .12 ? 1 : 0); o[2] = Math.min(1, k * .5 + cold * k * 1.4);
  }
  packWheels(model);
}
/** Muestra u oculta el piloto de serie del modelo de Blender (para montar otro en model.body). */
export function setStockDriver(model, visible) { setStockDriverV2(model, visible); }
// barrido de cambio de pintura del garaje: beginPaintWipe(nuevo, anterior) y setPaintWipe(nuevo, 0→1). Sólo coches 'hero'
export { beginPaintWipe, setPaintWipe } from './carGlb.js';
/** Dobla u oculta alerones y ruedas según phys.damage. Barato si nada cambió; con todo a 0 repara. */
export function applyDamage(model, damage) { if (model?.glb && damage) applyDamageV2(model, damage); }
/** Malla suelta para restos: 'fwl'|'fwr'|'fw'|'rw'|'wheel' o cualquier otra cosa → esquirla de carbono. Geometría compartida. */
let SHARDS = null;
export function spawnDebris(part = 'shard', model = null) {
  const m = debrisMesh(part, model); if (m) return m;
  if (!SHARDS) {
    SHARDS = []; const rnd = T.rng(91);
    for (let k = 0; k < 6; k++) {   // esquirlas: placas de laminado con contorno roto y algo de curva
      const sh = new THREE.Shape(), n = 6 + (rnd() * 4 | 0); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = .05 + rnd() * .10, x = Math.cos(a) * r * (1 + rnd()), y = Math.sin(a) * r; i ? sh.lineTo(x, y) : sh.moveTo(x, y); }
      sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: .004, bevelEnabled: false }), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) ** 2 * 1.5);
      g.computeVertexNormals(); g.center(); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); SHARDS.push(shareG(g));
    }
  }
  const d = new THREE.Mesh(SHARDS[Math.random() * SHARDS.length | 0], shared().carbon); d.castShadow = true; return d;
}

export function buildCar(team, opts = {}) {
  const S = shared();
  const kit = opts.procedural ? null : glbKit(opts.category || (team.cat === 'F2' ? 'F2' : 'F1'));
  if (kit) {
    const livery = opts.livery || null, st = teamStyle(team, livery);
    if (OFFICIAL[team.id] && (!livery || livery.pattern === 'oficial')) st.off = OFFICIAL[team.id];
    else if (!livery && TEAM_PATTERN[team.id] != null) st.style = TEAM_PATTERN[team.id];
    // colores en sRGB real (rgb() de arriba trabaja en lineal y los oscurecía); sólo se recorta el exceso de saturación
    const px = h => { const v = parseInt(h.slice(1), 16); return [v >> 16, v >> 8 & 255, v & 255]; };
    st.A = px(sober(livery?.c1 || team.c1, .97)); st.B = px(sober(livery?.c2 || team.c2, .97)); st.C = px(sober(livery?.c3 || team.c3, .97));
    const model = buildGlbCar(kit, team, opts, { shared: S, st, lodDist: lodDist(), syncWheels, numFont: livery && livery.numFont !== 'barlow' ? NUM_FONT_MAP[livery.numFont] : null });
    attachVisualUpgrades(model.body, opts.upgrades, S, livery?.c2 || team.c2, kit.cat);
    return model;
  }
  const HERO = !!opts.hero;
  const tHi = bodyTemplate(HERO ? 'hero' : 'hi'), tMid = bodyTemplate('mid'), tFar = bodyTemplate('far');
  const TM = teamMaterials(team, !!opts.isPlayer, opts.livery || null, HERO);
  const HS = HERO ? heroShared() : null;
  const root = new THREE.Group();
  const body = new THREE.Group();   // recibe cabeceo/balanceo
  root.add(body);
  const rainMat = new THREE.MeshStandardMaterial({ color: '#1c0303', emissive: '#ff1408', emissiveIntensity: .3, roughness: .4 });
  const exhaustMat = new THREE.MeshBasicMaterial({ color: '#1a0a04' });
  const mats = { paint: TM.hi, carbon: HERO ? HS.carbon : S.carbon, trim: S.trim, light: rainMat, exhaust: exhaustMat };
  const level = (t, paintMat) => {
    const g = new THREE.Group();
    for (const [role, geo] of Object.entries(t.merged)) {
      const m = new THREE.Mesh(geo, role === 'paint' ? paintMat : mats[role]);
      m.castShadow = role === 'paint' || role === 'carbon';
      m.receiveShadow = role !== 'light' && role !== 'exhaust';
      g.add(m);
    }
    return g;
  };
  const lod = new THREE.LOD();
  lod.addLevel(level(tHi, TM.hi), 0, .08);
  const [LOD_MID, LOD_FAR] = lodDist();
  lod.addLevel(level(tMid, TM.lo), LOD_MID, .08);
  const far = new THREE.Mesh(tFar.merged.paint, TM.lo); far.castShadow = true;
  lod.addLevel(far, LOD_FAR, .08);
  body.add(lod);

  // lámina superior fija en el borde del alerón trasero (sin alerón móvil)
  const wingTopBlade = new THREE.Mesh(upgradeGeos().wingTopBlade, S.carbon);
  wingTopBlade.position.set(0, .955, -2.615);
  wingTopBlade.castShadow = true;
  body.add(wingTopBlade);

  // Mejoras visuales del garaje (motor, aerodinámica, chasis, frenos)
  attachVisualUpgrades(body, opts.upgrades, S, opts.livery?.c2 || team.c2);

  // ruedas: 4 instancias en 1 draw call (alto y medio comparten la matriz de instancias)
  const compound = opts.compound || '#e10600';
  const wm = wheelMaterial(compound, HERO);
  const brakeGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.45, 0.06),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const wheels = [];
  for (const [x, z, w, front] of [[X_FW, Z_FA, W_FW, true], [-X_FW, Z_FA, W_FW, true], [X_RW, Z_RA, W_RW, false], [-X_RW, Z_RA, W_RW, false]]) {
    const steer = new THREE.Group(); steer.position.set(x, R_WHEEL, z);
    const spin = new THREE.Group(); steer.add(spin);
    // disco de freno incandescente dentro de la llanta (visible en frenadas fuertes)
    const glow = new THREE.Mesh(S.brakeDiscGeo, brakeGlowMat);
    glow.position.x = x > 0 ? w * 0.34 : -w * 0.34;
    glow.visible = false;
    steer.add(glow);
    if (HERO) { // pinza fija (no gira con la rueda), por fuera del disco y por dentro de los radios
      const cal = new THREE.Mesh(HS.caliperGeo, HS.caliper);
      cal.position.x = Math.sign(x) * w * .335;
      cal.castShadow = false;
      steer.add(cal);
    }
    root.add(steer);
    wheels.push({ steer, spin, glow, front, baseY: R_WHEEL, radius: R_WHEEL, width: w });
  }
  const instHi = new THREE.InstancedMesh(wheelGeometry(HERO ? 'hero' : 'hi'), wm, 4);
  const instLo = new THREE.InstancedMesh(wheelGeometry('lo'), wm, 4);
  instLo.instanceMatrix = instHi.instanceMatrix;
  if (HERO) { // llantas forjadas reales: comparten la matriz de instancias de los neumáticos
    const rims = new THREE.InstancedMesh(heroRimGeometry(), HS.rim, 4);
    rims.instanceMatrix = instHi.instanceMatrix;
    rims.castShadow = true; rims.boundingSphere = new THREE.Sphere(V(0, R_WHEEL, 0), 2.4);
    instHi.add(rims);
  }
  for (const im of [instHi, instLo]) { im.castShadow = true; im.receiveShadow = true; im.boundingSphere = new THREE.Sphere(V(0, R_WHEEL, 0), 2.4); }
  const model = { root, body, wheels, wheelInst: instHi, wheelMeshes: [instHi, instLo], hero: HERO, brakeGlowMat };
  syncWheels(model);
  // en el garaje nadie llama a animateCar: sincroniza al dibujar
  instHi.onBeforeRender = () => syncWheels(model);
  const wl = new THREE.LOD();
  wl.addLevel(instHi, 0, .08); wl.addLevel(instLo, LOD_MID, .08); wl.addLevel(new THREE.Object3D(), LOD_FAR, .08);
  root.add(wl);

  const blob = new THREE.Mesh(S.blobGeo, S.blobMat);
  blob.position.y = .015; blob.renderOrder = 1; blob.userData.blob = true;
  root.add(blob);

  const wTris = l => wheelGeometry(l).index.count / 3 * 4;
  const stats = {
    hi: { tris: Math.round(tHi.tris + wTris(HERO ? 'hero' : 'hi')), calls: Object.keys(tHi.merged).length + 2 },
    mid: { tris: Math.round(tMid.tris + wTris('lo')), calls: Object.keys(tMid.merged).length + 2 },
    far: { tris: Math.round(tFar.tris), calls: 2 }
  };
  root.userData.lodStats = stats;
  return Object.assign(model, {
    rainLight: rainMat, exhaust: exhaustMat, lod, stats,
    materials: { paint: TM.hi, paintLo: TM.lo, carbon: S.carbon, trim: S.trim, wheels: wm }
  });
}

export function carStats() {
  const h = bodyTemplate('hi'), m = bodyTemplate('mid'), f = bodyTemplate('far');
  return { hi: h.tris, mid: m.tris, far: f.tris, wheelHi: wheelGeometry('hi').index.count / 3, wheelLo: wheelGeometry('lo').index.count / 3 };
}

// animar partes del coche según el estado físico interpolado (suspensión 4 ruedas + frenos térmicos)
// altura del suelo dibujado bajo un punto del coche: bombeo del asfalto y piano 3D (mismo perfil que trackBuilder.js)
const KX = [-.1, .04, .75, 1.25, 1.5, 1.62], KH = [.015, .03, .062, .085, .07, .03];
const crownAt = (t, lat, h = t.half) => Math.abs(lat) < h ? .02 + .07 * (1 - (lat / h) ** 2) : .04;
function groundAt(phys, sh, ch, x, z) {
  const t = phys.track, sd = t.side[phys.index], tg = t.tan[phys.index], lat = phys.lat + x * (ch * sd.x - sh * sd.z) + z * (sh * sd.x + ch * sd.z), hw = t.halfAt ? t.halfAt[phys.index] : t.half, u = Math.abs(lat) - hw;
  if (u > KX[0] && u < KX[5]) {
    const N = t.N, d = z * (sh * tg.x + ch * tg.z) + x * (ch * tg.x - sh * tg.z), j = ((phys.index + Math.round(d / t.ds)) % N + N) % N;
    if ((lat > 0 ? t.kerbR : t.kerbL)[j]) { let i = 0; while (u > KX[i + 1]) i++; return KH[i] + (KH[i + 1] - KH[i]) * (u - KX[i]) / (KX[i + 1] - KX[i]); }
  }
  return crownAt(t, lat, hw);
}
// cota de la línea central a d metros del punto i
// (con el peralte de la pista a `lat` metros del eje)
function lineY(t, i, d, lat = 0) { const f = d / t.ds, k = Math.floor(f), a = ((i + k) % t.N + t.N) % t.N, b = (a + 1) % t.N, ya = t.pts[a].y + (t.tilt ? t.tilt(a, lat) : 0), yb = t.pts[b].y + (t.tilt ? t.tilt(b, lat) : 0); return ya + (yb - ya) * (f - k); }
const R4 = [0, 0, 0, 0];
export function animateCar(model, phys, dt, time) {
  if (model.glb) mostrarReglaje(phys);
  const rPos = phys.renderPos || phys.pos;
  if (rPos) model.root.position.copy(rPos);
  const rHead = typeof phys.renderHeading === 'number' ? phys.renderHeading : (phys.heading || 0);
  const rPitch = typeof phys.renderPitch === 'number' ? phys.renderPitch : (phys.pitch || 0);
  const rRoll = typeof phys.renderRoll === 'number' ? phys.renderRoll : (phys.roll || 0);
  const rHeave = typeof phys.renderHeave === 'number' ? phys.renderHeave : 0;
  const v = phys.v || 0, tr = phys.track, idx = phys.index || 0, slope = tr && tr.slope ? tr.slope[idx] || 0 : 0;
  const ch = Math.cos(rHead), sh = Math.sin(rHead), tg = tr && tr.tan ? tr.tan[idx] : null, kf = 1 - Math.exp(-dt * 14);
  // el coche entero se apoya en el plano de la pista (pendiente vista desde su rumbo); la carrocería sólo añade su balanceo
  const gnd = !!(tr && tr.side && tr.kerbL && tr.pts && phys.lat !== undefined && !phys.ghost), al = gnd ? (rPos.x - tr.pts[idx].x) * tg.x + (rPos.z - tr.pts[idx].z) * tg.z : 0, cz = tg ? sh * tg.x + ch * tg.z : 1, cx = tg ? ch * tg.x - sh * tg.z : 0;
  const sd = gnd ? tr.side[idx] : null, la = gnd ? phys.lat : 0, lz = gnd ? sh * sd.x + ch * sd.z : 0, lx = gnd ? ch * sd.x - sh * sd.z : 0;      // cuánto avanza en lateral cada metro hacia delante / hacia la izquierda del coche
  const y0 = gnd ? lineY(tr, idx, al, la) : 0, gx = gnd ? -Math.atan((lineY(tr, idx, al + 1.8 * cz, la + 1.8 * lz) - lineY(tr, idx, al - 1.8 * cz, la - 1.8 * lz)) / 3.6) : -Math.atan(slope * cz), gz = Math.atan(slope * cx + (gnd && tr.tilt ? (tr.tilt(idx, la + .8 * lx) - tr.tilt(idx, la - .8 * lx)) / 1.6 : 0));
  const G = model.gnd || (model.gnd = { x: gx, z: gz, y: 0, px: 0, pz: 0, h: [0, 0, 0, 0] });
  if (gnd) G.x = gx; else G.x += (gx - G.x) * kf; G.z += (gz - G.z) * kf;
  model.root.rotation.set(G.x, rHead, G.z, 'YXZ');
  const lift = phys.hop > .02 ? phys.hop : 0; const sus = (phys.suspension || 0) * .7; 
  if (gnd) model.root.position.y = y0 + (phys.hop || 0); else model.root.position.y -= sus;       // el temblor del asfalto es de la carrocería, no de las gomas
  // altura real del suelo bajo cada rueda (pianos) y plano medio que forman
  const H = G.h, W = model.wheels, WB = W[0].steer.position.z - W[2].steer.position.z; let hm = 0;
  for (let k = 0; k < 4; k++) { const p = W[k].steer.position, t = gnd ? groundAt(phys, sh, ch, p.x, p.z) : 0; if (!G.on) H[k] = t; H[k] += (t - H[k]) * (1 - Math.exp(-dt * 45)); const e = gnd ? lineY(tr, idx, al + p.z * cz + p.x * cx, la + p.z * lz + p.x * lx) - y0 + p.z * Math.tan(G.x) - p.x * Math.tan(G.z) : 0; R4[k] = H[k] + e; hm += H[k] * .25; }
  if (!G.on) { G.on = true; G.y = hm; } G.y += (hm - G.y) * kf; G.px += ((H[2] + H[3] - H[0] - H[1]) / (2 * WB) - G.px) * kf; G.pz += ((H[0] + H[2] - H[1] - H[3]) / 3.2 - G.pz) * kf;
  model.body.rotation.set(rPitch * .7 + G.px * .8, 0, -rRoll * .6 + G.pz * .8);      // rigidez de F1: se nota, pero no se tumba
  const kerbShake = phys.onKerb ? Math.sin(time * 90) * .0045 * Math.min(1, Math.abs(v) / 30) : 0;
  model.body.position.y = rHeave + sus + G.y - Math.min(.022, v * v * 0.0000024) * (1 - .45 * (phys.aeroMode || 0)) + kerbShake;
  // dirección con geometría de Ackermann: la rueda interior cierra más. steer > 0 = derecha; +X es la izquierda del coche
  const st = (phys.steer || 0) * 1.25, tan = Math.tan(Math.max(-.62, Math.min(.62, st)));
  let maxBrakeTemp = 0;
  for (let k = 0; k < W.length; k++) {
    const w = W[k], wp = phys.wheels && phys.wheels[k], bx = w.steer.position.x, bz = w.steer.position.z;
    // la goma toca siempre el suelo: el centro queda a un radio menos lo que se aplasta por carga (4–13 mm)
    const load = wp && wp.staticLoad ? wp.load / wp.staticLoad : 1, sq = lift ? 0 : Math.max(.003, Math.min(.013, .0055 * load));
    w.squash += (sq - w.squash) * Math.min(1, dt * 18);
    const droop = lift ? Math.min(.03, lift * .5) : 0;
    w.steer.position.y = w.baseY + R4[k] - w.squash - droop;
    // recorrido visto desde el chasis → brazos de suspensión
    w.rel = w.steer.position.y - w.baseY - (model.body.position.y - bz * model.body.rotation.x + bx * model.body.rotation.z);
    // giro = v / r, con patinaje al acelerar y bloqueo al frenar
    const lk = wp ? wp.lock || 0 : 0, lock = lk <= .35 ? 0 : Math.min(1, (lk - .35) / .4), slip = w.front ? 0 : phys.wheelSpin || 0, om = v / (w.radius - w.squash / 3) * (1 - lock * .97) * (1 + slip * 1.6) + slip * 6;
    w.omega = om; w.spin.rotation.x = (w.spin.rotation.x + om * dt) % (Math.PI * 2);
    const rate = Math.abs(om) * w.radius, bl = rate <= 5 ? 0 : Math.min(1, (rate - 5) / 20); w.blur = bl;
    if (w.front) w.steer.rotation.y = -Math.atan(WB * tan / (WB + bx * tan));
    const bt = wp ? wp.brakeTemp : 0; if (bt > maxBrakeTemp) maxBrakeTemp = bt;
    if (w.glow) w.glow.visible = bt > 0.18 && !w.off;
  }
  if (model.travel) {
    const q = k => Math.max(0, Math.min(255, Math.round(W[k].rel * 2000) + 128)), x = q(0) + 256 * q(1), y = q(2) + 256 * q(3), A = model.travel;
    const k = Math.round((phys.aeroMode || 0) * 16) / 16;     // flaps abiertos en el modo recta
    if (A.array[0] !== x || A.array[1] !== y || A.array[2] !== k) { A.array[0] = x; A.array[1] = y; A.array[2] = k; A.needsUpdate = true; }
  }
  if (model.steerWheel) model.steerWheel.rotation.z = Math.max(-2.4, Math.min(2.4, (phys.steer || 0) * 6.5));
  if (model.contact) {     // la sombra se queda en el suelo: más densa cuanto más bajo va el fondo, se disuelve si el coche salta
    const c = model.contact; c.position.y = .022 + G.y - lift; c.rotation.set(G.px, 0, G.pz);
    c.material.opacity = Math.max(.12, Math.min(1, .92 - (model.body.position.y - G.y) * 5) - lift * 1.6);
  }
  if (model.dirt && !phys.ghost) model.dirt.value = Math.min(.85, model.dirt.value + Math.abs(v) * dt * (phys.wheels && (phys.wheels[2].surface === 'grava' || phys.wheels[2].surface === 'hierba') ? 1 / 2500 : 1 / 42000));
  if (model.brakeGlowMat) {
    const gAmt = Math.max(0, Math.min(1, (maxBrakeTemp - 0.18) / 0.72));
    model.brakeGlowMat.opacity = gAmt * 0.85;
    model.brakeGlowMat.color.setRGB(1.8 + gAmt * 1.6, 0.28 + gAmt * 0.62, 0.04 + gAmt * 0.14);
  }
  syncWheels(model);
  // neumáticos y daños (tyres.js / damage.js); si la física no los publica no se hace nada
  if (phys.tyre) { if (phys.tyre.compound && phys.tyre.compound !== model.compoundShown) { model.compoundShown = phys.tyre.compound; setCompound(model, phys.tyre.compound); } setTyreWear(model, phys.tyre.w || phys.tyre.wear || 0, phys.tyre.temp); }
  if (phys.damage) applyDamage(model, phys.damage);
  // luz trasera: parpadea al recuperar energía en frenada; fija y más intensa en modo adelantamiento
  const brake = phys.brake || 0, ot = !!phys.overtakeActive;
  const harvesting = brake > .15 && v > 8;
  model.rainLight.emissiveIntensity = harvesting ? ((time * 5) % 1 < .5 ? 5 : .15) : ot ? 2.2 : 1;
  if (model.exhaust) {
    const heat = Math.min(1, (phys.throttle || 0) * Math.min(1, Math.abs(v) / 40));
    const k = .02 + heat * (.20 + Math.sin(time * 37) * .03) * (ot ? 1.5 : 1);     // brasa en el interior del tubo, no una bombilla
    if (ot) model.exhaust.color.setRGB(2.2 * k, 1.3 * k, .8 * k);
    else model.exhaust.color.setRGB(2.0 * k, .65 * k, .18 * k);
  }
}
