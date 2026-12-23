// 4 · Arquitectura y gradas: boxes con garajes, muro cortina y marquesina; tribuna con cerchas, chapa grecada,
// asientos moldeados instanciados con paleta contenida; superficies de vidrio, metal, hormigón y pintura.
import * as THREE from 'three';
import { rand, fbm, sstep, merge, box, beam } from '../core.js';
import { terrainMaterial, terrainMesh, Path, ribbon, wallGeo, asphaltMat, paintMat, fenceMat, fenceMeshGeo, fencePostsGeo, concreteMat } from '../terrain.js';
import { grandstand, pitBuilding, concrete, steel, paintedSteel, cladding, glass, metricUV } from '../structures.js';
import { Forest, scatter } from '../trees.js';
import { setupDay, setupLegacyDay, followShadow, applyVeg, V } from './common.js';
import { legacyGround, legacyRoad, legacyStand, legacyPits, legacyTrees } from './legacy.js';
import { createFormulaVehicle } from '/concept-showcase/js/vehicle.js';

const LOOK = {
  silverstone: { label: 'Silverstone · luz nublada', hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sun: [.4, .55, .5], sunI: 2.6, seats: ['#3c4c63', '#4a5a71', '#59687c'], pattern: 'mixed', accent: '#2b6fd6', title: 'SILVERSTONE · THE WING · FORMULA ULTIMATE', roof: '#cfd3d8', steel: '#e1e4e7', mix: { oak: .5, hornbeam: .3, poplar: .2 } },
  monza: { label: 'Monza · mediodía', hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sun: [.25, .75, .35], sunI: 3.4, seats: ['#7c2f2f', '#8d3a38', '#5f6366'], pattern: 'rows', accent: '#c8102e', title: 'AUTODROMO NAZIONALE MONZA · FORMULA ULTIMATE', roof: '#b9bec4', steel: '#8a9198', mix: { plane: .5, oak: .3, hornbeam: .2 } },
  interlagos: { label: 'Interlagos · atardecer', hdr: 'industrial_sunset_02_puresky_1k.hdr', sun: [-.6, .22, .4], sunI: 2.8, sunCol: '#ffc58f', seats: ['#2f5a46', '#3c6a55', '#c9a640'], pattern: 'blocks', accent: '#f2c94c', title: 'AUTÓDROMO JOSÉ CARLOS PACE · FORMULA ULTIMATE', roof: '#c9cdd2', steel: '#d0d3d6', mix: { eucalyptus: .4, plane: .4, palm: .2 } }
};
export const circuits = Object.entries(LOOK).map(([id, l]) => ({ id, label: l.label }));
export const features = [
  { id: 'seats3d', label: 'Asientos 3D instanciados', cost: 2, on: true, note: '≈24 triángulos × miles de asientos' },
  { id: 'clearcoat', label: 'Vidrio con capa reflectante', cost: 1, on: true, note: 'Clearcoat + IBL en muros cortina' },
  { id: 'car', label: 'Coche en el pit lane', cost: 2, on: true, note: 'Modelo del showcase Wave 1 (escala)' }
];

export async function build(id, variant, quality) {
  const L = LOOK[id], after = variant === 'after', ultra = quality === 'ultra';
  const scene = new THREE.Scene();
  const W = 14;
  const path = new Path([V(-500, 0, 0), V(-100, 0, 0), V(260, 0, 0), V(420, 0, -40), V(500, 0, -160)], { step: 2 });
  const S0 = 200; // centro del conjunto
  const ground = (x, z) => fbm(x * .004, z * .004, 3) * 4 * sstep(150, 400, Math.abs(z)) - .1;
  const heightAt = (x, z) => ground(x, z) * sstep(W / 2 + 60, W / 2 + 120, path.nearest(x, z).d);
  const items = scatter({ area: [-700, -500, 700, 500], count: ultra ? 1500 : 1000, mix: L.mix, seed: 41, avoid: (x, z) => { const n = path.nearest(x, z); return n.d < 95; }, height: heightAt, groups: .85 });
  let car = null;
  const place = (o, s, lat) => { const f = path.at(s); o.position.copy(f.p).addScaledVector(f.lat, lat); const t = f.lat.clone().multiplyScalar(-Math.sign(lat)); o.rotation.y = Math.atan2(-t.x, -t.z); scene.add(o); return o; };
  let stand = null, stand2 = null, pits = null;
  if (after) {
    await setupDay(scene, { hdr: L.hdr, sunDir: L.sun, sunI: L.sunI, sunCol: L.sunCol || '#fff1dc', fog: ['#c8d2dc', .0009], shadowSize: ultra ? 120 : 90, shadowRes: ultra ? 4096 : 2048, envI: id === 'interlagos' ? .9 : .8 });
    scene.add(terrainMesh({ w: 1600, d: 1200, nx: 200, nz: 160, height: heightAt, material: terrainMaterial({ grassCol: id === 'interlagos' ? '#5e7234' : '#55703a', macro: .25 }), splat: () => [1, 0, 0, 0] }));
    const road = new THREE.Mesh(ribbon(path, -W / 2, W / 2, { across: 6, dy0: .03, dy1: .03 }), asphaltMat(1)); road.receiveShadow = true; scene.add(road);
    for (const s of [-1, 1]) scene.add(new THREE.Mesh(ribbon(path, s * (W / 2 - .45), s * (W / 2 - .2), { dy0: .04, dy1: .04 }), paintMat()));
    // pit lane (asfalto más claro), línea blanca de pit, aparcamientos pintados y explanada de hormigón tras los boxes
    const pl = new THREE.Mesh(ribbon(path, -(W / 2 + 3), -(W / 2 + 24), { across: 3, dy0: .04, dy1: .04, s0: 40, s1: 360 }), asphaltMat(1.25, 6)); pl.receiveShadow = true; scene.add(pl);
    scene.add(new THREE.Mesh(ribbon(path, -(W / 2 + 14.6), -(W / 2 + 14.9), { dy0: .06, dy1: .06, s0: 40, s1: 360 }), paintMat()));
    const boxLines = [];
    for (let s = 60; s < 340; s += 10) { const f = path.at(s); const p = f.p.clone().addScaledVector(f.lat, -(W / 2 + 19.5)); boxLines.push(box(.12, .02, 8.5, p.x, .06, p.z, Math.atan2(f.lat.x, f.lat.z))); }
    scene.add(new THREE.Mesh(merge(boxLines), paintMat('#f2c94c')));
    const pad = new THREE.Mesh(ribbon(path, -(W / 2 + 24), -(W / 2 + 70), { across: 2, dy0: .05, dy1: .05, s0: 40, s1: 360 }), concreteMat(.9, 4)); pad.receiveShadow = true; scene.add(pad);
    // muro de boxes con valla + gantries de equipo
    const pw = new THREE.Mesh(wallGeo(path, -(W / 2 + 2.4), 1.1, { thick: .7, s0: 30, s1: 370, sv: 3 }), concrete(1)); pw.castShadow = true; pw.receiveShadow = true; scene.add(pw);
    scene.add(new THREE.Mesh(fenceMeshGeo(path, -(W / 2 + 2.4), 3, { dy0: 1.1, dy1: 1.1, s0: 30, s1: 370 }), fenceMat()));
    const gant = [];
    for (let s = 70; s < 340; s += 28) {
      const f = path.at(s), p = f.p.clone().addScaledVector(f.lat, -(W / 2 + 4.2)), yaw = Math.atan2(f.tan.x, f.tan.z);
      gant.push(metricUV(box(6, .25, 2.2, p.x, 2.2, p.z, yaw), 1.5), metricUV(box(6, 1.2, .2, p.x, 3.4, p.z - 0, yaw), 1.5), box(.12, 2.1, .12, p.x, 1.05, p.z, yaw));
    }
    const gm = new THREE.Mesh(merge(gant), cladding('#2c3036')); gm.castShadow = true; scene.add(gm);
    // edificio de boxes y tribuna principal
    pits = place(pitBuilding({ garages: 16, depth: 20, floors: 2, title: L.title, accent: L.accent, quality }), S0, -(W / 2 + 24.5));
    stand = place(grandstand({ length: 140, rows: 22, roof: 'cantilever', palette: L.seats, pattern: L.pattern, seed: 4, sign: L.title, roofCol: L.roof, steelCol: L.steel, quality }), S0, W / 2 + 10);
    stand2 = place(grandstand({ length: 60, rows: 12, roof: 'none', palette: L.seats, pattern: 'mixed', seed: 7, sign: null, quality }), S0 + 125, W / 2 + 10);
    // pantalla gigante sobre estructura
    const scr = new THREE.Group();
    scr.add(new THREE.Mesh(merge([beam(V(-3, 0, 0), V(-3, 14, 0), .5), beam(V(3, 0, 0), V(3, 14, 0), .5)]), paintedSteel('#3a3f45')));
    const sm = new THREE.Mesh(new THREE.BoxGeometry(12, 7, .6), cladding('#1f2328')); sm.position.y = 15; scr.add(sm);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 6.3), new THREE.MeshStandardMaterial({ color: '#0b0d10', emissive: '#4c6f9e', emissiveIntensity: .5, roughness: .2, metalness: .1 }));
    face.position.set(0, 15, -.31); face.rotation.y = Math.PI; scr.add(face);
    scr.traverse(o => { if (o.isMesh) o.castShadow = true; });
    place(scr, S0 - 110, W / 2 + 22);
    const forest = new Forest(items, quality, { shadows: true });
    scene.add(forest.group); scene.userData.forest = forest;
    try {
      const c = await createFormulaVehicle({});
      car = c.root; const f = path.at(S0 - 14); car.position.copy(f.p).addScaledVector(f.lat, -(W / 2 + 19.5)); car.position.y = .05;
      car.rotation.y = Math.atan2(f.lat.x, f.lat.z) + Math.PI;
      car.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(car);
    } catch (e) { console.warn(e); }
  } else {
    setupLegacyDay(scene, { sunDir: L.sun });
    scene.add(legacyGround({ w: 1600, d: 1200, height: heightAt }));
    scene.add(legacyRoad(path, W));
    const pl = legacyRoad(new Path(path.frames.filter(f => f.s > 40 && f.s < 360).map(f => f.p.clone().addScaledVector(f.lat, -(W / 2 + 13.5)))), 21); scene.add(pl);
    place(legacyPits({ length: 160 }), S0, -(W / 2 + 24.5));
    place(legacyStand({ length: 140, rows: 22, color: L.seats[0] === '#7c2f2f' ? '#c8102e' : '#2c5fa8' }), S0, W / 2 + 10);
    place(legacyStand({ length: 60, rows: 12, color: '#2c5fa8' }), S0 + 125, W / 2 + 10);
    scene.add(legacyTrees(items));
  }
  const P = (s, lat, y) => { const f = path.at(s); const p = f.p.clone().addScaledVector(f.lat, lat); p.y += y; return p; };
  return {
    scene,
    cams: {
      close: { pos: P(S0 - 28, W / 2 + 3, 3.2), target: P(S0 + 2, W / 2 + 20, 9), fov: 55 },
      medium: { pos: P(S0 - 40, -(W / 2 + 12), 1.7), target: P(S0 + 10, -(W / 2 + 26), 6), fov: 55 },
      wide: { pos: P(S0 - 170, 70, 55), target: P(S0 + 20, -10, 4), fov: 50 }
    },
    exposure: id === 'interlagos' ? 1.05 : .95, bloom: { strength: .12, radius: .4, threshold: .95 },
    update(dt, t, camera, target) { followShadow(scene, target); const f = scene.userData.forest; if (f) { applyVeg(scene); f.update(camera); } },
    stats() { const o = {}; if (stand) o['Asientos (2 tribunas)'] = (stand.userData.seatCount + stand2.userData.seatCount); return o; },
    setFeature(k, on) {
      if (!after) return;
      if (k === 'seats3d') [stand, stand2].forEach(s => s.traverse(o => { if (o.isInstancedMesh) o.visible = on; }));
      if (k === 'clearcoat') scene.traverse(o => { if (o.material && o.material.isMeshPhysicalMaterial && o.material.clearcoat !== undefined && !o.material.transparent) { o.material.clearcoat = on ? 1 : 0; o.material.envMapIntensity = on ? 1.6 * .8 : .35; } });
      if (k === 'car' && car) car.visible = on;
    },
    caption: after
      ? `<b>${L.label}.</b> Boxes: garajes con interior iluminado y persianas a distintas alturas, forjados de hormigón, muro cortina reflectante con montantes, voladizo con barandilla de vidrio y marquesina de canto fino. Tribuna: gradas de hormigón, asientos moldeados con paleta contenida (desaturada, con decoloración por sol), pasillos con mamperlán, barandillas, cerchas en voladizo y chapa grecada.`
      : '<b>Antes (juego actual).</b> Grada de cajas de color plano con tarjetas de público y losa de cubierta; boxes con el atlas de fachada del juego.',
    dispose() { scene.userData.forest?.dispose(); }
  };
}
