// FORMULA ULTIMATE — Sonda de reflejos en marcha (alta/ultra): un cubo pequeño capturado junto al jugador (cielo con sol, asfalto,
// barreras, gradas, árboles, túnel y focos) que se filtra (PMREM) y sustituye al ambiente fijo en la carrocería de los coches.
// Se dibuja UNA cara por fotograma; al completar las seis se filtra y se alterna entre dos destinos (sin tirones ni reservas).
import * as THREE from 'three';

export const PROBE_LAYER = 4;
export function createEnvProbe({ scene, track, env, lamps, quality, night, quieta = false }) {
  if (quality !== 'alta' && quality !== 'ultra' || !track.updateWorld) return null;
  // 256: el mismo tamaño que el ambiente de cielo; con otro, todos los materiales de los coches se recompilaban al salir a pista.
  // Teléfonos: una sola captura, durante la carga. Repetirla cada pocos metros era redibujar el circuito seis veces y filtrar el cubo
  // en un solo fotograma: un tirón cada segundo y medio.
  const S = 256, every = quieta ? Infinity : quality === 'ultra' ? 30 : 45, nuevo = () => new THREE.WebGLCubeRenderTarget(S, { type: THREE.HalfFloatType, generateMipmaps: false }), cc = new THREE.CubeCamera(.3, 9000, null), out = [null, null];
  cc.layers.set(PROBE_LAYER); for (const c of cc.children) c.layers.set(PROBE_LAYER);
  let rt = null, pm = null, face = 6, side = 0, tagged = false, first = true; const last = new THREE.Vector3(1e9, 0, 0), v = new THREE.Vector3(), own = [];
  // tarjetas brillantes en los focos, visibles solo para la sonda: dan los destellos que recorren la carrocería
  if (lamps.length) {
    const g = new THREE.PlaneGeometry(1, 1), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .96, .88).multiplyScalar(night ? 70 : 14), side: THREE.DoubleSide, fog: false }), im = new THREE.InstancedMesh(g, m, lamps.length), o = new THREE.Object3D();
    lamps.forEach((l, i) => { o.position.set(l.x, l.y, l.z); o.lookAt(l.x + l.fx * 10, l.y - 9, l.z + l.fz * 10); o.scale.set(l.big ? 6 : 3.2, l.big ? 2.6 : 1.3, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.frustumCulled = false; im.layers.set(PROBE_LAYER); im.name = 'sonda_focos'; scene.add(im); own.push(im);
  }
  const tag = () => { tagged = true; scene.traverse(x => { if (x.isLight || x === env.sky || /^(mundo_(kit|rotulos|arboles|gente)|pista_(road|kerb|runoff|grass|gravel|ground|horizonte|struct|lamp|agua))$/.test(x.name)) x.layers.enable(PROBE_LAYER); }); };
  return {
    // p: jugador · vel: velocidad (m/s) para capturar algo por delante
    render(renderer, p, dir, speed) {
      if (!tagged) tag();
      const now = first ? 6 : 1; if (face >= 6) { if (!first && last.distanceTo(p) < every) return; last.copy(p); face = 0; cc.position.copy(p).addScaledVector(dir, Math.min(14, speed * .16)); cc.position.y = p.y + 1.15; if (cc.coordinateSystem !== renderer.coordinateSystem) { cc.coordinateSystem = renderer.coordinateSystem; cc.updateCoordinateSystem(); } cc.updateMatrixWorld(true); }
      rt ||= nuevo(); pm ||= new THREE.PMREMGenerator(renderer); const old = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, keep = scene.environment; renderer.shadowMap.autoUpdate = false; v.copy(p);
      scene.userData.sondaTodo = first; for (let k = 0; k < now && face < 6; k++, face++) { renderer.setRenderTarget(rt, face); renderer.clear(); renderer.render(scene, cc.children[face]); } scene.userData.sondaTodo = false;
      if (face >= 6) { side ^= 1; out[side] = pm.fromCubemap(rt.texture, out[side]); scene.environment = out[side].texture; scene.environmentIntensity = 1.05; scene.userData.sondaViva = !quieta; } else scene.environment = keep;
      renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = au; first = false;
      if (quieta && face >= 6) { rt.dispose(); pm.dispose(); rt = pm = null; }      // teléfonos: captura única; el cubo y el filtro no se vuelven a usar
    },
    reset() { first = true; face = 6; },
    dispose() { if (out.some(o => o && scene.environment === o.texture)) scene.environment = null; for (const o of out) if (o) o.dispose(); pm?.dispose(); rt?.dispose(); for (const o of own) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); o.dispose?.(); } }
  };
}
