// 1 · Iluminación nocturna: Sakhir (torres de celosía, luz cálida, desierto oscuro) y Marina Bay (báculos de calle,
// luz fría, ciudad iluminada, reflejos en la bahía). Campo de focos por fragmento + focos reales con sombra en Ultra.
import * as THREE from 'three';
import { rand, fbm, sstep, LampField, nightSky, nightEnv, facadeTex, buildingGeo, merge, box, beam, canvasTex, radialTex } from '../core.js';
import { terrainMaterial, terrainMesh, Path, ribbon, wallGeo, asphaltMat, concreteMat, paintMat, fenceMat, fenceMeshGeo, fencePostsGeo } from '../terrain.js';
import { grandstand, pitBuilding, mastGeo, lampHeads, lensGeo, lightCone, concrete, steel, paintedSteel, cladding, glass, metricUV } from '../structures.js';
import { Forest, scatter } from '../trees.js';
import { waterSurface, waterTime } from '../water.js';
import { setupLegacyNight, applyVeg, V, cam } from './common.js';
import { simLightPool } from '/game/js/textures.js';
import { createFormulaVehicle } from '/concept-showcase/js/vehicle.js';

export const circuits = [{ id: 'sakhir', label: 'Sakhir · Bahréin' }, { id: 'marinabay', label: 'Marina Bay · Singapur' }];
export const features = [
  { id: 'lampfield', label: 'Campo de focos (charcos de luz)', cost: 2, on: true, note: 'Hasta 64 proyectores por fragmento, sin luces de Three' },
  { id: 'spots', label: 'Focos reales con sombra', cost: 3, on: true, note: '2 SpotLight con mapa de sombras (Ultra)' },
  { id: 'cones', label: 'Haces volumétricos', cost: 2, on: true, note: 'Conos aditivos: sobredibujado en pantalla' },
  { id: 'planar', label: 'Reflexión plana del agua', cost: 3, on: true, note: 'Vuelve a dibujar la escena (Marina Bay)' }
];

const LOOK = {
  sakhir: {
    width: 15, lamp: '#ffe2bd', lampI: 1.25, cone: 40, mastH: 26, every: 74, type: 'lattice', exposure: 1.0,
    sky: { zenith: '#04070f', horizon: '#15141c', glow: '#3a2818', glowStr: .5, stars: 1 }, fog: ['#15141c', .0012],
    moon: ['#8ea3c9', .22], hemi: ['#1e2740', '#0c0a08', .32], bloom: { strength: .55, radius: .55, threshold: .82 }
  },
  marinabay: {
    width: 12, lamp: '#eaf2ff', lampI: .72, cone: 56, mastH: 11.5, every: 22, type: 'pole', exposure: .95,
    sky: { zenith: '#070a16', horizon: '#1d1f2e', glow: '#4b2e2a', glowStr: .9, stars: .25 }, fog: ['#1d1f2e', .00105],
    moon: ['#9fb0d4', .12], hemi: ['#29304a', '#120f0d', .28], bloom: { strength: .7, radius: .6, threshold: .8 }
  }
};

function trackPath(id) {
  if (id === 'sakhir') return new Path([V(-520, 0, 0), V(-200, 0, 0), V(120, 0, 0), V(260, 0, -20), V(330, 0, -110), V(345, 0, -240)], { step: 2 });
  return new Path([V(-520, 0, 0), V(-150, 0, 0), V(160, 0, 0), V(260, 0, 22), V(310, 0, 120), V(318, 0, 260)], { step: 2 });
}

export async function build(id, variant, quality) {
  const L = LOOK[id], after = variant === 'after', ultra = quality === 'ultra';
  const scene = new THREE.Scene();
  const path = trackPath(id), W = L.width;
  const field = new LampField(ultra ? 96 : 64);
  const lit = (m) => { if (after) field.patch(m); return m; };
  const r = rand(id.length * 17);
  const pools = []; // posiciones de charco para el "antes"
  const masts = []; // {head, aim, fieldIndex}

  // ------------------------------------------------ cielo, luna, entorno
  const sky = nightSky(L.sky); scene.add(sky);
  // en el reflejo plano (RT a menor resolución) cada estrella ocuparía varios píxeles y el bloom la convertiría en chispa
  const st0 = sky.material.uniforms.st.value;
  scene.userData.preReflect = () => { sky.material.uniforms.st.value = 0; };
  scene.userData.postReflect = () => { sky.material.uniforms.st.value = st0; };
  if (after) {
    scene.environment = nightEnv(id, { sky: L.sky.zenith, horizon: L.sky.horizon, lamps: L.lamp, city: id === 'marinabay' ? 1 : .4, lampN: id === 'marinabay' ? 22 : 12, lampI: 9 });
    scene.environmentIntensity = .55;
    scene.fog = new THREE.FogExp2(...L.fog);
    const moon = new THREE.DirectionalLight(L.moon[0], L.moon[1]);
    moon.position.set(-200, 300, 120); scene.add(moon, new THREE.HemisphereLight(...L.hemi));
    scene.userData.veg = { sunDir: moon.position.clone().normalize(), sunCol: new THREE.Color(L.moon[0]), sunI: L.moon[1], hemiSky: new THREE.Color(L.hemi[0]).multiplyScalar(L.hemi[2]), hemiGnd: new THREE.Color(L.hemi[1]).multiplyScalar(L.hemi[2]), env: new THREE.Color('#121620'), fog: L.fog, trans: 0, impGain: 1 };
  } else {
    setupLegacyNight(scene, { fog: ['#1d1f2b', .0012] });
    scene.userData.veg = { sunDir: V(-.5, .8, .3).normalize(), sunCol: new THREE.Color('#f6f2ea'), sunI: 1.9, hemiSky: new THREE.Color('#56607e'), hemiGnd: new THREE.Color('#2a2622'), env: new THREE.Color(0, 0, 0), fog: ['#1d1f2b', .0012], trans: 0, impGain: 1 };
  }

  // ------------------------------------------------ suelo y pista
  const asph = lit(asphaltMat(id === 'sakhir' ? 1.05 : .95));
  const road = new THREE.Mesh(ribbon(path, -W / 2, W / 2, { across: 6, dy0: .03, dy1: .03 }), asph); road.receiveShadow = true; scene.add(road);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(ribbon(path, s * (W / 2 - .45), s * (W / 2 - .2), { dy0: .04, dy1: .04 }), lit(paintMat('#e6e3dc'))); m.receiveShadow = true; scene.add(m); }
  if (id === 'sakhir') {
    // escapatorias de asfalto (más claras) + desierto
    const ro = lit(asphaltMat(1.35, 8));
    for (const s of [-1, 1]) { const m = new THREE.Mesh(ribbon(path, s * W / 2, s * (W / 2 + 13), { across: 3, dy0: .02, dy1: .02 }), ro); m.receiveShadow = true; scene.add(m); }
    // líneas verdes/rojas de límite de pista pintadas en la escapatoria (rasgo de Sakhir)
    for (const s of [-1, 1]) { const m = new THREE.Mesh(ribbon(path, s * (W / 2 + .1), s * (W / 2 + 1.1), { dy0: .035, dy1: .035 }), lit(paintMat('#2f6b45'))); scene.add(m); }
    const tm = lit(terrainMaterial({ sandCol: '#9c8264', gravCol: '#9d8f7c', dirtCol: '#7a654c', grassCol: '#5d6440', grassScale: 8, gravScale: 3 }));
    const ter = terrainMesh({
      w: 4200, d: 4200, nx: ultra ? 340 : 280, nz: ultra ? 340 : 280, material: tm,
      height: (x, z) => { const n = path.nearest(x, z); return -.08 + sstep(30, 140, n.d) * (fbm(x * .006, z * .006, 4) * 14 - 3); },
      splat: (x, z) => { const n = path.nearest(x, z); return [0, .25 + fbm(x * .05, z * .05, 3) * .4, n.d < 36 ? .8 : .15, 1]; }
    });
    scene.add(ter);
  } else {
    // aceras y plaza de hormigón; muelle sobre la bahía
    const conc = lit(concreteMat(.9, 3));
    for (const s of [-1, 1]) { const m = new THREE.Mesh(ribbon(path, s * W / 2, s * (W / 2 + 24), { across: 2, dy0: .12, dy1: .12, su: 1, sv: 1 }), conc); m.receiveShadow = true; scene.add(m); }
    const curb = lit(concreteMat(1.15, 2));
    for (const s of [-1, 1]) { const m = new THREE.Mesh(wallGeo(path, s * (W / 2 + .12), .12, { thick: .25, sv: 2 }), curb); scene.add(m); }
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(2200, 900), lit(concreteMat(.75, 5)));
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, .08, 470); plaza.receiveShadow = true; scene.add(plaza);
  }
  // muros de hormigón + vallas de seguridad
  const wallM = lit(concrete(.95));
  const barrierLat = id === 'sakhir' ? W / 2 + 14.5 : W / 2 + 1.8;
  const fenceParts = [], posts = [];
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(wallGeo(path, s * barrierLat, 1.05, { thick: .6, sv: 3 }), wallM); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    fenceParts.push(fenceMeshGeo(path, s * barrierLat, id === 'sakhir' ? 3.2 : 4.2, { dy0: 1.05, dy1: 1.05 }));
    posts.push(...fencePostsGeo(path, s * barrierLat, (id === 'sakhir' ? 3.2 : 4.2) + 1.05, { every: 4 }));
  }
  const fm = lit(fenceMat()); const fence = new THREE.Mesh(merge(fenceParts), fm); fence.castShadow = true; scene.add(fence);
  const pm = new THREE.Mesh(merge(posts), lit(steel('#8d949b', .4))); pm.castShadow = true; scene.add(pm);

  // ------------------------------------------------ torres / báculos
  const mastMat = lit(id === 'sakhir' ? steel('#7d838a', .55) : paintedSteel('#5c636b'));
  const headMat = new THREE.MeshStandardMaterial({ color: '#2a2d31', roughness: .5, metalness: .6 });
  const lensMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(L.lamp).multiplyScalar(after ? 14 : 4), fog: false });
  const mastParts = [], heads = [], lenses = [];
  const baseMast = mastGeo(L.type, L.mastH);
  let side = 1;
  for (let s = 30, k = 0; s < path.length - 10; s += L.every * (id === 'sakhir' ? 1 : (.85 + r() * .3)), k++) {
    side = id === 'sakhir' ? (k % 2 ? 1 : -1) : -side;
    for (const sd of (id === 'marinabay' ? [side] : [side])) {
      const f = path.at(s);
      const lat = id === 'sakhir' ? sd * (W / 2 + 19) : sd * (barrierLat + 1.2);
      const base = f.p.clone().addScaledVector(f.lat, lat); base.y = f.p.y;
      const yaw = Math.atan2(sd * f.lat.x, sd * f.lat.z); // brazo / bastidor mirando a la pista
      const o = new THREE.Object3D(); o.position.copy(base); o.rotation.y = yaw; o.updateMatrix();
      const g = baseMast.clone(); g.applyMatrix4(o.matrix); mastParts.push(g);
      const aim = f.p.clone().addScaledVector(f.lat, -sd * (id === 'sakhir' ? 2.5 : 1)).addScaledVector(f.tan, 0);
      // cabezas en coordenadas locales del mástil (giradas con él)
      const hb = new THREE.Object3D(); hb.position.copy(base); hb.rotation.y = yaw; hb.updateMatrixWorld();
      const loc = id === 'sakhir' ? V(0, L.mastH + 1.85, -.5) : V(0, L.mastH - .45, -3.4);
      const head = loc.clone().applyMatrix4(hb.matrixWorld);
      const hg = lampHeads(V(0, 0, 0), L.type, L.mastH, hb.worldToLocal(aim.clone()), id === 'sakhir' ? 6 : 4); hg.applyMatrix4(hb.matrixWorld); heads.push(hg);
      const lg = lensGeo(V(0, 0, 0), L.type, L.mastH, hb.worldToLocal(aim.clone()), id === 'sakhir' ? 6 : 4); lg.applyMatrix4(hb.matrixWorld); lenses.push(lg);
      const dir = aim.clone().sub(head).normalize();
      const fi = field.n;
      field.add(head, dir, L.lamp, L.lampI * (.92 + r() * .16), L.cone);
      masts.push({ head, aim, dir, fi, s });
      pools.push({ p: f.p.clone().addScaledVector(f.lat, -sd * 1.5), s, r: id === 'sakhir' ? 26 : 13 });
    }
  }
  const mastMesh = new THREE.Mesh(merge(mastParts), mastMat); mastMesh.castShadow = true; scene.add(mastMesh);
  scene.add(new THREE.Mesh(merge(heads), lit(headMat)), new THREE.Mesh(merge(lenses), lensMat));

  // ------------------------------------------------ edificios y gradas
  const night = true;
  const place = (obj, s, lat, face = -1) => { // face: -1 = mirar a la pista desde el lado de 'lat'
    const f = path.at(s); obj.position.copy(f.p).addScaledVector(f.lat, lat); obj.position.y = f.p.y;
    const toTrack = f.lat.clone().multiplyScalar(-Math.sign(lat));
    obj.rotation.y = Math.atan2(-toTrack.x, -toTrack.z); // −z local hacia la pista
    scene.add(obj); return obj;
  };
  const litAll = (o) => o.traverse(m => { if (m.material && m.material.isMeshStandardMaterial) lit(m.material); });
  let carRoot = null;
  const stand = grandstand({ length: id === 'sakhir' ? 120 : 70, rows: id === 'sakhir' ? 18 : 14, roof: 'cantilever', seed: 5, night,
    palette: id === 'sakhir' ? ['#8a7058', '#6e6c6a', '#9b8467'] : ['#3d4f66', '#56677c', '#2f3c4d'], pattern: 'mixed', sign: id === 'sakhir' ? 'SAKHIR · FORMULA ULTIMATE' : 'MARINA BAY · FORMULA ULTIMATE', quality });
  litAll(stand);
  const standS = id === 'sakhir' ? 330 : 360, standLat = id === 'sakhir' ? W / 2 + 32 : W / 2 + 8;
  place(stand, standS, standLat);
  // luminarias bajo la cubierta de la grada → entradas del campo
  for (const p of stand.userData.roofLamps || []) { const w = p.clone(); stand.localToWorld(w); field.add(w, V(0, -1, 0), '#fff3e0', .12, 70); }
  if (id === 'sakhir') {
    const pits = pitBuilding({ garages: 12, depth: 18, floors: 2, night, title: 'BAHRAIN INTERNATIONAL CIRCUIT · FORMULA ULTIMATE' });
    litAll(pits); place(pits, 330, -(W / 2 + 34));
    // pit lane + muro de boxes
    const pl = new THREE.Mesh(ribbon(path, -(W / 2 + 15.5), -(W / 2 + 34), { across: 2, dy0: .04, dy1: .04, s0: 230, s1: 450 }), lit(asphaltMat(1.2, 6))); pl.receiveShadow = true; scene.add(pl);
    // torre VIP de Sakhir: bloque de vidrio + cubierta en forma de vela/tienda
    const tower = new THREE.Group();
    const ft = facadeTex(7, { glass: '#1d2a33', lit: .7, warm: .8, style: 'band' });
    const tg = buildingGeo(22, 30, 22);
    const tmat = new THREE.MeshStandardMaterial({ map: ft.map, emissiveMap: ft.emissiveMap, emissive: '#ffffff', emissiveIntensity: 1.4, roughness: .15, metalness: .5 });
    const tb = new THREE.Mesh(tg, lit(tmat)); tb.castShadow = true; tower.add(tb);
    const prof = []; for (let i = 0; i <= 16; i++) { const t = i / 16; prof.push(new THREE.Vector2(.5 + 19 * Math.pow(t, .8), 30 + 7 * Math.sin(t * Math.PI * .5) ** 1.6 - t * t * 2.5)); }
    const tent = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), lit(new THREE.MeshStandardMaterial({ color: '#e9e4da', roughness: .6, side: THREE.DoubleSide, emissive: '#ffd9a8', emissiveIntensity: .05 })));
    tent.castShadow = true; tower.add(tent);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(19.3, .25, 6, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd7a0').multiplyScalar(6) })); ring.rotation.x = Math.PI / 2; ring.position.y = 34.2; tower.add(ring);
    place(tower, 190, -(W / 2 + 70));
    field.add(tower.position.clone().add(V(0, 46, -30)), V(0, -1, .9), '#ffe2bd', .5, 60);
    // palmeras del paddock
    const palms = [];
    for (let i = 0; i < 46; i++) {
      const s = 150 + i * 9 + r() * 4, f = path.at(s), lat = -(W / 2 + 56 + r() * 18), x = f.p.x + f.lat.x * lat, z = f.p.z + f.lat.z * lat;
      palms.push({ species: 'palm', x, z, y: 0, h: 10 + r() * 5, yaw: r() * 6.28, tint: [1, 1, 1] });
    }
    const pf = new Forest(palms, quality, { shadows: after });
    pf.group.traverse(m => { if (m.material && m.material.isMeshStandardMaterial) lit(m.material); });
    scene.add(pf.group); scene.userData.forest = pf;
  } else {
    // ciudad: torres con oficinas iluminadas (lado derecho) y skyline al otro lado de la bahía
    const towers = [];
    for (let i = 0; i < 26; i++) {
      const s = 20 + i * 26 + r() * 10; if (s > path.length - 40) break;
      const f = path.at(s); if (Math.abs(f.tan.z) > .4) continue;
      const lat = W / 2 + 34 + r() * 30, h = 45 + r() * 170, w = 24 + r() * 20, d = 24 + r() * 16;
      const ft = facadeTex(i % 5 + 11, { glass: ['#1b2733', '#22303a', '#2a2e36'][i % 3], lit: .35 + r() * .35, warm: r() < .5 ? .8 : .25, style: i % 3 ? 'grid' : 'band' });
      const mtl = lit(new THREE.MeshStandardMaterial({ map: ft.map, emissiveMap: ft.emissiveMap, emissive: '#ffffff', emissiveIntensity: after ? .8 : .7, roughness: .12, metalness: .55 }));
      const b = new THREE.Mesh(buildingGeo(w, h, d), mtl); b.castShadow = false; b.receiveShadow = true;
      b.position.copy(f.p).addScaledVector(f.lat, lat + d / 2); b.rotation.y = Math.atan2(f.tan.x, f.tan.z) + Math.PI / 2;
      scene.add(b); towers.push(b);
      // podio comercial iluminado
      const pod = new THREE.Mesh(buildingGeo(w + 6, 7, d + 6), lit(new THREE.MeshStandardMaterial({ color: '#d7d2c8', emissive: '#ffcf96', emissiveIntensity: .08, roughness: .8 })));
      pod.position.copy(b.position); pod.rotation.y = b.rotation.y; scene.add(pod);
    }
    // bahía
    const water = waterSurface({ w: 2400, d: 1300, cx: 0, cz: -680, nx: 80, nz: 50, level: -.6, depthAt: () => 8, deep: '#04121a', shallow: '#0a2129', foamW: 0, planar: after, res: ultra ? 1536 : 1024, rough: .08, envI: 1, waveScale: 1.4, maxL: .55 });
    water.setFoam(false);
    scene.add(water.group); scene.userData.water = water;
    // muelle / paseo con barandilla y farolas cálidas
    const prom = new THREE.Mesh(metricUV(box(2400, 1.4, 4, 0, -.6, -W / 2 - 24 - 2), 3), lit(concrete(.8))); scene.add(prom);
    const rail = []; for (let x = -1100; x < 1100; x += 2) rail.push(beam(V(x, .12, -W / 2 - 25.8), V(x, 1.1, -W / 2 - 25.8), .05)); rail.push(beam(V(-1100, 1.1, -W / 2 - 25.8), V(1100, 1.1, -W / 2 - 25.8), .07));
    scene.add(new THREE.Mesh(merge(rail), lit(steel('#9aa2aa', .35))));
    const lampPosts = [], lampGlobes = [];
    for (let x = -480; x < 300; x += 18) {
      lampPosts.push(new THREE.CylinderGeometry(.07, .1, 5.5, 8).translate(x, 2.75, -W / 2 - 20));
      lampGlobes.push(new THREE.SphereGeometry(.32, 12, 8).translate(x, 5.6, -W / 2 - 20));
      if (Math.abs(x) < 320) field.add(V(x, 5.5, -W / 2 - 20), V(0, -1, 0), '#ffc58a', .1, 80);
    }
    scene.add(new THREE.Mesh(merge(lampPosts), lit(paintedSteel('#2b2f34'))), new THREE.Mesh(merge(lampGlobes), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf96').multiplyScalar(after ? 6 : 2) })));
    // skyline lejano: hotel de tres torres con "skypark", noria y torres de fondo
    const far = new THREE.Group();
    const hft = facadeTex(31, { glass: '#202a33', lit: .55, warm: .7, style: 'band' });
    const hm = new THREE.MeshStandardMaterial({ map: hft.map, emissiveMap: hft.emissiveMap, emissive: '#ffffff', emissiveIntensity: 1.5, roughness: .2, metalness: .4 });
    for (let k = 0; k < 3; k++) {
      for (const sgn of [-1, 1]) { const leg = new THREE.Mesh(buildingGeo(22, 194, 26), hm); leg.position.set(k * 70 + sgn * 12, 0, sgn * 6); leg.rotation.z = sgn * .04; far.add(leg); }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(250, 9, 34), new THREE.MeshStandardMaterial({ color: '#c8ccd0', emissive: '#fff0dd', emissiveIntensity: .35, roughness: .5 }));
    deck.position.set(85, 199, 0); far.add(deck);
    const deckLine = new THREE.Mesh(new THREE.BoxGeometry(250, .8, 34.4), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd8a0').multiplyScalar(5) })); deckLine.position.set(85, 195, 0); far.add(deckLine);
    far.position.set(-420, -.5, -620); far.rotation.y = .35; scene.add(far);
    for (let i = 0; i < 18; i++) {
      const h = 60 + r() * 200, ft = facadeTex(i % 6 + 41, { glass: '#1b232c', lit: .45, warm: .5 });
      const b = new THREE.Mesh(buildingGeo(30 + r() * 30, h, 30), new THREE.MeshStandardMaterial({ map: ft.map, emissiveMap: ft.emissiveMap, emissive: '#ffffff', emissiveIntensity: 1.3, roughness: .2, metalness: .4 }));
      b.position.set(-900 + i * 95 + r() * 40, -.5, -1000 - r() * 200); if (Math.abs(b.position.x + 175) < 150) continue; scene.add(b);
    }
    // noria (anillo, radios y cabinas iluminadas)
    const wheel = new THREE.Group(), R = 72;
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, .9, 8, 128), new THREE.MeshStandardMaterial({ color: '#b9c0c8', roughness: .4, metalness: .7 })));
    const ringLight = new THREE.Mesh(new THREE.TorusGeometry(R + 1.2, .35, 6, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fd2ff').multiplyScalar(5) })); wheel.add(ringLight);
    const spokes = []; for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; spokes.push(beam(V(0, 0, -1.5), V(Math.cos(a) * R, Math.sin(a) * R, 0), .25)); spokes.push(beam(V(0, 0, 1.5), V(Math.cos(a) * R, Math.sin(a) * R, 0), .25)); }
    wheel.add(new THREE.Mesh(merge(spokes), new THREE.MeshStandardMaterial({ color: '#9aa3ad', roughness: .5, metalness: .6 })));
    const caps = []; for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; caps.push(new THREE.CapsuleGeometry(2.2, 4, 4, 8).rotateX(Math.PI / 2).translate(Math.cos(a) * (R + 3), Math.sin(a) * (R + 3), 0)); }
    wheel.add(new THREE.Mesh(merge(caps), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe7c4').multiplyScalar(3) })));
    const legs = merge([beam(V(-30, -R - 18, 0), V(0, 0, 0), 2.2), beam(V(30, -R - 18, 0), V(0, 0, 0), 2.2)]);
    wheel.add(new THREE.Mesh(legs, new THREE.MeshStandardMaterial({ color: '#8a929b', roughness: .5, metalness: .6 })));
    wheel.position.set(360, R + 18, -175); wheel.rotation.y = -.35; scene.add(wheel);
    // árboles del paseo (lluvia / palmeras)
    const trees = [];
    for (let x = -470; x < 260; x += 12 + r() * 6) trees.push({ species: r() < .35 ? 'palm' : 'plane', x, z: -W / 2 - 14 - r() * 3, y: .1, h: 9 + r() * 4, yaw: r() * 6.28, sx: 1.2, sz: 1.2, tint: [.9, .95, .9] });
    const tf = new Forest(trees, quality, { shadows: after });
    tf.group.traverse(m => { if (m.material && m.material.isMeshStandardMaterial) lit(m.material); });
    scene.add(tf.group); scene.userData.forest = tf;
  }
  // coche (showcase Wave 1, solo lectura) parado en la recta bajo los focos
  try {
    const car = await createFormulaVehicle({ liveryKey: id === 'sakhir' ? 'obsidianVolt' : undefined });
    carRoot = car.root;
    if (car.shadowPlane) car.shadowPlane.visible = true;
    const f = path.at(id === 'sakhir' ? 318 : 352);
    carRoot.position.copy(f.p).addScaledVector(f.lat, 2.2); carRoot.position.y += .03;
    carRoot.rotation.y = Math.atan2(f.tan.x, f.tan.z);
    carRoot.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material && o.material.isMeshStandardMaterial) lit(o.material); } });
    scene.add(carRoot);
  } catch (e) { console.warn('coche no disponible', e); }

  // ------------------------------------------------ haces, focos reales, charcos "antes"
  const cones = new THREE.Group(); cones.name = 'cones';
  const spots = new THREE.Group();
  const camS = id === 'sakhir' ? 318 : 352;
  if (after) {
    for (const m of masts) {
      if (Math.abs(m.s - camS) > 260) continue;
      const ground = m.head.clone().addScaledVector(m.dir, m.head.y / Math.max(.2, -m.dir.y));
      cones.add(lightCone(m.head, ground, id === 'sakhir' ? 16 : 7, L.lamp, id === 'sakhir' ? .028 : .045));
    }
    scene.add(cones);
    // los dos focos más próximos al encuadre medio → SpotLight real con sombra (sustituyen a su entrada del campo)
    const near = [...masts].sort((a, b) => Math.abs(a.s - camS) - Math.abs(b.s - camS)).slice(0, 2);
    for (const m of near) {
      const sl = new THREE.SpotLight(L.lamp, 900 * L.lampI * field.uniforms.uLampGain.value, 0, THREE.MathUtils.degToRad(L.cone), .55, 2);
      sl.position.copy(m.head); sl.target.position.copy(m.head.clone().add(m.dir)); sl.castShadow = true;
      sl.shadow.mapSize.set(ultra ? 2048 : 1024, ultra ? 2048 : 1024); sl.shadow.bias = -.0002; sl.shadow.normalBias = .03; sl.shadow.camera.near = 2; sl.shadow.camera.far = 90;
      sl.userData.fi = m.fi; sl.userData.w = field.uniforms.uLampP.value[m.fi].w;
      spots.add(sl, sl.target);
    }
    scene.add(spots);
  } else {
    // juego actual: charcos aditivos uniformes bajo cada foco (simLightPool, intensidad .19 / .3)
    const pm2 = new THREE.MeshBasicMaterial({ map: simLightPool(), color: new THREE.Color('#fff1dc').multiplyScalar(id === 'sakhir' ? .19 : .3), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const pg = [];
    for (const p of pools) { const g = new THREE.PlaneGeometry(p.r * 2, p.r * 2); g.rotateX(-Math.PI / 2); g.translate(p.p.x, p.p.y + .06, p.p.z); pg.push(g); }
    scene.add(new THREE.Mesh(merge(pg), pm2));
  }
  const setSpots = (on) => {
    spots.visible = on;
    for (const sl of spots.children) if (sl.isSpotLight) field.uniforms.uLampP.value[sl.userData.fi].w = on ? 0 : sl.userData.w;
  };
  if (after) setSpots(ultra);

  // ------------------------------------------------ cámaras
  const f = path.at(camS);
  const P = (s, lat, y) => { const q = path.at(s); return q.p.clone().addScaledVector(q.lat, lat).add(V(0, y, 0)); };
  const cams = id === 'sakhir' ? {
    close: { pos: P(camS - 16, -4, 1.4), target: P(camS + 6, 3, .6), fov: 45 },
    medium: { pos: P(camS - 85, -3, 6.5), target: P(camS + 30, 2, 2), fov: 50 },
    wide: { pos: P(camS - 240, 120, 95), target: P(camS + 60, -10, 0), fov: 50 }
  } : {
    close: { pos: P(camS - 15, -3, 1.3), target: P(camS + 6, 3, .7), fov: 45 },
    medium: { pos: P(camS - 85, 0, 7.5), target: P(camS + 40, 0, 3.5), fov: 52 },
    wide: { pos: V(140, 34, -330), target: V(-60, 22, 10), fov: 62 }
  };
  const bundle = {
    scene, cams, exposure: after ? L.exposure : 1.3, bloom: L.bloom,
    update(dt, t, camera) {
      waterTime.value = t;
      if (scene.userData.forest) { applyVeg(scene); scene.userData.forest.update(camera); }
    },
    stats() {
      const o = { 'Proyectores (campo)': field.n, 'SpotLight con sombra': spots.visible ? spots.children.filter(c => c.isSpotLight).length : 0 };
      if (stand.userData.seatCount) o['Asientos instanciados'] = stand.userData.seatCount;
      return o;
    },
    setFeature(k, on) {
      if (!after) return;
      if (k === 'lampfield') field.uniforms.uLampGain.value = on ? 1 : 0;
      if (k === 'spots') setSpots(on);
      if (k === 'cones') cones.visible = on;
      if (k === 'planar') scene.userData.water?.setPlanar(on);
    },
    caption: after
      ? (id === 'sakhir'
        ? '<b>Sakhir.</b> Torres de celosía cada ~60 m alternando lados: charcos de luz cálida (≈4000 K) sobre el asfalto real con zonas oscuras entre ellos, escapatorias claras, desierto en penumbra y resplandor lejano de Manama. Torre VIP con cubierta de vela, boxes y grada iluminados, haces en el aire polvoriento.'
        : '<b>Marina Bay.</b> Báculos de calle cada ~22 m sobre el muro: luz fría y uniforme en la pista (≈5600 K) frente a farolas cálidas del paseo, torres de oficinas con plantas encendidas, bruma húmeda, noria y hotel de tres torres reflejados en la bahía (reflexión plana).')
      : '<b>Antes (juego actual).</b> Misma geometría con la iluminación nocturna del juego: hemisférica plana + charcos aditivos uniformes (simLightPool) que no dependen del material, sin sombras de focos ni reflejos.',
    dispose() { scene.userData.forest?.dispose(); }
  };
  if (!after) bundle.bloom = { strength: .45, radius: .4, threshold: .85 };
  return bundle;
}
