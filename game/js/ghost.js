// FORMULA ULTIMATE — Fantasma de la mejor vuelta (contrarreloj) y aspecto translúcido de los coches.
// Grabación compacta a 20 Hz: deltas de posición en cm, rumbo y punto de la vuelta, en base64 dentro de localStorage por
// circuito y categoría. Todo tolera fallos (almacenamiento lleno, bloqueado o datos dañados): sin fantasma y sin errores.
import * as THREE from 'three';
const HZ = 20, KEY = 'fu.ghost2.';   // v2: los trazados cambiaron (escala y curvas reales); los fantasmas viejos no sirven
const wrapPi = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export function encodeLap(rec) {
  const n = rec.n, b = new Int16Array(n * 5);
  let px = Math.round(rec.x[0] * 100), pz = Math.round(rec.z[0] * 100);
  const x0 = px, z0 = pz;
  for (let i = 0; i < n; i++) {
    const x = Math.round(rec.x[i] * 100), z = Math.round(rec.z[i] * 100);
    b[i * 5] = x - px; b[i * 5 + 1] = z - pz; b[i * 5 + 2] = Math.round(rec.y[i] * 100);
    b[i * 5 + 3] = Math.round(wrapPi(rec.h[i]) / Math.PI * 32767); b[i * 5 + 4] = Math.max(-32768, Math.min(32767, rec.p[i]));
    px = x; pz = z;
  }
  const u = new Uint8Array(b.buffer); let s = '';
  for (let i = 0; i < u.length; i += 4096) s += String.fromCharCode.apply(null, u.subarray(i, i + 4096));
  return JSON.stringify({ v: 1, t: rec.time, n, x0, z0, d: btoa(s) });
}
export function decodeLap(txt) {
  try {
    const o = JSON.parse(txt); if (!o || o.v !== 1 || !(o.t > 0) || !(o.n > 10)) return null;
    const s = atob(o.d), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    const b = new Int16Array(u.buffer); if (b.length !== o.n * 5) return null;
    const r = { time: o.t, n: o.n, x: new Float32Array(o.n), z: new Float32Array(o.n), y: new Float32Array(o.n), h: new Float32Array(o.n), p: new Int16Array(o.n) };
    let x = o.x0, z = o.z0;
    for (let i = 0; i < o.n; i++) { x += b[i * 5]; z += b[i * 5 + 1]; r.x[i] = x / 100; r.z[i] = z / 100; r.y[i] = b[i * 5 + 2] / 100; r.h[i] = b[i * 5 + 3] / 32767 * Math.PI; r.p[i] = b[i * 5 + 4]; }
    return r;
  } catch { return null; }
}

export class GhostLap {
  constructor(trackId, category = 'F1', N = 1) {
    this.key = KEY + trackId + '.' + category; this.N = N;
    const max = HZ * 400;
    this.rec = { n: 0, time: 0, x: new Float32Array(max), y: new Float32Array(max), z: new Float32Array(max), h: new Float32Array(max), p: new Int32Array(max) };
    this.max = max; this.on = false; this.best = null; this.j = 0; this.delta = null;
    // estado con la forma mínima de CarPhysics que necesita la animación del coche
    this.pose = { x: 0, y: 0, z: 0, heading: 0, v: 0, steer: 0, visible: false };
    this.saved = false;
    try { const s = store(); const txt = s && s.getItem(this.key); if (txt) this.best = decodeLap(txt); } catch { /* sin almacenamiento */ }
  }
  startLap() { this.on = true; this.rec.n = 0; this.j = 0; this.k = 0; }
  // lapT: tiempo de la vuelta en curso
  sample(phys, lapT) {
    if (!this.on) return;
    const r = this.rec;
    while (r.n < this.max && r.n / HZ <= lapT + 1e-6) {
      const i = r.n++;
      r.x[i] = phys.pos.x; r.y[i] = phys.pos.y; r.z[i] = phys.pos.z; r.h[i] = phys.heading; r.p[i] = ((phys.index % this.N) + this.N) % this.N;
    }
  }
  // devuelve true si la vuelta pasa a ser el nuevo fantasma
  endLap(time, valid) {
    const r = this.rec, ok = this.on && valid && time > 5 && r.n > HZ * 5 && r.n < this.max && (!this.best || time < this.best.time);
    if (ok) {
      r.time = time;
      this.best = { time, n: r.n, x: r.x.slice(0, r.n), y: r.y.slice(0, r.n), z: r.z.slice(0, r.n), h: r.h.slice(0, r.n), p: Int32Array.from(r.p.subarray(0, r.n)) };
      this.saved = false;
      try { const s = store(); if (s) { s.setItem(this.key, encodeLap(this.best)); this.saved = true; } } catch { /* almacenamiento lleno o bloqueado: el fantasma vale para esta sesión */ }
    }
    this.startLap();
    return ok;
  }
  // coloca el fantasma en el instante lapT y calcula la diferencia con el jugador en el mismo punto de la pista
  play(lapT, phys) {
    const b = this.best, q = this.pose;
    if (!b || !(lapT >= 0) || lapT > b.time + .5) { q.visible = false; if (!b) this.delta = null; }
    else {
      const f = Math.min(b.n - 1.001, lapT * HZ), i = f | 0, u = f - i;
      const px = b.x[i] + (b.x[i + 1] - b.x[i]) * u, pz = b.z[i] + (b.z[i + 1] - b.z[i]) * u;
      q.v = Math.hypot(b.x[i + 1] - b.x[i], b.z[i + 1] - b.z[i]) * HZ;
      q.x = px; q.y = b.y[i] + (b.y[i + 1] - b.y[i]) * u; q.z = pz; q.heading = b.h[i] + wrapPi(b.h[i + 1] - b.h[i]) * u; q.visible = true;
    }
    if (b && phys && lapT > 1) {
      const N = this.N, me = ((phys.index % N) + N) % N;
      let j = Math.min(this.k || 0, b.n - 2);
      const rel = (a) => ((a - me + N * 1.5) % N) - N / 2;
      while (j < b.n - 2 && rel(b.p[j + 1]) <= 0) j++;
      this.k = j;
      const a = rel(b.p[j]), c = rel(b.p[j + 1]), w = c > a ? Math.max(0, Math.min(1, (phys.frac - a) / (c - a))) : 0;
      this.delta = lapT - (j + w) / HZ;
    } else this.delta = null;
    return q;
  }
}

// ---------- aspecto translúcido (fantasma de contrarreloj, modo sin contacto y coches protegidos tras reaparecer) ----------
// Primero se dibuja sólo la profundidad (misma malla y mismo sombreado, sin color) y después el color: así se ve la carrocería y no el
// chasis, las ruedas y el piso del otro lado, que lo hacían parecer una textura rota.
export function setGhostLook(model, on, opacity = .34) {
  const root = model && (model.root || model); if (!root || !root.traverse) return; const U = root.userData;
  if (on && U.ghostLook && U.ghostOp !== opacity) { U.ghostOp = opacity; for (const m of U.ghostMats || []) m.opacity = m.userData.op0 * opacity; return; }
  if (!!U.ghostLook === !!on) return;
  // la figura que maneja pasa de un auto a otro (people.js): si se volvía translúcida, quedaba así en el siguiente
  U.ghostLook = !!on; U.ghostOp = opacity; const L = [], busca = n => { if (n.userData.persona) return; if (n.isMesh && n.material && !n.userData.soloFondo) L.push(n); for (const h of n.children) busca(h); }; busca(root); if (on) U.ghostMats = [];
  for (const n of L) {
    if (on) {
      if (!n.userData.ghostMat) {
        const copia = (m) => { const c = m.clone(); if (m.onBeforeCompile) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; } return c; };
        const mk = (m) => { const c = copia(m); c.transparent = true; c.userData.op0 = Math.min(m.opacity ?? 1, 1); c.depthWrite = false; return c; };
        n.userData.ghostMat = Array.isArray(n.material) ? n.material.map(mk) : mk(n.material);
        const opaco = !Array.isArray(n.material) && !n.material.transparent && !n.isSkinnedMesh;
        if (opaco) { const f = copia(n.material); f.transparent = true; f.colorWrite = false; f.depthWrite = true; const s = n.isInstancedMesh ? new THREE.InstancedMesh(n.geometry, f, n.count) : new THREE.Mesh(n.geometry, f); if (n.isInstancedMesh) { s.instanceMatrix = n.instanceMatrix; s.instanceColor = n.instanceColor; s.boundingSphere = n.boundingSphere; } s.userData.soloFondo = true; s.castShadow = s.receiveShadow = false; s.renderOrder = 1; s.frustumCulled = n.frustumCulled; s.onBeforeRender = n.onBeforeRender; s.layers.mask = n.layers.mask; n.userData.fondo = s; }
      }
      n.userData.solidMat = n.material; n.userData.solidShadow = n.castShadow; n.userData.solidOrder = n.renderOrder; n.material = n.userData.ghostMat; n.castShadow = false; if (n.userData.fondo) { n.add(n.userData.fondo); n.renderOrder = 2; }
      for (const m of [].concat(n.userData.ghostMat)) { m.opacity = m.userData.op0 * opacity; U.ghostMats.push(m); }
    } else if (n.userData.solidMat) { n.material = n.userData.solidMat; n.castShadow = !!n.userData.solidShadow; n.renderOrder = n.userData.solidOrder || 0; n.userData.solidMat = null; if (n.userData.fondo) n.remove(n.userData.fondo); }
  }
}
export function disposeGhostLook(model) {
  const root = model && (model.root || model); if (!root || !root.traverse) return;
  setGhostLook(model, false);
  root.traverse(n => { if (n.userData && n.userData.ghostMat) { for (const m of [].concat(n.userData.ghostMat)) m.dispose(); n.userData.fondo?.material.dispose(); n.userData.fondo = n.userData.ghostMat = null; } });
}

// fila «FANTASMA» en el panel de tiempos (misma maqueta que VUELTA / MEJOR); se crea solo si hay fantasma
let tag = null, tagT = 0;
export function ghostTag(delta, show = true) {
  // una fila más de la torre de posiciones, debajo de los pilotos
  const rows = typeof document !== 'undefined' && document.querySelector('#tower .tw-rows'); if (!rows) return;
  if (!tag || !tag.row.isConnected) { if (!show) return; const row = document.createElement('div'), a = document.createElement('span'), v = document.createElement('b'); a.textContent = 'FANTASMA'; row.id = 'hGhost'; row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:4px 9px;font-size:12px;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:#fff;background:rgba(17,17,24,.88);border-left:3px solid #9E72E6'; row.append(a, v); rows.after(row); tag = { row, v, txt: '' }; }
  if (!show) { tag.row.remove(); tag = null; return; }
  if (++tagT % 6) return;                       // ~10 lecturas por segundo: se puede leer
  const txt = delta == null ? '—' : (delta < 0 ? '−' : '+') + Math.abs(delta).toFixed(2).replace('.', ',');
  if (txt !== tag.txt) { tag.txt = txt; tag.v.textContent = txt; tag.v.style.color = delta == null ? '' : delta < 0 ? '#2FD27A' : '#FF6B5E'; }
}
