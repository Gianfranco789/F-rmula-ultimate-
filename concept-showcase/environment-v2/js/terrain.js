// Terreno con mezcla de materiales por pesos (césped / tierra / grava / arena), pista por cintas y bordes.
import * as THREE from 'three';
import { pbr, withRepeat, addPatch, worldPosPatch, canvasTex, rand, ctx } from './core.js';

// ---------------------------------------------------------------- material de terreno
// Mezcla por altura de textura (transiciones naturales, no fundidos lineales), dos escalas + rotación contra el
// teselado, variación macro en espacio mundo y normal mezclada. Pesos por vértice en aSplat.
export function terrainMaterial(look = {}) {
  const L = Object.assign({
    grassCol: '#536f35', dirtCol: '#6f5a42', gravCol: '#a49d90', sandCol: '#c8ae86',
    grassScale: 7, gravScale: 2.2, macro: .22, nStr: 1, rough: 1
  }, look);
  const grass = pbr('aerial_grass_rock'), grav = pbr('gravel_road');
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: L.rough, metalness: 0 });
  worldPosPatch(mat);
  const U = {
    tGrass: { value: grass.map }, tGrassN: { value: grass.normalMap }, tGrav: { value: grav.map }, tGravN: { value: grav.normalMap },
    uGrassTint: { value: new THREE.Color(L.grassCol) }, uDirtTint: { value: new THREE.Color(L.dirtCol) },
    uGravTint: { value: new THREE.Color(L.gravCol) }, uSandTint: { value: new THREE.Color(L.sandCol) },
    uGrassS: { value: L.grassScale }, uGravS: { value: L.gravScale }, uMacro: { value: L.macro }, uNStr: { value: L.nStr }
  };
  mat.userData.terrainU = U;
  return addPatch(mat, 'terrain', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSplat; varying vec4 vSplat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = aSplat;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vSplat;
      uniform sampler2D tGrass, tGrassN, tGrav, tGravN;
      uniform vec3 uGrassTint, uDirtTint, uGravTint, uSandTint; uniform float uGrassS, uGravS, uMacro, uNStr;
      float tn_h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float tn_n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(tn_h(i), tn_h(i+vec2(1,0)), f.x), mix(tn_h(i+vec2(0,1)), tn_h(i+vec2(1,1)), f.x), f.y); }
      float tn_f(vec2 p){ return tn_n(p)*.5 + tn_n(p*2.07+3.1)*.3 + tn_n(p*4.3-1.7)*.2; }
      vec4 tWeights;`)
      .replace('#include <map_fragment>', `
      vec2 wuv = vLWP.xz;
      mat2 rot = mat2(.8, .6, -.6, .8);
      vec3 gA = texture2D(tGrass, wuv / uGrassS).rgb;
      vec3 gB = texture2D(tGrass, rot * wuv / (uGrassS * 3.3) + .37).rgb;
      float mac = tn_f(wuv * .011), mac2 = tn_f(wuv * .045 + 7.);
      const vec3 W3 = vec3(.2126, .7152, .0722);
      // recoloreado por luminancia: el detalle sale de la foto CC0, el color de la dirección de arte del circuito
      float lgA = dot(mix(gA, gB, .4), W3) / .124;
      vec3 grassC = uGrassTint * lgA * (1. + (mac - .5) * uMacro * 2.) * mix(vec3(1.13, 1.0, .74), vec3(.9, 1.04, 1.06), smoothstep(.3, .7, mac2));
      vec3 rA = texture2D(tGrav, wuv / uGravS).rgb;
      vec3 rB = texture2D(tGrav, rot * wuv / (uGravS * 2.7) + .5).rgb;
      float lr = dot(mix(rA, rB, .35), W3) / .114;
      vec3 gravC = uGravTint * lr * (.92 + mac2 * .16) * mix(vec3(1.), vec3(1.1, .97, .86), tn_h(floor(wuv * 30.)));
      vec3 dirtC = uDirtTint * (dot(texture2D(tGrav, wuv / (uGravS * 3.1), 1.5).rgb, W3) / .114) * (.85 + mac * .3);
      vec3 sandC = uSandTint * (.6 + .4 * dot(texture2D(tGrav, rot * wuv / (uGravS * 6.), 2.5).rgb, W3) / .114) * (.86 + mac * .28) * (.94 + tn_n(wuv * 3.) * .12);
      vec4 w = max(vSplat, 0.);
      float hG = dot(gA, vec3(.33)) + mac * .3, hR = dot(rA, vec3(.33)) * 1.4, hD = .5 + mac2 * .4, hS = .55 + tn_n(wuv * .5) * .3;
      w *= vec4(.35 + hG, .35 + hD, .35 + hR, .35 + hS);
      w = pow(w, vec4(4.)); w /= max(dot(w, vec4(1.)), 1e-4);
      tWeights = w;
      diffuseColor.rgb *= grassC * w.x + dirtC * w.y + gravC * w.z + sandC * w.w;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * (tWeights.x * .97 + tWeights.y * .93 + tWeights.z * .86 + tWeights.w * .9);`)
      .replace('#include <normal_fragment_maps>', `{
        vec3 nG = texture2D(tGrassN, wuv / uGrassS).xyz * 2. - 1.;
        vec3 nR = texture2D(tGravN, wuv / uGravS).xyz * 2. - 1.;
        vec3 tnm = normalize(mix(nG, nR, clamp(tWeights.z + tWeights.y * .5 + tWeights.w * .2, 0., 1.)));
        tnm.xy *= uNStr;
        vec3 wN0 = inverseTransformDirection(normal, viewMatrix);
        vec3 T = normalize(vec3(1., 0., 0.) - wN0 * wN0.x); vec3 B = cross(T, wN0);
        vec3 wN = normalize(T * tnm.x + B * tnm.y + wN0 * tnm.z);
        normal = normalize((viewMatrix * vec4(wN, 0.)).xyz);
      }`);
  });
}

// malla de terreno: tamaño, centro, subdivisiones, altura(x,z), pesos(x,z,y,pendiente) → [césped,tierra,grava,arena]
export function terrainMesh({ w, d, cx = 0, cz = 0, nx = 200, nz = 200, height, splat, material }) {
  const g = new THREE.PlaneGeometry(w, d, nx, nz);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setXYZ(i, x, height(x, z), z);
  }
  g.computeVertexNormals();
  const nor = g.attributes.normal, sp = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const s = splat(pos.getX(i), pos.getZ(i), pos.getY(i), 1 - nor.getY(i));
    sp.set(s, i * 4);
  }
  g.setAttribute('aSplat', new THREE.BufferAttribute(sp, 4));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------- trazado (marcos a lo largo de la línea central)
export class Path {
  // pts: Vector3[] de control (y = altura); bank(t) opcional en radianes
  constructor(pts, { closed = false, step = 2, bank = null } = {}) {
    this.curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
    const L = this.curve.getLength(), n = Math.max(2, Math.round(L / step));
    this.length = L; this.frames = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = this.curve.getPointAt(t), tan = this.curve.getTangentAt(t);
      const flat = new THREE.Vector3(tan.x, 0, tan.z).normalize();
      let lat = new THREE.Vector3(-flat.z, 0, flat.x);   // derecha según el sentido de marcha
      let nrm = new THREE.Vector3().crossVectors(lat, tan).normalize();
      if (nrm.y < 0) nrm.negate();
      const b = bank ? bank(t, i) : 0;
      if (b) { lat.applyAxisAngle(tan, b); nrm.applyAxisAngle(tan, b); }
      this.frames.push({ t, p, tan, lat, up: nrm, s: t * L, bank: b });
    }
  }
  at(s) { const f = this.frames, i = Math.max(0, Math.min(f.length - 1, Math.round(s / this.length * (f.length - 1)))); return f[i]; }
  point(s, lat = 0, dy = 0) { const f = this.at(s); return f.p.clone().addScaledVector(f.lat, lat).addScaledVector(f.up, dy); }
  // distancia horizontal aproximada al eje y lado (lateral con signo) + altura del eje más cercano
  nearest(x, z) {
    let best = 1e9, bi = 0;
    const f = this.frames, stride = Math.max(1, Math.floor(f.length / 300));
    for (let i = 0; i < f.length; i += stride) { const dx = f[i].p.x - x, dz = f[i].p.z - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
    const a = Math.max(0, bi - stride * 2), b = Math.min(f.length - 1, bi + stride * 2);
    for (let i = a; i <= b; i++) { const dx = f[i].p.x - x, dz = f[i].p.z - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
    const fr = f[bi], lat = (x - fr.p.x) * fr.lat.x + (z - fr.p.z) * fr.lat.z;
    return { d: Math.sqrt(best), lat, f: fr, i: bi };
  }
}

// cinta entre dos desplazamientos laterales; uv = (lateral m / su, distancia m / sv)
export function ribbon(path, lat0, lat1, { dy0 = 0, dy1 = 0, su = 1, sv = 1, across = 1, s0 = 0, s1 = Infinity, profile = null } = {}) {
  const F = path.frames.filter(f => f.s >= s0 - 1e-3 && f.s <= s1 + 1e-3);
  const cols = across + 1, P = [], UV = [], I = [];
  for (let i = 0; i < F.length; i++) {
    const f = F[i];
    for (let k = 0; k < cols; k++) {
      const u = k / across, lat = lat0 + (lat1 - lat0) * u;
      let dy = dy0 + (dy1 - dy0) * u;
      if (profile) dy += profile(u, f.s, lat);
      const p = f.p.clone().addScaledVector(f.lat, lat).addScaledVector(f.up, dy);
      P.push(p.x, p.y, p.z); UV.push(lat / su, f.s / sv);
    }
  }
  for (let i = 0; i < F.length - 1; i++) for (let k = 0; k < across; k++) {
    const a = i * cols + k, b = a + 1, c = a + cols, d = c + 1;
    if (lat1 > lat0) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I); g.computeVertexNormals();
  return g;
}
// muro vertical a lo largo del trazado (cara hacia el eje), con grosor y remate
export function wallGeo(path, lat, h, { thick = .5, s0 = 0, s1 = Infinity, base = 0, sv = 4 } = {}) {
  const sgn = Math.sign(lat) || 1;
  const inner = lat - sgn * thick / 2, outer = lat + sgn * thick / 2;
  const F = path.frames.filter(f => f.s >= s0 && f.s <= s1);
  const P = [], UV = [], I = [];
  const quad = (a, b, c, d) => { const n = P.length / 3; P.push(...a, ...b, ...c, ...d); I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); };
  for (let i = 0; i < F.length - 1; i++) {
    const f0 = F[i], f1 = F[i + 1];
    const pt = (f, l, y) => { const p = f.p.clone().addScaledVector(f.lat, l); p.y += y; return [p.x, p.y, p.z]; };
    const u0 = f0.s / sv, u1 = f1.s / sv;
    // cara interior
    if (sgn > 0) quad(pt(f0, inner, base), pt(f1, inner, base), pt(f0, inner, h), pt(f1, inner, h));
    else quad(pt(f1, inner, base), pt(f0, inner, base), pt(f1, inner, h), pt(f0, inner, h));
    UV.push(u0, 0, u1, 0, u0, h / sv * 1, u1, h / sv * 1);
    // remate
    if (sgn > 0) quad(pt(f0, inner, h), pt(f1, inner, h), pt(f0, outer, h), pt(f1, outer, h));
    else quad(pt(f1, inner, h), pt(f0, inner, h), pt(f1, outer, h), pt(f0, outer, h));
    UV.push(u0, 0, u1, 0, u0, .1, u1, .1);
    // cara exterior
    if (sgn > 0) quad(pt(f1, outer, base), pt(f0, outer, base), pt(f1, outer, h), pt(f0, outer, h));
    else quad(pt(f0, outer, base), pt(f1, outer, base), pt(f0, outer, h), pt(f1, outer, h));
    UV.push(u1, 0, u0, 0, u1, h / sv, u0, h / sv);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I); g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- materiales de pista
export function asphaltMat(tone = 1, tex = 6) {
  const s = withRepeat(pbr('asphalt_track'), 1, 1);
  for (const k in s) { s[k].repeat.set(1 / tex, 1 / tex); }
  // la foto CC0 es muy oscura (sRGB ≈ 34): albedo lineal real del asfalto ≈ 0.06–0.1
  const k = tone * 3.1;
  return new THREE.MeshStandardMaterial({ ...s, color: new THREE.Color(k, k, k * .98), roughness: 1, metalness: 0, normalScale: new THREE.Vector2(.8, .8) });
}
export function concreteMat(tint = 1, tex = 3) {
  const s = withRepeat(pbr('concrete_floor_worn_001'), 1, 1);
  for (const k in s) s[k].repeat.set(1 / tex, 1 / tex);
  const k = tint * 3.2; // albedo de la foto ≈ 0.09 → hormigón ≈ 0.3
  return new THREE.MeshStandardMaterial({ ...s, color: new THREE.Color(k, k, k * .98), roughness: 1, metalness: 0 });
}
export function kerbTex(c1 = '#b8262b', c2 = '#e9e6df') {
  return canvasTex('kerb_' + c1 + c2, 64, 256, (g, w, h) => {
    const r = rand(5);
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? c2 : c1; g.fillRect(0, i * h / 4, w, h / 4); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * .08})`; g.fillRect(r() * w, r() * h, 2, 2); }
    g.fillStyle = 'rgba(20,20,20,.25)'; for (let i = 0; i < 18; i++) g.fillRect(r() * w, r() * h, 1 + r() * 3, 14 + r() * 40); // goma
  });
}
export function kerbMat() {
  const t = kerbTex();
  return new THREE.MeshStandardMaterial({ map: t, roughness: .55, metalness: 0 });
}
export function paintMat(color = '#e8e6e0') {
  return new THREE.MeshStandardMaterial({ color, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
// malla metálica (alfa) para vallas de seguridad
export function fenceTex() {
  return canvasTex('fence', 128, 128, (g, w) => {
    g.clearRect(0, 0, w, w); g.strokeStyle = 'rgba(205,210,214,1)'; g.lineWidth = 2.2;
    for (let i = -w; i < w * 2; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + w, w); g.stroke(); g.beginPath(); g.moveTo(i + w, 0); g.lineTo(i, w); g.stroke(); }
  });
}
export function fenceMat() {
  const t = fenceTex();
  return new THREE.MeshStandardMaterial({ map: t, alphaTest: .4, transparent: false, side: THREE.DoubleSide, roughness: .45, metalness: .7 });
}
// soportes de valla + cables en una sola geometría
export function fencePostsGeo(path, lat, h, { s0 = 0, s1 = Infinity, every = 4 } = {}) {
  const geos = [];
  for (let s = Math.max(0, s0); s <= Math.min(path.length, s1); s += every) {
    const f = path.at(s), p = f.p.clone().addScaledVector(f.lat, lat);
    const g = new THREE.CylinderGeometry(.045, .05, h, 6); g.translate(p.x, p.y + h / 2, p.z); geos.push(g);
  }
  return geos;
}
export function fenceMeshGeo(path, lat, h, opt = {}) {
  const g = ribbon(path, lat, lat, { ...opt, profile: (u) => u * h, across: 1, su: 1, sv: 1 });
  // uv: x = distancia/1.4, y = altura/1.4
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) / 1.4, (i % 2) * h / 1.4);
  return g;
}
