// Ajustes de escena que no cambian la imagen y quitan trabajo por fotograma (pensado para teléfonos).
import * as THREE from 'three';
const base = THREE.Object3D.prototype.updateMatrixWorld;
// un grupo oculto (cuadrilla de boxes: casi mil nodos) no necesita recolocar a sus hijos: lo hace en cuanto se muestra
export function dormirOculto(o) { o.updateMatrixWorld = function (f) { if (this.visible) base.call(this, f); }; return o; }
// three.js dibuja en dos pasadas lo transparente de doble cara y, para ello, rehace el material en cada fotograma
// (cadena de claves, basura en memoria y una llamada de más por objeto). Con calcas, vallas y mallas planas no aporta nada.
// Y un material que se reparte entre mallas con y sin sombra recibida cambia de programa en cada una.
export function afinarEscena(scene) {
  const usos = new Map(); let pasadas = 0, sombras = 0;
  scene.traverse(o => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass && !(m.transmission > 0)) { m.forceSinglePass = true; pasadas++; }
      if (!usos.has(m)) usos.set(m, []); usos.get(m).push(o);
    }
  });
  for (const L of usos.values()) { let si = 0; for (const o of L) if (o.receiveShadow) si++; if (si && si < L.length) { for (const o of L) o.receiveShadow = true; sombras++; } }
  return { pasadas, sombras };
}
