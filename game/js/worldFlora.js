// FORMULA ULTIMATE — Vegetación y detalle cercano.
//  · Bosque: cada árbol es un impostor fotografiado en Blender desde el árbol 3D (con normales de copa) y, cerca de la cámara,
//    el propio árbol 3D (BatchedMesh). El cambio se hace por distancia, sin saltos de tamaño.
//  · Detalle cercano: matas de hierba con briznas 3D, piedras de grava y canicas de goma en un anillo que sigue a la cámara.
import { tipoEn } from './circuitData.js';   // ficha
import * as THREE from 'three';
import { WU, wtex, kitGeo, kitExtra, DESK } from './worldKit.js';

const LIB = 'world_trees', SCALE = [1, 1, 1, 1, 1, 1, 1];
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
        vec3 objectNormal = normalize(vec3(rg.x * position.x * 1.7 + fw.x * .55, (position.y - .42) * 1.5 + .42, rg.y * position.x * 1.7 + fw.y * .55));
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(1.);
        #endif`)
      .replace('#include <begin_vertex>', `${depth ? 'vec2 rg = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0]) + 1e-5);' : ''} vH = position.y; float px = position.x * aTree.z;
        vec3 transformed = vec3(rg.x * px, position.y, rg.y * px);
        ${depth ? '' : 'if (distance(cameraPosition.xz, bC.xz) < uTreeNear) transformed = vec3(0., -1e4, 0.);'}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = aTree.xy + vec2(uv.x, 1. - uv.y) * .25;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; uniform float uWet;')
      .replace('#include <map_fragment>', depth ? '#include <map_fragment>' : '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), diffuseColor.rgb, .72) * vec3(1.02, .98, .95) * 1.02; diffuseColor.rgb *= mix(.62, 1.08, smoothstep(.05, .8, vH)) * (1. - .22 * uWet);')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'fuImp' + (depth ? 1 : 0);
  return mat;
}
function treeMat() {
  const m = new THREE.MeshLambertMaterial({ map: wtex('arboles'), vertexColors: true, alphaTest: .4, side: THREE.DoubleSide, alphaToCoverage: true, emissive: '#8fa07c', emissiveMap: wtex('arboles'), emissiveIntensity: CONTRALUZ.v });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = WU.uWet; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), diffuseColor.rgb, .72) * vec3(1.02, .98, .95) * 1.02 * (1. - .22 * uWet);')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'fuTree';
  return m;
}

// especie de una hoja ancha sin etiqueta: por bosquetes, según el circuito
const def_ = (tall, hoja, x, z) => { const L = hoja.length && Math.sin(x * .021) * Math.cos(z * .017) + Math.sin(x * 3.1 + z * 2.3) * .5 < .75 ? hoja : tall; return L[Math.floor((Math.sin(x * 12.9 + z * 78.2) * .5 + .5) * 9.99) % L.length] ?? 1; };

// la hoja deja pasar luz y recibe el rebote de las de al lado: a contraluz no puede quedar negra (de noche, casi nada)
const CONTRALUZ = { v: .34 };
export function buildForest(c) {
  const { track, tema, quality, night, dusk, suelo, R, P, freeAt, inWater, waterLevel, D, seed, vw, cx, cz, inner, urbano } = c; CONTRALUZ.v = night ? .02 : dusk ? .16 : .25;
  const { N, pts } = track, sp = D.sp, trees = [], baja = quality === 'baja';
  const nT = Math.round({ baja: 1500, media: 3200, alta: 6500, ultra: 9500 }[quality] * Math.min(2, tema.arboles ?? (urbano ? .3 : .6)));
  const add = (x, z, s, k, chk = true) => { if (chk && (inWater(x, z, 6) || !freeAt(x, z, 2.6 * s))) return false; const y = track.heightAt(x, z); if (y < waterLevel + .5 || c.geo && c.geo.orilla(x, z) < 3) return false; trees.push([x, y, z, s, k, R() < .5 ? 0 : 1]); return true; };
  const forest = (x, z) => .5 + .5 * (.55 * Math.sin(x * .0047 + seed) * Math.cos(z * .0041 - seed * .7) + .3 * Math.sin(x * .0113 - z * .0089 + seed * 2.1) + .15 * Math.sin(x * .031 + z * .027 + 1.3));
  const dens = tema.arboles ?? .6, thr = THREE.MathUtils.clamp(.62 - dens * .17, .28, .62), pick = () => sp[Math.floor(R() * sp.length)], tall = sp.filter(k => k !== 5), span = inner + 700;
  if (c.geo) { // arbolado real: pies cartografiados, hileras y masas forestales con su contorno (la cantidad depende de la calidad)
    const L = c.geo.D.arboles, lim = { baja: .3, media: .8, alta: 1, ultra: 1 }[quality] * L.length, con = sp.find(k => k === 4 || k === 0) ?? tall[0], hoja = tall.filter(k => k === 1 || k === 6), pal = sp.includes(3) ? 3 : tall[0], ult = Math.floor(L.length * .45);
    // las dos tandas del archivo van de más a menos visibles: la primera entera antes que la segunda
    const sel = lim <= ult ? L.filter((t, i) => t[4] === 0 && (i * lim / ult) % 1 + lim / ult >= 1) : L.filter((t, i) => t[4] === 0 || ((i - ult) * (lim - ult) / (L.length - ult)) % 1 + (lim - ult) / (L.length - ult) >= 1);
    for (const [x, z, k, s] of sel) { const y = track.heightAt(x, z), e = k === 5 ? 5 : k === 1 ? con : k === 2 ? pal : def_(tall, hoja, x, z); trees.push([x, y, z, s, e, R() < .5 ? 0 : 1]); }
  }
  if (c.geo && dens > .9 && !baja) { // bosques cerrados de verdad (Ardenas, Monza, Suzuka): se espesa alrededor de cada pie cartografiado
    const n0 = trees.length, tope = Math.round(nT * (dens > 1.5 ? 1.5 : 1.15)), vueltas = dens > 1.5 ? 4 : 2; for (let q = 0; q < vueltas && trees.length < tope; q++) for (let j = 0; j < n0 && trees.length < tope; j++) { const t0 = trees[j]; if (t0[4] === 5 || R() > .7) continue; const a = R() * 6.283, r = 5 + R() * 11, x = t0[0] + Math.cos(a) * r, z = t0[2] + Math.sin(a) * r, nn = track.nearest(x, z, 12); if (nn.i >= 0 && nn.d < 26) continue; add(x, z, t0[3] * (.8 + R() * .4), t0[4]); }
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
  if (suelo !== 'ciudad' && dens > .3) for (const [rd, n, sc] of [[inner + 280, baja ? 260 : 520, 1.5], [inner + 900, baja ? 220 : 460, 2.1]]) for (let k = 0; k < n; k++) { const a = (k + R()) / n * 6.283, r = rd * (1 + .06 * Math.sin(a * 5 + seed) + .05 * (R() - .5)); add(cx + Math.cos(a) * r, cz + Math.sin(a) * r, sc * (.8 + R() * .5), tall[Math.floor(R() * tall.length)], false); }

  const n = trees.length, g = new THREE.BufferGeometry(), pg = new THREE.PlaneGeometry(1, 1); pg.translate(0, .5, 0); g.setIndex(pg.index); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, pg.attributes[k]);
  const at = new Float32Array(n * 4), imp = new THREE.InstancedMesh(g, impostorPatch(new THREE.MeshLambertMaterial({ map: wtex('arboles'), alphaTest: .42, alphaToCoverage: quality === 'alta' || quality === 'ultra', emissive: '#8fa07c', emissiveMap: wtex('arboles'), emissiveIntensity: CONTRALUZ.v }), false), n);
  const lado = {}; for (let k = 0; k < 7; k++) for (const v of [0, 1]) lado[k * 2 + v] = kitExtra(treeName(k, v), LIB).lado || 14;
  trees.forEach((t, j) => {
    const cell = t[4] * 2 + t[5], L = lado[cell] * t[3] * SCALE[t[4]]; _m.makeScale(L, L, L); _m.setPosition(t[0], t[1] - .15, t[2]); imp.setMatrixAt(j, _m);
    at[j * 4] = (cell % 4) * .25; at[j * 4 + 1] = (cell >> 2) * .25; at[j * 4 + 2] = R() < .5 ? -1 : 1;
    const nn = night || dusk ? track.nearest(t[0], t[2], 5) : null, li = nn ? (night ? .16 + .8 * Math.exp(-Math.max(0, (nn.i >= 0 ? nn.d : 300) - 14) / 34) : 1) : 1, v = (.84 + R() * .3) * li;
    _c.setRGB(v * (.94 + R() * .14), v, v * (.86 + R() * .14)); imp.setColorAt(j, _c); t.push(_c.clone(), R() * 6.283);
  });
  g.setAttribute('aTree', new THREE.InstancedBufferAttribute(at, 4)); imp.frustumCulled = false; imp.name = 'mundo_arboles'; imp.castShadow = !baja; imp.receiveShadow = false;
  if (!baja) imp.customDepthMaterial = impostorPatch(new THREE.MeshDepthMaterial({ map: wtex('arboles'), alphaTest: .5, depthPacking: THREE.RGBADepthPacking }), true);
  track.group.add(imp);
  void pts;

  // árboles 3D cercanos
  const R0 = (DESK ? { baja: 0, media: 75, alta: 145, ultra: 210 } : { baja: 0, media: 42, alta: 78, ultra: 120 })[quality], cap = (DESK ? { baja: 0, media: 130, alta: 320, ultra: 560 } : { baja: 0, media: 60, alta: 150, ultra: 300 })[quality]; let bm = null, last = null; WU.uTreeNear.value = 0;
  if (R0) {
    const gs = []; let nv = 0, ni = 0; for (let k = 0; k < 7; k++) for (const v of [0, 1]) { const q = kitGeo(treeName(k, v), LIB); gs.push(q); if (q && sp.includes(k) || q && k === 5) { nv += q.attributes.position.count; ni += q.index.count; } }
    bm = new THREE.BatchedMesh(cap, nv, ni, treeMat()); const ids = gs.map((q, j) => q && (sp.includes(j >> 1) || j >> 1 === 5) ? bm.addGeometry(q) : -1); const any = ids.find(x => x >= 0);
    for (let k = 0; k < cap; k++) { bm.addInstance(any); bm.setMatrixAt(k, _m.identity()); bm.setColorAt(k, _c.setRGB(1, 1, 1)); bm.setVisibleAt(k, false); }
    bm.frustumCulled = false; bm.name = 'mundo_arboles3d'; bm.castShadow = false; bm.receiveShadow = true; bm.userData.ids = ids; track.group.add(bm);
  }
  const cell = 60, grid = new Map(), key = (a, b) => a * 100003 + b; trees.forEach((t, j) => { const k = key(Math.floor(t[0] / cell), Math.floor(t[2] / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(j); });
  const cand = [];
  return {
    count: n, trees,
    update(cam, force) {
      if (!bm) return; const p = cam.position; if (!force && last && Math.hypot(p.x - last.x, p.z - last.z) < 6) return; last = { x: p.x, z: p.z }; cand.length = 0;
      const a0 = Math.floor(p.x / cell), b0 = Math.floor(p.z / cell), rr = Math.ceil((R0 + 8) / cell); for (let a = -rr; a <= rr; a++) for (let b = -rr; b <= rr; b++) for (const j of grid.get(key(a0 + a, b0 + b)) || []) { const t = trees[j], d = Math.hypot(t[0] - p.x, t[2] - p.z); if (d < R0 + 8) cand.push([d, j]); }
      cand.sort((x, y) => x[0] - y[0]); WU.uTreeNear.value = cand.length > cap ? Math.max(0, cand[cap - 1][0] - 7) : R0;
      for (let k = 0; k < cap; k++) { const q = cand[k]; if (!q) { bm.setVisibleAt(k, false); continue; } const t = trees[q[1]], id = bm.userData.ids[t[4] * 2 + t[5]]; if (id < 0) { bm.setVisibleAt(k, false); continue; } _q.setFromAxisAngle(UP, t[7]); _s.setScalar(t[3]); bm.setGeometryIdAt(k, id); bm.setMatrixAt(k, _m.compose(_p.set(t[0], t[1] - .15, t[2]), _q, _s)); bm.setColorAt(k, t[6]); bm.setVisibleAt(k, true); }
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
  const nI = (DESK ? { media: 44, alta: 78, ultra: 110 } : { media: 34, alta: 56, ultra: 80 })[quality], per = { media: 14, alta: 30, ultra: 46 }[quality], perS = Math.round(per * .8), back = 5, RING = nI + back;
  const mk = (geo, mat, n, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.name = name; m.castShadow = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let k = 0; k < n; k++) m.setMatrixAt(k, ZERO); track.group.add(m); return m; };
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), dry = suelo === 'desierto' || suelo === 'dunas';
  const gm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); gm.onBeforeCompile = (sh) => { sh.uniforms.uTime = WU.uTime; sh.uniforms.uWet = WU.uWet; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 iw = instanceMatrix[3].xyz; transformed.x += position.y * position.y * .16 * sin(uTime * 2.1 + iw.x * .7 + iw.z * .5);'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1. - .3 * uWet;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); }; gm.customProgramCacheKey = () => 'fuBrizna';
  const grass = mk(tuftGeo(dry), gm, RING * per * 2, 'mundo_matas');
  const sg = new THREE.IcosahedronGeometry(1, 0); { const a = sg.attributes.position; for (let i = 0; i < a.count; i++) { const h = Math.sin(a.getX(i) * 12.9 + a.getY(i) * 78.2 + a.getZ(i) * 37.7) * .18; a.setXYZ(i, a.getX(i) * (1.15 + h), a.getY(i) * (.62 + h), a.getZ(i) * (.9 + h)); } sg.computeVertexNormals(); }
  const stone = mk(sg, new THREE.MeshLambertMaterial({ color: '#ffffff' }), RING * perS * 2, 'mundo_piedras');
  const h01 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const li = night ? .8 : 1; let cur = null; const own = new Int32Array(RING).fill(-1);
  const fill = (i, slot) => {
    for (const s of [-1, 1]) {
      const sf = (s > 0 ? track.surfR : track.surfL)[i], V = vw(s)[i], z = pitZone(i, s), b0 = (slot * 2 + (s > 0 ? 1 : 0)), hw = track.halfAt[i], l0 = hw + (track.apron || 0);
      for (let k = 0; k < per; k++) {
        if (suelo === 'desierto' && h01(k * 3.3, i * s) > .22) { grass.setMatrixAt(b0 * per + k, ZERO); continue; }
        const h = h01(i + k * .37, s * 3 + k), f = h01(i * 1.7 + k, 5 + s), id = b0 * per + k; let lat = -1;
        if (!z) { if (sf === 0 && V - .4 > l0) lat = f < .22 ? l0 + h * h * .8 : f < .4 ? V - .25 - h * .7 : f < .7 ? l0 + h * (V - l0) : V + .8 + h * 5; else if (!c.urbano || suelo !== 'ciudad') lat = V + .8 + h * 5.5; }
        if (lat < 0 || Math.abs(lat) < l0 || c.underpass[i] || (lat < V && tipoEn(track, i, s, lat + .01) > 0 && tipoEn(track, i, s, lat + .01) < 4)) {   // ficha: ni una mata sobre asfalto, pintura o grava
          grass.setMatrixAt(id, ZERO); continue; }
        const j = h01(k * 9.1, i), [x, y, zz] = P(i, s * lat, 0), t = track.tan[i], e = (j - .5) * ds; const beyond = lat > V + .5, yy = beyond ? Math.min(y, y) : y; _q.setFromAxisAngle(UP, j * 40); const sz = (suelo === 'dunas' ? .42 : suelo === 'desierto' ? .16 : .11) + h * (dry ? .5 : .11) + (lat > V - 1 ? .12 : 0); _s.set(sz * 1.25, sz, sz * 1.25); grass.setMatrixAt(id, _m.compose(_p.set(x + t.x * e, yy + .01, zz + t.z * e), _q, _s)); const v = (.8 + j * .45) * li; grass.setColorAt(id, _c.setRGB(v * 1.05, v, v * .9));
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
      const nn = track.nearest(cam.position.x, cam.position.z, 3, cam.position.y, 40); if (nn.i < 0) return; cam.getWorldDirection(dir); const fwd = dir.x * track.tan[nn.i].x + dir.z * track.tan[nn.i].z >= 0 ? 1 : -1, tag = nn.i * fwd + fwd * .5; if (!force && tag === cur) return; cur = tag;
      const a = fwd > 0 ? nn.i - back : nn.i - nI + 1; let ch = false; for (let k = 0; k < RING; k++) { const q = a + k, slot = ((q % RING) + RING) % RING, i = ((q % N) + N) % N; if (own[slot] !== i) { own[slot] = i; fill(i, slot); ch = true; } }
      if (ch) { grass.instanceMatrix.needsUpdate = stone.instanceMatrix.needsUpdate = true; if (grass.instanceColor) grass.instanceColor.needsUpdate = true; if (stone.instanceColor) stone.instanceColor.needsUpdate = true; }
    }
  };
}
