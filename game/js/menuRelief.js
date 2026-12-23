// FORMULA ULTIMATE — Relieve 3D del circuito: maqueta extruida a partir del trazado y las cotas reales del juego.
// Se usa sobre la mesa de luz del garaje (menús) y en el lienzo de la pantalla de carga (proyección propia en 2D).
import * as THREE from 'three';

const N = 420;
function sample(def) {
  const p3 = def.points.map(p => new THREE.Vector3(p[0], p[2] || 0, p[1]));
  const c = new THREE.CatmullRomCurve3(p3, true, 'centripetal'), pts = c.getSpacedPoints(N).slice(0, N);
  const b = new THREE.Box3().setFromPoints(pts), ctr = b.getCenter(new THREE.Vector3());
  let R = 0; for (const p of pts) R = Math.max(R, Math.hypot(p.x - ctr.x, p.z - ctr.z));
  // planta normalizada a radio 1; las cotas se exageran para que el relieve se lea en la maqueta
  return pts.map(p => new THREE.Vector3((p.x - ctr.x) / R, Math.min(.34, (p.y - b.min.y) / R * 3.2), (p.z - ctr.z) / R));
}
const cache = new Map();
export function reliefPoints(def) { if (!cache.has(def.id)) cache.set(def.id, sample(def)); return cache.get(def.id); }

export function createRelief({ radius = .92 } = {}) {
  const group = new THREE.Group(); group.name = 'relieve';
  const top = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: .5, emissive: '#fff1dd', emissiveIntensity: .42 });
  const side = new THREE.MeshStandardMaterial({ color: '#70757d', roughness: .3, metalness: .9 });
  const red = new THREE.MeshStandardMaterial({ color: '#E10A1E', roughness: .4, emissive: '#E10A1E', emissiveIntensity: 1.1 });
  const spin = new THREE.Group(); group.add(spin);
  // plano de cotas: retícula grabada en la mesa
  const grid = new THREE.Group();
  const gm = new THREE.LineBasicMaterial({ color: '#8d97a3', transparent: true, opacity: .16 });
  { const v = []; for (let i = -6; i <= 6; i++) { const x = i / 6 * 1.02, h = Math.sqrt(Math.max(0, 1.05 * 1.05 - x * x)); v.push(x, 0, -h, x, 0, h, -h, 0, x, h, 0, x); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); grid.add(new THREE.LineSegments(g, gm)); }
  spin.add(grid);
  let ribbon = null, walls = null, line = null, cars = [], pts = null, id = null, grow = 1, t = 0;
  const carGeo = new THREE.SphereGeometry(.014, 14, 10);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(carGeo, i ? top : red); m.visible = false; m.userData.k = -i * .012; m.scale.setScalar(i ? .8 : 1.35); spin.add(m); cars.push(m); }
  function build(def) {
    if (id === def.id) return; id = def.id; pts = reliefPoints(def); grow = 0;
    for (const m of [ribbon, walls, line]) if (m) { spin.remove(m); m.geometry.dispose(); }
    const W = .021, base = .03, pos = [], wp = [], idx = [], wi = [];
    for (let i = 0; i < N; i++) {
      const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N], p = pts[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = dz / l * W, nz = -dx / l * W, y = p.y + base;
      pos.push(p.x + nx, y, p.z + nz, p.x - nx, y, p.z - nz);
      wp.push(p.x + nx, y - .001, p.z + nz, p.x + nx, 0, p.z + nz, p.x - nx, y - .001, p.z - nz, p.x - nx, 0, p.z - nz);
      const j = (i + 1) % N, k = i * 2, q = j * 2, w = i * 4, z = j * 4;
      idx.push(k, k + 1, q, k + 1, q + 1, q); wi.push(w, z, w + 1, w + 1, z, z + 1, w + 2, w + 3, z + 2, w + 3, z + 3, z + 2);
    }
    const mk = (p, ix, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; spin.add(o); return o; };
    top.side = side.side = THREE.DoubleSide;
    ribbon = mk(pos, idx, top); walls = mk(wp, wi, side);
    const p = pts[0], q = pts[3]; line = new THREE.Mesh(new THREE.BoxGeometry(.085, .012, .016), red); line.position.set(p.x, p.y + base + .004, p.z); line.rotation.y = Math.atan2(q.x - p.x, q.z - p.z); spin.add(line);
    cars.forEach(c => { c.visible = true; });
  }
  group.scale.setScalar(radius);
  return {
    group, build, get id() { return id; }, cars: () => cars,
    update(dt, active) {
      if (!pts) return; t += dt; grow = Math.min(1, grow + dt * 1.7); const e = 1 - Math.pow(1 - grow, 3);
      ribbon.scale.y = walls.scale.y = Math.max(.02, e); line.position.y = (pts[0].y + .034) * e;
      spin.rotation.y += dt * (active ? .16 : .05) + (1 - e) * dt * 2.2;
      for (const c of cars) { const f = (((t * .045 + c.userData.k) % 1) + 1) % 1 * N, i = f | 0, a = pts[i], b = pts[(i + 1) % N], k = f - i; c.position.set(a.x + (b.x - a.x) * k, (a.y + (b.y - a.y) * k + .042) * e, a.z + (b.z - a.z) * k); }
    }
  };
}

// maqueta giratoria para la pantalla de carga (canvas 2D con proyección en perspectiva; no depende del renderizador ocupado)
export function drawRelief2D(cv, def, ang, W, H, { tilt = .62, prog = 1 } = {}) {
  const dpr = Math.min(2, devicePixelRatio || 1); if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const P = reliefPoints(def), n = P.length, s = Math.min(W * .45, H * .6), ca = Math.cos(ang), sa = Math.sin(ang), st = Math.sin(tilt), ct = Math.cos(tilt);
  const pr = (p, y) => { const x = p.x * ca - p.z * sa, z = p.x * sa + p.z * ca, yy = y, d = 3.1 + z * ct - yy * st, k = 3.1 / d; return [W / 2 + x * s * k, H * .56 + (z * st - yy * ct) * s * k, d]; };
  const q = []; for (let i = 0; i < n; i += 2) { const a = P[i], b = P[(i + 2) % n]; q.push({ i, a: pr(a, a.y + .05), b: pr(b, b.y + .05), a0: pr(a, 0), b0: pr(b, 0) }); }
  q.sort((x, y) => y.a[2] - x.a[2]); const lim = n * prog; c.lineCap = 'round';
  for (const e of q) { const on = e.i <= lim; c.fillStyle = c.strokeStyle = on ? '#4a4f57' : '#24272b'; c.lineWidth = 1; c.beginPath(); c.moveTo(e.a[0], e.a[1]); c.lineTo(e.b[0], e.b[1]); c.lineTo(e.b0[0], e.b0[1]); c.lineTo(e.a0[0], e.a0[1]); c.closePath(); c.fill(); c.stroke(); }
  // la cinta de asfalto se traza por tramos largos: canto continuo, sin escalones
  c.lineJoin = 'round'; for (const pass of [0, 1]) { const col = pass ? '#F3F0E8' : '#6b7077', E = q.slice().sort((x, y) => x.i - y.i); for (let k = 0; k < E.length; k += 6) { const g = E.slice(k, k + 7), m = g[g.length >> 1]; if (pass && g[0].i > lim) break; c.strokeStyle = col; c.globalAlpha = 1; c.lineWidth = s * .03 * 3.1 / m.a[2]; c.beginPath(); c.moveTo(g[0].a[0], g[0].a[1]); for (const e of g) if (!pass || e.i <= lim) c.lineTo(e.b[0], e.b[1]); c.stroke(); } }
  const h = P[Math.min(n - 1, lim | 0)], m = pr(h, h.y + .06); c.fillStyle = '#E10A1E'; c.beginPath(); c.arc(m[0], m[1], s * .026, 0, 7); c.fill();
}
