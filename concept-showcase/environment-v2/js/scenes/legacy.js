// "ANTES": réplica del tratamiento genérico del juego actual (texturas procedurales del propio juego, Lambert,
// gradas de cajas con tarjetas de público, boxes con el atlas de fachada, árboles de tarjetas cruzadas).
import * as THREE from 'three';
import { simGround, simAsphalt, simTreeAtlas, crowdTexture } from '/game/js/textures.js';
import { pitAtlas, PIT_UV } from '/game/js/envArt.js';
import { ribbon } from '../terrain.js';
import { legacyForest } from '../trees.js';
import { merge, box } from '../core.js';

export function legacyGround({ w = 2000, d = 2000, cx = 0, cz = 0, n = 120, height = () => 0, kind = 'prado' }) {
  const g = new THREE.PlaneGeometry(w, d, n, n); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + cx, z = p.getZ(i) + cz; p.setXYZ(i, x, height(x, z), z); }
  g.computeVertexNormals();
  const t = simGround(kind);
  const m = new THREE.MeshLambertMaterial({ map: t });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (modelMatrix * vec4(position,1.)).xz / 24.;'); };
  m.customProgramCacheKey = () => 'legacyGround';
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true;
  return mesh;
}
export function legacyRoad(path, W) {
  const t = simAsphalt(14, 74).clone(); t.needsUpdate = true;
  const g = ribbon(path, -W / 2, W / 2, { su: W, sv: 20, dy0: .03, dy1: .03, across: 2 });
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + .5);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t }));
  m.receiveShadow = true;
  return m;
}
// grada del juego: escalones de caja de color plano + filas de tarjetas de público + losa de cubierta
export function legacyStand({ length = 90, rows = 14, color = '#3f6fb3' } = {}) {
  const G = new THREE.Group();
  const parts = [];
  for (let i = 0; i < Math.ceil(rows / 2); i++) parts.push(box(length, 1.1 * (i + 1) + 2, 1.7, 0, (1.1 * (i + 1) + 2) / 2, i * 1.7 + .85));
  G.add(new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ color })));
  const crowd = crowdTexture(3);
  crowd.wrapS = THREE.RepeatWrapping; crowd.repeat.set(length / 12, 1);
  const cm = new THREE.MeshLambertMaterial({ map: crowd, transparent: true, alphaTest: .3, side: THREE.DoubleSide });
  for (let i = 0; i < Math.ceil(rows / 2); i++) { const c = new THREE.Mesh(new THREE.PlaneGeometry(length, .95), cm); c.position.set(0, 1.1 * (i + 1) + 2 + .45, i * 1.7 + .5); c.rotation.y = Math.PI; G.add(c); }
  const roofZ = Math.ceil(rows / 2) * 1.7;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 2, .4, roofZ + 3), new THREE.MeshLambertMaterial({ color: '#8e949b' }));
  roof.position.set(0, 1.1 * Math.ceil(rows / 2) + 2 + 6, roofZ / 2 - .5); G.add(roof);
  for (let x = -length / 2; x <= length / 2; x += 15) { const c = new THREE.Mesh(new THREE.BoxGeometry(.5, 1.1 * Math.ceil(rows / 2) + 8, .5), new THREE.MeshLambertMaterial({ color: '#777c82' })); c.position.set(x, (1.1 * Math.ceil(rows / 2) + 8) / 2, roofZ + .5); G.add(c); }
  return G;
}
// boxes del juego (atlas envArt.pitAtlas — el mismo que usa trackBuilder ahora)
export function legacyPits({ length = 120, night = false } = {}) {
  const G = new THREE.Group();
  const atl = pitAtlas(night);
  const mat = new THREE.MeshLambertMaterial({ map: atl.map, emissiveMap: atl.emissive, emissive: '#ffffff', emissiveIntensity: night ? 1.15 : .35 });
  const quad = (w, h, x, y, z, reg) => {
    const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, reg[0] + uv.getX(i) * (reg[2] - reg[0]), reg[1] + uv.getY(i) * (reg[3] - reg[1]));
    g.rotateY(Math.PI); g.translate(x, y, z); return g;
  };
  const parts = [], keys = ['garageOpen', 'garageOpen2', 'garageShut', 'garageHalf'];
  for (let x = -length / 2 + 6; x < length / 2; x += 12) parts.push(quad(12, 5, x, 2.5, -.01, PIT_UV[keys[((Math.floor(x * 7.3 + 100) % 4) + 4) % 4]]));
  parts.push(quad(length, 4, 0, 7, -1.5, PIT_UV.glass), quad(length, 1.3, 0, 9.6, -1.6, PIT_UV.fascia));
  G.add(new THREE.Mesh(merge(parts), mat));
  const body = new THREE.Mesh(new THREE.BoxGeometry(length, 10.3, 16), new THREE.MeshLambertMaterial({ color: '#b9bcc0' }));
  body.position.set(0, 5.15, 8.1); G.add(body);
  return G;
}
export function legacyTrees(items) { return legacyForest(items, simTreeAtlas()); }
