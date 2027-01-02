// FORMULA ULTIMATE — Kit del mundo: piezas 3D de Blender (world_kit.glb, world_trees.glb) y texturas de suelo horneadas.
//  · Un solo material 'kit' (color por vértice con oclusión horneada; uv = código de rugosidad/metal/emisión/tinte).
//  · KitBatch: BatchedMesh con todas las piezas del circuito → 1 llamada de dibujo, con descarte por pieza y dos niveles de detalle.
//  · WU: uniformes compartidos por todos los materiales del mundo (noche, agua en pista, lluvia, reflejo…).
import { preloadSocios, pintarSocio } from './socios.js';
import * as THREE from 'three';
import { loadModel, loadTexture, getModel } from './assets.js';
import { makeCanvas, tex, getMaxAniso, getLight, conMuestras, ruidoSuelo } from './textures.js';
import { loadGeo } from './geoWorld.js';
import { recortar, esferaDe } from './recorte.js';
import { LZ, cargaLuz, conLuz } from './luzHorneada.js';

const TEX = ['asfalto', 'grava', 'hierba', 'arena'];
const texMap = {};
// en ordenador las piezas y los árboles aparecen mucho más lejos (en el móvil manda la batería)
export const DESK = typeof matchMedia === 'function' && !matchMedia('(pointer:coarse)').matches && !/iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) && !/[?&]touch\b/.test(location.search);
// def (opcional): copia de la definición del circuito; se le añade el entorno real (def.geo) si su archivo carga
export async function preloadWorld(quality = 'alta', def = null) {
  const jobs = [loadGeo(def), preloadSocios(), loadModel('world_kit'), loadModel('world_trees'), loadTexture('world_arboles.webp').then(t => { texMap.arboles = t; }), loadTexture('world_gente.webp').then(t => { texMap.gente = t; })];
  const playa = !/^(desierto|dunas)$/.test(def?.tema?.suelo || '');      // en el teléfono, donde la arena es sólo un fondo lejano va a la mitad (4 MB menos)
  for (const n of TEX) {
    jobs.push(loadTexture(`${n === 'arena' && playa && getLight() ? 'm/' : ''}world_${n}_c.webp`).then(t => { texMap[n + '_c'] = t; }));
    if (quality !== 'baja' && n !== 'asfalto') jobs.push(loadTexture(`world_${n}_n.webp`, { srgb: false }).then(t => { texMap[n + '_n'] = t; }));
  }
  const todo = Promise.all(jobs); if (def) await cargaLuz(def.id, quality, todo); await todo;
  for (const k in texMap) { const t = texMap[k]; if (!t) continue; if (k !== 'arboles') t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(getMaxAniso(), getLight() ? ANISO_TEL[k] || 8 : 16); }
}
// filtrado en ángulo en el teléfono: pasto y arena se ven a ras casi siempre y cada lectura costaba hasta ocho; a densidad 2x no se distingue de 2
const ANISO_TEL = { hierba_c: 2, arena_c: 2, grava_c: 4, asfalto_c: 4, hierba_n: 2, arena_n: 2, grava_n: 2 };
export const wtex = (k) => texMap[k] || null;
export const worldReady = () => !!(getModel('world_kit') && getModel('world_trees') && texMap.asfalto_c && texMap.grava_c && texMap.hierba_c && texMap.arena_c && texMap.arboles && texMap.gente);

// ---------------------------------------------------------------- uniformes comunes
export const WU = {
  uNight: { value: 0 }, uGlow: { value: 1 }, uWet: { value: 0 }, uDry: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 }, uFoco: LZ.uFoco,   // uFoco: 0 sol … 1 pista iluminada con focos
  tRefl: { value: null }, uReflOn: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uTreeNear: { value: 0 }
};
export const GLSL_NOISE = `
float wH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(wH(i), wH(i+vec2(1,0)), f.x), mix(wH(i+vec2(0,1)), wH(i+vec2(1,1)), f.x), f.y); }
`;

// ---------------------------------------------------------------- material del kit
export function kitMaterial(quality) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), SUC = quality !== 'baja';
  m.userData.ownEnv = 1;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight: WU.uNight, uGlow: WU.uGlow, uWet: WU.uWet, ...(SUC ? { tR: { value: ruidoSuelo() } } : {}) });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nflat varying vec3 vKit; varying float vLit, vPie;')
      .replace('#include <color_vertex>', `vPie = color.a > .998 ? position.y : color.a * 4. - .3; vKit = vec3(uv, color.a > .998 ? .5 : 2.5); vColor = vec4(color.rgb, 1.); vLit = 1.;
        #ifdef USE_BATCHING_COLOR
        { int kj = int(getIndirectIndex(gl_DrawID)), ks = textureSize(batchingColorTexture, 0).x; vec4 kc = texelFetch(batchingColorTexture, ivec2(kj % ks, kj / ks), 0); vColor.rgb *= mix(vec3(1.), kc.rgb, step(1., uv.x)); vLit = kc.a; }
        #endif`).replace('#include <batching_vertex>', `#include <batching_vertex>
        #ifdef USE_BATCHING
        // cada pieza, apenas distinta de su vecina: tono, claridad y rugosidad salen de dónde está puesta (las barreras, en coordenadas de mundo, quedan en el medio)
        { vec2 kp = batchingMatrix[3].xz; if (dot(kp, kp) > .01) vKit.z = fract(sin(dot(kp, vec2(12.9898, 78.233))) * 43758.5453) * .98 + .01; float kh = fract(vKit.z); vColor.rgb *= mix(vec3(.975, .955, .925), vec3(1.0, 1.02, 1.045), kh) * (.96 + .1 * fract(kh * 7.3)); }
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nflat varying vec3 vKit; varying float vLit, vPie; uniform float uNight, uGlow, uWet; float kE;' + (SUC ? ' uniform sampler2D tR;' : ''))
      .replace('#include <color_fragment>', `float kK = floor(vKit.y * .5 + 1e-3), kN = step(64., kK); vec3 kC = vColor.rgb;
        kE = (kK - 64. * kN) / 8. * mix(1., uNight, kN);
        // ventanas encendidas: de día son cristal oscuro
        kC = mix(kC, vec3(.018, .026, .034), kN * (1. - uNight) * step(min(kC.r, kC.b), .97));
        diffuseColor.rgb *= kC * (1. - .25 * uWet) * vLit;
        ${SUC ? `// suciedad: una sola lectura del ruido compartido. Chorreras verticales y manchas; abajo, mugre de borde irregular y la junta con el piso casi sin luz
        vec4 kR = texture2D(tR, vec2(dot(vLz, vec2(.83, .56)) * 2.6, vPie * .55) * .015625);
        { float bajo = (1. - kN) * step(-.31, vPie), pie = (1. - smoothstep(.0, .22 + .34 * kR.g, vPie)) * bajo;
          diffuseColor.rgb *= (1. - vec3(.36, .39, .44) * pie) * (1. - .30 * (1. - smoothstep(.0, .09, vPie)) * bajo) * (1. - .2 * smoothstep(.48, .78, kR.r) * (1. - smoothstep(1., 4., vPie)) * bajo);
          diffuseColor.rgb *= 1. - .13 * (1. - smoothstep(.1, 2.6, vPie)) * bajo;      // el pie de los edificios ve menos cielo
          float canto = step(2., vKit.z) * smoothstep(.95, 1.02, vPie) * (1. - smoothstep(1.1, 1.14, vPie)) * smoothstep(.5, .72, kR.a * .7 + kR.r * .3); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + .05, canto * .7);      // canto superior del muro, saltado por el roce
          kR.b = (kR.b - .5) * .34 + .2 * pie + (fract(vKit.z * 3.7) - .5) * .14; }` : `diffuseColor.rgb *= 1. - vec3(.34, .37, .42) * (1. - smoothstep(.0, .3, vPie)) * step(-.31, vPie) * (1. - kN);      // mugre y salpicaduras al pie de muros y vallas`}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${SUC ? 'clamp(fract(vKit.x) + kR.b * (1. - kN) * (.35 + .65 * fract(vKit.x)), .05, 1.)' : 'fract(vKit.x)'}; roughnessFactor = mix(roughnessFactor, roughnessFactor * .45, uWet);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(vKit.y - 2. * floor(vKit.y * .5 + 1e-3), 0., 1.);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * kE * uGlow;'); if (quality !== 'baja') conLuz(sh, { a: .5, f: .6, fuera: 1.4 });
  };
  m.customProgramCacheKey = () => 'fuKit' + (quality === 'baja' ? 0 : 1);
  return m;
}

// ---------------------------------------------------------------- geometrías del kit (sin cuantizar, en metros)
const geoCache = new Map();
function plain(o, code) { // code: uv es el código de acabado (el exportador glTF invierte v)
  const g = o.geometry, n = g.attributes.position.count, mw = o.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(mw);
  const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Uint8Array(n * 4), v = new THREE.Vector3(), A = g.attributes, c = A.color;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(A.position, i).applyMatrix4(mw).toArray(P, i * 3); v.fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize().toArray(Nn, i * 3);
    U[i * 2] = A.uv.getX(i); U[i * 2 + 1] = code ? 1 - A.uv.getY(i) : A.uv.getY(i); C[i * 4] = c.getX(i) * 255; C[i * 4 + 1] = c.getY(i) * 255; C[i * 4 + 2] = c.getZ(i) * 255; C[i * 4 + 3] = 255;
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); r.setAttribute('uv', new THREE.BufferAttribute(U, 2)); r.setAttribute('color', new THREE.BufferAttribute(C, 4, true));
  r.setIndex(new THREE.BufferAttribute(new Uint32Array(g.index.array), 1)); r.computeBoundingSphere(); r.computeBoundingBox(); r.userData.shared = true;
  return r;
}
export function kitGeo(name, lib = 'world_kit') {
  const key = lib + ':' + name;
  if (!geoCache.has(key)) { const o = getModel(lib)?.nodes[name]; geoCache.set(key, o && o.geometry ? plain(o, lib === 'world_kit' && !name.includes('__gente')) : null); }
  return geoCache.get(key);
}
// piezas procedurales propias que se colocan igual que las de Blender
export function regKitGeo(name, crear) { const k = 'world_kit:' + name; if (!geoCache.get(k)) { const g = crear(); g.computeBoundingBox(); g.userData.shared = true; geoCache.set(k, g); } }
// suma geometría propia a una pieza del kit (sólo al nivel cercano): se dibuja en la misma orden
const fundidas = new Set();
export function fundirKit(name, crear) {
  const g = kitGeo(name); if (!g || fundidas.has(name)) return; fundidas.add(name); const K = crear(), b = K.build(), n = g.attributes.position.count, r = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'color']) { const A = g.attributes[k], B = b.attributes[k], C = new A.array.constructor(A.array.length + B.array.length); C.set(A.array); C.set(B.array, A.array.length); r.setAttribute(k, new THREE.BufferAttribute(C, A.itemSize, A.normalized)); }
  const I = new Uint32Array(g.index.count + b.index.count); I.set(g.index.array); for (let i = 0; i < b.index.count; i++) I[g.index.count + i] = b.index.array[i] + n; r.setIndex(new THREE.BufferAttribute(I, 1)); r.computeBoundingSphere(); r.computeBoundingBox(); r.userData.shared = true; g.dispose(); b.dispose(); geoCache.set('world_kit:' + name, r);
}
export const kitExtra = (name, lib) => getModel(lib)?.nodes[name]?.userData || {};

// constructor de geometría procedural con el mismo código de vértice que el kit (barreras, vallas, muros…)
export class KitGeo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  // alto: metros sobre el piso, en el alfa (255 = pieza suelta: vale su propia y)
  v(x, y, z, nx, ny, nz, m, k = 1, alto = null) { const c = m.c; this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(m.u, m.v); this.c.push(c.r * k * 255, c.g * k * 255, c.b * k * 255, alto === null ? 255 : Math.max(0, Math.min(254, (alto + .3) / 4 * 255))); return this.p.length / 3 - 1; }
  q(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  get count() { return this.i.length; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.c, v => Math.max(0, Math.min(255, v))), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1)); g.computeBoundingSphere(); return g;
  }
}
// acabado con la codificación del kit
export const fin = (hex, rough = .7, metal = 0, em = 0, night = false) => ({ c: new THREE.Color(hex), u: Math.min(.98, rough) + .01, v: Math.min(.98, metal) + .01 + 2 * (Math.round(em * 8) + (night ? 64 : 0)) });

// ---------------------------------------------------------------- lote de piezas
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), WHITE = new THREE.Color(1, 1, 1);
export class KitBatch {
  constructor(quality) { this.items = []; this.quality = quality; this.cur = 0; this.gente = []; this.filas = []; this.lodK = { baja: .45, media: .75, alta: 1, ultra: 1.5 }[quality] || 1; this.cullK = quality === 'baja' ? .6 : DESK ? 2.4 : 1; if (DESK && quality !== 'baja') this.lodK *= 1.7; }
  // coloca una pieza: el frente (+Z local) mira hacia (dx, dz)
  put(name, x, y, z, dx, dz, o = {}) {
    if (!kitGeo(name)) return false;
    const yaw = Math.atan2(dx, dz); _s.set(o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1); _q.setFromAxisAngle(UP, yaw); _p.set(x, y, z);
    const mat = new THREE.Matrix4().compose(_p, _q, _s);
    const r = kitGeo(name).boundingSphere.radius * Math.max(_s.x, _s.y, _s.z);
    const it = { name, mat, col: o.color ? new THREE.Color(o.color) : WHITE, x, z, lod: (o.lod ?? Math.max(22, Math.min(150, r * 7))) * this.lodK, cull: (o.cull ?? Math.min(9000, 60 + r * 130)) * this.cullK };
    this.items.push(it);
    if (kitGeo(name + '__gente') && o.gente !== false) this.gente.push([name + '__gente', mat]);
    return it;
  }
  addGeo(g0, g1, x, z, lod, cull = 1500) { for (const g of [g0, g1]) { const c = g?.attributes.color; if (c?.itemSize === 4) for (let i = 3; i < c.array.length; i += 4) if (c.array[i] === 255) c.array[i] = 254; }      // geometría en coordenadas de mundo: su y no es la altura sobre el piso
    this.items.push({ g0, g1, mat: new THREE.Matrix4(), col: WHITE, x, z, lod: lod * this.lodK, cull: DESK ? cull * 1.5 : cull }); }
  build(material) {
    const ids = new Map(); let nv = 0, ni = 0; const list = [];
    const reg = (key, g) => { if (!g || ids.has(key)) return; ids.set(key, g); nv += g.attributes.position.count; ni += g.index.count; list.push([key, g]); };
    this.items.forEach((it, k) => {
      if (it.g0) { it.k0 = 'c' + k; it.k1 = it.g1 ? 'd' + k : it.k0; reg(it.k0, it.g0); if (it.g1) reg(it.k1, it.g1); }
      else { it.k0 = it.name; it.k1 = kitGeo(it.name + '_l1') ? it.name + '_l1' : it.name; reg(it.k0, kitGeo(it.k0)); reg(it.k1, kitGeo(it.k1)); }
    });
    if (!this.items.length) return null;
    // lo que ya está en coordenadas de mundo va seguido en el índice (primero todo lo cercano, después lo lejano): en el teléfono los tramos vecinos salen juntos
    const turno = new Map(); for (const it of this.items) if (it.g0) { turno.set(it.k0, it.g1 ? 1 : 3); if (it.g1) turno.set(it.k1, 2); } list.sort((p, q) => (turno.get(p[0]) || 0) - (turno.get(q[0]) || 0));
    const bm = new THREE.BatchedMesh(this.items.length, nv, ni, material); const gid = new Map(), mundo = new Uint16Array(this.items.length);
    for (const [key, g] of list) gid.set(key, bm.addGeometry(g));
    for (const it of this.items) { it.a = gid.get(it.k0); it.b = gid.get(it.k1); it.id = bm.addInstance(it.b); bm.setMatrixAt(it.id, it.mat); bm.setColorAt(it.id, it.col); it.st = 1; if (this.lit) bm._colorsTexture.image.data[it.id * 4 + 3] = this.lit(it.x, it.z); if (it.g0) mundo[it.id] = 1 + Math.round(bm._colorsTexture.image.data[it.id * 4 + 3] * 1000); }
    for (const it of this.items) if (it.g0) { it.g0.dispose(); it.g1?.dispose(); it.g0 = it.g1 = null; }
    bm.frustumCulled = false; bm.castShadow = this.quality !== 'baja'; bm.receiveShadow = true; bm.name = 'mundo_kit'; bm.computeBoundingSphere(); this.mesh = bm;
    const E = new Float32Array(this.items.length * 4); for (const it of this.items) { esferaDe(bm, it.a, it.mat, E, it.id); esferaDe(bm, it.b, it.mat, E, it.id); } this.recorte = recortar(bm, E, i => mundo[i]);
    return bm;
  }
  // niveles de detalle: revisa todas (all) o una fracción por fotograma
  update(cam, all = false) {
    const bm = this.mesh; if (!bm) return; if (all) this.recorte.sucio(); const L = this.items, n = all ? L.length : Math.min(L.length, Math.ceil(L.length / 6));
    for (let k = 0; k < n; k++) {
      const it = L[this.cur = (this.cur + 1) % L.length], dx = it.x - cam.x, dz = it.z - cam.z, d = Math.sqrt(dx * dx + dz * dz), st = d > it.cull ? 2 : d > it.lod * (it.st === 0 ? 1.08 : 1) ? 1 : 0;
      if (st === it.st) continue; this.recorte.cambio();
      if (st === 2) bm.setVisibleAt(it.id, false); else { if (it.st === 2) bm.setVisibleAt(it.id, true); bm.setGeometryIdAt(it.id, st ? it.b : it.a); }
      it.st = st;
    }
  }
  // hinchada: banderas y lonas que flamean entre el público (colores del país anfitrión y de los equipos)
  buildBanderas(quality, pal, R) {
    if (!this.gente.length || quality === 'baja') return null;
    const n = Math.min({ media: 180, alta: DESK ? 620 : 330, ultra: 1100 }[quality], this.gente.length * 14), P = [], C = [], F = [], O = [], I = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Color(), SX = 5, tot = this.gente.length;
    for (let k = 0; k < n; k++) {
      const [name, mat] = this.gente[Math.floor(R() * tot)], g = kitGeo(name), A = g.attributes.position, q = Math.floor(R() * (g.index.count / 3)) * 3, u = R(), i0 = g.index.array[q], i1 = g.index.array[q + 1], i2 = g.index.array[q + 2];
      a.fromBufferAttribute(A, i0).lerp(b.fromBufferAttribute(A, i1), u).lerp(b.fromBufferAttribute(A, i2), R() * .5).applyMatrix4(mat);
      const e = mat.elements, l = Math.hypot(e[8], e[10]) || 1, fx = e[8] / l, fz = e[10] / l, rx = fz, rz = -fx, w = .9 + R() * R() * 1.5, h = w * .64, y0 = a.y + .35 + R() * .5, col = pal[Math.floor(R() * pal.length)], ph = R() * 6.283, d = R() < .5 ? 1 : -1, v0 = P.length / 3, lean = (R() - .5) * .5;
      for (let i = 0; i <= SX; i++) for (let j = 0; j <= 3; j++) {
        const s = i / SX, t = Math.min(1, j === 0 ? 0 : j === 1 ? .5 : j === 2 ? .5 : 1), o = d * s * w + lean * t; P.push(a.x + rx * o + fx * .35, y0 + t * h, a.z + rz * o + fz * .35); c.set(col[(col.length > 2 ? (s < .34 ? 0 : s < .67 ? 1 : 2) : j < 2 ? 0 : 1) % col.length]); C.push(c.r, c.g, c.b); F.push(fx, fz, s, ph);
      }
      for (let i = 0; i < SX; i++) for (const j of [0, 2]) { const q0 = v0 + i * 4 + j, q1 = q0 + 4; I.push(q0, q1, q1 + 1, q0, q1 + 1, q0 + 1); }
    }
    void O; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius += 3;
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.onBeforeCompile = (sh) => { sh.uniforms.uTime = WU.uTime; sh.uniforms.uLuz = m.userData.luz; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aF; uniform float uTime; varying float vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat wv = sin(uTime * 7.5 + aF.w - aF.z * 6.) ; vO = .82 + .18 * wv * aF.z; transformed.xz += aF.xy * wv * .16 * aF.z; transformed.y += .22 * sin(uTime * 2.4 + aF.w) - .12 * aF.z * aF.z;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vO; uniform float uLuz;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vO * uLuz;'); }; m.userData.luz = { value: .62 }; m.customProgramCacheKey = () => 'fuHinchada';
    const me = new THREE.Mesh(g, m); me.name = 'mundo_banderas'; me.matrixAutoUpdate = false; return me;
  }
  // público: una malla estática con todas las tiras (alfa); se mueve un poco en el sombreador
  buildGente(quality) {
    if (!this.gente.length && !this.filas.length) return null;
    const P = [], U = [], N = [], C = [], I = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
    this.gente.forEach(([name, mat], j) => {
      const g = kitGeo(name), b = P.length / 3, A = g.attributes; nm.getNormalMatrix(mat); const du = ((j * 7) % 13) / 13, dv = (j * 3) % 8 / 8;
      for (let i = 0; i < A.position.count; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(mat); P.push(v.x, v.y, v.z); v.fromBufferAttribute(A.normal, i).applyMatrix3(nm); N.push(v.x, v.y, v.z); U.push(A.uv.getX(i) + du, A.uv.getY(i) + dv); C.push(((i >> 2) * .37 + j * .61) % 1); }
      for (const i of g.index.array) I.push(i + b);
    });
    // público sentado en laderas: una tira por fila [extremo a, extremo b, hacia la pista, azar]
    this.filas.forEach(([a, b, f, q], j) => { const s = P.length / 3, l = Math.hypot(b[0] - a[0], b[2] - a[2]) / 16, v0 = Math.floor(q * 8) / 8 + .003, u0 = q * 7.3; const der = (b[0] - a[0]) * f[1] - (b[2] - a[2]) * f[0] < 0; for (const [p, h, u] of [[a, 0, 0], [b, 0, l], [b, 1.02, l], [a, 1.02, 0]]) { P.push(p[0], p[1] + h, p[2]); N.push(f[0] * .5, .85, f[1] * .5); U.push(u0 + u, v0 + (h ? .119 : 0)); C.push((j * .37) % 1); } der ? I.push(s, s + 2, s + 1, s, s + 3, s + 2) : I.push(s, s + 1, s + 2, s, s + 2, s + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aFase', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I); g.computeBoundingSphere();
    const hq = conMuestras();
    const m = new THREE.MeshLambertMaterial({ map: texMap.gente, alphaTest: hq ? .35 : .45, alphaToCoverage: hq, color: '#c9c9cc', emissive: '#c4d0e4', emissiveMap: texMap.gente, emissiveIntensity: .2 });   // luz de cielo y rebote: el público a contraluz no queda negro
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = WU.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFase; uniform float uTime; varying vec3 vFila;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFila = mix(vec3(1.05, 1., .94), vec3(.95, 1., 1.06), fract(aFase * 7.13)) * (.84 + .3 * fract(aFase * 13.7));\ntransformed.y += .035 * max(0., sin(uTime * (3.2 + aFase * 2.) + aFase * 40.)) - .01;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFila;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vFila; float gl = dot(diffuseColor.rgb, vec3(.3,.59,.11)); diffuseColor.rgb = mix(vec3(gl), diffuseColor.rgb, .72);');
    };
    m.customProgramCacheKey = () => 'fuGente';
    const mesh = new THREE.Mesh(g, m); mesh.name = 'mundo_gente'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; return mesh;
  }
}

// ---------------------------------------------------------------- atlas de rótulos (socios oficiales), 4 × 8 celdas de 512 × 128
let _sig = null;
export function signAtlas(teams = []) {
  if (_sig) return _sig;
  const W = 2048, H = 1024, cw = 512, ch = 128; const [c, x] = makeCanvas(W, H);
  const F = (s, w = 900) => `${w} ${s}px "Titillium Web", "Arial Narrow", Arial, sans-serif`;
  const cell = (k) => [(k % 4) * cw, (k >> 2) * ch];
  const fit = (t, cx, cy, s, max, w) => { x.font = F(s, w); x.textAlign = 'center'; x.textBaseline = 'middle'; const m = x.measureText(t).width; x.save(); x.translate(cx, cy + s * .04); x.scale(Math.min(1, max / m), 1); x.fillText(t, 0, 0); x.restore(); };
  for (let k = 0; k < 12; k++) { const [a, b] = cell(k); if (!pintarSocio(x, k, a, b, cw, ch)) { x.fillStyle = '#101218'; x.fillRect(a, b, cw, ch); x.fillStyle = '#fff'; fit('FORMULA ULTIMATE', a + cw / 2, b + 66, 70, 450); } }
  { const [a, b] = cell(12); x.fillStyle = '#0e0f14'; x.fillRect(a, b, cw, ch); x.fillStyle = '#e10a1e'; x.fillRect(a, b, cw, 9); x.fillRect(a, b + ch - 9, cw, 9); x.fillStyle = '#fff'; fit('GRAN PREMIO', a + cw / 2, b + 66, 84, 440); }
  { const [a, b] = cell(13); x.fillStyle = '#e10a1e'; x.fillRect(a, b, cw, ch); x.fillStyle = '#fff'; fit('FORMULA ULTIMATE', a + cw / 2, b + 66, 70, 450); }
  const sq = (k, j) => { const [a, b] = cell(k); return [a + j * 128, b]; };
  ['300', '200', '100', '50'].forEach((t, j) => { const [a, b] = sq(14, j); x.fillStyle = '#f5f5f2'; x.fillRect(a, b, 128, 128); x.fillStyle = '#101114'; x.fillRect(a + 7, b + 7, 114, 114); x.fillStyle = '#fff'; fit(t, a + 64, b + 66, 66, 100); });
  { let [a, b] = sq(15, 0); x.fillStyle = '#fff'; x.fillRect(a, b, 128, 128); x.strokeStyle = '#d0101c'; x.lineWidth = 15; x.beginPath(); x.arc(a + 64, b + 64, 50, 0, 7); x.stroke(); x.fillStyle = '#111'; fit('80', a + 64, b + 66, 62, 80);
    [a, b] = sq(15, 1); x.fillStyle = '#0c4da2'; x.fillRect(a, b, 128, 128); x.fillStyle = '#fff'; fit('BOX', a + 64, b + 48, 50, 100); x.beginPath(); x.moveTo(a + 34, b + 82); x.lineTo(a + 94, b + 82); x.lineTo(a + 64, b + 116); x.fill();
    [a, b] = sq(15, 2); x.fillStyle = '#17803a'; x.fillRect(a, b, 128, 128); x.fillStyle = '#fff'; fit('SALIDA', a + 64, b + 44, 34, 112); fit('BOXES', a + 64, b + 84, 34, 112);
    [a, b] = sq(15, 3); x.fillStyle = '#050607'; x.fillRect(a, b, 128, 128); x.fillStyle = '#1b3a1f'; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) x.fillRect(a + 6 + i * 10, b + 6 + j * 10, 6, 6); }
  teams.slice(0, 11).forEach((t, k) => { const [a, b] = cell(16 + k); x.fillStyle = t.c1 || '#222'; x.fillRect(a, b, cw, ch); x.fillStyle = t.c2 || '#fff'; x.fillRect(a, b + ch - 12, cw, 12); const col = new THREE.Color(t.c1 || '#222'); x.fillStyle = col.r * .3 + col.g * .6 + col.b * .1 > .32 ? '#101114' : '#ffffff'; fit([t.codigo, ...new Set([t.num, ...(t.pilotos || []).map(p => p.num)])].filter(Boolean).slice(0, 3).join('  '), a + cw / 2, b + 58, 74, 450); });
  { const [a, b] = cell(28); x.fillStyle = '#04070b'; x.fillRect(a, b, cw, ch); x.font = F(17, 700); x.textAlign = 'left'; x.textBaseline = 'middle'; for (let q = 0; q < 18; q++) { const cx = a + 12 + (q / 6 | 0) * 170, cy = b + 14 + (q % 6) * 20; x.fillStyle = q % 7 === 0 ? '#b98cff' : q % 3 ? '#e9eef2' : '#59e07a'; x.fillText(`${q + 1}  1:${20 + q % 9}.${(q * 137 % 1000 + 1000 + '').slice(1)}`, cx, cy); } }
  // en el teléfono el atlas se guarda a la mitad de ancho (11 → 6 MB): los carteles se ven casi siempre de costado, así que lo que se nota es el alto de la letra
  let fin = c; if (getLight()) { const [d, y] = makeCanvas(W / 2, H); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, W / 2, H); c.width = c.height = 1; fin = d; }
  const t = tex(fin, { wrap: false }); (t.userData ||= {}).shared = true; _sig = t; return t;
}
export const SIGN = { marca: (k) => sr(((k % 12) + 12) % 12), gp: sr(12), fu: sr(13), dist: (j) => sr(14, j), lim: sr(15, 0), box: sr(15, 1), sal: sr(15, 2), panel: sr(15, 3), equipo: (k) => sr(16 + k), tiempos: sr(28) };
function sr(k, j) { const e = .0012, u0 = (k % 4) / 4 + (j === undefined ? 0 : j / 16), v1 = 1 - (k >> 2) / 8; return [u0 + e, v1 - .125 + e * 2, u0 + (j === undefined ? .25 : .0625) - e, v1 - e * 2]; }
