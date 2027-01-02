// FORMULA ULTIMATE — Cámaras de carrera: persecución con brazo elástico, a bordo (T-cam, cabina, morro), vista atrás,
// presentación de parrilla, realización de TV y repeticiones grabadas de la propia carrera.
import * as THREE from 'three';
const clamp = THREE.MathUtils.clamp;
export function createCameras({ camera, haptics, settings, getRace, INTRO_T, lookBack = () => false }) {
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Vector3(), _a = new THREE.Vector3();
const noise = (t, s) => Math.sin(t * 1.7 + s) * .5 + Math.sin(t * 3.1 + s * 2.3) * .3 + Math.sin(t * 7.3 + s * 4.1) * .2;
function trackPoint(i, lat, y, out) { const t = getRace().track; i = ((i % t.N) + t.N) % t.N; return out.copy(t.pts[i]).addScaledVector(t.side[i], lat).setY(t.pts[i].y + (t.tilt ? t.tilt(i, lat) : 0) + y); }
function updateCamera(dt) {
  const r = getRace(), c = r.player, p = c.phys, t = r.track;
  const rPos = p.renderPos || p.pos;
  const rHead = typeof p.renderHeading === 'number' ? p.renderHeading : p.heading;
  const rRoll = typeof p.renderRoll === 'number' ? p.renderRoll : p.roll;
  const fw = p.renderForwardVec ? p.renderForwardVec(_v) : p.forwardVec(_v);
  const sp = Math.max(0, p.v);
  const hCam = haptics.cam;
  // en retrato el HUD táctil ocupa la parte baja: subimos la imagen para que el coche quede por encima
  const portrait = camera.aspect < 1 / 1.15;
  if (portrait && r.phase !== 'intro') { if (!camera.view || !camera.view.enabled || camera.view.offsetY !== Math.round(innerHeight * .1)) camera.setViewOffset(innerWidth, innerHeight, 0, Math.round(innerHeight * .1), innerWidth, innerHeight); }
  else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  record(r, dt);
  if (r.phase === 'intro') { introCamera(); return; }
  if (r.podium && !r.podium.over) return;      // la cámara la lleva la ceremonia de podio
  if (r.phase === 'finish' || r.phase === 'done') { tvCamera(dt); return; }
  if (pitShot(r, p, dt, portrait) && !lookBack()) return;
  let dist, height, lookH, fovBase;
  const mode = r.cam;
  const rear = !!lookBack();
  if (rear !== !!r.rear) { r.rear = rear; r.camPos.set(0, 0, 0); }      // cambio seco, como en una retransmisión
  if (mode === 0) { dist = 4.5; height = 1.3; lookH = .98; fovBase = 57; }
  else if (mode === 1) { dist = 8.2; height = 2.35; lookH = 1.1; fovBase = 54; }
  // modo adelantamiento: la cámara se queda ligeramente atrás
  const otA = p.overtakeActive || p.drsOpen ? 1 : 0;
  r.pull += (otA - r.pull) * Math.min(1, dt * (otA ? 2 : 1.2));
  if (mode <= 1) {
    r.camYaw = r.camYaw === undefined ? rHead : r.camYaw;
    let dy = rHead - r.camYaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    // seguimiento de rumbo progresivo: más suave y firme a alta velocidad (elimina el tambaleo en recta)
    const yawFollow = 6.2 + Math.min(4.5, sp * 0.045);
    r.camYaw += dy * (1 - Math.exp(-dt * yawFollow));
    const back = _w.set(Math.sin(r.camYaw), 0, Math.cos(r.camYaw)); if (rear) back.negate();
    // brazo elástico: al acelerar el coche se escapa y al frenar se acerca
    const acc = clamp(p.accel || 0, -45, 18), sTo = acc > 0 ? acc * .034 : acc * .021;
    r.armV = (r.armV || 0) + ((sTo - (r.arm || 0)) * 34 - (r.armV || 0) * 9.5) * Math.min(dt, .04); r.arm = clamp((r.arm || 0) + r.armV * Math.min(dt, .04), -.95, .7);
    const sideCam = _a.set(-back.z, 0, back.x);
    const d = (dist + sp * .0028 + r.pull * .55 + r.arm + hCam.surgeZ * .4) * (portrait ? 1.3 : 1);
    const desired = _q.copy(rPos).addScaledVector(back, -d).addScaledVector(sideCam, -hCam.latLag);
    desired.y = rPos.y + height + sp * .0014 - r.pull * .15 + (p.renderHeave || 0) * 0.6;
    // El brazo se suaviza RESPECTO DEL COCHE, no en el mundo: perseguir en el mundo un punto que avanza a 300 km/h deja un
    // retraso que depende de la duración de cada fotograma y el coche se veía avanzar a tirones. El retraso agradable de
    // antes (unos 59 ms de velocidad) se conserva, pero ahora sale de la velocidad y es continuo.
    const O = r.camO || (r.camO = new THREE.Vector3()), snap = r.camPos.lengthSq() === 0 || r.camPos.distanceTo(desired) > 30;
    if (r.lagV === undefined || snap) r.lagV = sp; r.lagV += (sp - r.lagV) * (1 - Math.exp(-dt * 9));
    desired.sub(rPos).addScaledVector(fw, -r.lagV * .0587);
    if (snap) O.copy(desired); else if (!r.camRel) O.copy(r.camPos).sub(rPos);
    r.camRel = true; O.lerp(desired, 1 - Math.exp(-dt * 15)); O.y = Math.max(O.y, .7);
    r.camPos.copy(rPos).add(O);
    insideTrack(r.camPos, p.index + (rear ? 1 : -1) * Math.round(d / t.ds));
    camera.position.copy(r.camPos);
    const look = _q.copy(rPos).addScaledVector(fw, (4.4 + sp * .045) * (rear ? -1 : 1)).addScaledVector(sideCam, hCam.latLag * 0.35);
    look.y = rPos.y + lookH;
    const Lk = r.camLO || (r.camLO = new THREE.Vector3()); look.sub(rPos).addScaledVector(fw, -r.lagV * .0477 * (rear ? 0 : 1));
    if (!r.lookRel) { Lk.copy(r.camLook).sub(rPos); r.lookRel = true; } if (Lk.distanceTo(look) > 25) Lk.copy(look); Lk.lerp(look, 1 - Math.exp(-dt * 18)); r.camLook.copy(rPos).add(Lk);
    camera.lookAt(r.camLook);
    // vibración fina del aire a alta velocidad
    const k = clamp((sp - 52) / 45, 0, 1); if (k > 0) { const n = r.time * 9; camera.position.x += noise(n, 1) * .008 * k; camera.position.y += noise(n, 5) * .007 * k; }
  } else {
    const m = c.model.body;
    c.model.root.updateMatrixWorld(true);
    // T-cam sobre la toma de aire · cabina a la altura de los ojos · morro
    if (mode === 2) _w.set(0, 1.13, -.12); else if (mode === 3) _w.set(0, .86, .1 - hCam.surgeZ * .14); else _w.set(0, .64, 1.75);
    camera.position.copy(_w.applyMatrix4(m.matrixWorld));
    // el piloto mira hacia el vértice: la vista gira un poco antes que el coche
    r.eye = (r.eye || 0) + ((p.steerInput || 0) * (mode === 3 ? 1.5 : .5) - (r.eye || 0)) * (1 - Math.exp(-dt * 5));
    const look = rear ? _q.set(0, mode === 3 ? .9 : 1, -20) : _q.set(hCam.latLag * 1.4 - r.eye, mode === 2 ? .8 : mode === 3 ? .82 : .52, 20);
    if (rear) { camera.position.copy(_w.set(0, 1.18, -.75).applyMatrix4(m.matrixWorld)); }
    camera.lookAt(look.applyMatrix4(m.matrixWorld));
    fovBase = mode === 2 ? 68 : mode === 3 ? 74 : 70;
    r.camPos.copy(camera.position); r.camRel = r.lookRel = false;
  }
  // FOV dinámico (velocidad + aceleración real + frenada + rebufo)
  const targetFov = fovBase + (settings.camFov || 0) + (mode <= 1 ? 13 : 8) * Math.pow(clamp(sp / 92, 0, 1), 1.35) + r.pull * 4 + (p.slipstream || 0) * 1.5 + hCam.fovKick;
  r.fov += (targetFov - r.fov) * (1 - Math.exp(-dt * 5.5));
  camera.fov = r.fov; camera.updateProjectionMatrix();
  // Retroalimentación física coherente de cámara (desde DrivingFeedback: piano, bache, frenada, impacto)
  r.shake = Math.max(0, r.shake - dt * 2.8);
  const camMul = mode <= 1 ? 1.0 : 0.48;
  camera.position.x += hCam.shakeX * camMul;
  camera.position.y += hCam.shakeY * camMul;
  camera.position.z += hCam.shakeZ * camMul;
  camera.rotateX(hCam.pitchKick * (mode <= 1 ? 0.65 : 1.1));
  camera.rotateZ(-rRoll * (mode <= 1 ? 1.35 : 2.6) + hCam.rollKick - p.steerInput * .011 * Math.min(1, sp / 55));
}
// parada en boxes: plano de retransmisión desde el muro, delante del coche. Entra cuando el coche encara su plaza y vuelve a la vista
// del jugador cuando ya va por el carril.
function pitShot(r, p, dt, portrait) {
  const t = r.track, C = p.pitCtl, P = t.pit; let S = r.pitCam; if (!C || !P) { r.pitCam = null; return false; }
  const box = P.boxI[C.slot], d = ((((box - p.index) % t.N) + t.N * 1.5) % t.N - t.N / 2 - p.frac) * t.ds;
  if (C.phase === 'entrada' || C.phase === 'carril' && (d > 34 || d < -5) || C.phase === 'salida' && d < -4.5) { if (S) { r.pitCam = null; r.camPos.set(0, 0, 0); r.camYaw = p.heading; r.camRel = r.lookRel = false; } return false; }
  if (!S) S = r.pitCam = { t: 0, look: new THREE.Vector3().copy(p.pos) }; S.t += dt;
  const s = Math.sign(P.lat), k = C.phase === 'carril' ? 0 : C.phase === 'parado' ? clamp(C.stopped / C.stopFor, 0, 1) : 1, e = k * k * (3 - 2 * k), M = m => Math.round(m / t.ds);
  // grúa lenta: de tres cuartos alto a tres cuartos bajo
  const i = box + M(7.6 - e * 1.4), lat = Math.abs(P.lat) + .1 + e * .35; trackPoint(i, s * lat, 2.75 - e * 1.15, camera.position); camera.position.addScaledVector(t.tan[box], (7.6 - e * 1.4) - M(7.6 - e * 1.4) * t.ds);
  _a.copy(p.renderPos || p.pos); _a.y += .5; const f = C.phase === 'parado' ? 6 : 14; S.look.lerp(_a, S.t <= dt * 1.5 ? 1 : 1 - Math.exp(-dt * f));
  camera.lookAt(S.look); camera.rotateZ(noise(S.t * .8, 4) * .004); camera.fov = (portrait ? 66 : 47) - e * 3; camera.updateProjectionMatrix(); r.fov = camera.fov; r.camPos.copy(camera.position); return true;
}
// intro cinematográfica: 3 planos (aéreo, travelling por la parrilla, frontal del jugador → persecución)
function introCamera() {
  const r = getRace(), p = r.player.phys, t = r.track, T = r.phaseT;
  const pi = p.index, half = t.half;
  const lead = r.cars[0].phys.index;
  const M = (m) => Math.round(m / t.ds);
  const n0 = noise(T * 2.2, 3) * .02, n1 = noise(T * 2.6, 8) * .016;
  if (T < 2.4) {
    // grúa: baja desde la vertical de la primera curva hasta encarar la parrilla
    const k = T / 2.4, e = k * k * (3 - 2 * k);
    trackPoint(lead + M(64 - e * 34), half * .35, 34 - e * 24, camera.position);
    trackPoint(Math.round((lead + pi) / 2) + M(12 - e * 12), 0, .5, _a);
    camera.lookAt(_a); camera.fov = 46 - e * 14;
  } else if (T < 4.3) {
    // travelling a ras de suelo por la fila, con teleobjetivo corto
    const k = (T - 2.4) / 1.9, i0 = pi - M(20), i1 = lead - M(12), i = Math.round(i0 + (i1 - i0) * k);
    trackPoint(i, -half + .7, .48 + k * .22, camera.position); camera.position.y += n1;
    trackPoint(i + M(15), half * .12, .62, _a); camera.lookAt(_a); camera.fov = 36;
  } else if (T < 5.7) {
    // el piloto: primer plano lento de tres cuartos, casco y tren delantero
    const k = (T - 4.3) / 1.4, fw = p.forwardVec(_v), right = _w.set(-fw.z, 0, fw.x), sd = p.lat > 0 ? -1 : 1;
    camera.position.copy(p.pos).addScaledVector(fw, 4.6 - k * .7).addScaledVector(right, sd * (2.5 - k * .5)); camera.position.y = p.pos.y + .92 + n1;
    _a.copy(p.pos).addScaledVector(fw, .5).addScaledVector(right, n0); _a.y += .62; camera.lookAt(_a); camera.fov = 30 - k * 3;
  } else {
    const k = clamp((T - 5.7) / (INTRO_T - 5.7), 0, 1), e = k * k * (3 - 2 * k), fw = p.forwardVec(_v), right = _w.set(-fw.z, 0, fw.x), ang = (1 - e) * 1.9, d = 5.6 - e * 1.1;
    camera.position.copy(p.pos).addScaledVector(fw, -Math.cos(ang) * d).addScaledVector(right, Math.sin(ang) * d * .7);
    camera.position.y = p.pos.y + .55 + e * .75;
    _a.copy(p.pos).addScaledVector(fw, e * 4.4); _a.y += .6 + e * .38;
    camera.lookAt(_a); camera.fov = 40 + e * 17;
  }
  camera.updateProjectionMatrix();
  r.camPos.copy(camera.position); r.camLook.copy(_a); r.fov = camera.fov; r.camYaw = p.heading; r.camRel = r.lookRel = false;
}
// la cámara no atraviesa muros: se limita a la distancia lateral libre en ese punto del circuito
function insideTrack(v, i) {
  const t = getRace().track; i = ((i % t.N) + t.N) % t.N; const c = t.pts[i], sd = t.side[i], lat = (v.x - c.x) * sd.x + (v.z - c.z) * sd.z, lim = Math.max((t.halfAt?.[i] ?? t.half) + .5, (lat > 0 ? t.wallR?.[i] : t.wallL?.[i]) || t.half + 12) - .55;
  if (getRace().player.phys.inPit && t.pit && lat * t.pit.side > t.half + 2) { const lo = Math.abs(t.pit.wallLat) + .6, hi = Math.abs(t.pit.garageLat) - .6, q = clamp(Math.abs(lat), lo, hi) * t.pit.side - lat; v.x += sd.x * q; v.z += sd.z * q; v.y = Math.max(v.y, c.y + .45); return; }     // carril de boxes: entre el muro y los garajes
  if (Math.abs(lat) > lim) { const k = Math.sign(lat) * lim - lat; v.x += sd.x * k; v.z += sd.z * k; } v.y = Math.max(v.y, c.y + .45);
}

// ---------------- grabación para repeticiones (15 fotos/s, últimos 9 s + 3 momentos guardados) ----------------
const HZ = 15, SECS = 9;
let R = null;
function record(r, dt) {
  if (!R || R.r !== r) R = { r, n: r.cars.length, t: 0, head: 0, count: 0, buf: new Float32Array(r.cars.length * 7 * HZ * SECS), clips: [], ov: 0, hit: 0 };
  if (r.phase !== 'race' || r.timed) return; R.t += dt;
  if (r.stats.overtakes > R.ov) { R.ov = r.stats.overtakes; mark(2.2, 'pase'); } if (r.shake > .95 && r.time - R.hit > 8) { R.hit = r.time; mark(2, 'golpe'); }
  for (const m of R.clips) if (m.wait > 0) { m.wait -= dt; if (m.wait <= 0) grab(m); }
  if (R.t < 1 / HZ) return; R.t = Math.min(R.t - 1 / HZ, 1 / HZ); const F = HZ * SECS, o0 = R.head * R.n * 7;
  for (let k = 0; k < R.n; k++) { const m = r.cars[k].model.root, o = o0 + k * 7, b = R.buf; b[o] = m.position.x; b[o + 1] = r.cars[k].garage ? -999 : m.position.y; b[o + 2] = m.position.z; b[o + 3] = m.quaternion.x; b[o + 4] = m.quaternion.y; b[o + 5] = m.quaternion.z; b[o + 6] = m.quaternion.w; }
  R.head = (R.head + 1) % F; R.count = Math.min(F, R.count + 1);
}
function mark(after, kind) { if (R.clips.length >= 3) { const i = R.clips.findIndex(c => c.kind === 'golpe'); R.clips.splice(i >= 0 ? i : 0, 1); } R.clips.push({ wait: after, kind, data: null, frames: 0, idx: R.r.player.phys.index }); }
function grab(m) { const F = HZ * SECS, n = Math.min(R.count, HZ * 5), S = R.n * 7; m.data = new Float32Array(n * S); m.frames = n; for (let i = 0; i < n; i++) { const f = (R.head - n + i + F) % F; m.data.set(R.buf.subarray(f * S, f * S + S), i * S); } }
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _pp = new THREE.Vector3();
function playClip(m, T) {
  const f = clamp(T * HZ, 0, m.frames - 1.001), i = f | 0, k = f - i, S = R.n * 7, D = m.data; let me = null;
  for (let c = 0; c < R.n; c++) { const car = R.r.cars[c], root = car.model.root, a = i * S + c * 7, b = a + S; if (D[a + 1] < -900) continue;
    root.position.set(D[a] + (D[b] - D[a]) * k, D[a + 1] + (D[b + 1] - D[a + 1]) * k, D[a + 2] + (D[b + 2] - D[a + 2]) * k); _qa.set(D[a + 3], D[a + 4], D[a + 5], D[a + 6]); _qb.set(D[b + 3], D[b + 4], D[b + 5], D[b + 6]); root.quaternion.slerpQuaternions(_qa, _qb, k); if (car.isPlayer) me = root; }
  return me;
}
function nearestIndex(pos, hint) { const t = getRace().track; let b = hint, bd = Infinity; for (let j = -200; j <= 200; j++) { const i = ((hint + j) % t.N + t.N) % t.N, d = (t.pts[i].x - pos.x) ** 2 + (t.pts[i].z - pos.z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }

// ---------------- realización de TV ----------------
// puesto de cámara a pie de pista: elige entre varios el que ve el coche sin muros por medio durante el paso
function stand(i0, lenM, out) {
  const t = getRace().track, M = (m) => Math.round(m / t.ds); let best = -1;
  for (let k = 0; k < 7; k++) {
    const i = ((i0 + M(lenM * (.55 + Math.random() * .7))) % t.N + t.N) % t.N, sd = Math.random() < .5 ? -1 : 1, wall = (sd > 0 ? t.wallR?.[i] : t.wallL?.[i]) || t.half + 8, hw = t.halfAt?.[i] ?? t.half, over = Math.random() < .35;
    const lat = over ? wall + .9 : Math.max(hw + .9, Math.min(hw + 8, wall - 1.1)), h = over ? 4.6 + Math.random() * 2.4 : 1.15 + Math.random() * 1.1; trackPoint(i, sd * lat, h, _pp); let ok = 0;
    for (let q = 0; q <= 5; q++) { const c = trackPoint(i0 + Math.round((i - i0 + t.N) % t.N * q / 5), 0, .6, _a); let clear = true; for (let u = 1; u < 6 && clear; u++) { const x = _pp.x + (c.x - _pp.x) * u / 6, y = _pp.y + (c.y - _pp.y) * u / 6, z = _pp.z + (c.z - _pp.z) * u / 6; let bi = 0, bd = Infinity; for (let j = -6; j <= M(lenM * 1.4); j += 3) { const n = ((i0 + j) % t.N + t.N) % t.N, d = (t.pts[n].x - x) ** 2 + (t.pts[n].z - z) ** 2; if (d < bd) { bd = d; bi = n; } } const w = Math.max(t.wallR?.[bi] || 0, t.wallL?.[bi] || 0) || t.half + 10; if (Math.sqrt(bd) > w + 1 && y < t.pts[bi].y + 3.6) clear = false; } if (clear) ok++; }
    if (ok > best) { best = ok; out.copy(_pp); out.idx = i; } if (ok === 6) break;
  }
  return out;
}
function tvShot(r, idx, live) {
  const prev = r.tv?.kind, kinds = live ? ['tele', 'tele', 'heli', 'tcam', 'tele', 'bajo'] : ['tele', 'heli', 'tele', 'bajo'], n = (r.tvN = (r.tvN ?? -1) + 1); let kind = kinds[n % kinds.length]; if (kind === prev && kind !== 'tele') kind = 'tele';
  const pos = new THREE.Vector3(); if (kind !== 'heli' && kind !== 'tcam') { stand(idx, kind === 'bajo' ? 34 : 80, pos); if (kind === 'bajo') pos.y = r.track.pts[pos.idx].y + .55; }
  r.tv = { kind, t: 0, pos, i: pos.idx ?? idx, ang: Math.random() * 6.28, fov: 0, dur: kind === 'tcam' ? 3.4 : kind === 'heli' ? 4.6 : 6.5, sd: Math.random() * 50 };
}
function follow(dt, root, idx, live) {
  const r = getRace(), t = r.track, V = r.tv; const past = V && V.kind !== 'heli' && V.kind !== 'tcam' && (() => { const d = ((idx - V.i + t.N) % t.N) * t.ds; return d > 45 && d < t.N * t.ds / 2; })();
  if (!V || V.t > V.dur || past) tvShot(r, idx, live); const S = r.tv; S.t += dt; const T = _a.copy(root.position); T.y += .55;
  if (S.kind === 'tcam') { root.updateMatrixWorld(true); camera.position.copy(_w.set(0, 1.15, -.15).applyMatrix4(root.matrixWorld)); camera.lookAt(_q.set(0, .82, 20).applyMatrix4(root.matrixWorld)); camera.fov = 66; camera.updateProjectionMatrix(); return; }
  if (S.kind === 'heli') { const a = S.ang + S.t * .1, R0 = 30; _q.set(T.x + Math.sin(a) * R0, T.y + 24, T.z + Math.cos(a) * R0); if (S.t < .1) S.pos.copy(_q); S.pos.lerp(_q, 1 - Math.exp(-dt * 2.6)); }
  // operador: sigue con un pelo de retraso, corrige y nunca está del todo quieto
  if (S.t <= dt * 1.5) r.camLook.copy(T); r.camLook.lerp(T, 1 - Math.exp(-dt * (S.kind === 'heli' ? 7 : 13)));
  camera.position.copy(S.pos); const d = S.pos.distanceTo(T), w = S.kind === 'heli' ? 11 : 6.2, want = clamp(2 * Math.atan(w / 2 / Math.max(4, d)) * 180 / Math.PI, 5.5, 52); S.fov = S.fov ? S.fov + (want - S.fov) * (1 - Math.exp(-dt * 3.2)) : want * 1.2;
  const j = S.fov / 40 * .55; _q.copy(r.camLook); camera.lookAt(_q); camera.rotateY(noise(S.t * 1.5, S.sd) * .006 * j); camera.rotateX(noise(S.t * 1.7, S.sd + 9) * .005 * j); if (S.kind === 'heli') camera.rotateZ(noise(S.t * .7, S.sd) * .01);
  camera.fov = S.fov; camera.updateProjectionMatrix();
}
// tras la meta: primero el directo; después, los mejores momentos grabados
const tag = typeof document !== 'undefined' ? document.getElementById('tvTag') : null;
function tvCamera(dt) {
  const r = getRace(), c = r.player; if (R?.r === r && !r.reel) { for (const m of R.clips) if (!m.data && m.wait > 0) grab(m); r.reel = { list: R.clips.filter(m => m.data && m.frames > 20).reverse(), t: 0, i: -1 }; }
  const live = r.phase === 'finish' && r.phaseT < 2.4 || !r.reel?.list.length || r.phase !== 'finish';
  if (tag) { const s = live ? 'Vuelta de honor' : 'Repetición'; if (tag.textContent !== s) tag.textContent = s; }
  if (!live) {
    const L = r.reel; L.t += dt * .72; const m = L.list[Math.max(0, L.i)], len = m.frames / HZ; if (L.i < 0 || L.t > Math.min(len, 3.6)) { L.i = (L.i + 1) % L.list.length; L.t = Math.max(0, L.list[L.i].frames / HZ - 4.4); r.tv = null; }
    const C = L.list[L.i], root = playClip(C, L.t); if (root) { L.idx = nearestIndex(root.position, L.idx && r.tv ? L.idx : C.idx); follow(dt, root, L.idx, false); r.tvFoco = camera.position.distanceTo(root.position); return; }
  }
  r.tvFoco = 0; follow(dt, c.model.root, c.phys.index, true);
}

return { update: updateCamera, trackPoint };
}
