// FORMULA ULTIMATE — Vegetación y detalle cercano.
//  · Bosque: cada árbol es un impostor fotografiado en Blender desde el árbol 3D (con normales de copa) y, cerca de la cámara,
//    el propio árbol 3D (BatchedMesh). El cambio se hace por distancia, sin saltos de tamaño.
//  · Detalle cercano: matas de hierba con briznas 3D, piedras de grava y canicas de goma en un anillo que sigue a la cámara.
import { tipoEn } from './circuitData.js';   // ficha
import { conLuz } from './luzHorneada.js';
import * as THREE from 'three';
import { WU, wtex, kitGeo, kitExtra, DESK } from './worldKit.js';
import { recortar } from './recorte.js';
import { conMuestras } from './textures.js';
import { bosqueEn } from './bosques.js';

const LIB = 'world_trees';
// celda del atlas (4 × 6) de cada especie y variante: 0 pino, 1 plátano, 2 ciprés, 3 palmera, 4 abeto, 5 arbusto, 6 eucalipto, 7 abedul, 8 haya, 9 pino silvestre, 10 árbol de la lluvia
const NE = 11, celda = (k, v) => (k < 7 ? k * 2 : 16 + (k - 7) * 2) + v, HOJA = [1, 6, 7, 8, 10], esHoja = (k) => HOJA.includes(k);
const treeName = (sp, v) => `arbol_${sp}_${v}`;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

function impostorPatch(mat, depth) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTreeNear = WU.uTreeNear; sh.uniforms.uWet = WU.uWet;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aTree; varying float vH; uniform float uTreeNear;`)
      .replace('#include <beginnormal_vertex>', depth ? '' : `vec3 bC = instanceMatrix[3].xyz;
        vec2 tc = cameraPosition.xz - bC.xz; vec2 rg = normalize(vec2(tc.y, -tc.x) + 1e-5);
        vec2 fw = vec2(-rg.y, rg.x);
        vec3 objectNormal = normalize(vec3(rg.x * position.x * 1.7 + fw.x * .55, (position.y - .42) * 1.5 + .75, rg.y * position.x * 1.7 + fw.y * .55));
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(1.);
        #endif`)
      .replace('#include <begin_vertex>', `${depth ? 'vec2 rg = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0]) + 1e-5);' : ''} vH = position.y; float px = position.x * aTree.z;
        vec3 transformed = vec3(rg.x * px, position.y, rg.y * px);
        ${depth ? '' : 'if (aTree.w < .5 && distance(cameraPosition.xz, bC.xz) < uTreeNear) transformed = vec3(0., -1e4, 0.);'}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = aTree.xy + vec2(uv.x, 1. - uv.y) * vec2(.25, 1. / 6.);\n#endif');
    if (!depth) conLuz(sh, { a: .25, f: .8 });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; uniform float uWet;')
      .replace('#include <map_fragment>', depth ? '#include <map_fragment>' : '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), diffuseColor.rgb, .7) * vec3(.86, .87, .9); diffuseColor.rgb *= mix(.55, 1.1, smoothstep(.05, .8, vH)) * (1. - .22 * uWet);')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'fuImp' + (depth ? 1 : 0);
  return mat;
}
function treeMat() {
  const m = new THREE.MeshLambertMaterial({ map: wtex('arboles'), vertexColors: true, alphaTest: .4, side: THREE.DoubleSide, alphaToCoverage: conMuestras(), emissive: '#8fa07c', emissiveMap: wtex('arboles'), emissiveIntensity: CONTRALUZ.v });
  m.onBeforeCompile = (sh) => {
    conLuz(sh, { a: .25, f: .8 });
    sh.uniforms.uWet = WU.uWet; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), diffuseColor.rgb, .7) * vec3(.86, .87, .9) * (1. - .22 * uWet);')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'fuTree';
  return m;
}

// especie de una hoja ancha sin etiqueta: por bosquetes, según el circuito
const def_ = (tall, hoja, x, z) => { const L = hoja.length && Math.sin(x * .021) * Math.cos(z * .017) + Math.sin(x * 3.1 + z * 2.3) * .5 < .75 ? hoja : tall; return L[Math.floor((Math.sin(x * 12.9 + z * 78.2) * .5 + .5) * 9.99) % L.length] ?? 1; };

// en el monte las especies van por rodales, con ejemplares sueltos de las otras
const hojaDe = (tall, x, z, r) => { const L = tall.filter(k => k !== 4 && k !== 3); if (!L.length) return tall[0]; const m = r < .3 ? r / .3 : .5 + .5 * Math.sin(x * .013 + z * .009 + 1.7 * Math.sin(z * .006)); return L[Math.min(L.length - 1, Math.floor(m * L.length))]; };
// la hoja deja pasar luz y recibe el rebote de las de al lado: a contraluz no puede quedar negra (de noche, casi nada)
const CONTRALUZ = { v: .34 };
export function buildForest(c) {
  const { track, tema, quality, night, dusk, suelo, R, P, freeAt, inWater, waterLevel, D, seed, vw, cx, cz, inner, urbano } = c; CONTRALUZ.v = night ? .02 : dusk ? .18 : .4;
  const { N, pts } = track, sp = D.sp, trees = [], baja = quality === 'baja';
  const nT = Math.round({ baja: 1500, media: 3200, alta: 6500, ultra: 9500 }[quality] * Math.min(2, tema.arboles ?? (urbano ? .3 : .6)));
  const add = (x, z, s, k, chk = true) => { if (chk && (inWater(x, z, 6) || !freeAt(x, z, 2.6 * s))) return false; const y = track.heightAt(x, z); if (y < waterLevel + .5 || c.geo && c.geo.orilla(x, z) < 3) return false; trees.push([x, y, z, s, k, R() < .5 ? 0 : 1]); return true; };
  const forest = (x, z) => .5 + .5 * (.55 * Math.sin(x * .0047 + seed) * Math.cos(z * .0041 - seed * .7) + .3 * Math.sin(x * .0113 - z * .0089 + seed * 2.1) + .15 * Math.sin(x * .031 + z * .027 + 1.3));
  const dens = tema.arboles ?? .6, thr = THREE.MathUtils.clamp(.62 - dens * .17, .28, .62), pick = () => sp[Math.floor(R() * sp.length)], tall = sp.filter(k => k !== 5), span = inner + 700;
  if (c.geo) { // arbolado real: pies cartografiados, hileras y masas forestales con su contorno (la cantidad depende de la calidad)
    const L = c.geo.D.arboles, lim = { baja: .3, media: .8, alta: 1, ultra: 1 }[quality] * L.length, con = sp.find(k => k === 4 || k === 0 || k === 9) ?? tall[0], hoja = tall.filter(esHoja), pal = sp.includes(3) ? 3 : tall[0], ult = Math.floor(L.length * .45);
    // las dos tandas del archivo van de más a menos visibles: la primera entera antes que la segunda
    const sel = lim <= ult ? L.filter((t, i) => t[4] === 0 && (i * lim / ult) % 1 + lim / ult >= 1) : L.filter((t, i) => t[4] === 0 || ((i - ult) * (lim - ult) / (L.length - ult)) % 1 + (lim - ult) / (L.length - ult) >= 1);
    for (const [x, z, k, s] of sel) { const y = track.heightAt(x, z), e = k === 5 ? 5 : k === 1 ? con : k === 2 ? pal : def_(tall, hoja, x, z); trees.push([x, y, z, s, e, R() < .5 ? 0 : 1]); }
  }
  const masa = c.geo ? bosqueEn(track.def.id) : null, monte = suelo === 'dunas', abeto = (x, z) => sp.includes(4) && Math.sin(x * .011 + 1.3) * Math.cos(z * .009) + .5 * Math.sin(x * .031 - z * .027) > (sp.filter(k => k === 4).length > 2 ? .02 : .55);
  if (sp.filter(k => k === 4).length > 2) for (const t of trees) if (esHoja(t[4]) && abeto(t[0], t[2])) t[4] = 4;      // Ardenas: rodales de pícea entre las hayas
  if (masa) { // bosque real (contornos de OSM) hasta el horizonte: más ralo y con pies más grandes cuanto más lejos
    const pie = new Set(trees.map(t => Math.floor(t[0] / 40) * 4096 + Math.floor(t[2] / 40))), cel = [], x0 = Math.floor((cx - 2600) / 40), z0 = Math.floor((cz - 2600) / 40);
    for (let a = 0; a < 130; a++) for (let b = 0; b < 130; b++) { const x = (x0 + a + .5) * 40, z = (z0 + b + .5) * 40; if (!masa(x, z)) continue; const nn = track.nearest(x, z, 40); cel.push([nn.i < 0 ? 1100 + Math.hypot(x - cx, z - cz) * .2 : nn.d, x, z, pie.has((x0 + a) * 4096 + z0 + b)]); }
    cel.sort((p, q) => p[0] - q[0]); const tope = trees.length + Math.round((baja ? 1100 : quality === 'media' ? 3500 : 8800) * Math.min(1, .45 + dens * .35));
    for (const [d, x, z, ya] of cel) { if (trees.length >= tope) break; const den = d < 130 ? (ya ? 4 : 10) : d < 330 ? 5 : d < 900 ? 1.3 : .8, esc = d < 130 ? 1 : d < 330 ? 1.12 : d < 900 ? 1.4 : 1.9, n = Math.floor(den + R()); for (let q = 0; q < n; q++) { const X = x + (R() - .5) * 42, Z = z + (R() - .5) * 42; if (add(X, Z, esc * (.78 + R() * .42) * (monte ? .8 : 1), monte && R() < .82 ? 5 : abeto(X, Z) ? 4 : tall[Math.floor(R() * tall.length)] === 4 ? 4 : hojaDe(tall, X, Z, R())) && d > 90) trees[trees.length - 1].ancho = d < 330 ? 1.45 : 1.8; } }
  }
  if (c.geo && !baja && suelo !== 'desierto' && dens > .5) { // sotobosque: matorral al pie de las arboledas que se ven desde la pista (sólo impostor)
    const n0 = trees.length, tope = Math.round((quality === 'media' ? 480 : 1100) * Math.min(1.2, dens)); let k = 0; for (let j = 0; j < n0 && k < tope; j++) { const t0 = trees[(j * 7919) % n0]; if (t0[4] === 5 || t0[4] === 3) continue; const nn = track.nearest(t0[0], t0[2], 12); if (nn.i < 0 || nn.d > 85) continue; const a = R() * 6.283, r = 2.5 + R() * 4; if (add(t0[0] + Math.cos(a) * r, t0[2] + Math.sin(a) * r, 1.1 + R() * 1.1, 5)) { trees[trees.length - 1].solo = 1; k++; } }
  }
  for (let t = 0; !c.geo && t < nT * 24 && trees.length < nT; t++) {
    const f = R();
    if (f < .36) { // masas con claros
      const x = cx + (R() * 2 - 1) * span, z = cz + (R() * 2 - 1) * span, m = forest(x, z); if (m < thr) continue; const nn = track.nearest(x, z, 12), d = nn.i >= 0 ? nn.d : 1400; if (R() > Math.exp(-Math.max(0, d - 80) / 460)) continue;
      const nC = 2 + Math.floor(R() * 6), k0 = tall[Math.floor(R() * tall.length)]; for (let q = 0; q < nC; q++) { const a = R() * 6.283, r = q ? 4 + R() * 8 : 0; add(x + Math.cos(a) * r, z + Math.sin(a) * r, .75 + R() * .5, R() < .7 ? k0 : pick()); }
    } else if (f < .96) { // cortina tras la barrera
      const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1, [x, , z] = P(i, s * (vw(s)[i] + 9 + Math.pow(R(), 1.4) * (90 + 60 * Math.max(0, dens - 1)))); if (forest(x, z) < thr - .16 || R() > .3 + dens * .7) continue; const k = pick(); add(x, z, k === 5 ? .7 + R() * .7 : .8 + R() * .45, k);
    } else { const a = R() * 6.283, rd = Math.sqrt(R()) * span; add(cx + Math.cos(a) * rd, cz + Math.sin(a) * rd, .8 + R() * .5, pick()); }
  }
  // setos y arbustos junto a la valla
  if (!c.geo && !baja && suelo !== 'desierto') for (let k = 0; k < nT * .1; k++) { const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1, [x, , z] = P(i, s * (vw(s)[i] + 5.5 + R() * 9)); add(x, z, .5 + R() * .7, 5); }
  // palmeras / árboles en hilera en circuitos urbanos y desérticos
  if (!c.geo && (urbano || suelo === 'desierto')) for (const s of [-1, 1]) for (let i = 0; i < N; i += Math.round(14 / track.ds)) { if (Math.sin(i * .013 + s) < -.1) continue; const [x, , z] = P(i, s * (vw(s)[i] + 5)); add(x, z, .8 + R() * .3, tall[0]); }
  // cierre del horizonte: bosque lejano en dos cinturones (mismos impostores, a mayor escala)
  if (suelo !== 'ciudad' && dens > .3) for (const [rd, n, sc] of [[inner + 280, baja ? 260 : 520, 1.5], [inner + 900, baja ? 220 : 460, 2.1]]) for (let k = 0; k < n; k++) { const a = (k + R()) / n * 6.283, r = rd * (1 + .06 * Math.sin(a * 5 + seed) + .05 * (R() - .5)); if (masa && !masa(cx + Math.cos(a) * r, cz + Math.sin(a) * r) && R() > .3) continue; add(cx + Math.cos(a) * r, cz + Math.sin(a) * r, sc * (.8 + R() * .5), tall[Math.floor(R() * tall.length)], false); }

  const n = trees.length, g = new THREE.BufferGeometry(), pg = new THREE.PlaneGeometry(1, 1); pg.translate(0, .5, 0); g.setIndex(pg.index); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, pg.attributes[k]);
  const at = new Float32Array(n * 4), imp = new THREE.InstancedMesh(g, impostorPatch(new THREE.MeshLambertMaterial({ map: wtex('arboles'), alphaTest: .42, alphaToCoverage: conMuestras(), emissive: '#8fa07c', emissiveMap: wtex('arboles'), emissiveIntensity: CONTRALUZ.v }), false), n);
  const lado = {}; for (let k = 0; k < NE; k++) for (const v of [0, 1]) lado[celda(k, v)] = kitExtra(treeName(k, v), LIB).lado || 14;
  trees.forEach((t, j) => {
    const cell = celda(t[4], t[5]), L = lado[cell] * t[3], e = t.esbelto = .88 + R() * .3; _m.makeScale(L, L * e, L); _m.setPosition(t[0], t[1] - .15, t[2]); imp.setMatrixAt(j, _m);
    at[j * 4] = (cell % 4) * .25; at[j * 4 + 1] = (cell >> 2) / 6; at[j * 4 + 2] = (R() < .5 ? -1 : 1) * (t.ancho || 1); at[j * 4 + 3] = t.solo || 0;
    const nn = night || dusk ? track.nearest(t[0], t[2], 5) : null, li = nn ? (night ? .16 + .8 * Math.exp(-Math.max(0, (nn.i >= 0 ? nn.d : 300) - 14) / 34) : 1) : 1, v = (.74 + R() * .42) * li, tono = R();      // cada árbol con su verde: del amarillento al azulado
    _c.setRGB(v * (.86 + tono * .34), v, v * (1.02 - tono * .3)); imp.setColorAt(j, _c); t.push(_c.clone(), R() * 6.283);
  });
  g.setAttribute('aTree', new THREE.InstancedBufferAttribute(at, 4)); imp.frustumCulled = false; imp.name = 'mundo_arboles'; imp.castShadow = false; imp.receiveShadow = false;
  // sombra de árboles: una malla aparte sólo con los pies cercanos, ordenados por distancia (la cascada próxima dibuja el principio de la lista)
  const capS = baja ? 0 : Math.min(n, quality === 'ultra' ? 1600 : quality === 'alta' ? 800 : 450), aS = new THREE.InstancedBufferAttribute(new Float32Array(capS * 4), 4); let sha = null, nCerca = 0, nSom = 0;
  if (capS) {
    const gs2 = new THREE.BufferGeometry(); gs2.setIndex(pg.index); for (const k of ['position', 'normal', 'uv']) gs2.setAttribute(k, pg.attributes[k]); gs2.setAttribute('aTree', aS); aS.setUsage(THREE.DynamicDrawUsage);
    // three.js pisa el mapa y el recorte del material de sombra con los de este: sin ellos cada árbol daba la sombra de un cartel rectangular.
    // De dos caras: la mitad de los árboles va en espejo (aTree.z = -1) y con una sola la otra mitad se quedaba sin sombra
    sha = new THREE.InstancedMesh(gs2, new THREE.MeshBasicMaterial({ map: wtex('arboles'), alphaTest: .42, side: THREE.DoubleSide, colorWrite: false, depthWrite: false }), capS); sha.instanceMatrix.setUsage(THREE.DynamicDrawUsage); sha.frustumCulled = false; sha.castShadow = true; sha.name = 'mundo_arboles_sombra';
    sha.customDepthMaterial = impostorPatch(new THREE.MeshDepthMaterial({ map: wtex('arboles'), alphaTest: .5, depthPacking: THREE.RGBADepthPacking }), true);
    sha.onBeforeRender = () => { sha.count = 0; }; sha.onBeforeShadow = (r, o, cm, lc) => { sha.count = lc.right > 100 ? nSom : nCerca; }; track.group.add(sha);
  }
  track.group.add(imp);
  void pts;

  // árboles 3D cercanos
  const R0 = (DESK ? { baja: 0, media: 75, alta: 145, ultra: 210 } : { baja: 0, media: 36, alta: 48, ultra: 120 })[quality], cap = (DESK ? { baja: 0, media: 130, alta: 320, ultra: 560 } : { baja: 0, media: 40, alta: 56, ultra: 300 })[quality]; let bm = null, last = null, rec = null, lastS = null; WU.uTreeNear.value = 0;
  if (R0) {
    const gs = []; let nv = 0, ni = 0; for (let k = 0; k < NE; k++) for (const v of [0, 1]) { const q = kitGeo(treeName(k, v), LIB); gs.push(q); if (q && sp.includes(k) || q && k === 5) { nv += q.attributes.position.count; ni += q.index.count; } }
    bm = new THREE.BatchedMesh(cap, nv, ni, treeMat()); const ids = gs.map((q, j) => q && (sp.includes(j >> 1) || j >> 1 === 5) ? bm.addGeometry(q) : -1); const any = ids.find(x => x >= 0);
    for (let k = 0; k < cap; k++) { bm.addInstance(any); bm.setMatrixAt(k, _m.identity()); bm.setColorAt(k, _c.setRGB(1, 1, 1)); bm.setVisibleAt(k, false); }
    bm.frustumCulled = false; bm.name = 'mundo_arboles3d'; bm.castShadow = false; bm.receiveShadow = true; bm.userData.ids = ids; track.group.add(bm); rec = recortar(bm, new Float32Array(cap * 4));
  }
  const cell = 60, grid = new Map(), key = (a, b) => a * 100003 + b; trees.forEach((t, j) => { const k = key(Math.floor(t[0] / cell), Math.floor(t[2] / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(j); });
  const cand = [], PASO = 12, hueco = new Int32Array(cap).fill(-1), donde = new Map(), _e = new THREE.Matrix4();
  const cerca = (p, r) => { cand.length = 0; const a0 = Math.floor(p.x / cell), b0 = Math.floor(p.z / cell), rr = Math.ceil(r / cell); for (let a = -rr; a <= rr; a++) for (let b = -rr; b <= rr; b++) for (const j of grid.get(key(a0 + a, b0 + b)) || []) { const t = trees[j], d = Math.hypot(t[0] - p.x, t[2] - p.z); if (d < r) cand.push([d, j]); } cand.sort((x, y) => x[0] - y[0]); };
  return {
    count: n, trees,
    update(cam, force) {
      const p = cam.position;
      if (sha && (force || !lastS || Math.hypot(p.x - lastS.x, p.z - lastS.z) > 20)) {
        lastS = { x: p.x, z: p.z }; cerca(p, 255); nSom = Math.min(capS, cand.length); nCerca = 0; for (let k = 0; k < nSom; k++) { const j = cand[k][1]; if (cand[k][0] < 95) nCerca = k + 1; imp.getMatrixAt(j, _e); sha.setMatrixAt(k, _e); for (let q = 0; q < 4; q++) aS.array[k * 4 + q] = at[j * 4 + q]; }
        for (const [A, w] of [[sha.instanceMatrix, 16], [aS, 4]]) { A.clearUpdateRanges(); A.addUpdateRange(0, Math.max(1, nSom) * w); A.needsUpdate = true; }
      }
      if (!bm || !force && last && Math.hypot(p.x - last.x, p.z - last.z) < PASO) return; last = { x: p.x, z: p.z }; cerca(p, R0 + PASO + 2);
      let m = 0; for (const q of cand) if (at[q[1] * 4 + 3] < .5) cand[m++] = q; cand.length = m;
      WU.uTreeNear.value = cand.length > cap ? Math.max(0, cand[cap - 1][0] - PASO - 1) : R0; const quiere = new Set(); for (let k = 0; k < Math.min(cap, cand.length); k++) quiere.add(cand[k][1]);
      // cada árbol conserva su hueco mientras siga cerca: sólo se escriben los que entran
      const libres = []; for (let k = 0; k < cap; k++) { if (hueco[k] >= 0 && !quiere.has(hueco[k])) { donde.delete(hueco[k]); hueco[k] = -1; bm.setVisibleAt(k, false); } if (hueco[k] < 0) libres.push(k); }
      for (const j of quiere) { if (donde.has(j)) continue; const t = trees[j], id = bm.userData.ids[t[4] * 2 + t[5]]; if (id < 0) continue; const k = libres.pop(); if (k === undefined) break; hueco[k] = j; donde.set(j, k); _q.setFromAxisAngle(UP, t[7]); _s.set(t[3], t[3] * t.esbelto, t[3]); bm.setGeometryIdAt(k, id); bm.setMatrixAt(k, _m.compose(_p.set(t[0], t[1] - .15, t[2]), _q, _s)); bm.setColorAt(k, t[6]); bm.setVisibleAt(k, true); rec.poner(k, t[0], t[1] + 7 * t[3], t[2], 11 * t[3]); }
      rec.sucio();
    }
  };
}

// ---------------------------------------------------------------- detalle cercano (anillo por índice de pista)
function tuftGeo(dry) { // 7 briznas curvadas
  const P = [], N = [], C = [], I = []; let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 7; k++) {
    const a = rnd() * 6.283, h = .6 + rnd() * .5, w = .05 + rnd() * .03, l = .18 + rnd() * .35, ox = (rnd() - .5) * .5, oz = (rnd() - .5) * .5, ca = Math.cos(a), sa = Math.sin(a), b = P.length / 3;
    const v = (x, y, z, k2) => { P.push(ox + x, y, oz + z); N.push(ca * .3, .95, sa * .3); C.push(...(dry ? [.42 * k2, .35 * k2, .2 * k2] : [.15 * k2, .185 * k2, .075 * k2])); };
    v(-sa * w, 0, ca * w, .45); v(sa * w, 0, -ca * w, .45); v(ca * l * .35 - sa * w * .7, h * .6, sa * l * .35 + ca * w * .7, .9); v(ca * l * .35 + sa * w * .7, h * .6, sa * l * .35 - ca * w * .7, .9); v(ca * l, h, sa * l, 1.25);
    I.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}
export function buildNearDetail(c) {
  const { track, quality, suelo, night, P, vw, pitZone } = c, { N, ds, half } = track;
  const nI = (DESK ? { media: 44, alta: 78, ultra: 110 } : { media: 34, alta: 50, ultra: 80 })[quality], per = { media: 14, alta: 30, ultra: 46 }[quality], perS = Math.round(per * .8), AV = Math.max(4, Math.round(24 / ds)), back = 5 + AV, RING = nI + back + AV;
  const mk = (geo, mat, n, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.name = name; m.castShadow = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let k = 0; k < n; k++) m.setMatrixAt(k, ZERO); track.group.add(m); return m; };
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), dry = suelo === 'desierto' || suelo === 'dunas';
  const gm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); gm.onBeforeCompile = (sh) => { conLuz(sh, { a: .6, f: .9 }); sh.uniforms.uTime = WU.uTime; sh.uniforms.uWet = WU.uWet; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 iw = instanceMatrix[3].xyz; transformed.x += position.y * position.y * .16 * sin(uTime * 2.1 + iw.x * .7 + iw.z * .5);'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1. - .3 * uWet;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); }; gm.customProgramCacheKey = () => 'fuBrizna';
  // memoria intermedia (toda la ventana) → malla (sólo lo visible y aclarado con la distancia): se rehace cada ~24 m, no por fotograma
  const almacen = (n) => { const M = new Float32Array(n * 16), C = new Float32Array(n * 3); return { M, C, setMatrixAt(i, m) { m.toArray(M, i * 16); }, setColorAt(i, c) { c.toArray(C, i * 3); } }; };
  const mallaH = mk(tuftGeo(dry), gm, RING * per * 2, 'mundo_matas'), grass = almacen(RING * per * 2);
  const sg = new THREE.OctahedronGeometry(1, 0); { const a = sg.attributes.position; for (let i = 0; i < a.count; i++) { const h = Math.sin(a.getX(i) * 12.9 + a.getY(i) * 78.2 + a.getZ(i) * 37.7) * .18; a.setXYZ(i, a.getX(i) * (1.15 + h), a.getY(i) * (.62 + h), a.getZ(i) * (.9 + h)); } sg.computeVertexNormals(); }
  const nPied = Math.min(RING, Math.round(70 / ds)), mallaP = mk(sg, new THREE.MeshLambertMaterial({ color: '#ffffff' }), nPied * perS * 2, 'mundo_piedras'), stone = almacen(RING * perS * 2);
  for (const m of [mallaH, mallaP]) { m.setColorAt(0, _c.setRGB(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; }
  const h01 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const li = night ? .8 : 1; let cur = 1e9, sen = 0; const own = new Int32Array(RING).fill(-1);
  const fill = (i, slot) => {
    for (const s of [-1, 1]) {
      const sf = (s > 0 ? track.surfR : track.surfL)[i], V = vw(s)[i], z = pitZone(i, s), b0 = (slot * 2 + (s > 0 ? 1 : 0)), hw = track.halfAt[i], l0 = hw + (track.apron || 0);
      for (let k = 0; k < per; k++) {
        if (suelo === 'desierto' && h01(k * 3.3, i * s) > .22) { grass.setMatrixAt(b0 * per + k, ZERO); continue; }
        const h = h01(i + k * .37, s * 3 + k), f = h01(i * 1.7 + k, 5 + s), id = b0 * per + k; let lat = -1;
        if (!z) { if (sf === 0 && V - .4 > l0) lat = f < .22 ? l0 + h * h * .8 : f < .4 ? V - .25 - h * .7 : f < .7 ? l0 + h * (V - l0) : V + .8 + h * 5; else if (!c.urbano || suelo !== 'ciudad') lat = V + .8 + h * 5.5; }
        if (lat < 0 || Math.abs(lat) < l0 || c.underpass[i] || (lat < V && tipoEn(track, i, s, lat + .01) > 0 && tipoEn(track, i, s, lat + .01) < 4)) {   // ficha: ni una mata sobre asfalto, pintura o grava
          grass.setMatrixAt(id, ZERO); continue; }
        const j = h01(k * 9.1, i), [x, y, zz] = P(i, s * lat, 0), t = track.tan[i], e = (j - .5) * ds; const beyond = lat > V + .5, yy = beyond ? Math.min(y, y) : y; _q.setFromAxisAngle(UP, j * 40); const corto = dry && lat < V, sz = (corto ? .1 : suelo === 'dunas' ? .4 : suelo === 'desierto' ? .16 : .11) + h * (corto ? .12 : dry ? .5 : .11) + (lat > V - 1 ? .12 : 0); _s.set(sz * 1.25, sz, sz * 1.25); grass.setMatrixAt(id, _m.compose(_p.set(x + t.x * e, yy + .01, zz + t.z * e), _q, _s)); const v = (.8 + j * .45) * li; corto ? grass.setColorAt(id, _c.setRGB(v * .5, v * .66, v * .48)) : grass.setColorAt(id, _c.setRGB(v * 1.05, v, v * .9));
      }
      for (let k = 0; k < perS; k++) {
        const h = h01(i * 2.3 + k, s + 11), f = h01(i + 3 * k, 17 + s), id = b0 * perS + k, dark = f < .3; let lat, sz;
        if (sf === 1 && !z) { lat = f < .1 ? l0 - .5 + h * .7 : l0 + h * (V - l0 - .3); sz = .012 + h01(k, i) * .022; const tp = tipoEn(track, i, s, lat); if (f >= .1 && tp >= 0 && tp !== 1) { stone.setMatrixAt(id, ZERO); continue; } } else if (k < perS * .16 && !z) { lat = hw - .25 - h * h * .9; sz = .003 + h01(k, i) * .005; } else { stone.setMatrixAt(id, ZERO); continue; }
        const j = h01(k * 5.3, i), [x, y, zz] = P(i, s * lat, sf === 1 && lat > hw ? .02 : .045), t = track.tan[i], e = (j - .5) * ds; _q.setFromAxisAngle(UP, j * 40); _s.setScalar(sz); stone.setMatrixAt(id, _m.compose(_p.set(x + t.x * e, y + sz * .3, zz + t.z * e), _q, _s)); const v = (sf === 1 ? .35 + j * .35 : .045 + j * .03) * li; stone.setColorAt(id, _c.setRGB(v, v * .92, v * .8)); void dark;
      }
    }
  };
  const dir = new THREE.Vector3();
  return {
    update(cam, force) {
      const nn = track.nearest(cam.position.x, cam.position.z, 3, cam.position.y, 40); if (nn.i < 0) return; cam.getWorldDirection(dir); const fwd = dir.x * track.tan[nn.i].x + dir.z * track.tan[nn.i].z >= 0 ? 1 : -1; let mov = Math.abs(nn.i - cur); mov = Math.min(mov, N - mov); if (!force && fwd === sen && mov < AV) return; cur = nn.i; sen = fwd;
      let nh = 0, np = 0; const HM = mallaH.instanceMatrix.array, HC = mallaH.instanceColor.array, PM = mallaP.instanceMatrix.array, PC = mallaP.instanceColor.array, nV = nI + AV;
      const copia = (S, i, M, C, k) => { if (S.M[i * 16 + 5] < 1e-6) return 0; for (let q = 0; q < 16; q++) M[k * 16 + q] = S.M[i * 16 + q]; for (let q = 0; q < 3; q++) C[k * 3 + q] = S.C[i * 3 + q]; return 1; };
      for (let k = -5; k < nV; k++) {
        const q = nn.i + k * fwd, slot = ((q % RING) + RING) % RING, i = ((q % N) + N) % N, m = Math.max(0, k * ds - 24); if (own[slot] !== i) { own[slot] = i; fill(i, slot); }
        const paso = quality === 'ultra' || m < (DESK ? 22 : 14) ? 1 : m < (DESK ? 50 : 34) ? 2 : DESK || m < 60 ? 4 : 8; for (let e = 0; e < per * 2; e++) if (!((e % per) % paso)) nh += copia(grass, slot * 2 * per + e, HM, HC, nh);
        if (k * ds < 60) for (let e = 0; e < perS * 2 && np < mallaP.instanceMatrix.count; e++) if (m < 12 || !(e % 2)) np += copia(stone, slot * 2 * perS + e, PM, PC, np);
      }
      for (const [M, n] of [[mallaH, nh], [mallaP, np]]) { M.count = n; M.visible = n > 0; for (const [A, w] of [[M.instanceMatrix, 16], [M.instanceColor, 3]]) { A.clearUpdateRanges(); A.addUpdateRange(0, Math.max(1, n) * w); A.needsUpdate = true; } }
    }
  };
}
