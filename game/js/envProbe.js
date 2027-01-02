// FORMULA ULTIMATE — Sonda de reflejos en marcha (alta/ultra): un cubo pequeño capturado junto al jugador (cielo con sol, asfalto,
// barreras, gradas, árboles, túnel y focos) que se filtra (PMREM) y sustituye al ambiente fijo en la carrocería de los coches.
// Se dibuja UNA cara por fotograma; al completar las seis se filtra y se alterna entre dos destinos (sin tirones ni reservas).
import * as THREE from 'three';

export const PROBE_LAYER = 4;
const INTEGRA = 3, INTEGRA_TAM = 16;      // los mismos valores que PMREMGenerator de three (los tres niveles más difusos se integran sobre un cubo de 16)
export function createEnvProbe({ scene, track, env, lamps, quality, night, quieta = false }) {
  if (quality !== 'alta' && quality !== 'ultra' || !track.updateWorld) return null;
  // 256: el mismo tamaño que el ambiente de cielo; con otro, todos los materiales de los coches se recompilaban al salir a pista.
  // Teléfonos: una sola captura, durante la carga. Repetirla cada pocos metros era redibujar el circuito seis veces y filtrar el cubo
  // en un solo fotograma: un tirón cada segundo y medio.
  const S = 256, every = quieta ? Infinity : quality === 'ultra' ? 30 : 45, nuevo = () => new THREE.WebGLCubeRenderTarget(S, { type: THREE.HalfFloatType, generateMipmaps: false }), cc = new THREE.CubeCamera(.3, 9000, null), out = [null, null];
  cc.layers.set(PROBE_LAYER); for (const c of cc.children) c.layers.set(PROBE_LAYER);
  let rt = null, pm = null, filtro = null, face = 6, side = 0, tagged = false, first = true; const last = new THREE.Vector3(1e9, 0, 0), v = new THREE.Vector3(), own = [];
  // tarjetas brillantes en los focos, visibles solo para la sonda: dan los destellos que recorren la carrocería
  if (lamps.length) {
    const g = new THREE.PlaneGeometry(1, 1), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .96, .88).multiplyScalar(night ? 70 : 14), side: THREE.DoubleSide, fog: false }), im = new THREE.InstancedMesh(g, m, lamps.length), o = new THREE.Object3D();
    lamps.forEach((l, i) => { o.position.set(l.x, l.y, l.z); o.lookAt(l.x + l.fx * 10, l.y - 9, l.z + l.fz * 10); o.scale.set(l.big ? 6 : 3.2, l.big ? 2.6 : 1.3, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.frustumCulled = false; im.layers.set(PROBE_LAYER); im.name = 'sonda_focos'; scene.add(im); own.push(im);
  }
  // Filtrar el reflejo cuesta 256 lecturas por píxel desde three r188 (antes 20): hecho de una vez era un tirón cada 30 m, o sea varios por
  // segundo en recta. En marcha va con 96 y un nivel por
  // fotograma, en el destino que no se está viendo; el nivel nítido (tres cuartos de los píxeles) no lleva desenfoque: se copia.
  const M = 96, porNiveles = () => { if (typeof pm._getSourceTarget !== 'function' || !pm._cubeMapGenerator || !pm._ggxMaterial || !out[side ^ 1]) return null; const g = pm._ggxMaterial; if (!g.userData.rapido) { const fs = g.fragmentShader.replace(/#define GGX_SAMPLES \d+u/, `#define GGX_SAMPLES ${M}u`); if (fs === g.fragmentShader) return null; g.fragmentShader = fs; g.needsUpdate = true; g.userData.rapido = true; } return { lod: -1, d: out[side ^ 1], max: out[side ^ 1].texture.mipmaps.length - 1 }; };
  const nivel = () => { const { d, max } = filtro, k = filtro.lod++, C = pm._cubeMapGenerator; if (k < 0) { pm._setSize(S); C.fromTexture(rt.texture, pm._getSourceTarget()); return false; }
    if (!k) { C.fromTexture(rt.texture, d); return false; }
    const src = pm._getSourceTarget().texture, ro = THREE.PMREMGenerator.lodToRoughness(k, max), fino = k <= max - INTEGRA, m = fino ? pm._ggxMaterial : pm._integrationMaterial, u = m.uniforms; u.envMap.value = src; u.roughness.value = ro;
    if (fino) u.lodBias.value = ro > 0 ? Math.log2(S) + .5 * Math.log2(6 / (M * Math.pow(ro, 4))) + .5 : 0; else u.sourceLod.value = Math.log2(S / INTEGRA_TAM);
    C.render(d, k, m); return k >= max; };
  const estrena = () => { side ^= 1; scene.environment = out[side].texture; scene.environmentIntensity = night ? 1.2 : 1.08;      // los focos recortan el contorno de la carrocería contra el fondo oscuro
    scene.userData.sondaViva = !quieta; };
  const tag = () => { tagged = true; scene.traverse(x => { if (x.isLight || x === env.sky || /^(mundo_(kit|rotulos|arboles|gente)|pista_(road|kerb|runoff|grass|gravel|ground|horizonte|struct|lamp|agua))$/.test(x.name)) x.layers.enable(PROBE_LAYER); }); };
  return {
    // p: jugador · vel: velocidad (m/s) para capturar algo por delante
    render(renderer, p, dir, speed) {
      if (!tagged) tag();
      if (filtro) { const o = renderer.getRenderTarget(); if (nivel()) { filtro = null; estrena(); } renderer.setRenderTarget(o); return; }
      const now = first ? 6 : 1; if (face >= 6) { if (!first && last.distanceTo(p) < every) return; last.copy(p); face = 0; cc.position.copy(p).addScaledVector(dir, Math.min(14, speed * .16)); cc.position.y = p.y + 1.15; if (cc.coordinateSystem !== renderer.coordinateSystem) { cc.coordinateSystem = renderer.coordinateSystem; cc.updateCoordinateSystem(); } cc.updateMatrixWorld(true); }
      rt ||= nuevo(); pm ||= new THREE.PMREMGenerator(renderer); const old = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, keep = scene.environment; renderer.shadowMap.autoUpdate = false; v.copy(p);
      scene.userData.sondaTodo = first; for (let k = 0; k < now && face < 6; k++, face++) { renderer.setRenderTarget(rt, face); renderer.clear(); renderer.render(scene, cc.children[face]); } scene.userData.sondaTodo = false;
      if (face >= 6) { filtro = first || quieta ? null : porNiveles(); if (filtro) scene.environment = keep; else { out[side ^ 1] = pm.fromCubemap(rt.texture, out[side ^ 1]); estrena(); if (first && !quieta) { out[side ^ 1] = pm.fromCubemap(rt.texture, out[side ^ 1]); filtro = porNiveles(); if (filtro) { while (!nivel()); filtro = null; } } }      // el filtro rápido se compila aquí, durante la carga
       } else scene.environment = keep;
      renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = au; first = false;
      if (quieta && face >= 6) { rt.dispose(); pm.dispose(); rt = pm = null; }      // teléfonos: captura única; el cubo y el filtro no se vuelven a usar
    },
    reset() { first = true; face = 6; filtro = null; },
    dispose() { if (out.some(o => o && scene.environment === o.texture)) scene.environment = null; for (const o of out) if (o) o.dispose(); pm?.dispose(); rt?.dispose(); for (const o of own) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); o.dispose?.(); } }
  };
}
