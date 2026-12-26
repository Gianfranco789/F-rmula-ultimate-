// FORMULA ULTIMATE — Superficies: asfalto multiescala, pianos, pintura, escapatorias, grava, hierba y arena.
// Las texturas base son geometría real fotografiada en Blender (tools/blender/world_tex.py); el sombreador añade lo que
// depende del circuito: juntas de extendido, parches, sellados, goma en la trazada, frenadas, líneas gastadas y AGUA
// (charcos, ondas de lluvia, trazada seca y reflejo plano o del entorno).
// Asfalto: uv = (lateral m, distancia m) · color = (luz horneada, frenada, trazada/half·.5+.5)
import * as THREE from 'three';
import { WU, wtex, GLSL_NOISE } from './worldKit.js';

const wetUniforms = () => ({ uWet: WU.uWet, uDry: WU.uDry, uRain: WU.uRain, uTime: WU.uTime, tRefl: WU.tRefl, uReflOn: WU.uReflOn, uRes: WU.uRes });
// agua: necesita wpos (xz de mundo), da wW (película 0..1), wP (charco 0..1) y perturbación de normal wN2
const GLSL_WET = `
uniform float uWet, uDry, uRain, uTime, uReflOn; uniform sampler2D tRefl; uniform vec2 uRes;
float wW, wP; vec2 wRip;
vec2 drop(vec2 p, float t){ vec2 i = floor(p), f = fract(p) - .5; float h = wH(i), k = fract(t * (.9 + h * .5) + h * 7.); vec2 o = (vec2(wH(i + 3.1), wH(i + 7.7)) - .5) * .5; vec2 d = f - o; float r = length(d);
  float w = sin(clamp((r - k * .42) * 46., -3.1416, 3.1416)) * (1. - smoothstep(.0, .42, r)) * (1. - k) * step(.0, r - k * .42 + .068) ; return d / max(r, 1e-3) * w; }
void wetCalc(vec2 p, float low, float dry){
  float n = wN(p * .16) * .62 + wN(p * .61 + 4.) * .3 + wN(p * 2.3) * .08;
  wW = clamp(uWet * 1.25, 0., 1.) * (1. - dry);
  wP = smoothstep(.74 - .42 * uWet, .86 - .3 * uWet, n + low * .16) * wW * smoothstep(.12, .45, uWet);
  wRip = vec2(0.);
  #ifdef FU_HQ
  if (uRain > .02 && wW > .05) wRip = (drop(p * 2.6, uTime * 1.3) + drop(p * 3.7 + 5.3, uTime * 1.6 + .4)) * uRain;
  #endif
}
vec3 wetReflect(vec3 col, vec3 N, vec3 V, vec2 fc, float rough){
  if (uReflOn < .5) return col;
  float nv = clamp(dot(N, V), 0., 1.), F = .02 + .98 * pow(1. - nv, 5.);
  vec2 uv = fc / uRes; uv.x = 1. - uv.x;
  float s = mix(.03, .006, wP); vec3 r = vec3(0.); float wt = 0.;
  float j = wH(fc * .37) - .5;
  for (int i = 0; i < 6; i++) { float k = (float(i) + .5 + j) / 6. - .5; float g = 1. - abs(k); vec2 q = uv + wRip * .02 + vec2(k * s * .35, k * s * 6.); vec3 t = texture2D(tRefl, q).rgb; r += min(t, vec3(7.)) * g; wt += g; }
  r /= wt;
  return mix(col, r, clamp(F * mix(.55, 1., wP) * wW * 1.15, 0., .92));
}
`;
function common(mat, key, hq, { uniforms = {}, vertHead = '', vert = '', head = '', map, rough, normal, post = '' }) {
  if (hq) (mat.defines ||= {}).FU_HQ = 1;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wetUniforms(), uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\n' + vertHead).replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;\n' + vert);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\n' + GLSL_NOISE + GLSL_WET + head)
      .replace('#include <map_fragment>', map).replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;\n' + rough)
      .replace('#include <normal_fragment_maps>', normal)
      .replace('#include <opaque_fragment>', 'outgoingLight = wetReflect(outgoingLight, normal, geometryViewDir, gl_FragCoord.xy, roughnessFactor);\n' + post + '\n#include <opaque_fragment>');
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => key + (hq ? 1 : 0);
  return mat;
}
// normal de detalle en el plano del suelo (x,z de mundo) → espacio de vista
const N_GROUND = (k) => `{ vec3 gN = normalize(vec3(nT.x * ${k} * (1. - wP), 1., -nT.y * ${k} * (1. - wP))); gN.xz += wRip * .22; normal = normalize((viewMatrix * vec4(normalize(gN), 0.)).xyz + (normal - (viewMatrix * vec4(0., 1., 0., 0.)).xyz)); }`;

// asf (circuitData.js): { tono [r,g,b] sobre el asfalto base, edad 0 recién puesto … 1 viejo y remendado, polvo [r,g,b,cantidad], calle }
export function roadMaterial({ width, hq, lane = 3.4, tone = 1, worn = 1, asf = null }) {
  const tono = (asf?.tono || [1, 1, 1]).map(v => v * tone), edad = asf?.edad ?? .5, polvo = asf?.polvo || [0, 0, 0, 0], calle = !!asf?.calle;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, vertexColors: true });
  m.userData.ownEnv = .8;
  const c = wtex('asfalto_c'), n = hq ? wtex('asfalto_n') : null;
  if (calle) m.defines = { ...m.defines, FU_CALLE: 1 };
  return common(m, 'fuRoad' + (calle ? 'C' : ''), hq, {
    uniforms: { tA: { value: c }, tAN: { value: n }, uTint: { value: new THREE.Vector3(...tono) }, uEdad: { value: edad }, uPolvo: { value: new THREE.Vector4(...polvo) }, uWorn: { value: worn } },
    vertHead: 'attribute float aExtra; varying vec2 vRd; varying float vHf;', vert: 'vRd = uv; vHf = aExtra;',      // aExtra: semianchura real de la pista en ese punto
    head: `varying vec2 vRd; varying float vHf;
#define uHalf vHf
uniform sampler2D tA, tAN; uniform float uEdad, uWorn; uniform vec3 uTint; uniform vec4 uPolvo; vec2 nT; float gR;
      float wetK(){ return clamp(uWet * 1.25, 0., 1.); }
      float box(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }`,
    map: `
      vec2 p = vWP.xz; float lat = vRd.x, al = vRd.y, bk = vColor.g, dl = lat - (vColor.b * 2. - 1.) * uHalf; float fw = fwidth(lat) + 1e-4;
      vec3 a1 = texture2D(tA, p * 1.9).rgb, a2 = texture2D(tA, mat2(.8, -.6, .6, .8) * p * .83).rgb;   // árido fino: la pista se lee lisa, no como grava
      vec3 col = mix(a1, a2, .3); { float md = clamp(.42 + fw * 14., .42, .95); vec3 mean = texture2D(tA, p, 7.).rgb; col = mix(col, mean, md); } col *= vec3(1.03, 1., .96) * .86 * uTint;
      float m1 = wN(p * .055), m2 = wN(p * .33 + 9.), m3 = wN(p * 1.7);
      col *= mix(1.02, .66 + .36 * m1 + .24 * m2 + .1 * m3, .55 + .5 * uEdad);   // manchas a tres escalas (menos en asfalto nuevo)
      { float ag = wN(vec2(lat * .9, al * .012 + 60.)); col *= .88 + .24 * ag; }
      // extendido por calles: tono propio y junta longitudinal
      float ln = floor((lat + uHalf) / ${(width / Math.max(2, Math.round(width / 4.2))).toFixed(3)}), seg = floor(al / 170. + wH(vec2(ln, 3.)));
      col *= 1. + (.14 * wH(vec2(ln, seg + 11.)) - .07) * (.4 + 1.1 * uEdad);
      float lj = abs(fract((lat + uHalf) / ${(width / Math.max(2, Math.round(width / 4.2))).toFixed(3)} + .5) - .5) * ${(width / Math.max(2, Math.round(width / 4.2))).toFixed(3)};
      col *= 1. - .2 * (1. - smoothstep(.012, .03 + fw, lj + (m3 - .5) * .02)) * min(1., .05 / fw);
      // parches de reasfaltado con borde sellado
      { vec2 cl = floor(vec2(al / 46., (lat + uHalf) / (uHalf))); float h = wH(cl + 5.7); if (h > .985 - .22 * uEdad) { float la = (cl.x + .12 + .3 * wH(cl)) * 46., lb = la + 6. + 22. * wH(cl + 2.), wa = (cl.y + .1) * uHalf - uHalf, wb = wa + uHalf * .78; float ins = box(al, la, lb, .05 + fw) * box(lat, wa, wb, .02 + fw), brd = ins - box(al, la + .09, lb - .09, .03 + fw) * box(lat, wa + .07, wb - .07, .02 + fw); col = mix(col, col * (fract(h * 91.) > .45 ? .72 : 1.2), ins); col *= 1. - .45 * brd; } }
      // grietas selladas con betún
      #ifdef FU_HQ
      { float z = smoothstep(.58, .72, wN(p * .021 + 31.)); float cr = abs(wN(p * .23 + 17.) - .5) + abs(wN(p * 1.1) - .5) * .05; col *= 1. - .8 * min(uEdad, .8) * z * (1. - smoothstep(.0035, .0075 + fw * .1, cr)); }
      #endif
      #ifdef FU_CALLE
      { // calle abierta al tránsito: tapas de registro, línea de carril a trazos y resto de pintura vial gastada
        vec2 q = vec2(al / 23., (lat + uHalf) / 3.1), c = floor(q), o = vec2(wH(c + 1.3), wH(c + 8.9)) * vec2(.8, .5) + vec2(.1, .25); float hT = wH(c + 21.);
        if (hT > .72) { vec2 d = (q - c - o) * vec2(23., 3.1); float r = length(d); float aa = fwidth(r) + .004; float tap = 1. - smoothstep(.33 - aa, .33 + aa, r), aro = tap * smoothstep(.27 - aa, .29 + aa, r); col = mix(col, vec3(.075, .073, .07) * (.75 + .5 * step(.5, fract((d.x + d.y) * 9.)) * step(aa, .06)), tap * .8); col *= 1. - .5 * aro; }
        float sg = wH(vec2(floor(al / 210.), 5.)), lc = abs(lat - (sg > .5 ? .3 : -.5)), da = box(fract(al / 5.) * 5., .4, 2.6, .02 + fwidth(al)); float vw2 = smoothstep(.32, .75, wN(p * 4.7) * .6 + wN(p * 17.) * .3 + .12);
        col = mix(col, vec3(.5, .5, .48), (1. - smoothstep(.055, .07 + fw, lc)) * da * vw2 * step(.3, sg) * min(1., .1 / fw) * .6); }
      #endif
      // goma: trazada ancha + dos roderas; frenadas en vetas largas
      float vt = wN(vec2(lat * 7., al * .035)), vt2 = wN(vec2(lat * 19., al * .09 + 5.));
      gR = clamp((exp(-dl * dl / 5.2) * .52 + (exp(-pow(abs(dl) - .82, 2.) / .16)) * .24) * (.72 + .5 * vt), 0., 1.) * uWorn;
      float sk = smoothstep(.5, .78, vt2 * .55 + vt * .5) * bk * exp(-dl * dl / 6.5) * smoothstep(.2, .55, wN(vec2(lat * 3.3, al * .021 + 40.)) + .15 * bk);
      gR = clamp(gR + bk * .22 * exp(-dl * dl / 4.), 0., 1.);
      col *= 1. - .56 * gR; col = mix(col, vec3(.018), sk * .8);
      // polvo y canicas fuera de la trazada
      float off = smoothstep(2.4, 5.5, abs(dl)); col = mix(col, col * vec3(1.16, 1.12, 1.04) + .008, off * (.45 + .4 * m2)); col = mix(col, uPolvo.rgb * (.55 + .25 * m3), uPolvo.a * smoothstep(1.6, 6.5, abs(dl) + 1.6 * (m2 - .5)) * (.35 + .65 * m2) * (1. - .8 * wetK()));
      // línea blanca de límite, gastada
      float el = uHalf - abs(lat), wl = box(el, .03, .2, .006 + fw * .7), wear = smoothstep(.12, .5, wN(p * 5.3) * .6 + wN(p * 21.) * .25 + .22 - .25 * sk);
      col = mix(col, vec3(.72, .72, .70) * (.86 + .14 * m3), wl * wear * .95);
      wetCalc(p, abs(lat) / uHalf, uDry * exp(-dl * dl / 3.4));
      col *= mix(1., .5, wW); col = mix(col, col * .62, wP);
      diffuseColor.rgb = col * vColor.r;
      #ifdef FU_HQ
      { vec2 t1 = texture2D(tAN, p * 1.9).xy * 2. - 1.; vec2 t2 = texture2D(tAN, p * .83).xy * 2. - 1.; nT = (t1 * .55 + t2 * .35) * (1. - .45 * gR) * (1. - .6 * wW); }
      #else
      nT = vec2(0.);
      #endif
      gR = max(gR, sk); float wlm = wl * wear;`,
    rough: 'roughnessFactor = mix(mix(.8, .5, gR), .5, wlm * .6); roughnessFactor = mix(roughnessFactor, .3, wW * .85); roughnessFactor = mix(roughnessFactor, .045, wP);',
    normal: N_GROUND('.85')
  });
}

// hierba / arena / grava / asfalto de escapatoria: mismo material parametrizado por textura.
// vertexColor = luz horneada y tono; aExtra (solo terreno) = cercanía a la pista
export function groundMaterial(kind, { hq, tint = [1, 1, 1], macroA = [1.1, 1.03, .85], macroB = [.82, .92, .82], mow = 0, mowDir = [1, 0], key = '' }) {
  const S = { hierba: ['hierba', .5, .7, .92], arena: ['arena', .3333, .55, .95], grava: ['grava', .625, 1.1, 1.0], asfalto: ['asfalto', 1.7, .32, .98] }[kind];
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, vertexColors: true });
  m.userData.ownEnv = kind === 'asfalto' ? .7 : .45;
  return common(m, 'fuGr' + kind + key, hq, {
    uniforms: { tA: { value: wtex(S[0] + '_c') }, tAN: { value: hq ? wtex(S[0] + '_n') : null }, uTint: { value: new THREE.Vector3(...tint) }, uMA: { value: new THREE.Vector3(...macroA) }, uMB: { value: new THREE.Vector3(...macroB) }, uMow: { value: mow }, uMD: { value: new THREE.Vector2(...mowDir).normalize() } },
    vertHead: 'attribute float aExtra; varying float vEx;', vert: 'vEx = aExtra;',
    head: 'varying float vEx; uniform sampler2D tA, tAN; uniform vec3 uTint, uMA, uMB; uniform float uMow; uniform vec2 uMD; vec2 nT;',
    map: `vec2 p = vWP.xz; vec2 q = p * ${S[1].toFixed(4)};
      float dist = length(vViewPosition), fd = smoothstep(18., 160., dist);
      vec3 a1 = texture2D(tA, q).rgb, a2 = texture2D(tA, mat2(.8, -.6, .6, .8) * q * .23 + .3).rgb, a3 = texture2D(tA, mat2(-.28, .96, -.96, -.28) * q * .041).rgb;
      vec3 col = ${kind === 'asfalto' ? 'mix(mix(a1, texture2D(tA, q, 7.).rgb, clamp(.4 + length(fwidth(q)) * 10., .4, .92)), a2, .08)' : 'mix(mix(a1, a2, .35 + .25 * wN(p * .11)), a3, .22 + .3 * fd)'} * ${S[3].toFixed(2)};
      float mac = wN(p * .0046) * .5 + wN(p * .017 + 7.3) * .3 + wN(p * .083) * .2;
      ${kind === 'hierba' ? 'col = mix(vec3(dot(col, vec3(.3, .59, .11))), col, .74) * vec3(1.04, .98, .96);' : ''} col *= mix(uMB, uMA, smoothstep(.25, .75, mac)) * uTint; col *= .88 + .24 * wN(p * .42);
      float mw = abs(fract(dot(p, uMD) / 9.) - .5) * 2.; col *= 1. + vEx * uMow * (smoothstep(.44, .56, mw) - .5) * .2;
      ${kind === 'hierba' ? "{ float dt = clamp(vEx - 1., 0., 1.); dt = smoothstep(.45, .95, dt + (wN(p * 1.3) - .5) * .7 + (wN(p * 6.) - .5) * .35); col = mix(col, vec3(.135, .105, .07) * (.7 + .6 * wN(p * 9.)), dt * .8); }" : ''}
      wetCalc(p, ${kind === 'asfalto' ? '.35' : '-.25'}, 0.); col *= mix(1., ${kind === 'asfalto' ? '.5' : '.66'}, wW);
      diffuseColor.rgb = col * vColor.rgb;
      #ifdef FU_HQ
      nT = (texture2D(tAN, q).xy * 2. - 1.) * (1. - fd) + (texture2D(tAN, q * .23).xy * 2. - 1.) * ${kind === 'asfalto' ? '.12' : '.5'};
      #else
      nT = vec2(0.);
      #endif
      ${kind === 'asfalto' ? '' : 'wP *= .12; wW *= .3;'}`,
    rough: `roughnessFactor = mix(${kind === 'asfalto' ? '.92' : '.97'}, ${kind === 'asfalto' ? '.32' : '.55'}, wW); roughnessFactor = mix(roughnessFactor, .06, wP);`,
    normal: N_GROUND(S[2].toFixed(2)),
    post: ''
  });
}

// pianos: uv = (a través 0..1, a lo largo m); franjas nítidas y dientes en la normal
// p (circuitData.js): { c: secuencia de colores (2..8), paso: largo de cada bloque en m, c2 y paso2: juego alternativo (vértice g = 1, salidas de curva) }
export function kerbMaterial(c1, c2, hq, p = null) {
  const c = p?.c || [c1, c2], d = p?.c2 || c, V = (h) => { const q = new THREE.Color(h); return new THREE.Vector3(q.r, q.g, q.b); }, K = Array.from({ length: 8 }, (_, i) => V(c[i % c.length])), K2 = [V(d[0]), V(d[1])], paso = p?.paso || 1.5;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .6, metalness: 0, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.userData.ownEnv = .7;
  return common(m, 'fuKerb', hq, {
    uniforms: { uK: { value: K }, uK2: { value: K2 }, uKn: { value: new THREE.Vector3(c.length, paso, p?.paso2 || paso) } }, vertHead: 'varying vec2 vRd;', vert: 'vRd = uv;',
    head: 'varying vec2 vRd; uniform vec3 uK[8], uK2[2], uKn; vec2 nT; float tooth;',
    map: `vec2 p = vWP.xz; float al = vRd.y, fa = fwidth(al) + 1e-4, alt = step(.5, vColor.g), pa = mix(uKn.y, uKn.z, alt), q0 = al / pa, i0 = floor(q0), nk = mix(uKn.x, 2., alt), st = smoothstep(1. - min(.9, fa / pa), 1., fract(q0));
      int k0 = int(mod(i0, nk)), k1 = int(mod(i0 + 1., nk)); vec3 kA = alt > .5 ? uK2[k0 & 1] : uK[k0], kB = alt > .5 ? uK2[k1 & 1] : uK[k1]; vec3 col = mix(mix(kA, kB, st), alt > .5 ? (uK2[0] + uK2[1]) * .5 : (uK[0] + uK[1] + uK[2] + uK[3]) * .25, smoothstep(.45, 1., fa / pa)) * .9; float w = wN(p * 3.1) * .5 + wN(p * 11.) * .3 + wN(vec2(vRd.x * 9., al * .3)) * .4; col = mix(col, vec3(.05), smoothstep(.55, 1.05, w) * .6 * (1. - smoothstep(.1, 1.1, vRd.x))); col *= .86 + .2 * wN(p * 23.);
      tooth = fract(al / .3); float tf = clamp(.12 / fa, 0., 1.) * smoothstep(.06, .16, vRd.x) * (1. - smoothstep(.9, 1., vRd.x)); col *= 1. - tf * .34 * smoothstep(.72, 1., tooth);
      wetCalc(p, .1, 0.); wP *= .5; col *= mix(1., .62, wW); diffuseColor.rgb = col * vColor.r; nT = vec2(0.);`,
    rough: 'roughnessFactor = mix(.62, .16, wW);',
    normal: 'normal.xy += wRip * .1; normal = normalize(normal);'
  });
}

// pintura sobre asfalto (parrilla, meta, boxes, franjas de escapatoria): color de vértice con desgaste
export function paintMaterial(hq) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .6, metalness: 0, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.userData.ownEnv = .6;
  return common(m, 'fuPaint', hq, {
    uniforms: { tA: { value: wtex('asfalto_c') } }, head: 'uniform sampler2D tA; vec2 nT;',
    map: `vec2 p = vWP.xz; float g = texture2D(tA, p).g * 4.; vec3 col = vColor.rgb * (.8 + .2 * wN(p * 2.3)); float w = wN(p * 6.1) * .5 + wN(p * 24.) * .22 + wN(p * .7) * .4;
      diffuseColor.a = (.55 + .45 * smoothstep(.2, .5, w)) * (.86 + .14 * (1. - smoothstep(.1, .6, g))); wetCalc(p, .2, 0.); col *= mix(1., .62, wW); diffuseColor.rgb = col; nT = vec2(0.);`,
    rough: 'roughnessFactor = mix(.6, .14, wW);', normal: 'normal.xy += wRip * .1; normal = normalize(normal);'
  });
}

// malla antiescombros: hilo fino resuelto analíticamente (cobertura media en la distancia → sin muaré)
export function fenceMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#5f666c', roughness: .6, metalness: .3, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexColors: true });
  m.userData.ownEnv = .6;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRd;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRd = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vRd;
      float grid(float x, float per, float w){ float f = fwidth(x) / per; float d = abs(fract(x / per) - .5); float h = w / per * .5; float sharp = 1. - smoothstep(h, h + f, .5 - d); return mix(sharp * min(1., h * 2. / max(f, 1e-4) + .55), h * 1.7, smoothstep(.3, .75, f)); }`)
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb; float ga = max(grid(vRd.x, .075, .0052), grid(vRd.y, .15, .0052)); ga = max(ga, grid(vRd.y + .3, .75, .026)); diffuseColor.a = clamp(ga, 0., 1.) * .85;`);
  };
  m.customProgramCacheKey = () => 'fuFence';
  return m;
}
