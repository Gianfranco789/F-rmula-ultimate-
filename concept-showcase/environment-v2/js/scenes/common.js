// Utilidades compartidas por las escenas: iluminación de día/noche, sombras que siguen al encuadre, "antes" del juego.
import * as THREE from 'three';
import { loadEnv, ctx } from '../core.js';
import { vegUniforms } from '../trees.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const cam = (p, t, fov = 50) => ({ pos: V(...p), target: V(...t), fov });

// luz solar + cielo HDR (CC0 Poly Haven) + hemisférica; sombras en cascada simple que sigue al objetivo de cámara
export async function setupDay(scene, { hdr = 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sunDir = [.45, .62, .35], sunCol = '#fff1dc', sunI = 3.2,
  hemiSky = '#a9c1e2', hemiGnd = '#5b5642', hemiI = .55, envI = .75, fog = ['#c4d1de', .0011], bgBlur = 0, bgI = 1, shadowSize = 90, shadowRes = 2048 } = {}) {
  const { env, bg } = await loadEnv(hdr);
  // el cielo HDR (sin disco solar) queda muy por debajo del sol directo: sin este factor las caras en sombra salen casi negras
  scene.environment = env; scene.environmentIntensity = envI * 1.6; scene.userData.envBoost = 1.6;
  scene.background = bg; scene.backgroundBlurriness = bgBlur; scene.backgroundIntensity = bgI;
  if (fog) scene.fog = new THREE.FogExp2(fog[0], fog[1]);
  // equilibrio sol/cielo ≈ 4–5:1 en caras en sombra (antes ≈ 13:1 → paredes casi negras)
  sunI *= .85; hemiI *= 2.6;
  const sun = new THREE.DirectionalLight(sunCol, sunI);
  const d = V(...sunDir).normalize();
  sun.userData.dir = d;
  sun.position.copy(d).multiplyScalar(300);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  const sc = sun.shadow.camera; sc.left = -shadowSize; sc.right = shadowSize; sc.top = shadowSize; sc.bottom = -shadowSize; sc.near = 10; sc.far = 800;
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(hemiSky, hemiGnd, hemiI);
  scene.add(hemi);
  // rebote del suelo iluminado: el HDR de cielo puro no tiene hemisferio inferior, así que las caras verticales
  // y las que miran abajo en sombra quedaban casi negras. Solo aporta a normales horizontales y descendentes.
  const bounceCol = new THREE.Color('#8c8470'), bounceI = 1.25;
  const bounce = new THREE.HemisphereLight('#000000', bounceCol, bounceI);
  scene.add(bounce);
  scene.userData.sun = sun;
  scene.userData.veg = { sunDir: d, sunCol: new THREE.Color(sunCol), sunI, hemiSky: new THREE.Color(hemiSky).multiplyScalar(hemiI), hemiGnd: new THREE.Color(hemiGnd).multiplyScalar(hemiI).add(bounceCol.clone().multiplyScalar(bounceI)), env: new THREE.Color(hemiSky).multiplyScalar(envI * .55), fog };
  return sun;
}
// sombra centrada en el objetivo (texel estable)
export function followShadow(scene, target) {
  const sun = scene.userData.sun; if (!sun) return;
  const d = sun.userData.dir, sc = sun.shadow.camera, ts = (sc.right - sc.left) / sun.shadow.mapSize.x;
  const t = target.clone(); t.x = Math.round(t.x / ts) * ts; t.z = Math.round(t.z / ts) * ts;
  sun.target.position.copy(t); sun.position.copy(t).addScaledVector(d, 300);
  sun.target.updateMatrixWorld();
}
// uniformes de vegetación (impostores) a partir de la escena activa
export function applyVeg(scene) {
  const v = scene.userData.veg; if (!v) return;
  vegUniforms.uSunDir.value.copy(v.sunDir); vegUniforms.uSunCol.value.copy(v.sunCol); vegUniforms.uSunI.value = v.sunI;
  vegUniforms.uHemiSky.value.copy(v.hemiSky); vegUniforms.uHemiGnd.value.copy(v.hemiGnd); vegUniforms.uEnvCol.value.copy(v.env);
  if (v.fog) { vegUniforms.uFogCol.value.set(v.fog[0]); vegUniforms.uFogD.value = v.fog[1]; }
  vegUniforms.uTrans.value = v.trans ?? 1;
  vegUniforms.uImpGain.value = v.impGain ?? 1.15;
}

// "ANTES": la configuración de luz del juego actual (env.js 'dia' / 'noche'), sin IBL de alta calidad
export function setupLegacyDay(scene, { sunDir = [.45, .62, .35], fog = ['#b9cadb', .0011], sky = '#9db8d6' } = {}) {
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.FogExp2(fog[0], fog[1]);
  const sun = new THREE.DirectionalLight('#fff0d8', 4.2 * .75);
  const d = V(...sunDir).normalize(); sun.userData.dir = d; sun.position.copy(d).multiplyScalar(300);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36; sc.near = 10; sc.far = 800; // caja de sombra del juego (±36 m)
  sun.shadow.bias = -.0004;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#a9c1e2', '#57533f', .82));
  scene.userData.sun = sun;
  return sun;
}
export function setupLegacyNight(scene, { fog = ['#1d1f2b', .0012], sky = '#10131d' } = {}) {
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.FogExp2(fog[0], fog[1]);
  const moon = new THREE.DirectionalLight('#f6f2ea', 1.9);
  moon.position.set(-120, 260, 80);
  scene.add(moon, new THREE.HemisphereLight('#56607e', '#2a2622', .62 * 1.6));
  scene.userData.exposure = 1.3;
  return moon;
}
