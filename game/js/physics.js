// FORMULA ULTIMATE — Física de monoplaza de paso fijo (1/120 s) con:
//  - Dirección progresiva de 2.º orden: inercia direccional, respuesta dependiente de velocidad, retorno suave al centro
//    y par de autoalineación físico (rastro neumático + golpes de piano).
//  - Transferencia de carga longitudinal y lateral real sobre las 4 ruedas individuales (FL, FR, RL, RR).
//  - Suspensión independiente por rueda (resorte-amortiguador con topes), baches de piano por lado e irregularidades.
//  - Neumáticos sensibles a carga con pérdida progresiva de adherencia, derrape controlado y recuperación limpia.
//  - Estabilidad aerodinámica a alta velocidad + interpolación de estado de render (cero tirones a cualquier FPS).
//  - Mantiene compatibilidad total con la IA (steerRange, steerForCurv, maxLatAcc) y colisiones.
import { createTLState, tlStep, TL_RULES } from './modes/trackLimits.js';
import * as THREE from 'three';
import { createTyre, stepTyres } from './tyres.js';
import { createDamage, refreshDamage, applyImpact, repairDamage } from './damage.js';
import { waterAt } from './weather.js';
import { perfilCircuito, curvaturaVertical } from './aeroCircuito.js';
import { aplicarReglaje, sanitizeReglaje, cuidadoGoma } from './reglajeF2.js';

// Perfiles por categoría. Todo va por unidad de masa (m/s²), con la masa real con piloto como referencia: el
// combustible embarcado la aumenta y recorta a la vez aceleración, frenada aerodinámica y paso por curva.
//  F1 2026: ≈ 772 kg, ≈ 1000 CV entre motor térmico y parte eléctrica, 8 marchas, 3,40 m de batalla, aero activa automática.
//  F2 2026: ≈ 795 kg, V6 3.4 turbo de 620 CV, 6 marchas, 3,135 m de batalla, menos carga y frenos más pequeños.
const PHYS_F1 = {
  id: 'F1', statRef: 94, statBase: 1, statK: 0.27,   // valoración que equivale al 100 % del perfil y cuánto pesa cada punto
  mass: 772,          // kg con piloto, sin combustible
  vmax: 104,          // m/s límite absoluto (≈ 375 km/h) — lo usa el perfil de velocidad de la pista
  vLimiter: 102.5,    // corte de inyección en 8ª (≈ 369 km/h)
  power: 995,         // potencia específica en rueda (W/kg ≈ m²/s³): 768 kW ≈ 1040 CV en el pico
  engineCap: 17,      // empuje máximo del motor a baja velocidad (m/s²)
  drag: 0.00146,      // modo curva (alas cerradas)
  dragOpen: 0.00116,  // modo recta → punta ≈ 340 km/h
  brakeBase: 15.5,      // referencia de frenada (la usa el perfil de velocidad de la pista)
  brakeAero: 0.0027,
  brakePedal: 1.18,   // el pedal a fondo pide un 18 % más que la referencia → bloquea con poca carga
  brakeBias: 0.6,     // reparto de frenada delante
  mu: 1.76,           // adherencia lateral EFECTIVA (referencia para perfiles de velocidad)
  mu0: 1.96,          // coeficiente base del neumático
  muSlide: 0.85,      // fracción de adherencia en deslizamiento pleno (bloqueo / patinaje)
  kDown: 0.0041,      // carga aerodinámica en modo curva (m/s² por (m/s)²): ≈ 2,9 veces el peso a 300 km/h
  downOpen: 0.62,     // fracción de carga que queda en modo recta
  aeroFront: 0.41,
  wheelBase: 3.4, cgFront: 1.89, cgHeight: 0.29, trackW: 1.6,
  arbFront: 0.54,     // reparto de rigidez de barra estabilizadora (transferencia lateral)
  yawK2: 1.3,         // Iz/m (radio de giro²)
  alphaF: 0.125, alphaR: 0.105, // ángulo de deriva del pico (rad)
  tyreFloor: 0.78,    // caída suave post-pico para derrape progresivo y recuperable
  ltLoss: 0.13,
  muFront: 0.97, muRear: 1.06,  // neumáticos traseros más anchos
  maxSteer: 0.42,
  gripSteerHeadroom: 1.07,
  slowSteerExtra: 0.24,  // ángulo extra del jugador bajo ~160 km/h (fracción de alphaF), se desvanece hasta 250 km/h
  halfWidth: 0.95, length: 5.4,
  dirtyAir: 0.17,     // pérdida máxima de carga en curva pegado a otro coche (más en el eje delantero)
  tow: 0.34,          // reducción máxima de resistencia a rebufo
  otPower: 0.14,      // +14 % de potencia en modo adelantamiento
  otDuration: 6,      // s a fondo con la carga de Overtake (≈ 0,5 MJ extra)
  otGap: 1.0,         // s al coche de delante en la detección (la FIA fija el valor en cada carrera; 1 s es el nominal)
  otBoost: 0.5, otBoostUse: 0.55,   // sin Overtake habilitado: fracción de potencia extra y de gasto
  otRegen: 0.085,     // recarga de la batería por segundo a freno pleno (levantando el pie, un 30 %)
  // motor: velocidad tope de cada marcha (m/s), régimen máximo, curva de par y turbo
  gears: [0, 25, 37, 49, 60.5, 71.5, 82, 92.5, 104], rpmMax: 12200, rpmIdle: 4200,
  pk0: 0.38, pk1: 0.74,             // potencia relativa = pk0 + pk1·(rpm/máx), tope 1: curva llena por la asistencia eléctrica
  innerSpin: 0.3,                   // cuánto adelanta el apoyo lateral el patinaje sin control de tracción
  turboUp: 0.11, turboLag: 0.16,    // constante de carga del turbo (s) y fracción de potencia que depende de él
  shiftT: 0.03, shiftK: 0.45,       // duración del corte al subir marcha y empuje que queda
  engBrake: 1.7,                    // retención a régimen máximo (m/s²)
  brakeCool: 1.0, activeAero: true
};
const PHYS_F2 = {
  ...PHYS_F1,
  id: 'F2', statRef: 86, statBase: 1.0886, statK: 0,   // mismo chasis, motor y aerodinámica para todos: el equipo no cambia el coche
  mass: 795, power: 588, engineCap: 10.8, vmax: 95, vLimiter: 93,
  drag: 0.00093, dragOpen: 0.00076, brakeBase: 15.2, brakeAero: 0.0024, brakePedal: 1.18,
  mu: 1.535, mu0: 1.706, kDown: 0.00231, downOpen: .8, aeroFront: 0.42,
  wheelBase: 3.135, cgFront: 1.74, cgHeight: 0.3, length: 5.284, yawK2: 1.22,
  dirtyAir: 0.13, tow: 0.29, otPower: 0.12,
  gears: [0, 30, 43, 56, 69, 82, 95], rpmMax: 8750, rpmIdle: 3600,
  pk0: 0.12, pk1: 1.02, turboUp: 0.38, turboLag: 0.42, shiftT: 0.055, shiftK: 0.2, engBrake: 1.4, brakeCool: 0.88, activeAero: false,
  drs: true          // F2: sin Overtake ni batería; el flap trasero se abre solo en las zonas de DRS (dragOpen / downOpen)
};
// una rueda que sube y baja deprisa (baches, pianos) no mantiene constante la presión sobre el suelo: hasta un 1,5 % menos de agarre
const apoyoRueda = w => 1 - Math.min(.015, Math.max(0, Math.abs(w.vel) - .08) * .07);
export const PHYS_BY_CAT = { F1: PHYS_F1, F2: PHYS_F2 };
// referencia común (trazado, dimensiones, pruebas): el perfil de F1
export const PHYS = PHYS_F1;
export const FUEL_FULL = 100;      // kg para un Gran Premio completo (305 km)

const g = 9.81;
// mismo resultado que MathUtils.clamp, pero tan corta que el motor siempre la integra (sin crear números al llamarla)
export const clamp = (v, a, b) => { if (v > b) v = b; return v <= a ? a : v; };
const wrapPi = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// Curva del neumático normalizada (inspirada en Pacejka simplificada): pendiente 2 en origen, pico 1 en |x|=1,
// caída suave y progresiva hasta tyreFloor para transición natural hacia derrape controlado.
function tyre(x) {
  const ax = x < 0 ? -x : x;
  let f = 2 * ax / (1 + ax * ax);
  if (ax > 1) {
    // caída suave gradual más allá del pico (evita pérdida brusca "todo o nada")
    const excess = ax - 1;
    const drop = 1 / (1 + 0.65 * excess * excess);
    f = PHYS.tyreFloor + (1 - PHYS.tyreFloor) * (0.55 * f + 0.45 * drop);
  }
  return x < 0 ? -f : f;
}

// inversa de la curva del neumático en la zona lineal-pico (|y| ≤ 1 → x ≤ 1)
function invTyre(y) { y = Math.min(.999, Math.abs(y)); return (1 - Math.sqrt(1 - y * y)) / Math.max(1e-6, y); }

// Sensibilidad a la carga del neumático (a mayor carga normal, ligera caída en mu efectivo)
function loadSens(fz, fzRef) {
  const ratio = clamp(fz / Math.max(0.5, fzRef), 0.25, 3.2);
  return Math.pow(ratio, -0.095);
}

// Orden de ruedas alineado con car.js: +X = izquierda (FL/RL), -X = derecha (FR/RR)
const WHEEL_DEF = [
  { name: 'FL', x: 0.80, z: 1.8, front: true, sideSign: -1 },
  { name: 'FR', x: -0.80, z: 1.8, front: true, sideSign: 1 },
  { name: 'RL', x: 0.78, z: -1.8, front: false, sideSign: -1 },
  { name: 'RR', x: -0.78, z: -1.8, front: false, sideSign: 1 }
];

// superficies (constantes compartidas: la evaluación por rueda no crea objetos)
const SURF = {
  acera: { surface: 'acera', onKerb: false, grip: 0.74, rollRes: 1.2, surfDrag: 0.0004 },
  escapatoria: { surface: 'escapatoria', onKerb: false, grip: 0.82, rollRes: 1.2, surfDrag: 0.0002 },
  grava: { surface: 'grava', onKerb: false, grip: 0.46, rollRes: 2.35, surfDrag: 0.0042 },
  hierba: { surface: 'hierba', onKerb: false, grip: 0.50, rollRes: 1.15, surfDrag: 0.0025 },
  piano: { surface: 'piano', onKerb: true, grip: 0.90, rollRes: 0, surfDrag: 0 },
  asfalto: { surface: 'asfalto', onKerb: false, grip: 1.0, rollRes: 0, surfDrag: 0 }
};
const TYRE_ST = { scale: 0, cap: 1, trackT: 38 };

// El motor de JavaScript fija cómo guarda cada campo con su PRIMER valor: si nace como entero (0) y luego recibe decimales, cada
// escritura crea un número nuevo en memoria (~100 KB por cuadro con 22 coches). Naciendo con decimales se escriben en el sitio.
export const decimales = (o, campos) => { for (const k of campos) o[k] = .5; return o; };
const CAMPOS_FIS = ('compresion fuel fuelPerM kGrip kAero massK boost aeroMode wake water hop hopVel crashRoll crashRollVel crashPitch contactCool ghostT heading v vLat yawRate steer '
  + 'steerInput steerVel steeringTorque throttle brake overtakeEnergy overtakeTimer overtakeDrainRate otPow otGapAtDetect gapAhead contactT slip frontSlip rearSlip driftIntensity slipstream '
  + 'slipstreamDist slipAngle lockF lockR tcCut lat frac rpm wallHit contactHit pitch pitchVel roll rollVel heave heaveVel suspension lapStart bestLap wheelSpin statPower statAero statGrip y '
  + 'accel latAcc axF ayF shiftCut kerbPhase dirt wallContact wallCooldown prevHeading renderHeading prevPitch renderPitch prevRoll renderRoll prevHeave renderHeave tyreCare plankCool wheelPhase').split(' ');
// literales completos (no campo a campo): así el objeto se queda en su forma rápida
const ruedaNueva = () => ({ x: .5, z: .5, staticLoad: .5, load: .5, grip: .5, bump: .5, comp: .5, vel: .5, slip: .5, lock: .5, spin: .5, brakeTemp: .5, brakeC: .5, wet: .5, tg: .5, kerbPhase: .5, lat: .5, name: '', front: false, sideSign: 1, surface: 'asfalto', onKerb: false });
const gomaNueva = () => ({ wear: .5, temp: .5, flat: .5, grain: .5, grip: .5, punct: false });
const TL_IN = { t: .5, out: .5, progressM: .5, v: .5, curvSignLat: .5, backIn: false, contactRecent: false, counting: false, timed: false };      // entrada reutilizada de los límites de pista
const SUP = { gripSum: .5, rollResSum: .5, surfDragSum: .5, curbAsymDrag: .5, water: .5, kerbCount: 0, kerbLeftHit: 0, kerbRightHit: 0, looseCount: 0, gravelCount: 0, grassCount: 0, apronCount: 0 };
export class CarPhysics {
  constructor(track, team, opts = {}) {
    decimales(this, CAMPOS_FIS); this.tyreCare = 1; this.plankCool = 0;
    this.track = track;
    this.team = team;
    this.isPlayer = !!opts.isPlayer;
    this.category = opts.category === 'F2' || (!opts.category && team && team.cat === 'F2') ? 'F2' : 'F1';
    // alas, refrigeración y suspensión de este circuito; en F2, además, el reglaje permitido que elige el jugador
    const F2 = this.category === 'F2', RJ = F2 && opts.reglaje ? sanitizeReglaje(opts.reglaje) : null;
    let P = perfilCircuito(PHYS_BY_CAT[this.category], track.def?.id, RJ ? RJ.ala : 0); if (RJ) P = aplicarReglaje(P, RJ);
    this.P = P; this.setupCare = F2 ? cuidadoGoma(team?.trabajo) : 1;
    this.curvV = curvaturaVertical(track); this.compresion = 0;
    let rs = (opts.seed || 1) * 48271 % 2147483647;
    this.rand = () => { rs = rs * 16807 % 2147483647; return rs / 2147483647; };
    // neumáticos, combustible, clima y daños (sin opciones de carrera: goma en temperatura, sin desgaste, depósito casi vacío)
    this.tyre = createTyre(opts.compound || 'medio', opts.tyreTemp ?? null); decimales(this.tyre, ['km', 'max']); this.tyre.km = this.tyre.max = 0; this.tyre.w = this.tyre.w.map(w => Object.assign(gomaNueva(), w));
    this.tyreScale = opts.tyreScale || 0; this.tyreCap = opts.tyreCap ?? 1;
    this.fuel = opts.fuel || 0; this.fuelPerM = opts.fuelPerM ?? FUEL_FULL / 305000;
    this.weather = opts.weather || null;
    this.damage = createDamage(); this.damageLevel = opts.damageLevel || 'off'; this.damaged = false;
    this.retired = false; this.ghost = false; this.ghostT = 0; this.inPit = false;
    decimales(this, ['potK', 'frenoK']); this.potK = this.frenoK = 1; this.averia = false;      // fallas mecánicas (sucesos.js)
    this.extraPenalty = 0;         // sanciones ajenas a los límites de pista (s)
    this.kGrip = 1; this.kAero = 1; this.massK = 1;   // agarre y carga actuales respecto al coche ideal (los usa la IA)
    this.boost = 0; this.aeroMode = 0; this.wake = 0; this.water = 0; this.drsPrev = -1; this.drsT = -9.5; this.drsZona = -1; this.drsPase = 0; this.drsOpen = this.drsListo = this.drsBloq = false;
    this.hop = 0; this.hopVel = 0; this.crashRoll = 0; this.crashRollVel = 0; this.crashPitch = 0; this.barrierHit = 'hormigon'; this.contactCool = 0; this.pitCtl = null; this.spinning = false; this.tyreLive = !!opts.tyreLive;
    this.pos = new THREE.Vector3();
    this.heading = 0;          // ángulo en el plano XZ (0 = +z)
    this.v = 0;                // velocidad longitudinal
    this.vLat = 0;             // velocidad lateral (positiva = hacia la derecha del coche)
    this.yawRate = 0;          // positivo = giro a la derecha
    this.steer = 0; this.steerInput = 0; this.steerVel = 0;
    this.steeringTorque = 0;   // par real de dirección (Nm) — autoalineación + pianos
    this.throttle = 0; this.brake = 0;
    // modo adelantamiento (energía eléctrica): único sistema de empuje del juego
    this.overtakeAvailable = false; this.overtakeActive = false; this.overtakeEnergy = 1; this.overtakeTimer = 0; this.overtakeDrainRate = 0;
    this.otArmed = this.otNext = this.otNeutral = this.otLow = false; this.otPow = 0; this.otK = undefined; this.otKA = undefined; this.wheelPhase = 0; this.otGapAtDetect = Infinity;
    this.gapAhead = Infinity; this.carAhead = null;
    // límites de pista
    this.penalty = 0; this.trackLimits = 0; this.offLimits = false;
    this.tl = createTLState(); this.tlRules = opts.tlRules || null; this.timedSession = !!opts.timedSession; this.contactT = 0;
    this.lapValid = [];
    this.slip = 0; this.frontSlip = 0; this.rearSlip = 0; this.driftIntensity = 0;
    this.slipstream = 0; this.slipstreamDist = Infinity;
    this.slipAngle = 0;        // ángulo de deriva del chasis (rad)
    this.lockF = 0; this.lockR = 0; this.tcCut = 0; this.absActive = false;
    this.index = 0; this.lat = 0; this.lap = 0; this.progress = 0; this.lastIndex = 0; this.frac = 0;
    this.gear = 1; this.rpm = 4000;
    this.surface = 'asfalto';
    this.onKerb = false;
    this.wallHit = 0; this.contactHit = 0;
    this.pitch = 0; this.pitchVel = 0;
    this.roll = 0; this.rollVel = 0;
    this.heave = 0; this.heaveVel = 0;
    this.suspension = 0;
    this.finished = false; this.finishTime = 0;
    this.lapStart = 0; this.lapTimes = []; this.bestLap = Infinity;
    this.halfway = false;
    this.wheelSpin = 0;
    this.skill = opts.skill || 1;
    const upg = (!F2 && opts.upgrades) || {};      // en F2 no hay mejoras: el coche está homologado
    // las valoraciones del equipo (83–97) se traducen a diferencias reales de coche: ~1,2 s por vuelta entre el mejor y el peor
    // de la parrilla de F1 (antes eran 5 s: ganaba el coche, no quien conduce). Las mejoras del garaje, en la misma escala.
    const st = (x) => team ? P.statBase * (1 + (x / P.statRef - 1) * P.statK) : 1;
    this.statPower = st(team?.potencia) * (1 + (upg.power || 0) * 0.005);
    this.statAero = st(team?.aero) * (1 + (upg.aero || 0) * 0.005);
    this.statGrip = st(team?.manejo) * (1 + (upg.chassis || 0) * 0.005);
    this.statBrake = 1 + (upg.brakes || 0) * 0.025;
    this.statOtEff = 1 + (upg.brakes || 0) * 0.08;
    this.y = 0;
    this.accel = 0; this.latAcc = 0; this.axF = 0; this.ayF = 0;
    this.shiftCut = 0;
    this.kerbPhase = this.rand() * 10;
    this.dirt = 0;               // suciedad en las gomas tras salirse (0..1)
    this.wallContact = 0;        // >0 mientras roza un muro
    this.wallCooldown = 0;
    this.reversing = false;
    this.events = [];

    // Estado independiente de las 4 ruedas (pre-asignado: cero GC por paso)
    const staticF = g * (P.wheelBase - P.cgFront) / P.wheelBase * 0.5;
    const staticR = g * P.cgFront / P.wheelBase * 0.5;
    this.wheels = WHEEL_DEF.map(d => Object.assign(ruedaNueva(), {
      name: d.name, x: d.x, z: d.front ? P.cgFront : P.cgFront - P.wheelBase, front: d.front, sideSign: d.sideSign,
      staticLoad: d.front ? staticF : staticR,
      load: d.front ? staticF : staticR,
      surface: 'asfalto', grip: 1, onKerb: false,
      bump: 0, comp: 0, vel: 0,
      slip: 0, lock: 0, spin: 0, brakeTemp: 0, brakeC: 220, wet: 0, tg: 1,
      kerbPhase: this.rand() * 6, lat: 0
    }));

    // Estado previo e interpolado para desacoplar completamente física (120 Hz) de render (cualquier FPS)
    this.prevPos = new THREE.Vector3();
    this.renderPos = new THREE.Vector3();
    this.prevHeading = 0; this.renderHeading = 0;
    this.prevPitch = 0; this.renderPitch = 0;
    this.prevRoll = 0; this.renderRoll = 0;
    this.prevHeave = 0; this.renderHeave = 0;
    this.prevWheelComp = new Float32Array(4);
    this.renderWheelComp = new Float32Array(4);
  }

  snapRenderState() {
    this.prevPos.copy(this.pos);
    this.renderPos.copy(this.pos);
    this.prevHeading = this.renderHeading = this.heading;
    this.prevPitch = this.renderPitch = this.pitch;
    this.prevRoll = this.renderRoll = this.roll;
    this.prevHeave = this.renderHeave = this.heave;
    for (let i = 0; i < 4; i++) this.prevWheelComp[i] = this.renderWheelComp[i] = this.wheels[i].comp;
  }

  capturePrevState() {
    this.prevPos.copy(this.pos);
    this.prevHeading = this.heading;
    this.prevPitch = this.pitch;
    this.prevRoll = this.roll;
    this.prevHeave = this.heave;
    for (let i = 0; i < 4; i++) this.prevWheelComp[i] = this.wheels[i].comp;
  }

  syncRenderState(alpha = 1) {
    const a = clamp(alpha, 0, 1);
    this.renderPos.lerpVectors(this.prevPos, this.pos, a);
    const dh = wrapPi(this.heading - this.prevHeading);
    this.renderHeading = this.prevHeading + dh * a;
    this.renderPitch = this.prevPitch + (this.pitch - this.prevPitch) * a + this.crashPitch;
    this.renderRoll = this.prevRoll + (this.roll - this.prevRoll) * a + this.crashRoll;
    this.renderHeave = this.prevHeave + (this.heave - this.prevHeave) * a;
    for (let i = 0; i < 4; i++) {
      this.renderWheelComp[i] = this.prevWheelComp[i] + (this.wheels[i].comp - this.prevWheelComp[i]) * a;
    }
  }

  placeOnGrid(slot) {
    const t = this.track;
    this.pos.copy(slot.pos);
    this.heading = slot.heading;
    this.index = slot.index; this.lastIndex = slot.index;
    this.v = 0; this.vLat = 0; this.yawRate = 0;
    this.steer = 0; this.steerInput = 0; this.steerVel = 0; this.steeringTorque = 0;
    this.pitch = 0; this.pitchVel = 0; this.roll = 0; this.rollVel = 0; this.heave = 0; this.heaveVel = 0;
    this.axF = 0; this.ayF = 0; this.accel = 0; this.latAcc = 0;
    this.slip = 0; this.frontSlip = 0; this.rearSlip = 0; this.driftIntensity = 0;
    this.lap = 0; this.halfway = false; this.boost = 0; this.aeroMode = 0; this.drsPrev = -1; this.drsT = -9.5; this.drsZona = -1; this.drsPase = 0; this.drsOpen = this.drsListo = false; this.wake = 0; this.hop = 0; this.hopVel = 0; this.crashRoll = 0; this.crashRollVel = 0; this.crashPitch = 0;
    this.progress = -(t.N - slot.index);
    this.lat = slot.lat;
    repairDamage(this, { all: true }); for (const w of this.tyre.w) w.punct = false; this.retired = false; this.damaged = false; this.spinning = false; this.contactCool = 0; this.wallContact = 0; this.dirt = 0; this.shiftCut = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.load = w.staticLoad; w.comp = 0; w.vel = 0; w.bump = 0;
      w.surface = 'asfalto'; w.grip = 1; w.onKerb = false;
      w.slip = 0; w.lock = 0; w.spin = 0; w.brakeTemp = 0;
    }
    this.updateTrackPos();
    this.pos.y = this.y;
    this.snapRenderState();
  }

  forwardVec(out = new THREE.Vector3()) { return out.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }
  renderForwardVec(out = new THREE.Vector3()) { return out.set(Math.sin(this.renderHeading), 0, Math.cos(this.renderHeading)); }

  // aceleración lateral máxima sostenible a velocidad v con agarre de superficie gs (referencia para IA y pista)
  maxLatAcc(v, gs = 1) { return this.P.mu * this.statGrip * this.kGrip * gs * (g + this.P.kDown * v * v * this.statAero * this.kAero); }

  // peralte bajo el coche (pendiente transversal, + = sube hacia la derecha); fuera del asfalto y los pianos el suelo va a nivel
  bankHere() { const t = this.track, b = t.bank ? t.bank[this.index] : 0; return b && Math.abs(this.lat) < t.halfAt[this.index] + 1.7 ? b : 0; }

  // ángulo de rueda máximo a esta velocidad (progresivo: preciso en recta, amplio en horquillas)
  steerRange(v) {
    const P = this.P, sp = Math.max(1, Math.abs(v));
    const base = P.wheelBase * (this.maxLatAcc(sp) + g * Math.abs(this.bankHere())) / (sp * sp) + P.alphaF * .58;
    // a alta velocidad (> 65 m/s) acota aún más el exceso de ángulo para estabilidad en recta y curvas rápidas
    const hiDamp = sp > 65 ? 1 - clamp((sp - 65) / 140, 0, 0.14) : 1;
    return Math.min(P.maxSteer, base * hiDamp);
  }

  // ángulo de rueda (rad) que mantiene en régimen estacionario una curvatura kap (1/m, + derecha). Lo usa la IA.
  steerForCurv(kap, gs = 1) {
    const P = this.P, v = Math.max(1, this.v), ay = v * v * kap + g * this.bankHere();      // el peralte pone parte de la fuerza lateral
    const L = P.wheelBase, A = P.cgFront, B = L - A;
    const down = P.kDown * v * v * this.statAero * this.kAero;
    const muG = P.mu0 * this.statGrip * this.kGrip * gs;
    const lt = Math.min(1, Math.abs(ay) * 2 * P.cgHeight / (P.trackW * (g + down)));
    const Df = muG * P.muFront * (g * B / L + down * P.aeroFront) * (1 - P.ltLoss * 1.3 * lt * lt);
    const Dr = muG * P.muRear * (g * A / L + down * (1 - P.aeroFront)) * (1 - P.ltLoss * .7 * lt * lt);
    const yf = Math.abs(ay * B / L / Df), yr = Math.abs(ay * A / L / Dr);
    const af = invTyre(yf) * P.alphaF, ar = invTyre(Math.min(yr, yf)) * P.alphaR;
    return Math.atan(L * kap) + Math.sign(ay) * (af - ar + Math.max(0, yf - .95) * P.alphaF * 1.5);
  }

  // Clasifica la superficie en una posición lateral dada sobre el índice actual
  _evalSurfaceAt(latVal, idx) {
    const t = this.track;
    const absLat = Math.abs(latVal);
    const kerbW = t.kerbW || 1.5, half = t.halfAt ? t.halfAt[idx] : t.half;
    const kerbSide = latVal > 0 ? t.kerbR[idx] : t.kerbL[idx];
    const onKerb = !!kerbSide && absLat > half - 0.25 && absLat < half + kerbW;
    if (absLat > half + (kerbSide ? kerbW : 0.4)) {
      const surfArr = latVal > 0 ? t.surfR : t.surfL;
      const wallHere = latVal > 0 ? t.wallR[idx] : t.wallL[idx];
      const sf = surfArr ? surfArr[idx] : (wallHere > half + 20 && absLat > half + 6.5 ? 1 : 0);
      // ficha: superficie real por franjas (circuitData.js); sin datos (a = 0) vale la regla general
      const eA = latVal > 0 ? t.escRa : t.escLa;
      if (eA && eA[idx] > 0) { const R = latVal > 0, d = absLat - half, q = (d < eA[idx] ? (R ? t.escR0 : t.escL0) : d < (R ? t.escRb : t.escLb)[idx] ? (R ? t.escR1 : t.escL1) : (R ? t.escR2 : t.escL2))[idx]; return q % 4 === 0 ? SURF.hierba : q === 1 ? SURF.grava : t.urbano ? SURF.acera : SURF.escapatoria; }
      if (t.urbano) return SURF.acera;
      if (absLat < half + (t.apronG ?? t.apron ?? 4.5) || sf === 2) return SURF.escapatoria;
      if (sf === 1) return SURF.grava;
      return SURF.hierba;
    }
    return onKerb ? SURF.piano : SURF.asfalto;
  }

  updateTrackPos() {
    const t = this.track, N = t.N;
    let best = Infinity, bi = this.index;
    for (let k = -12; k <= 30; k++) {
      const i = (this.index + k + N) % N;
      const p = t.pts[i];
      const dx = p.x - this.pos.x, dz = p.z - this.pos.z;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; bi = i; }
    }
    if (best > 900) {
      const nn = t.nearest(this.pos.x, this.pos.z, 6, this.y, 4);
      if (nn.i >= 0) bi = nn.i;
    }
    const prev = this.index;
    this.index = bi;
    const p = t.pts[bi], s = t.side[bi], tg = t.tan[bi];
    const dx = this.pos.x - p.x, dz = this.pos.z - p.z;
    this.lat = dx * s.x + dz * s.z;
    const along = dx * tg.x + dz * tg.z;
    const nb = along >= 0 ? (bi + 1) % N : (bi - 1 + N) % N;
    const f = Math.min(1, Math.abs(along) / t.ds);
    const yy = p.y + (t.pts[nb].y - p.y) * f;
    const half = t.halfAt ? t.halfAt[bi] : t.half, crown = Math.abs(this.lat) < half ? 0.07 * (1 - (this.lat / half) ** 2) : 0.03;
    this.y = yy + crown + (t.tilt ? t.tilt(bi, this.lat) + (t.tilt(nb, this.lat) - t.tilt(bi, this.lat)) * f : 0);
    let d = bi - prev;
    if (d < -N / 2) d += N; if (d > N / 2) d -= N;
    this.progress += d;
    this.frac = along / t.ds;
  }

  // ---- tramos de step(): separados para que una rama poco usada (piano, hierba, Overtake…) no obligue a recompilar el paso entero
  // superficie, agua y baches bajo cada rueda; deja los totales en SUP
  _superficie(cRel, sRel, distWorld, spPos) {
    const P = this.P, t = this.track;
    // goma sucia: polvo y tierra recogidos fuera del asfalto; se limpia rodando (~2 s). Salirse nunca sale gratis.
    const dirtK = 1 - .1 * this.dirt;
    let gripSum = 0, rollResSum = 0, surfDragSum = 0;
    const wx = this.weather; let water = 0;
    const air = this.hop > .04 ? Math.max(.12, 1 - this.hop * 3.2) : 1;   // ruedas en el aire: apenas agarran
    let kerbCount = 0, kerbLeftHit = 0, kerbRightHit = 0;
    let looseCount = 0, gravelCount = 0, grassCount = 0, apronCount = 0, curbAsymDrag = 0;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      // Posición lateral de cada rueda respecto al eje de pista (sideSign: -1 izquierda, +1 derecha)
      const wLat = this.lat + w.sideSign * (P.trackW * 0.5) * cRel - w.z * sRel;
      w.lat = wLat;
      const sf = this._evalSurfaceAt(wLat, this.index);
      w.surface = sf.surface;
      w.onKerb = sf.onKerb;
      // agua bajo la rueda (la trazada seca solo ayuda dentro de ella) y agarre propio del neumático de esa esquina
      if (wx && wx.wet > 0) {
        w.wet = waterAt(wx, wLat - t.line[this.index]);
        water += w.wet * .25;
      } else w.wet = 0;
      // sobre mojado, pianos y hierba pierden bastante más que el asfalto
      const wetSurf = w.wet > 0 && sf.surface !== 'asfalto' ? 1 - w.wet * (sf.onKerb ? .22 : .3) : 1;
      w.grip = sf.grip * w.tg * wetSurf * air * dirtK;
      gripSum += sf.grip;
      rollResSum += sf.rollRes;
      surfDragSum += sf.surfDrag;

      // Irregularidades verticales de pista y dientes de sierra en pianos por rueda
      let bump = 0;
      if (sf.onKerb) {
        kerbCount++;
        if (w.sideSign < 0) kerbLeftHit++; else kerbRightHit++;
        // diente de sierra del piano cada ~0.62 m (desfase natural entre eje delantero y trasero)
        const kerbS = (distWorld + w.z) * 10.1;
        const saw = Math.sin(kerbS) * 0.65 + Math.sin(kerbS * 2.0 + 0.6) * 0.35;
        const depth = clamp((Math.abs(wLat) - (t.halfAt ? t.halfAt[this.index] : t.half) + 0.25) / 1.25, 0.2, 1);
        bump = (saw * 0.5 + 0.5) * 0.032 * depth * clamp(spPos / 18, 0, 1);
        curbAsymDrag += w.sideSign * 0.35 * depth;
      } else if (sf.surface === 'grava' || sf.surface === 'hierba') {
        looseCount++;
        if (sf.surface === 'grava') gravelCount++; else grassCount++;
        const ph = (distWorld + w.z) * (sf.surface === 'grava' ? 4.8 : 2.9) + i * 1.9;
        bump = (Math.sin(ph) * 0.55 + Math.sin(ph * 2.3 + 1.1) * 0.45) * (sf.surface === 'grava' ? 0.034 : 0.022) * clamp(spPos / 14, 0, 1);
        curbAsymDrag += w.sideSign * (sf.surface === 'grava' ? 1.4 : 0.75);
      } else {
        if (sf.surface === 'escapatoria' || sf.surface === 'acera') apronCount++;
        // Micro-irregularidad realista del asfalto (da vida a la suspensión a > 120 km/h)
        const roadS = (distWorld + w.z) * 0.85 + w.sideSign * 1.1;
        bump = (Math.sin(roadS) * 0.6 + Math.sin(roadS * 2.7 + 0.4) * 0.4) * 0.0045 * P.reglaje.ondula * clamp((spPos - 15) / 55, 0, 1);
      }
      const fl = this.tyre.w[i].flat;      // plano en la goma: vibración a la frecuencia de giro
      if (fl > .05) bump += Math.max(0, Math.sin(distWorld / .36 + i)) * .010 * fl * clamp(spPos / 20, 0, 1);
      w.bump = bump;
    }
    SUP.gripSum = gripSum; SUP.rollResSum = rollResSum; SUP.surfDragSum = surfDragSum; SUP.curbAsymDrag = curbAsymDrag; SUP.water = water;
    SUP.kerbCount = kerbCount; SUP.kerbLeftHit = kerbLeftHit; SUP.kerbRightHit = kerbRightHit; SUP.looseCount = looseCount; SUP.gravelCount = gravelCount; SUP.grassCount = grassCount; SUP.apronCount = apronCount;
    return SUP;
  }

  _direccion(dt, input, speed) {
    // ---------- dirección progresiva con inercia direccional, sensibilidad por velocidad y retorno natural ----------
    const sIn = clamp(input.steer || 0, -1, 1);
    const digital = sIn === 0 || Math.abs(sIn) === 1;
    if (input.ai) {
      const rate = 9.5;
      this.steerInput += clamp(sIn - this.steerInput, -rate * dt, rate * dt);
      this.steerVel = 0;
    } else {
      // Curva progresiva para entradas analógicas; respuesta suave y ponderada para teclado
      const speedN = clamp(speed / 92, 0, 1);
      // input.linear: la entrada ya viene con su propia curva (volante táctil analógico) → sin curva extra de mando
      const shaped = digital || input.linear ? sIn : Math.sign(sIn) * Math.pow(Math.abs(sIn), 1.32);
      const returning = Math.abs(shaped) < Math.abs(this.steerInput) || (shaped !== 0 && Math.sign(shaped) !== Math.sign(this.steerInput));
      const centering = shaped === 0;

      // Modelo de columna de dirección de 2.º orden (rigidez + amortiguación + resistencia por carga lateral)
      const loadResist = clamp(Math.abs(this.ayF) / 34, 0, 0.42);
      const omega = centering
        ? 14.5 + speedN * 6.5                           // retorno suave y firme al centro (más rápido a alta velocidad)
        : returning
          ? 16.5 + speedN * 4.5                         // contravolante ágil y natural
          : (12.8 - speedN * 3.8) * (1 - loadResist * 0.25) * (input.linear ? .85 : 1);   // pulgar en pantalla: el volante entra con más peso
        // entrada progresiva (más viva a alta velocidad que antes: ≈0,30 s a 90 % del volante)
      const zeta = centering ? 0.94 : returning ? 0.90 : 0.92; // críticamente amortiguado: sin rebotes artificiales

      // Par de autoalineación físico normalizado que tiende a devolver la dirección hacia el vector de velocidad
      const satAssist = centering ? clamp(this.steeringTorque * 0.035, -0.8, 0.8) : 0;
      const steerAcc = omega * omega * (shaped - this.steerInput) - 2 * zeta * omega * this.steerVel - satAssist;
      this.steerVel = clamp(this.steerVel + steerAcc * dt, -8.5, 8.5);
      this.steerInput = clamp(this.steerInput + this.steerVel * dt, -1, 1);
      if (centering && Math.abs(this.steerInput) < 0.002 && Math.abs(this.steerVel) < 0.02) {
        this.steerInput = 0;
        this.steerVel = 0;
      }
    }
  }

  _trafico(dt, others, speed) {
    const t = this.track, N = t.N;
    // ---------- tráfico: rebufo y hueco al coche de delante (sin asignaciones) ----------
    this.slipstream = 0; let wake = 0;
    this.slipstreamDist = Infinity;
    let gapS = Infinity, ahead = null;
    if (others) {
      const fwx = Math.sin(this.heading), fwz = Math.cos(this.heading);
      const myS = this.progress + this.frac;
      for (let k = 0; k < others.length; k++) {
        const o = others[k];
        if (o === this) continue;
        let s = (o.progress + o.frac) - myS;
        s = s - Math.floor(s / N) * N;
        if (s > 0.05 && s < gapS) { gapS = s; ahead = o; }
        if (speed > 30) {
          const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z;
          const along = dx * fwx + dz * fwz;
          if (along < 4 || along > 55 || o.inPit) continue;
          const lat = Math.abs(dx * fwz - dz * fwx);
          if (lat > 3.4) continue;
          // aire sucio: estela ancha y desordenada que resta carga (sobre todo delante) al seguir de cerca en curva
          if (along < 38) wake = Math.max(wake, (1 - along / 38) ** .7 * Math.min(1, 1.5 - lat / 2.6));
          const ss = (1 - along / 55) ** .6 * Math.min(1, 1.6 - lat / 2.1);
          if (ss > this.slipstream) { this.slipstream = ss; this.slipstreamDist = along; }
        }
      }
    }
    this.carAhead = ahead;
    this.wake += (wake * clamp((speed - 25) / 35, 0, 1) - this.wake) * Math.min(1, dt * 6);
    this.gapAhead = ahead && gapS < N / 2 ? gapS * t.ds / Math.max(speed, 15) : Infinity;
  }

  // ---------- DRS de la F2: automático ----------
  // Cada zona tiene su detección: pasarla a menos de 1 s del coche de delante habilita el flap en esa zona. Desde que se completa la primera
  // vuelta; nunca con pista mojada, neutralización ni bandera amarilla (drsBloq); libre en sesiones cronometradas. Se abre a fondo
  // y en recta, y se cierra al frenar, al levantar o al acabar la zona. Quien juega no tiene que tocar nada.
  _drs(dt, raceTime) {
    const t = this.track, N = t.N, Z = t.drsZonas || [], i = this.index;
    this.overtakeActive = false; this.overtakeAvailable = false; this.overtakeDrainRate = 0; this.otArmed = false;
    const low = this.otLow = !!this.weather && this.weather.wet > .2;
    const on = raceTime > 2 && !this.finished && !this.retired && !low && !this.otNeutral && !this.inPit && !this.damage.wheelOff.some(Boolean) && this.damage.rw < .5;
    const prev = this.drsPrev < 0 ? i : this.drsPrev, paso = (i - prev + N) % N; this.drsPrev = i;
    let zona = -1;
    for (let k = 0; k < Z.length; k++) {
      const z = Z[k];
      if (paso > 0 && paso < N / 2 && (i - z.det + N) % N < paso) {
        this.otGapAtDetect = this.gapAhead;
        const si = on && !this.drsBloq && this.lap >= 2 && !!this.carAhead && this.gapAhead < this.P.otGap;
        if (si && !this.timedSession) this.events.push({ type: 'drsHabilitado', gap: this.gapAhead });
        this.drsPase = si ? this.drsPase | 1 << k : this.drsPase & ~(1 << k);
      }
      if ((i - z.ini + N) % N < (z.fin - z.ini + N) % N) zona = k;
    }
    if (!on || (this.drsBloq && !this.drsOpen)) this.drsPase = 0;
    if (zona !== this.drsZona && this.drsZona >= 0) this.drsPase &= ~(1 << this.drsZona);   // pasó la zona: hay que volver a ganársela
    this.drsZona = zona;
    this.drsListo = on && (this.timedSession ? !this.drsBloq : this.drsPase !== 0);
    const antes = this.drsOpen;
    this.drsOpen = this.drsListo && zona >= 0 && (this.timedSession || (this.drsPase >> zona & 1) === 1) && this.v > 28 && this.throttle > (antes ? .5 : .85) && this.brake < .02 && Math.abs(this.ayF) < 24 && (antes || raceTime - this.drsT > .8);
    if (antes && !this.drsOpen) this.drsT = raceTime;      // sin aleteo: tras cerrarse espera 0,8 s
    if (this.drsOpen && !antes) this.events.push({ type: 'drsAbre' });
  }

  _bateria(dt, input, raceTime) {
    if (this.P.drs) return this._drs(dt, raceTime);
    const P = this.P, t = this.track, N = t.N;
    // ---------- Overtake: una sola batería y un solo botón ----------
    // Reglamento deportivo FIA F1 2026, art. B7.2:
    //  · carrera: se habilita cuando el líder pasa por primera vez la Línea de Detección; desde la Línea de Activación lo
    //    puede usar quien cruzó la detección a menos del margen (otGap) del de delante, y le dura hasta que vuelva a cruzar
    //    la activación habiendo pasado la detección a más de ese margen (B7.2.3 c). Añade energía extra (C5.2.10 iii).
    //  · clasificación y entrenamientos: activado siempre (B7.2.3 b)
    //  · baja adherencia y neutralización: deshabilitado (B7.2.2 c y d)
    // La batería dura toda la carrera: se gasta con el botón y se recarga frenando o levantando el pie. Sin Overtake habilitado
    // el mismo botón es el «Boost» del reglamento: despliegue normal, más suave, en cualquier punto y mientras quede carga.
    const otDur = P.otDuration * (this.statOtEff || 1), started = raceTime > 2 && !this.finished;
    const low = this.otLow = !!this.weather && this.weather.wet > .2, otOn = started && !low && !this.otNeutral;
    const det = t.otDetect ?? Math.round(N * .9), act = t.otActiva ?? det + Math.round(60 / t.ds);
    const kDet = Math.floor((this.progress - det) / N), kAct = Math.floor((this.progress - act) / N);
    if (this.otK === undefined) { this.otK = kDet; this.otKA = kAct; }
    if (kDet > this.otK) {
      this.otK = kDet; this.otGapAtDetect = this.gapAhead;
      this.otNext = this.lap >= 1 && otOn && !this.timedSession && !!this.carAhead && this.gapAhead < P.otGap;
    }
    if (kAct > this.otKA) {
      this.otKA = kAct;
      if (!this.timedSession && this.lap >= 1 && otOn) {
        const was = this.otArmed; this.otArmed = !!this.otNext; this.otNext = false;
        if (this.otArmed) { this.overtakeEnergy = 1; this.events.push({ type: 'otHabilitado', gap: this.otGapAtDetect }); }
        else if (was) this.events.push({ type: 'otPerdido' });
      }
    }
    if (!otOn) { this.otArmed = this.otNext = false; } else if (this.timedSession) this.otArmed = true;
    if (!started || this.otNeutral || this.inPit) this.overtakeActive = false;
    const hasCharge = started && !this.otNeutral && !this.inPit && this.overtakeEnergy > (this.overtakeActive ? 0 : .04);
    const wantOn = input.ai ? !!input.otWant : (input.overtake ? !this.overtakeActive : this.overtakeActive);
    if (wantOn && hasCharge && !this.overtakeActive) { this.overtakeActive = true; this.events.push({ type: 'adelantamientoModo', boost: !this.otArmed }); }
    else if (!wantOn || !hasCharge) this.overtakeActive = false;
    this.otPow = P.otPower * (this.otArmed ? 1 : low ? P.otBoost * .5 : P.otBoost);
    if (this.overtakeActive) {
      const use = Math.max(.15, this.throttle) / otDur * (this.otArmed ? 1 : P.otBoostUse);   // el gasto sigue al acelerador (mínimo de servicio)
      this.overtakeEnergy = Math.max(0, this.overtakeEnergy - use * dt);
      this.overtakeDrainRate = use;
      if (this.overtakeEnergy <= 0) { this.overtakeActive = false; this.events.push({ type: 'otAgotado' }); }
    } else {
      this.overtakeDrainRate = 0;
      if (started && this.v > 14) this.overtakeEnergy = Math.min(1, this.overtakeEnergy + (this.brake > .05 ? P.otRegen * this.brake : this.throttle < .1 ? P.otRegen * .3 : 0) * dt);
    }
    this.overtakeAvailable = hasCharge && !this.overtakeActive;
    this.overtakeTimer = this.overtakeEnergy * otDur;
  }

  _suspension(dt, brakePowerF, brakePowerR, slipF, slipR, lockF, lockR, spPos) {
    const P = this.P;
    // ---------- integración de suspensión independiente por rueda + temperatura de frenos ----------
    const RG = P.reglaje, kSusp = 190 * RG.rigidez, cSusp = 21 * Math.sqrt(RG.rigidez); // suspensión firme de monoplaza (frecuencia natural ~2.2 Hz amortiguada)
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const deltaLoad = w.load - w.staticLoad;
      const targetComp = clamp(deltaLoad * 0.0021 / RG.rigidez + w.bump * 0.92, -0.042, 0.052);
      const sAcc = kSusp * (targetComp - w.comp) - cSusp * w.vel;
      w.vel = clamp(w.vel + sAcc * dt, -1.6, 1.6);
      w.comp = clamp(w.comp + w.vel * dt, -0.045, 0.055);
      w.slip = w.front ? slipF : Math.max(slipR, this.wheelSpin);
      w.lock = w.front ? lockF : lockR;
      w.spin = w.front ? 0 : this.wheelSpin;

      // Modelo térmico de discos de freno (calentamiento proporcional a potencia de frenada, refrigeración por aire)
      const bp = w.front ? brakePowerF : brakePowerR * 0.72;
      const heatIn = clamp(bp / 1900, 0, 1.5) * 1.45;
      const cool = (0.28 + spPos * 0.0085) * w.brakeTemp;
      w.brakeTemp = clamp(w.brakeTemp + (heatIn / P.brakeCool - cool) * dt, 0, 1);
      w.brakeC = 120 + w.brakeTemp * 930;
    }
  }

  _chasis(dt, sp0) {
    const RG = this.P.reglaje;
    // Dinámica del chasis suspendido derivada directamente de las 4 suspensiones + fuerzas inerciales
    const compF = (this.wheels[0].comp + this.wheels[1].comp) * 0.5;
    const compR = (this.wheels[2].comp + this.wheels[3].comp) * 0.5;
    const compL = (this.wheels[0].comp + this.wheels[2].comp) * 0.5;
    const compRt = (this.wheels[1].comp + this.wheels[3].comp) * 0.5;

    const heaveT = clamp(-(compF + compR) * 0.55 - this.compresion * .0009 / RG.rigidez, -0.038, 0.025);
    const pitchT = clamp(-this.axF * 0.00115 + (compF - compR) * 0.38, -0.032, 0.026);
    const rollT = clamp(this.ayF * 0.00085 / RG.rigidez + (compL - compRt) * 0.52, -0.045, 0.045);

    const kBody = 120, cBody = 17;
    this.heaveVel += (kBody * (heaveT - this.heave) - cBody * this.heaveVel) * dt;
    const heavePrev = this.heave;
    this.heave = clamp(this.heave + this.heaveVel * dt, -0.04, 0.03);
    // tablón / patines del fondo contra el asfalto: la carrocería toca fondo en un bache o piano a velocidad
    this.plankCool = Math.max(0, (this.plankCool || 0) - dt);
    const hFondo = -0.0115 * RG.altura;      // más altura libre = toca menos
    if (this.heave <= hFondo && heavePrev > hFondo && sp0 > 38 && this.plankCool <= 0) {
      this.plankCool = .35;
      this.events.push({ type: 'fondo', strength: clamp(-this.heaveVel * 8 + (sp0 - 38) / 45, .2, 1.5) });
    }
    this.pitchVel += (kBody * (pitchT - this.pitch) - cBody * this.pitchVel) * dt;
    this.pitch = clamp(this.pitch + this.pitchVel * dt, -0.036, 0.03);
    this.rollVel += (kBody * (rollT - this.roll) - cBody * this.rollVel) * dt;
    this.roll = clamp(this.roll + this.rollVel * dt, -0.05, 0.05);
  }

  // entrada: {throttle 0..1, brake 0..1, steer -1..1, overtake: bool, reverse?: bool, tc?: bool, abs?: bool, ai?: bool}
  step(dt, input, raceTime, others) {
    this.capturePrevState();
    const P = this.P, t = this.track;
    const N = t.N;
    const speed = Math.abs(this.v);
    const tcOn = input.tc !== false, absOn = input.abs !== false;

    // ---------- evaluación de superficie y baches por rueda individual ----------
    const tg = t.tan[this.index];
    const trackHead = Math.atan2(tg.x, tg.z);
    const relHead = wrapPi(this.heading - trackHead);
    const cRel = Math.cos(relHead), sRel = Math.sin(relHead);
    const spPos = Math.max(0, this.v);
    const distWorld = (this.progress + this.frac) * t.ds;

    const SF = this._superficie(cRel, sRel, distWorld, spPos), water = SF.water, wx = this.weather;
    const kerbCount = SF.kerbCount, kerbLeftHit = SF.kerbLeftHit, kerbRightHit = SF.kerbRightHit, looseCount = SF.looseCount, gravelCount = SF.gravelCount, grassCount = SF.grassCount, apronCount = SF.apronCount, curbAsymDrag = SF.curbAsymDrag;
    const grip = SF.gripSum * 0.25;
    if (apronCount + looseCount >= 2 && speed > 8) this.dirt = Math.min(1, this.dirt + dt * 4); else if (this.dirt > 0) this.dirt = Math.max(0, this.dirt - dt * .5);
    const rollRes = SF.rollResSum * 0.25;
    const surfDrag = SF.surfDragSum * 0.25;
    this.onKerb = kerbCount > 0;
    if (gravelCount >= 2) this.surface = 'grava';
    else if (grassCount >= 2) this.surface = 'hierba';
    else if (looseCount >= 2) this.surface = 'hierba';
    else if (kerbCount > 0) this.surface = 'piano';
    else if (apronCount >= 3) this.surface = t.urbano ? 'acera' : 'escapatoria';
    else this.surface = 'asfalto';
    const looseSurf = grip < 0.72;
    this.water = water;
    if (this.pitCtl) { this.pitCtl.gas = input.throttle || 0; this.stepPit(dt, raceTime, others); return; }

    this._direccion(dt, input, speed);
    this.throttle = clamp(input.throttle || 0, 0, 1);
    this.brake = clamp(input.brake || 0, 0, 1);

    this._trafico(dt, others, speed);
    this._bateria(dt, input, raceTime);

    // ---------- fuerzas longitudinales / aerodinámicas ----------
    const sp0 = Math.max(0, this.v);
    // la potencia eléctrica extra pesa más a alta velocidad (en 2026 el Overtake mantiene el despliegue del MGU-K
    // hasta velocidades mucho más altas que el modo normal, que se recorta)
    const otMul = this.overtakeActive ? 1 + this.otPow * clamp((sp0 - 25) / 45, .35, 1.25) : 1;
    const massK = this.massK = P.mass / (P.mass + this.fuel);        // el combustible pesa: recorta empuje y carga específicos
    const D = this.damage;
    // turbo: la presión tarda en llegar (en F1 la parte eléctrica rellena casi todo el hueco; en F2 se nota mucho)
    const rpmN = clamp(this.rpm / P.rpmMax, .3, 1.02);
    const spool = this.throttle * clamp(.25 + rpmN * .95, 0, 1);
    this.boost += (spool - this.boost) * Math.min(1, dt / (spool > this.boost ? P.turboUp / Math.max(.45, rpmN) : .12));
    const curve = Math.min(1, P.pk0 + P.pk1 * rpmN) * (1 - P.turboLag * (1 - Math.min(1, this.boost)));
    const power = P.power * this.potK * this.statPower * otMul * massK * curve;
    const vLim = P.vLimiter + (this.overtakeActive && this.otArmed ? 4 : 0);
    let aEng = Math.min(P.engineCap, power / Math.max(sp0, 4)) * this.throttle;
    if (sp0 > vLim - 3) aEng *= clamp((vLim - sp0) / 3, 0, 1);
    if (this.retired) aEng = 0;
    if (this.shiftCut > 0) { this.shiftCut -= dt; aEng *= P.shiftK; }
    // retención del motor al levantar (tracción trasera), proporcional al régimen
    const engB = this.throttle < .08 && sp0 > 6 && !this.retired ? P.engBrake * rpmN * rpmN * (1 - this.throttle / .08) : 0;
    // aerodinámica activa automática (F1 2026): alas planas en recta a fondo, cerradas al frenar, girar o seguir a alguien en curva
    // en F2 el único elemento móvil es el DRS, y manda _drs
    const wantOpen = P.drs ? (this.drsOpen ? 1 : 0) : P.activeAero && sp0 > 48 && this.throttle > .85 && this.brake < .02 && Math.abs(this.ayF) < 9 && Math.abs(this.steerInput) < .3 && D.rw < .5 && water < .35 ? 1 : 0;
    this.aeroMode += clamp(wantOpen - this.aeroMode, -dt / .16, dt / .4);
    // altura y cabeceo: el fondo pierde carga si el coche va alto o apoya en el morro; la frenada adelanta el reparto
    const ride = 1 + clamp(-this.heave * 1.6, -.03, .05) - clamp(Math.abs(this.pitch) * 1.3 - .012, 0, .045);
    const turning = clamp(Math.abs(this.ayF) / 14, 0, 1);            // el aire sucio castiga en apoyo, no en recta
    const dirty = this.wake * P.dirtyAir * turning;
    const dragK = ((P.drag + (P.dragOpen - P.drag) * this.aeroMode) / this.statAero * (1 - this.slipstream * P.tow) * D.dragK + surfDrag) * massK;
    const down = P.kDown * sp0 * sp0 * this.statAero * (1 - (1 - P.downOpen) * this.aeroMode) * (1 - dirty) * (1 - this.slipstream * .07) * ride * D.aeroK * massK;
    const aeroF = clamp(P.aeroFront * D.frontK * (1 - dirty * .35) + clamp(this.pitch * .9, -.02, .03), .12, .55);
    this.kAero = (1 - dirty) * D.aeroK * massK;
    this.fuel = Math.max(0, this.fuel - this.fuelPerM * sp0 * dt * (.30 + this.throttle * .84));
    // frenos de carbono: fríos muerden menos y pasados de temperatura pierden tacto (fading)
    const bT = (this.wheels[0].brakeTemp + this.wheels[1].brakeTemp) * .5;
    const brakeK = (bT > .93 ? 1 - (bT - .93) * 1.6 : 1) * (1 - Math.max(0, .05 - bT) * 1.4);
    const brakeReq = this.brake * (this.statBrake || 1) * brakeK * (P.brakeBase * P.brakePedal + P.brakeAero * .95 * sp0 * sp0 * this.statAero) * (this.damage.wheelOff.some(Boolean) ? .6 : 1) * this.frenoK;
    // peralte: la gravedad tira hacia el lado bajo de la pista (+ = sube hacia la derecha); en pista llana no cambia nada
    const bk = this.bankHere(), sdB = bk ? t.side[this.index] : null;
    const aBank = -g * bk * cRel, gN = bk ? g * (1 - bk * bk * .5) : g;
    // cambios de rasante: una hondonada comprime el coche (más apoyo) y una cresta lo aligera; acotado para no volverlo nervioso
    this.compresion += (clamp(sp0 * sp0 * (this.curvV[this.index] || 0), -6, 9) - this.compresion) * Math.min(1, dt * 9);
    const apoyoV = clamp(this.compresion * .15, -.4, 1.2);
    const aSlope = -g * (t.slope[this.index] || 0) - (bk ? g * bk * (Math.sin(this.heading) * sdB.x + Math.cos(this.heading) * sdB.z) : 0);
    const muBase = P.mu0 * this.statGrip;
    const L = P.wheelBase, A = P.cgFront, B = L - A, H = P.cgHeight;

    // marcha atrás
    const wantReverse = (input.reverse || (this.isPlayer && !input.ai && this.brake > .5 && this.throttle < .1)) && this.v < 1.2 && raceTime > .5;
    if (wantReverse && (this.reversing || this.v < .4)) this.reversing = true;
    else this.reversing = this.reversing && this.v < -.2 && this.throttle < .1;

    // ángulo de rueda con contravolante progresivo para derrape controlado y recuperable
    // jugador: pequeño margen sobre el ángulo "de agarre máximo" a alta velocidad para poder cerrar la trazada
    // (la IA conserva exactamente steerRange, con el que está calibrada)
    // + a media y baja velocidad (curvas lentas tipo Monza) el jugador puede cargar más ángulo hacia el pico de deriva
    //   delantero: si frena lo suficiente, el coche gira más (sobre ~250 km/h no cambia nada)
    const range = input.ai ? this.steerRange(this.v)
      : this.steerRange(this.v) * (1 + (P.gripSteerHeadroom - 1) * clamp((this.v - 30) / 40, 0, 1))
        + P.alphaF * P.slowSteerExtra * clamp((70 - this.v) / 25, 0, 1);
    let delta = this.steerInput * range + (D.pull ? D.pull * clamp(sp0 / 20, 0, 1) + Math.sin(this.wheelPhase = (this.wheelPhase || 0) + sp0 * dt * 2.8) * Math.abs(D.pull) * .35 : 0);
    const beta = speed > 4 ? Math.atan2(this.vLat, Math.max(4, this.v)) : 0;
    this.slipAngle = beta;
    if (this.v > 4) {
      const ar0 = Math.atan((this.vLat - this.yawRate * B) / Math.max(5, this.v));
      const thr = P.alphaR * 0.82;
      if (Math.abs(ar0) > thr) {
        const excess = ar0 - Math.sign(ar0) * thr;
        delta += (input.ai ? 0.85 : 0.68) * excess;
      }
    }
    delta = clamp(delta, -P.maxSteer, P.maxSteer);
    this.steer = delta;

    // ---------- dinámica 4 ruedas + transferencia de carga (2 subpasos) ----------
    let a = 0, slipF = 0, slipR = 0, lockF = 0, lockR = 0, spin = 0, tcCut = 0, absAct = false;
    let lastFyf = 0, lastAf = 0, lastAr = 0, lastFxf = 0, lastFxr = 0;

    // trompo: con el coche muy cruzado (o de espaldas) las cuatro gomas deslizan y cada eje frena en contra de su propia velocidad
    const vAbs = Math.hypot(this.v, this.vLat);
    const spinning = !this.reversing && vAbs > 5 && (this.v < -.5 || Math.abs(this.vLat) > Math.abs(this.v) * 1.35);
    this.spinning = spinning;
    if (spinning) {
      const h = dt * .5, muS = muBase * P.muSlide * grip * (this.hop > .04 ? .3 : 1);
      for (let sub = 0; sub < 2; sub++) {
        const N0 = g + down * .35;
        // velocidad de cada eje en ejes del coche
        const lf = this.vLat + this.yawRate * A, lr = this.vLat - this.yawRate * B;
        const roll = this.brake > .1 ? 1 : .22 + this.throttle * .3;    // ruedas libres: ruedan hacia delante/atrás y casi no frenan en ese eje
        const nf = Math.max(1.5, Math.hypot(this.v, lf)), nr = Math.max(1.5, Math.hypot(this.v, lr));
        const Ff = -muS * N0 * B / L, Fr = -muS * N0 * A / L;
        const ax = (Ff * this.v / nf + Fr * this.v / nr) * roll - dragK * 1.5 * this.v * vAbs + (this.throttle > .3 && this.v > -4 ? aEng * .35 : 0);
        const fyF = Ff * lf / nf, fyR = Fr * lr / nr;
        const ay = fyF + fyR - dragK * 2.2 * this.vLat * vAbs;
        this.v += (ax + this.vLat * this.yawRate) * h;
        this.vLat += (ay - this.yawRate * this.v) * h;
        this.yawRate += ((A * fyF - B * fyR) / P.yawK2 - this.yawRate * .5) * h;
        this.heading -= this.yawRate * h;
        this.axF += (ax - this.axF) * Math.min(1, h * 15); this.ayF += (ay - this.ayF) * Math.min(1, h * 15);
        a = ax;
      }
      slipF = slipR = 1.6; if (this.brake > .1) lockF = lockR = 1;
      for (let i = 0; i < 4; i++) this.wheels[i].load += (this.wheels[i].staticLoad - this.wheels[i].load) * Math.min(1, dt * 8);
      this.steeringTorque *= Math.exp(-dt * 8);
    } else if (this.v < -.5 || this.reversing) {
      const aDrag = dragK * this.v * Math.abs(this.v) + Math.sign(this.v) * (0.2 + rollRes);
      if (this.reversing) a = (this.v > -7 ? -5.5 : 0) - aDrag + aSlope;
      else a = (this.throttle > .1 ? 14 : 6) * grip - aDrag;
      this.v += a * dt;
      if (!this.reversing && this.v > 0) this.v = 0;
      const yawK = this.v * Math.tan(delta) / L;
      this.yawRate += (yawK - this.yawRate) * Math.min(1, dt * 10);
      this.vLat *= Math.exp(-dt * 6 * grip);
      this.heading -= this.yawRate * dt;
      this.steeringTorque *= Math.exp(-dt * 12);
    } else {
      const h = dt * 0.5;
      const cd = Math.cos(delta), sd = Math.sin(delta);
      const wFL = this.wheels[0], wFR = this.wheels[1], wRL = this.wheels[2], wRR = this.wheels[3];

      for (let sub = 0; sub < 2; sub++) {
        const v = Math.max(0, this.v), vx = Math.max(v, 5);

        // Transferencia longitudinal (aceleración carga eje trasero; frenada carga delantero y hunde el morro)
        const dFzLon = clamp(this.axF * H / L, -4.4, 4.8);
        // en una curva peraltada la propia fuerza centrípeta aprieta el coche contra el asfalto
        const gz = (bk ? Math.max(g * .5, gN - (this.ayF + aBank) * bk) : g) + apoyoV;
        const FzfTotal = Math.max(0.2 * g, gz * B / L + down * aeroF - dFzLon);
        const FzrTotal = Math.max(0.2 * g, gz * A / L + down * (1 - aeroF) + dFzLon);

        // Transferencia lateral por eje según reparto de barras estabilizadoras (ayF > 0 → carga ruedas izquierdas FL/RL)
        const dFzLatTot = this.ayF * H / P.trackW;
        const dFzLatF = clamp(dFzLatTot * P.arbFront, -FzfTotal * 0.44, FzfTotal * 0.44);
        const dFzLatR = clamp(dFzLatTot * (1 - P.arbFront), -FzrTotal * 0.44, FzrTotal * 0.44);

        // Cargas normales reales en cada una de las 4 ruedas (+ pequeña variación dinámica por compresión de baches)
        wFL.load = Math.max(0.4, FzfTotal * 0.5 + dFzLatF + wFL.bump * 22);
        wFR.load = Math.max(0.4, FzfTotal * 0.5 - dFzLatF + wFR.bump * 22);
        wRL.load = Math.max(0.4, FzrTotal * 0.5 + dFzLatR + wRL.bump * 22);
        wRR.load = Math.max(0.4, FzrTotal * 0.5 - dFzLatR + wRR.bump * 22);

        // Capacidad de agarre individual por rueda (con sensibilidad a la carga y superficie de esa rueda)
        const Dfl = muBase * P.muFront * wFL.grip * apoyoRueda(wFL) * wFL.load * loadSens(wFL.load, wFL.staticLoad);
        const Dfr = muBase * P.muFront * wFR.grip * apoyoRueda(wFR) * wFR.load * loadSens(wFR.load, wFR.staticLoad);
        const Drl = muBase * P.muRear * wRL.grip * apoyoRueda(wRL) * wRL.load * loadSens(wRL.load, wRL.staticLoad);
        const Drr = muBase * P.muRear * wRR.grip * apoyoRueda(wRR) * wRR.load * loadSens(wRR.load, wRR.staticLoad);

        const Df = Dfl + Dfr;
        const Dr = Drl + Drr;

        // Ángulos de deriva por eje
        const af = Math.atan((this.vLat + this.yawRate * A) / vx) - delta;
        const ar = Math.atan((this.vLat - this.yawRate * B) / vx);
        let Fyf = -Df * tyre(af / P.alphaF);
        let Fyr = -Dr * tyre(ar / P.alphaR);

        // Fuerzas longitudinales (freno con transferencia de carga + tracción trasera en círculo de fricción)
        let Fxf = 0, Fxr = 0;
        if (v > 0.3) {
          const bF = brakeReq * P.brakeBias, bR = brakeReq * (1 - P.brakeBias) + engB;
          const availF = Math.sqrt(Math.max(0, Df * Df - Fyf * Fyf));
          const availR0 = Math.sqrt(Math.max(0, Dr * Dr - Fyr * Fyr));
          const uR = Math.max(Math.abs(Fyr) / Math.max(1e-6, Dr), Math.min(1, Math.abs(ar) / P.alphaR));
          const availTC = Dr * Math.sqrt(Math.max(0, 1 - uR * uR)) * 0.95;

          if (bF > 0) {
            if (bF <= availF) Fxf = -bF;
            else if (absOn) {
              // ABS con modulación progresiva (mantiene capacidad direccional en trail-braking)
              Fxf = -Math.max(availF * 0.97, Df * 0.38);
              absAct = true;
              Fyf *= 0.87;
            } else {
              // Bloqueo progresivo sin ABS
              const over = clamp((bF - availF) / Math.max(2, Df), 0, 1);
              Fxf = -Df * (P.muSlide + (1 - P.muSlide) * (1 - over) * 0.4);
              Fyf *= (0.24 + 0.45 * (1 - over));
              lockF = Math.max(lockF, 0.45 + 0.55 * over);
            }
          }

          let drive = aEng - bR;
          if (drive > 0) {
            if (tcOn && drive > availTC) {
              const lim = availTC;
              tcCut = Math.max(tcCut, 1 - lim / drive);
              drive = lim;
            }
            // sin control de tracción, apoyado en curva, la rueda interior pierde pie antes de agotar el eje entero
            const slipAt = tcOn || input.ai ? availR0 : availR0 * (1 - P.innerSpin * Math.min(1, Math.abs(Fyr) / Math.max(1e-5, Dr)));
            if (drive <= slipAt) Fxr = drive;
            else {
              // Patinaje progresivo → sobreviraje dosificable
              const u = Math.max(1.02, Math.hypot(drive, Fyr) / Math.max(1e-5, Dr) * Math.sqrt(availR0 / Math.max(1e-5, slipAt)));
              Fxr = drive / u * P.muSlide * 1.04;
              Fyr = Fyr / u * (P.muSlide + 0.04);
              spin = Math.max(spin, Math.min(1, u - 1));
            }
          } else if (drive < 0) {
            const bb = -drive;
            if (bb <= availR0) Fxr = drive;
            else if (absOn) { Fxr = -availR0 * 0.68; absAct = true; }
            else {
              const over = clamp((bb - availR0) / Math.max(2, Dr), 0, 1);
              Fxr = -Dr * P.muSlide;
              Fyr *= (0.25 + 0.4 * (1 - over));
              lockR = Math.max(lockR, 0.45 + 0.55 * over);
            }
          }
        } else {
          Fxr = Math.min(aEng, Dr * 0.98);
          if (this.brake > 0.05) this.v = Math.max(0, this.v - 8 * h);
        }

        // Arrastre aerodinámico + par asimétrico de superficie (piano/grava en un solo lado tira levemente del coche)
        // casi parado en grava o hierba con la pista mojada, la rodadura y el arrastre de las ruedas giradas no pueden comerse toda la tracción: si no, no salía nunca más
        const lento = v < 6 && rollRes > 0 && this.water > .05, aDrag = dragK * v * v + (v > 0.1 ? 0.2 + (lento ? Math.min(rollRes, Dr * (.45 + .55 * v / 6)) : rollRes) : 0);
        const ax = Fxf * cd - Fyf * sd * (lento ? v / 6 : 1) + Fxr - aDrag + aSlope;
        const ay = Fyf * cd + Fxf * sd + Fyr;

        // Amortiguación aerodinámica de guiñada a alta velocidad (estabilidad en rectas a 300+ km/h y curvas rápidas)
        const aeroYawDamp = -0.0095 * v * this.yawRate * this.statAero;
        // Par asimétrico por pisar piano/grava de un solo lado
        const surfYawPull = curbAsymDrag * clamp(v / 55, 0, 1) * 0.28;
        const yawAcc = (A * (Fyf * cd + Fxf * sd) - B * Fyr) / P.yawK2 + aeroYawDamp + surfYawPull;

        this.v += (ax + this.vLat * this.yawRate) * h;
        this.vLat += (ay + aBank - this.yawRate * v) * h;
        this.yawRate += yawAcc * h;
        // recuperación limpia de agarre al soltar volante tras un derrape (estabilidad de carcasa sin matar el sobreviraje con gas)
        if (v > 8 && Math.abs(this.steerInput) < 0.15 && Math.abs(this.vLat) > 0.4) {
          const recK = (1 - Math.abs(this.steerInput) / 0.15) * (1 - this.throttle * 0.55) * grip * 2.4;
          this.vLat *= Math.exp(-recK * h);
          this.yawRate *= Math.exp(-recK * 0.7 * h);
        }
        if (this.v < 0 && this.throttle < 0.1) this.v = 0;

        // Mezcla suave con cinemático a baja velocidad (sin deriva estando detenido)
        const w = clamp((v - 1.5) / 4, 0, 1);
        if (w < 1) {
          const rK = v * Math.tan(delta) / L;
          this.yawRate = rK + (this.yawRate - rK) * w;
          this.vLat = rK * B + (this.vLat - rK * B) * w;
        }

        this.heading -= this.yawRate * h;
        this.axF += (ax - this.axF) * Math.min(1, h * 15);
        this.ayF += (ay - this.ayF) * Math.min(1, h * 15);

        a = ax;
        slipF = Math.abs(af) / P.alphaF;
        slipR = Math.abs(ar) / P.alphaR;
        lastFyf = Fyf; lastAf = af; lastAr = ar; lastFxf = Fxf; lastFxr = Fxr;
      }

      this.vLat = clamp(this.vLat, -60, 60);
      this.yawRate = clamp(this.yawRate, -4, 4);

      // Par de autoalineación físico en el volante (rastro neumático cae al saturar el neumático delantero)
      const satDrop = 1 - 0.72 * clamp((slipF - 0.85) / 0.9, 0, 1);
      const pTrail = 0.048 * satDrop + 0.022; // rastro neumático + avance mecánico (m)
      const kerbKick = (kerbRightHit - kerbLeftHit) * 1.4 * clamp(sp0 / 35, 0, 1);
      const targetTorque = clamp(-lastFyf * pTrail * 7.2 + kerbKick, -16, 16);
      this.steeringTorque += (targetTorque - this.steeringTorque) * Math.min(1, dt * 22);
    }

    this.accel = a;
    this.lockF = lockF; this.lockR = lockR; this.tcCut = tcCut; this.absActive = absAct;
    this.latAcc = this.ayF;
    this.frontSlip = slipF;
    this.rearSlip = slipR;
    this.wheelSpin = Math.max(spin, this.throttle > .85 && sp0 < 20 && this.gear <= 2 ? tcCut * .6 : 0);
    this.driftIntensity = clamp((Math.abs(this.slipAngle) - 0.06) / 0.24, 0, 1) * clamp(speed / 16, 0, 1);
    this.slip = Math.min(1, Math.max(0, slipF - 0.95) * .75 + Math.max(0, slipR - 0.85) * 1.15 + spin * .8 + (lockF || lockR ? .7 : 0) + (looseSurf && speed > 15 ? .3 : 0));

    // ---------- neumáticos: temperatura, desgaste y agarre por rueda ----------
    TYRE_ST.scale = this.finished ? 0 : this.tyreScale; TYRE_ST.cap = this.tyreCap; TYRE_ST.trackT = wx ? wx.trackT : 38;
    if (this.tyreLive || this.tyreScale > 0 || wx) {
      const tg = stepTyres(this, dt, TYRE_ST);
      this.kGrip += (tg - this.kGrip) * Math.min(1, dt * 5);
      for (let i = 0; i < 4; i++) { const w = this.wheels[i], tw = this.tyre.w[i]; w.tg = D.wheelOff[i] ? .25 : tw.grip * (1 - D.susp[i] * .16); }
    }

    this._suspension(dt, Math.max(0, -lastFxf) * spPos, Math.max(0, -lastFxr) * spPos, slipF, slipR, lockF, lockR, spPos);

    // ---------- integrar posición ----------
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += (fx * this.v - fz * this.vLat) * dt;
    this.pos.z += (fz * this.v + fx * this.vLat) * dt;
    this.updateTrackPos();

    // ---------- muros (impulso con restitución) ----------
    this.wallHit = Math.max(0, this.wallHit - dt * 3);
    this.wallCooldown = Math.max(0, this.wallCooldown - dt);
    this.wallContact = Math.max(0, this.wallContact - dt);
    this.collideWalls(dt);
    this.wallAssist(dt);

    // ---------- perturbaciones de piano / superficie sobre guiñada y altura ----------
    const sp = Math.max(0, this.v);
    let avgBump = 0;
    for (let i = 0; i < 4; i++) avgBump += this.wheels[i].bump;
    avgBump *= 0.25;

    if (this.onKerb) {
      this.kerbPhase += dt * sp * 2.4;
      const kerbAsym = (kerbRightHit - kerbLeftHit) * 0.5;
      const k = Math.min(1, sp / 45) * (0.45 + 0.25 * kerbCount);
      this.yawRate += (Math.sin(this.kerbPhase * 0.41) * 1.05 + kerbAsym * 0.55) * k * dt;
      this.vLat += Math.sin(this.kerbPhase * 0.27 + 1.1) * 1.65 * k * dt;
    } else if (looseSurf) {
      this.kerbPhase += dt * sp * 1.4;
      this.yawRate += Math.sin(this.kerbPhase * 0.31) * 0.8 * Math.min(1, sp / 40) * dt;
    }

    this._chasis(dt, sp0);

    this.suspension = avgBump;
    // coche levantado por un golpe rueda contra rueda: vuelo corto y caída amortiguada (limitado)
    if (this.hop > 0 || this.hopVel > 0) {
      this.hopVel -= g * dt; this.hop += this.hopVel * dt;
      this.crashRoll = clamp(this.crashRoll + this.crashRollVel * dt, -.32, .32);
      this.crashPitch = clamp(this.hopVel * .02, -.08, .08);
      if (this.hop <= 0) {
        this.hop = 0; if (this.hopVel < -1.2) { this.events.push({ type: 'fondo', strength: Math.min(1.5, -this.hopVel * .5) }); this.heaveVel += this.hopVel * .06; }
        this.hopVel = this.hopVel < -2 ? -this.hopVel * .18 : 0;
      }
    }
    if (this.hop < .12) { const k = Math.exp(-dt * 7); this.crashRoll *= k; this.crashRollVel *= k; this.crashPitch *= k; }
    if (this.ghostT > 0) { this.ghostT -= dt; }
    this.pos.y = this.y + avgBump * 0.7 + this.hop;

    // ---------- límites de pista ----------
    this.checkTrackLimits(raceTime);

    this._lapAndGear(dt, raceTime, vLim);
    void lastAr;
  }

  // guiado por el carril de boxes (pit.js): misma contabilidad de vueltas, marchas y neumáticos que en pista
  stepPit(dt, raceTime, others) {
    this.pitCtl.drive(this, dt, others);
    this.boost *= 1 - Math.min(1, dt * 3); this.slipstream = 0; this.gapAhead = Infinity; this.carAhead = null; this.wake = 0;
    this.updateTrackPos();
    this.hop = (this.pitCtl?.jack || 0) * .085; this.pos.y = this.y + this.hop; this.hopVel = 0; this.pitch *= 1 - dt * 4;      // hop: coche sobre los gatos
    this.roll *= 1 - dt * 4; this.heave *= 1 - dt * 4; this.wallContact = 0;
    for (let i = 0; i < 4; i++) { const w = this.wheels[i]; w.comp *= 1 - dt * 6; w.load = w.staticLoad; w.lock = w.spin = w.slip = 0; w.onKerb = false; w.surface = 'asfalto'; w.brakeTemp *= 1 - dt * .3; }
    this._lapAndGear(dt, raceTime, this.P.vLimiter);
  }

  _lapAndGear(dt, raceTime, vLim) {
    const P = this.P, t = this.track, N = t.N;
    // ---------- vueltas ----------
    const frac = ((this.index - t.startIndex + N) % N) / N;
    if (frac > .4 && frac < .6) this.halfway = true;
    const lapNow = Math.floor((this.progress + 1e-3) / N) + 1;
    if (lapNow > this.lap && (this.halfway || this.lap === 0)) {
      if (this.lap >= 1) {
        const lt = raceTime - this.lapStart;
        const valid = !this.tl.lapInvalid;
        this.lapTimes.push(lt); this.lapValid.push(valid);
        // una vuelta con límites de pista excedidos no cuenta como mejor vuelta (ni en carrera ni en clasificación)
        if (valid && lt < this.bestLap) { this.bestLap = lt; this.events.push({ type: 'mejorVuelta', time: lt }); }
      }
      if (this.lap >= 1) this.tyre.laps++;
      this.lap = lapNow; this.lapStart = raceTime; this.halfway = false; this.tl.lapInvalid = false;
      this.events.push({ type: 'vuelta', lap: this.lap });
    }

    // ---------- marchas y rpm (8 velocidades, con histéresis) ----------
    const spd = Math.abs(this.v);
    let gear = this.gear;
    if (this.reversing) gear = 1;
    else {
      while (gear < P.gears.length - 1 && spd > P.gears[gear] * .965) gear++;
      while (gear > 1 && spd < P.gears[gear - 1] * .8) gear--;
    }
    if (gear !== this.gear) {
      this.events.push({ type: 'marcha', up: gear > this.gear });
      if (gear > this.gear) this.shiftCut = P.shiftT;
      this.gear = gear;
    }
    const ratio = spd / P.gears[gear];
    let targetRpm = Math.max(P.rpmIdle + this.throttle * 1800 * (spd < 3 ? 1 : 0), ratio * P.rpmMax) + this.wheelSpin * 2600;
    if (spd > vLim - 1 && this.throttle > .5) targetRpm += Math.sin(raceTime * 70) * 250;
    targetRpm = Math.min(P.rpmMax + 300, targetRpm);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 18);

    this.contactHit = Math.max(0, this.contactHit - dt * 3);
    this.contactT = Math.max(0, this.contactT - dt);
    if (this.contactCool > 0) this.contactCool -= dt;
  }

  // Límites de pista: el juicio (avisos, sanción de 0,5 s al 5.º aviso, salidas forzadas, recortes) vive en
  // modes/trackLimits.js y es común a todos los modos. Aquí solo se mide la geometría de la salida.
  checkTrackLimits(raceTime) {
    const P = this.P, t = this.track;
    const s = this.lat >= 0 ? 1 : -1;
    const kerb = s > 0 ? t.kerbR[this.index] : t.kerbL[this.index];
    const lim = (t.halfAt ? t.halfAt[this.index] : t.half) + (kerb ? (t.kerbW || 1.5) : 0.3);
    const tg = t.tan[this.index];
    const rel = wrapPi(this.heading - Math.atan2(tg.x, tg.z));
    const inner = P.halfWidth * Math.abs(Math.cos(rel)) + P.wheelBase * .5 * Math.abs(Math.sin(rel));
    const out = Math.abs(this.lat) - inner;
    const q = TL_IN; q.t = raceTime; q.out = out - lim; q.backIn = out < lim - .6; q.progressM = (this.progress + this.frac) * t.ds; q.v = Math.abs(this.v);
    q.curvSignLat = (t.curv ? t.curv[this.index] : 0) * s; q.contactRecent = this.contactT > 0;
    q.counting = raceTime > 0 && this.lap >= 1 && !this.finished; q.timed = !!this.timedSession;
    const ev = tlStep(this.tl, q, this.tlRules || TL_RULES);
    this.offLimits = this.tl.off;
    if (ev) {
      this.trackLimits = this.tl.incidents; this.penalty = +(this.tl.penalty + this.extraPenalty).toFixed(2);
      if (ev.kind !== 'fuera_de_juicio') this.events.push(ev);
    }
  }

  // Muros: contacto por las esquinas del coche (rectángulo orientado) contra la línea del muro, como sólido rígido plano:
  // impulso normal casi sin rebote (la energía se la quedan la barrera y el morro), rozamiento de Coulomb según el tipo
  // de barrera y par de giro por el brazo real del golpe. Rozando en paralelo, el coche se desliza y pierde velocidad.
  collideWalls(dt) {
    const P = this.P, t = this.track, N = t.N;
    const hl = P.length * .5, hw = P.halfWidth;
    if (Math.abs(this.lat) + hl + hw < Math.min(t.wallR[this.index], t.wallL[this.index])) return;
    const tg = t.tan[this.index], sd = t.side[this.index];
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const fs = fx * sd.x + fz * sd.z, ft = fx * tg.x + fz * tg.z;       // morro proyectado en lateral / avance
    const rs = -fz * sd.x + fx * sd.z, rt = -fz * tg.x + fx * tg.z;     // derecha del coche ídem
    let hits = 0, impact = 0, side = 0, vtMax = 0, hx = 0, hz = 0, kind = 0, over = 0;
    for (let c = 0; c < 4; c++) {
      const cz = c < 2 ? hl : -hl, cr = c & 1 ? hw : -hw;                // adelante (+) y derecha (+)
      const dLat = fs * cz + rs * cr, lat = this.lat + dLat;
      const s = lat >= 0 ? 1 : -1;
      const ii = (this.index + Math.round((ft * cz + rt * cr + this.frac * t.ds) / t.ds) + N) % N;
      const wall = s > 0 ? t.wallR[ii] : t.wallL[ii];
      const pen = Math.abs(lat) - wall + .06;
      if (pen <= 0) continue;
      const band = (s > 0 ? t.barrierR : t.barrierL)?.[ii] ?? 0;         // 1 espuma (TecPro) · 2 neumáticos · 0/3 rígido
      const nx = -sd.x * s, nz = -sd.z * s;                              // normal hacia la pista
      const rx = fx * cz - fz * cr, rz = fz * cz + fx * cr;
      const w = -this.yawRate;
      const vx = fx * this.v - fz * this.vLat + w * rz, vz = fz * this.v + fx * this.vLat - w * rx;
      const vn = vx * nx + vz * nz;
      if (pen > over) over = pen, side = s;
      if (vn < 0) {
        const e = band === 2 ? .10 : band === 1 ? .06 : .12, mu = band === 2 ? .75 : band === 1 ? .55 : t.urbano ? .28 : .34;
        const I = P.yawK2 * 1.15;
        const rn = rz * nx - rx * nz, kn = 1 + rn * rn / I;
        const jn = -(1 + (vn < -1.5 ? e : 0)) * vn / kn;
        const tx = -nz, tz = nx, vt = vx * tx + vz * tz, rtq = rz * tx - rx * tz, kt = 1 + rtq * rtq / I;
        const jt = clamp(-vt / kt, -mu * jn, mu * jn);
        const Jx = nx * jn + tx * jt, Jz = nz * jn + tz * jt;
        this.v += Jx * fx + Jz * fz; this.vLat += -Jx * fz + Jz * fx;
        this.yawRate = clamp(this.yawRate - (rz * Jx - rx * Jz) / I, -7, 7);
        if (-vn > impact) { impact = -vn; hx = -cr; hz = cz; kind = band; }
        vtMax = Math.max(vtMax, Math.abs(vt));
      }
      hits++;
    }
    if (!hits) return;
    // corrección de posición (suave, sin saltos)
    const corr = Math.min(over, .02 + over * .6);
    this.pos.x -= sd.x * side * corr; this.pos.z -= sd.z * side * corr; this.lat -= side * corr;
    this.barrierHit = kind === 2 ? 'neumaticos' : kind === 1 ? 'tecpro' : t.urbano ? 'metal' : 'hormigon';
    // barreras blandas: se tragan además parte de la velocidad de avance (el coche se hunde en ellas)
    if ((kind === 1 || kind === 2) && impact > 3) { const k = 1 - clamp(impact / (kind === 2 ? 45 : 60), 0, .4); this.v *= k; this.vLat *= k; }
    if (impact > 2 && this.wallCooldown <= 0) {
      this.wallHit = Math.min(1, impact / 18);
      this.events.push({ type: 'muro', strength: impact + vtMax * .05, side, barrier: this.barrierHit, dv: impact });
      this.wallCooldown = .35;
      applyImpact(this, impact, hx, hz, kind === 2 ? .45 : kind === 1 ? .55 : 1);
    }
    this.wallContact = .3;
    // roce sostenido: la llanta y el pontón arrastran contra el muro (frena de verdad y deja marca en el fondo)
    this.v *= 1 - dt * (vtMax > 12 ? .68 : .25);
    if (vtMax > 12 && !this.ghost && this.damageLevel && this.damageLevel !== 'off' && this.damage.floor < .4) this.damage.floor += dt * .12;
  }

  wallAssist(dt) {
    if (this.wallContact <= 0 || Math.abs(this.v) > 10) return;
    const tg = this.track.tan[this.index];
    const rel = wrapPi(this.heading - Math.atan2(tg.x, tg.z));
    if (Math.abs(rel) < .12 || Math.abs(rel) > 2.7) return;
    const rate = (this.throttle > .3 || this.reversing ? 1.7 : .8) * (1 - Math.abs(this.v) / 12);
    this.heading -= Math.sign(rel) * Math.min(Math.abs(rel), dt * rate);
  }
}

// Colisiones entre coches: rectángulos orientados (ejes separadores), punto de contacto real, masa con combustible e inercia
// de guiñada, restitución muy baja (el carbono se rompe y absorbe) y rozamiento. Rueda contra rueda (coches solapados en
// paralelo con diferencia de velocidad) puede engancharse y levantar un poco el coche de atrás. Sin asignaciones.
const OB = { pen: 0, nx: 0, nz: 0, px: 0, pz: 0 };
function sat(a, b) {
  const fax = Math.sin(a.heading), faz = Math.cos(a.heading), fbx = Math.sin(b.heading), fbz = Math.cos(b.heading);
  const hla = a.P.length * .5, hwa = a.P.halfWidth, hlb = b.P.length * .5, hwb = b.P.halfWidth;
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
  OB.pen = Infinity;
  for (let k = 0; k < 4; k++) {
    // ejes: morro y derecha de cada coche
    const ax = k === 0 ? fax : k === 1 ? -faz : k === 2 ? fbx : -fbz, az = k === 0 ? faz : k === 1 ? fax : k === 2 ? fbz : fbx;
    const d = dx * ax + dz * az;
    const ra = hla * Math.abs(fax * ax + faz * az) + hwa * Math.abs(-faz * ax + fax * az);
    const rb = hlb * Math.abs(fbx * ax + fbz * az) + hwb * Math.abs(-fbz * ax + fbx * az);
    const pen = ra + rb - Math.abs(d);
    if (pen <= 0) return false;
    if (pen < OB.pen) { OB.pen = pen; const s = d < 0 ? -1 : 1; OB.nx = ax * s; OB.nz = az * s; }
  }
  // punto de contacto: media ponderada de las esquinas de cada coche que están dentro del otro
  let sx = 0, sz = 0, sw = 0;
  for (let q = 0; q < 2; q++) {
    const c = q ? b : a, o = q ? a : b;
    const cfx = q ? fbx : fax, cfz = q ? fbz : faz, ofx = q ? fax : fbx, ofz = q ? faz : fbz;
    const hl = q ? hlb : hla, hw = q ? hwb : hwa, ohl = q ? hla : hlb, ohw = q ? hwa : hwb;
    for (let k = 0; k < 4; k++) {
      const u = k < 2 ? hl : -hl, w = k & 1 ? hw : -hw;
      const x = c.pos.x + cfx * u - cfz * w, z = c.pos.z + cfz * u + cfx * w;
      const ex = x - o.pos.x, ez = z - o.pos.z;
      const lf = ohl + .05 - Math.abs(ex * ofx + ez * ofz), lw = ohw + .05 - Math.abs(-ex * ofz + ez * ofx);
      if (lf > 0 && lw > 0) { const ww = Math.min(lf, lw); sx += x * ww; sz += z * ww; sw += ww; }
    }
  }
  if (sw > 0) { OB.px = sx / sw; OB.pz = sz / sw; } else { OB.px = (a.pos.x + b.pos.x) * .5; OB.pz = (a.pos.z + b.pos.z) * .5; }
  return true;
}
const canTouch = (c) => !c.ghost && c.ghostT <= 0 && !c.inPit;
export function resolveCarCollisions(cars) {
  const n = cars.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = cars[i], b = cars[j];
    const dx0 = b.pos.x - a.pos.x, dz0 = b.pos.z - a.pos.z;
    if (dx0 * dx0 + dz0 * dz0 > 34) continue;
    if (!canTouch(a) || !canTouch(b)) {
      // la protección temporal no puede acabarse con los coches uno dentro del otro: se alarga hasta que se separen
      if (a.ghostT > 0 && a.ghostT < .3 && !b.inPit && sat(a, b)) a.ghostT = .3;
      if (b.ghostT > 0 && b.ghostT < .3 && !a.inPit && sat(a, b)) b.ghostT = .3;
      continue;
    }
    if (Math.abs(b.pos.y - a.pos.y) > 1.6) continue;          // pasos a distinto nivel (Suzuka) y coches en el aire
    if (!sat(a, b)) continue;
    const { nx, nz, pen, px, pz } = OB;
    const ma = a.P.mass + a.fuel, mb = b.P.mass + b.fuel, Ia = ma * a.P.yawK2, Ib = mb * b.P.yawK2;
    const fax = Math.sin(a.heading), faz = Math.cos(a.heading), fbx = Math.sin(b.heading), fbz = Math.cos(b.heading);
    // separación repartida por masa, gradual para no dar tirones
    const corr = Math.min(pen, .015 + pen * .35), ka = mb / (ma + mb), kb = 1 - ka;
    a.pos.x -= nx * corr * ka; a.pos.z -= nz * corr * ka;
    b.pos.x += nx * corr * kb; b.pos.z += nz * corr * kb;
    const rax = px - a.pos.x, raz = pz - a.pos.z, rbx = px - b.pos.x, rbz = pz - b.pos.z;
    const wa = -a.yawRate, wb = -b.yawRate;
    const avx = fax * a.v - faz * a.vLat + wa * raz, avz = faz * a.v + fax * a.vLat - wa * rax;
    const bvx = fbx * b.v - fbz * b.vLat + wb * rbz, bvz = fbz * b.v + fbx * b.vLat - wb * rbx;
    const rvx = bvx - avx, rvz = bvz - avz;
    const vn = rvx * nx + rvz * nz;
    let strength = 0;
    if (vn < 0) {
      const tx = -nz, tz = nx, vt = rvx * tx + rvz * tz;
      const an = raz * nx - rax * nz, bn = rbz * nx - rbx * nz, at = raz * tx - rax * tz, bt = rbz * tx - rbx * tz;
      const kn = 1 / ma + 1 / mb + an * an / Ia + bn * bn / Ib, kt = 1 / ma + 1 / mb + at * at / Ia + bt * bt / Ib;
      const e = vn < -2 ? .1 : 0;
      const jn = -(1 + e) * vn / kn;
      // contacto lateral a la altura de las ruedas: goma contra goma, mucho más agarre que carrocería contra carrocería
      const lzA = rax * fax + raz * faz, lzB = rbx * fbx + rbz * fbz;
      const lateral = Math.abs(nx * -faz + nz * fax) > .7;
      const wheels = lateral && Math.abs(Math.abs(lzA) - 1.75) < .8 && Math.abs(Math.abs(lzB) - 1.75) < .8;
      const mu = vn > -.8 ? .15 : wheels ? .75 : .3;      // apoyados y casi parados: no se quedan enganchados
      const jt = clamp(-vt / kt, -mu * jn, mu * jn);
      const Jx = nx * jn + tx * jt, Jz = nz * jn + tz * jt;
      a.v -= (Jx * fax + Jz * faz) / ma; a.vLat -= (-Jx * faz + Jz * fax) / ma;
      b.v += (Jx * fbx + Jz * fbz) / mb; b.vLat += (-Jx * fbz + Jz * fbx) / mb;
      a.yawRate = clamp(a.yawRate + (raz * Jx - rax * Jz) / Ia, -7, 7);
      b.yawRate = clamp(b.yawRate - (rbz * Jx - rbx * Jz) / Ib, -7, 7);
      strength = -vn * 1.15;
      // rueda delantera trepando por una trasera (velocidades distintas): el que llega por detrás se levanta algo (tope ≈ 0,5 m)
      if (wheels && Math.abs(vt) > 7 && -vn > .8) {
        const c = a.v > b.v ? a : b, up = Math.min(2.6, Math.abs(vt) * .07 + -vn * .12);
        if (c.hop < .1 && c.hopVel < .5) { c.hopVel = up; const sd = c === a ? 1 : -1; c.crashRollVel = clamp(up * .55, 0, 1.4) * Math.sign((nx * -faz + nz * fax) * sd || 1); }
      }
      if (strength > 2.2 && (a.contactCool <= 0 || b.contactCool <= 0)) {
        const half = strength * .55;      // cada coche absorbe parte de la variación de velocidad
        applyImpact(a, half, -(rax * -faz + raz * fax), lzA, .9); applyImpact(b, half, -(rbx * -fbz + rbz * fbx), lzB, .9);
        a.contactCool = b.contactCool = .25;
      }
    }
    const was = a.contactHit > .05 || b.contactHit > .05;
    a.contactHit = Math.max(a.contactHit, Math.min(1, (strength + 1) / 12));
    b.contactHit = Math.max(b.contactHit, Math.min(1, (strength + 1) / 12));
    if (strength > .3) { const w = TL_RULES.contactWindow; a.contactT = w; b.contactT = w; }
    if (strength > 1.5 || (!was && strength > .3)) {
      const sideA = Math.sign(-nx * faz + nz * fax) || 1;
      const sideB = Math.sign(nx * fbz - nz * fbx) || -1;
      // «rear»: quién embiste (el punto de contacto está en su morro y en la mitad trasera del otro) → juicio de comisarios
      const la = rax * fax + raz * faz, lb = rbx * fbx + rbz * fbz;
      const hitter = la > 1.3 && lb < .9 ? a : lb > 1.3 && la < .9 ? b : null;   // tras el impulso las velocidades ya no dicen nada
      a.events.push({ type: 'contacto', strength: strength + 1, other: b, side: sideA, fault: hitter === a, dv: strength });
      b.events.push({ type: 'contacto', strength: strength + 1, other: a, side: sideB, fault: hitter === b, dv: strength });
    }
  }
}
