// FORMULA ULTIMATE — Personas: pilotos, mecánicos e ingenieros con cuerpo humano real (MakeHuman CC0, ver LICENSES/PERSONAS.md),
// mono con pliegues simulados, esqueleto y movimientos propios (tools/blender/people_*.py). Un solo atlas para todos: el color de
// equipo entra por máscara. Si los modelos no cargan, todo devuelve null y quien llama mantiene su versión anterior.
//
//   await preloadPeople()                         carga (una vez) modelos y texturas según la calidad
//   const p = createPerson({ team, cabeza, ropa, uniforme, detalle })   → objeto con p.root (Object3D) o null
//   p.play('andar', { fade, speed, t, once })     p.update(dt)      p.setRopa('gorra')      p.dispose()
//   const d = createDrivers(scene, cars)          pilotos dentro de los coches de carrera: d.update(dt, camera, vistaCockpit)
//
// Ejes: la persona mira a +Z, el suelo es y = 0 y su izquierda es +X. En 'conducir', 'salir', 'victoria' y 'bajar' el origen es el
// del coche (model.body). Los mecánicos trabajan hacia su +Z.
import * as THREE from 'three';
import { loadModel, loadTexture, getModel } from './assets.js';
import { getQuality, soltar } from './textures.js';
import { setStockDriver } from './car.js';
import { preloadMonos, logosMono, zonaMono, altoMono } from './monosReales.js';

const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = v => { v = cl(v); return v * v * (3 - 2 * v); };
export const VEL = { andar: 1.38, correr: 3.5 };          // m/s a los que los pies no patinan
export const N_CARAS = 12;                                // cabezas distintas; las 4 primeras se cargan siempre, el resto cuando hacen falta (preloadCara)
const T = {}; let ready = null, ok = false;
const quality = () => { try { return getQuality(); } catch { return 'alta'; } };

// en Baja y Media se reduce la textura en memoria (el archivo es el mismo)
function shrink(t, size) {
  const im = t?.image; if (!im || im.width <= size) return t;
  const c = document.createElement('canvas'); c.width = size; c.height = Math.round(size * im.height / im.width); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; return soltar(t);
}
export function preloadPeople() {
  return ready ||= (async () => {
    const [m, ...tx] = await Promise.all([loadModel('people'), loadTexture('people_mask.webp', { srgb: false }), loadTexture('people_mask_mec.webp', { srgb: false }), loadTexture('people_n.webp', { srgb: false }), loadTexture('people_orm.webp', { srgb: false })]);
    await preloadMonos();
    if (!m || tx.some(t => !t) || !m.animations?.length) { ready = null; return false; }
    const q = quality(), S = q === 'baja' ? 512 : q === 'media' ? 1024 : 2048;
    tx.forEach(t => { shrink(t, Math.max(S, 1024)); t.anisotropy = q === 'baja' ? 1 : 4; });
    [T.mask, T.mec, T.n, T.orm] = tx; index(m);
    if (!(await Promise.all([0, 1, 2, 3].map(i => cargarCara(i)))).every(Boolean)) { ready = null; return false; }
    return ok = true;
  })();
}
// cada cabeza vive en su archivo. cerca = true trae además el primer plano (poros, arrugas y barba pelo por pelo) para escenas y podio
const CARA = {}, FRENTE = {}; T.cara = {}; T.frente = {};
const cargarCara = i => CARA[i] ||= (async () => {
  const [c, t] = await Promise.all([loadModel('people_cara_' + i), loadTexture(`people_cara_${i}.webp`)]); if (!c || !t) { delete CARA[i]; return false; }
  const q = quality(); shrink(t, q === 'baja' ? 512 : q === 'media' ? 1024 : 2048); t.anisotropy = q === 'baja' ? 1 : 4; T.cara[i] = t; piezas(c); return true;
})();
export async function preloadCara(i, cerca = false) {
  if (!await preloadPeople() || !await cargarCara(i)) return false;
  if (cerca) await (FRENTE[i] ||= loadTexture(`people_frente_${i}.webp`).then(t => { if (t) { t.anisotropy = 4; T.frente[i] = t; } else delete FRENTE[i]; }));
  return true;
}
/** Suelta de la placa los primeros planos al terminar la escena (la imagen queda y vuelve a subir si hace falta). */
export const liberarCaras = () => { for (const i in T.frente) T.frente[i].dispose(); };
export const peopleReady = () => ok;

// ---- índice de piezas: malla → geometría + huesos por nombre (los dos .glb traen el mismo esqueleto)
const PARTS = {}, CLIPS = {}; let RIG = null, ALIAS = null;
const nm = o => o.userData.name || o.name;
// Lista única de huesos para todas las piezas: así una persona entera usa un solo esqueleto (una textura de huesos que subir a la
// placa por fotograma en vez de cinco). La compresión guarda en cada malla su propia escala dentro de las matrices inversas: esa
// parte (D, igual para todos sus huesos) se pasa a la matriz de enlace. Si algo no cuadra, la pieza queda como vino.
const UNI = { bones: [], inv: [] }, YA = new WeakSet();
function unificar(d) {
  const at = d.geo.attributes.skinIndex; if (!at || YA.has(d.geo)) return d; const D = new THREE.Matrix4(), M = new THREE.Matrix4(); let hay = false;
  for (let i = 0; i < d.bones.length; i++) { const u = UNI.bones.indexOf(d.bones[i]); if (u < 0) continue; M.copy(UNI.inv[u]).invert().multiply(d.inv[i]); if (!hay) { D.copy(M); hay = true; } else if (M.elements.some((e, k) => Math.abs(e - D.elements[k]) > 2e-3)) return d; }
  if (!hay && UNI.bones.length) return d; const inv = D.clone().invert(), mapa = d.bones.map((b, i) => { let u = UNI.bones.indexOf(b); if (u < 0) { u = UNI.bones.length; UNI.bones.push(b); UNI.inv.push(d.inv[i].clone().multiply(inv)); } return u; });
  for (let i = 0; i < at.count; i++) at.setXYZW(i, mapa[at.getX(i)], mapa[at.getY(i)], mapa[at.getZ(i)], mapa[at.getW(i)]);
  YA.add(d.geo); at.needsUpdate = true; return { ...d, bones: UNI.bones, inv: UNI.inv, bind: D.multiply(d.bind) };
}
function piezas(src) {
  src.scene.traverse(o => {
    if (o.isSkinnedMesh) PARTS[nm(o)] = unificar({ geo: o.geometry, bones: o.skeleton.bones.map(nm), inv: o.skeleton.boneInverses, bind: o.bindMatrix, dict: o.morphTargetDictionary });
    else if (/^rival_/.test(nm(o))) { o.updateWorldMatrix(true, false); const L = o.isMesh ? [o] : o.children.filter(x => x.isMesh); PARTS[nm(o)] = { list: L.map(x => ({ geo: x.geometry, mat: x.material.name, m: o.matrixWorld.clone() })) }; }
  });
}
function index(m) {
  piezas(m); m.scene.traverse(o => { if (!RIG && o.isBone) RIG = o.parent; }); ALIAS = {}; RIG.traverse(o => { if (o.isBone) ALIAS[o.name] = nm(o); });
  // las pistas apuntan a nombres de nodo del cargador: se traducen al nombre original del hueso con prefijo propio
  for (const a of m.animations) {
    const tr = a.tracks.filter(t => { const h = ALIAS[t.name.split('.')[0]]; return h && !/^eye_/.test(h); }).map(t => { const [n, p] = t.name.split('.'), k = t.clone(); k.name = `h_${ALIAS[n]}.${p}`; return k; });
    CLIPS[a.name] = new THREE.AnimationClip(a.name, a.duration, SUAVE[a.name] ? tr.map(t => suavizar(t, a.duration, SUAVE[a.name])) : tr);
  }
}
// Los movimientos se animaron por poses clave y llegaban con quiebres (parar, arrancar, parar). Se remuestrean y se redondean con una
// campana de tantos segundos; solo los gestos libres: donde la mano toca el volante, el coche o una herramienta queda el original.
const SUAVE = { reposo: .16, brazos_cruzados: .16, trofeo_quieto: .14, trofeo: .09, piloto_espera: .07, pulgar: .07, saludar: .05, abrazo: .06, victoria: .05, champan: .035, festejo: .025 };
function suavizar(t, dur, sg) {
  const w = t.getValueSize(); if (t.times.length < 3 || (w !== 4 && w !== 3)) return t;
  const n = Math.max(8, Math.round(dur * 30)), dt = dur / n, src = t.createInterpolant(), A = []; for (let i = 0; i < n; i++) A.push(Array.from(src.evaluate(i * dt)));      // todos son bucles: el último cuadro es el primero
  const R = Math.ceil(sg * 2.6 / dt), K = []; for (let k = -R; k <= R; k++) K.push(Math.exp(-.5 * (k * dt / sg) ** 2));
  const T = new Float32Array(n + 1), O = new Float32Array((n + 1) * w);
  for (let i = 0; i <= n; i++) {
    const c = A[i % n], o = i * w; T[i] = i * dt; let s = 0;
    for (let k = -R; k <= R; k++) { const v = A[((i + k) % n + n) % n]; let g = K[k + R]; s += g; if (w === 4 && v[0] * c[0] + v[1] * c[1] + v[2] * c[2] + v[3] * c[3] < 0) g = -g; for (let j = 0; j < w; j++) O[o + j] += v[j] * g; }
    if (w === 4) s = Math.hypot(O[o], O[o + 1], O[o + 2], O[o + 3]) || 1; for (let j = 0; j < w; j++) O[o + j] /= s;
  }
  return new t.constructor(t.name, T, O);
}
export const clipDuration = n => CLIPS[n]?.duration || 0;

// ---- materiales
const lum = c => .2126 * c.r + .7152 * c.g + .0722 * c.b;
const U = team => { const c1 = new THREE.Color(team?.c1 || '#c8c8c8'), c2 = new THREE.Color(team?.c2 || '#222222'); return { c1: { value: c1 }, c2: { value: c2 }, ink: { value: new THREE.Color(lum(c1) > .38 ? 0x0b0d10 : 0xe9e9e4) } }; };
const HDR = 'uniform vec3 c1, c2, ink; uniform sampler2D uLogos; uniform vec4 uZona; uniform vec2 uAlto;', LOGO = ' { vec2 lu = (vMapUv - uZona.xy) * uZona.zw; vec4 lg = texture2D(uLogos, vec2(lu.x, uAlto.x + lu.y * uAlto.y)); if (lu.x > .002 && lu.x < .998 && lu.y > .002 && lu.y < .998) diffuseColor.rgb = diffuseColor.rgb * (1. - lg.a) + lg.rgb; }', MIX = 'vec3 kk = texture2D(map, vMapUv).rgb; diffuseColor.rgb = mix(mix(mix(vec3(.016,.017,.020), c1, kk.r), c2, kk.g), ink, kk.b);';
export function equipoMaterial(team, { mec = false, inst = false, casco = false } = {}) {
  const low = quality() === 'baja', m = new THREE.MeshStandardMaterial({ map: mec ? T.mec : T.mask, roughness: 1, metalness: 0, roughnessMap: T.orm, aoMap: T.orm, envMapIntensity: casco ? 1.25 : .9 });
  if (!low || !inst) { m.normalMap = T.n; m.normalScale.set(1.25, -1.25); }
  const u = m.userData.u = U(team); if (casco) { const k = u.c1.value.clone(); u.c1.value.copy(u.c2.value); u.c2.value.copy(k); u.ink.value.set(lum(u.c1.value) > .38 ? 0x0b0d10 : 0xe9e9e4); }
  if (!inst) { m.userData.mec = mec; u.uLogos = { value: logosMono(team, mec) }; u.uZona = { value: zonaMono(casco) }; u.uAlto = { value: altoMono(casco) }; }
  m.onBeforeCompile = s => {
    if (inst) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iA, iB, iK; varying vec3 c1, c2, ink;').replace('#include <begin_vertex>', '#include <begin_vertex>\nc1 = iA; c2 = iB; ink = iK;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 c1, c2, ink;');
    } else { Object.assign(s.uniforms, u); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HDR); }
    // aoMap con el mismo UV que el color; la tela lleva un velo de fibra en los bordes para que no parezca plástico
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', MIX + (inst ? '' : LOGO)).replace('#include <opaque_fragment>', (casco ? '' : 'float fz = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 4.); outgoingLight += diffuseColor.rgb * fz * reflectedLight.indirectDiffuse * .55;\n') + '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'fuEquipo' + (inst ? 'I' : '') + (casco ? 'C' : ''); return m;
}
export function pintarEquipo(m, team, casco = false) { const u = U(team), k = m.userData.u; if (casco) { k.c1.value.copy(u.c2.value); k.c2.value.copy(u.c1.value); k.ink.value.set(lum(u.c2.value) > .38 ? 0x0b0d10 : 0xe9e9e4); } else for (const n in u) k[n].value.copy(u[n].value); if (k.uLogos) k.uLogos.value = logosMono(team, m.userData.mec); }
const FACE = {};
// piel: brillo húmedo en ojos y dientes, y un paso de luz rojizo en la penumbra (la piel nunca cae a gris)
// 'f' = primer plano: color a 1,6 veces el atlas y relieve (alfa) de poros, arrugas, labios y barba, con las normales calculadas en pantalla
const BUMP = `uniform sampler2D uFrente; vec2 fuF() { return (vMapUv * 2048. - vec2(330., 440.)) / vec2(640., 960.); } float fuW(vec2 f) { vec2 e = min(f, 1. - f); return smoothstep(0., .06, min(e.x, e.y)); }
// en milímetros y con salida segura: en el contorno de la cara el triángulo se ve de canto (D = 0) y normalizar un vector nulo daba píxeles inválidos en el iPhone
vec3 fuPiel(vec3 N, float cara, float w) { vec2 f = fuF(), dx = dFdx(f), dy = dFdy(f); float h = texture2D(uFrente, f).a, k = 2.1 * w; vec2 d = vec2(texture2D(uFrente, f + dx).a - h, texture2D(uFrente, f + dy).a - h) * k;
  vec3 P = -vViewPosition * 1e3, X = dFdx(P), Y = dFdy(P), R1 = cross(Y, N), R2 = cross(N, X); float D = dot(X, R1) * cara; vec3 g = abs(D) * N - sign(D) * (d.x * R1 + d.y * R2); float q = dot(g, g); return q > 1e-9 && q < 1e18 ? g * inversesqrt(q) : N; }`;
function faceMaterial(i, f = false) {
  f = f && !!T.frente[i]; const id = i + (f ? 'f' : ''); if (FACE[id]) return FACE[id];
  const m = FACE[id] = new THREE.MeshStandardMaterial({ map: T.cara[i], color: 0xe9e6e4, alphaTest: .42, roughness: .56, metalness: 0, envMapIntensity: .8, side: THREE.FrontSide }); m.userData.shared = true;
  m.onBeforeCompile = s => {
    if (f) { s.uniforms.uFrente = { value: T.frente[i] }; s.fragmentShader = s.fragmentShader.replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n' + BUMP).replace('#include <map_fragment>', '#include <map_fragment>\nvec2 fF = fuF(); float fW = fuW(fF); if (fW > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(uFrente, fF).rgb, fW);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (fW > 0.) normal = fuPiel(normal, faceDirection, fW);'); }
    s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness; vec2 au = vMapUv * 2048.;
      if (au.x > 1040. && au.x < 1360. && au.y > 1510. && au.y < 1830.) roughnessFactor = .10; else if (au.x > 1680. && au.y > 1040. && au.y < 1380.) roughnessFactor = .28; else if (au.x > 1030.) roughnessFactor = .62; else roughnessFactor = mix(.9, .53, smoothstep(330., 440., au.x));      // el cuero cabelludo rapado no brilla como la frente`)
      .replace('#include <opaque_fragment>', 'if (vMapUv.x < .5) { vec3 dl = reflectedLight.directDiffuse; outgoingLight += diffuseColor.rgb * vec3(.10, .030, .018) * smoothstep(.0, .25, dl.r) * (1. - smoothstep(.25, .9, dl.r)); }\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'fuCara' + (f ? 'F' : ''); return m;
}
const HAIR = {}, VELO = {};
// segunda pasada translúcida: las puntas del pelo, las cejas y las pestañas se deshacen en vez de cortarse a cuchillo
const veloMaterial = (i, cara) => { const id = i + (cara ? 'c' : ''); if (VELO[id]) return VELO[id]; const m = VELO[id] = new THREE.MeshStandardMaterial({ map: T.cara[i], transparent: true, depthWrite: false, alphaTest: .03, roughness: .85, envMapIntensity: .3, side: cara ? THREE.FrontSide : THREE.DoubleSide }); m.userData.shared = true;
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', (cara ? 'vec2 vv = vMapUv * 2048.; if (vv.x < 1366. || vv.y < 1506.) discard;\n' : '') + '#include <map_fragment>').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= .25; reflectedLight.indirectSpecular *= .2;'); }; m.customProgramCacheKey = () => 'fuVelo' + (cara ? 'C' : ''); return m; };
const hairMaterial = i => { if (HAIR[i]) return HAIR[i]; const m = HAIR[i] = new THREE.MeshStandardMaterial({ map: T.cara[i], alphaTest: .5, roughness: .62, metalness: 0, envMapIntensity: .55, side: THREE.DoubleSide }); m.userData.shared = true;
  // el brillo del pelo se tiñe de su color: sin esto el pelo oscuro se veía gris
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nvec3 tp = diffuseColor.rgb / max(.02, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))); reflectedLight.directSpecular *= mix(vec3(.35), tp, .6) * .55; reflectedLight.indirectSpecular *= mix(vec3(.3), tp, .6) * .3;'); }; m.customProgramCacheKey = () => 'fuPelo'; return m; };
let VISOR = null; const visorMaterial = () => { if (!VISOR) { VISOR = new THREE.MeshPhysicalMaterial({ color: 0x0b0e16, metalness: .75, roughness: .07, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.5 }); VISOR.userData.shared = true; } return VISOR; };

// ---- objetos de mano
let PROPS = null;
function props() {
  if (PROPS) return PROPS;
  const std = (c, r, m = 0, o = {}) => { const k = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o }); k.userData.shared = true; return k; };
  const sh = g => { g.userData.shared = true; return g; };
  const lathe = (P, n = 28) => sh(new THREE.LatheGeometry(P.map(p => new THREE.Vector2(...p)), n));
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 170; const g = cv.getContext('2d'); g.fillStyle = '#0b1016'; g.fillRect(0, 0, 256, 170); g.fillStyle = '#e8edf0'; g.font = '700 15px "Titillium Web",Arial'; g.fillText('TELEMETRÍA', 10, 20);
  for (const [c, y, a] of [['#36c26a', 62, 9], ['#e8a13a', 100, 12], ['#5aa9e8', 138, 7]]) { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); for (let x = 10; x < 246; x += 3) g.lineTo(x, y - a * Math.sin(x * .07 + y) - a * .6 * Math.sin(x * .19)); g.stroke(); }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.userData = { shared: true };
  PROPS = {
    bottle: lathe([[0, -.21], [.038, -.21], [.043, -.2], [.043, -.03], [.036, .02], [.018, .07], [.0145, .115], [.017, .118], [.017, .13], [.012, .132]]), label: lathe([[.0436, -.15], [.0436, -.06]]), foil: lathe([[.026, .045], [.0165, .078], [.0165, .117], [.0185, .12], [.0185, .133], [.012, .1335]]),
    glass: std(0x1d5a35, .1, .1, { emissive: 0x04140a }), paper: std(0xefe9dc, .7), gold: std(0xd3a94e, .25, 1), tab: sh(new THREE.BoxGeometry(.265, .185, .009)), black: std(0x101214, .45), scr: sh(new THREE.PlaneGeometry(.24, .16)), scrM: Object.assign(new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), { userData: { shared: true } }),
    gunB: sh(new THREE.CylinderGeometry(.016, .019, .13, 14)), gunH: sh(new THREE.BoxGeometry(.024, .11, .032)), gunC: sh(new THREE.CylinderGeometry(.034, .028, .085, 18)), steel: std(0xb9bec4, .3, .9)
  }; return PROPS;
}
export function makeProp(kind) {
  const P = props(), g = new THREE.Group(), add = (geo, mat, x = 0, y = 0, z = 0, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  if (kind === 'champan') { add(P.bottle, P.glass); add(P.label, P.paper).material.side = THREE.DoubleSide; add(P.foil, P.gold); }
  else if (kind === 'tableta') { add(P.tab, P.black); add(P.scr, P.scrM, 0, 0, .0052); }
  else if (kind === 'pistola') { add(P.gunB, P.steel, 0, .045, .05, Math.PI / 2); add(P.gunH, P.black, 0, -.02, 0, .25); add(P.gunC, P.steel, 0, .115, .005); }
  return g;
}

// ---- persona
let SEED = 7; const rnd = () => (SEED = (SEED * 16807) % 2147483647) / 2147483647;
const Q = new THREE.Quaternion(), QB = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3();
const TOCA = ['spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'neck_01', 'head'], PQ = new THREE.Quaternion(), DQ = new THREE.Quaternion(), DE = new THREE.Euler(), GV = new THREE.Vector3(), HV = new THREE.Vector3();
export function createPerson({ team = null, cabeza = 0, ropa = 'pelo', uniforme = 'piloto', detalle = null, altura = 1, ancho = 1, sombra = true } = {}) {
  if (!ok) return null;
  if (!T.cara[cabeza]) cabeza %= 4;      // esa cabeza no se ha pedido con preloadCara: una de las de siempre
  const q = quality(), hi = (detalle || (q === 'baja' ? 'media' : 'alta')) === 'alta', rig = new THREE.Group(), bones = {}, root = new THREE.Group(); root.add(rig); root.scale.set(altura * ancho, altura, altura * ancho);
  (function cp(src, dst) { for (const c of src.children) if (c.isBone) { const b = new THREE.Bone(); b.name = 'h_' + nm(c); b.position.copy(c.position); b.quaternion.copy(c.quaternion); b.scale.copy(c.scale); bones[nm(c)] = b; dst.add(b); cp(c, b); } })(RIG, rig);
  rig.position.copy(RIG.position); rig.quaternion.copy(RIG.quaternion); rig.scale.copy(RIG.scale);
  // anclas con ejes de la persona (X izquierda, Y arriba, Z delante) para objetos en la mano
  rig.updateMatrixWorld(true); const ancla = b => { const g = new THREE.Group(), q0 = new THREE.Quaternion(); root.scale.set(1, 1, 1); root.updateMatrixWorld(true); b.getWorldQuaternion(q0); g.quaternion.copy(q0.invert()); b.add(g); return g; }, esc = root.scale.clone(), obj = ancla(bones.objeto), mano = ancla(bones.hand_r); root.scale.copy(esc);
  // giros añadidos encima de la animación (mirada, inclinación): base en ejes del hueso y equivalencia con los de la persona
  root.scale.set(1, 1, 1); root.updateMatrixWorld(true); const base = {}; for (const k of ['eye_l', 'eye_r', 'neck_01', 'head']) { const R0 = bones[k].getWorldQuaternion(new THREE.Quaternion()); base[k] = { q: bones[k].quaternion.clone(), R0, I0: R0.clone().invert() }; } root.scale.copy(esc);
  const girar = (k, d) => bones[k].quaternion.copy(base[k].q).multiply(QB.copy(base[k].I0).multiply(d).multiply(base[k].R0));
  const jefe = uniforme === 'jefe', mec = jefe || uniforme === 'mecanico', mats = [equipoMaterial(team, { mec }), equipoMaterial(team, { casco: true })], meshes = {};
  if (jefe) { const u = mats[0].userData.u, c = [team?.c1, team?.c2, team?.c3].filter(Boolean).map(k => new THREE.Color(k)).find(k => lum(k) < .5) || new THREE.Color('#1b2430'); u.c1.value.set('#dcdbd6'); u.c2.value.set('#e6e5e0'); u.ink.value.copy(c); }   // camisa blanca del equipo con vivos del color de la escudería
  // las piezas con los mismos huesos comparten esqueleto: una sola textura de huesos que subir a la placa por persona, no una por pieza
  const esq = [], esqueleto = d => { let e = esq.find(e => e.b === d.bones && e.s.bones.length === d.bones.length); if (!e) esq.push(e = { b: d.bones, s: new THREE.Skeleton(d.bones.map(b => bones[b]), d.inv.slice()) }); return e.s; };
  const part = (n, mat) => {
    const d = PARTS[n]; if (!d) return null;
    const m = new THREE.SkinnedMesh(d.geo, mat); m.name = n; m.bind(esqueleto(d), d.bind); m.castShadow = sombra && !/visera|hans|auricular/.test(n); m.receiveShadow = true; m.frustumCulled = false; rig.add(m);
    if (hi && /^(cara|pelo)_\d+$/.test(n)) { const v = new THREE.SkinnedMesh(d.geo, veloMaterial(cabeza, /^cara/.test(n))); v.bind(m.skeleton, d.bind); v.frustumCulled = false; v.renderOrder = 2; if (m.morphTargetInfluences) v.morphTargetInfluences = m.morphTargetInfluences; m.add(v); }
    return meshes[n] = m;
  };
  const S = hi ? '' : '_m', cara = `cara_${cabeza}${S}`, body = part('traje' + S, mats[0]);
  const p = { root, rig, obj, mano, bones, meshes, body, cabeza, ropa: null, team, dead: false, mood: 0, gaze: null, ojos: { x: 0, y: 0 }, velocidad: 0 };
  p.setRopa = r => {
    p.ropa = r; const on = new Set(['traje' + S]);
    if (r === 'casco' || r === 'casco_cara') ['casco' + S, 'visera', 'balaclava', 'hans'].forEach(k => on.add(k)); if (r !== 'casco') on.add(cara);
    if (r === 'balaclava') { on.add('balaclava'); on.add('hans'); } if (r === 'gorra') on.add('gorra' + S);
    if ((r === 'pelo' || r === 'auricular') && PARTS[`pelo_${cabeza}${S}`]) on.add(`pelo_${cabeza}${S}`); if (r === 'auricular') on.add('auricular');
    for (const k of on) if (!meshes[k]) part(k, /^cara/.test(k) ? faceMaterial(cabeza, hi) : /^pelo/.test(k) ? hairMaterial(cabeza) : k === 'visera' ? visorMaterial() : /^casco/.test(k) ? mats[1] : mats[0]);
    for (const k in meshes) meshes[k].visible = on.has(k); return p;
  };
  p.setRopa(ropa);
  p.setTeam = t => { p.team = t; pintarEquipo(mats[0], t); pintarEquipo(mats[1], t, true); return p; };
  // movimientos con fundido
  const mixer = new THREE.AnimationMixer(rig); let cur = null, vf = 4; const act = new Map(); p.mixer = mixer;
  p.play = (name, { fade = .3, speed = 1, t = 0, once = false, reset = false } = {}) => {
    const c = CLIPS[name]; if (!c) return p; const a = mixer.clipAction(c); if (cur === a && !reset) { a.timeScale = speed; return p; }
    // fundido con arranque y llegada suaves; si llega otro gesto a mitad de camino, parte de la mezcla que haya en ese momento
    const f = act.get(a) || { k: 0 }; if (cur !== a && f.k <= 0 || reset) { a.reset(); a.time = t; } a.enabled = true; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = true; a.timeScale = speed; a.play(); act.set(a, f);
    if (!cur || cur === a || fade <= 0) { for (const [o] of act) if (o !== a) { o.stop(); act.delete(o); } f.k = 1; a.setEffectiveWeight(1); }
    vf = fade > 0 ? 1 / fade : 1e3; cur = a; p.clip = name; return p;
  };
  const pesos = dt => {
    if (act.size < 2) return; let s = 0; for (const [a, f] of act) { f.k = cl(f.k + (a === cur ? vf : -vf) * dt, 0, 1); f.w = f.k * f.k * f.k * (f.k * (f.k * 6 - 15) + 10); if (f.k <= 0 && a !== cur) { a.stop(); act.delete(a); } else s += f.w; }
    for (const [a, f] of act) a.setEffectiveWeight(s > 1e-4 ? f.w / s : a === cur ? 1 : 0);
  };
  p.time = () => cur ? cur.time : 0; p.seek = t => { if (cur) cur.time = t; return p; };
  // ---- vida: lo que un cuerpo hace siempre, por encima del movimiento de base. Se activa con p.vivo = true (planos cercanos)
  //   p.gaze  punto al que mira: gira torso, cuello y cabeza con inercia; los ojos llegan primero
  //   p.habla 0..1 está hablando: acentos con la cabeza y manos que acompañan (solo si los brazos están libres: p.manos)
  //   p.asentir() dice que sí con la cabeza
  p.vivo = false; p.habla = 0; p.manos = 0; p.mirar = 1; const puro = {}; for (const k of TOCA) puro[k] = bones[k].quaternion.clone();
  const cadena = b => { PQ.identity(); for (let o = b.parent; o && o !== root; o = o.parent) PQ.premultiply(o.quaternion); return PQ; };   // orientación del hueso padre en ejes de la persona
  const sumar = (k, x, y, z) => { const b = bones[k]; cadena(b); DQ.setFromEuler(DE.set(x, y, z, 'YXZ')); b.quaternion.premultiply(PQ).premultiply(DQ).premultiply(PQ.invert()); };
  const fHead = new THREE.Vector3(0, 0, 1).applyQuaternion(base.head.R0.clone().invert());
  const res = () => ({ x: 0, v: 0 }), muelle = (r, d, w, dt) => { const n = Math.max(1, Math.ceil(dt / .02)), h = dt / n; for (let i = 0; i < n; i++) { r.v += ((d - r.x) * w * w - 2 * w * r.v) * h; r.x += r.v * h; } return r.x; };
  const gy = res(), gp = res(), ha = res(), si = res(), bi = res(), bd = res(), ai = res(), ad = res(), ca = res(), cb = res(), f0 = rnd() * 60; let vt = f0, beat = 0, oi = 0, od = 0, ox = 0, oz = 0, ti = 0, td = 0, siT = 9;
  p.asentir = () => { siT = 0; return p; };
  const ola = (f, d) => Math.sin(vt * f + d) * .6 + Math.sin(vt * f * 1.63 + d * 2.1) * .4;
  function vida(dt) {
    vt += dt; const h = muelle(ha, p.habla, 5, dt), R = Math.sin(vt * 1.55), D = Math.PI / 180;
    // respiración y peso que va y viene
    sumar('spine_02', (R * .55 + ola(.31, 1) * .7) * D, ola(.23, 3) * 1.6 * D, ola(.27, 5) * .9 * D); sumar('spine_03', (-R * 1.1 + h * 1.2) * D, ola(.37, 2) * 1.2 * D, 0);
    sumar('clavicle_l', 0, 0, (R * .9 + .4) * D); sumar('clavicle_r', 0, 0, -(R * .9 + .4) * D);
    // acentos al hablar: cada tanto cambia la intención de cabeza y manos
    beat -= dt; if (beat < 0) { beat = .55 + rnd() * .95; if (h > .15) { ox = (rnd() - .35) * 8; oz = (rnd() - .5) * 8; const q = rnd(); ti = q < .35 ? .1 : .45 + rnd() * .55; td = q > .65 ? .1 : .45 + rnd() * .55; oi = (rnd() - .5) * 26; od = (rnd() - .5) * 26; } else { ox = (rnd() - .5) * 2.4; oz = (rnd() - .5) * 3.4; ti = td = oi = od = 0; } }
    siT += dt; const nod = siT < .95 ? Math.sin(siT / .95 * Math.PI * 2.5 - .0) * (1 - siT / .95) * 7 : 0;
    const cx = muelle(ca, ox * (.35 + .65 * h), 5, dt), cz = muelle(cb, oz, 3.6, dt);
    // mirada: se mide cuánto falta desde donde mira el movimiento de base y se reparte entre torso, cuello y cabeza
    let Y = 0, X = 0; if (p.gaze && p.mirar > 0) {
      const hb = bones.head; hb.updateWorldMatrix(true, false); GV.copy(p.gaze); root.worldToLocal(GV); HV.setFromMatrixPosition(hb.matrixWorld); root.worldToLocal(HV); GV.sub(HV); HV.copy(fHead).applyQuaternion(DQ.copy(cadena(hb)).multiply(hb.quaternion));
      let a = Math.atan2(GV.x, GV.z) - Math.atan2(HV.x, HV.z); a = Math.atan2(Math.sin(a), Math.cos(a)); const e = -Math.atan2(GV.y, Math.hypot(GV.x, GV.z)) + Math.atan2(HV.y, Math.hypot(HV.x, HV.z)); Y = cl(a * .92, -1.05, 1.05) * p.mirar; X = cl(e * .8, -.42, .42) * p.mirar;
    }
    // el muelle sigue la corrección, con lo que la cabeza arranca y llega con peso
    const y = muelle(gy, Y, 6.5, dt), x = muelle(gp, X, 7, dt);
    sumar('spine_03', x * .08, y * .16, 0); sumar('neck_01', x * .34 + cx * .4 * D, y * .34, cz * .4 * D); sumar('head', x * .58 + (cx * .6 + nod) * D, y * .5, cz * .6 * D);
    // manos: suben delante del cuerpo y marcan las frases
    const m = p.manos * h, L = muelle(bi, ti * m, 5.5, dt), Q_ = muelle(bd, td * m, 5.5, dt), l = muelle(ai, oi * m, 5, dt), r = muelle(ad, od * m, 5, dt);
    if (L > .004 || Q_ > .004) { sumar('upperarm_l', -20 * L * D, 0, 7 * L * D); sumar('lowerarm_l', -76 * L * D, (-24 * L + l * .5) * D, 0); sumar('hand_l', (10 * L + l * .3) * D, l * .5 * D, 26 * L * D); sumar('upperarm_r', -20 * Q_ * D, 0, -7 * Q_ * D); sumar('lowerarm_r', -76 * Q_ * D, (24 * Q_ + r * .5) * D, 0); sumar('hand_r', (10 * Q_ + r * .3) * D, r * .5 * D, -26 * Q_ * D); }
  }
  // parpadeo, gesto y mirada
  let blink = 1 + rnd() * 3, bt = -1, sm = 0, ap = 0, sac = 0; const mt = () => { const m = meshes[cara]; return m?.visible && m.morphTargetInfluences ? m : null; };
  p.boca = 0;
  p.update = dt => {
    for (const k of TOCA) bones[k].quaternion.copy(puro[k]);   // el mezclador no reescribe valores constantes: se parte siempre de la pose limpia
    if (cur && dt >= 0) { pesos(dt); mixer.update(dt); } for (const k of TOCA) puro[k].copy(bones[k].quaternion); base.neck_01.q.copy(bones.neck_01.quaternion);
    if (p.vivo && dt >= 0) vida(Math.min(dt, .1));
    if (p.lean) girar('neck_01', Q.setFromEuler(E.set(0, 0, p.lean)));
    const m = mt(); if (!m) return;
    blink -= dt; if (blink < 0) { blink = 1.6 + rnd() * 3.6; bt = 0; } let b = 0; if (bt >= 0) { bt += dt; b = bt < .07 ? bt / .07 : 1 - (bt - .07) / .13; if (b <= 0) { b = 0; bt = -1; } }
    sm += (p.mood - sm) * Math.min(1, dt * 4); ap += (p.boca - ap) * Math.min(1, dt * 8);
    m.morphTargetInfluences[0] = b; m.morphTargetInfluences[1] = sm; m.morphTargetInfluences[2] = ap;
    sac -= dt; if (sac < 0) { sac = .5 + rnd() * 1.8; p.ojos.x = (rnd() - .5) * .34; p.ojos.y = (rnd() - .5) * .12; }
    let x = p.ojos.x, y = p.ojos.y;
    if (p.gaze) { bones.head.updateWorldMatrix(true, false); V.copy(p.gaze); bones.head.worldToLocal(V); const n = Math.max(.01, V.length()); if (V.z / n > .3) { x = cl(Math.atan2(V.x, V.z), -.5, .5) + x * .1; y = cl(-(V.y - .08) / n, -.3, .3); } }
    Q.setFromEuler(E.set(y, x, 0)); girar('eye_l', Q); girar('eye_r', Q);
  };
  // objetos en la mano: 'champan' y 'tableta' van en el hueso objeto; 'pistola' en la mano derecha
  p.prop = null; p.setProp = k => { if (p.prop) p.prop.removeFromParent(); p.prop = null; if (k) { const o = typeof k === 'string' ? makeProp(k) : k; (k === 'pistola' ? mano : obj).add(o); p.prop = o; } return p; };
  p.dispose = () => { if (p.dead) return; p.dead = true; mixer.stopAllAction(); mixer.uncacheRoot(rig); root.removeFromParent(); for (const k in meshes) meshes[k].skeleton.dispose(); mats.forEach(m => m.dispose()); };
  root.userData.persona = p; return p;
}

// ---- cuadrillas: garaje, parque cerrado y boxes. Cada puesto trae su uniforme, su prenda y su movimiento de reposo
const PUESTOS = {
  piloto: { ropa: 'casco', uniforme: 'piloto', clip: 'piloto_espera' }, cockpit: { ropa: 'auricular', clip: 'inclinado' }, rueda: { ropa: 'casco', uniforme: 'piloto', clip: 'agachado_rueda' },
  tableta: { ropa: 'auricular', clip: 'tableta', prop: 'tableta' }, banco: { ropa: 'gorra', clip: 'teclado' }, brazos: { ropa: 'auricular', clip: 'brazos_cruzados' }, pintura: { ropa: 'gorra', clip: 'pintar', prop: 'pistola' }
};
let turno = 0;
/** Una persona ya vestida y en marcha en su puesto: 'piloto' | 'cockpit' | 'rueda' | 'tableta' | 'banco' | 'brazos' | 'pintura' */
export function createCrew(puesto, team, o = {}) {
  const d = PUESTOS[puesto] || PUESTOS.brazos, i = o.cabeza ?? turno++ % 4, p = createPerson({ team, cabeza: i, ropa: d.ropa, uniforme: d.uniforme || 'mecanico', detalle: 'media', altura: [1, 1.03, .97, 1.01][i], ancho: [1, 1.03, 1, 1.05][i], ...o }); if (!p) return null;
  if (d.prop) p.setProp(d.prop); p.puesto = puesto; p.reposo = d.clip; p.play(d.clip, { fade: 0, t: rnd() * clipDuration(d.clip) }); p.update(0); return p;
}
/** Mueve una persona por el suelo hasta (x,z) andando o corriendo, sin patinar. Llamar cada fotograma; devuelve true al llegar. */
export function caminar(p, x, z, dt, { modo = 'andar', yaw = null, luego = null } = {}) {
  const o = p.root, dx = x - o.position.x, dz = z - o.position.z, d = Math.hypot(dx, dz), v = VEL[modo] * o.scale.y;
  const giro = (a, k) => { let e = a - o.rotation.y; e = Math.atan2(Math.sin(e), Math.cos(e)); o.rotation.y += e * Math.min(1, dt * k); return Math.abs(e); };
  if (d > .03) { const e = giro(Math.atan2(dx, dz), 9); if (e < 1.2) { const s = Math.min(d, v * dt); o.position.x += dx / d * s; o.position.z += dz / d * s; } p.play(modo, { fade: .22 }); return false; }
  if (luego) p.play(luego, { fade: .35 }); return yaw == null || giro(yaw, 7) < .03;
}

// ---- pilotos en los coches de carrera
// Jugador y los más cercanos: persona con esqueleto que gira el volante. Resto: tres mallas instanciadas para toda la parrilla.
export function createDrivers(scene, cars) {
  if (!ok) return null;
  const q = quality(), list = cars.filter(c => c.model?.glb && c.model.body), N = list.length; if (!N) return null;
  const near = q === 'baja' ? 0 : q === 'media' ? 1 : q === 'ultra' ? 3 : 2, RAD = q === 'ultra' ? 26 : 18, grp = new THREE.Group(); grp.name = 'pilotos'; scene.add(grp);
  const player = list.find(c => c.isPlayer), mount = (p, c) => { p.root.userData.persona = true; c.model.body.add(p.root); p.root.position.set(0, 0, 0); p.car = c; p.setTeam(c.team); };
  const pool = []; let hero = null;
  if (player) { hero = createPerson({ team: player.team, cabeza: 0, ropa: 'casco', detalle: q === 'baja' ? 'media' : 'alta', sombra: q !== 'baja' }); hero.play('conducir', { fade: 0 }); mount(hero, player); setStockDriver(player.model, false); hero.body.castShadow = false; }   // el cuerpo va dentro del coche: su sombra no se ve
  // desde fuera solo asoman hombros y casco: cuerpo ligero; en cabina, el completo (brazos y guantes de cerca)
  const lejos = PARTS.traje_m, cerca = PARTS.traje, ligero = hero && lejos && cerca && hero.body.geometry === cerca.geo && lejos.bones.length === cerca.bones.length && lejos.bones.every((b, i) => b === cerca.bones[i]);
  for (let i = 0; i < Math.min(near, N - 1); i++) { const p = createPerson({ team: null, cabeza: i, ropa: 'casco', detalle: 'media', sombra: false }); p.play('conducir', { fade: 0 }); pool.push(p); }
  const inst = [], A = new Float32Array(N * 3), B = new Float32Array(N * 3), K = new Float32Array(N * 3), Am = A.slice(), Bm = B.slice(), Km = K.slice();
  const at = (g, a, b, k) => { g.setAttribute('iA', a); g.setAttribute('iB', b); g.setAttribute('iK', k); };
  const attr = [[A, B, K], [Am, Bm, Km]].map(L => L.map(x => { const t = new THREE.InstancedBufferAttribute(x, 3); t.setUsage(THREE.DynamicDrawUsage); return t; }));
  for (const [n, k] of [['rival_cuerpo', 0], ['rival_casco', 1]]) for (const e of PARTS[n].list) {
    const g = e.geo.clone(); g.userData = {}; at(g, ...attr[k]); const m = new THREE.InstancedMesh(g, e.mat === 'visor' ? visorMaterial() : equipoMaterial(null, { inst: true, casco: k === 1 }), N); m.count = 0; m.frustumCulled = false; m.receiveShadow = q !== 'baja'; m.userData.pre = e.m; m.name = n; grp.add(m); inst.push(m);
  }
  const us = list.map(c => { const u = U(c.team); return [u.c1.value, u.c2.value, u.ink.value, new THREE.Color(lum(u.c2.value) > .38 ? 0x0b0d10 : 0xe9e9e4)]; });
  for (const c of list) if (c !== player) setStockDriver(c.model, false);
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), HIDE = ['casco', 'casco_m', 'visera', 'balaclava', 'hans'];
  const drive = (p, dt) => { const w = p.car.model.steerWheel?.rotation.z || 0; p.seek(1 + cl(w, -2.38, 2.38) / 2.4); const a = p.car.phys, g = cl((a.yawRate || 0) * (a.v || 0) / 40, -1, 1); p.lean = (p.lean || 0) + (-g * .09 - (p.lean || 0)) * Math.min(1, dt * 5); p.update(0); };
  const D = { hero, list, group: grp, stats: { inst: 0, near: 0 } }; let last = null;
  D.update = (dt, camera, cockpit = false) => {
    if (cockpit && player?.model.steerWheel) player.model.steerWheel.rotation.z *= .32;   // en cabina el volante gira menos: los antebrazos no deben tapar la pista
    if (hero && !hero.dead && hero.car === player) { drive(hero, dt); if (last !== cockpit) { last = cockpit; for (const k of HIDE) if (hero.meshes[k]) hero.meshes[k].visible = !cockpit; if (ligero) hero.body.geometry = cockpit ? cerca.geo : lejos.geo; } }
    camera.getWorldPosition(P); let n = 0; const cand = [];
    for (let i = 0; i < N; i++) { const c = list[i]; c._pd = 1e9; if (c === player || c.sinPiloto || !c.model.root.visible || c.garage) continue; const d = c._pd = c.model.root.position.distanceTo(P); if (d < RAD) cand.push(c); }
    cand.sort((a, b) => a._pd - b._pd); cand.length = Math.min(cand.length, pool.length);
    for (const p of pool) if (p.car && !cand.includes(p.car)) { p.root.removeFromParent(); p.car = null; }
    for (const c of cand) if (!pool.some(p => p.car === c)) { const p = pool.find(p => !p.car); if (p) mount(p, c); }
    for (const p of pool) if (p.car) drive(p, dt);
    for (let i = 0; i < N; i++) {
      const c = list[i]; if (c._pd > 1e8 || cand.includes(c) || c.model.lod.getCurrentLevel() >= 2) continue;   // el nivel lejano ya lleva piloto en su malla
      c.model.body.updateWorldMatrix(true, false); for (const m of inst) m.setMatrixAt(n, M.multiplyMatrices(c.model.body.matrixWorld, m.userData.pre));
      const u = us[i]; u[0].toArray(A, n * 3); u[1].toArray(B, n * 3); u[2].toArray(K, n * 3); u[1].toArray(Am, n * 3); u[0].toArray(Bm, n * 3); u[3].toArray(Km, n * 3); n++;
    }
    for (const m of inst) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; } for (const L of attr) for (const t of L) t.needsUpdate = true;
    D.stats.inst = n; D.stats.near = cand.length;
  };
  // saca a una persona del coche para la ceremonia: el coche queda vacío
  D.vaciar = c => { c.sinPiloto = true; if (hero?.car === c) hero.root.visible = false; };
  D.dispose = () => { hero?.dispose(); pool.forEach(p => p.dispose()); for (const m of inst) { m.geometry.dispose(); if (m.material !== VISOR) m.material.dispose(); m.dispose(); } grp.removeFromParent(); };
  return D;
}
