// FORMULA ULTIMATE — Vida del garaje: mecánicos y piloto alrededor del coche, y la animación de cambio de pintura
// (dos mecánicos con pistola, frente de vapor y luz que recorre la carrocería mientras aparece la librea nueva).
// Las personas son de js/people.js; el revelado de la librea, de beginPaintWipe/setPaintWipe (js/car.js).
import * as THREE from 'three';
import { preloadPeople, createCrew, caminar } from './people.js';
import { beginPaintWipe, setPaintWipe, setStockDriver } from './car.js';

const PI = Math.PI, WIPE_T = 2.3;
// puesto · x · z · orientación (0 = hacia el morro)
const PLAN = [
  { k: 'cockpit', x: -1.22, z: -.1, yaw: PI / 2, cab: 0 },
  { k: 'brazos', x: 1.75, z: -3.75, yaw: -.35, cab: 1 },
  { k: 'tableta', x: -2.8, z: 1.75, yaw: 1.9, cab: 2 },
  { k: 'piloto', x: 2.8, z: -2.3, yaw: .7, cab: 0 },
  { k: 'rueda', x: -1.52, z: -1.72, yaw: PI / 2, cab: 3 },
  { k: 'banco', x: -6.45, z: -6.78, yaw: PI, cab: 1 }
];
const COUNT = { baja: 2, media: 4, alta: 6, ultra: 6 };

export function createGarageCrew({ parent, quality }) {
  const group = new THREE.Group(); group.name = 'garageCrew'; parent.add(group);
  let team = null, crew = [], ready = false, wipe = null, busy = 0, model = null;
  // apoyo en el suelo: el suelo horneado no recibe sombras directas
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; { const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(.32, 'rgba(0,0,0,.72)'); g.addColorStop(.62, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); for (const x of [25.5, 38.5]) { const h = c.createRadialGradient(x, 32, 1, x, 32, 10); h.addColorStop(0, 'rgba(0,0,0,.75)'); h.addColorStop(.55, 'rgba(0,0,0,.5)'); h.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = h; c.fillRect(x - 10, 22, 20, 20); } }
  const bt = new THREE.CanvasTexture(cv), bm = new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, toneMapped: false }), bg = new THREE.PlaneGeometry(1.05, 1.05).rotateX(-PI / 2);
  // vapor de pintura
  const N = 110, pos = new Float32Array(N * 3), age = new Float32Array(N).fill(9), vel = new Float32Array(N * 3), mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('a', new THREE.BufferAttribute(age, 1));
  const mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color('#fff') }, h: { value: 800 } }, vertexShader: 'attribute float a; varying float v; uniform float h; void main(){ v = a; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = h * (.16 + a * .5) / -p.z; }', fragmentShader: 'uniform vec3 c; varying float v; void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = smoothstep(1., 0., d) * (1. - smoothstep(.15, .95, v)); if (k < .004) discard; gl_FragColor = vec4(c, k * .16); }' });
  const mist = new THREE.Points(mg, mm); mist.frustumCulled = false; mist.visible = false; mist.renderOrder = 5; group.add(mist);
  const glow = new THREE.PointLight('#fff4e4', 0, 4.5, 2); glow.position.set(0, 1.6, 0); group.add(glow); let mi = 0;

  preloadPeople().then(ok => { ready = !!ok; if (team) populate(); }).catch(() => {});
  function clear() { for (const m of crew) { group.remove(m.p.root, m.b); m.p.dispose(); } crew = []; }
  function populate() {
    if (!ready || !team) return; const n = COUNT[quality()] ?? 4; if (crew.length === n) return; clear();
    for (const d of PLAN.slice(0, n)) { const p = createCrew(d.k, team, { cabeza: d.cab }); if (!p) continue; p.root.position.set(d.x, 0, d.z); p.root.rotation.y = d.yaw; group.add(p.root); const b = new THREE.Mesh(bg, bm); b.position.set(d.x, .013, d.z); group.add(b); crew.push({ p, b, d, st: '', t: 0 }); }
    dress();
  }
  // con el piloto de pie junto al coche, el habitáculo queda vacío
  function dress() { if (model) try { setStockDriver(model, !crew.some(m => m.d.k === 'piloto')); } catch (_) { /* coche sin piloto separable */ } }
  function setTeam(t, m) { const other = team?.id !== t.id; team = t; model = m; if (!crew.length) populate(); else if (other) for (const c of crew) c.p.setTeam(t); dress(); }
  const go = (k, st, o = {}) => { const m = crew.find(c => c.d.k === k); if (m) Object.assign(m, { st, t: 0, to: null, act: null }, o); };

  // cambio de pintura: nunca bloquea; otro cambio la reinicia y salir del garaje la termina
  function paint(next, prev, color) {
    finish(); if (!beginPaintWipe(next, prev)) return false; wipe = { m: next, k: 0 }; mm.uniforms.c.value.set(color).lerp(new THREE.Color('#ffffff'), .45); mist.visible = true;
    go('cockpit', 'act', { to: [-1.62, .35, PI / 2], act: 'pintar', prop: 'pistola' }); go('brazos', 'act', { to: [1.72, -2.35, -PI / 2], act: 'pintar', prop: 'pistola' }); busy = WIPE_T + .15; return true;
  }
  // mejoras: un mecánico se agacha junto al coche y ajusta la pieza
  function fit() { go('brazos', 'act', { to: [1.62, -1.75, -PI / 2], act: 'agachado_rueda', prop: null }); busy = 2.4; }
  // en las escenas de la historia solo se quedan los puestos indicados (null = todos)
  function solo(ks) { for (const m of crew) m.p.root.visible = m.b.visible = !ks || ks.includes(m.d.k); }
  function finish() { if (wipe) { setPaintWipe(wipe.m, 1); wipe = null; } glow.intensity = 0; }
  function update(dt, H) {
    dt = Math.min(dt, .1); const n = COUNT[quality()] ?? 4; if (ready && team && crew.length !== n) populate();
    if (wipe) {
      wipe.k = Math.min(1, wipe.k + dt / WIPE_T); setPaintWipe(wipe.m, wipe.k); const z = 3.15 - 6.2 * wipe.k; glow.position.set(.35, 1.45, z); glow.intensity = 7 * Math.sin(PI * Math.min(1, wipe.k * 1.05));
      for (let j = 0, e = Math.ceil(dt * 48); j < e; j++) { const i = mi++ % N, a = Math.random() * PI, w = Math.abs(z) < 1.4 ? .75 : .45; pos[i * 3] = Math.cos(a) * w * (.8 + Math.random() * .4); pos[i * 3 + 1] = .3 + Math.sin(a) * .55; pos[i * 3 + 2] = z + (Math.random() - .5) * .3; vel[i * 3] = Math.cos(a) * .35; vel[i * 3 + 1] = .12 + Math.random() * .2; vel[i * 3 + 2] = .25; age[i] = 0; }
      if (wipe.k >= 1) finish();
    }
    if (mist.visible) { let on = !!wipe; mm.uniforms.h.value = H; for (let i = 0; i < N; i++) if (age[i] < 1) { age[i] += dt * 1.1; on = true; for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt; } mg.attributes.position.needsUpdate = mg.attributes.a.needsUpdate = true; mist.visible = on; }
    if (busy > 0) busy -= dt;
    for (const m of crew) {
      const p = m.p, d = m.d;
      if (m.st === 'act') { if (m.to) { if (caminar(p, m.to[0], m.to[1], dt, { yaw: m.to[2], luego: m.act })) { m.to = null; if (m.prop) p.setProp(m.prop); } } if (busy <= 0) { m.st = 'ok'; m.t = 1.3; m.to = null; p.setProp(null); p.play('pulgar', { fade: .25 }); } }
      else if (m.st === 'ok') { m.t -= dt; if (m.t <= 0) m.st = 'back'; }
      else if (m.st === 'back' && caminar(p, d.x, d.z, dt, { yaw: d.yaw })) { m.st = ''; p.play(p.reposo, { fade: .3 }); }
      p.update(dt); m.b.position.x = p.root.position.x; m.b.position.z = p.root.position.z; m.b.rotation.y = p.root.rotation.y;
    }
  }
  return { solo, group, setTeam, paint, fit, finish, update, get busy() { return busy > 0; } };
}
