// 2 · Vegetación 3D: especies por circuito, rodales naturales, LOD0/LOD1/impostor con fundido por tramado.
import * as THREE from 'three';
import { fbm, sstep, clamp, rand } from '../core.js';
import { terrainMaterial, terrainMesh, Path, ribbon, asphaltMat, paintMat } from '../terrain.js';
import { Forest, scatter, legacyForest, SPECIES } from '../trees.js';
import { setupDay, setupLegacyDay, followShadow, applyVeg, V, cam } from './common.js';
import { simTreeAtlas, simGround } from '/game/js/textures.js';

const LOOKS = {
  monza: {
    label: 'Monza · Parco', mix: { oak: .34, plane: .26, hornbeam: .24, stonepine: .08, poplar: .08 }, hero: ['plane', 'oak', 'hornbeam', 'stonepine', 'poplar'],
    hills: 3, grass: '#4f6834', hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sun: [.5, .55, .4], shrub: .5
  },
  spa: {
    label: 'Spa · Ardenas', mix: { spruce: .52, fir: .2, birch: .16, oak: .12 }, hero: ['spruce', 'fir', 'birch', 'oak', 'spruce'],
    hills: 16, grass: '#4a6637', hdr: 'industrial_sunset_02_puresky_1k.hdr', sun: [-.55, .42, .35], shrub: .35, fog: ['#b9c3c9', .0019]
  },
  albertpark: {
    label: 'Albert Park', mix: { eucalyptus: .46, plane: .24, palm: .14, poplar: .16 }, hero: ['eucalyptus', 'palm', 'plane', 'eucalyptus', 'poplar'],
    hills: 2, grass: '#6a7a3e', hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sun: [.3, .7, -.45], shrub: .4
  }
};
export const circuits = Object.entries(LOOKS).map(([id, l]) => ({ id, label: l.label }));

function layout(id) {
  const L = LOOKS[id];
  const path = new Path([V(-420, 0, 60), V(-200, 0, 10), V(-40, 0, -20), V(60, 0, -60), V(200, 0, -40), V(420, 0, 30)], { step: 2 });
  const base = (x, z) => fbm(x * .004 + 3, z * .004, 4) * L.hills * 2 + fbm(x * .018, z * .018, 3) * L.hills * .25;
  // la pista se asienta: altura del eje = terreno suavizado; el terreno se funde con la pista cerca del asfalto
  for (const f of path.frames) f.p.y = base(f.p.x, f.p.z) + .05;
  const height = (x, z) => {
    const n = path.nearest(x, z), roadY = n.f.p.y - .06;
    const k = sstep(9, 26, n.d);
    return roadY * (1 - k) + base(x, z) * k + (n.d > 7.2 && n.d < 9 ? -.05 : 0);
  };
  const avoid = (x, z) => path.nearest(x, z).d < 16;
  return { L, path, height, avoid };
}
const itemCache = new Map();
function items(id, quality, lay) {
  const key = id + quality;
  if (itemCache.has(key)) return itemCache.get(key);
  const { L, path, height, avoid } = lay;
  const n = quality === 'ultra' ? 3200 : 2200;
  const density = (x, z) => sstep(.32, .5, fbm(x * .006 + 11, z * .006 - 4, 3)) * .92 + .08;
  const list = scatter({ area: [-430, -430, 430, 430], count: n, mix: L.mix, seed: id.length * 7 + 3, avoid, height, density, groups: .82 });
  // fila de ejemplares "héroe" junto a la pista para el plano cercano
  const r = rand(91);
  L.hero.forEach((sp, i) => {
    const f = path.at(330 + i * 26), side = i % 2 ? 1 : -1, lat = side * (22 + r() * 6);
    const x = f.p.x + f.lat.x * lat, z = f.p.z + f.lat.z * lat;
    list.push({ species: sp, x, z, y: height(x, z), h: SPECIES[sp].h * (.95 + r() * .1), yaw: r() * 6.28, sx: 1, sz: 1, tint: [1, 1, 1], hero: true });
  });
  // sotobosque: arbustos en bordes de rodal
  const shrubs = scatter({ area: [-430, -430, 430, 430], count: Math.round(n * L.shrub), mix: { shrub: 1 }, seed: 77, avoid: (x, z) => path.nearest(x, z).d < 11, height, density, groups: .9, sizeVar: .35 });
  const out = list.concat(shrubs);
  itemCache.set(key, out);
  return out;
}

export async function build(id, variant, quality) {
  const lay = layout(id), { L, path, height } = lay;
  const scene = new THREE.Scene();
  const all = items(id, quality, lay);
  const hero = path.at(330 + 52);
  const heroSide = hero.p.clone().addScaledVector(hero.lat, -1);
  const cams = {
    close: cam([heroSide.x + hero.tan.x * -14, hero.p.y + 1.7, heroSide.z + hero.tan.z * -14], [heroSide.x - hero.lat.x * 22 + hero.tan.x * 8, hero.p.y + 7, heroSide.z - hero.lat.z * 22 + hero.tan.z * 8], 55),
    medium: cam([hero.p.x + hero.lat.x * 40 + hero.tan.x * -60, hero.p.y + 9, hero.p.z + hero.lat.z * 40 + hero.tan.z * -60], [hero.p.x - hero.lat.x * 25, hero.p.y + 6, hero.p.z - hero.lat.z * 25], 50),
    wide: cam([hero.p.x + 210, hero.p.y + 95, hero.p.z + 260], [hero.p.x - 60, hero.p.y, hero.p.z - 80], 50)
  };
  let forest = null, legacy = null;
  if (variant === 'after') {
    await setupDay(scene, { hdr: L.hdr, sunDir: L.sun, fog: L.fog || ['#c4d1de', .0012], shadowSize: quality === 'ultra' ? 110 : 80, shadowRes: quality === 'ultra' ? 4096 : 2048, envI: id === 'spa' ? .6 : .75 });
    const tm = terrainMaterial({ grassCol: L.grass, grassScale: 6.5, macro: .3 });
    const ter = terrainMesh({
      w: 1100, d: 1100, nx: quality === 'ultra' ? 360 : 240, nz: quality === 'ultra' ? 360 : 240, height, material: tm,
      splat: (x, z, y, slope) => {
        const n = path.nearest(x, z);
        const dirt = sstep(.68, .78, fbm(x * .03, z * .03, 3)) * .6 + (n.d > 7.4 && n.d < 10.5 ? .9 : 0) + slope * 3;
        return [1, dirt, n.d < 8.2 ? 1.4 : 0, 0];
      }
    });
    scene.add(ter);
    forest = new Forest(all, quality, { shadows: true });
    scene.add(forest.group);
    scene.userData.forest = forest;
  } else {
    setupLegacyDay(scene, { sunDir: L.sun, fog: L.fog || ['#b9cadb', .0012] });
    const g = simGround('prado'); g.repeat.set(1, 1);
    const tm = new THREE.MeshLambertMaterial({ map: g });
    tm.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (modelMatrix * vec4(position,1.)).xz / 24.;'); };
    const ter = terrainMesh({ w: 1100, d: 1100, nx: 160, nz: 160, height, material: tm, splat: () => [1, 0, 0, 0] });
    scene.add(ter);
    legacy = legacyForest(all, simTreeAtlas());
    scene.add(legacy);
  }
  // pista
  const road = new THREE.Mesh(ribbon(path, -7, 7, { su: 1, sv: 1, across: 4, dy0: .02, dy1: .02 }), asphaltMat(1));
  road.receiveShadow = true; scene.add(road);
  for (const s of [-1, 1]) { const ln = new THREE.Mesh(ribbon(path, s * 6.6, s * 6.85, { dy0: .03, dy1: .03 }), paintMat()); ln.receiveShadow = true; scene.add(ln); }
  scene.userData.veg && (scene.userData.veg.trans = 1);
  const bundle = {
    scene, cams, exposure: id === 'spa' ? 1.05 : .95, bloom: { strength: .12, radius: .4, threshold: .95 },
    update(dt, t, camera, target) {
      followShadow(scene, target);
      if (forest) { applyVeg(scene); forest.update(camera); }
    },
    stats() {
      if (!forest) return { 'Árboles (tarjetas)': all.length.toLocaleString('es') };
      const s = forest.stats;
      return { 'LOD0 · 3D completo': s.lod0, 'LOD1 · 3D reducido': s.lod1, 'LOD2 · impostor': s.lod2, 'Triángulos vegetación': Math.round(s.tris).toLocaleString('es') };
    },
    setFeature(k, on) {
      if (!forest) return;
      if (k === 'shadows') forest.group.children.forEach(m => { if (m.material.type !== 'ShaderMaterial') m.castShadow = on; });
      if (k === 'impostors') { forest.dist.l1 = on ? (quality === 'ultra' ? 230 : 140) : 1e5; forest.update(bundle._cam, true); }
      if (k === 'translucency') { scene.userData.veg.trans = on ? 1 : 0; }
    },
    extra: forest ? {
      tint: (on) => forest.setTint(on),
      exaggerate: (on) => { forest.bias = on ? .3 : 1; forest.update(bundle._cam, true); },
      lodInfo: () => {
        const m = Object.values(forest.sets).map(s => `${s.model.sp.name}: ${s.model.tris.lod0.toLocaleString('es')} / ${s.model.tris.lod1.toLocaleString('es')} / 2 tri`);
        return m;
      },
      dist: forest.dist
    } : null,
    caption: variant === 'after'
      ? `<b>${L.label}.</b> Árboles procedurales con tronco, ramas jerárquicas y racimos de hojas con normales esféricas y translucidez. ${Object.keys(L.mix).map(k => SPECIES[k].name).join(', ')} + sotobosque. Rodales con especie dominante, claros y ejemplares sueltos. LOD0 → LOD1 → impostor de 8 vistas capturado del propio modelo, con fundido por tramado.`
      : `<b>Antes (juego actual).</b> Dos planos cruzados por árbol con el atlas pintado de 8 celdas, iluminación sin IBL, sombra solo en ±36 m.`,
    dispose() { if (forest) forest.dispose(); }
  };
  return bundle;
}
export const features = [
  { id: 'shadows', label: 'Sombras de vegetación', cost: 3, on: true, note: 'Proyección alfa en el mapa de sombras (LOD0+LOD1)' },
  { id: 'impostors', label: 'Impostores lejanos', cost: 1, on: true, note: 'Apagado = todo LOD1 hasta el horizonte (más triángulos)' },
  { id: 'translucency', label: 'Translucidez de hoja', cost: 1, on: true, note: 'Contraluz a través del follaje' }
];
