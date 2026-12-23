// 5 · Agua y grava: escapatoria de grava con volumen real (borde rebajado, cuenco, berma exterior elevada, surcos de
// rastrillo, rodadas de una salida de pista, montículos y piedras sueltas 3D), transiciones asfalto/grava/tierra/césped
// por pesos de mezcla, muro de neumáticos con cinta, y agua con profundidad (lago de Albert Park / río Santerno en Imola):
// color por columna de agua, orilla translúcida, espuma, reflexión plana y fondo visible.
import * as THREE from 'three';
import { rand, fbm, sstep, clamp, merge, box, canvasTex, addPatch } from '../core.js';
import { terrainMaterial, terrainMesh, Path, ribbon, asphaltMat, kerbMat, paintMat, fenceMat, fenceMeshGeo, fencePostsGeo } from '../terrain.js';
import { Forest, scatter } from '../trees.js';
import { waterSurface, waterTime, waterNormal } from '../water.js';
import { setupDay, setupLegacyDay, followShadow, applyVeg, V } from './common.js';
import { legacyGround, legacyRoad, legacyTrees } from './legacy.js';
import { simGravel } from '/game/js/textures.js';
import { createFormulaVehicle } from '/concept-showcase/js/vehicle.js';

const LOOK = {
  albertpark: {
    label: 'Albert Park · lago', water: 'lake', level: -.45, maxD: 3.6, TD: 34,
    sun: [-.5, .42, .55], sunI: 3.1, sunCol: '#ffe9c9', fog: ['#c9d3da', .0011],
    deep: '#0b3a44', shallow: '#4f8073', foam: '#eef2ee', depthK: .55, waveScale: 1, clarity: 1.1,
    grass: '#58733a', gravel: '#6d685e', sand: '#cdb68f', dirt: '#6d5a44', belt: ['#1d4f91', '#e7e5df'],
    mix: { eucalyptus: .55, plane: .3, oak: .15 },
    caption: 'Escapatoria de grava en la curva junto al lago: grava 7 cm por debajo de la escapatoria de asfalto, cuenco central, berma exterior de ~35 cm, surcos de rastrillo, rodadas de una salida de pista y piedras derramadas sobre el asfalto. Lago con color por profundidad, orilla de arena translúcida, espuma y reflexión plana.'
  },
  imola: {
    label: 'Imola · río Santerno', water: 'river', level: -1.1, maxD: 2.2, TD: 26,
    sun: [.35, .55, .6], sunI: 2.5, sunCol: '#fff3e2', fog: ['#c5ccd1', .0014],
    deep: '#2a3a2c', shallow: '#76704f', foam: '#e6e4da', depthK: .9, waveScale: .65, clarity: .6,
    grass: '#53703a', gravel: '#6b655a', sand: '#b9a789', dirt: '#5f4c3a', belt: ['#b82a2a', '#e7e5df'],
    mix: { poplar: .35, plane: .3, oak: .2, hornbeam: .15 },
    caption: 'Grava de Rivazza junto al Santerno: borde rebajado, berma, rastrillado, rodadas y piedras sueltas. Río con agua limosa (verde-pardo), corriente marcada, orillas empinadas de tierra y playas de canto rodado; la vegetación de ribera se refleja en la lámina.'
  }
};
export const circuits = Object.entries(LOOK).map(([id, l]) => ({ id, label: l.label }));
export const features = [
  { id: 'planar', label: 'Reflexión plana del agua', cost: 3, on: true, note: 'Segundo render de la escena (RT 1024² / 2048²)' },
  { id: 'foam', label: 'Espuma de orilla', cost: 1, on: true, note: 'Ruido en el shader del agua' },
  { id: 'pebbles', label: 'Piedras sueltas 3D', cost: 2, on: true, note: 'Instancias: 2.500 (Alta) / 8.000 (Ultra)' },
  { id: 'rake', label: 'Surcos de rastrillo', cost: 1, on: true, note: 'Normal procedural en el shader de la grava' },
  { id: 'car', label: 'Coche varado en la grava', cost: 2, on: true, note: 'Modelo Wave 1 (~230 mallas); excluido del reflejo' }
];

const W = 13, ROW = 3;
function layout() {
  const path = new Path([V(-330, 0, 0), V(-140, 0, 0), V(-40, 0, 4), V(25, 0, 28), V(62, 0, 80), V(78, 0, 160), V(84, 0, 330)], { step: 1 });
  // vértice de la curva = máxima curvatura
  let best = 0, sA = 0;
  for (let i = 5; i < path.frames.length - 5; i++) {
    const a = path.frames[i - 5].tan, b = path.frames[i + 5].tan, k = 1 - (a.x * b.x + a.z * b.z);
    if (k > best) { best = k; sA = path.frames[i].s; }
  }
  return { path, sA };
}

export async function build(id, variant, quality) {
  const L = LOOK[id], after = variant === 'after', ultra = quality === 'ultra';
  const scene = new THREE.Scene();
  const { path, sA } = layout();
  const r = rand(id === 'imola' ? 77 : 55);
  const P = (s, lat, y = 0) => { const f = path.at(s); const p = f.p.clone().addScaledVector(f.lat, lat); p.y += y; return p; };

  // ---------------------------------------------------------------- escapatoria: dominio (s, lateral) y perfil
  const t0 = sA - 62, t1 = sA + 78, TD = L.TD;
  const depthAtS = (s) => TD * sstep(t0, t0 + 42, s) * (1 - sstep(t1 - 34, t1, s));
  const edge0 = W / 2 + ROW;                                   // borde interior de la grava (metros desde el eje)
  // rodadas: dos salidas de pista (coordenadas s, lateral → mundo), cada una con dos huellas de rueda
  const exits = [
    { s: sA - 18, len: 46, reach: .74, w: 1.62 },
    { s: sA + 6, len: 30, reach: .45, w: 1.62 }
  ];
  const rutTracks = [];
  for (const e of exits) {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, s = e.s + e.len * t;
      const lat = -(W / 2 - 1) - (ROW + 1 + depthAtS(s) * e.reach) * Math.pow(t, 1.25);
      pts.push(P(s, lat));
    }
    for (const side of [-1, 1]) {
      const tr = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
        tr.push([pts[i].x + (-dz / l) * side * e.w / 2, pts[i].z + (dx / l) * side * e.w / 2]);
      }
      rutTracks.push(tr);
    }
    e.end = pts[pts.length - 1]; e.dir = pts[pts.length - 1].clone().sub(pts[pts.length - 4]).normalize();
  }
  const rutDist = (x, z) => {
    let best = 1e9;
    for (const tr of rutTracks) for (let i = 0; i < tr.length - 1; i++) {
      const [ax, az] = tr[i], [bx, bz] = tr[i + 1], vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz));
      const d = Math.hypot(ax + vx * t - x, az + vz * t - z); if (d < best) best = d;
    }
    return best;
  };
  // perfil de la grava: m = metros desde el borde interior, u = 0..1 hasta el borde exterior
  const trapY = (x, z, m, u) => {
    const lip = .02 - .09 * sstep(0, .45, m);                     // escalón asfalto → grava (≈7 cm)
    const dish = -.08 * Math.sin(Math.PI * clamp(u / .9));         // cuenco central
    const berm = .36 * sstep(.84, .95, u) * (1 - sstep(.965, 1, u)); // berma exterior elevada
    const out = .09 * sstep(.95, 1, u);
    const inner = sstep(0, .05, u) * (1 - sstep(.8, .9, u));
    const mound = ((fbm(x * .22, z * .22, 3) - .5) * .09 + (fbm(x * .05 + 3, z * .05, 2) - .5) * .07) * inner;
    const rd = rutDist(x, z);
    const rut = rd < .24 ? -.055 * (1 - (rd / .24) ** 2) : rd < .5 ? .022 * Math.sin((rd - .24) / .26 * Math.PI) : 0;
    return { y: lip + dish + berm + out + mound + rut * inner * 1.2, rut: rd < .5 ? 1 - rd / .5 : 0 };
  };
  const trapAt = (x, z) => {
    const n = path.nearest(x, z), s = n.f.s, dep = depthAtS(s);
    if (n.lat > -edge0 + .2 || dep < .5) return null;
    const m = -n.lat - edge0, u = m / dep;
    return u <= 1.0 ? { m, u, s } : { m, u, s, outside: true };
  };

  // ---------------------------------------------------------------- agua: lago o río
  let waterT, waterBox, focus;
  if (L.water === 'lake') {
    const sC = sA + 40, f = path.at(sC);
    const C = f.p.clone().addScaledVector(f.lat, -(edge0 + TD + 60));
    const rx = 150, rz = 46, ang = Math.atan2(f.tan.z, f.tan.x), ca = Math.cos(ang), sa = Math.sin(ang);
    waterT = (x, z) => {
      const dx = x - C.x, dz = z - C.z, a = (dx * ca + dz * sa) / rx, b = (-dx * sa + dz * ca) / rz;
      return 1 - Math.sqrt(a * a + b * b) + (fbm(x * .02, z * .02, 3) - .5) * .16;
    };
    const ex = Math.abs(rx * ca) + Math.abs(rz * sa), ez = Math.abs(rx * sa) + Math.abs(rz * ca);
    waterBox = { cx: C.x, cz: C.z, w: 2 * ex + 60, d: 2 * ez + 60 };
    focus = C.clone();
  } else {
    const pts = [];
    const f0 = path.frames[0], fE = path.frames[path.frames.length - 1];
    const off = (s) => -(edge0 + TD + 32 + 8 * Math.sin(s * .014));
    pts.push(f0.p.clone().addScaledVector(f0.lat, off(0)).addScaledVector(f0.tan, -420));
    for (let s = 0; s <= path.length; s += 14) pts.push(P(s, off(s)));
    pts.push(fE.p.clone().addScaledVector(fE.lat, off(path.length)).addScaledVector(fE.tan, 420));
    pts.forEach(p => p.y = 0);
    const river = new Path(pts, { step: 3 });
    waterT = (x, z) => { const n = river.nearest(x, z); const hw = 15 + (fbm(x * .01, z * .01, 2) - .5) * 9; return 1 - n.d / hw + (fbm(x * .05, z * .05, 2) - .5) * .12; };
    const c = P(sA, -(edge0 + TD + 40));
    const tc = P(sA + 5, -(edge0 + TD * .5)); focus = river.nearest(tc.x, tc.z).f.p.clone();
    waterBox = { cx: c.x, cz: c.z, w: 760, d: 760 };
  }
  const bankW = L.water === 'lake' ? .26 : .75;
  const ground = (x, z) => {
    const n = path.nearest(x, z);
    return (fbm(x * .008, z * .008, 3) - .45) * 7 * sstep(W / 2 + 30, W / 2 + 120, n.d);
  };
  const heightAt = (x, z) => {
    let h = ground(x, z);
    const n = path.nearest(x, z);
    h = h * sstep(W / 2 + 1, W / 2 + 10, n.d) - .08 * (1 - sstep(W / 2 + 1, W / 2 + 10, n.d));
    const tr = trapAt(x, z);
    if (tr && !tr.outside) h = Math.min(h, -.5 + .5 * sstep(.92, 1, tr.u));
    const t = waterT(x, z);
    if (t > -bankW) {
      const bank = sstep(-bankW, 0, t);
      h = h + (L.level + .12 - h) * bank;                      // talud hacia la orilla
      if (t > 0) h = L.level + .12 - L.maxD * Math.pow(sstep(0, .55, t), .8) - .25 * sstep(0, .04, t);
    }
    return h;
  };
  const splatAt = (x, z, y, sl) => {
    const n = path.nearest(x, z), t = waterT(x, z);
    let g = 1, d = 0, gr = 0, sd = 0;
    // tierra gastada junto a la pista y en las salidas de las rodadas
    d += sstep(.58, .74, fbm(x * .09, z * .09, 3)) * (1 - sstep(W / 2 + 1, W / 2 + 6, n.d)) * 1.3;
    d += sl * 2.2;
    // grava derramada fuera de la berma
    const tr = trapAt(x, z);
    if (tr && tr.outside) { const k = 1 - sstep(.0, 3.5 + fbm(x * .3, z * .3, 2) * 3, tr.m - depthAtS(tr.s)); gr += k * 1.6; }
    // orilla: arena (lago) o canto rodado y tierra (río); fondo visible bajo el agua
    if (L.water === 'lake') { sd += sstep(-.12, -.04, t) * 1.8; d += sstep(.05, .25, t) * .6; }
    else { gr += sstep(-.18, -.02, t) * sstep(.55, .75, fbm(x * .04, z * .04, 2) + .3) * 1.5; d += sstep(-.5, -.1, t) * 1.2; }
    if (y < L.level - .2) { g = 0; }
    return [g, d, gr, sd];
  };

  // ---------------------------------------------------------------- árboles
  const items = scatter({
    area: [waterBox.cx - 520, waterBox.cz - 520, waterBox.cx + 520, waterBox.cz + 520], count: ultra ? 2600 : 1800, mix: L.mix, seed: id === 'imola' ? 61 : 51,
    avoid: (x, z) => { const n = path.nearest(x, z); if (n.d < W / 2 + 22) return true; const tr = trapAt(x, z); if (tr && tr.m < depthAtS(tr.s) + (L.water === 'lake' ? 34 : 12)) return true; return waterT(x, z) > (L.water === 'lake' ? -.08 : -.25); },
    height: heightAt, groups: .85, density: (x, z) => sstep(.3, .5, fbm(x * .006 + 5, z * .006, 3)) * .9 + .1 + (L.water === 'river' ? sstep(-1.6, -.3, waterT(x, z)) * .6 : 0)
  });

  let water = null, pebbles = null, trapMat = null, car = null, forest = null;
  const st = {};
  if (after) {
    await setupDay(scene, { hdr: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', sunDir: L.sun, sunI: L.sunI, sunCol: L.sunCol, fog: L.fog, shadowSize: ultra ? 70 : 55, shadowRes: ultra ? 4096 : 2048, envI: .75 });
    const tmLook = { grassCol: L.grass, gravCol: L.gravel, sandCol: L.sand, dirtCol: L.dirt, macro: .3, gravScale: 1.6 };
    const tw = 1100, tn = ultra ? 440 : 330;
    scene.add(terrainMesh({ w: tw, d: tw, cx: waterBox.cx * .5, cz: waterBox.cz * .5, nx: tn, nz: tn, height: heightAt, splat: splatAt, material: terrainMaterial(tmLook) }));
    // pista, líneas, escapatoria de asfalto, pianos
    const road = new THREE.Mesh(ribbon(path, -W / 2, W / 2, { across: 6, dy0: .03, dy1: .03 }), asphaltMat(1)); road.receiveShadow = true; scene.add(road);
    for (const s of [-1, 1]) scene.add(new THREE.Mesh(ribbon(path, s * (W / 2 - .45), s * (W / 2 - .2), { dy0: .04, dy1: .04 }), paintMat()));
    const ro = new THREE.Mesh(ribbon(path, -W / 2, -edge0, { across: 2, dy0: .03, dy1: .02, s0: t0 - 30, s1: t1 + 30 }), asphaltMat(1.3, 7)); ro.receiveShadow = true; scene.add(ro);
    const km = kerbMat();
    for (const [s0, s1, sd, saw] of [[sA - 40, sA + 46, -1, true], [sA - 22, sA + 18, 1, false]]) {
      const g = ribbon(path, sd * (W / 2 - .1), sd * (W / 2 + 1.5), { s0, s1, across: 4, profile: (u, s) => saw ? .03 + u * .05 + ((s % 1.5) / 1.5) * .025 * u : .03 + Math.sin(u * Math.PI) * .06 });
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) / 2);
      const m = new THREE.Mesh(g, km); m.receiveShadow = true; m.castShadow = true; scene.add(m);
    }
    // malla densa de la grava
    const ds = ultra ? .32 : .5, cols = ultra ? 200 : 130;
    const Pp = [], UV = [], Sp = [], Col = [], Rk = [], Ld = [], I = [];
    let rows = 0;
    for (let s = t0; s <= t1; s += ds, rows++) {
      const f = path.at(s), dep = Math.max(depthAtS(s), .02);
      for (let k = 0; k <= cols; k++) {
        const u = k / cols, m = u * dep, lat = -(edge0 + m);
        const p = f.p.clone().addScaledVector(f.lat, lat);
        const ty = trapY(p.x, p.z, m, u);
        Pp.push(p.x, ty.y, p.z); UV.push(lat, s);
        const dusty = sstep(.9, .96, u) * (1 - sstep(.975, 1, u));
        Sp.push(0, ty.rut * .35 + dusty * .5 + sstep(.75, .95, fbm(p.x * .07, p.z * .07, 2)) * .25, 1, 0);
        const c = (1 - ty.rut * .22) * (.97 + r() * .06) * (1 + dusty * .06);
        Col.push(c, c, c * .99);
        Rk.push(-lat, (1 - ty.rut) * sstep(.04, .12, u) * (1 - sstep(.8, .88, u)), 0);
        Ld.push(f.lat.x, 0, f.lat.z);
      }
    }
    for (let i = 0; i < rows - 1; i++) for (let k = 0; k < cols; k++) {
      const a = i * (cols + 1) + k, b = a + 1, c = a + cols + 1, d = c + 1;
      I.push(a, c, b, b, c, d);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    tg.setAttribute('aSplat', new THREE.Float32BufferAttribute(Sp, 4));
    tg.setAttribute('color', new THREE.Float32BufferAttribute(Col, 3));
    tg.setAttribute('aRake', new THREE.Float32BufferAttribute(Rk, 3));
    tg.setAttribute('aLatDir', new THREE.Float32BufferAttribute(Ld, 3));
    tg.setIndex(I); tg.computeVertexNormals();
    // la normal debe apuntar arriba: si el orden quedó invertido, se corrige
    if (tg.attributes.normal.getY(Math.floor(tg.attributes.normal.count / 2)) < 0) { const ix = tg.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } tg.computeVertexNormals(); }
    trapMat = terrainMaterial(tmLook); trapMat.vertexColors = true;
    const rakeU = { uRakeOn: { value: 1 } }; trapMat.userData.rakeU = rakeU;
    addPatch(trapMat, 'rake', (sh) => {
      Object.assign(sh.uniforms, rakeU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRake, aLatDir; varying vec3 vRake, vLatDir;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRake = aRake; vLatDir = aLatDir;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRake, vLatDir; uniform float uRakeOn; float rkMask, rkPh;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          // surcos de rastrillo paralelos al trazado (paso ~0.5 m, ondulados); se apagan con la distancia para evitar aliasing
          rkPh = vRake.x * 12.566 + sin(vLWP.x * .21 + vLWP.z * .17) * 1.4;
          rkMask = vRake.y * uRakeOn * (1. - smoothstep(18., 55., length(vViewPosition)));
          diffuseColor.rgb *= 1. - rkMask * .1 * (.5 + .5 * sin(rkPh));
          // piedras individuales (celdas de ~7 cm): tono por piedra y juntas oscuras, solo de cerca
          {
            vec2 gp = vLWP.xz * 14., gi = floor(gp), gf = fract(gp); float bd = 8., bid = 0.;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              vec2 o = vec2(float(i), float(j)), h = gi + o;
              vec2 c = o + vec2(fract(sin(dot(h, vec2(12.9898, 78.233))) * 43758.5), fract(sin(dot(h, vec2(39.3468, 11.135))) * 43758.5)) - gf;
              float d = dot(c, c); if (d < bd) { bd = d; bid = fract(sin(dot(h, vec2(7.13, 3.7))) * 9631.1); }
            }
            float fs = 1. - smoothstep(5., 24., length(vViewPosition));
            diffuseColor.rgb *= mix(1., (.7 + bid * .55) * (1. - smoothstep(.2, .5, bd) * .3), fs);
          }`)
        .replace('#include <lights_fragment_begin>', `{
          vec3 ld = normalize((viewMatrix * vec4(vLatDir, 0.)).xyz);
          normal = normalize(normal + ld * cos(rkPh) * .38 * rkMask);
        }
        #include <lights_fragment_begin>`);
    });
    const trap = new THREE.Mesh(tg, trapMat); trap.receiveShadow = true; scene.add(trap);
    st.trapV = tg.attributes.position.count;

    // piedras sueltas 3D: sobre la grava cerca del borde y derramadas sobre el asfalto
    const nP = ultra ? 8000 : 2500;
    const pg = new THREE.IcosahedronGeometry(1, 0); const pp = pg.attributes.position, pr = rand(3);
    const jit = new Map();
    for (let i = 0; i < pp.count; i++) { const k = pp.getX(i).toFixed(3) + pp.getY(i).toFixed(3) + pp.getZ(i).toFixed(3); if (!jit.has(k)) jit.set(k, .75 + pr() * .45); const j = jit.get(k); pp.setXYZ(i, pp.getX(i) * j, pp.getY(i) * j * .62, pp.getZ(i) * j); }
    pg.computeVertexNormals();
    pebbles = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .82, metalness: 0 }), nP);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), Pv = new THREE.Vector3(), C = new THREE.Color(), base = new THREE.Color(L.gravel);
    for (let i = 0; i < nP; i++) {
      const spill = i < nP * .3;
      const s = sA - 45 + r() * 100;
      let lat, y;
      if (spill) { const k = Math.pow(r(), 2.2); lat = -(edge0 - k * (ROW + 4)); y = .03; }
      else { const m = Math.pow(r(), 1.6) * Math.min(14, depthAtS(s)); lat = -(edge0 + m); }
      const f = path.at(s); Pv.copy(f.p).addScaledVector(f.lat, lat).addScaledVector(f.tan, (r() - .5) * 1.2);
      if (!spill) { const m = -lat - edge0, dep = Math.max(depthAtS(s), .1); y = trapY(Pv.x, Pv.z, m, m / dep).y; }
      const sz = .018 + Math.pow(r(), 3) * .05;
      Pv.y = y + sz * .25;
      E.set(r() * 6.28, r() * 6.28, r() * 6.28); Q.setFromEuler(E); S.set(sz * (.8 + r() * .5), sz, sz * (.8 + r() * .5));
      M.compose(Pv, Q, S); pebbles.setMatrixAt(i, M);
      const v = .7 + r() * .55; C.copy(base).multiplyScalar(v); if (r() < .2) C.offsetHSL(0, -.05, -.12);
      pebbles.setColorAt(i, C);
    }
    pebbles.castShadow = false; pebbles.receiveShadow = true; pebbles.layers.set(1); scene.add(pebbles);
    st.pebbles = nP;

    // muro de neumáticos con cinta + valla de captura, en la zona profunda
    const wS0 = sA - 34, wS1 = sA + 16;
    const wallPts = [];
    for (let s = wS0; s <= wS1; s += 4) wallPts.push(P(s, -(edge0 + depthAtS(s) + 2.2)));
    wallPts.forEach(p => p.y = 0);
    const wp = new Path(wallPts, { step: .62 });
    const tyreG = new THREE.TorusGeometry(.29, .115, 4, 8); tyreG.rotateX(Math.PI / 2);
    const nT = Math.floor(wp.length / .62) * 2 * 4;
    const tyres = new THREE.InstancedMesh(tyreG, new THREE.MeshStandardMaterial({ color: '#17181a', roughness: .86 }), nT);
    let ti = 0;
    for (let s = .31; s < wp.length && ti < nT; s += .62) for (let row = 0; row < 2; row++) for (let h = 0; h < 4; h++) {
      const f = wp.at(s); Pv.copy(f.p).addScaledVector(f.lat, -row * .62); Pv.y = heightAt(Pv.x, Pv.z) + .12 + h * .23;
      M.makeTranslation(Pv.x, Pv.y, Pv.z); tyres.setMatrixAt(ti++, M);
    }
    tyres.count = ti; tyres.castShadow = true; tyres.receiveShadow = true; tyres.layers.set(1); scene.add(tyres);
    st.tyres = ti;
    const beltT = canvasTex('belt_' + id, 256, 32, (g, w, h) => {
      for (let i = 0; i < 4; i++) { g.fillStyle = L.belt[i % 2]; g.fillRect(i * w / 4, 0, w / 4, h); }
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
      const rr = rand(4); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${rr() * .12})`; g.fillRect(rr() * w, rr() * h, 2 + rr() * 6, 1); }
    });
    const beltG = fenceMeshGeo(wp, .38, 1.0, { dy0: .02, dy1: .02 });
    const buv = beltG.attributes.uv; for (let i = 0; i < buv.count; i++) buv.setXY(i, buv.getX(i) * 1.4 / 16, buv.getY(i) > 0 ? 1 : 0);
    const belt = new THREE.Mesh(beltG, new THREE.MeshStandardMaterial({ map: beltT, roughness: .7, side: THREE.DoubleSide }));
    belt.castShadow = true; belt.receiveShadow = true; scene.add(belt);
    scene.add(new THREE.Mesh(fenceMeshGeo(wp, -2.4, 4.2, { dy0: 0, dy1: 0 }), fenceMat()));
    const posts = new THREE.Mesh(merge(fencePostsGeo(wp, -2.4, 4.4, { every: 4 })), new THREE.MeshStandardMaterial({ color: '#8b9096', roughness: .45, metalness: .8 }));
    posts.castShadow = true; scene.add(posts);

    // agua
    const wb = waterBox, cell = L.water === 'lake' ? 2 : 2.6;
    water = waterSurface({
      w: wb.w, d: wb.d, cx: wb.cx, cz: wb.cz, nx: Math.round(wb.w / cell), nz: Math.round(wb.d / cell), level: L.level,
      depthAt: (x, z) => L.level - heightAt(x, z), deep: L.deep, shallow: L.shallow, foam: L.foam, depthK: L.depthK, foamW: L.water === 'lake' ? .9 : .6,
      planar: true, res: ultra ? 2048 : 1024, waveScale: L.waveScale, clarity: L.clarity, rough: .06, envI: .9
    });
    scene.add(water.group);
    // rocas de escollera en la orilla más cercana a la pista
    const rg = new THREE.IcosahedronGeometry(1, 1); const rp = rg.attributes.position, rq = rand(8), rj = new Map();
    for (let i = 0; i < rp.count; i++) { const k = rp.getX(i).toFixed(3) + rp.getY(i).toFixed(3) + rp.getZ(i).toFixed(3); if (!rj.has(k)) rj.set(k, .7 + rq() * .5); const j = rj.get(k); rp.setXYZ(i, rp.getX(i) * j, rp.getY(i) * j * .7, rp.getZ(i) * j); }
    rg.computeVertexNormals();
    const rocks = []; for (let i = 0; i < 4000 && rocks.length < (ultra ? 220 : 140); i++) {
      const x = wb.cx + (r() - .5) * wb.w * .8, z = wb.cz + (r() - .5) * wb.d * .8, t = waterT(x, z);
      if (t < -.05 || t > .03) continue;
      if (path.nearest(x, z).d > (L.water === 'lake' ? edge0 + TD + 150 : edge0 + TD + 110)) continue;
      rocks.push([x, z, .35 + r() * .8]);
    }
    const rockM = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ color: id === 'imola' ? '#8d8676' : '#7d7a74', roughness: .9 }), rocks.length);
    rocks.forEach(([x, z, s], i) => { E.set(r(), r() * 6.28, r() * .4); Q.setFromEuler(E); S.set(s * (1 + r() * .5), s, s); Pv.set(x, heightAt(x, z) + s * .2, z); M.compose(Pv, Q, S); rockM.setMatrixAt(i, M); });
    rockM.castShadow = true; rockM.receiveShadow = true; scene.add(rockM);
    st.rocks = rocks.length;

    forest = new Forest(items, quality, { shadows: true });
    scene.add(forest.group); scene.userData.forest = forest;
    // coche varado al final de la rodada larga
    try {
      const c = await createFormulaVehicle({});
      car = c.root; const e = exits[0];
      car.position.copy(e.end); car.position.y = trapY(e.end.x, e.end.z, 0, .5).y - .04;
      car.rotation.y = Math.atan2(e.dir.x, e.dir.z);
      car.traverse(o => { o.layers.set(1); if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(car);
    } catch (err) { console.warn(err); }
  } else {
    // ANTES: tratamiento del juego (suelo Lambert, grava plana simGravel con su escala, agua plana de color único)
    setupLegacyDay(scene, { sunDir: L.sun });
    scene.add(legacyGround({ w: 1100, d: 1100, cx: waterBox.cx * .5, cz: waterBox.cz * .5, n: 220, height: (x, z) => { const tr = trapAt(x, z); return tr && !tr.outside ? Math.min(heightAt(x, z), -.1) : heightAt(x, z); } }));
    scene.add(legacyRoad(path, W));
    const gt = simGravel().clone(); gt.needsUpdate = true; gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
    const gg = ribbon(path, -W / 2, -(edge0 + TD), { across: 8, dy0: .02, dy1: .02, s0: t0 + 10, s1: t1 - 8, su: 6, sv: 6 });
    const gm = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ map: gt })); gm.receiveShadow = true; scene.add(gm);
    const wn = waterNormal().clone(); wn.needsUpdate = true; wn.wrapS = wn.wrapT = THREE.RepeatWrapping; wn.repeat.set(240, 240);
    const wg = new THREE.PlaneGeometry(2200, 2200); wg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshStandardMaterial({ color: '#132a33', roughness: .2, metalness: .02, normalMap: wn, normalScale: new THREE.Vector2(.22, .22), envMapIntensity: .55 });
    const wmesh = new THREE.Mesh(wg, wm); wmesh.position.set(waterBox.cx, L.level, waterBox.cz); wmesh.renderOrder = 2; scene.add(wmesh);
    scene.add(legacyTrees(items));
  }

  return {
    scene,
    cams: (() => {
      const tc = P(sA + 6, -(edge0 + TD * .5)), fw = focus.clone(); fw.y = L.level;
      const away = new THREE.Vector3(fw.x - tc.x, 0, fw.z - tc.z).normalize();
      const shore = L.water === 'lake' ? 30 : 7;
      return {
        close: (() => {
          // desde la franja entre berma y orilla: barrer desde la dirección de la pista hacia fuera hasta encontrar agua
          const pos = P(sA + 36, -(edge0 + depthAtS(sA + 36) + 4.5), 2.3), f = path.at(sA + 36);
          let tgt = P(sA + 76, -(edge0 + depthAtS(sA + 76) + 8), -.6);
          search: for (let a = .15; a < 1.5; a += .06) for (let d = 26; d < 90; d += 4) {
            const dx = f.tan.x * Math.cos(a) - f.lat.x * Math.sin(a), dz = f.tan.z * Math.cos(a) - f.lat.z * Math.sin(a);
            const x = pos.x + dx * d, z = pos.z + dz * d;
            if (waterT(x, z) > .3) { tgt = V(x, L.level, z); break search; }
          }
          return { pos, target: tgt, fov: 60 };
        })(),
        medium: { pos: fw.clone().addScaledVector(away, shore).setY(L.level + 3.2), target: tc.clone().setY(.5), fov: 55 },
        wide: { pos: P(sA - 150, 70, 62), target: tc.clone().lerp(fw, .45).setY(-2), fov: 50 }
      };
    })(),
    exposure: .95, bloom: { strength: .1, radius: .4, threshold: .95 },
    update(dt, t, camera, target) { camera.layers.enable(1); waterTime.value = t; followShadow(scene, target); if (forest) { applyVeg(scene); forest.update(camera); } },
    stats() {
      if (!after) return {};
      return { 'Malla de grava (vértices)': st.trapV.toLocaleString('es'), 'Piedras · neumáticos · rocas': `${st.pebbles} · ${st.tyres} · ${st.rocks}` };
    },
    setFeature(k, on) {
      if (!after) return;
      if (k === 'planar' && water) water.setPlanar(on);
      if (k === 'foam' && water) water.setFoam(on);
      if (k === 'pebbles' && pebbles) pebbles.visible = on;
      if (k === 'rake' && trapMat) trapMat.userData.rakeU.uRakeOn.value = on ? 1 : 0;
      if (k === 'car' && car) car.visible = on;
    },
    caption: after ? `<b>${L.label}.</b> ${L.caption}` : '<b>Antes (juego actual).</b> Grava plana con la textura procedural del juego al ras del césped, sin borde ni berma; agua como plano de color único con normal en mosaico, sin profundidad, orilla ni espuma.',
    dispose() { forest?.dispose(); water?.refl?.getRenderTarget?.().dispose(); }
  };
}
