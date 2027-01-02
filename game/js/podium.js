// FORMULA ULTIMATE — Final de carrera con personas de verdad. Primero el parque cerrado: el coche se detiene ante su tablero, el piloto
// suelta el volante, sale por encima del halo, lo celebra de pie sobre el coche, salta al suelo, corre hacia su equipo y se quita el
// casco. Después, el podio: tres pilotos sin casco, trofeos, champán, confeti y fuegos artificiales. Realización propia de TV por planos.
//   createPodium(scene, track, top3, opts) → { group, update(dt, t, camera), dispose, parked, duration, skip(t) }
//   opts: mePos (puesto del jugador, 1…n) · me ({team, model} del jugador) · drivers (createDrivers) · fx · title · sub · onFirework · onPodium
//   skip(t) devuelve el instante del podio si aún se está en el parque cerrado, o false si ya toca ir a la clasificación.
import { pintarSocio } from './socios.js';
import * as THREE from 'three';
import { createPerson, createCrew, peopleReady, caminar, clipDuration } from './people.js';
import { loadModel } from './assets.js';
import { getQuality } from './textures.js';


const col = (c) => new THREE.Color(c || '#cccccc');
function label(text, sub, w = 1024, h = 256, bg = '#202327') {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = '#E85B32'; g.fillRect(0, h - 14, w, 14);
  g.fillStyle = '#F3F2EE'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `italic 900 ${Math.round(h * .38)}px "Titillium Web", "Arial Narrow", sans-serif`;
  for (let f = Math.round(h * .38); f > 24 && g.measureText(text).width > w * .92; f -= 6) g.font = `italic 900 ${f}px "Titillium Web", "Arial Narrow", sans-serif`;
  g.fillText(text, w / 2, sub ? h * .4 : h * .5);
  if (sub) { g.font = `600 ${Math.round(h * .14)}px "Titillium Web", Arial, sans-serif`; g.fillStyle = '#D8D9D5'; g.fillText(sub, w / 2, h * .76); }
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  return tx;
}

function driver(team) {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: col(team.c1), roughness: .6 });
  const accent = new THREE.MeshStandardMaterial({ color: col(team.c2), roughness: .45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .5 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: .08, metalness: .6 });
  const cap = (r, l, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 12), m);
  const legL = cap(.1, .55, suit), legR = cap(.1, .55, suit);
  legL.position.set(-.12, .4, 0); legR.position.set(.12, .4, 0);
  const torso = cap(.21, .42, suit); torso.position.y = 1.05;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(.215, .215, .09, 16), accent); band.position.y = 1.02;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(.17, 20, 14), accent); helmet.position.y = 1.55;
  const vz = new THREE.Mesh(new THREE.SphereGeometry(.172, 20, 10, Math.PI * .15, Math.PI * .7, Math.PI * .38, Math.PI * .2), visor);
  vz.position.y = 1.55;
  const mkArm = (s) => {
    const sh = new THREE.Group(); sh.position.set(s * .27, 1.28, 0);
    const a = cap(.075, .5, suit); a.position.y = -.3; sh.add(a);
    const glove = new THREE.Mesh(new THREE.SphereGeometry(.08, 10, 8), dark); glove.position.y = -.6; sh.add(glove);
    return sh;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  g.add(legL, legR, torso, band, helmet, vz, armL, armR);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return { g, armL, armR };
}
function trophy(scale = 1) {
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: .9, roughness: .22 });
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.07, .09, .08, 16), new THREE.MeshStandardMaterial({ color: 0x202327, roughness: .4 }));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.02, .03, .14, 12), gold); stem.position.y = .11;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.1, .04, .18, 18, 1, true), gold); cup.position.y = .27;
  cup.material.side = THREE.DoubleSide;
  g.add(base, stem, cup); g.scale.setScalar(scale);
  return g;
}

// versión de reserva, sin modelos de personas (si people.glb no carga)
function podioBasico(scene, track, top3, opts = {}) {
  const t = track, N = t.N;
  const i0 = Math.round(95 / t.ds) % N;
  const P = t.pts[i0], T = t.tan[i0], S = t.side[i0];
  const group = new THREE.Group();
  group.position.set(P.x, P.y, P.z);
  // el podio mira hacia atrás (hacia la cámara que llega por la recta)
  group.rotation.y = Math.atan2(-T.x, -T.z);
  scene.add(group);

  const graphite = new THREE.MeshStandardMaterial({ color: 0x202327, roughness: .55 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf3f2ee, roughness: .5 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe85b32, roughness: .45, emissive: 0xe85b32, emissiveIntensity: .25 });
  // escenario
  const stage = new THREE.Mesh(new THREE.BoxGeometry(9, .3, 4.2), graphite); stage.position.set(0, .15, -1.2); stage.receiveShadow = true; group.add(stage);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(9.02, .06, .05), orange); trim.position.set(0, .3, .9); group.add(trim);
  const steps = [[0, 1.25, '1'], [-2.1, .9, '2'], [2.1, .62, '3']];
  const tops = [];
  steps.forEach(([x, h, n]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.9, h, 1.6), white); b.position.set(x, .3 + h / 2, -1); b.castShadow = b.receiveShadow = true; group.add(b);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.9, h), new THREE.MeshStandardMaterial({ map: label(n, null, 256, 256, '#F3F2EE'), roughness: .5 }));
    face.material.map.needsUpdate = true;
    // número en grafito sobre blanco
    { const cv = face.material.map.image, g = cv.getContext('2d'); g.fillStyle = '#F3F2EE'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#E85B32'; g.fillRect(0, 238, 256, 18); g.fillStyle = '#202327'; g.font = 'italic 900 170px "Titillium Web", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 128, 120); face.material.map.needsUpdate = true; }
    face.position.set(x, .3 + h / 2, -.19); group.add(face);
    tops.push(new THREE.Vector3(x, .3 + h, -1));
  });
  // telón de fondo con el nombre del Gran Premio
  const back = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.4), new THREE.MeshStandardMaterial({ map: label(opts.title || 'GRAN PREMIO', opts.sub || 'FORMULA ULTIMATE', 1536, 512), roughness: .7, emissive: 0xffffff, emissiveIntensity: .08 }));
  back.material.emissiveMap = back.material.map;
  back.position.set(0, 2.9, -3.1); group.add(back);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(10.4, 3.8, .2), graphite); frame.position.set(0, 2.9, -3.22); group.add(frame);
  for (const x of [-5.3, 5.3]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.25, 5, .25), graphite); m.position.set(x, 2.5, -3.2); group.add(m); }
  const lamp = new THREE.PointLight(0xfff1dc, 30, 18, 1.6); lamp.position.set(0, 5, 2.5); group.add(lamp);

  // pilotos y trofeos
  const order = [0, 1, 2];
  const drivers = order.map((k) => {
    const c = top3[k]; if (!c) return null;
    const d = driver(c.team); d.g.position.copy(tops[k]); group.add(d.g);
    const tr = trophy(k === 0 ? 1.25 : 1); tr.position.set(0, -.62, .05); d.armR.add(tr);
    // botella de champán en la mano izquierda
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(.04, .045, .3, 10), new THREE.MeshStandardMaterial({ color: 0x1d3b22, roughness: .2, metalness: .3 }));
    bottle.position.set(0, -.68, .05); d.armL.add(bottle);
    return { ...d, k, bottle };
  });

  // coches en el parque cerrado (delante del podio, en abanico)
  const parked = [];
  top3.forEach((c, k) => {
    if (!c?.model) return;
    const m = c.model.root || c.model;
    const local = new THREE.Vector3([0, -3.6, 3.6][k], 0, 5.2 + (k ? .8 : 0));
    const wp = local.clone().applyEuler(group.rotation).add(group.position);
    m.position.set(wp.x, P.y, wp.z);
    m.rotation.set(0, group.rotation.y + Math.PI + [0, .35, -.35][k], 0);
    parked.push(m);
  });

  // confeti: instancias de papelitos con los colores de los tres equipos + naranja y blanco
  const confN = 360;
  const conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(.08, .13), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), confN);
  const palette = [...top3.filter(Boolean).flatMap(c => [c.team.c1, c.team.c2]), '#E85B32', '#F3F2EE', '#D9B45A'].map(col);
  const cd = [];
  for (let i = 0; i < confN; i++) {
    cd.push({ p: new THREE.Vector3((Math.random() - .5) * 11, 6 + Math.random() * 6, -2 + Math.random() * 7), v: new THREE.Vector3((Math.random() - .5) * .6, -(.6 + Math.random() * .7), (Math.random() - .5) * .6), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), s: 1 + Math.random() * 6, born: 1.2 + Math.random() * 5 });
    conf.setColorAt(i, palette[i % palette.length]);
  }
  conf.instanceColor.needsUpdate = true;
  conf.frustumCulled = false; group.add(conf);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V1 = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 0);

  const wp = new THREE.Vector3(), vel = new THREE.Vector3();
  const toWorld = (v, out) => out.copy(v).applyEuler(group.rotation).add(group.position);
  let fwT = .8;
  function update(dt, time, camera) {
    // pilotos: saltan y levantan los brazos; el ganador alza el trofeo
    for (const d of drivers) {
      if (!d) continue;
      const ph = time * (d.k === 0 ? 5.2 : 4.2) + d.k;
      const raise = Math.min(1, Math.max(0, (time - .6 - d.k * .25) / .8));
      const jump = d.k === 0 ? Math.max(0, Math.sin(ph)) * .12 * raise : Math.max(0, Math.sin(ph)) * .05 * raise;
      d.g.position.y = tops[d.k].y + jump;
      d.armR.rotation.z = Math.PI * (.92 * raise) + Math.sin(ph) * .08;
      d.armL.rotation.z = -Math.PI * (.55 + .25 * raise) + Math.sin(ph + 1) * .1;
      d.armL.rotation.x = -.4 * raise;
      // champán desde la botella a partir de los 3 s
      if (time > 3 && time < 9 && opts.fx) {
        d.bottle.getWorldPosition(wp);
        for (let k = 0; k < 3; k++) {
          vel.set((Math.random() - .5) * 2, 3 + Math.random() * 2, (Math.random() - .5) * 2);
          const fwd = new THREE.Vector3(Math.sin(group.rotation.y), 0, Math.cos(group.rotation.y));
          vel.addScaledVector(fwd, 2.5 + Math.random() * 1.5);
          opts.fx.sparks.emit(wp, vel, { color: [1, .97, .82], alpha: .85, size: .07 + Math.random() * .05, grow: .05, life: .7 + Math.random() * .5, drag: .8, grav: 6 });
        }
      }
    }
    // confeti
    for (let i = 0; i < confN; i++) {
      const c = cd[i];
      if (time < c.born) { M4.compose(Z, Q, Z); conf.setMatrixAt(i, M4); continue; }
      c.p.addScaledVector(c.v, dt); c.p.x += Math.sin(time * 1.3 + i) * dt * .25;
      if (c.p.y < .32) c.p.y = .32 + Math.random() * .01, c.v.set(0, 0, 0);
      c.r.x += dt * c.s; c.r.y += dt * c.s * .7;
      Q.setFromEuler(c.r); M4.compose(c.p, Q, V1); conf.setMatrixAt(i, M4);
    }
    conf.instanceMatrix.needsUpdate = true;
    // fuegos artificiales sobre el telón
    fwT -= dt;
    if (fwT <= 0 && opts.fx && time < 11) {
      fwT = .55 + Math.random() * .6;
      toWorld(new THREE.Vector3((Math.random() - .5) * 14, 9 + Math.random() * 5, -6 - Math.random() * 4), wp);
      const hue = Math.random() < .5 ? [1, .45, .2] : Math.random() < .5 ? [1, .95, .85] : [1, .78, .35];
      for (let k = 0; k < 60; k++) {
        const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), s = 7 + Math.random() * 3;
        vel.set(Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s, Math.sin(b) * Math.sin(a) * s);
        opts.fx.sparks.emit(wp, vel, { color: hue, alpha: 1, size: .22, grow: -.15, life: .9 + Math.random() * .6, drag: 1.6, grav: 4 });
      }
      opts.onFirework?.();
    }
    // cámara de retransmisión: plano general → recorrido lateral → primer plano del ganador
    if (camera) {
      const k = Math.min(1, time / 11), e = k * k * (3 - 2 * k);
      const ang = -.9 + e * 1.5, dist = 13 - e * 6.5, h = 3.2 - e * 1.2;
      toWorld(new THREE.Vector3(Math.sin(ang) * dist, h, Math.cos(ang) * dist), camera.position);
      toWorld(new THREE.Vector3(0, 1.6 + e * .5, -1), wp);
      camera.lookAt(wp); camera.fov = 46 - e * 8; camera.updateProjectionMatrix();
    }
  }
  function dispose() {
    scene.remove(group);
    group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) for (const m of [].concat(o.material)) { m.map?.dispose(); m.dispose(); } });
  }
  return { group, update, dispose, parked, duration: 13, skip: () => false };
}

const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = v => { v = cl(v); return v * v * (3 - 2 * v); }, mix = (a, b, k) => a + (b - a) * k;
// textura con proporción real (sin estirar): número de tablero, telón…
function panel(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const num = (n, bg, fg) => panel(256, 256, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = '900 210px "Titillium Web", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, h / 2 + 12); });

export function createPodium(scene, track, top3, opts = {}) {
  if (!peopleReady()) return podioBasico(scene, track, top3, opts);
  try { return ceremonia(scene, track, top3, opts); } catch (e) { console.warn('ceremonia', e); return podioBasico(scene, track, top3, opts); }
}

function ceremonia(scene, track, top3, opts) {
  const t = track, N = t.N, low = getQuality() === 'baja', i0 = Math.round(95 / t.ds) % N, P0 = t.pts[i0], TN = t.tan[i0], half = t.half || 6.5;
  const group = new THREE.Group(); group.position.set(P0.x, P0.y, P0.z); group.rotation.y = Math.atan2(-TN.x, -TN.z); scene.add(group); group.updateMatrixWorld(true);
  const own = [], keep = o => (own.push(o), o), std = o => keep(new THREE.MeshStandardMaterial(o)), geo = g => keep(g);
  const add = (g, m, x, y, z, par = group) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  // altura del asfalto en coordenadas del escenario (rasante real + bombeo de 7 cm)
  const suelo = (x, z) => { const f = i0 - z / t.ds, i = Math.floor(f), k = f - i, a = t.pts[((i % N) + N) % N].y, b = t.pts[(((i + 1) % N) + N) % N].y; return a + (b - a) * k - P0.y + (Math.abs(x) < half ? .07 * (1 - (x / half) ** 2) : .03); };
  const focus = opts.mePos <= 3 ? opts.mePos - 1 : 0, F = top3[focus], HEADS = top3.map((c, k) => c?.cabeza ?? [0, 3, 2][k]), gana = opts.mePos === 1, sube = opts.mePos <= 3;

  // ---- escenario
  const dark = std({ color: 0x16191d, roughness: .5 }), wh = std({ color: 0xeceae4, roughness: .42 }), org = std({ color: 0xe85b32, roughness: .4, emissive: 0xe85b32, emissiveIntensity: .35 }), alu = std({ color: 0xa9afb5, roughness: .32, metalness: .9 });
  add(geo(new THREE.BoxGeometry(10, 1.2, 4.4)), dark, 0, -.25, -1.2); add(geo(new THREE.BoxGeometry(10.04, .05, .04)), org, 0, .325, 1.0);
  const tops = [];
  [[0, .78, '1'], [-2.2, .52, '2'], [2.2, .34, '3']].forEach(([x, h, n]) => {
    add(geo(new THREE.BoxGeometry(2.0, h, 1.7)), wh, x, .35 + h / 2, -1.1); add(geo(new THREE.BoxGeometry(2.04, .035, 1.74)), dark, x, .35 + h, -1.1); add(geo(new THREE.BoxGeometry(2.0, .03, .02)), org, x, .35 + h - .05, -.24);
    const hh = Math.min(h * .8, .5), f = add(geo(new THREE.PlaneGeometry(hh, hh)), std({ map: keep(num(n, '#eceae4', '#16191d')), roughness: .42 }), x, .35 + h * .47, -.247); f.castShadow = false; tops.push(new THREE.Vector3(x, .3675 + h, -1.05));
  });
  const W = 1536, H = 512, bt = keep(panel(W, H, (g) => {
    const k = g.createLinearGradient(0, 0, W, H); k.addColorStop(0, '#12161b'); k.addColorStop(1, '#232a32'); g.fillStyle = k; g.fillRect(0, 0, W, H);
    g.fillStyle = '#e85b32'; for (let i = 0; i < 5; i++) { g.globalAlpha = .9 - i * .17; g.beginPath(); const x = 40 + i * 34; g.moveTo(x, H); g.lineTo(x + 18, H); g.lineTo(x + 18 + 150, 0); g.lineTo(x + 150, 0); g.fill(); } g.globalAlpha = 1;
    g.fillStyle = '#f3f2ee'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 104; do g.font = `900 ${s}px "Titillium Web", Arial, sans-serif`; while (g.measureText(opts.title || 'GRAN PREMIO').width > W - 420 && (s -= 4) > 30);
    g.fillText(opts.title || 'GRAN PREMIO', W / 2 + 90, 92); g.font = '600 40px "Titillium Web", Arial, sans-serif'; g.fillStyle = '#aeb6bd'; g.fillText(opts.sub || 'FORMULA ULTIMATE', W / 2 + 90, 176);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) pintarSocio(g, x + y * 7, 60 + x * 240, 236 + y * 88, 228, 57);
  }));
  const back = add(geo(new THREE.PlaneGeometry(10.2, 3.4)), std({ map: bt, roughness: .75, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: .22 }), 0, 2.35, -3.1); back.castShadow = false;
  add(geo(new THREE.BoxGeometry(10.5, 3.7, .16)), dark, 0, 2.35, -3.22); for (const x of [-5.35, 5.35]) add(geo(new THREE.BoxGeometry(.2, 5.4, .2)), alu, x, 2.1, -3.2); add(geo(new THREE.BoxGeometry(10.9, .2, .2)), alu, 0, 4.7, -3.2);
  for (let i = 0; i < 6; i++) add(geo(new THREE.BoxGeometry(.5, .1, .12)), std({ color: 0x111111, emissive: 0xfff0d8, emissiveIntensity: 3.2 }), -4 + i * 1.6, 4.58, -3.05).castShadow = false;

  // ---- parque cerrado: tableros y coches. El protagonista queda en el carril del lado del equipo
  const Z0 = 13, lanes = [-.9, 2.35, 5.05].map(x => Math.min(x, half - 1.1)), orden = [focus, ...[0, 1, 2].filter(k => k !== focus)], parked = [], cars = [];
  orden.forEach((k, j) => {
    const c = top3[k]; if (!c?.model) return; const m = c.model.root || c.model, x = lanes[j], z = Z0 + (j ? .5 + j * .3 : 0);
    const b = new THREE.Group(); b.userData.tablero = true; b.position.set(x, suelo(x, z - 4.1), z - 4.1); group.add(b);
    add(geo(new THREE.BoxGeometry(.62, .035, .42)), dark, 0, .018, 0, b); add(geo(new THREE.CylinderGeometry(.022, .022, .9, 10)), alu, 0, .45, 0, b); add(geo(new THREE.BoxGeometry(.66, .66, .045)), dark, 0, 1.1, 0, b);
    const tx = keep(num(k + 1, k ? '#eceae4' : '#e85b32', k ? '#16191d' : '#fffdf8')), pm = std({ map: tx, roughness: .5, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: .18 });
    for (const s of [1, -1]) { const q = add(geo(new THREE.PlaneGeometry(.6, .6)), pm, 0, 1.1, s * .0235, b); q.rotation.y = s > 0 ? 0 : Math.PI; q.castShadow = false; }
    m.visible = true; const e = { m, model: c.model, x, z, k }; cars[j] = e; parked.push(m); opts.drivers?.vaciar(opts.drivers.list.find(q => q.model === c.model) || {}); if (c.model.setGhost) c.model.setGhost(false);
    if (c.model.body) c.model.body.rotation.set(0, 0, 0); for (const w of c.model.wheels || []) if (w.steer) w.steer.rotation.y = 0; poner(e, z);
  });
  const pw = new THREE.Vector3(), up = new THREE.Vector3();
  function poner(e, z) { const v = (e.v3 ||= new THREE.Vector3()); v.set(e.x, suelo(e.x, z), z); group.localToWorld(v); e.m.position.copy(v); const a = suelo(e.x, z - 1.8), b = suelo(e.x, z + 1.8); e.m.rotation.order = 'YXZ'; e.m.rotation.set(-Math.atan2(a - b, 3.6), group.rotation.y + Math.PI, 0); }
  const A = cars[0], X0 = A.x, side = -1;                 // la izquierda del coche (por donde baja) cae hacia −X del escenario

  // ---- personas
  const Pp = [], person = o => { const p = createPerson(o); if (!p) throw new Error('sin personas'); Pp.push(p); return p; }, put = (p, x, z, yaw, y) => { group.add(p.root); p.root.position.set(x, y ?? suelo(x, z), z); p.root.rotation.set(0, yaw, 0); return p; };
  const hero = person({ team: F.team, cabeza: HEADS[focus], ropa: 'casco' }); hero.mood = .5; (F.model.body || F.model.root || F.model).add(hero.root); hero.play('conducir', { fade: 0, t: 1 }).update(0);
  const xc = Math.max(-half + 1.3, -5.1), crew = [], nC = low ? 3 : 6, spots = [[0, 0], [.95, -1.15], [-.35, 1.25], [.1, -2.3], [-.55, 2.5], [-.75, -1.2]];
  for (let i = 0; i < nC; i++) { const p = createCrew('brazos', F.team, { cabeza: (HEADS[focus] + 1 + i) % 4, ropa: i % 3 === 1 ? 'gorra' : i % 3 === 2 ? 'pelo' : 'auricular' }); if (!p) break; p.vivo = !low; Pp.push(p); const x = xc + spots[i][0], z = 7.6 + spots[i][1]; put(p, x, z, Math.atan2(X0 - x, Z0 - z)); p.home = [x, z]; p.mood = .9; p.k = i; crew.push(p); }
  // valla publicitaria detrás del equipo
  const vt = keep(panel(1024, 307, (g, w, h) => { g.fillStyle = '#16191d'; g.fillRect(0, 0, w, h); g.fillStyle = '#e85b32'; g.fillRect(0, h - 12, w, 12); g.fillStyle = '#f3f2ee'; g.font = '900 64px "Titillium Web", Arial, sans-serif'; g.textBaseline = 'middle'; g.font = '900 84px "Titillium Web", Arial, sans-serif'; g.fillText('FORMULA ULTIMATE', 60, 96); [7, 2, 4].forEach((k, i) => pintarSocio(g, k, 60 + i * 306, 170, 292, 73)); }));
  const vm = std({ map: vt, roughness: .5 }); for (let i = 0; i < 3; i++) { const x = xc - 1.05, z = 5.2 + i * 3.05, b = add(geo(new THREE.BoxGeometry(.05, .9, 3)), vm, x, suelo(x, z) + .5, z); b.castShadow = true; }
  const pods = top3.map((c, k) => { if (!c) return null; const p = person({ team: c.team, cabeza: HEADS[k], ropa: k === 1 ? 'pelo' : 'gorra', detalle: low ? 'media' : 'alta', altura: [1, .985, 1.02][k] }); p.vivo = true; put(p, tops[k].x, tops[k].z, -tops[k].x * .05, tops[k].y); p.root.visible = false; p.mood = [1, .7, .75][k]; return p; });
  loadModel('menu_trophy').then(M => { if (dead) return; const src = M?.nodes?.trophy; pods.forEach((p, k) => { if (!p) return; const g = new THREE.Group(); let o; if (src) { o = src.clone(true); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); } else { o = trophy(1.6); o.traverse(q => { if (q.isMesh) { keep(q.geometry); keep(q.material); } }); } o.visible = true; o.scale.multiplyScalar(k ? .85 : 1); o.scale.y *= k ? .66 : .72; o.position.y = -.10; g.add(o); g.traverse(q => { q.castShadow = true; }); p.copa = g; if (fase === 'podio' && !champ) p.setProp(g); }); });

  // ---- confeti
  const cN = low ? 160 : 420, conf = new THREE.InstancedMesh(geo(new THREE.PlaneGeometry(.045, .075)), keep(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .45, metalness: .2 })), cN), pal = [...top3.filter(Boolean).flatMap(c => [c.team.c1, c.team.c2]), '#E85B32', '#F3F2EE', '#D9B45A'].map(col), cd = [];
  for (let i = 0; i < cN; i++) { cd.push({ p: new THREE.Vector3((Math.random() - .5) * 10, 5.2 + Math.random() * 7, -2.6 + Math.random() * 6), v: .55 + Math.random() * .6, r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), s: 2 + Math.random() * 6 }); conf.setColorAt(i, pal[i % pal.length]); }
  conf.frustumCulled = false; conf.visible = false; group.add(conf); const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);

  // ---- guion (segundos). Cada tramo del parque cerrado: [nombre, duración]
  const vs = gana ? 1.12 : 1.4, G = gana ? { llega: 2.3, sale: 7.4 / vs, arriba: 3.2, baja: 3.5 / 1.12, corre: 0, abraza: 2.7, casco: 3.9 } : sube ? { llega: 0, sale: 7.4 / vs, arriba: 2.0, baja: 3.5 / 1.2, corre: 0, abraza: 0, casco: 0 } : { llega: 0, sale: 0, arriba: 2.6, baja: 0, corre: 0, abraza: 0, casco: 0 };
  const L0 = { x: X0 + side * 1.29, z: Z0 }, B = crew[0] ? { x: crew[0].root.position.x, z: crew[0].root.position.z } : { x: xc, z: 7.6 }, dB = Math.hypot(B.x - L0.x, B.z - L0.z); if (gana) G.corre = Math.max(.4, (dB - .5) / 3.5);
  const TURNO = [2, 1, 0].filter(k => k !== focus).concat(focus), mano = (a, b, k) => (Math.sin(reloj * a + b) + .5 * Math.sin(reloj * a * 2.1 + b * 3)) * k; let reloj = 0;      // mano: temblor suave del operador de cámara
  let cierre = false; const S = {}; let acc = 0; for (const k in G) { S[k] = acc; acc += G[k]; } const T1 = acc, TP = sube ? 15.2 : 11, CH = sube ? 6.6 : 4.6, C2 = CH + (sube ? 2.6 : 1.8), FIN = CH + (sube ? 5.2 : 3.6), duration = T1 + TP;
  let fase = '', champ = false, dead = false, fwT = .6, cork = -1; const ent = {};
  const once = (k, f) => { if (!ent[k]) { ent[k] = 1; f(); } };
  const cam = (c, px, py, pz, lx, ly, lz, fov) => { pw.set(px + mano(.7, 1, .014), py + suelo(px, pz) + mano(.55, 2, .011), pz); group.localToWorld(c.position.copy(pw)); up.set(lx + mano(.5, 4, .012), ly + suelo(lx, lz) + mano(.43, 5, .009), lz); c.lookAt(group.localToWorld(up)); const f = c.aspect < 1 ? Math.min(75, fov * 1.55) : fov; if (Math.abs(c.fov - f) > .01) { c.fov = f; c.updateProjectionMatrix(); } };
  const wq = new THREE.Quaternion(), bq = new THREE.Quaternion(), vel = new THREE.Vector3(), wp = new THREE.Vector3();
  const volante = () => { const sw = F.model.steerWheel; if (!sw || !F.model.stwOut) return; hero.root.updateWorldMatrix(true, true); hero.obj.getWorldPosition(wp); hero.obj.getWorldQuaternion(wq); F.model.body.worldToLocal(sw.position.copy(wp)); F.model.body.getWorldQuaternion(bq); sw.quaternion.copy(bq.invert().multiply(wq)); };

  function parque(time, dt, c) {
    const s = time;
    if (s < S.sale || (G.llega && s < G.llega)) {        // llega frenando hasta su tablero
      const k = cl(s / (G.llega - .35)), d = 11 * (1 - k) * (1 - k); poner(A, Z0 + d); const v = 22 * (1 - k) / (G.llega - .35); for (const w of A.model.wheels || []) w.spin.rotation.x += v * dt / .36; hero.play('conducir').seek(1);
    } else poner(A, Z0);
    if (G.sale && s >= S.sale && s < S.arriba) { once('sale', () => { hero.play('salir', { once: true, fade: .12, speed: vs }); if (G.llega) opts.onCheer?.(); }); volante(); }
    if (G.arriba && s >= S.arriba && s < S.arriba + G.arriba) once('arriba', () => { volante(); hero.play('victoria', { fade: G.sale ? .3 : 0 }); });
    if (G.baja && s >= S.baja && s < S.corre) once('baja', () => hero.play('bajar', { once: true, fade: .25, speed: 3.5 / G.baja }));
    if (G.corre && s >= S.corre) {
      once('corre', () => { put(hero, L0.x, L0.z, Math.atan2(B.x - L0.x, B.z - L0.z)); hero.play('correr', { fade: 0 }); });
      const u = cl((s - S.corre) / G.corre), D = dB - .46, ux = (B.x - L0.x) / dB, uz = (B.z - L0.z) / dB;
      if (s < S.abraza) { hero.root.position.set(L0.x + ux * D * u, suelo(L0.x, L0.z + uz * D * u), L0.z + uz * D * u); }
      else once('abraza', () => { hero.root.position.set(L0.x + ux * D, suelo(L0.x + ux * D, L0.z + uz * D), L0.z + uz * D); hero.play('abrazo', { fade: .18 }); crew[0]?.play('abrazo', { fade: .18, t: .4 }); if (crew[0]) crew[0].root.rotation.y = Math.atan2(-ux, -uz); });
    }
    if (G.casco && s >= S.casco) once('casco', () => { hero.play('quitar_casco', { fade: 0, once: true, speed: .98 }); hero.setRopa('casco_cara'); hero.vivo = true; hero.root.position.x += .55; hero.root.position.z += .5; hero.root.rotation.y = 1.25; hero.mood = .25; crew[0]?.play('aplaudir', { fade: 0 }); });
    for (const p of crew) p.root.visible = gana && s >= S.corre;      // el equipo entra en plano con la carrera; antes taparía la cámara en pistas estrechas
    for (const p of crew) if (p.k || s < S.abraza) p.play(s < S.sale + .5 && G.llega ? (p.k % 2 ? 'aplaudir' : 'festejo') : ['festejo', 'aplaudir', 'saludar', 'festejo', 'aplaudir', 'festejo'][p.k], { fade: .35, t: p.k * .37, speed: .92 + p.k * .05 });
    // realización
    if (!c) return;
    if (G.llega && s < G.llega) { const k = ss(s / G.llega); cam(c, X0 - 2.5 + k * .4, .75, Z0 - 6.4, X0 + .1, .72 + .1 * k, Z0 - 2.2 + 3 * (1 - k), 38); }
    else if (G.sale && s < S.sale + G.sale * .52) { const k = ss((s - S.sale) / (G.sale * .52)); cam(c, X0 - 2.5 + .5 * k, 1.72 + .1 * k, Z0 - 3.1 + .5 * k, X0, .92 + .16 * k, Z0 + .05, 34 - 3 * k); }
    else if (G.sale && s < S.arriba) { const k = ss((s - S.sale - G.sale * .52) / (G.sale * .48)); cam(c, X0 - 3.1, .72, Z0 - 4.3 + .4 * k, X0, 1.05 + .42 * k, Z0, 42); }
    else if (s < S.arriba + G.arriba) { const k = (s - S.arriba) / G.arriba, a = -.62 + .5 * k; cam(c, X0 + Math.sin(a) * 4.6, .62 + .12 * k, Z0 - Math.cos(a) * 4.9, X0, 1.72, Z0, 38 - 3 * k); }
    else if (G.baja && s < S.baja + G.baja) { const k = ss((s - S.baja) / G.baja); cam(c, X0 - 4.2, 1.25, Z0 - 5.2 + .3 * k, X0 - .25 - .9 * k, 1.75 - .78 * k, Z0, 37); }
    else if (G.corre && s < S.abraza) { const k = cl((s - S.corre) / G.corre); cam(c, mix(X0 - .3, X0 - .7, k), 1.5, mix(Z0 - 9.6, Z0 - 8.9, k), mix(L0.x, B.x + .5, ss(k)), 1.12, mix(L0.z, B.z + .3, ss(k)), 37); }
    else if (G.abraza && s < S.casco) { const k = (s - S.abraza) / G.abraza; cam(c, B.x + 3.7 - .4 * k, 1.5, B.z - 1.4 + 1.2 * k, B.x + .25, 1.22, B.z + .2, 34 - 3 * k); }
    else if (G.casco) { const h = hero.root.position, k = (s - S.casco) / G.casco; cam(c, h.x + 2.35 - .35 * k, 1.58, h.z + .75 - .2 * k, h.x, 1.47, h.z, 30 - 5 * ss(k * 1.4)); }
    hero.gaze = s > S.casco + 1.8 && G.casco ? c.position : null;
  }
  function podio(s, dt, c) {
    once('podio', () => {
      fase = 'podio'; hero.root.visible = false; conf.visible = true; pods.forEach((p, k) => { if (!p) return; p.root.visible = true; if (p.copa) p.setProp(p.copa); p.play('trofeo_quieto', { fade: 0, t: k * 1.3 }); });
      crew.forEach((p, i) => { const x = -3.7 + i * 1.25, z = 4.3 + (i % 2) * .7; p.root.visible = true; put(p, x, z, Math.atan2(-x * .3, -5) + 0); p.play(['festejo', 'aplaudir'][i % 2], { fade: 0, t: i * .3 }); });
      for (const e of cars) if (e) { e.x = [-4.2, 0, 4.2][[1, 0, 2][e.k]] * Math.min(1, (half - 1.2) / 5.3); poner(e, 9.2 + (e.k ? .7 : 0)); }
      group.traverse(o => { if (o.userData.tablero) o.visible = false; }); if (T1 > 0) opts.onPodium?.();
    });
    // cada uno levanta su copa cuando le toca (el protagonista al final, con el primer plano) y los demás lo miran y lo saludan
    const turno = s < 1.6 ? 0 : s < CH * .4 ? 1 : 2; if (!champ) pods.forEach((p, k) => {
      if (!p) return; const o = TURNO.indexOf(k), t0 = [.25, 1.6, CH * .4][o]; if (s >= t0 && !p.alzo) { p.alzo = s; p.play('trofeo', { fade: .7, t: .1 }); } else if (p.alzo && s > p.alzo + 4.6 && o < 2) p.play('trofeo_quieto', { fade: 1 });
      const q = pods[TURNO[turno]]; if (o !== turno && q) { p.gaze = (p.g3 ||= new THREE.Vector3()).copy(tops[TURNO[turno]]).setY(tops[TURNO[turno]].y + 1.7); group.localToWorld(p.gaze); if (!p.si || s > p.si) { p.si = s + 2 + k * .7; p.asentir(); } } else p.gaze = o === 2 && s > CH * .55 && c ? c.position : null;
    });
    // con el champán se giran unos hacia otros, sin salirse del escalón
    if (champ && s < FIN) pods.forEach((p, k) => { if (!p) return; const u = s - CH, d = k === 0 ? .62 * Math.sin(u * 1.15 + .4) : (k === 1 ? 1 : -1) * (.62 + .22 * Math.sin(u * 1.5 + k)); p.yw = (p.yw ?? 0) + (d - (p.yw ?? 0)) * (1 - Math.exp(-dt * 2.4)); p.root.rotation.y = -tops[k].x * .05 + p.yw; p.gaze = (p.g3 ||= new THREE.Vector3()).copy(tops[k ? 0 : d > 0 ? 2 : 1] || tops[0]); p.gaze.y += 1.6; group.localToWorld(p.gaze); p.mirar = .7; });
    if (s > CH && !champ) { champ = true; pods.forEach((p, k) => { if (!p) return; p.setProp('champan'); p.play('champan', { fade: .8, t: k * .5, speed: 1 + k * .06 }); }); }
    // cierre, tras un corte de cámara: copas otra vez arriba para el ganador y los otros dos aplauden y saludan a la gente
    if (s >= FIN && !cierre) { cierre = true; pods.forEach((p, k) => { if (!p) return; p.gaze = null; p.mirar = 1; p.setProp(k ? null : p.copa); p.play(['trofeo', 'saludar', 'aplaudir'][k], { fade: 0, t: k ? .3 : .9 }); }); }
    if (cierre) pods.forEach((p, k) => { if (!p) return; const d = [.18 * Math.sin(s * .8), .42, -.42][k]; p.yw += (d - p.yw) * (1 - Math.exp(-dt * 3)); p.root.rotation.y = -tops[k].x * .05 + p.yw; if (k && tops[0]) { const mira = Math.sin(s * 1.1 + k * 2) > .2; p.gaze = mira ? (p.g3 ||= new THREE.Vector3()).copy(tops[0]).setY(tops[0].y + 1.7) : null; if (mira) group.localToWorld(p.gaze); } });
    if (champ && !cierre) pods.forEach((p, k) => {       // chorro desde la boca de la botella, con pulsos
      if (!p || !opts.fx || s < CH + .9 + k * .25 || s > FIN - .3) return; p.obj.localToWorld(wp.set(0, .14, 0)); vel.set(0, 1, 0).applyQuaternion(p.obj.getWorldQuaternion(wq)); const dx = vel.x, dy = vel.y, dz = vel.z, n = low ? 5 : 16, pw_ = .75 + .25 * Math.sin(s * 9 + k * 2);
      for (let i = 0; i < n; i++) { const a = (4.6 + Math.random() * 2.2) * pw_, j = .75; vel.set(dx * a + (Math.random() - .5) * j, dy * a + (Math.random() - .5) * j + .5, dz * a + (Math.random() - .5) * j); opts.fx.sparks.emit(wp, vel, { color: [.95, .93, .84], alpha: .9, size: .05 + Math.random() * .06, grow: .1, life: .55 + Math.random() * .5, drag: .7, grav: 8 }); }
    });
    for (let i = 0; i < cN; i++) { const q = cd[i]; if (q.p.y > .37 - (q.p.z > 1 ? .35 : 0)) { q.p.y -= q.v * dt; q.p.x += Math.sin(s * 1.6 + i) * dt * .28; q.r.x += dt * q.s; q.r.y += dt * q.s * .7; } Q.setFromEuler(q.r); conf.setMatrixAt(i, M4.compose(q.p, Q, ONE)); } conf.instanceMatrix.needsUpdate = true;
    fwT -= dt; if (fwT <= 0 && opts.fx && s < TP - 2) {
      fwT = .6 + Math.random() * .7; wp.set((Math.random() - .5) * 16, 9 + Math.random() * 5, -8 - Math.random() * 5); group.localToWorld(wp); const hue = [[1, .45, .2], [1, .95, .85], [1, .78, .35], [.6, .8, 1]][Math.random() * 4 | 0];
      for (let k = 0; k < (low ? 26 : 60); k++) { const a = Math.random() * 6.283, b = Math.acos(2 * Math.random() - 1), v = 7 + Math.random() * 3; vel.set(Math.sin(b) * Math.cos(a) * v, Math.cos(b) * v, Math.sin(b) * Math.sin(a) * v); opts.fx.sparks.emit(wp, vel, { color: hue, alpha: 1, size: .2, grow: -.14, life: .9 + Math.random() * .6, drag: 1.6, grav: 4 }); } opts.onFirework?.();
    }
    if (!c) return; const y = P0.y; const C = (px, py, pz, lx, ly, lz, f) => { px += mano(.7, 1, .016); py += mano(.55, 2, .012); lx += mano(.5, 4, .014); ly += mano(.43, 5, .01); pw.set(px, py, pz); c.position.copy(group.localToWorld(pw)); c.lookAt(group.localToWorld(up.set(lx, ly, lz))); focoD = c.position.distanceTo(up); const v = c.aspect < 1 ? Math.min(78, f * 1.75) : f; if (Math.abs(c.fov - v) > .01) { c.fov = v; c.updateProjectionMatrix(); } };
    const a1 = CH * .42, fx_ = tops[Math.min(2, sube ? focus : 0)];
    if (s < a1) { const k = ss(s / a1); C(-3.4 + 2 * k, 2.3 - .2 * k, 8.4 - 1.6 * k, 0, 1.95, -1, 39 - 3 * k); }                                 // general, por encima del equipo
    else if (s < CH) { const k = (s - a1) / (CH - a1); C(fx_.x - 1.75 + .35 * k, fx_.y + 1.62, 1.55 - .2 * k, fx_.x + .06, fx_.y + 1.5, -1.05, 36); }   // primer plano del protagonista
    else if (s < C2) { const k = (s - CH) / (C2 - CH); C(2.6 - 1.5 * k, 1.75 + .12 * k, 3.9 - .3 * k, -.05, 1.8, -1, 50); }                    // los tres con el champán
    else if (s < FIN) { const k = (s - C2) / (FIN - C2), l = fx_.x > 0 ? 1 : -1; C(fx_.x + l * (1.75 - .4 * k), fx_.y + 1.05 + .1 * k, 1.35, fx_.x - l * .12, fx_.y + 1.42, -1, 46); }      // de cerca y desde abajo
    else { const k = ss((s - FIN) / (TP - FIN)); C(-1.7 + 1.9 * k, 2.35 + .75 * k, 4.7 + 3.9 * k, 0, 1.95, -1, 44); }                          // la grúa sube y se abre
  }
  let focoD = 0;
  function update(dt, time, camera) {
    reloj += dt; if (time < T1) parque(time, dt, camera); else podio(time - T1, dt, camera);
    for (const p of Pp) if (p.root.visible) p.update(dt * 1);
    if (fase !== 'podio' && ent.sale && !ent.arriba) volante();
  }
  function dispose() { dead = true; for (const p of Pp) p.dispose(); scene.remove(group); conf.dispose(); own.forEach(o => o.dispose?.()); }
  return { group, update, dispose, parked, duration, foco: () => fase === 'podio' ? focoD : 0, skip: s => s < T1 - .3 ? T1 : false, inicioPodio: T1 };
}
