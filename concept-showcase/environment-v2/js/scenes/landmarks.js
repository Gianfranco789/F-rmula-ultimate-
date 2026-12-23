// 3 · Hitos reconocibles por su geometría: peralte histórico de Monza en el parque, Eau Rouge / Raidillon con el
// desnivel real de Spa, y la tribuna principal, torre de control, noria y cruce en ocho de Suzuka.
import * as THREE from 'three';
import { rand, fbm, sstep, clamp, canvasTex, merge, box, beam, pbr, withRepeat, shared } from '../core.js';
import { terrainMaterial, terrainMesh, Path, ribbon, wallGeo, asphaltMat, kerbMat, paintMat, fenceMat, fenceMeshGeo, fencePostsGeo } from '../terrain.js';
import { grandstand, pitBuilding, concrete, steel, paintedSteel, cladding, glass, metricUV, officeInterior } from '../structures.js';
import { Forest, scatter } from '../trees.js';
import { waterSurface, waterTime } from '../water.js';
import { setupDay, setupLegacyDay, followShadow, applyVeg, V } from './common.js';
import { legacyGround, legacyRoad, legacyStand, legacyPits, legacyTrees } from './legacy.js';

export const circuits = [{ id: 'monza', label: 'Monza · peralte histórico' }, { id: 'spa', label: 'Spa · Eau Rouge / Raidillon' }, { id: 'suzuka', label: 'Suzuka · tribuna y ocho' }];
export const features = [
  { id: 'trees', label: 'Vegetación del entorno', cost: 2, on: true, note: 'Bosque 3D con LOD (sección 2)' },
  { id: 'shadows2', label: 'Sombras de estructuras', cost: 2, on: true, note: 'Pilares, cerchas, gradas' }
];

// ---------------------------------------------------------------- utilidades
// barrido de un perfil transversal a lo largo de un trazado: prof(s) → [[lat, dy], ...]
function sweep(path, prof, { sv = 5, su = 5, s0 = 0, s1 = Infinity } = {}) {
  const F = path.frames.filter(f => f.s >= s0 && f.s <= s1);
  const P = [], UV = [], I = [];
  let cols = 0;
  F.forEach((f, i) => {
    const pr = prof(f.s); cols = pr.length;
    let acc = 0, prev = null;
    for (const [lat, dy] of pr) {
      const p = f.p.clone().addScaledVector(f.lat, lat); p.y += dy;
      if (prev) acc += prev.distanceTo(p); prev = p;
      P.push(p.x, p.y, p.z); UV.push(acc / su, f.s / sv);
    }
  });
  for (let i = 0; i < F.length - 1; i++) for (let k = 0; k < cols - 1; k++) { const a = i * cols + k, b = a + 1, c = a + cols, d = c + 1; I.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I); g.computeVertexNormals();
  return g;
}
// losas de hormigón envejecido: juntas, fisuras, chorreones, musgo (5 × 5 m por tesela)
function slabTex() {
  return canvasTex('bankslab', 512, 512, (g, w) => {
    const r = rand(8);
    g.fillStyle = '#9b988f'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 2600; i++) { const v = 120 + r() * 60; g.fillStyle = `rgba(${v},${v * .98},${v * .93},.18)`; g.fillRect(r() * w, r() * w, 2 + r() * 6, 2 + r() * 6); }
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(40,38,30,${.05 + r() * .08})`; const x = r() * w; g.fillRect(x, 0, 3 + r() * 14, w); } // chorreones a favor de la pendiente
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(70,84,44,${.08 + r() * .12})`; g.beginPath(); g.ellipse(r() * w, r() * w, 20 + r() * 50, 10 + r() * 30, r() * 3, 0, 7); g.fill(); } // musgo
    g.strokeStyle = 'rgba(30,28,24,.55)'; g.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) { let x = r() * w, y = r() * w; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - .5) * 50; y += (r() - .5) * 50; g.lineTo(x, y); } g.stroke(); }
    // juntas con hierba y suciedad
    g.fillStyle = 'rgba(52,58,36,.9)'; g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, w);
    g.fillStyle = 'rgba(25,24,20,.6)'; g.fillRect(0, 7, w, 2); g.fillRect(7, 0, 2, w);
  });
}

// ---------------------------------------------------------------- MONZA: el peralte (Curva Sopraelevata) en el parque
function monzaLayout() {
  const R = 300, pts = [];
  // recta de entrada → arco de ~150° → recta de salida (sentido antihorario: el exterior queda a lat < 0)
  const tA = -40 * Math.PI / 180, tB = 140 * Math.PI / 180;
  const a0 = V(Math.cos(tA) * R, 0, Math.sin(tA) * R), ta = V(-Math.sin(tA), 0, Math.cos(tA));
  pts.push(a0.clone().addScaledVector(ta, -200), a0.clone().addScaledVector(ta, -100));
  for (let a = -40; a <= 140; a += 10) { const t = a * Math.PI / 180; pts.push(V(Math.cos(t) * R, 0, Math.sin(t) * R)); }
  const b0 = V(Math.cos(tB) * R, 0, Math.sin(tB) * R), tb = V(-Math.sin(tB), 0, Math.cos(tB));
  pts.push(b0.clone().addScaledVector(tb, 100), b0.clone().addScaledVector(tb, 200));
  const path = new Path(pts, { step: 2 });
  const Wb = 15, H = 8.5;
  // peralte: 0 en las rectas, máximo en el arco; perfil cóncavo que se empina hacia el borde exterior
  const arcS0 = 200, arcS1 = path.length - 150;
  const bank = (s) => sstep(arcS0 - 40, arcS0 + 80, s) * (1 - sstep(arcS1 - 80, arcS1 + 40, s));
  const prof = (s) => { const b = bank(s), out = []; for (let k = 0; k <= 12; k++) { const u = k / 12; out.push([Wb / 2 - u * Wb, H * b * Math.pow(u, 2.05)]); } return out; };
  return { path, Wb, H, bank, prof };
}
async function buildMonza(variant, quality, scene) {
  const after = variant === 'after', ultra = quality === 'ultra';
  const { path, Wb, H, bank, prof } = monzaLayout();
  const r = rand(5);
  const ground = (x, z) => fbm(x * .004, z * .004, 3) * 2.5 - 1.2;
  // tramo superior del peralte → altura del borde exterior en la sección más cercana
  const nearInfo = (x, z) => path.nearest(x, z);
  const heightAt = (x, z) => {
    const n = nearInfo(x, z); const g0 = ground(x, z);
    const k = sstep(Wb / 2 + 2, Wb / 2 + 30, n.d);
    return g0 * k + (-.1) * (1 - k);
  };
  const items = [];
  if (variant) {
    const avoid = (x, z) => { const n = nearInfo(x, z); return n.d < Wb / 2 + 7 + (n.lat < 0 ? 4 : 0); };
    const list = scatter({ area: [-700, -650, 700, 700], count: ultra ? 2600 : 1800, mix: { oak: .36, plane: .3, hornbeam: .24, poplar: .1 }, seed: 13, avoid, height: heightAt, groups: .85, density: (x, z) => sstep(.3, .5, fbm(x * .006 + 2, z * .006, 3)) * .9 + .1 });
    items.push(...list);
  }
  if (after) {
    await setupDay(scene, { hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sunDir: [-.5, .62, -.6], fog: ['#c3cdd6', .0012], shadowSize: ultra ? 130 : 95, shadowRes: ultra ? 4096 : 2048 });
    const ter = terrainMesh({
      w: 1600, d: 1600, nx: ultra ? 300 : 220, nz: ultra ? 300 : 220, height: heightAt, material: terrainMaterial({ grassCol: '#566f36', macro: .3 }),
      splat: (x, z, y, sl) => { const n = nearInfo(x, z); return [1, (n.lat > 0 && n.d < Wb / 2 + 6.5 ? 1.1 : 0) + sstep(.68, .8, fbm(x * .03, z * .03, 3)) * .5 + sl * 1.5, 0, 0]; }
    });
    scene.add(ter);
    // superficie del peralte: losas envejecidas (color) + normal/rugosidad del hormigón CC0
    const cs = withRepeat(pbr('concrete_floor_worn_001'), 1, 1);
    const sm = new THREE.MeshStandardMaterial({ color: new THREE.Color(.6, .6, .58), map: slabTex(), normalMap: cs.normalMap, roughnessMap: cs.roughnessMap, roughness: 1, metalness: 0, vertexColors: true });
    const top = sweep(path, prof, { su: 5, sv: 5 });
    // color de vértice: musgo y suciedad hacia el borde alto y en los extremos, goma en la línea baja
    const pos = top.attributes.position, cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = i % 13, u = k / 12, x = pos.getX(i), z = pos.getZ(i);
      const n = fbm(x * .02, z * .02, 3), moss = sstep(.55, 1, u) * .4 + sstep(.6, .75, n) * .3;
      const c = new THREE.Color(1, 1, 1).lerp(new THREE.Color(.62, .7, .48), moss).multiplyScalar(.85 + n * .25);
      if (u > .15 && u < .35) c.multiplyScalar(.82);
      cols.set([c.r, c.g, c.b], i * 3);
    }
    top.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const bankM = new THREE.Mesh(top, sm); bankM.receiveShadow = true; bankM.castShadow = true; scene.add(bankM);
    // losa vista desde abajo (canto de 0.5 m) en la mitad alta + estructura de pilares y vigas
    const under = sweep(path, (s) => prof(s).map(([l, y]) => [l, y - .55]).filter((p, i) => i >= 4).reverse(), { su: 3, sv: 3 });
    const cm = concrete(.78);
    const um = new THREE.Mesh(under, cm); um.castShadow = true; scene.add(um);
    const posts = [], beams = [];
    for (let s = 120; s < path.length - 100; s += 6.5) {
      const f = path.at(s), b = bank(s); if (b < .2) continue;
      for (const u of [.55, .78, 1]) {
        const lat = Wb / 2 - u * Wb, y = H * b * Math.pow(u, 2.05) - .55;
        if (y < 1.2) continue;
        const p = f.p.clone().addScaledVector(f.lat, lat);
        posts.push(metricUV(box(.55, y, .55, p.x, y / 2 - .1, p.z, Math.atan2(f.tan.x, f.tan.z)), 2));
      }
      // viga bajo la losa siguiendo el perfil (tramos cortos: la cuerda de un perfil cóncavo asomaría por encima)
      for (let k = 0; k < 5; k++) {
        const u0 = .55 + k * .09, u1 = u0 + .09;
        const pa = f.p.clone().addScaledVector(f.lat, Wb / 2 - u0 * Wb), pb = f.p.clone().addScaledVector(f.lat, Wb / 2 - u1 * Wb);
        pa.y = H * b * Math.pow(u0, 2.05) - .85; pb.y = H * b * Math.pow(u1, 2.05) - .85;
        beams.push(beam(pa, pb, .45));
      }
    }
    const pm = new THREE.Mesh(merge(posts.concat(beams)), cm); pm.castShadow = true; pm.receiveShadow = true; scene.add(pm);
    // borde superior: murete de hormigón + guardarraíl de doble onda oxidado
    const lip = sweep(path, (s) => { const b = bank(s), y = H * b; return [[-Wb / 2, y], [-Wb / 2 - .05, y + .85], [-Wb / 2 - .45, y + .85], [-Wb / 2 - .5, y - .6]]; }, { su: 2, sv: 2 });
    scene.add(new THREE.Mesh(lip, concrete(.85)));
    const rail = [];
    for (let s = 0; s < path.length; s += 3) { const f = path.at(s), b = bank(s); const p = f.p.clone().addScaledVector(f.lat, -Wb / 2 - .25); p.y = H * b + .85; rail.push(box(.12, .9, .12, p.x, p.y + .45, p.z)); }
    const railBand = sweep(path, (s) => { const y = H * bank(s) + .85; return [[-Wb / 2 - .1, y + .55], [-Wb / 2 - .1, y + .95]]; }, { su: 1, sv: 2 });
    const rm = new THREE.MeshStandardMaterial({ color: '#7d6a5a', roughness: .8, metalness: .6 });
    scene.add(new THREE.Mesh(merge(rail), rm), new THREE.Mesh(railBand, new THREE.MeshStandardMaterial({ color: '#8c7b6b', roughness: .7, metalness: .7, side: THREE.DoubleSide })));
    // arcén interior de asfalto viejo
    const apron = new THREE.Mesh(ribbon(path, Wb / 2, Wb / 2 + 4.5, { across: 2, dy0: .01, dy1: -.04 }), asphaltMat(1.3, 7)); apron.receiveShadow = true; scene.add(apron);
    const forest = new Forest(items, quality, { shadows: true });
    scene.add(forest.group); scene.userData.forest = forest;
  } else {
    setupLegacyDay(scene, { sunDir: [-.5, .62, -.6] });
    scene.add(legacyGround({ w: 1600, d: 1600, height: heightAt }));
    scene.add(legacyRoad(path, Wb));
    scene.add(legacyTrees(items));
  }
  const P = (s, lat, y) => { const f = path.at(s); const p = f.p.clone().addScaledVector(f.lat, lat); p.y += y; return p; };
  const sMid = path.length * .52;
  return {
    cams: {
      close: { pos: P(sMid - 40, Wb / 2 - 2.5, 1.9), target: P(sMid + 25, -Wb / 2 + 2, 3.8), fov: 55 },
      medium: { pos: P(sMid - 30, Wb / 2 + 55, 6), target: P(sMid + 40, -Wb / 2, 3), fov: 52 },
      wide: { pos: P(sMid, -260, 140), target: P(sMid, 60, 0), fov: 50 }
    },
    caption: after ? '<b>Monza · Curva Sopraelevata.</b> El peralte de 1955 como estructura: perfil cóncavo que se empina hasta ~50° en el borde, losas de hormigón con juntas, fisuras, chorreones y musgo, losa vista con pilares y vigas en el exterior, guardarraíl oxidado y el parque de robles, plátanos y carpes rodeándolo.'
      : '<b>Antes (juego actual).</b> El juego no modela el peralte: misma curva con el tratamiento genérico (asfalto plano, suelo procedural, árboles de tarjetas).'
  };
}

// ---------------------------------------------------------------- SPA: Eau Rouge → Raidillon (desnivel ~38 m)
function spaLayout() {
  const pts = [V(-460, 25, -70), V(-300, 17, -40), V(-150, 7, -12), V(-40, 1.2, 0), V(6, 0, 4), V(42, 2.4, -6), V(92, 9, 12), V(140, 20, 52), V(176, 30, 92), V(214, 35.5, 114), V(300, 38.5, 126), V(460, 42, 132), V(700, 45, 136)];
  const path = new Path(pts, { step: 1.5 });
  return { path, W: 12 };
}
async function buildSpa(variant, quality, scene) {
  const after = variant === 'after', ultra = quality === 'ultra';
  const { path, W } = spaLayout();
  const r = rand(9);
  // relieve natural: valle del arroyo Eau Rouge (eje N-S en x≈0) con laderas, que sube hacia el este y el oeste
  const creekX = (z) => 4 + Math.sin(z * .012) * 14;
  const natural = (x, z) => {
    const dx = x - creekX(z);
    const valley = Math.abs(dx) * (dx > 0 ? .19 : .09) + 3.5 * (1 - Math.exp(-(dx * dx) / 900));
    return valley - 3 + fbm(x * .006, z * .006, 4) * 16 + (z - 60) * .03 + Math.max(0, Math.abs(z - 60) - 200) * .12;
  };
  const heightAt = (x, z) => {
    const n = path.nearest(x, z), roadY = n.f.p.y;
    const k = sstep(W / 2 + 12, W / 2 + 55, n.d);
    let h = roadY - .08 + (n.d > W / 2 + 1 && n.d < W / 2 + 14 ? -.05 : 0);
    // cauce del arroyo bajo la pista (alcantarilla)
    const cr = Math.exp(-((x - creekX(z)) ** 2) / 30) * 2.4 * sstep(W / 2 + 6, W / 2 + 14, n.d);
    return h * (1 - k) + natural(x, z) * k - cr;
  };
  const items = scatter({
    area: [-700, -500, 800, 700], count: ultra ? 3400 : 2400, mix: { spruce: .56, fir: .2, birch: .14, oak: .1 }, seed: 21,
    avoid: (x, z) => { const n = path.nearest(x, z); return n.d < W / 2 + 26 || Math.abs(x - creekX(z)) < 7; }, height: heightAt, groups: .9,
    density: (x, z) => sstep(.28, .45, fbm(x * .007 - 3, z * .007 + 1, 3)) * .95 + .05
  });
  // tribuna de la ladera (exterior de Raidillon, mirando al ascenso)
  const sF = path.nearest(120, 40).f;
  if (after) {
    await setupDay(scene, { hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sunDir: [-.35, .55, -.5], sunI: 3.0, fog: ['#c2ccd3', .0015], shadowSize: ultra ? 140 : 100, shadowRes: ultra ? 4096 : 2048, envI: .7 });
    const ter = terrainMesh({
      w: 1700, d: 1500, cx: 60, cz: 80, nx: ultra ? 360 : 260, nz: ultra ? 320 : 230, height: heightAt, material: terrainMaterial({ grassCol: '#4f6835', macro: .35, dirtCol: '#5e4b38' }),
      splat: (x, z, y, sl) => { const n = path.nearest(x, z); const run = n.d < W / 2 + 13; return [1, sl * 3.5 + (Math.abs(x - creekX(z)) < 6 ? 1.5 : 0) + sstep(.64, .76, fbm(x * .03, z * .03, 3)) * .6, run && n.f.s > 520 && n.f.s < 640 && n.lat < 0 ? 2 : 0, 0]; }
    });
    scene.add(ter);
    const road = new THREE.Mesh(ribbon(path, -W / 2, W / 2, { across: 6, dy0: .03, dy1: .03 }), asphaltMat(1)); road.receiveShadow = true; scene.add(road);
    for (const s of [-1, 1]) scene.add(new THREE.Mesh(ribbon(path, s * (W / 2 - .45), s * (W / 2 - .2), { dy0: .04, dy1: .04 }), paintMat()));
    // escapatorias de asfalto en el ascenso
    const ro = asphaltMat(1.3, 8);
    for (const s of [-1, 1]) { const m = new THREE.Mesh(ribbon(path, s * W / 2, s * (W / 2 + 11), { across: 3, dy0: .02, dy1: .0, s0: 380, s1: 720 }), ro); m.receiveShadow = true; scene.add(m); }
    // pianos rojo/blanco elevados en los vértices
    const km = kerbMat();
    for (const [s0, s1, sd] of [[430, 470, -1], [520, 590, 1], [640, 690, -1], [700, 730, 1]]) {
      const g = ribbon(path, sd * W / 2, sd * (W / 2 + 1.6), { s0, s1, su: 1, sv: 1, across: 3, profile: (u) => .03 + Math.sin(u * Math.PI) * .07 });
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) / 2);
      const m = new THREE.Mesh(g, km); m.receiveShadow = true; m.castShadow = true; scene.add(m);
    }
    // barreras de bloques (azul/rojo) + valla
    const bm = new THREE.MeshStandardMaterial({ roughness: .6, vertexColors: false, color: '#ffffff' });
    const blocks = [], cols = [];
    for (let s = 360; s < 820; s += 2.1) for (const sd of [-1, 1]) {
      const f = path.at(s), lat = sd * (W / 2 + 12.5); const p = f.p.clone().addScaledVector(f.lat, lat);
      const g = box(2, 1.1, 1.1, p.x, p.y + .55, p.z, Math.atan2(f.tan.x, f.tan.z)); blocks.push(g); cols.push(Math.floor(s / 2.1) % 2 ? '#1f4fa0' : '#c22a2a');
    }
    const bg = merge(blocks), bc = new Float32Array(bg.attributes.position.count * 3), vPer = bg.attributes.position.count / cols.length;
    cols.forEach((c, i) => { const cc = new THREE.Color(c); for (let k = 0; k < vPer; k++) bc.set([cc.r, cc.g, cc.b], (i * vPer + k) * 3); });
    bg.setAttribute('color', new THREE.BufferAttribute(bc, 3)); bm.vertexColors = true;
    const bmesh = new THREE.Mesh(bg, bm); bmesh.castShadow = true; scene.add(bmesh);
    const fp = [], fg = [];
    for (const sd of [-1, 1]) { fg.push(fenceMeshGeo(path, sd * (W / 2 + 13.4), 3.5, { dy0: 0, dy1: 0, s0: 360, s1: 820 })); fp.push(...fencePostsGeo(path, sd * (W / 2 + 13.4), 3.5, { s0: 360, s1: 820, every: 4 })); }
    scene.add(new THREE.Mesh(merge(fg), fenceMat()), new THREE.Mesh(merge(fp), steel('#8d949b', .4)));
    // arroyo Eau Rouge
    const wl = -2.2;
    const water = waterSurface({ w: 16, d: 900, cx: 4, cz: 80, nx: 8, nz: 220, level: wl, depthAt: (x, z) => wl - heightAt(x, z), deep: '#3a3322', shallow: '#6a5d44', foamW: .25, depthK: 1.2, waveScale: .5, clarity: 2.2 });
    // seguir el meandro: desplazar los vértices del agua a lo largo del eje del arroyo
    const wp = water.mesh.geometry.attributes.position, wd = water.mesh.geometry.attributes.aDepth;
    for (let i = 0; i < wp.count; i++) { const z = wp.getZ(i), x = wp.getX(i) - 4 + creekX(z); wp.setX(i, x); wd.setX(i, wl - heightAt(x, z)); }
    wp.needsUpdate = true; wd.needsUpdate = true; water.mesh.geometry.computeBoundingSphere();
    scene.add(water.group);
    // tribuna en la ladera
    const st = grandstand({ length: 64, rows: 16, roof: 'cantilever', palette: ['#4a5560', '#5b6670', '#3e4852'], seed: 3, sign: 'EAU ROUGE · RAIDILLON', quality });
    const fS = path.at(560), latS = W / 2 + 40, baseP = fS.p.clone().addScaledVector(fS.lat, latS);
    st.position.set(baseP.x, heightAt(baseP.x, baseP.z) - 1.2, baseP.z);
    const toT = fS.lat.clone().multiplyScalar(-1); st.rotation.y = Math.atan2(-toT.x, -toT.z);
    scene.add(st);
    const forest = new Forest(items, quality, { shadows: true });
    scene.add(forest.group); scene.userData.forest = forest;
  } else {
    setupLegacyDay(scene, { sunDir: [-.35, .55, -.5] });
    // el juego actual: misma planta con relieve suavizado y sin el valle
    const flatPath = new Path(spaLayout().path.curve.points.map(p => V(p.x, p.y * .25, p.z)), { step: 1.5 });
    scene.add(legacyGround({ w: 1700, d: 1500, cx: 60, cz: 80, height: (x, z) => flatPath.nearest(x, z).f.p.y - .05 }));
    scene.add(legacyRoad(flatPath, W));
    scene.add(legacyTrees(items.map(it => ({ ...it, y: flatPath.nearest(it.x, it.z).f.p.y }))));
    const ls = legacyStand({ length: 64 }); const fS = flatPath.at(560); const p = fS.p.clone().addScaledVector(fS.lat, W / 2 + 40);
    ls.position.copy(p); const toT = fS.lat.clone().multiplyScalar(-1); ls.rotation.y = Math.atan2(-toT.x, -toT.z); scene.add(ls);
  }
  const P = (s, lat, y) => { const f = path.at(s); const p = f.p.clone().addScaledVector(f.lat, lat); p.y += y; return p; };
  return {
    cams: {
      close: { pos: P(330, -2.5, 1.5), target: P(560, 2, 7), fov: 48 },
      medium: { pos: P(470, W / 2 + 70, 30), target: P(470, -5, 3), fov: 52 },
      wide: { pos: V(-180, 120, 420), target: V(60, 10, 40), fov: 48 }
    },
    caption: after ? '<b>Spa · Eau Rouge / Raidillon.</b> El trazado real en alzado: bajada desde La Source (−25 m), compresión en el fondo del valle sobre el arroyo Eau Rouge y subida de ~38 m con el giro a derechas de Raidillon hasta la cresta de Kemmel. Laderas de píceas y abetos de las Ardenas, tribuna en la ladera, escapatorias, grava y barreras de bloques.'
      : '<b>Antes (juego actual).</b> Misma planta, pero el relieve genérico aplana la compresión y el ascenso (sin valle, sin arroyo), con árboles de tarjetas y grada de cajas.'
  };
}

// ---------------------------------------------------------------- SUZUKA: recta principal, tribuna ondulada, torre de control, noria y el ocho
async function buildSuzuka(variant, quality, scene) {
  const after = variant === 'after', ultra = quality === 'ultra';
  const W = 14;
  const path = new Path([V(-500, 0, 0), V(-100, 0, 0), V(200, 0, 0), V(330, 0, 30), V(400, 0, 130), V(390, 0, 260)], { step: 2 });
  // tramo del ocho: carretera inferior y puente de la superior (viñeta al fondo, junto a la curva 1)
  const lower = new Path([V(120, 0, 330), V(300, 0, 350), V(480, 0, 330), V(640, 0, 290)], { step: 2 });
  const upper = new Path([V(330, 7.6, 160), V(380, 7.6, 280), V(400, 7.6, 345), V(410, 7.6, 410), V(380, 4, 520)], { step: 2 });
  const hill = (x, z) => fbm(x * .003, z * .003, 4) * 30 * sstep(500, 1100, Math.hypot(x, z - 200)) + fbm(x * .02, z * .02, 2) * 1.5 - .8;
  const heightAt = (x, z) => {
    let h = hill(x, z), k = 1;
    for (const p of [path, lower]) { const n = p.nearest(x, z); k = Math.min(k, sstep(W / 2 + 4, W / 2 + 26, n.d)); }
    const nu = upper.nearest(x, z); // terraplenes de acceso al puente
    const emb = nu.f.p.y * (1 - sstep(W / 2 + 2, W / 2 + 24, nu.d));
    const nl = lower.nearest(x, z);
    return Math.max(h * k - .1 * (1 - k), nl.d < W / 2 + 8 ? -.1 : emb - .3);
  };
  const items = scatter({ area: [-900, -700, 1000, 1000], count: ultra ? 2200 : 1500, mix: { fir: .32, hornbeam: .3, oak: .2, poplar: .18 }, seed: 31,
    avoid: (x, z) => path.nearest(x, z).d < W / 2 + 34 || lower.nearest(x, z).d < W / 2 + 14 || upper.nearest(x, z).d < W / 2 + 18 || (x > 380 && x < 680 && z < 140 && z > -160) || (Math.abs(x + 80) < 190 && z < -20 && z > -90),
    height: heightAt, groups: .85, density: (x, z) => sstep(.3, .48, fbm(x * .005, z * .005 + 4, 3)) * .9 + .1 });
  const standS = 420, f0 = path.at(standS);
  if (after) {
    await setupDay(scene, { hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sunDir: [.25, .6, -.55], fog: ['#c8d2dc', .00085], shadowSize: ultra ? 150 : 110, shadowRes: ultra ? 4096 : 2048 });
    scene.add(terrainMesh({ w: 2600, d: 2600, cz: 200, nx: ultra ? 360 : 260, nz: ultra ? 360 : 260, height: heightAt, material: terrainMaterial({ grassCol: '#55703a', macro: .28 }),
      splat: (x, z, y, sl) => [1, sl * 3 + sstep(.66, .78, fbm(x * .03, z * .03, 3)) * .5, 0, 0] }));
    for (const [p, w] of [[path, W], [lower, 11]]) {
      const road = new THREE.Mesh(ribbon(p, -w / 2, w / 2, { across: 6, dy0: .03, dy1: .03 }), asphaltMat(1)); road.receiveShadow = true; scene.add(road);
      for (const s of [-1, 1]) scene.add(new THREE.Mesh(ribbon(p, s * (w / 2 - .45), s * (w / 2 - .2), { dy0: .04, dy1: .04 }), paintMat()));
    }
    // pista superior y puente del ocho: tablero de hormigón con pretiles, estribos y pila central
    const up = new THREE.Mesh(ribbon(upper, -5.5, 5.5, { across: 4, dy0: .05, dy1: .05 }), asphaltMat(1)); up.receiveShadow = true; up.castShadow = true; scene.add(up);
    const bridgeC = concrete(.95);
    const deckS0 = upper.nearest(400, 345).f.s - 26, deckS1 = deckS0 + 52;
    const deck = sweep(upper, () => [[-6.8, -.05], [-6.8, -1.6], [6.8, -1.6], [6.8, -.05]], { s0: deckS0, s1: deckS1, su: 2, sv: 2 });
    const dm = new THREE.Mesh(deck, bridgeC); dm.castShadow = true; dm.receiveShadow = true; scene.add(dm);
    for (const sd of [-1, 1]) { const pw = new THREE.Mesh(wallGeo(upper, sd * 6.3, 1.1, { thick: .45, s0: deckS0 - 60, s1: deckS1 + 60, base: 0, sv: 2 }), bridgeC); pw.castShadow = true; pw.position.y = 0; scene.add(pw); }
    const fc = upper.at((deckS0 + deckS1) / 2);
    const pier = new THREE.Mesh(metricUV(box(2.2, 6, 12, fc.p.x, 3 - .3, fc.p.z, Math.atan2(fc.tan.x, fc.tan.z) + Math.PI / 2), 2), bridgeC);
    pier.position.y = 0; pier.castShadow = true; scene.add(pier);
    for (const s of [deckS0, deckS1]) { const f = upper.at(s); const a = new THREE.Mesh(metricUV(box(14, 7.6, 3, f.p.x, 3.8 - .3, f.p.z, Math.atan2(f.tan.x, f.tan.z)), 2), bridgeC); a.castShadow = true; scene.add(a); }
    // edificio de boxes + torre de control (vidrio inclinado en la sala de control)
    const pits = pitBuilding({ garages: 14, depth: 20, floors: 2, title: 'SUZUKA · FORMULA ULTIMATE', accent: '#d9262c' });
    const place = (o, s, lat) => { const f = path.at(s); o.position.copy(f.p).addScaledVector(f.lat, lat); const t = f.lat.clone().multiplyScalar(-Math.sign(lat)); o.rotation.y = Math.atan2(-t.x, -t.z); scene.add(o); };
    place(pits, standS, -(W / 2 + 22));
    const tower = new THREE.Group();
    const shaft = new THREE.Mesh(metricUV(box(10, 26, 10, 0, 13, 0), 2.5), concrete(1.02)); shaft.castShadow = true; tower.add(shaft);
    const ctlI = officeInterior(77, false);
    const ctrl = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 7.5, 6, 8, 1, true), glass('#223040', ctlI)); ctrl.material.emissiveIntensity = .3; ctrl.position.y = 29; tower.add(ctrl);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 10.6, .8, 8), paintedSteel('#eceeef')); cap.position.y = 32.4; cap.castShadow = true; tower.add(cap);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, .6, 8), paintedSteel('#e0e2e4')); base.position.y = 26; tower.add(base);
    const ant = new THREE.Mesh(merge([beam(V(0, 32.8, 0), V(0, 44, 0), .25), beam(V(-2, 33, -2), V(0, 40, 0), .08), beam(V(2, 33, 2), V(0, 40, 0), .08)]), steel('#c8ccd0', .3)); tower.add(ant);
    const tf = path.at(standS - 160); tower.position.copy(tf.p).addScaledVector(tf.lat, -(W / 2 + 34)); scene.add(tower);
    // tribuna principal: cubierta ondulada (bóvedas sucesivas) sobre cerchas
    const st = grandstand({ length: 150, rows: 20, roof: 'wave', palette: ['#41566f', '#506580', '#36485d'], pattern: 'blocks', seed: 9, sign: null, quality, roofCol: '#e8eaec', steelCol: '#cfd3d7' });
    place(st, standS, W / 2 + 14);
    // noria del parque (detrás de la curva 1)
    const wheel = new THREE.Group(), R = 25;
    const wm = paintedSteel('#f1f2f3');
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, .45, 8, 96), wm), new THREE.Mesh(new THREE.TorusGeometry(R * .35, .3, 8, 48), wm));
    const sp = []; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; for (const z of [-1, 1]) sp.push(beam(V(0, 0, z), V(Math.cos(a) * R, Math.sin(a) * R, 0), .12)); }
    wheel.add(new THREE.Mesh(merge(sp), wm));
    const gcols = ['#d94b45', '#e7b43b', '#4a9ad9', '#58b46a', '#d46fae', '#f0f0f0'];
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2, g = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 10), new THREE.MeshStandardMaterial({ color: gcols[k % gcols.length], roughness: .35, metalness: .2 }));
      g.position.set(Math.cos(a) * (R + .2), Math.sin(a) * (R + .2) - 1.5, 0); g.castShadow = true; wheel.add(g);
    }
    wheel.add(new THREE.Mesh(merge([beam(V(-11, -R - 4, -4), V(0, 0, 0), .8), beam(V(11, -R - 4, -4), V(0, 0, 0), .8), beam(V(-11, -R - 4, 4), V(0, 0, 0), .8), beam(V(11, -R - 4, 4), V(0, 0, 0), .8)]), wm));
    wheel.position.set(520, R + 4 + heightAt(520, -40), -40); wheel.rotation.y = .9; wheel.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(wheel);
    // muro de boxes y vallas en la recta
    const wm2 = concrete(.98);
    for (const sd of [-1, 1]) { const m = new THREE.Mesh(wallGeo(path, sd * (W / 2 + 2), 1.05, { thick: .6, sv: 3 }), wm2); m.castShadow = true; m.receiveShadow = true; scene.add(m); }
    scene.add(new THREE.Mesh(merge([fenceMeshGeo(path, W / 2 + 2, 3.2, { dy0: 1.05, dy1: 1.05 }), fenceMeshGeo(path, -(W / 2 + 2), 3.2, { dy0: 1.05, dy1: 1.05 })]), fenceMat()));
    const forest = new Forest(items, quality, { shadows: true });
    scene.add(forest.group); scene.userData.forest = forest;
  } else {
    setupLegacyDay(scene, { sunDir: [.25, .6, -.55] });
    scene.add(legacyGround({ w: 2600, d: 2600, cz: 200, height: (x, z) => hill(x, z) * sstep(W / 2 + 4, W / 2 + 26, path.nearest(x, z).d) - .1 }));
    scene.add(legacyRoad(path, W));
    const ls = legacyStand({ length: 150, rows: 20, color: '#2c5fa8' }); const f = path.at(standS); ls.position.copy(f.p).addScaledVector(f.lat, W / 2 + 14); ls.rotation.y = Math.atan2(f.lat.x, f.lat.z); scene.add(ls);
    const lp = legacyPits({ length: 140 }); lp.position.copy(f.p).addScaledVector(f.lat, -(W / 2 + 22)); lp.rotation.y = Math.atan2(-f.lat.x, -f.lat.z); scene.add(lp);
    scene.add(legacyTrees(items.map(it => ({ ...it, y: hill(it.x, it.z) * sstep(W / 2 + 4, W / 2 + 26, path.nearest(it.x, it.z).d) }))));
  }
  const P = (s, lat, y) => { const f = path.at(s); const p = f.p.clone().addScaledVector(f.lat, lat); p.y += y; return p; };
  return {
    cams: {
      close: { pos: P(standS - 70, W / 2 + 4, 1.6), target: P(standS + 10, W / 2 + 22, 16), fov: 52 },
      medium: { pos: P(standS - 200, -1, 9), target: P(standS + 60, 3, 8), fov: 50 },
      wide: { pos: V(-160, 170, -330), target: V(330, 0, 140), fov: 50 }
    },
    caption: after ? '<b>Suzuka.</b> Tribuna principal con cubierta de bóvedas sucesivas sobre cerchas blancas, edificio de boxes con muro cortina y torre de control octogonal con sala acristalada, la noria del parque detrás de la curva 1 y el cruce en ocho: puente de hormigón con estribos, pila y pretiles sobre la pista inferior.'
      : '<b>Antes (juego actual).</b> Grada genérica de cajas con tarjetas de público, boxes con el atlas de fachada; sin torre de control, noria ni puente del ocho.'
  };
}

export async function build(id, variant, quality) {
  const scene = new THREE.Scene();
  const fn = { monza: buildMonza, spa: buildSpa, suzuka: buildSuzuka }[id];
  const res = await fn(variant, quality, scene);
  const forest = scene.userData.forest;
  return {
    scene, cams: res.cams, caption: res.caption, exposure: variant === 'after' ? .95 : 1, bloom: { strength: .1, radius: .4, threshold: .95 },
    update(dt, t, camera, target) { waterTime.value = t; followShadow(scene, target); if (forest) { applyVeg(scene); forest.update(camera); } },
    stats() { return forest ? { 'Árboles 3D (LOD0/1/imp.)': `${forest.stats.lod0} / ${forest.stats.lod1} / ${forest.stats.lod2}` } : {}; },
    setFeature(k, on) {
      if (k === 'trees') scene.traverse(o => { if (o.name === 'forest' || (o.isInstancedMesh && o.material.customProgramCacheKey?.() === 'legacyTree')) o.visible = on; });
      if (k === 'shadows2') scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.castShadow !== undefined && o.userData.cs === undefined) { o.userData.cs = o.castShadow; } if (o.isMesh && !o.isInstancedMesh && o.userData.cs) o.castShadow = on; });
    },
    dispose() { forest?.dispose(); }
  };
}
