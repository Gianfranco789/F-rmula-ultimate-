// FORMULA ULTIMATE — Auto de seguridad en 3D: cupé GT verde con puente de luces ámbar, modelado en Blender mirando fotos
// oficiales del auto de seguridad de la F1 2024-2025 (tools/blender/auto_sc.py y auto_sc_pintura.py).
// La posición la decide sucesos.js (E.sc: s = punto de la pista, lat, v, fase); aquí solo se dibuja.
import * as THREE from 'three';
import { loadModel, loadTexture, getModel } from './assets.js';

let TX = null;
// carga el modelo durante la pantalla de carga, así no hay tirón cuando sale a la pista
export const preloadAutoSC = async (renderer) => { const [, c, m] = await Promise.all([loadModel('auto_sc'), loadTexture('auto_sc_c.webp'), loadTexture('auto_sc_m.webp', { srgb: false })]); for (const t of [c, m]) { t.anisotropy = 4; renderer?.initTexture(t); } TX = { c, m }; };

export function createAutoSeguridad(scene, track) {
  const G = new THREE.Group(); G.name = 'autoSeguridad'; G.visible = false; const nod = getModel('auto_sc')?.nodes; if (!nod || !TX) throw new Error('modelo del auto de seguridad sin cargar');
  const mat = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), emis = (c) => new THREE.MeshBasicMaterial({ color: c });
  const cuerpo = new THREE.MeshStandardMaterial({ map: TX.c, roughnessMap: TX.m, metalnessMap: TX.m, roughness: 1, metalness: 1 });
  cuerpo.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * texture2D(roughnessMap, vRoughnessMapUv).r * 1.15;'); }; cuerpo.customProgramCacheKey = () => 'fuAutoSC';   // faros, luces traseras y cartel
  const amb = [emis('#3a1c00'), emis('#3a1c00')], blanca = emis('#3a2a18');
  const M = { cuerpo, carbono: mat('#101113', .62), lima: mat('#c3e01c', .45), negro: mat('#0e0f11', .5), cromo: mat('#7d8184', .32, .9), ambarA: amb[0], ambarB: amb[1], blanco: blanca, goma: mat('#151515', .9), llanta: mat('#17181a', .4, .5), filo: mat('#d3d6d8', .28, .85), disco: mat('#4b4d50', .5, .6), pinza: mat('#101113', .5) };
  const RUEDA = ['goma', 'llanta', 'filo', 'disco', 'pinza'], geo = (k) => nod['sc__' + k]?.geometry || nod['sc__' + k]?.children?.[0]?.geometry, pieza = (k, padre) => { const o = nod['sc__' + k], m = new THREE.Mesh(geo(k), M[k]); if (o) { m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); } m.castShadow = !m.material.isMeshBasicMaterial; m.receiveShadow = true; padre.add(m); return m; };
  for (const k of Object.keys(M)) if (!RUEDA.includes(k)) pieza(k, G);
  const ruedas = []; for (const z of [1.3525, -1.3525]) for (const x of [-1, 1]) { const eje = new THREE.Group(), giro = new THREE.Group(); eje.position.set(x * .815, .352, z); if (x < 0) eje.rotation.y = Math.PI; for (const k of RUEDA) pieza(k, k === 'pinza' ? eje : giro); eje.add(giro); G.add(eje); giro.userData.s = x; ruedas.push(giro); }
  // sombra de contacto: el auto apoya en el piso aunque esté lejos de la sombra del sol
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const c2 = cv.getContext('2d'); c2.filter = 'blur(7px)'; c2.fillStyle = '#000'; c2.fillRect(13, 13, 38, 102); if (!('filter' in c2) || c2.getImageData(13, 13, 1, 1).data[3] > 250) { c2.clearRect(0, 0, 64, 128); for (let k = 0; k < 12; k++) { c2.fillStyle = 'rgba(0,0,0,.16)'; c2.fillRect(4 + k * 1.4, 4 + k * 1.4, 56 - k * 2.8, 120 - k * 2.8); } }
  const tx = new THREE.CanvasTexture(cv); M.sombra = new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, opacity: .72, polygonOffset: true, polygonOffsetFactor: -3 }); const gs = new THREE.PlaneGeometry(2.7, 5.4).rotateX(-Math.PI / 2), so = new THREE.Mesh(gs, M.sombra); so.position.y = .012; so.renderOrder = 1; G.add(so);
  scene.add(G);
  const N = track.N, V = new THREE.Vector3(), Q = new THREE.Vector3(); let t = 0, sal = 0; const Sd = new THREE.Vector3();
  return {
    group: G,
    update(dt, E, quieto = false, atras = 0) {      // atras: segundos hasta el último paso de física (igual que los demás coches)
      const ver = !!E && (E.fase !== 'fuera' || (sal += dt) < 1.2); if (!E || E.fase !== 'fuera') sal = 0;
      if (G.visible !== ver) G.visible = ver; if (!ver) return; t += dt;
      const v = E.v || 0, lv = E.latV || 0, e = (E.s - v * atras / track.ds + N) % N, lat = E.lat - lv * atras, i = Math.floor(e) % N, j = (i + 1) % N, f = e - Math.floor(e); V.lerpVectors(track.pts[i], track.pts[j], f); Q.copy(track.tan[i]).lerp(track.tan[j], f).normalize();
      Sd.copy(track.side[i]).lerp(track.side[j], f); const bk = track.bank ? track.bank[i] * (1 - f) + track.bank[j] * f : 0; V.addScaledVector(Sd, lat); V.y += bk * lat + .02;
      const k = Math.max(-.4, Math.min(.4, lv / Math.max(5, v)));      // la trompa apunta hacia donde va de verdad
      G.position.copy(V); G.rotation.set(-Math.asin(Math.max(-.3, Math.min(.3, Q.y))), Math.atan2(Q.x + Sd.x * k, Q.z + Sd.z * k), 0, 'YXZ');
      if (!quieto) for (const w of ruedas) w.rotation.x += w.userData.s * E.v * dt / .352;
      // luces ámbar mientras manda; se apagan cuando avisa que entra en boxes, como el real
      const on = !E.entra; amb.forEach((m, k) => m.color.set(on && (t * 3.2 + k * .5) % 1 < .5 ? '#ffa012' : '#3a1c00').multiplyScalar(on ? 2.6 : 1)); blanca.color.set(on && (t * 3.2 + .25) % 1 < .5 ? '#ffe2b8' : '#3a2a18').multiplyScalar(on ? 2.2 : 1);
    },
    dispose() { for (const k in M) M[k].dispose(); gs.dispose(); tx.dispose(); G.removeFromParent(); }
  };
}
