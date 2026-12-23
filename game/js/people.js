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
const PELO = { 0: 'pelo_0', 2: 'pelo_2', 3: 'pelo_3' };   // la cabeza 1 va rapada
const T = {}; let ready = null, ok = false;
const quality = () => { try { return getQuality(); } catch { return 'alta'; } };

// en Baja y Media se reduce la textura en memoria (el archivo es el mismo)
function shrink(t, size) {
  const im = t?.image; if (!im || im.width <= size) return t;
  const c = document.createElement('canvas'); c.width = size; c.height = Math.round(size * im.height / im.width); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; return soltar(t);
}
export function preloadPeople() {
  return ready ||= (async () => {
    const [m, c, ...tx] = await Promise.all([loadModel('people'), loadModel('people_caras'), loadTexture('people_mask.webp', { srgb: false }), loadTexture('people_mask_mec.webp', { srgb: false }), loadTexture('people_n.webp', { srgb: false }), loadTexture('people_orm.webp', { srgb: false }),
      ...[0, 1, 2, 3].map(i => loadTexture(`people_cara_${i}.webp`))]);
    await preloadMonos();
    if (!m || !c || tx.some(t => !t) || !m.animations?.length) { ready = null; return false; }
    const q = quality(), S = q === 'baja' ? 512 : q === 'media' ? 1024 : 2048;
    tx.forEach((t, i) => { shrink(t, i > 3 ? S : Math.max(S, 1024)); t.anisotropy = q === 'baja' ? 1 : 4; });
    [T.mask, T.mec, T.n, T.orm, ...T.cara] = tx; index(m, c); return ok = true;
  })();
}
export const peopleReady = () => ok;

// ---- índice de piezas: malla → geometría + huesos por nombre (los dos .glb traen el mismo esqueleto)
const PARTS = {}, CLIPS = {}; let RIG = null, ALIAS = null;
const nm = o => o.userData.name || o.name;
function index(m, c) {
  for (const src of [m, c]) src.scene.traverse(o => {
    if (o.isSkinnedMesh) PARTS[nm(o)] = { geo: o.geometry, bones: o.skeleton.bones.map(nm), inv: o.skeleton.boneInverses, bind: o.bindMatrix, dict: o.morphTargetDictionary };
    else if (/^rival_/.test(nm(o))) { o.updateWorldMatrix(true, false); const L = o.isMesh ? [o] : o.children.filter(x => x.isMesh); PARTS[nm(o)] = { list: L.map(x => ({ geo: x.geometry, mat: x.material.name, m: o.matrixWorld.clone() })) }; }
  });
  m.scene.traverse(o => { if (!RIG && o.isBone) RIG = o.parent; }); ALIAS = {}; RIG.traverse(o => { if (o.isBone) ALIAS[o.name] = nm(o); });
  // las pistas apuntan a nombres de nodo del cargador: se traducen al nombre original del hueso con prefijo propio
  for (const a of m.animations) {
    const tr = a.tracks.filter(t => { const h = ALIAS[t.name.split('.')[0]]; return h && !/^eye_/.test(h); }).map(t => { const [n, p] = t.name.split('.'), k = t.clone(); k.name = `h_${ALIAS[n]}.${p}`; return k; });
    CLIPS[a.name] = new THREE.AnimationClip(a.name, a.duration, tr);
  }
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
const FACE = [];
// piel: brillo húmedo en ojos y dientes, y un paso de luz rojizo en la penumbra (la piel nunca cae a gris)
function faceMaterial(i) {
  if (FACE[i]) return FACE[i];
  const m = FACE[i] = new THREE.MeshStandardMaterial({ map: T.cara[i], alphaTest: .42, roughness: .56, metalness: 0, envMapIntensity: .85, side: THREE.FrontSide }); m.userData.shared = true;
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness; vec2 au = vMapUv * 2048.;
      if (au.x > 1040. && au.x < 1360. && au.y > 1510. && au.y < 1830.) roughnessFactor = .10; else if (au.x > 1680. && au.y > 1040. && au.y < 1380.) roughnessFactor = .28; else if (au.x > 1030.) roughnessFactor = .62;`)
      .replace('#include <opaque_fragment>', 'if (vMapUv.x < .5) { vec3 dl = reflectedLight.directDiffuse; outgoingLight += diffuseColor.rgb * vec3(.10, .030, .018) * smoothstep(.0, .25, dl.r) * (1. - smoothstep(.25, .9, dl.r)); }\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'fuCara'; return m;
}
const HAIR = [];
const hairMaterial = i => { if (HAIR[i]) return HAIR[i]; const m = HAIR[i] = new THREE.MeshStandardMaterial({ map: T.cara[i], alphaTest: .35, roughness: .58, metalness: 0, side: THREE.DoubleSide }); m.userData.shared = true; return m; };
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
    glass: std(0x12301c, .12, .1), paper: std(0xefe9dc, .7), gold: std(0xd3a94e, .25, 1), tab: sh(new THREE.BoxGeometry(.265, .185, .009)), black: std(0x101214, .45), scr: sh(new THREE.PlaneGeometry(.24, .16)), scrM: Object.assign(new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), { userData: { shared: true } }),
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
export function createPerson({ team = null, cabeza = 0, ropa = 'pelo', uniforme = 'piloto', detalle = null, altura = 1, ancho = 1, sombra = true } = {}) {
  if (!ok) return null;
  const q = quality(), hi = (detalle || (q === 'baja' ? 'media' : 'alta')) === 'alta', rig = new THREE.Group(), bones = {}, root = new THREE.Group(); root.add(rig); root.scale.set(altura * ancho, altura, altura * ancho);
  (function cp(src, dst) { for (const c of src.children) if (c.isBone) { const b = new THREE.Bone(); b.name = 'h_' + nm(c); b.position.copy(c.position); b.quaternion.copy(c.quaternion); b.scale.copy(c.scale); bones[nm(c)] = b; dst.add(b); cp(c, b); } })(RIG, rig);
  rig.position.copy(RIG.position); rig.quaternion.copy(RIG.quaternion); rig.scale.copy(RIG.scale);
  // anclas con ejes de la persona (X izquierda, Y arriba, Z delante) para objetos en la mano
  rig.updateMatrixWorld(true); const ancla = b => { const g = new THREE.Group(), q0 = new THREE.Quaternion(); root.scale.set(1, 1, 1); root.updateMatrixWorld(true); b.getWorldQuaternion(q0); g.quaternion.copy(q0.invert()); b.add(g); return g; }, esc = root.scale.clone(), obj = ancla(bones.objeto), mano = ancla(bones.hand_r); root.scale.copy(esc);
  // giros añadidos encima de la animación (mirada, inclinación): base en ejes del hueso y equivalencia con los de la persona
  root.scale.set(1, 1, 1); root.updateMatrixWorld(true); const base = {}; for (const k of ['eye_l', 'eye_r', 'neck_01']) { const R0 = bones[k].getWorldQuaternion(new THREE.Quaternion()); base[k] = { q: bones[k].quaternion.clone(), R0, I0: R0.clone().invert() }; } root.scale.copy(esc);
  const girar = (k, d) => bones[k].quaternion.copy(base[k].q).multiply(QB.copy(base[k].I0).multiply(d).multiply(base[k].R0));
  const mec = uniforme === 'mecanico', mats = [equipoMaterial(team, { mec }), equipoMaterial(team, { casco: true })], meshes = {};
  const part = (n, mat) => {
    const d = PARTS[n]; if (!d) return null;
    const m = new THREE.SkinnedMesh(d.geo, mat); m.name = n; m.bind(new THREE.Skeleton(d.bones.map(b => bones[b]), d.inv), d.bind); m.castShadow = sombra && !/visera|hans|auricular/.test(n); m.receiveShadow = true; m.frustumCulled = false; rig.add(m); return meshes[n] = m;
  };
  const S = hi ? '' : '_m', cara = `cara_${cabeza}${S}`, body = part('traje' + S, mats[0]);
  const p = { root, rig, obj, mano, bones, meshes, body, cabeza, ropa: null, team, dead: false, mood: 0, gaze: null, ojos: { x: 0, y: 0 }, velocidad: 0 };
  p.setRopa = r => {
    p.ropa = r; const on = new Set(['traje' + S]);
    if (r === 'casco' || r === 'casco_cara') ['casco' + S, 'visera', 'balaclava', 'hans'].forEach(k => on.add(k)); if (r !== 'casco') on.add(cara);
    if (r === 'balaclava') { on.add('balaclava'); on.add('hans'); } if (r === 'gorra') on.add('gorra' + S);
    if ((r === 'pelo' || r === 'auricular') && PELO[cabeza] != null) on.add(PELO[cabeza] + S); if (r === 'auricular') on.add('auricular');
    for (const k of on) if (!meshes[k]) part(k, /^cara/.test(k) ? faceMaterial(cabeza) : /^pelo/.test(k) ? hairMaterial(cabeza) : k === 'visera' ? visorMaterial() : /^casco/.test(k) ? mats[1] : mats[0]);
    for (const k in meshes) meshes[k].visible = on.has(k); return p;
  };
  p.setRopa(ropa);
  p.setTeam = t => { p.team = t; pintarEquipo(mats[0], t); pintarEquipo(mats[1], t, true); return p; };
  // movimientos con fundido
  const mixer = new THREE.AnimationMixer(rig); let cur = null; p.mixer = mixer;
  p.play = (name, { fade = .3, speed = 1, t = 0, once = false, reset = false } = {}) => {
    const c = CLIPS[name]; if (!c) return p; const a = mixer.clipAction(c); if (cur === a && !reset) { a.timeScale = speed; return p; }
    a.reset(); a.enabled = true; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = true; a.timeScale = speed; a.time = t; a.setEffectiveWeight(1); a.play(); if (cur && cur !== a && fade > 0) a.crossFadeFrom(cur, fade, false); else if (cur && cur !== a) cur.stop(); cur = a; p.clip = name; return p;
  };
  p.time = () => cur ? cur.time : 0; p.seek = t => { if (cur) cur.time = t; return p; };
  // parpadeo, gesto y mirada
  let blink = 1 + rnd() * 3, bt = -1, sm = 0, ap = 0, sac = 0; const mt = () => { const m = meshes[cara]; return m?.visible && m.morphTargetInfluences ? m : null; };
  p.boca = 0;
  p.update = dt => {
    bones.neck_01.quaternion.copy(base.neck_01.q); if (cur && dt >= 0) mixer.update(dt); base.neck_01.q.copy(bones.neck_01.quaternion);   // el mezclador no reescribe valores constantes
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
  const player = list.find(c => c.isPlayer), mount = (p, c) => { c.model.body.add(p.root); p.root.position.set(0, 0, 0); p.car = c; p.setTeam(c.team); };
  const pool = []; let hero = null;
  if (player) { hero = createPerson({ team: player.team, cabeza: 0, ropa: 'casco', detalle: q === 'baja' ? 'media' : 'alta', sombra: q !== 'baja' }); hero.play('conducir', { fade: 0 }); mount(hero, player); setStockDriver(player.model, false); }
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
    if (hero && !hero.dead && hero.car === player) { drive(hero, dt); if (last !== cockpit) { last = cockpit; for (const k of HIDE) if (hero.meshes[k]) hero.meshes[k].visible = !cockpit; } }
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
