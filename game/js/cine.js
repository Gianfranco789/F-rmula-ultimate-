// FORMULA ULTIMATE — Escena de entrada: coches en carrera al caer la tarde, detrás de la portada y del menú principal.
// Usa el circuito, la luz, los coches, la física y la IA del juego (no es un vídeo).
// Tres modos: 'accion' (portada, en carrera), 'foto' (menús: la carrera detenida, cada toma mira a una escudería distinta) y
// 'auto' (elegir piloto o equipo: ese coche, solo, parado en la pista y con sus colores).
import * as THREE from 'three';
import { TRACKS, TEAMS } from './tracks.js';
import { buildTrack } from './trackBuilder.js';
import { setupEnvironment } from './env.js';
import { preloadWorld } from './worldKit.js';
import { buildCar, animateCar, preloadCars, carsReady } from './car.js';
import { CarPhysics, resolveCarCollisions } from './physics.js';
import { AIDriver } from './ai.js';

const STEP = 1 / 120, clamp = THREE.MathUtils.clamp;
const noise = (t, s) => Math.sin(t * 1.7 + s) * .5 + Math.sin(t * 3.1 + s * 2.3) * .3 + Math.sin(t * 7.3 + s * 4.1) * .2;
// planos en metros respecto del coche: along (+ delante), side (+ derecha), alt; de → a durante el plano. look: punto de mira por delante
const SHOTS = [
  { a: [7.6, -3.1, .62], b: [6.2, -3.7, .8], look: .2, y: .55, fov: 36, dur: 6.5 },          // tres cuartos delantero, a ras de pista
  { a: [-6.6, 2.4, 1.0], b: [-6.2, 1.4, 1.45], look: 9, y: .8, fov: 48, dur: 6 },            // detrás, hacia el sol y el pelotón
  { a: [-1.6, 6.6, .55], b: [2.4, 6.0, .7], look: .1, y: .5, fov: 42, dur: 5.5 },              // travelling lateral
  { tele: 1, dur: 6 },                                                                        // cámara fija a pie de pista
  { a: [16, 1.2, 1.5], b: [11, .4, 1.1], look: -6, y: .6, fov: 27, dur: 6 }                   // de frente, el grupo comprimido
];

// fotos con la carrera detenida: posición respecto del coche elegido, deriva muy lenta
const FOTOS = [
  { a: [7.4, -3.2, .7], b: [6.9, -3.7, .78], look: .1, y: .5, fov: 36 }, { a: [9.6, 2.7, 1.25], b: [9.0, 2.3, 1.15], look: -3, y: .5, fov: 33 },
  { a: [5.2, 4.4, .5], b: [4.6, 4.9, .56], look: .5, y: .5, fov: 38 }, { a: [-6.2, 3.4, 1.0], b: [-5.8, 3.0, 1.1], look: 3, y: .6, fov: 40 }, { a: [2.2, -6.6, .62], b: [1.2, -6.8, .7], look: .2, y: .5, fov: 40 }
], SOLO = { a: [7.6, -3.9, .95], b: [7.1, -4.8, 1.1], look: .1, y: .5, fov: 38, dur: 26 }, FOTO_T = 8;

export function createCine({ renderer, getQuality, disposeObject, shadowBudget, warm }) {
  let S = null, pending = null, shift = [0, 0], mode = 'accion', sel = null, onCut = null;
  const cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, .1, 9000);
  const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _l = new THREE.Vector3(), _d = new THREE.Vector3(), _w = new THREE.Color('#ffffff');

  function hero(s, team, livery, upgrades) {
    const key = team.id + JSON.stringify(livery || 0) + JSON.stringify(upgrades || 0); if (s.heroKey === key) return; s.heroKey = key;
    const c = s.cars[0]; if (c.model) { s.scene.remove(c.model.root); disposeObject(c.model.root); }
    c.model = buildCar(team, { isPlayer: true, livery, upgrades, category: team.cat === 'F2' ? 'F2' : 'F1' }); s.scene.add(c.model.root);
  }
  function place(s) {      // salida lanzada en la zona más rápida del circuito
    const t = s.track; s.cars.forEach((c, k) => {
      const i = ((s.start - Math.round(k * 13 / t.ds)) % t.N + t.N) % t.N, lat = k % 2 ? -1.9 : 1.6;
      c.phys.placeOnGrid({ index: i, lat, pos: t.pts[i].clone().addScaledVector(t.side[i], lat), heading: Math.atan2(t.tan[i].x, t.tan[i].z) }); c.phys.v = 66; c.phys.gear = 6; c.phys.finished = false; c.stuck = 0;
      c.ai = new AIDriver(c.phys, .93 - k * .012, k + 3); c.phys.capturePrevState(); c.phys.snapRenderState();
    });
  }
  // deja los coches quietos donde están, con ruedas y suspensión asentadas
  const still = (s, dt = 0) => { for (const c of s.cars) { c.phys.events.length = 0; c.phys.capturePrevState(); c.phys.snapRenderState(); if (c.model) animateCar(c.model, c.phys, dt, s.t); } };
  function park(s) {
    const t = s.track, i = s.solo, lat = .4, c = s.cars[0]; c.phys.placeOnGrid({ index: i, lat, pos: t.pts[i].clone().addScaledVector(t.side[i], lat), heading: Math.atan2(t.tan[i].x, t.tan[i].z) }); c.phys.v = 0; c.phys.steer = c.phys.steerInput = 0;
    s.cars.forEach((o, k) => { o.model.root.visible = !k; }); still(s, 1 / 60);
  }
  function foto(s) {      // adelanta la carrera un trecho y la congela mirando a otra escudería
    if (s.parked) { s.parked = false; s.cars.forEach(o => { o.model.root.visible = true; }); place(s); } const list = s.cars.map(c => c.phys);
    for (let k = 0; k < (s.fN ? 260 : 60); k++) { s.time += STEP; for (const c of s.cars) c.phys.step(STEP, c.ai.control(STEP, list, s.time), s.time, list); resolveCarCollisions(list); }
    s.fN = (s.fN || 0) + 1; if (s.fN % 7 === 0 || s.cars.some(c => c.phys.v < 12)) { place(s); for (const c of s.cars) c.phys.step(STEP, c.ai.control(STEP, list, s.time), s.time, list); }
    s.f = (s.fN * 2 + 1) % s.cars.length; s.shot = FOTOS[s.fN % FOTOS.length]; s.shotT = 0; s.head = undefined; still(s, 1 / 60);
  }
  function apply(s) {
    const cat = sel?.team.cat === 'F2' ? 'F2' : 'F1'; if (mode === 'auto' && sel && !carsReady(cat)) { const k = sel.key; preloadCars([cat]).then(() => { if (S === s && sel?.key === k) { onCut?.(); apply(s); } }); }
    else if (mode === 'auto' && sel) { hero(s, sel.team, sel.livery, null); s.f = 0; if (!s.parked) { s.parked = true; s.shotT = 0; s.head = undefined; } s.shot = SOLO; park(s); }
    else if (mode === 'foto') foto(s); else { s.f = 0; if (s.parked) { s.parked = false; s.cars.forEach(o => { o.model.root.visible = true; }); place(s); } s.shot = null; }
    // con un coche para elegir, luz de relleno neutra: los colores se tienen que leer aunque atardezca
    const h = s.env.hemi, a = mode === 'auto'; if (!s.h0) s.h0 = [h.color.clone(), h.groundColor.clone(), h.intensity]; h.color.copy(s.h0[0]); h.groundColor.copy(s.h0[1]); h.intensity = s.h0[2] * (a ? 1.9 : 1); if (a) { h.color.lerp(_w, .75); h.groundColor.lerp(_w, .45); }
    s.mode = mode;
  }
  async function build(team, livery, upgrades) {
    const q = getQuality(), def = { ...TRACKS.find(t => t.id === 'interlagos'), hora: 'crepusculo' };
    await Promise.all([preloadWorld(q, def), preloadCars(['F1'])]); const scene = new THREE.Scene(), track = buildTrack(def, q, {}); scene.add(track.group);
    let start = 0;
    // arranque: final de la recta más larga recorrida hacia atrás
    let best = 0, run = 0; for (let i = 0; i < track.N * 2; i++) { const k = i % track.N; if (Math.abs(track.curv?.[k] || 0) < .0025) { if (++run > best) { best = run; start = (k - Math.round(run * .72) + track.N * 2) % track.N; } } else run = 0; if (run > track.N) break; }
    // el sol se pone detrás del pelotón en esa recta: el primer plano, de frente, sale a contraluz
    const tg = track.tan[(start + Math.round(120 / track.ds)) % track.N], azim = (Math.atan2(-tg.x, -tg.z) * 57.29578 + 24 + 360) % 360;
    await new Promise(r => setTimeout(r, 0)); const env = setupEnvironment(scene, renderer, { ...def, hora: 'ocaso', sombraFina: true, azim }), exposure = renderer.toneMappingExposure;
    // escuderías al azar: ninguna viene elegida
    const mix = TEAMS.filter(t => t.cat !== 'F2').map(t => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]); team = mix[0]; livery = upgrades = null;
    const rivals = mix.filter(t => t.id !== team.id).slice(0, q === 'baja' ? 3 : 5), s = { start, solo: (start + Math.round(150 / track.ds)) % track.N, scene, track, env, exposure, def, cars: [], acc: 0, t: 0, n: 0, shotT: 0, sd: 0, shot: null, time: 20 };
    [team, ...rivals].forEach((tm, k) => { const phys = new CarPhysics(track, tm, { category: 'F1' }); s.cars.push({ team: tm, phys, model: null }); if (k) { const m = s.cars[k].model = buildCar(tm, { category: 'F1' }); scene.add(m.root); } });
    hero(s, team, livery, upgrades); place(s); shadowBudget(scene); apply(s); await warm?.(scene, cam); return s;
  }

  function newShot(s) {
    // entre los planos que hace más que no salen, el que mejor encara el sol
    const c = s.cars[0].phys, t = s.track, h = c.renderHeading, sun = s.env.sunDir, sl = Math.hypot(sun.x, sun.z) || 1, use = s.used || (s.used = SHOTS.map((_, i) => i - 99));
    const facing = S0 => { if (S0.tele) return .1; const f = S0.look - S0.a[0], r = -S0.a[1], n = Math.hypot(f, r), sx = Math.sin(h), cz = Math.cos(h); return ((sx * f - cz * r) * sun.x + (cz * f + sx * r) * sun.z) / n / sl; };
    const pick = SHOTS.map((_, i) => i).sort((a, b) => use[a] - use[b]).slice(0, 3).sort((a, b) => facing(SHOTS[b]) - facing(SHOTS[a]))[0];
    use[pick] = s.n++; s.shot = SHOTS[pick]; s.shotT = 0; s.sd = Math.random() * 40;
    if (s.shot.tele) { const M = m => Math.round(m / t.ds), i = (c.index + M(Math.max(60, c.v * 2.3))) % t.N, sd = c.lat > 0 ? -1 : 1, wall = (sd > 0 ? t.wallR?.[i] : t.wallL?.[i]) || (t.halfAt?.[i] ?? t.half) + 6; s.stand = t.pts[i].clone().addScaledVector(t.side[i], sd * Math.min((t.halfAt?.[i] ?? t.half) + 3.2, wall - 1)); s.stand.y += 1.05; }
  }
  function frameCamera(s, dt) {
    if (!s.shot || mode === 'accion' && s.shotT > s.shot.dur) newShot(s); s.shotT += dt; const C = s.cars[s.f || 0], c = C.phys, S0 = s.shot, P = C.model.root.position, k0 = mode === 'auto' ? .5 - .5 * Math.cos(s.shotT / S0.dur * 3.14159) : clamp(s.shotT / (S0.dur || FOTO_T + 1), 0, 1), k = mode === 'accion' ? k0 * k0 * (3 - 2 * k0) : k0, n = s.shotT;
    if (S0.tele) {
      _l.copy(P); _l.y += .5; cam.position.copy(s.stand); const d = Math.max(3, s.stand.distanceTo(P)); cam.fov = clamp(2 * Math.atan(4.4 / d) * 57.3, 9, 62);
      if (n > 1 && d > 75) s.shotT = 99;
    } else {
      const h = c.renderHeading, sm = s.head = s.shotT <= dt * 1.5 || s.head === undefined ? h : s.head + Math.atan2(Math.sin(h - s.head), Math.cos(h - s.head)) * (1 - Math.exp(-dt * 5));
      _f.set(Math.sin(sm), 0, Math.cos(sm)); _r.set(-_f.z, 0, _f.x); const L = i => S0.a[i] + (S0.b[i] - S0.a[i]) * k;
      cam.position.copy(P).addScaledVector(_f, L(0)).addScaledVector(_r, L(1)); cam.position.y += L(2);
      // sin meterse en muros ni bajo el piso
      const t = s.track, i = ((c.index + Math.round(L(0) / t.ds)) % t.N + t.N) % t.N, q = t.pts[i], sd = t.side[i], lat = _d.copy(cam.position).sub(q).dot(sd), lim = ((lat > 0 ? t.wallR?.[i] : t.wallL?.[i]) || (t.halfAt?.[i] ?? t.half) + 8) - .7;
      if (Math.abs(lat) > lim) cam.position.addScaledVector(sd, Math.sign(lat) * lim - lat); cam.position.y = Math.max(cam.position.y, q.y + .38);
      const v = mode === 'accion' ? c.v / 80 : 0; cam.position.x += noise(n * 6, s.sd) * .010 * v; cam.position.y += noise(n * 7, s.sd + 5) * .009 * v;
      _l.copy(P).addScaledVector(_f, S0.look); _l.y += S0.y; cam.fov = S0.fov;
    }
    cam.lookAt(_l); if (mode === 'accion') cam.rotateZ(noise(n * .8, s.sd) * .006);
    const asp = innerWidth / innerHeight; cam.aspect = asp; if (asp < 1) cam.fov = Math.min(80, cam.fov * 1.6);
    cam.setViewOffset(innerWidth, innerHeight, -(mode === 'auto' ? innerWidth / innerHeight < 1 ? 0 : .235 : shift[0]) * innerWidth, (mode === 'auto' ? -.03 : shift[1]) * innerHeight, innerWidth, innerHeight); cam.updateProjectionMatrix();
  }

  return {
    camera: cam, get ready() { return !!S; }, get scene() { return S?.scene; }, get look() { return ['ocaso', '']; }, get exposure() { return S.exposure; }, get state() { return S; },
    setShift(x, y = 0) { shift = [x, y]; },
    // cambia de modo o de coche; si la imagen salta, avisa (onCut) para fundir
    set onCut(f) { onCut = f; }, get mode() { return mode; },
    setMode(m, car) { const key = m === 'auto' && car ? car.team.id + JSON.stringify(car.livery || 0) : ''; if (m === 'auto' && !car) m = 'foto'; if (m === mode && key === (sel?.key || '')) return; mode = m; sel = m === 'auto' ? { ...car, key } : null; if (S) { onCut?.(); apply(S); } },
    prepare(team, livery, upgrades) { if (S) return Promise.resolve(true); return pending || (pending = build(team, livery, upgrades).then(s => { S = s; return true; }, e => { console.warn('[entrada]', e); return false; }).finally(() => { pending = null; })); },
    update(dt) {
      const s = S; if (!s) return; s.t += dt; if (mode !== 'accion') {
        if (mode === 'foto' && s.shotT > FOTO_T) { onCut?.(); foto(s); } for (const f of s.track.animated) f(s.t);
        frameCamera(s, dt); s.env.follow(s.cars[s.f || 0].phys.renderPos, cam); s.track.updateWorld?.(cam, dt); return;
      }
      s.acc += Math.min(dt, .05); const list = s.cars.map(c => c.phys);
      while (s.acc >= STEP) { s.acc -= STEP; s.time += STEP; for (const c of s.cars) c.phys.step(STEP, c.ai.control(STEP, list, s.time), s.time, list); resolveCarCollisions(list); }
      const h = s.cars[0]; for (const c of s.cars) { c.phys.events.length = 0; c.phys.syncRenderState(s.acc / STEP); animateCar(c.model, c.phys, dt, s.t); }
      h.stuck = h.phys.v < 9 ? h.stuck + dt : 0; if (h.stuck > 2.5) { place(s); s.shot = null; }
      for (const f of s.track.animated) f(s.t);
      frameCamera(s, dt); s.env.follow(h.phys.renderPos, cam); s.track.updateWorld?.(cam, dt);
    },
    dispose() {
      const s = S; if (!s) return; S = null; disposeObject(s.scene); s.env.dispose(); s.scene.environment = null; s.scene.background = null; s.scene.clear();
    }
  };
}
