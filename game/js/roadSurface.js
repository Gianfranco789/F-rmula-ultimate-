// FORMULA ULTIMATE — Superficies: asfalto multiescala, pianos, pintura, escapatorias, grava, hierba y arena.
// Las texturas base son geometría real fotografiada en Blender (tools/blender/world_tex.py); el sombreador añade lo que
// depende del circuito: juntas de extendido, parches, sellados, goma en la trazada, frenadas, líneas gastadas y AGUA
// (charcos, ondas de lluvia, trazada seca y reflejo plano o del entorno).
// Asfalto: uv = (lateral m, distancia m) · color = (luz horneada, frenada, trazada/half·.5+.5)
import { LZ, LUZ_FS, luzAplica } from './luzHorneada.js';
import * as THREE from 'three';
import { WU, wtex } from './worldKit.js';
import { ruidoSuelo, marcasPista, getLight } from './textures.js';

// Carácter de cada asfalto, encima de la ficha (circuitData.asf). Una sola tabla y un solo sombreador:
//  tono: color relativo al asfalto base · goma: [intensidad, semiancho m] de la banda oscura de la trazada · grano: contraste del árido a la vista
//  parche: densidad de remiendos y grietas selladas 0..1 · tira: ancho de cada pasada de extendedora (m) · linea: ancho de la línea blanca (m)
//  tramo: contraste entre pasadas y entre tramos asfaltados en distinto año · cola: color del bordillo alto tras el piano interior
// Tonos ajustados a ojo con fotos de prensa y TV de cada pista (solo referencia); lo demás sale de los comunicados de Pirelli y los circuitos.
const SUP = {
  monza: { tono: [.58, .565, .56], goma: [.5, 2.1], grano: .8, parche: .02, tira: 5, linea: .26, tramo: .35, cola: '#e8791c' },
  montecarlo: { tono: [1.3, 1.3, 1.31], goma: [.78, 1.5], grano: .7, parche: .75, tira: 3.4, linea: .14, tramo: 1.5 },
  silverstone: { tono: [1.06, 1.05, 1.02], goma: [.85, 2.3], grano: 1.1, parche: .22, tira: 4.6, linea: .2, tramo: .7 },
  spa: { tono: [.9, .88, .92], goma: [.75, 2], grano: 1, parche: .18, tira: 4.2, linea: .24, tramo: 1.6 },
  suzuka: { tono: [.8, .78, .77], goma: [.6, 1.9], grano: .75, parche: .08, tira: 4, linea: .22, tramo: .9 },
  interlagos: { tono: [.8, .77, .8], goma: [.6, 2], grano: .9, parche: .16, tira: 4.4, linea: .32, tramo: 1.1 },
  marinabay: { tono: [1.12, 1.07, .98], goma: [.75, 1.6], grano: 1, parche: .7, tira: 3.4, linea: .15, tramo: 1.7 },
  sakhir: { tono: [1.1, 1.05, .97], goma: [1.05, 2.2], grano: 1.25, parche: .25, tira: 4.8, linea: .22, tramo: .6 },
  albertpark: { tono: [.66, .68, .74], goma: [.6, 1.8], grano: 1.1, parche: .3, tira: 3.6, linea: .15, tramo: .8 },
  montreal: { tono: [.78, .81, .88], goma: [.55, 1.7], grano: .7, parche: .08, tira: 4, linea: .16, tramo: .6 },
  imola: { tono: [.94, .92, .9], goma: [.75, 1.9], grano: 1.05, parche: .4, tira: 3.6, linea: .25, tramo: 1.2 },
  zandvoort: { tono: [1.05, 1.06, 1.1], goma: [.8, 1.8], grano: 1.1, parche: .6, tira: 3.3, linea: .18, tramo: 1.5 },
  yasmarina: { tono: [.74, .73, .74], goma: [.8, 2.2], grano: .85, parche: .1, tira: 4.6, linea: .18, tramo: .5 }
};
export const superficie = (id) => SUP[id] || null;

// ruido por textura (64×64 celdas, con mips): sustituye al ruido calculado por píxel. wT da cuatro canales independientes.
const GLSL_NOISE = `uniform sampler2D tR;
float wH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec4 wT(vec2 p){ return texture2D(tR, p * .015625); }
float wN(vec2 p){ return wT(p).r; }
`;

const wetUniforms = () => ({ uWet: WU.uWet, uDry: WU.uDry, uRain: WU.uRain, uTime: WU.uTime, ...LZ, tRefl: WU.tRefl, uReflOn: WU.uReflOn, uRes: WU.uRes, tR: { value: ruidoSuelo() } });
// agua: necesita wpos (xz de mundo), da wW (película 0..1), wP (charco 0..1) y perturbación de normal wN2
const GLSL_WET = `
uniform float uWet, uDry, uRain, uTime, uReflOn; uniform sampler2D tRefl; uniform vec2 uRes;
float wW, wP; vec2 wRip;
vec2 drop(vec2 p, float t){ vec2 i = floor(p), f = fract(p) - .5; float h = wH(i), k = fract(t * (.9 + h * .5) + h * 7.); vec2 o = (vec2(wH(i + 3.1), wH(i + 7.7)) - .5) * .5; vec2 d = f - o; float r = length(d);
  float w = sin(clamp((r - k * .42) * 46., -3.1416, 3.1416)) * (1. - smoothstep(.0, .42, r)) * (1. - k) * step(.0, r - k * .42 + .068) ; return d / max(r, 1e-3) * w; }
void wetCalc(vec2 p, float low, float dry){
  wW = wP = 0.; wRip = vec2(0.); if (uWet < .002) return;   // en seco no cuesta nada
  float n = wN(p * .16) * .62 + wN(p * .61 + 4.) * .3 + wN(p * 2.3) * .08;
  wW = clamp(uWet * 1.25, 0., 1.) * (1. - dry);
  wP = smoothstep(.74 - .42 * uWet, .86 - .3 * uWet, n + low * .16) * wW * smoothstep(.12, .45, uWet);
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
  for (int i = 0; i < FU_REF; i++) { float k = (float(i) + .5 + j) / float(FU_REF) - .5; float g = 1. - abs(k); vec2 q = uv + wRip * .02 + vec2(k * s * .35, k * s * 6.); vec3 t = texture2D(tRefl, q).rgb; r += min(t, vec3(7.)) * g; wt += g; }
  r /= wt;
  return mix(col, r, clamp(F * mix(.55, 1., wP) * wW * 1.15, 0., .92));
}
`;
function common(mat, key, hq, { uniforms = {}, vertHead = '', vert = '', head = '', map, rough, normal, post = '', brillo = '' }) {
  mat.defines = { ...mat.defines, FU_REF: getLight() ? 4 : 6 }; if (hq) mat.defines.FU_HQ = 1;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wetUniforms(), uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\n' + vertHead).replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;\n' + vert);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\n' + GLSL_NOISE + LUZ_FS + GLSL_WET + head)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + luzAplica('vWP.xz', 1, 1, brillo))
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

// asf (circuitData.js): { tono [r,g,b] sobre el asfalto base, edad 0 recién puesto … 1 viejo y remendado, polvo [r,g,b,cantidad], calle } · sup: fila de SUP
const MEDIA = 'vec3(.120, .1198, .119)';   // color medio (lineal) de world_asfalto_c: evita una muestra por píxel
export function roadMaterial({ width, hq, lane = 3.4, tone = 1, worn = 1, asf = null, sup = null }) {
  const S = { goma: [.75, 2], grano: 1, parche: .3, tira: 4.2, linea: .2, tramo: 1, ...sup }, tono = (S.tono || asf?.tono || [1, 1, 1]).map(v => v * tone), edad = asf?.edad ?? .5, polvo = asf?.polvo || [0, 0, 0, 0], calle = !!asf?.calle;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, vertexColors: true });
  m.userData.ownEnv = 1; m.userData.envFoco = 1.9;
  if (calle) m.defines = { ...m.defines, FU_CALLE: 1 };
  return common(m, 'fuRoad' + (calle ? 'C' : ''), hq, {
    uniforms: { tA: { value: wtex('asfalto_c') }, tM: { value: marcasPista() }, uTint: { value: new THREE.Vector3(...tono) }, uEdad: { value: edad }, uPolvo: { value: new THREE.Vector4(...polvo) }, uS1: { value: new THREE.Vector4(S.goma[0] * worn, 1 / (S.goma[1] * S.goma[1]), S.grano, S.parche) }, uS2: { value: new THREE.Vector3(width / Math.max(2, Math.round(width / S.tira)), S.linea, S.tramo) } },
    vertHead: 'attribute float aExtra; varying vec2 vRd; varying float vHf;', vert: 'vRd = uv; vHf = aExtra;',      // aExtra: semianchura real de la pista en ese punto
    head: `varying vec2 vRd; varying float vHf;
#define uHalf vHf
uniform sampler2D tA, tM; uniform float uEdad; uniform vec3 uTint, uS2; uniform vec4 uPolvo, uS1; vec2 nT; float gR;
      float box(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }`,
    map: `
      vec2 p = vWP.xz; float lat = vRd.x, al = vRd.y, bk = vColor.g, dl = lat - (vColor.b * 2. - 1.) * uHalf, al2 = abs(dl); float fw = fwidth(lat) + 1e-4;
      vec4 n1 = wT(p * .055), n2 = wT(p * .33 + 9.), n3 = wT(p * 1.7), n4 = wT(p * 15.);
      vec4 k1 = texture2D(tM, vec2(dl * .125 + .5, al * .015625)), k2 = texture2D(tM, vec2(.31 - lat * .083, al * .0067 + .4));   // k1 sigue la trazada, k2 las calles
      // árido: piedra a la vista de cerca, moteado fino a media distancia y vetas de extendido en el sentido de la marcha
      vec3 col = ${MEDIA} * .9 * uTint * max(.25, 1. + (texture2D(tA, p * 1.15).g * 8.33 - 1.) * 1.25 * (1. - smoothstep(.0, .06, fw)) + (texture2D(tA, mat2(.8, -.6, .6, .8) * p * .31).g * 8.33 - 1.) * .75 * (1. - smoothstep(.02, .22, fw)));
      col *= 1. + uS1.z * ((n4.r - .5) * .2 + (k1.b - .5) * .24 + (k2.b - .5) * .16);
      col *= mix(1., .5 + .5 * n1.r + .32 * n2.r + .18 * n3.r, .32 + .4 * uEdad);   // manchas a tres escalas (menos en asfalto nuevo)
      // extendido por calles: tono propio por pasada y por tramo, junta longitudinal y junta de fin de jornada
      float lu = (lat + uHalf) / uS2.x, ln = floor(lu), sg = al / 170. + wH(vec2(ln, 3.)) * .8, seg = floor(sg);
      col *= 1. + uS2.z * ((.12 * wH(vec2(ln, seg + 11.)) - .06) + (.2 * wH(vec2(floor(al / 540.), 7.)) - .1));
      float lj = abs(fract(lu + .5) - .5) * uS2.x, tj = (.5 - abs(fract(sg) - .5)) * 170.;
      col *= 1. - (.1 + .16 * uEdad) * (1. - smoothstep(.012, .03 + fw, lj + (n3.g - .5) * .03)) * min(1., .05 / fw);
      col *= 1. - .22 * (1. - smoothstep(.03, .07, tj + (n3.b - .5) * .06)) * min(1., .05 / fw);
      // parches de reasfaltado con borde sellado
      { vec2 cl = floor(vec2(al / 46., lu * uS2.x / uHalf)); float h = wH(cl + 5.7); if (h > 1. - .34 * uS1.w) { float la = (cl.x + .12 + .3 * wH(cl)) * 46., lb = la + 3. + 24. * wH(cl + 2.), wa = (cl.y + .1) * uHalf - uHalf, wb = wa + uHalf * (.3 + .5 * wH(cl + 4.)); float ins = box(al, la, lb, .05 + fw) * box(lat, wa, wb, .02 + fw), brd = ins - box(al, la + .09, lb - .09, .03 + fw) * box(lat, wa + .07, wb - .07, .02 + fw); col = mix(col, col * (fract(h * 91.) > .45 ? .74 : 1.17), ins); col *= 1. - .4 * brd; } }
      col *= 1. - .62 * k2.a * min(1., uS1.w * 1.6) * smoothstep(.42, .62, n1.g);      // grietas selladas con betún
      #ifdef FU_CALLE
      { // calle abierta al tránsito: tapas de registro, línea de carril a trazos y resto de pintura vial gastada
        vec2 q = vec2(al / 23., (lat + uHalf) / 3.1), c = floor(q), o = vec2(wH(c + 1.3), wH(c + 8.9)) * vec2(.8, .5) + vec2(.1, .25); float hT = wH(c + 21.);
        if (hT > .72) { vec2 d = (q - c - o) * vec2(23., 3.1); float r = length(d); float aa = fw + .004; float tap = 1. - smoothstep(.33 - aa, .33 + aa, r), aro = tap * smoothstep(.27 - aa, .29 + aa, r); col = mix(col, vec3(.075, .073, .07) * (.75 + .5 * step(.5, fract((d.x + d.y) * 9.)) * step(aa, .06)), tap * .8); col *= 1. - .5 * aro; }
        float sv = wH(vec2(floor(al / 210.), 5.)), lc = abs(lat - (sv > .5 ? .3 : -.5)), da = box(fract(al / 5.) * 5., .4, 2.6, .02 + fwidth(al)); float vw2 = smoothstep(.32, .75, n3.a * .7 + n4.g * .2 + .12);
        col = mix(col, vec3(.5, .5, .48), (1. - smoothstep(.055, .07 + fw, lc)) * da * vw2 * step(.3, sv) * min(1., .1 / fw) * .6); }
      #endif
      // goma: banda ancha de borde irregular que sigue la trazada, con las pasadas de cada coche y frenadas por parejas de ruedas
      float cerca = exp(-dl * dl * uS1.y * (.75 + .5 * n2.g));
      gR = clamp(cerca * (.34 + .75 * k1.r) * uS1.x + bk * .3 * cerca * k1.r, 0., 1.);
      float sk = clamp(k1.g * (bk * 1.15 * exp(-dl * dl / 9.) + .1 * n1.b * cerca) + k2.g * (.42 * bk + .07) * smoothstep(.45, .7, n1.a), 0., 1.);
      col *= 1. - .58 * gR; col = mix(col, vec3(.02, .02, .021), sk * .78);
      // fuera de la trazada: asfalto más claro y polvoriento, bolitas de goma, y arena donde la hay
      float off = smoothstep(2., 5.2, al2 + 1.6 * (n2.b - .5)); col = mix(col, col * vec3(1.15, 1.12, 1.07) + .006, off * (.4 + .5 * n2.r));
      col *= 1. - .14 * off * smoothstep(.76, .86, n4.b + .12 * (n2.a - .5)) * (1. - smoothstep(.008, .05, fw));
      col = mix(col, uPolvo.rgb * (.55 + .25 * n3.r), uPolvo.a * smoothstep(1.6, 6.5, al2 + 1.6 * (n2.r - .5)) * (.35 + .65 * n2.r) * (1. - .8 * clamp(uWet * 1.25, 0., 1.)));
      // borde: suciedad acumulada junto a la línea blanca, y línea gastada y tiznada donde se la pisa
      float el = uHalf - abs(lat); col = mix(col, vec3(.085, .076, .062), .42 * (1. - smoothstep(.1, .9, el + (n3.g - .5) * .8)) * (1. - .7 * cerca));
      float wl = box(el, .02, .02 + uS2.y, .006 + fw * .7), wear = smoothstep(.1, .5, n3.b * .6 + n4.a * .25 + .24) * (1. - .55 * cerca * k1.r) * (1. - .5 * sk);
      col = mix(col, vec3(.7, .7, .68) * (.84 + .18 * n3.r), wl * (.3 + .7 * wear) * .96);
      wetCalc(p, abs(lat) / uHalf, uDry * exp(-dl * dl / 3.4));
      col *= mix(1., .5, wW); col = mix(col, col * .62, wP);
      diffuseColor.rgb = col * vColor.r * mix(1., clamp(.47 / uTint.g, .4, .8), uFoco);
      nT = ((n4.gb - .5) * .22 + (wT(p * 61.).gb - .5) * .62) * uS1.z * (1. - .7 * gR) * (1. - .6 * wW) + (k1.bb - .5) * vec2(.09, 0.);      // relieve del mismo ruido: brillo rasante roto, sin mapa de normales
      gR = max(gR, sk); float wlm = wl * wear;`,
    // trazada engomada pulida contra asfalto abierto: con sol bajo o focos, la banda negra devuelve el brillo rasante y el resto queda mate
    rough: 'roughnessFactor = mix(mix(.93, .36, smoothstep(.0, .8, gR)), .5, wlm * .6) + (k1.b - .5) * .12 + (n4.b - .5) * .08 * (1. - smoothstep(.01, .06, fw)); roughnessFactor = clamp(roughnessFactor - (.13 + .14 * gR - (k1.b - .5) * .16 - (n2.r - .5) * .2) * uFoco, .3, .96); roughnessFactor = mix(roughnessFactor, .3, wW * .85); roughnessFactor = mix(roughnessFactor, .045, wP);',
    normal: N_GROUND('.4'),
    // focos de noche: las torres quedan a poca altura en el reflejo. Mirando rasante, la goma pulida devuelve una franja clara y el asfalto abierto casi nada
    brillo: `if (uFoco > .01) { float fy = dot(reflect(-geometryViewDir, normal), (viewMatrix * vec4(0., 1., 0., 0.)).xyz), fv = 1. - clamp(dot(geometryViewDir, normal), 0., 1.), f2 = fv * fv;
  reflectedLight.directSpecular += vec3(1., .95, .86) * (uFoco * lf * .34 * (.03 + .97 * f2 * f2 * fv) * smoothstep(.0, .1, fy) * (1. - smoothstep(.2, .75, fy)) * mix(.34, 1., 1. - smoothstep(.3, .9, roughnessFactor)) * (1. - wW)); }`
  });
}

// hierba / arena / grava / asfalto de escapatoria: mismo material parametrizado por textura.
// vertexColor = luz horneada y tono; aExtra (solo terreno) = cercanía a la pista
export function groundMaterial(kind, { hq, tint = [1, 1, 1], macroA = [1.1, 1.03, .85], macroB = [.82, .92, .82], mow = 0, mowDir = [1, 0], key = '' }) {
  const S = { hierba: ['hierba', .5, .7, .92], arena: ['arena', .3333, .55, .95], grava: ['grava', .625, 1.1, 1.0], asfalto: ['asfalto', 1.05, .32, .98] }[kind];
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, vertexColors: true }), asfK = kind === 'asfalto';
  m.userData.ownEnv = asfK ? .7 : .45;
  return common(m, 'fuGr' + kind + key, hq, {
    uniforms: { tA: { value: wtex(S[0] + '_c') }, ...(asfK ? { tM: { value: marcasPista() } } : { tAN: { value: hq ? wtex(S[0] + '_n') : null } }), uTint: { value: new THREE.Vector3(...tint) }, uMA: { value: new THREE.Vector3(...macroA) }, uMB: { value: new THREE.Vector3(...macroB) }, uMow: { value: mow }, uMD: { value: new THREE.Vector2(...mowDir).normalize() } },
    vertHead: 'attribute float aExtra; varying float vEx;', vert: 'vEx = aExtra;',
    head: `varying float vEx; uniform sampler2D tA, ${asfK ? 'tM' : 'tAN'}; uniform vec3 uTint, uMA, uMB; uniform float uMow; uniform vec2 uMD; vec2 nT;`,
    map: `vec2 p = vWP.xz; vec2 q = p * ${S[1].toFixed(4)};
      float dist = length(vViewPosition), fd = smoothstep(18., 160., dist);
      vec4 g1 = wT(p * .11), g2 = wT(p * .42), g3 = wT(p * 1.7); vec3 a1 = texture2D(tA, q).rgb;${asfK ? '' : ' vec3 a2 = texture2D(tA, mat2(.8, -.6, .6, .8) * q * .23 + .3).rgb, a3 = texture2D(tA, mat2(-.28, .96, -.96, -.28) * q * .041).rgb;'}
      vec3 col = ${asfK ? `mix(a1, ${MEDIA}, clamp(.2 + length(fwidth(q)) * 10., .2, 1.))` : 'mix(mix(a1, a2, .35 + .25 * g1.r), a3, .22 + .3 * fd)'} * ${S[3].toFixed(2)};
      float mac = wN(p * .0046) * .5 + wN(p * .017 + 7.3) * .3 + g1.g * .2;
      ${kind === 'hierba' ? 'col = mix(vec3(dot(col, vec3(.3, .59, .11))), col, .74) * vec3(1.04, .98, .96);' : ''} col *= mix(uMB, uMA, smoothstep(.25, .75, mac)) * uTint; col *= .88 + .24 * g2.r;
      ${asfK ? `vec4 n4 = wT(p * 15.); col *= 1. + (n4.r - .5) * .26 + (g3.g - .5) * .16;` : ''}
      ${asfK && key === 'R' ? `{ // escapatoria: derrapes sueltos y borde comido por hierba y tierra (vEx = 100 − m) o por grava (200 − m)
        vec4 mk = texture2D(tM, mat2(.96, -.28, .28, .96) * p * vec2(.1, .021)); col *= 1. - .5 * mk.g * smoothstep(.5, .75, g1.b) - .3 * mk.a * smoothstep(.55, .7, g1.a);
        float gv = step(100.5, vEx), de = 100. + 100. * gv - vEx, ir = (g3.r - .5) * .9 + (g2.b - .5) * .7 + (n4.g - .5) * .25;
        float ti = 1. - smoothstep(.1, 1., de + ir), co = (1. - smoothstep(.0, .12, de + ir * .75 - .12)) * (1. - gv * .45);
        col = mix(col, mix(vec3(.16, .128, .085), vec3(.36, .33, .28), gv) * (.7 + .6 * n4.b), ti * .5); col = mix(col, mix(vec3(.098, .1, .045), vec3(.42, .39, .33), gv) * (.55 + .9 * n4.a), co); }` : ''}
      float mw = abs(fract(dot(p, uMD) / 9.) - .5) * 2.; col *= 1. + vEx * uMow * (smoothstep(.44, .56, mw) - .5) * .2;
      ${kind === 'hierba' ? `{ float seco = smoothstep(.52, .78, wN(p * .06 + 3.1) * .55 + g2.b * .45), mata = smoothstep(.55, .8, g3.g) * (1. - fd); col = mix(col, col * vec3(1.28, 1.1, .82), seco * .55); col *= 1. - .22 * mata;      // manchas secas y matas más altas
        float dt = clamp(vEx - 1., 0., 1.); dt = smoothstep(.45, .95, dt + (g3.r - .5) * .75 + (g2.g - .5) * .35); col = mix(col, vec3(.15, .12, .078) * (.7 + .6 * wN(p * 9.)), dt * .8); }` : ''}
      ${kind === 'grava' ? `float sr = dot(p, uMD) * 13. + (g1.r - .5) * 26. + (g2.g - .5) * 5., cr = 1. - smoothstep(9., 45., dist); vec2 rel = uMD * cos(sr) * .15 * cr * smoothstep(.25, .6, g1.b) + (g2.gb - .5) * .5 + (g1.gb - .5) * .3;      // surcos del rastrillo y montones: la luz de costado los dibuja
        col *= 1. + .07 * sin(sr) * cr * smoothstep(.25, .6, g1.b); col *= .87 + .26 * g2.b;` : ''}
      wetCalc(p, ${kind === 'asfalto' ? '.35' : '-.25'}, 0.); col *= mix(1., ${kind === 'asfalto' ? '.5' : '.66'}, wW);
      diffuseColor.rgb = col * vColor.rgb * mix(1., ${asfK ? '.55' : kind === 'hierba' ? '.5' : '.68'}, uFoco);
      ${asfK ? 'nT = ((n4.gb - .5) * .22 + (wT(p * 61.).gb - .5) * .62) * (1. - fd);' : `#ifdef FU_HQ
      nT = (texture2D(tAN, q).xy * 2. - 1.) * (1. - fd) + (texture2D(tAN, q * .23).xy * 2. - 1.) * .5;
      #else
      nT = vec2(0.);
      #endif
      ${kind === 'grava' ? 'nT += rel;' : ''}`}
      ${kind === 'asfalto' ? '' : 'wP *= .12; wW *= .3;'}`,
    rough: `roughnessFactor = mix(${kind === 'asfalto' ? '.92' : '.97'}, ${kind === 'asfalto' ? '.32' : '.55'}, wW); roughnessFactor = mix(roughnessFactor, .06, wP);`,
    normal: N_GROUND(S[2].toFixed(2)),
    post: ''
  });
}

// pianos: uv = (a través 0..1, a lo largo m); franjas nítidas y dientes en la normal
// p (circuitData.js): { c: secuencia de colores (2..8), paso: largo de cada bloque en m, c2 y paso2: juego alternativo (vértice g = 1, salidas de curva) }
export function kerbMaterial(c1, c2, hq, p = null, cola = null) {
  const c = p?.c || [c1, c2], d = p?.c2 || c, V = (h) => { const q = new THREE.Color(h); return new THREE.Vector3(q.r, q.g, q.b); }, K = Array.from({ length: 8 }, (_, i) => V(c[i % c.length])), K2 = [V(d[0]), V(d[1])], paso = p?.paso || 1.5;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .6, metalness: 0, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.userData.ownEnv = .7;
  return common(m, 'fuKerb', hq, {
    uniforms: { uK: { value: K }, uK2: { value: K2 }, uKn: { value: new THREE.Vector3(c.length, paso, p?.paso2 || paso) }, uCola: { value: new THREE.Vector4(...(cola ? V(cola).toArray() : [0, 0, 0]), cola ? 1 : 0) }, tM: { value: marcasPista() } }, vertHead: 'varying vec2 vRd;', vert: 'vRd = uv;',
    head: 'varying vec2 vRd; uniform sampler2D tM; uniform vec3 uK[8], uK2[2], uKn; uniform vec4 uCola; vec2 nT; float tooth;',
    map: `vec2 p = vWP.xz; float al = vRd.y, fa = fwidth(al) + 1e-4, alt = step(.5, vColor.g), pa = mix(uKn.y, uKn.z, alt), q0 = al / pa, i0 = floor(q0), nk = mix(uKn.x, 2., alt), st = smoothstep(1. - min(.9, fa / pa), 1., fract(q0));
      int k0 = int(mod(i0, nk)), k1 = int(mod(i0 + 1., nk)); vec3 kA = alt > .5 ? uK2[k0 & 1] : uK[k0], kB = alt > .5 ? uK2[k1 & 1] : uK[k1]; vec3 col = mix(mix(kA, kB, st), alt > .5 ? (uK2[0] + uK2[1]) * .5 : (uK[0] + uK[1] + uK[2] + uK[3]) * .25, smoothstep(.45, 1., fa / pa)) * .9;
      col = mix(col, uCola.rgb * .9, uCola.a * (1. - alt) * smoothstep(.76, .775, vRd.x));      // bordillo alto detrás del piano interior
      vec4 n = wT(p * 3.1), n4 = wT(p * 17.), mk = texture2D(tM, vec2(vRd.x * .22 + .07 + alt * .4, al * .015625));
      float jt = abs(fract(q0 + .5) - .5) * pa; col *= 1. - .45 * (1. - smoothstep(.01, .025 + fa, jt)) * min(1., .06 / fa);      // junta entre bloques
      col = mix(col, vec3(dot(col, vec3(.3, .59, .11))), .1) * (.8 + .16 * n.r + .16 * n4.r);      // pintura curtida
      col = mix(col, vec3(.055, .053, .05), smoothstep(.6, .95, n.g * .6 + n4.g * .45) * .45);      // desconchones
      col = mix(col, vec3(.028), clamp(mk.r * (.5 + .45 * alt) + mk.g * .7, 0., 1.) * (1. - smoothstep(.15, 1., vRd.x)) * smoothstep(.2, .55, n.b + .15) * .8);      // goma de las ruedas que lo pisan
      { float bo = smoothstep(.16, .0, vRd.x + (n.b - .5) * .16) + smoothstep(.8, 1., vRd.x + (n4.b - .5) * .22); col = mix(col, vec3(.075, .066, .05) * (.7 + .6 * n.a), min(1., bo) * (.3 + .4 * n.r));      // tierra y goma juntas en los dos bordes
        float ca = smoothstep(.06, .1, vRd.x) * (1. - smoothstep(.12, .2, vRd.x)) * smoothstep(.5, .6, n4.a * .6 + wT(p * 43.).r * .4); col = mix(col, vec3(.3, .29, .27), ca * .3); }      // canto de entrada: pintura saltada hasta el hormigón
      tooth = fract(al / .3); float tf = clamp(.12 / fa, 0., 1.) * smoothstep(.06, .16, vRd.x) * (1. - smoothstep(.9, 1., vRd.x)); col *= 1. - tf * .34 * smoothstep(.72, 1., tooth);
      wetCalc(p, .1, 0.); wP *= .5; col *= mix(1., .62, wW); diffuseColor.rgb = col * vColor.r; nT = vec2(0.);`,
    rough: 'roughnessFactor = mix(.6 + .07 * (n4.r - .5) + .12 * smoothstep(.75, 1., vRd.x), .16, wW);',
    normal: 'normal.xy += wRip * .1; normal = normalize(normal);'
  });
}

// pintura sobre asfalto (parrilla, meta, boxes, franjas de escapatoria): color de vértice con desgaste
export function paintMaterial(hq) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .6, metalness: 0, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.userData.ownEnv = .6;
  return common(m, 'fuPaint', hq, {
    uniforms: { tM: { value: marcasPista() } }, head: 'uniform sampler2D tM; vec2 nT;',
    map: `vec2 p = vWP.xz; vec4 n = wT(p * .7), n1 = wT(p * 5.1), n4 = wT(p * 15.), mk = texture2D(tM, mat2(.96, -.28, .28, .96) * p * vec2(.1, .021));
      vec3 col = vColor.rgb * (.76 + .16 * n.r + .12 * n1.g + .1 * n4.r); col = mix(col, vec3(.05, .05, .052), clamp(mk.g * .7 + mk.r * .16, 0., 1.) * smoothstep(.3, .7, n.g));      // rodillo irregular y derrapes
      diffuseColor.a = (.6 + .4 * smoothstep(.22, .46, n1.r * .55 + n4.g * .25 + n.b * .35)) * (.9 + .1 * n4.b); wetCalc(p, .2, 0.); col *= mix(1., .62, wW); diffuseColor.rgb = col; nT = vec2(0.);`,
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
