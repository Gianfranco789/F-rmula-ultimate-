// [envLab] Arquitectura y gradas.
// Original: gradas de bloques escalonados con una tarjeta de público por grada y cubierta plana sobre pilares.
// Experimental, en los MISMOS módulos de grada que coloca trackBuilder (posición, lado, profundidad y altura
// reales; nada se mueve hacia la pista):
//   · graderío de hormigón con filas de 0,85 m (contrahuella real), podio frontal con banda publicitaria,
//     pasillos de escalera cada 12 m con barandilla y muros laterales;
//   · asientos individuales INSTANCIADOS (una malla por grada, culling por distancia) con ocupación parcial;
//     el público reutiliza el atlas original por tramos de 6 m (no todas las filas llenas);
//   · cubierta en voladizo de acero: pilares traseros, cerchas (cordones + diagonales), chapa nervada,
//     faldón publicitario y, de noche, tiras de luz bajo la cubierta.
// Sin luces nuevas, sin transparencia; solo las cerchas proyectan sombra (dentro de la caja de 36 m del jugador).
import * as THREE from 'three';
import { LabGeo, rand, canvasTex } from './common.js';
import { pintarSocio } from '../socios.js';

const BRANDS = Array(6).fill('FORMULA ULTIMATE');   // sólo si no carga la lámina de socios

function cladTex() {
  return canvasTex('lab_clad', 256, 256, (g, w) => {
    g.fillStyle = '#b7bcc2'; g.fillRect(0, 0, w, w);
    for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, 0, 3, w); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + 9, 0, 4, w); }
    const r = rand(4); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(60,58,52,${r() * .06})`; g.fillRect(r() * w, r() * w, 2, 6 + r() * 20); }
  });
}
function adTex() {
  return canvasTex('lab_ads', 1024, 256, (g, w, h) => {
    const rows = 4, rh = h / rows;
    const cols = [['#e85b32', '#ffffff'], ['#101418', '#ffd400'], ['#1d3f8c', '#ffffff'], ['#f2f2ee', '#c8102e'], ['#0e7c5a', '#ffffff'], ['#121212', '#e8e8ea']];
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) {
      const c = cols[(r * 2 + k) % cols.length], b = BRANDS[(r * 2 + k) % BRANDS.length]; if (pintarSocio(g, r * 2 + k, k * w / 2, r * rh, w / 2, rh)) continue;
      g.fillStyle = c[0]; g.fillRect(k * w / 2, r * rh, w / 2, rh);
      g.fillStyle = c[1]; g.font = `900 ${rh * .52}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(b, k * w / 2 + w / 4, r * rh + rh / 2 + 2);
    }
  });
}
function concTex() {
  return canvasTex('lab_standconc', 256, 256, (g, w) => {
    const r = rand(12);
    g.fillStyle = '#b4b1aa'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 1500; i++) { const v = 140 + r() * 60; g.fillStyle = `rgba(${v},${v * .99},${v * .96},.22)`; g.fillRect(r() * w, r() * w, 1 + r() * 3, 1 + r() * 3); }
    for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(50,48,44,${.04 + r() * .05})`; g.fillRect(0, r() * w, w, 1 + r() * 3); }
  });
}

export async function create(ctx) {
  const { track, lab, root, quality } = ctx;
  const stands = lab.stands;
  const origMeshes = ['pista_gradas_struct', 'pista_gradas_atlas'].map(n => track.group.getObjectByName(n)).filter(Boolean);
  if (!stands.length) return { note: 'sin gradas en este circuito', enable() { }, disable() { }, dispose() { }, info: () => ({}) };
  const { pts, side, tan } = track;
  const night = lab.night || lab.dusk;
  const P = (i, lat, dy = 0) => [pts[i].x + side[i].x * lat, pts[i].y + dy, pts[i].z + side[i].z * lat];
  const group = new THREE.Group(); group.name = 'envLab_arch'; group.visible = false; root.add(group);

  const conc = new LabGeo(), steel = new LabGeo(), clad = new LabGeo(), ads = new LabGeo(), crowd = new LabGeo(), glow = new LabGeo();
  const r = rand(91);
  const seatSets = new Map(); // id de grada → { list, center }
  const C3 = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
  // quad orientado: esquinas (4×[x,y,z]) con normal y uv
  // quad orientado: la cara frontal (winding antihorario) siempre coincide con la normal indicada
  const quad = (G, q, n, uv, col = [1, 1, 1]) => {
    const ux = q[1][0] - q[0][0], uy = q[1][1] - q[0][1], uz = q[1][2] - q[0][2], vx = q[2][0] - q[0][0], vy = q[2][1] - q[0][1], vz = q[2][2] - q[0][2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
    const ids = q.map((p, k) => G.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[k][0], uv[k][1], ...col));
    if (flip) G.quad(ids[0], ids[3], ids[2], ids[1]); else G.quad(ids[0], ids[1], ids[2], ids[3]);
  };

  const occupancy = lab.night ? .55 : .72;
  let nSeats = 0;
  for (const m of stands) {
    const { i, s, k, n, latF, latB, fy, rise, depth, segL } = m;
    const t = tan[i], sd = side[i];
    const ox = sd.x * s, oz = sd.z * s; // hacia fuera (lejos de la pista)
    const yaw = Math.atan2(t.x, t.z);
    const rowD = .85, nR = Math.max(6, Math.floor(depth / rowD)), rh = rise / nR, dd = depth / nR;
    const yA = fy + 1.4;
    const seatHex = m.seat;
    const key = m.i0 + ':' + s;
    if (!seatSets.has(key)) seatSets.set(key, { list: [], cx: 0, cz: 0, n: 0, seat: seatHex, st: m });
    const set = seatSets.get(key);
    // podio frontal (muro) + banda publicitaria
    {
      const [x, , z] = P(i, latF + s * .2);
      conc.box(x, fy - .4, z, .4, 1.8, segL, yaw, [.9, .9, .88], 2);
      const [ax, , az] = P(i, latF - s * .02);
      const kb = (k + i) % 8, u0 = (kb % 2) * .5, v0 = 1 - ((kb >> 1) % 4 + 1) / 4, v1 = v0 + .25;
      const a = [ax - t.x * segL / 2, fy + .25, az - t.z * segL / 2], b = [ax + t.x * segL / 2, fy + .25, az + t.z * segL / 2];
      const flip = s > 0;
      quad(ads, [a, b, [b[0], fy + 1.25, b[2]], [a[0], fy + 1.25, a[2]]], [-ox, 0, -oz], flip ? [[u0 + .5, v0], [u0, v0], [u0, v1], [u0 + .5, v1]] : [[u0, v0], [u0 + .5, v0], [u0 + .5, v1], [u0, v1]]);
    }
    // filas de graderío (huella + contrahuella)
    for (let rr = 0; rr < nR; rr++) {
      const lat0 = latF + s * rr * dd, top = yA + (rr + 1) * rh;
      const [x, , z] = P(i, lat0 + s * dd / 2);
      const shade = .86 + (rr % 2) * .05;
      conc.box(x, fy - .3, z, dd + .02, top - fy + .3, segL, yaw, [shade, shade, shade * .98], 2);
      // asientos: cada 0,5 m salvo en los pasillos (cada 12 m)
      for (let a = -segL / 2 + .45; a < segL / 2 - .3; a += .5) {
        const aisle = Math.abs(((a + segL / 2) % 12) - 6) < .7;
        if (aisle) continue;
        const [sx, , sz] = P(i, lat0 + s * dd * .45);
        set.list.push([sx + t.x * a, top, sz + t.z * a]);
        set.cx += sx; set.cz += sz; set.n++;
      }
      // público por tramos de 6 m reutilizando el atlas original (tramos vacíos dejan ver los asientos)
      for (let seg = 0; seg < 4; seg++) {
        if (r() > occupancy) continue;
        const a0 = -segL / 2 + seg * 6 + .3, a1 = a0 + 5.4;
        const [px, , pz] = P(i, lat0 + s * dd * .58);
        const row = (rr * 5 + k * 3 + seg) % 12, v0 = 1 - (row + 1) / 24 + .003, v1 = 1 - row / 24 - .003;
        const u0 = ((k * 7 + rr * 3 + seg) % 4) * .125, u1 = u0 + .125;
        const fl = s < 0;
        const q = [[a0, 0], [a1, 0], [a1, 1], [a0, 1]].map(([al, b2]) => [px + t.x * al, top + .05 + b2 * .95, pz + t.z * al]);
        quad(crowd, q, [-ox, 0, -oz], [[fl ? u1 : u0, v0], [fl ? u0 : u1, v0], [fl ? u0 : u1, v1], [fl ? u1 : u0, v1]], [.95, .95, .95]);
      }
    }
    // pasillos de escalera (huellas intermedias) y barandillas
    for (let a = -segL / 2 + 6; a < segL / 2; a += 12) {
      for (let rr = 0; rr < nR; rr++) {
        const lat0 = latF + s * rr * dd, top = yA + (rr + 1) * rh;
        const [x, , z] = P(i, lat0 + s * dd / 2);
        conc.box(x + t.x * a, top - rh / 2, z + t.z * a, dd, .04, 1.2, yaw, [.98, .98, .97]);
      }
      const [x0, , z0] = P(i, latF + s * .3), [x1, , z1] = P(i, latB);
      const y0 = yA + .9, y1 = yA + rise + .9, len = Math.hypot(x1 - x0, z1 - z0, y1 - y0);
      steelBeam(steel, [x0 + t.x * (a + .7), y0, z0 + t.z * (a + .7)], [x1 + t.x * (a + .7), y1, z1 + t.z * (a + .7)], .06);
      void len;
    }
    // muro trasero con fachada de chapa y muros laterales en los extremos
    {
      const [x, , z] = P(i, latB + s * .3);
      conc.box(x, fy - .3, z, .5, rise + 2, segL, yaw, [.8, .8, .78], 2);
      const [cx2, , cz2] = P(i, latB + s * .6);
      const yT = fy + rise + 1.7;
      const a = [cx2 - t.x * segL / 2, fy - .3, cz2 - t.z * segL / 2], b = [cx2 + t.x * segL / 2, fy - .3, cz2 + t.z * segL / 2];
      quad(clad, [a, b, [b[0], yT, b[2]], [a[0], yT, a[2]]], [ox, 0, oz], [[0, 0], [segL / 4, 0], [segL / 4, (yT - fy) / 4], [0, (yT - fy) / 4]]);
      if (k === 0 || k === n - 1) {
        const al = (k === 0 ? -1 : 1) * segL / 2;
        const [mx, , mz] = P(i, (latF + latB) / 2);
        conc.box(mx + t.x * al, fy - .3, mz + t.z * al, depth + .6, rise + 2.4, .35, yaw, [.82, .82, .8], 2);
      }
    }
    // cubierta en voladizo: pilares traseros, cerchas y chapa
    {
      const roofY = yA + rise + 5.6, front = latF - s * 2.2, back = latB + s * .6;
      for (const al of [-segL / 2 + .3, 0, segL / 2 - .3]) {
        const [bx, , bz] = P(i, back);
        steel.box(bx + t.x * al, fy - .3, bz + t.z * al, .45, roofY - fy + .3, .45, yaw, [.62, .65, .7]);
        // cercha: cordón superior inclinado + cordón inferior + montantes/diagonales
        const nP = 6;
        let prevTop = null, prevBot = null;
        for (let q = 0; q <= nP; q++) {
          const f = q / nP, lat = back + (front - back) * f;
          const [x, , z] = P(i, lat);
          const yt = roofY + .9 - f * .5, yb = roofY - .9 + f * .75;
          const pt = [x + t.x * al, yt, z + t.z * al], pb = [x + t.x * al, yb, z + t.z * al];
          if (prevTop) {
            const seg = (p0, p1, th) => steelBeam(steel, p0, p1, th);
            seg(prevTop, pt, .22); seg(prevBot, pb, .18); seg(q % 2 ? prevTop : prevBot, q % 2 ? pb : pt, .1);
          }
          steelBeam(steel, pt, pb, .1);
          prevTop = pt; prevBot = pb;
        }
      }
      // chapa nervada (cara superior e inferior) y faldón publicitario
      const [fx, , fz] = P(i, front), [bx, , bz] = P(i, back);
      const yF = roofY + .45, yB = roofY + .95;
      const c0 = [fx - t.x * segL / 2, yF, fz - t.z * segL / 2], c1 = [fx + t.x * segL / 2, yF, fz + t.z * segL / 2];
      const c2 = [bx + t.x * segL / 2, yB, bz + t.z * segL / 2], c3 = [bx - t.x * segL / 2, yB, bz - t.z * segL / 2];
      const uvR = [[0, 0], [segL / 4, 0], [segL / 4, depth / 4], [0, depth / 4]];
      quad(clad, [c0, c1, c2, c3], [0, 1, 0], uvR, [.92, .93, .95]);
      quad(clad, [c3, c2, c1, c0].map(p => [p[0], p[1] - .18, p[2]]), [0, -1, 0], uvR, [.7, .71, .73]);
      const kb = (k + i + 3) % 8, u0 = (kb % 2) * .5, v0 = 1 - ((kb >> 1) % 4 + 1) / 4, v1 = v0 + .25;
      const fl = s > 0;
      quad(ads, [[c0[0], yF - 1.3, c0[2]], [c1[0], yF - 1.3, c1[2]], [c1[0], yF + .1, c1[2]], [c0[0], yF + .1, c0[2]]], [-ox, 0, -oz], fl ? [[u0 + .5, v0], [u0, v0], [u0, v1], [u0 + .5, v1]] : [[u0, v0], [u0 + .5, v0], [u0 + .5, v1], [u0, v1]]);
      if (night) {
        // tiras de luz bajo la cubierta
        for (const fr of [.25, .6]) {
          const [lx, , lz] = P(i, back + (front - back) * fr), y = roofY - .95 + fr * .75 - .05;
          quad(glow, [[lx - t.x * segL / 2.2, y, lz - t.z * segL / 2.2], [lx + t.x * segL / 2.2, y, lz + t.z * segL / 2.2], [lx + t.x * segL / 2.2 + ox * .25, y, lz + t.z * segL / 2.2 + oz * .25], [lx - t.x * segL / 2.2 + ox * .25, y, lz - t.z * segL / 2.2 + oz * .25]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        }
      }
    }
  }

  // ---- mallas
  const M = lab.M;
  const meshes = [];
  const add = (G, mat, name, cast = false) => {
    if (!G.count) return null;
    const g = G.build(); const mesh = new THREE.Mesh(g, mat);
    mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = cast; mesh.matrixAutoUpdate = false;
    group.add(mesh); meshes.push(mesh); return mesh;
  };
  const concM = new THREE.MeshLambertMaterial({ map: concTex(), vertexColors: true });
  const steelM = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const cladM = new THREE.MeshLambertMaterial({ map: cladTex(), vertexColors: true });
  const adsM = new THREE.MeshLambertMaterial({ map: adTex(), emissiveMap: adTex(), emissive: new THREE.Color(1, 1, 1), emissiveIntensity: night ? .55 : .08 });
  add(conc, concM, 'labStand_conc');
  add(steel, steelM, 'labStand_steel', true);
  add(clad, cladM, 'labStand_roof');
  add(ads, adsM, 'labStand_ads');
  add(crowd, M.atlas, 'labStand_crowd');
  if (glow.count) add(glow, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .95, .85).multiplyScalar(3), side: THREE.DoubleSide }), 'labStand_glow');

  // ---- asientos instanciados (una malla por grada)
  const seatGeo = (() => {
    const G = new LabGeo();
    // asiento (huella y frente) + respaldo (cara y canto superior): 4 quads = 8 triángulos
    const w = .21;
    quad(G, [[-w, .42, -.02], [w, .42, -.02], [w, .42, -.42], [-w, .42, -.42]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    quad(G, [[-w, .3, -.42], [w, .3, -.42], [w, .42, -.42], [-w, .42, -.42]], [0, 0, -1], [[0, 0], [1, 0], [1, 1], [0, 1]], [.8, .8, .8]);
    quad(G, [[w, .42, -.02], [-w, .42, -.02], [-w, .82, .04], [w, .82, .04]], [0, .15, -1], [[0, 0], [1, 0], [1, 1], [0, 1]], [.9, .9, .9]);
    quad(G, [[-w, .82, .04], [w, .82, .04], [w, .82, .1], [-w, .82, .1]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    return G.build();
  })();
  const seatM = new THREE.MeshLambertMaterial({ vertexColors: false, side: THREE.DoubleSide });
  const seatMeshes = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  for (const set of seatSets.values()) {
    if (!set.list.length) continue;
    const im = new THREE.InstancedMesh(seatGeo, seatM, set.list.length);
    // orientación: el asiento mira a la pista (−dirección hacia fuera del módulo más cercano)
    const st = set.st;
    const sd = side[st.i]; const fx = -sd.x * st.s, fz = -sd.z * st.s;
    q.setFromAxisAngle(up, Math.atan2(fx, fz) + Math.PI);
    const base = new THREE.Color(set.seat);
    set.list.forEach(([x, y, z], k) => {
      p3.set(x, y, z); m4.compose(p3, q, sc); im.setMatrixAt(k, m4);
      const v = .85 + r() * .2; col.copy(base).multiplyScalar(v); im.setColorAt(k, col);
    });
    im.computeBoundingSphere(); im.receiveShadow = false; im.castShadow = false; im.name = 'labStand_seats';
    im.userData.center = new THREE.Vector3(set.cx / set.n, 0, set.cz / set.n);
    group.add(im); seatMeshes.push(im); nSeats += set.list.length;
  }
  const seatRange = quality === 'ultra' ? 420 : quality === 'alta' ? 320 : 220;
  const tris = meshes.reduce((a, m) => a + m.geometry.index.count / 3, 0);

  return {
    note: `${stands.length} módulos · ${nSeats} asientos instanciados`,
    enable() { group.visible = true; for (const m of origMeshes) m.visible = false; },
    disable() { group.visible = false; for (const m of origMeshes) m.visible = true; },
    update(cam) { for (const im of seatMeshes) im.visible = im.userData.center.distanceTo(p3.set(cam.position.x, 0, cam.position.z)) < seatRange; },
    dispose() { for (const m of origMeshes) m.visible = true; seatGeo.dispose(); for (const im of seatMeshes) im.dispose(); for (const m of meshes) { m.geometry.dispose(); if (m.material !== M.atlas) m.material.dispose(); } group.removeFromParent(); },
    info: () => ({ focus: stands.map(m => [m.i, m.s]), modules: stands.length, seats: nSeats, seatTris: nSeats * 8, structTris: tris, meshes: meshes.length + seatMeshes.length, seatRange })
  };
}

// viga recta de sección cuadrada entre dos puntos (caja orientada en 3D)
function steelBeam(G, a, b, th) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = d.length(); if (L < 1e-3) return;
  d.divideScalar(L);
  const u = Math.abs(d.y) < .95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const x = new THREE.Vector3().crossVectors(u, d).normalize().multiplyScalar(th / 2), y = new THREE.Vector3().crossVectors(d, x).normalize().multiplyScalar(th / 2);
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [x.x * p + y.x * q, x.y * p + y.y * q, x.z * p + y.z * q]);
  for (let k = 0; k < 4; k++) {
    const c0 = c[k], c1 = c[(k + 1) % 4];
    const n = [(c0[0] + c1[0]), (c0[1] + c1[1]), (c0[2] + c1[2])]; const nl = Math.hypot(...n) || 1;
    const ids = [[a, c0], [a, c1], [b, c1], [b, c0]].map(([p, o]) => G.v(p[0] + o[0], p[1] + o[1], p[2] + o[2], n[0] / nl, n[1] / nl, n[2] / nl, 0, 0, .62, .65, .7));
    G.quad(ids[0], ids[1], ids[2], ids[3]);
  }
}
