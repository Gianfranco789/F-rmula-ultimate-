// FORMULA ULTIMATE — El taller 3D del menú (showroom.js) se construye la primera vez que se va a ver, no al abrir el juego.
// Mientras no existe se anota lo último que se le pidió (modo, encuadre, coche) y se le aplica al crearlo.
import * as THREE from 'three';
import { createShowroom } from './showroom.js';
import { preloadCars, carsReady } from './car.js';

export function createTaller(opts) {
  let R = null, team = null, avisar; const ult = new Map(), vacia = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), nada = { on: false, x: 0, y: 0, view: '' };
  const ready = new Promise(r => { avisar = r; }), cat = t => t?.cat === 'F2' ? 'F2' : 'F1';
  const ponerCoche = () => { const a = team; if (!a || !R) return; const h = opts.getQuality() !== 'baja'; if (carsReady(cat(a[0]), h)) R.setTeam(...a); else preloadCars([cat(a[0])], h).then(() => { if (team === a) R.setTeam(...a); }); };
  function crear() {
    if (R) return R; R = createShowroom(opts); for (const [k, a] of ult) R[k](...a); ult.clear(); ponerCoche(); R.ready.then(avisar, avisar); return R;
  }
  const o = {
    crear, ready, get listo() { return !!R?.set && (!team || !!R.getModel()); }, get hecho() { return !!R; },
    get scene() { return R ? R.scene : vacia; }, get camera() { return R ? R.camera : cam; }, get drag() { return R ? R.drag : nada; }, get orbit() { return R ? R.orbit : nada; },
    get foco() { return R?.foco || 0; }, get set() { return R?.set || null; }, get shot() { return R?.shot; }, get enEscena() { return !!R?.enEscena; }, get escena() { return crear().escena; },
    setTeam(...a) { team = a; ponerCoche(); }, dropCar() { team = null; R?.dropCar(); }, lighten() { team = null; R?.lighten(); }, applyShadows() { R?.applyShadows(); },
    ponerEscena: e => crear().ponerEscena(e), quitarEscena() { R?.quitarEscena(); }, getModel: () => R?.getModel() || null, update(...a) { R?.update(...a); }
  };
  for (const k of ['setMode', 'showCar', 'setShift', 'setMenuContext', 'snapShot']) o[k] = (...a) => { if (R) R[k](...a); else { ult.delete(k); ult.set(k, a); } };
  for (const k of ['flyTo', 'setView', 'orbitBy', 'zoomBy']) o[k] = (...a) => R?.[k](...a);
  return o;
}
