// FORMULA ULTIMATE — Dirección de carrera: reglaje de sesión (clima, neumáticos, combustible, daños), estrategia y paradas,
// comisarios (salida falsa, colisiones, exceso en boxes, banderas azules), coche de seguridad virtual y protección en
// modo sin contacto. Sin DOM: habla con la interfaz a través de `ui` (banner, toast, say), que puede faltar.
import { createWeather } from './weather.js';
import { climaSegunCircuito } from './lluvia.js';
import { wearScale, bestCompound, COMPOUNDS, DRY } from './tyres.js';
import { hasPit, enterPit, PitControl, pitLoss, planStrategy, pitDecision, gomaFria } from './pit.js';
import { secosF2, secoCercano } from './reglajeF2.js';
import { tyreRule, tyreRuleMet, paradaNula, RACE_PENALTIES, PIT_RULE_PENALTY } from './modes/rules.js';
import { FUEL_FULL } from './physics.js';
import { speedProfile } from './ai.js';
import { TEAMS } from './tracks.js';
import { Sucesos } from './sucesos.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mulberry = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const s1 = (v) => (Math.round(v * 10) / 10).toFixed(v % 1 ? 1 : 0).replace('.', ',');

// ajustes con valores por defecto seguros
export function simSettings(s = {}) {
  const pick = (v, list, d) => list.includes(v) ? v : d;
  return {
    collisions: pick(s.collisions, ['libre', 'realista', 'fantasma'], 'libre'),
    damage: pick(s.damage, ['off', 'reducido', 'completo'], 'reducido'),
    tyreWear: pick(s.tyreWear, ['off', 'x1', 'x3', 'real'], 'x3'),
    weather: pick(s.weather, ['auto', 'seco', 'nublado', 'lluvia', 'variable'], 'seco'),
    imprevistos: s.imprevistos === true || s.imprevistos === 'true',
    ghostLap: s.ghostLap !== false,
    startCompound: s.startCompound in COMPOUNDS ? s.startCompound : 'auto'
  };
}

export function createRaceSetup({ settings, track, def, laps, category = 'F1', kind = 'race', timed = false, timeTrial = false, fullLaps = 53, seed = 1, weather = null, nCars = 10 }) {
  const S = simSettings(settings), rnd = mulberry(seed * 977 + 5);
  const km = track.length / 1000, raceKm = laps * km, pct = timed || timeTrial ? 0 : laps / Math.max(1, fullLaps);
  let lapT = 0; for (let i = 0; i < track.N; i++) lapT += track.ds / Math.max(12, track.speed[i]);
  lapT *= category === 'F2' ? 1.17 : 1.02;
  let modo = weather || S.weather; if (modo === 'auto') modo = timeTrial ? 'seco' : climaSegunCircuito(def.id, seed);
  const wx = createWeather({ mode: modo, duration: timed ? 900 : timeTrial ? 1200 : laps * lapT, hora: def.hora }, seed);
  const free = timed || timeTrial;                       // vueltas rápidas: poca gasolina y goma sin desgaste relevante
  const scale = free ? (S.tyreWear === 'off' ? 0 : .5) : wearScale(S.tyreWear, raceKm);
  const pit = hasPit(track), wet0 = wx.wet > .12;
  const rule = tyreRule(category, kind, free ? 0 : pct, { wet: wet0, hasPit: pit, laps });
  const F2 = category === 'F2', secos = F2 ? secosF2(def.id) : DRY;      // F2: solo dos compuestos secos por evento
  // F2 sin mantas térmicas: en la parrilla queda algo del calor de la vuelta de formación; al salir del garaje, nada
  const tempIni = (c) => F2 && !timeTrial ? timed ? gomaFria(wx) : gomaFria(wx) + 16 : COMPOUNDS[c].opt - (free ? 6 : 16);
  // sin boxes la goma no puede pasar del límite en el que el coche sigue siendo conducible: la carrera siempre se acaba
  const cap = pit ? 1 : .7;
  const perM = FUEL_FULL / 305000 * (category === 'F2' ? 1.05 : 1);
  return {
    S, wx, scale, cap, pit, rule, lapT, km, raceKm, pct, laps, free, rnd, loss: pitLoss(track) + (F2 ? .9 : 0), secos, category, kind, seed,
    carOpts(k, isPlayer) {
      const plan = free || wet0 ? null : planStrategy({ laps, km, scale, lapT, loss: this.loss, rule, canPit: pit, rnd, secos });
      const compound = wet0 ? bestCompound(wx.wet, 'medio') : free ? secos[0] : isPlayer && S.startCompound && COMPOUNDS[S.startCompound] ? F2 ? secoCercano(secos, S.startCompound) : S.startCompound : plan.start;
      return { plan, phys: { category, compound, tyreTemp: tempIni(compound), tyreScale: scale, tyreCap: cap, tyreLive: true, weather: wx, damageLevel: S.damage,
        fuel: free ? 5 : Math.min(FUEL_FULL + 5, raceKm * 1000 * perM * 1.03 + 1.5), fuelPerM: perM, seed: seed * 31 + k + 1 } };
    }
  };
}

export class RaceControl {
  constructor(race, setup, ui = {}) {
    this.r = race; this.setup = setup; this.ui = ui; this.t = 0; this.tick = 0; this.enabled = true;
    race.weather = setup.wx; race.pitRequest = null; race.vsc = null; race.tyreRule = setup.rule; race.simSettings = setup.S;
    this.vscCool = 0; this.jump = { armed: false, done: false };
    this.prof = null; this.profT = 9;
    this.suc = race.suc = setup.S.imprevistos && !setup.free ? new Sucesos(race, setup, ui, this) : null;
    for (const c of race.cars) {
      const p = c.phys;
      if (!p.usedTyres) p.usedTyres = new Set([p.tyre.compound]);
      p.wetUsed = !COMPOUNDS[p.tyre.compound].dry;
      p.stopsOk = 0; p.paradaNula = null;      // F2: paradas que cuentan como obligatorias
      p.ghost = setup.S.collisions === 'fantasma';
      c.penLog = []; c.pitLapAsked = -1;
    }
  }
  canPit() { return this.setup.pit && !this.setup.free && this.enabled; }
  penalize(c, sec, reason, label) {
    const p = c.phys; if (p.finished || c.dnf) return;
    p.extraPenalty = +(p.extraPenalty + sec).toFixed(2); p.penalty = +(p.tl.penalty + p.extraPenalty).toFixed(2);
    c.penLog.push({ sec, reason, t: this.r.time });
    if (c.isPlayer && this.ui.banner) this.ui.banner(`${label} · +${s1(sec)} s`, 'SANCIÓN', 'pen');
  }
  // semáforo: pisar el gas con las cinco luces encendidas es salida falsa (con 0,12 s de tolerancia; mantenerlo pisado
  // desde antes solo revoluciona el motor, como con el embrague)
  lights(throttle, allOn, toGo) {
    const j = this.jump; const down = throttle > .6;
    if (allOn && !j.done && j.prev === false && down && toGo > .12) { j.done = true; this.penalize(this.r.player, RACE_PENALTIES.salidaFalsa, 'salidaFalsa', 'SALIDA FALSA'); }
    j.prev = down;
  }
  // una vez por paso de física (reparte el trabajo: casi todo va a 10 Hz)
  step(dt) {
    const r = this.r; if (!this.enabled) return;
    this.setup.wx.step(dt, r.cars.length); this.suc?.paso(dt);
    if (++this.tick % 12) return;
    const d = dt * 12; this.t += d;
    this.suc?.tick(d); if (!r.timed) this.pits();
    this.protect(d);
    for (const c of r.cars) { c.phys.otNeutral = !!r.vsc; if (c.ai) c.ai.push = c.phys.lap >= this.setup.laps; }   // neutralización: sin Overtake (B7.2.2 c)
    if (!r.timed && !r.timeTrial) { this.vsc(d); this.blue(d); this.ruleNotice(); }
  }
  pits() {
    if (!this.canPit()) { if (this.r.pitRequest) { this.r.pitRequest = null; } return; }
    const r = this.r, t = r.track, S = this.setup;
    for (let k = 0; k < r.cars.length; k++) {
      const c = r.cars[k], p = c.phys;
      if (c.remote || c.garage || p.finished || p.retired || p.inPit || p.lap < 1) continue;
      const human = c.isPlayer && !c.ai;
      if (human) {
        // entrada manual en el carril sin haberla pedido: también se para, con la goma recomendada
        const pp = t.pit, inLane = Math.abs(p.lat - pp.lat) < (pp.width || 4) * .5 + .4 && ((p.index - pp.inI + t.N) % t.N) < 40 && Math.abs(p.lat) > t.half + 1;
        let want = r.pitRequest || (inLane ? this.recommend(c) : null); if (want && COMPOUNDS[want]?.dry && !S.secos.includes(want)) want = r.pitRequest ? r.pitRequest = this.recommend(c) : this.recommend(c);
        if (r.pitRequest && !this.ruleOk(c)) { const n = this.nula(p), key = p.lap + n; if (n && this.nulaKey !== key) { this.nulaKey = key; this.ui.toast?.('Esta parada no cuenta', this.motivo(n), '#F5C518'); } }
        if (want && COMPOUNDS[want] && p.v > 5 && (inLane || PitControl.shouldTake(p))) { enterPit(p, this.slot(k), want, S.rnd, { human: true }); r.pitRequest = null; }
        continue;
      }
      if (c.pitWant == null) {
        // la decisión se toma una vez por vuelta, poco antes de la entrada
        const dIn = ((t.pit.inI - p.index + t.N) % t.N) * t.ds;
        if (dIn < 700 && dIn > 180 && c.pitLapAsked !== p.lap) { c.pitLapAsked = p.lap; c.pitWant = this.decide(c) || null; }
      }
      if (c.pitWant && PitControl.shouldTake(p)) { enterPit(p, this.slot(k), c.pitWant, S.rnd); c.pitWant = null; }
    }
  }
  // cada escudería para delante de su garaje (dos plazas de boxI por garaje, en el orden de TEAMS); las que no tienen garaje propio usan uno libre
  slot(k) {
    if (!this.slots) {
      const cars = this.r.cars, ids = [...new Set(cars.map(c => c.team.id))], free = [], g = {}, n = Math.floor(this.r.track.pit.boxI.length / 2);
      if (this.r.track.pit.fake) this.slots = cars.map((_, i) => i);
      else {
        for (let i = 0; i < n; i++) free.push(i); for (const id of ids) { const i = TEAMS.findIndex(t => t.id === id); if (i >= 0 && i < n) { g[id] = i; free.splice(free.indexOf(i), 1); } }
        for (const id of ids) if (g[id] == null) g[id] = free.length ? free.shift() : 0; const seen = {}; this.slots = cars.map(c => g[c.team.id] * 2 + ((seen[c.team.id] = (seen[c.team.id] || 0) + 1) - 1) % 2);
      }
    }
    return this.slots[k];
  }
  lineWater() { const w = this.setup.wx; return w.wet * (1 - w.dryLine * .92); }
  decide(c) {
    const S = this.setup, p = c.phys;
    return pitDecision(p, c.plan, { lap: p.lap, laps: S.laps, wet: this.lineWater(), rain: S.wx.rain, scale: S.scale, km: S.km, loss: S.loss, lapT: S.lapT, vsc: !!this.r.vsc, sc: !!this.r.vsc?.sc, rule: S.rule, rnd: S.rnd, secos: S.secos, cumplida: this.ruleOk(c), nula: this.nula(p) });
  }
  nula(p) { return paradaNula(this.setup.rule, p.lap, !!this.r.vsc && !this.r.vsc.sc); }
  motivo(n) { const R = this.setup.rule; return n === 'pronto' ? `La obligatoria vale desde la vuelta ${R.desde}` : n === 'vsc' ? 'Con coche de seguridad virtual no vale como obligatoria' : 'En la última vuelta ya no vale'; }
  // goma aconsejada para el jugador (la interfaz puede usarla como opción por defecto)
  recommend(c = this.r.player) {
    const wet = this.lineWater(); if (wet > .11) return bestCompound(wet, 'medio');
    const S = this.setup, left = Math.max(1, S.laps - c.phys.lap), used = c.phys.usedTyres, km = left * S.km * Math.max(1, S.scale);
    const order = (km < 60 ? ['blando', 'medio', 'duro'] : km < 110 ? ['medio', 'duro', 'blando'] : ['duro', 'medio', 'blando']).filter(k => S.secos.includes(k));
    return (S.rule.minDry > 1 && used.size < 2 && order.find(k => !used.has(k))) || order[0];
  }
  ruleOk(c) {
    const p = c.phys; let dry = 0; for (const k of p.usedTyres) if (COMPOUNDS[k].dry) dry++;
    return tyreRuleMet(this.setup.rule, { stops: (this.setup.rule.dsq ? p.stopsOk : p.stops) || 0, dryUsed: dry, wetUsed: p.wetUsed });
  }
  ruleNotice() {
    const r = this.r, p = r.player.phys, S = this.setup;
    if (!this.canPit() || this.ruleOk(r.player) || p.finished || r.phase !== 'race') return;
    const left = S.laps - p.lap, R = S.rule;
    if (R.dsq) { this.avisoF2(p, R, left); return; }
    if (left <= Math.max(1, Math.round(S.laps * .3)) && this.noticeLap !== p.lap && left >= 0) {
      this.noticeLap = p.lap;
      this.ui.toast?.('Parada obligatoria pendiente', S.rule.minDry > 1 ? 'Hay que usar dos compuestos secos · tecla P' : 'Una parada antes del final · tecla P', '#FFD400');
    }
  }
  // F2: qué exige la norma al salir, cuándo empieza a contar la parada y último aviso antes de la descalificación
  avisoF2(p, R, left) {
    const di = (k, t, s, c) => { if (this.f2Dicho?.[k]) return; (this.f2Dicho ||= {})[k] = true; this.ui.toast?.(t, s, c); }, S = this.setup, dos = S.secos.join(' y ');
    if (this.r.time > 9 && p.lap >= 1 && !S.wx.wet) di('ini', 'Una parada obligatoria', `Gomas ${dos}: hay que usar las dos · cuenta desde la vuelta ${R.desde}`, '#F3F2EE');
    if (p.lap === R.desde && R.desde > 1) di('abre', 'Ya cuenta la parada', `Vueltas ${R.desde} a ${R.hasta} para hacer la obligatoria`, '#36c26a');
    if (p.lap === R.hasta) di('fin', 'Última vuelta para parar', 'Sin la parada obligatoria hay descalificación', '#E10A1E');
    else if (left <= Math.max(2, Math.round(S.laps * .3)) && p.lap >= R.desde) di('pend', 'Parada obligatoria pendiente', (p.stopsOk || 0) < 1 ? `Hasta la vuelta ${R.hasta}` : `Falta usar los dos compuestos: ${dos}`, '#FFD400');
  }
  // al cruzar la meta sin cumplir la norma de neumáticos
  onFinish(c) { if (this.setup.rule.dsq) { if (!c.dnf && !this.ruleOk(c)) this.descalificar(c); return; } if (this.setup.pit && !c.dnf && !this.ruleOk(c)) { const p = c.phys; p.extraPenalty += PIT_RULE_PENALTY; p.penalty = +(p.tl.penalty + p.extraPenalty).toFixed(2); c.penLog.push({ sec: PIT_RULE_PENALTY, reason: 'neumaticos', t: this.r.time }); if (c.isPlayer) this.ui.banner?.(`PARADA NO REALIZADA · +${PIT_RULE_PENALTY} s`, 'SANCIÓN', 'pen'); } }

  descalificar(c) {
    const sinParar = (c.phys.stopsOk || 0) < 1; c.dsq = true; c.penLog.push({ sec: 0, reason: 'descalificado', t: this.r.time });
    if (c.isPlayer) this.ui.banner?.(sinParar ? 'DESCALIFICADO · SIN PARADA OBLIGATORIA' : 'DESCALIFICADO · FALTÓ UN COMPUESTO', 'SANCIÓN', 'pen');
  }

  // eventos de la física que interesan a dirección de carrera. Devuelve true si ya los ha tratado.
  event(c, e) {
    const r = this.r, p = c.phys;
    this.suc?.evento(c, e);
    if (c.remote) return e.type !== 'contacto' && e.type !== 'fondo';      // coche de otro jugador: sus sanciones, paradas y daños los lleva él
    if (e.type === 'contacto' && e.fault && this.setup.S.collisions === 'realista' && !r.timed && !r.timeTrial && this.enabled && (r.phase === 'race' || !c.isPlayer)) {
      // alcance por detrás: tolerante en la primera vuelta y con toques leves
      const lim = p.lap <= 1 ? 13 : 8.5;
      if (e.dv > lim && r.time - (c.lastBlame ?? -99) > 12) {
        c.lastBlame = r.time;
        const grave = e.dv > 15 || e.other.retired;
        this.penalize(c, grave ? RACE_PENALTIES.colisionGrave : RACE_PENALTIES.colision, 'colision', 'CAUSAR UNA COLISIÓN');
      }
      return false;
    }
    if (e.type === 'pitVelocidad') { this.penalize(c, RACE_PENALTIES.velocidadBoxes, 'velocidadBoxes', 'EXCESO DE VELOCIDAD EN BOXES'); return true; }
    if (e.type === 'pitEntrada') { p.paradaNula = this.nula(p); if (c.isPlayer) this.ui.toast?.('Boxes, boxes', `Goma ${COMPOUNDS[e.compound].id} · limitador activado`, COMPOUNDS[e.compound].color); return true; }
    if (e.type === 'pitGas') { if (c.isPlayer) e.ok ? this.ui.toast?.('Salida perfecta', 'Saliste con la luz verde', '#36c26a') : this.ui.toast?.('Muy pronto', 'Un segundo más en el box', '#E10A1E'); return true; }
    if (e.type === 'pitSalida') { const n = p.paradaNula; if (!n) p.stopsOk = (p.stopsOk || 0) + 1; p.paradaNula = null; p.wetUsed = p.wetUsed || !COMPOUNDS[e.compound].dry; if (c.isPlayer) this.ui.toast?.(`Parada ${s1(e.time)} s`, `Sales con ${COMPOUNDS[e.compound].id}${n ? ' · no cuenta como obligatoria' : this.setup.category === 'F2' ? ' · goma fría, cuidado' : ''}`, COMPOUNDS[e.compound].color); return true; }
    if (e.type === 'pinchazo') { if (c.isPlayer) this.ui.toast?.('Pinchazo', this.canPit() ? 'Vuelve despacio a boxes · tecla P' : 'Levanta el pie', '#E10A1E'); return true; }
    if (e.type === 'dano') {
      if (c.isPlayer && r.time - (this.dmgT ?? -9) > 1.5) {
        this.dmgT = r.time;
        const n = { fw: 'alerón delantero', rw: 'alerón trasero', floor: 'fondo plano', susp: 'suspensión', rueda: 'rueda perdida' }[e.part];
        const fxx = { fw: 'Menos giro delantero', rw: 'Menos carga: cuidado al frenar', floor: 'Menos carga en curva rápida', susp: 'El coche tira hacia un lado', rueda: '' }[e.part];
        this.ui.toast?.(`Daños: ${n}`, fxx, '#F5C518');
      }
      return false;
    }
    if (e.type === 'abandono') { c.dnf = true; c.retireT = r.time; this.ui.say?.(`${c.team.piloto} se queda fuera de carrera.`, 1); if (c.isPlayer) this.ui.retire?.(e.reason); return true; }
    if (e.type === 'vuelta' && !r.timed && e.lap > r.laps && !c.dnf) this.onFinish(c);
    return false;
  }

  // coche de seguridad virtual: un coche abandonado en zona peligrosa neutraliza la carrera hasta que se retira
  vsc(d) {
    const r = this.r, half = r.track.half;
    let danger = null, parado = false;
    for (const c of r.cars) if (c.dnf && c.phys.retired && !c.garage) {
      const still = Math.abs(c.phys.v) < 4; c.stillT = still ? (c.stillT || 0) + d : 0;
      if (still) parado = true;
      if (c.stillT > 1.5 && Math.abs(c.phys.lat) < (r.track.halfAt?.[c.phys.index] ?? half) + 4) danger = c;
      // lejos de la pista: se retira tras la barrera sin neutralizar
      else if (c.stillT > 10 && !c.isPlayer) this.remove(c);
    }
    // F2: con un coche parado hay amarilla y la detección de DRS queda desactivada para todos
    for (const c of r.cars) c.phys.drsBloq = parado || !!r.vsc;
    this.vscCool = Math.max(0, this.vscCool - d);
    if (r.vsc?.sc) { const c = r.vsc.car; if (c && !c.isPlayer && !c.garage && r.vsc.t > 16) this.remove(c); if (danger && danger !== c && danger.stillT > 10 && !danger.isPlayer) this.remove(danger); }
    else if (!r.vsc && danger && this.vscCool <= 0 && r.phase === 'race' && this.suc?.porCoche(danger)) { /* sale el auto de seguridad de verdad */ }
    else if (!r.vsc && danger && this.vscCool <= 0 && r.phase === 'race' && r.sorted?.[0] && r.sorted[0].phys.lap < r.laps + 1) {
      r.vsc = { t: 0, dur: 13 + this.setup.rnd() * 9, over: 0, car: danger, k: .62, ending: 0 };
      this.ui.banner?.('REDUCE · NO ADELANTES', 'COCHE DE SEGURIDAD VIRTUAL', 'warn');
      this.ui.say?.('Coche de seguridad virtual. Todos reducen el ritmo.', 1);
    } else if (!r.vsc && danger && !danger.isPlayer && danger.stillT > 12) this.remove(danger);
    const v = r.vsc; if (!v) return;
    v.t += d;
    // velocidad máxima del jugador en cada punto (la IA la aplica sola)
    const p = r.player.phys; this.profT += d;
    if (!this.prof || this.profT > 4) { this.profT = 0; this.prof = speedProfile(p, .93, .8, this.prof); }
    v.limit = v.sc ? Math.max(8, Math.min(this.prof[(p.index + 3) % r.track.N] * v.k, 66, this.suc.tope(r.player)) + 3) : Math.min(this.prof[(p.index + 3) % r.track.N] * v.k, 54) + 4;
    if (v.sc) { this.orden(v, d); return; }
    if (r.phase === 'race' && !r.player.ai && v.t > 5 && !p.inPit) {
      v.over = Math.max(0, v.over + (p.v > v.limit ? d : -d * .7));
      if (v.over > 1.5 && !v.warned) { v.warned = true; this.ui.toast?.('Demasiado rápido bajo neutralización', `Máximo ${Math.round(v.limit * 3.6)} km/h aquí`, '#F5C518'); }
      if (v.over > 5) { v.over = 0; v.warned = false; this.penalize(r.player, RACE_PENALTIES.vsc, 'vsc', 'RITMO EXCESIVO CON NEUTRALIZACIÓN'); }
    }
    if (v.t > v.dur) {
      if (v.car && !v.car.isPlayer) this.remove(v.car);
      r.vsc = null; this.vscCool = 8;
      this.ui.banner?.('PISTA LIBRE', 'FIN DE LA NEUTRALIZACIÓN', 'warn');
    }
  }
  // con el auto de seguridad en pista nadie adelanta: aviso, y si no se devuelve el puesto, sanción
  orden(v, d) {
    const r = this.r, me = r.player, p = me.phys; if (me.ai || r.phase !== 'race') return; const s = p.progress + p.frac;
    const delante = r.cars.filter(c => c !== me && !c.garage && !c.phys.retired && !c.phys.inPit && !c.averia && c.phys.progress + c.phys.frac > s).map(c => r.cars.indexOf(c));
    if (p.inPit || !v.orden || v.t < 6) { v.orden = delante; v.mal = 0; return; }
    const pase = v.orden.filter(k => { const c = r.cars[k]; return !delante.includes(k) && !c.garage && !c.phys.retired && !c.phys.inPit && !c.averia; }); for (const k of delante) if (!v.orden.includes(k)) v.orden.push(k);
    v.orden = v.orden.filter(k => delante.includes(k) || pase.includes(k)); v.mal = pase.length ? (v.mal || 0) + d : 0;
    if (v.mal > .6 && !v.avisado) { v.avisado = true; this.ui.toast?.('No se puede adelantar', `Devolvé el puesto a ${r.cars[pase[0]].team.abrev}`, '#F5C518'); }
    if (v.mal > 9) { v.orden = delante; v.mal = 0; v.avisado = false; this.penalize(me, RACE_PENALTIES.vsc, 'vsc', 'ADELANTAR CON AUTO DE SEGURIDAD'); }
  }
  remove(c) { c.garage = true; c.phys.v = 0; if (c.model?.root) c.model.root.visible = false; this.changed = true; }

  // banderas azules: la IA se aparta sola (ai.js); el jugador que retiene a un líder que le dobla acaba sancionado
  blue(d) {
    const r = this.r, me = r.player.phys, N = r.track.N; let held = false;
    if (r.phase !== 'race' || r.player.ai || me.inPit) { this.blueT = 0; return; }
    for (const c of r.cars) {
      if (c.isPlayer || c.garage || c.phys.inPit || c.phys.finished) continue;
      const lead = c.phys.progress - me.progress; if (lead < N * .6) continue;
      const back = (N - (((lead % N) + N) % N)) % N * r.track.ds;     // m que lleva detrás
      if (back > 0 && back < Math.max(14, me.v * .7)) held = true;
    }
    this.blueT = held ? (this.blueT || 0) + d : Math.max(0, (this.blueT || 0) - d * .5);
    if (this.blueT > 9 && !this.blueWarn) { this.blueWarn = true; this.ui.toast?.('Bandera azul', 'Deja pasar al líder o habrá sanción', '#2C6FD6'); }
    if (this.blueT > 17) { this.blueT = 0; this.blueWarn = false; this.penalize(r.player, RACE_PENALTIES.banderaAzul, 'banderaAzul', 'IGNORAR BANDERA AZUL'); }
  }

  // modo sin contacto: además de no chocar nunca, los coches parados, doblados o recién reaparecidos quedan marcados
  // unos segundos para que la IA los atraviese en vez de esperarlos detrás
  protect(d) {
    const r = this.r; if (this.setup.S.collisions !== 'fantasma') return;
    for (const c of r.cars) {
      const p = c.phys; if (c.garage || p.inPit) continue;
      c.slowT = r.phase !== 'lights' && r.time > 3 && Math.abs(p.v) < 4 ? (c.slowT || 0) + d : 0;
      const lapped = r.sorted && !r.timed && r.sorted[0] && r.sorted[0].phys.progress - p.progress > r.track.N * .9;
      if (c.slowT > .8 || lapped) p.ghostT = Math.max(p.ghostT, 2.5);
    }
  }
  // reaparición (tecla R): 3 s sin contacto en cualquier modo
  respawned(p) { p.ghostT = 3; p.spinning = false; p.hop = 0; p.hopVel = 0; p.crashRoll = 0; }
}
