// FORMULA ULTIMATE — Cuadrilla de boxes: 14 mecánicos (4 pistolas, 4 que sacan, 4 que ponen y 2 gatos) que atienden al coche parado.
// Todo el movimiento sale del reloj de la parada (pit.js: stopped / stopFor), así que la animación y el cronómetro no se separan.
// Hay una sola cuadrilla: atiende al jugador y, si él no está en boxes, al rival que para más cerca de la cámara.
//
// Ejes del grupo = los del coche parado: +Z hacia el morro, +X izquierda, suelo en y = 0. Las poses vienen de tools/blender/people_clips.py.
import * as THREE from 'three';
import { createPerson, peopleReady } from './people.js';
import { spawnDebris } from './car.js';
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); }, mix = (a, b, k) => a + (b - a) * k;
const R = .36, FI = 50 * Math.PI / 180, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function pistola() {      // pistola neumática: morro hacia +Z
  const g = new THREE.Group(), M = (geo, c, me, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: .4, metalness: me })); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); };
  M(new THREE.CylinderGeometry(.052, .058, .20, 14), '#c21820', .3, 0, .02, 0, Math.PI / 2); M(new THREE.CylinderGeometry(.034, .046, .17, 12), '#9aa0a6', .9, 0, .02, .18, Math.PI / 2);
  M(new THREE.BoxGeometry(.034, .15, .05), '#16181b', .2, -.005, -.075, -.06, .2); M(new THREE.CylinderGeometry(.014, .014, .55, 8), '#1a1c1f', .1, 0, -.21, -.30, 1.15); return g;
}
function gato() {         // morro hacia -Z (hacia el coche); palanca con pivote propio
  const g = new THREE.Group(), st = new THREE.MeshStandardMaterial({ color: '#c9cdd1', roughness: .35, metalness: .8 }), bk = new THREE.MeshStandardMaterial({ color: '#17191c', roughness: .6 });
  const add = (p, geo, m, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; p.add(o); return o; };
  for (const x of [-.17, .17]) { add(g, new THREE.CylinderGeometry(.075, .075, .05, 16), bk, x, .075, 0, 0, Math.PI / 2); add(g, new THREE.BoxGeometry(.035, .05, .62), st, x * .8, .12, -.26); }
  const pad = add(g, new THREE.BoxGeometry(.34, .035, .12), bk, 0, .15, -.56), L = new THREE.Group(); L.position.set(0, .13, .02); g.add(L);
  for (const x of [-.13, .13]) add(L, new THREE.BoxGeometry(.03, .03, .98), st, x, 0, .49); add(L, new THREE.CylinderGeometry(.018, .018, .46, 10), bk, 0, 0, .98, 0, Math.PI / 2);
  g.userData = { L, pad }; return g;
}
function luz(gs) {        // semáforo de salida: pórtico con brazo delante del morro y dos faros grandes (rojo arriba, verde abajo) mirando al piloto
  const g = new THREE.Group(), bk = new THREE.MeshStandardMaterial({ color: '#141619', roughness: .5 }), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(new THREE.CylinderGeometry(.04, .055, 2.75, 12), bk, gs * 2.35, 1.37, 0).castShadow = true; const brazo = add(new THREE.CylinderGeometry(.03, .035, 2.2, 10), bk, gs * 1.3, 2.68, 0); brazo.rotation.z = Math.PI / 2; add(new THREE.BoxGeometry(.40, .78, .10), bk, gs * .42, 2.26, 0);
  const faro = (y) => { const m = new THREE.MeshBasicMaterial({ color: '#222' }); for (const z of [-.056, .056]) { const o = add(new THREE.CircleGeometry(.15, 26), m, gs * .42, y, z); if (z < 0) o.rotation.y = Math.PI; } return m; };
  g.userData.rojo = faro(2.45); g.userData.verde = faro(2.07); return g;
}

export function createPitCrew({ scene, track, getQuality = () => 'alta', audio = null }) {
  if (!peopleReady() || !track.pit) return null;
  const q = getQuality(), G = new THREE.Group(); G.name = 'cuadrillaBoxes'; G.visible = false; scene.add(G);
  const W = [[1, 1], [-1, 1], [1, -1], [-1, -1]];      // orden de ruedas del modelo: [lado, eje]
  const crew = [], guns = [], sale = [], pone = [], jacks = [], viejas = [], nuevas = [];
  const persona = (i, clip, o = {}) => { const p = createPerson({ team: null, cabeza: i % 4, ropa: 'casco', uniforme: 'piloto', detalle: 'media', altura: [1, 1.02, .98, 1.01][i % 4], sombra: q !== 'baja', ...o }); p.meshes.hans && (p.meshes.hans.visible = false); p.play(clip, { fade: 0 }); G.add(p.root); crew.push(p); return p; };
  for (let k = 0; k < 4; k++) { const p = persona(k, 'pistola_rueda'); p.setProp(pistola()); guns.push(p); }
  for (let k = 0; k < 4; k++) sale.push(persona(k + 1, 'rueda_manos')); for (let k = 0; k < 4; k++) pone.push(persona(k + 2, 'rueda_manos'));
  for (let e = 0; e < 2; e++) { const g = gato(); g.rotation.y = e ? Math.PI : 0; G.add(g); jacks.push({ g, p: persona(e + 3, 'gato'), s: e ? -1 : 1 }); }
  const semaforo = luz(-track.pit.side); G.add(semaforo);
  let car = null, W0 = null, last = null, phase = '', showT = 0, zumb = [0, 0, 0, 0], key = '';
  const pos = new THREE.Vector3(), N = track.N, gs = -track.pit.side;      // gs: signo X del lado de los garajes
  const rueda = (comp, m) => { const w = spawnDebris('wheel', { kit: m.kit, compound: comp }); w.castShadow = q !== 'baja'; w.frustumCulled = false; w.visible = false; G.add(w); return w; };
  const release = () => { if (!car) return; const off = car.phys.damage?.wheelOff || []; car.model.wheels.forEach((w, k) => { w.off = !!off[k]; }); for (const w of [...viejas, ...nuevas]) { w.removeFromParent(); w.dispose?.(); } viejas.length = nuevas.length = 0; car = null; G.visible = false; key = ''; };
  function assign(c) {
    release(); car = c; W0 = c.model.wheels.map(w => ({ x: Math.abs(w.steer.position.x), z: Math.abs(w.steer.position.z), w: w.width })); const ctl = c.phys.pitCtl;
    for (const p of crew) p.setTeam(c.team);
    for (let k = 0; k < 4; k++) { viejas.push(rueda(c.phys.tyre.compound, c.model)); nuevas.push(rueda(ctl.compound, c.model)); }
    const t = track, i = track.pit.boxI[ctl.slot], tg = t.tan[i], sd = t.side[i], lat = isFinite(track.pit.boxLat) ? track.pit.boxLat : track.pit.lat;
    pos.copy(t.pts[i]).addScaledVector(sd, lat).addScaledVector(tg, -.35); pos.y += .05; G.position.copy(pos); G.rotation.set(0, Math.atan2(tg.x, tg.z), 0); G.visible = true; last = null; zumb = [0, 0, 0, 0];
  }
  // coche al que hay que atender ahora
  function pick(r, cam) {
    const near = c => c.phys.pitCtl && c.phys.pitCtl.phase !== 'entrada' || c.isPlayer && c.phys.pitCtl; const P = r.player; if (P.phys.inPit && near(P) || car === P && showT > 0) return P;
    if (car && car.phys.pitCtl && !P.phys.inPit && !r.pitRequest) return car;
    if (car && showT > 0) return car;
    let b = null, bd = 140; if (P.phys.inPit) return null; for (const c of r.cars) { if (c === P || c.garage || !near(c) || c.phys.pitCtl.phase === 'salida') continue; const d = c.model.root.position.distanceTo(cam.position); if (d < bd) { bd = d; b = c; } } return b;
  }
  // pone una rueda suelta y a quien la lleva. lado: signo X · dz: hacia dónde va (+ morro) · f: 0 en el buje … 1 apartada
  function llevar(w, p, k, dz, f, far, dt, y = 0) {
    const [sx, ez] = W[k], out = ss(0, .42, f) * .52 + ss(.3, 1, f) * .22, along = ss(.30, 1, f) * far, x = sx * (W0[k].x + out), z = ez * W0[k].z + dz * along, h = R + y * (1 - ss(.1, .7, f));
    w.position.set(x, h, z); w.rotation.set(0, (sx < 0 ? Math.PI : 0) + sx * dz * ss(.2, 1, f) * .5, 0);
    const a = FI, dx = Math.cos(a) * .56 * sx, ddz = Math.sin(a) * .56 * dz, r = p.root, nx = x + dx, nz = z + ddz, v = Math.hypot(nx - r.position.x, nz - r.position.z) / Math.max(dt, .001);
    r.position.set(nx, 0, nz); r.rotation.y = Math.atan2(-dx, -ddz); p.play(v > .5 && v < 40 ? 'rueda_paso' : 'rueda_manos', { fade: .12, speed: 1.3 });
  }
  function update(dt, r, cam) {
    const c = pick(r, cam); if (c !== car) { if (c && c.phys.pitCtl) assign(c); else if (!c) release(); }
    if (!car) return; const ctl = car.phys.pitCtl, m = car.model;
    if (!ctl || ctl.phase === 'salida') { if (phase !== 'fuera') { phase = 'fuera'; showT = 5; } showT -= dt; if (showT <= 0) { release(); phase = ''; return; } }
    else { phase = ctl.phase; showT = 0; }
    const B = ctl ? ctl.work : 1, s = phase === 'fuera' ? 99 : phase === 'parado' ? ctl.stopped : 0, u = cl(s / B, 0, 2), T = phase === 'fuera' ? 0 : ctl?.stopFor || 2.5, up = car.phys.hop > .02 && phase === 'parado' ? car.phys.hop : 0;
    if (phase === 'parado') {      // la cuadrilla se cuadra con el sitio exacto donde ha quedado el coche
      const k = last ? 1 - Math.exp(-dt * 16) : .25; last = 1; const rp = car.phys.pos; G.position.x += (rp.x - G.position.x) * k; G.position.z += (rp.z - G.position.z) * k; G.position.y += (car.phys.y - G.position.y) * k; G.rotation.y += wrap(car.phys.heading - G.rotation.y) * k;
    }
    const fOff = ss(.19, .46, u), fOn = 1 - ss(.36, .60, u), gun1 = u > .05 && u < .19, gun2 = u > .62 && u < .80, atras = ss(.18, .25, u) - ss(.58, .64, u), hecho = u >= .82;
    for (let k = 0; k < 4; k++) {
      const [sx, ez] = W[k], j = .012 * Math.sin(k * 2.3), p = guns[k], x = W0[k].x + W0[k].w * .5 + .60 + atras * .42 + (hecho ? .16 * ss(.82, .92, u) : 0) + (phase === 'carril' || phase === 'entrada' ? .12 : 0);
      p.root.position.set(sx * x, 0, ez * W0[k].z); p.root.rotation.y = -sx * Math.PI / 2; p.play(hecho ? 'pistola_lista' : 'pistola_rueda', { fade: .16 });
      const on = (gun1 || gun2) && phase === 'parado'; if (on && zumb[k] !== (gun1 ? 1 : 2)) { zumb[k] = gun1 ? 1 : 2; const d = cam.position.distanceTo(G.position); if (d < 60) audio?.wheelGun?.((car.isPlayer ? 1 : .5) * (1 - d / 70), B * .14, k * .03 + Math.random() * .03); } void j;
      const w = m.wheels[k], dam = !!car.phys.damage?.wheelOff?.[k], sacada = phase === 'parado' && u > .19, puesta = u > .60; w.off = sacada ? !puesta : dam && !puesta && phase !== 'fuera';
      viejas[k].visible = sacada && !dam; nuevas[k].visible = phase !== 'fuera' && !puesta;
      llevar(viejas[k], sale[k], k, -ez || 1, phase === 'parado' ? fOff : phase === 'fuera' ? 1 : .55, 1.02, dt, up); if (phase !== 'parado' || !sacada) viejas[k].visible = phase === 'fuera' && !dam;
      llevar(nuevas[k], pone[k], k, ez, phase === 'parado' ? fOn : phase === 'fuera' ? 1 : 1, 1.06, dt, up);
      if (phase === 'parado' && puesta) { const a = ss(.60, .78, u), P = pone[k].root.position; P.x += sx * .42 * a; P.z += ez * .25 * a; }
      if (phase === 'fuera') { const P = pone[k].root.position; P.x -= sx * .32; P.z -= ez * .8; }
    }
    const sube = ctl && phase === 'parado' ? ctl.jack : 0, quita = phase === 'fuera' ? 1 : phase === 'parado' ? ss(T - .30, T + .22, s) : 0;
    for (const J of jacks) {
      const { L, pad } = J.g.userData, dx = J.s > 0 ? gs * 1.75 * quita : 0, dz = J.s > 0 ? .25 * quita : .5 * quita, z = J.s * (car.model.category === 'F2' ? J.s > 0 ? 3.02 : 3.04 : J.s > 0 ? 3.28 : 3.12) + J.s * dz + J.s * (phase === 'parado' ? .5 * (1 - ss(0, .04, u)) : phase === 'fuera' ? 0 : .5);
      J.g.position.set(dx, 0, z); J.g.rotation.y = J.s > 0 ? 0 : Math.PI; const hy = mix(1.02, .58, sube); L.rotation.x = -Math.asin(cl((hy - .13) / .98, -1, 1)); pad.position.y = .13 + sube * .07;
      const zz = .02 + .98 * Math.cos(L.rotation.x); J.p.root.position.set(dx, 0, z + J.s * (zz + .46)); J.p.root.rotation.y = J.s > 0 ? Math.PI : 0; J.p.play('gato', { fade: 0, speed: 0 }); J.p.seek(cl(sube, 0, .999));
    }
    semaforo.position.set(0, 0, 5.0); const st = phase === 'fuera' ? 'v' : phase === 'parado' && ctl.window ? 'v' : 'r'; if (key !== st) { key = st; semaforo.userData.rojo.color.set(st === 'r' ? '#ff1a10' : '#2a0504').multiplyScalar(st === 'r' ? 2.4 : 1); semaforo.userData.verde.color.set(st === 'v' ? '#22ff55' : '#04200b').multiplyScalar(st === 'v' ? 2.8 : 1); }
    for (const p of crew) p.update(dt);
  }
  return { update, group: G, crew, get car() { return car; }, dispose() { release(); crew.forEach(p => p.dispose()); G.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.geometry.userData.shared) { o.geometry.dispose(); if (!o.material.userData.shared) o.material.dispose(); } }); G.removeFromParent(); } };
}
