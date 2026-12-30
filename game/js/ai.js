// Pilotos IA: siguen la trazada ideal con un perfil de velocidad propio (calculado con la física real del coche),
// controlador de trayectoria con anticipación (no recortan curvas), adelantan por dentro/fuera, se defienden,
// respetan el espacio del rival, usan el MODO ADELANTAMIENTO, se defienden, cometen pequeños errores (incluidas
// salidas de los límites de pista muy de vez en cuando) y se recuperan si quedan atascados.
// Sin asignaciones por fotograma: el objeto de salida se reutiliza.
import * as THREE from 'three';
import { PACE } from './paceData.js';
import { clamp, decimales } from './physics.js';

const wrapPi = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const G = 9.81;

// geometría de la trazada (compartida por pista)
const PATHS = new WeakMap();
function racingPath(t) {
  let P = PATHS.get(t);
  if (P) return P;
  const N = t.N, ds = t.ds;
  const px = new Float32Array(N), pz = new Float32Array(N), head = new Float32Array(N), kap = new Float32Array(N), ck = new Float32Array(N);
  for (let i = 0; i < N; i++) { px[i] = t.pts[i].x + t.side[i].x * t.line[i]; pz[i] = t.pts[i].z + t.side[i].z * t.line[i]; }
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    head[i] = Math.atan2(px[b] - px[a], pz[b] - pz[a]);
  }
  // curvatura con signo (+ = derecha): el heading crece hacia la izquierda
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) raw[i] = -wrapPi(head[(i + 2) % N] - head[(i - 2 + N) % N]) / (4 * ds);
  for (let i = 0; i < N; i++) { let s = 0; for (let k = -3; k <= 3; k++) s += raw[(i + k + N) % N]; kap[i] = s / 7; }
  // curvatura de la línea central suavizada (para saber hacia dónde gira la próxima curva)
  for (let i = 0; i < N; i++) { let s = 0; for (let k = 0; k <= 60; k += 3) s += t.curv[(i + k) % N] * (1 - k / 75); ck[i] = s; }
  // curvatura para la velocidad: el promedio largo aplana las horquillas cortas (radio 12–20 m) y se llegaba pasado de rápido
  const kv = new Float32Array(N);
  for (let i = 0; i < N; i++) { const c = Math.abs(raw[(i - 1 + N) % N] + raw[i] + raw[(i + 1) % N]) / 3, k = Math.abs(kap[i]), t = Math.min(1, Math.max(0, (k - .018) / .02)); kv[i] = k + Math.max(0, c - k) * t; }
  for (let p = 0; p < 2; p++) { const q = kv.slice(); for (let i = 0; i < N; i++) if (q[i] > .018) kv[i] = Math.max(q[i], q[(i - 1 + N) % N] * .97, q[(i + 1) % N] * .97); }
  P = { px, pz, head, kap, ck, kv };
  PATHS.set(t, P);
  return P;
}

// Curvas de la pista: cada tramo va de un mínimo de curvatura al siguiente. Devuelve los índices de inicio.
export function cornerStarts(t) {
  const P = racingPath(t), N = t.N, w = Math.round(12 / t.ds), a = new Float32Array(N), out = [];
  for (let i = 0; i < N; i++) { let x = 0; for (let k = -w; k <= w; k++) x += Math.abs(P.kap[(i + k + N) % N]); a[i] = x / (2 * w + 1); }
  let peak = false, lo = Infinity, loI = 0;
  for (let i = 0; i < N; i++) {
    if (a[i] < lo) { lo = a[i]; loI = i; }
    if (a[i] > .004 && !peak) { out.push(loI); peak = true; }
    if (peak && a[i] < .002) { peak = false; lo = Infinity; }
  }
  return out;
}
// Límite real de cada curva (paceData.js, medido con scripts/calibrate-pace.mjs) repartido por los puntos de la pista
const KPT = new WeakMap();
export function paceFactors(t, cat, data = PACE[cat]?.[t.def?.id]) {
  let m = KPT.get(t); if (!m) KPT.set(t, m = {});
  if (m[cat] && m[cat].data === data) return m[cat].k;
  const st = cornerStarts(t), k = new Float32Array(t.N).fill(1);
  // si la pista ha cambiado desde la calibración, se vuelve al valor neutro
  if (data && data.length === st.length) for (let c = 0; c < st.length; c++) { const a = st[c], b = c + 1 < st.length ? st[c + 1] : st[0] + t.N; for (let i = a; i < b; i++) k[i % t.N] = data[c]; }
  m[cat] = { data, k }; return k;
}

// Lo que limita de verdad a un coche dañado es su peor eje: sin alerón delantero falta carga delante aunque la total casi no cambie,
// y con un pinchazo manda la rueda exterior de ese eje. Sin daños vale exactamente 1.
export function limiteEje(c) {
  const w = c.tyre?.w; let mu = 1;
  if (w && (w[0].punct || w[1].punct || w[2].punct || w[3].punct)) {
    const eje = (a, b) => Math.min(a, b) * .72 + Math.max(a, b) * .28, m = (w[0].grip + w[1].grip + w[2].grip + w[3].grip) / 4 || 1;
    mu = Math.min(1, Math.min(eje(w[0].grip, w[1].grip) * .97, eje(w[2].grip, w[3].grip) * .86) / m);
  }
  return { mu, kd: Math.pow(c.damage.frontK, 1.25) };
}

// Perfil de velocidad de la vuelta (m/s por punto) para el estado actual del coche. Lo usan la IA y la ayuda de frenada.
export function speedProfile(c, cornerK = .93, brakeK = .85, out = null, kPt = null) {
  const t = c.track, N = t.N, ds = t.ds, P = racingPath(t), R = c.P;
  const v = out || new Float32Array(N);
  const E = limiteEje(c), mu = R.mu * c.statGrip * c.kGrip * E.mu, kd = R.kDown * c.statAero * c.damage.aeroK * c.massK * E.kd, muk = mu * cornerK, vmax = R.vmax;
  for (let i = 0; i < N; i++) {
    const m = kPt ? muk * kPt[i] : muk, bi = t.bank ? -Math.sign(P.kap[i]) * t.bank[i] : 0, denom = (P.kv[i] + 1e-5) * (1 - m * bi) - m * kd;      // bi: peralte a favor de la curva
    v[i] = denom > 0 ? Math.min(vmax, Math.sqrt(Math.max(m * .3, m + bi) * G / denom)) : vmax;
  }
  // frenadas hacia atrás: deceleración alcanzable = min(pedal, adherencia) + arrastre
  for (let j = Math.round(1.5 * N); j >= 0; j--) {
    const i = j % N, n = (i + 1) % N, vn = v[n];
    if (v[i] <= vn) continue;
    const pedal = R.brakeBase * R.brakePedal + R.brakeAero * .95 * vn * vn * c.statAero;
    const grip = mu * (G + kd * vn * vn) * .97;
    // en la frenada en curva parte del agarre se usa para girar
    const latUse = Math.min(.95, 1.1 * vn * vn * Math.max(P.kv[n], P.kv[i]) / Math.max(1, grip));
    const dec = Math.min(pedal, grip) * Math.sqrt(1 - latUse * latUse) * brakeK + R.drag / c.statAero * vn * vn;
    const lim = Math.sqrt(vn * vn + 2 * dec * ds);
    if (v[i] > lim) v[i] = lim;
  }
  return v;
}

const NACEN_EN_CERO = 'attackCool yI gesT lastThr par profT cornerK brakeK profGrip profAero profEje blockT turnT'.split(' ');
const CAMPOS_IA = 'skill phase lane laneTarget overtakeTimer blockedT defendTimer defendCool mistakeTimer slowTimer recover react gestion ges otPlan aggr nerve pressureT diveT'.split(' ').concat(NACEN_EN_CERO);
const pinchada = w => w.punct;
export class AIDriver {
  constructor(car, skill, seed) {
    decimales(this, CAMPOS_IA); for (const k of NACEN_EN_CERO) this[k] = 0;      // ver decimales() en physics.js
    this.car = car;
    // todos los campos desde el principio y en el mismo orden: los 22 pilotos comparten forma y control() no se recompila
    this.P = null; this.kPt = null; this.vsc = false; this.scK = .6; this.scV = 1e9; this.solo = false; this.push = false; this.towing = false; this.diveInside = false; this.defendSide = 0; this.turning = false; this.turnDir = 0; this.turnRev = 0;
    this.skill = skill;              // 0.84 .. 1.0
    this.seed = seed;
    this.rand = mulberry(seed * 7919 + 13);
    this.phase = seed * 1.7;
    this.lane = 0; this.laneTarget = 0;
    this.overtakeSide = 0; this.overtakeTimer = 0; this.overtakeTarget = null; this.blockedT = 0;
    this.defendTimer = 0; this.defendCool = 0;
    this.mistake = null; this.mistakeTimer = 8 + this.rand() * 16 * (0.5 + skill);
    this.slowTimer = 0; this.recover = 0; this.recoverDir = 0;
    this.react = 0.12 + this.rand() * 0.25 * (1.25 - skill);
    this.prof = null; this.gestion = .035; this.ges = 0; this.push = false;
    this.otPlan = .45 + this.rand() * .4;
    // carácter: agresividad en ataque y defensa (0.3 prudente … 1 muy agresivo) y temple bajo presión
    this.aggr = .3 + this.rand() * .7;
    this.nerve = .4 + this.rand() * .6;
    car.tyreCare = 1.08 - .16 * this.rand();   // finura con las gomas (desgaste ×0,92–1,08)
    this.pressureT = 0; this.diveT = 0;   // umbral de hueco (s) a partir del cual decide activar el modo adelantamiento
    this.out = Object.assign({ throttle: .5, brake: .5, steer: .5, overtake: false, otWant: false, ai: true, reverse: false, tc: true, abs: true }, { throttle: 0, brake: 0, steer: 0, overtake: false, otWant: false, ai: true, reverse: false, tc: true, abs: true });
  }

  // perfil de velocidad propio según las prestaciones ACTUALES del coche (goma, agua, daños, combustible) y la pericia
  buildProfile() {
    const c = this.car, sk = this.skill;
    // Escala medida con scripts/test-sim.mjs («límite real»): pericia 1 = lo más rápido que el coche admite sin salirse.
    // Antes la IA dejaba 1–2 s por vuelta en las frenadas y cualquiera que frenase tarde se escapaba.
    // cornerK: fracción de maxLatAcc en curva · brakeK: frenada sobre la referencia conservadora de speedProfile
    this.cornerK = 1.005 - (1 - sk) * .92;
    this.brakeK = 1.27 - (1 - sk) * 1.5;
    // sobre mojado se conduce con más margen (más cuanto menos fino es el piloto)
    const wet = c.water || 0, k = 1 - wet * (.05 + (1 - sk) * .5);
    this.prof = speedProfile(c, this.cornerK * k, this.brakeK * (1 - wet * (.1 + (c.P.id === 'F2' ? .05 * clamp((sk - .935) / .03, 0, 1) : 0))), this.prof, paceFactors(c.track, c.P.id));
    this.P = racingPath(c.track); this.kPt = paceFactors(c.track, c.P.id);
    this.profGrip = c.kGrip; this.profAero = c.damage.aeroK * c.massK; { const E = limiteEje(c); this.profEje = E.mu * E.kd; } this.profT = 0;
  }

  ejeCambio(c) { const E = limiteEje(c); return Math.abs(E.mu * E.kd - this.profEje) > .01; }

  relS(o, myS) {
    const N = this.car.track.N;
    let q = (o.progress + o.frac) - myS;
    q = ((q % N) + N * 1.5) % N - N / 2;
    return q * this.car.track.ds;
  }

  control(dt, cars, time) {
    const c = this.car;
    // el perfil se rehace cuando el agarre cambia de verdad (desgaste, lluvia, daños) y como mucho una vez cada 1,5 s
    this.profT = (this.profT || 0) + dt;
    if (!this.prof || (this.profT > 1.5 && (Math.abs(c.kGrip - this.profGrip) > .006 || Math.abs(c.damage.aeroK * c.massK - this.profAero) > .006 || c.damaged && this.ejeCambio(c) || c.tyre?.w.some(pinchada) && this.ejeCambio(c)))) this.buildProfile();
    const t = c.track, N = t.N, ds = t.ds, P = this.P;
    const v = Math.max(0, c.v);
    const half = t.halfAt ? Math.min(t.halfAt[c.index], t.halfAt[(c.index + Math.round((6 + v * .35) / ds)) % N]) : t.half;      // el ancho cambia a lo largo de la vuelta
    const out = this.out;
    out.throttle = 0; out.brake = 0; out.steer = 0; out.overtake = false; out.otWant = false; out.reverse = false;

    // ---------- arranque: tiempo de reacción ----------
    if (time < this.react) return out;
    if (c.retired) { out.brake = 1; return out; }

    // ---------- tráfico ----------
    const myS = c.progress + c.frac;
    const kHere = (t.curv[c.index] + t.curv[(c.index + 3) % N]) * .5;   // + derecha: por dentro se recorre menos que por el eje
    let ahead = null, aheadS = Infinity;       // coche en nuestra trayectoria por delante
    let front = null, frontS = Infinity;       // coche más cercano en nuestro carril
    let behind = null, behindS = -Infinity;    // coche más cercano detrás
    let minLat = -half + 1.1, maxLat = half - 1.1;
    let blue = null;
    let obs = null, obsS = Infinity, vCola = Infinity; const aCola = Math.min(.72 * (c.P.brakeBase * c.P.brakePedal + c.P.brakeAero * .5 * v * v), 26) * Math.min(1, c.kGrip * 1.05);
    let sideV = Infinity;                      // velocidad del coche con el que nos solapamos de verdad (rueda con rueda)
    const wide = clamp(2.0 + v * .012, 2.0, 2.3);   // ancho de seguridad: a paso de tortuga se pasa mucho más justo
    let tight = 0;                             // curvatura máxima de los próximos ~45 m
    for (let k = 0; k * ds < 45; k += 3) tight = Math.max(tight, Math.abs(P.kap[(c.index + k) % N]));
    const iLook = (c.index + Math.round(Math.min(40, v * .6) / ds)) % N;
    const myLineLat = t.line[iLook] + this.lane;
    for (let k = 0; k < cars.length; k++) {
      const o = cars[k];
      if (o === c) continue;
      let s = (((o.progress + o.frac - myS) % N + N * 1.5) % N - N / 2) * ds;      // relS() en línea: se hace 22 × 22 veces por paso
      // cola lenta (horquilla llena, coche cruzado): aunque esté por otro carril, en la curva todos terminan en el mismo sitio. Solo cuenta quien
      // va mucho más despacio de lo que ese punto admite: en marcha normal no cambia nada
      if (s > 0 && s < 130 && (o.v < v - 8 || Math.abs(o.v) < 6) && !o.inPit && o.ghostT <= 0 && Math.abs(o.lat) < half + 1 && o.v < this.prof[o.index] * .62) {
        // detenido o atravesado: no se va a mover, así que se elige lado y se lo rodea en vez de hacer cola detrás
        const fijo = o.retired && Math.abs(o.v) < 6 || o.quietoT > 2.5 && Math.abs(o.v) < .8 || Math.abs(o.v) < 2.5 && Math.abs(wrapPi(o.heading - P.head[o.index])) > .9;
        if (fijo && s < obsS && s < 110) { obs = o; obsS = s; }
        const cerr = fijo ? 0 : clamp((Math.abs(P.kv[o.index]) - .012) / .02, 0, 1), sep = Math.abs(o.lat - t.line[o.index] - this.lane);
        if (s > 7 && o.v < v - 8 && sep < 2.2 + cerr * 2.6) vCola = Math.min(vCola, Math.sqrt(Math.max(0, o.v) ** 2 + 2 * aCola * Math.max(0, s - 8.5 - v * .05)));
      }
      if (s < -40 || s > 80) continue;
      // distancia real entre coches en curva cerrada (medida por el eje engaña: por el interior están mucho más cerca)
      if (s > -14 && s < 14) s *= clamp(1 - (o.lat + c.lat) * .5 * kHere, .55, 1.5);
      const dl = o.lat - c.lat;
      if (s > 0 && s < aheadS) {
        // ¿está en la trayectoria que llevamos?
        const myLatThere = s < 25 ? c.lat + (myLineLat - c.lat) * (s / 25) : myLineLat;
        if (o.inPit || o.ghostT > 0) continue;
        if (Math.abs(o.lat - myLatThere) < wide || Math.abs(dl) < 1.98 + (s > 4 ? clamp((v - o.v) * .07, 0, 1.0) : 0)) { ahead = o; aheadS = s; }
      }
      // el que va justo delante en MI carril cuenta siempre, aunque haya otro más cerca al que se está intentando pasar
      if (s > 2.5 && s < frontS && Math.abs(dl) < (tight > .02 && !(obs && v < 6) ? 2.7 : 2.15) && !o.inPit && o.ghostT <= 0) { front = o; frontS = s; }
      if (s < 0 && s > behindS && !o.inPit) { behind = o; behindS = s; }
      // nos van a doblar: bandera azul
      if (s < 4 && s > -Math.max(18, v * .9) && !o.inPit && !o.retired && o.progress - c.progress > N * .55 && !o.finished) blue = o;
      // coche a la par: respetar su espacio
      if (s > -6.5 && s < 8.5 && !o.inPit && o.ghostT <= 0) {
        if (dl > 0) maxLat = Math.min(maxLat, o.lat - 2.9);
        else minLat = Math.max(minLat, o.lat + 2.9);
        if (Math.abs(dl) < (tight > .035 ? 2.7 : 2.05) && s > .4 && s < 5.6) sideV = Math.min(sideV, o.v);
        // en plena curva, quien no tiene ganado al menos medio coche levanta y deja sitio (en vez de aguantar hasta tocarse)
        else if (tight > .008 && s > (tight > .035 ? 1.4 : 2.4) && s < (tight > .035 ? 7.5 : 6.2) && Math.abs(dl) < (tight > .035 ? 3.6 : 3.1)) sideV = Math.min(sideV, o.v + (tight > .035 ? -.4 : .3));
      }
    }
    // con otro coche a la par no se puede usar toda la pista: cada uno sigue el eje por su carril (la trazada ideal cruza de lado a lado)
    { let par = 0; if (!this.solo) for (let k = 0; k < cars.length; k++) { const o = cars[k]; if (o === c || o.inPit || o.ghostT > 0) continue; const s = (((o.progress + o.frac - myS) % N + N * 1.5) % N - N / 2) * ds; if (s > -8.5 && s < 9.5 && Math.abs(o.lat - c.lat) < 6.5) { par = 1; break; } }
      let tl = tight; if (par) for (let d = 45; d < v * 1.7; d += 6) tl = Math.max(tl, Math.abs(P.kap[(c.index + Math.round(d / ds)) % N]));   // desde antes de la frenada
      const obj = par * clamp((tl - .012) / .02, 0, 1); this.par = clamp((this.par || 0) + clamp(obj - (this.par || 0), -dt * .9, dt * 2.2), 0, 1); }
    const kPar = .8 * this.par;
    if (minLat > maxLat) { const m = (minLat + maxLat) / 2; minLat = maxLat = m; }

    // ---------- estrategia de carril ----------
    this.overtakeTimer -= dt; this.defendTimer -= dt; this.defendCool -= dt;
    const nextTurn = P.ck[c.index];            // signo de la próxima curva (+ derecha)
    const closing = ahead ? v - ahead.v : 0;
    // adelantamiento en curso: se mantiene el objetivo aunque ya no esté en nuestra trayectoria
    let tgt = this.overtakeTarget;
    const marginF = 6.6 + v * .065;
    this.towing = false;
    if (tgt) {
      const sT = this.relS(tgt, myS);
      if (sT < -7.5 || sT > 45 || this.overtakeTimer < 0 || Math.abs(tgt.lat) > half + .3 || (ahead && ahead !== tgt && aheadS < sT - 3)) { this.overtakeTarget = tgt = null; this.overtakeSide = 0; }
      else {
        if (this.sideSpace(tgt, this.overtakeSide) < 2.6 && sT > 1.5) {
          // el hueco se cierra: probar por el otro lado si hay mucho sitio, si no abortar
          if (this.sideSpace(tgt, -this.overtakeSide) > 3.5 && sT > 10) this.overtakeSide *= -1;
          else { this.overtakeTarget = tgt = null; this.overtakeSide = 0; }
        }
        // llega la curva y no está ni a la par: se renuncia y se prepara la salida (cruzarse detrás) en vez de meterse sin sitio
        if (tgt && sT > 5.5 && tight > .008 && v - tgt.v < (half < 6.6 ? 5 : 2.5) && !(this.diveInside && sT < (tight > .035 ? 6.4 : 9) && half >= 6.6)) { this.overtakeTarget = tgt = null; this.overtakeSide = 0; this.blockedT = 0; this.attackCool = 1.2; }
        if (tgt) {
          // en recta se va a rebufo detrás y se sale en el último momento; antes de una curva, por dentro
          const cornerSoon = Math.abs(nextTurn) > .025;
          const pullOut = sT < marginF + 3 + Math.max(0, v - tgt.v) * 1.3 || cornerSoon || sT < 3;
          if (pullOut) this.laneTarget = clamp(tgt.lat + this.overtakeSide * 3.05 - t.line[iLook], -half, half);
          else { this.laneTarget = clamp(tgt.lat - t.line[iLook], -half, half); this.towing = true; }
        }
      }
    }
    // en una horquilla estrecha no cabe un segundo coche: o ya se va a la par o se espera a la salida
    const noRoom = tight > .035 && aheadS > (half < 6.6 ? 3 : 5.2);
    if (!tgt && !this.vsc && ahead && !noRoom && (this.attackCool = (this.attackCool || 0) - dt) < 0 && (tight < .008 || closing > 4) && aheadS < 40 && (this.blockedT > .45 - this.aggr * .3 || (closing > 1.7 - this.aggr * .9 && aheadS < 28 + closing * 2 + this.aggr * 8) || (c.overtakeActive && aheadS < 30))) {
      // buscar hueco: por dentro de la próxima curva si cabe, si no por el lado con más espacio
      const spaceL = this.sideSpace(ahead, -1), spaceR = this.sideSpace(ahead, 1);
      const inside = Math.abs(nextTurn) > .02 ? Math.sign(nextTurn) : 0;
      let side = 0;
      if (inside > 0 && spaceR > 2.9) side = 1;
      else if (inside < 0 && spaceL > 2.9) side = -1;
      else if (Math.max(spaceL, spaceR) > 2.9) side = spaceR > spaceL ? 1 : -1;
      if (side && !inside && Math.abs(spaceL - spaceR) < 1.5) side = c.lat > ahead.lat ? 1 : -1;
      if (side) { this.overtakeSide = side; this.overtakeTarget = tgt = ahead; this.overtakeTimer = 10; this.blockedT = 0; this.diveInside = inside !== 0 && side === inside; }
    }
    if (tgt && this.vsc) { this.overtakeTarget = tgt = null; this.overtakeSide = 0; }
    if (!tgt) this.laneTarget = c.averia && tight < .02 ? (c.lat > 0 ? 1 : -1) * (half - .9) - t.line[iLook] : 0;
    const follow = !!ahead && !tgt;
    // defensa: un solo movimiento hacia el interior antes de la frenada (los buenos defienden más)
    if (!tgt && behind && behindS > -26 && behindS < -8 && behind.v > v + 1 - this.aggr * .8 && this.defendCool < 0 && Math.abs(nextTurn) > .025 && this.rand() < dt * 3.5 * this.skill * (.55 + this.aggr * .7)) {
      this.defendTimer = 2; this.defendCool = 5; this.defendSide = Math.sign(nextTurn);
    }
    if (this.defendTimer > 0 && !this.overtakeSide) this.laneTarget = this.defendSide * Math.min(2.6, half - 1.3 - Math.abs(t.line[iLook]));
    // bandera azul: se aparta de la trazada en zona recta y levanta un poco para que le doblen sin pelear
    if (blue && Math.abs(P.kap[iLook]) < .004) this.laneTarget = clamp((t.line[iLook] > 0 ? -1 : 1) * 3.4 , -half + 1.4 - t.line[iLook], half - 1.4 - t.line[iLook]);
    // restos de un choque: pasa por el lado con más lugar
    if (this.restos) for (const x of this.restos) { const m = ((x.i - c.index + N) % N) * ds; if (m > 4 && m < Math.max(45, v * 1.5)) { const l = t.line[x.i], d = x.lat - (l + this.laneTarget); if (Math.abs(d) < 1.7) this.laneTarget = x.lat + (x.lat > 0 ? -1.9 : 1.9) - l; } }
    // coche detenido o atravesado: se pasa por el lado con más lugar (ya al lado, se sigue por donde se viene)
    if (obs) {
      const d = c.lat - obs.lat, lu = side => half - side * obs.lat, ya = Math.sign(d) || 1;
      const lado = obsS < 11 && Math.abs(d) > 1.5 && lu(ya) > 2.8 ? ya : lu(1) >= lu(-1) ? 1 : -1;
      this.laneTarget = clamp(obs.lat + lado * 3.1, -half - .3, half + .3) - t.line[obsS < 25 ? c.index : iLook];
    }
    // error de pilotaje: deriva lateral
    if (this.mistake && this.mistake.type === 'linea') this.laneTarget += this.mistake.off;
    // en curvas cerradas la trazada manda: no alejarse demasiado de ella (si no, no se puede girar y se sale)
    {
      const kTight = Math.max(Math.abs(P.kap[(c.index + Math.round(Math.min(60, v * 1.2) / ds)) % N]), Math.abs(P.kap[c.index]));
      if (kTight > .015 && !(obs && v < 22)) { const m = clamp(3.4 - (kTight - .015) * 60, 1.6, 3.4); this.laneTarget = clamp(this.laneTarget, -m, m); }
    }
    // mover el carril con velocidad lateral limitada
    const laneRate = 3.4 + v * .022;
    this.lane += clamp(this.laneTarget - this.lane, -laneRate * dt, laneRate * dt);

    // ---------- dirección: seguimiento de trayectoria con anticipación ----------
    const lead = Math.round((v * .14 + 1.5) / ds);
    const ip = (c.index + lead) % N;                                // anticipación (curvatura)
    const ic = (c.index + Math.round((v * .04 + .5) / ds)) % N;     // punto de control (error)
    const raya = 1.1 + .45 * Math.min(1, (c.water || 0) * 2.5);     // la raya blanca y el piano mojados casi no agarran: con lluvia no se pisan
    let latLimL = -half + raya, latLimR = half - raya;
    const mType = this.mistake ? this.mistake.type : null;
    if (mType === 'linea') { latLimL -= 1.2; latLimR += 1.2; }   // error: pisa el piano de más
    let tLat = clamp(t.line[ic] * (1 - kPar) + this.lane, minLat, maxLat);
    if (mType === 'ancho') {
      // error: se va largo a la salida de la curva con las 4 ruedas fuera (puede costar una penalización)
      latLimL -= 4.2; latLimR += 4.2;
      const outSide = -Math.sign(P.kap[ic] || P.ck[c.index] || 1);
      tLat = clamp(tLat + outSide * 5.5 * Math.min(1, (2.2 - this.mistake.t) * 1.5), minLat - 6, maxLat + 6);
    }
    tLat = clamp(tLat, latLimL, latLimR);
    const e = c.lat - tLat;                                         // + = estamos a la derecha del objetivo
    // Carril desplazado y trazada que va hacia ese mismo borde: el objetivo se queda clavado en el límite, pero el rumbo de referencia seguía siendo
    // el de la trazada, que lo cruza; el coche llegaba al borde de lado y rozaba el muro (Albert Park, 1.990 m). Ahí manda el rumbo del eje.
    let kB = kPar;
    if (Math.abs(this.lane) > .4 && !mType) {
      const ib = (c.index + Math.round((v * .55 + 2) / ds)) % N, sl = Math.sign(this.lane), sale = sl * (t.line[ib] * (1 - kPar) + this.lane) - ((t.halfAt ? Math.min(half, t.halfAt[ib]) : half) - raya);
      if (sl * (t.line[ib] - t.line[c.index]) > 0) kB = Math.max(kB, clamp(sale / 1.2, 0, 1) * Math.min(1, Math.abs(this.lane) - .4));
    }
    const eh = wrapPi(c.heading - P.head[ic] - kB * Math.atan((t.line[(ic + 1) % N] - t.line[(ic - 1 + N) % N]) / (2 * ds)));                      // + = morro apunta a la izquierda de la trazada
    const ehDes = clamp(Math.atan2(1.25 * e, v + 4), -.45, .45);    // corregir hacia el objetivo
    let kap = P.kap[ip] * .7 + P.kap[ic] * .3; if (kB > 0) kap += (t.curv[ip] * .7 + t.curv[ic] * .3 - kap) * kB;
    const rCmd = v * kap + 4.6 * (eh - ehDes);                      // velocidad de guiñada deseada (+ derecha)
    const gripNow = c.surface === 'asfalto' || c.surface === 'piano' ? 1 : c.surface === 'escapatoria' || c.surface === 'acera' ? .85 : .5;
    // no pedir más giro del que da el neumático y amortiguar con la guiñada real (evita el efecto péndulo)
    const rMax = Math.max(Math.abs(v * kap) * 1.15, c.maxLatAcc(v, gripNow) * 1.1 / Math.max(v, 3));
    const rLim = clamp(rCmd, -rMax, rMax);
    // integral del error de guiñada (compensa subviraje/sobreviraje que el modelo estacionario no prevé)
    this.yI = clamp((this.yI || 0) * (1 - dt * .6) + (rLim - c.yawRate) * dt * 3, -.5, .5);
    if (v < 8) this.yI = 0;
    const kapCmd = (rLim + .45 * (rLim - c.yawRate) + this.yI) / Math.max(v, 1);
    out.steer = clamp(c.steerForCurv(kapCmd, gripNow) / c.steerRange(v), -1, 1);

    // ---------- velocidad objetivo ----------
    // a rebufo hay menos aire que frene, y en mojado los frenos no tienen de dónde sacar lo que falta: se frena unos metros antes
    const mojado = Math.min(1, (c.water || 0) * 2.5), ia = (c.index + 2 + Math.round(mojado * c.slipstream * v * .13 / ds)) % N;
    let vt = this.prof[ia];
    // fuera de la trazada en curva: radio distinto
    const kc = t.curv[(c.index + Math.round(20 / ds)) % N];
    const inward = (tLat - t.line[ip]) * Math.sign(kc);
    if (Math.abs(kc) > .004) vt *= Math.sqrt(clamp(1 - inward * Math.abs(kc) * .9, .7, 1.0));
    if (kPar > 0) { const k0 = P.kv[ia]; let k1 = 0; for (let k = 0; k < 8; k++) k1 = Math.max(k1, Math.abs(t.curv[(ia + k) % N])); if (k1 > .012) vt *= Math.sqrt(clamp(k0 / (k0 + Math.max(0, k1 - k0) * kPar), .8, 1)); }
    // aire sucio / rueda con rueda en curva: algo más de margen
    if (Math.abs(P.kap[ip]) > .004 && (maxLat < half - 1.2 || minLat > -half + 1.2)) vt *= .965;
    // el límite calibrado de cada curva vale sobre la trazada limpia: fuera de ella, o pegado a otro coche, se guarda margen
    const kp = this.kPt[ip];
    if (Math.abs(P.kap[ip]) > .002) { const off = clamp(Math.max(Math.abs(c.lat - t.line[c.index]) - .9, Math.abs(tLat - t.line[ip]) - .4, c.wake * 1.2) / 1.2, 0, 1); vt *= 1 - off * (.012 + Math.max(0, kp - 1) * .4); }
    vt *= Math.sqrt(gripNow) * (1 - .05 * (c.dirt || 0));
    // aire sucio del de delante en curva, rueda levantada o neutralización
    if (c.wake > .05 && Math.abs(P.kap[ip]) > .004) { // solo cuesta la parte del agarre que viene de la carga: mucho en curva rápida, casi nada en una horquilla
      const q = c.P.kDown * vt * vt * c.statAero; vt *= 1 - .6 * c.wake * c.P.dirtyAir * q / (G + q);
    }
    if (blue && Math.abs(P.kap[ip]) < .004) vt *= .93;
    // gestión de carrera: con aire delante y margen atrás se administran gomas y batería, como en una carrera real; con alguien
    // cerca (delante o detrás) o en la última vuelta se va a fondo. Vale igual para todos, sin mirar quién es la persona.
    if ((this.gesT = (this.gesT || 0) - dt) < 0) {
      this.gesT = .5; let b = Infinity; const me = c.progress + c.frac;
      if (this.gestion && !this.push && !c.timedSession && c.lap >= 1 && c.gapAhead > 1.2) for (const o of cars) if (o !== c && !o.finished && !o.inPit) { const d = (me - o.progress - o.frac) * ds; if (d > 0 && d < b) b = d; }
      const g = b < Infinity ? clamp((b / Math.max(30, v) - .8) / 1.2, 0, 1) : 0; this.ges = (this.ges || 0) + (g - (this.ges || 0)) * .25;
    }
    if (this.ges > .01) vt *= 1 - this.gestion * this.ges;
    if (this.vsc) vt = Math.min(vt * this.scK, this.scK > .7 ? 74 : 53, this.scV);
    if (c.averia) vt = Math.min(vt, 24);
    // se está yendo abierto en curva: levantar para cerrar la trazada antes de salirse
    const outErr = -(c.lat - tLat) * Math.sign(P.kap[ic]);
    if (outErr > 1.3 && Math.abs(P.kap[ic]) > .003) vt = Math.min(vt, this.prof[ia] * (1 - Math.min(.08, (outErr - 1.3) * .025)));
    // con las ruedas delanteras al límite, abierto y camino de cruzar el borde de afuera, más gas solo lo lleva a la grava: se levanta el pie hasta que cierra
    if (mojado > .1 && outErr > 1.2 && c.frontSlip > .88 && v > 12 && Math.abs(P.kap[ic]) > .003) {
      const so = -Math.sign(P.kap[ic]), h = c.heading - Math.atan2(t.tan[c.index].x, t.tan[c.index].z), sale = so * (c.lat + (c.vLat * Math.cos(h) - v * Math.sin(h)) * .7) - half;
      if (sale > 1.6) vt = Math.min(vt, v - Math.min(1.4, .5 + Math.max(0, sale) * .4));
    }
    // errores: frenada tardía (se pasa de frenada), salida de línea o salida conservadora
    this.mistakeTimer -= dt;
    if (this.mistakeTimer < 0 && time > 8) {
      const r = this.rand();
      const sev = (1.06 - this.skill) * 4 * (1 + (c.water || 0) * .8);
      const pWide = .25 * (1.06 - this.skill);   // muy raro: ~3 % de los errores en un piloto de .95
      this.mistake = r < pWide && Math.abs(P.ck[c.index]) > .03 ? { type: 'ancho', t: 2.2, k: 1, off: 0 } : r < .45 ? { type: 'frenada', t: 2, k: 1 + .045 * sev, off: 0 } : r < .8 ? { type: 'linea', t: 2.5, k: 1, off: (this.rand() - .5) * 3 * sev } : { type: 'lento', t: 1.5, k: 1 - .06 * sev, off: 0 };
      this.mistakeTimer = (16 + this.rand() * 24) * (0.4 + this.skill) * (1 - (c.water || 0) * .4);
      // carácter: cada piloto falla a su manera (los agresivos se pasan de frenada, los prudentes salen lentos)
      if (this.mistake.type === 'lento' && this.aggr > .75) this.mistake = { type: 'frenada', t: 1.8, k: 1 + .035 * sev, off: 0 };
    }
    if (this.mistake) {
      this.mistake.t -= dt;
      if (this.mistake.type === 'frenada' || this.mistake.type === 'lento') vt *= this.mistake.k;
      if (this.mistake.t < 0) this.mistake = null;
    }
    // presión: con un rival pegado detrás durante mucho rato, los pilotos de menos temple fallan antes
    if (behind && behindS > -14) this.pressureT += dt; else this.pressureT = Math.max(0, this.pressureT - dt * 2);
    if (this.pressureT > 4) this.mistakeTimer -= dt * (1.15 - this.nerve) * (1.1 - this.skill) * 6;
    // ataque por dentro antes de una frenada: retrasa un poco el punto de frenada (más cuanto más agresivo)
    if (tgt && this.diveInside) {
      const sT = this.relS(tgt, myS);
      if (sT > -3 && sT < 9 && Math.abs(P.kap[ip]) > .006) vt *= 1 + .015 * this.aggr * this.skill;
    }
    // seguir al de delante sin embestirle
    if (front && front !== ahead) {
      const gap = frontS - (5.9 + Math.min(.5, v * .05) + v * .065 + Math.min(4.2, tight * 62)), aF = Math.max(0, -(front.accel || 0)), vo = front.v - Math.min(3, aF * .06);
      vt = Math.min(vt, Math.max(0, gap > 0 ? Math.max(vo + Math.sqrt(2 * Math.max(3, 7 - aF * .1) * gap), Math.sqrt(vo * vo + 1.2 * aF * gap)) : vo + gap * 1.5));
    }
    if (ahead) {
      const overlap = Math.abs(ahead.lat - c.lat) < wide + (aheadS > 4 ? clamp(closing * .07, 0, .8) : 0);
      if (follow || !this.overtakeSide || overlap) {
        // distancia de seguridad que crece con la velocidad; se puede acercar más rápido si hay margen de frenada
        // en horquillas los coches se cruzan el morro y la zaga: hace falta más sitio que en recta
        const margin = 5.9 + Math.min(.5, v * .05) + v * .065 + Math.min(4.2, tight * 62);
        const gap = aheadS - margin;
        // Un coche que frena en el mismo punto que el de delante conserva el hueco EN TIEMPO aunque el hueco en metros se
        // comprima: se compara con la velocidad que él llevaba al pasar por aquí, no con la que lleva ahora. (Antes se
        // descontaba su frenada entera: cada piloto frenaba mucho antes que el anterior y el pelotón se estiraba 10 s en una vuelta.)
        const aAh = Math.max(0, -(ahead.accel || 0)), vo = ahead.v - Math.min(3, aAh * .06);
        const rel = Math.max(3, 7 - aAh * .1);
        let vFollow = gap > 0 ? Math.max(vo + Math.sqrt(2 * rel * gap), Math.sqrt(vo * vo + 1.4 * aAh * gap)) : vo + gap * 1.5;
        // en cola lenta se avanza en cuanto hay hueco (no se espera a que el de delante abra varios metros)
        if (v < 7 && ahead.v > .6) vFollow = Math.max(vFollow, Math.min(5, ahead.v + .8));
        if (vFollow < vt - 1.2 && follow) this.blockedT += dt; else this.blockedT = Math.max(0, this.blockedT - dt * .5);
        vt = Math.min(vt, Math.max(0, vFollow));
      }
    } else this.blockedT = Math.max(0, this.blockedT - dt);
    // solapados: cede el que va por detrás, pero igualando la velocidad del otro. Antes se frenaba «un poco menos que ahora»
    // en cada paso: con dos o tres coches juntos todos acababan parados esperándose (tapón de la curva 1 de Sakhir)
    if (sideV < Infinity) vt = Math.min(vt, Math.max(4.5, sideV - .8));
    if (vCola < vt) vt = Math.max(vCola, 3);
    // rodeando a uno parado: se avanza a paso de hombre con el volante girado mientras quede sitio para sacar el morro
    if (obs && obsS > 6.6 && (!ahead || ahead === obs || aheadS > 6.4) && (!front || front === obs || frontS > 6.4) && vt < 3) vt = 3;
    if (c.finished) vt = Math.min(vt, 55);
    if (c.damaged && c.damage.wheelOff.some(Boolean)) vt = Math.min(vt, 18);

    // ---------- pedales ----------
    const dv = vt - v;
    // anticipación de frenada: la pendiente del perfil dice cuánta deceleración hace falta ya (sin ir por detrás)
    const pA = this.prof[(c.index + 1) % N], pB = this.prof[(c.index + 4) % N];
    const aFF = (pA * pA - pB * pB) / (6 * ds) * (vt / Math.max(1, this.prof[ia]));
    if (aFF > 2 && dv < 1.5 && vt <= this.prof[ia] * 1.01) {
      const pedal = c.P.brakeBase * c.P.brakePedal + c.P.brakeAero * .95 * v * v * c.statAero;
      const need = aFF - c.P.drag / c.statAero * v * v - .2;
      out.throttle = 0; out.brake = clamp(need / pedal + Math.max(0, -dv) * .4, 0, 1);
    } else if (dv > .5) out.throttle = 1;
    else if (dv > -.5) out.throttle = clamp(.5 + dv, 0, 1);
    else { out.throttle = 0; out.brake = clamp(-dv / 2, .2, 1); }
    // tracción a la salida: dosificar con mucho volante y si el coche se va abierto (el TC hace el resto)
    if (out.throttle > 0 && v < 55) {
      const st = Math.abs(out.steer);
      if (st > .6) out.throttle = Math.min(out.throttle, 1 - (st - .6) * (.9 - this.skill * .4));
      const outward = -e * Math.sign(kap);
      if (outward > 1 && Math.abs(kap) > .004) out.throttle *= clamp(1 - (outward - 1) * .25, .35, 1);
    }

    // pisar el gas a la salida: los pilotos menos finos lo hacen más progresivo (pierden tiempo en cada salida)
    const thrRate = 2.5 + Math.max(0, this.skill - .86) * 160;
    out.throttle = Math.min(out.throttle, (this.lastThr || 0) + thrRate * dt);
    this.lastThr = out.throttle;
    // sensibilidad: si la zaga empieza a deslizar, aflojar pedales (como un piloto real)
    const arS = Math.abs(Math.atan((c.vLat - c.yawRate * (c.P.wheelBase - c.P.cgFront)) / Math.max(5, v))) / c.P.alphaR;
    if (arS > .7) {
      const k = clamp((arS - .7) / .5, 0, 1);
      out.brake *= 1 - .7 * k;
      out.throttle = Math.min(out.throttle, 1 - .6 * k);
    }

    // ---------- modo adelantamiento ----------
    // Overtake 2026: con carga habilitada, la IA lo enciende para atacar en rectas y salidas de curva y lo apaga
    // en frenadas y curvas lentas para repartir la energía; si ya no hay nadie a tiro la reserva para la recta de meta
    out.otWant = false;
    // la IA solo gasta con el Overtake habilitado; el Boost libre de la batería queda como herramienta de quien juega
    if (c.otArmed && (c.overtakeAvailable || c.overtakeActive) && v > 22 && out.brake < .05) {
      const straight = Math.abs(P.ck[c.index]) < .03;
      const exitPush = vt > v + 6;
      const attack = ahead && aheadS < 60 && (closing > -3 || tgt);
      if ((straight || exitPush) && out.throttle > .85 && (attack || c.timedSession || (c.overtakeActive && c.gapAhead < this.otPlan * 1.5))) out.otWant = true;
    }

    // ---------- atascos: marcha atrás y reorientación ----------
    if (time > 3 && !c.finished) {
      // detrás de un coche parado se espera, pero no indefinidamente: en un tapón de primera vuelta (horquillas
      // como la curva 1 de Sakhir a escala real) todos esperaban al de delante y el atasco duraba ~10 s
      const blocked = ahead && aheadS < 9 && ahead.v < 3;
      this.blockT = blocked && v < 2.5 ? (this.blockT || 0) + dt : 0;
      // empujando contra otro coche la fuerza del motor sigue dando «aceleración», pero no se mueve: también es un atasco
      c.quietoT = Math.abs(c.v) < .8 && time > 12 ? (c.quietoT || 0) + dt : 0;
      if (v < 2.5 && this.recover <= 0 && (c.wallContact > 0 || (c.accel || 0) < .35 || c.quietoT > 1.6) && (!blocked || this.blockT > 2.2)) this.slowTimer += dt; else if (v > 6) this.slowTimer = 0;
      if (this.slowTimer > 1.1 && this.recover <= 0) { this.recover = 1.4; this.slowTimer = 0; this.recoverDir = Math.sign(eh) || 1; }
    }
    const ehT = wrapPi(c.heading - Math.atan2(t.tan[c.index].x, t.tan[c.index].z));
    // ---------- en sentido contrario: giro en tres maniobras ----------
    if (!this.turning && this.recover <= 0 && Math.abs(ehT) > 1.75 && time > 1) { this.turning = true; this.turnDir = Math.sign(ehT) || 1; this.turnRev = 0; }
    if (this.turning) {
      if (Math.abs(ehT) < .7 || c.finished) this.turning = false;
      else {
        const sd = t.side[c.index];
        const fl = Math.sin(c.heading) * sd.x + Math.cos(c.heading) * sd.z;   // + = el morro apunta a la derecha de la pista
        const noseLat = c.lat + fl * 3.8, tailLat = c.lat - fl * 3.8;
        const wR = t.wallR[c.index] - 1.0, wL = -t.wallL[c.index] + 1.0;
        const lim = t.urbano ? 0 : 6;    // en circuito con escapatoria no hace falta llegar al muro
        if (this.turnRev <= 0 && (noseLat > Math.min(wR, half + lim) || noseLat < Math.max(wL, -half - lim) || c.wallContact > 0)) this.turnRev = 1.6;
        out.overtake = false;
        // hay otro coche en medio y no avanza (dos coches trompa con trompa se quedaban empujando hasta el final): prueba para el otro lado
        this.turnT = Math.abs(c.v) < .6 ? (this.turnT || 0) + dt : 0;
        if (this.turnT > .9) { this.turnT = 0; this.turnRev = this.turnRev > 0 ? 0 : 1.6; }
        if (this.turnRev > 0) {
          this.turnRev -= dt;
          if (tailLat > Math.min(wR, half + lim) || tailLat < Math.max(wL, -half - lim)) this.turnRev = 0;
          out.throttle = 0; out.brake = c.v > .4 ? 1 : 0; out.reverse = true; out.steer = -this.turnDir;
        } else {
          out.reverse = false; out.steer = this.turnDir;
          out.throttle = v < 6 ? .8 : 0; out.brake = v > 9 ? .6 : 0;
        }
        this.slowTimer = 0;
        return out;
      }
    }
    if (this.recover > 0) {
      this.recover -= dt;
      out.overtake = false;
      if (this.recover > .45) {
        // marcha atrás girando para encarar la pista (marcha atrás: el volante invierte el giro)
        out.throttle = 0; out.brake = c.v > .4 ? 1 : 0; out.reverse = true;
        out.steer = clamp(-ehT * 2.5, -1, 1);
      } else { out.reverse = false; out.throttle = .7; out.brake = 0; }
    }
    return out;
  }

  sideSpace(o, side) {
    const tk = this.car.track, half = tk.halfAt ? tk.halfAt[this.car.index] : tk.half;
    return side > 0 ? (half - 1.1) - o.lat : o.lat - (-half + 1.1);
  }
}

function mulberry(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
