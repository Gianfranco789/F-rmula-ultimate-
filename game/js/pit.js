// FORMULA ULTIMATE — Boxes y estrategia (puro: sin THREE ni DOM).
// Contrato con el circuito: track.pit = { side, inI, outI, boxI:[22], lat, width, limit (m/s) }. Sin track.pit no hay paradas.
// La maniobra la lleva un guiado automático (limitador incluido) para todos: el jugador solo pide la parada
// (race.pitRequest = compuesto) y entra por el carril cuando pasa por la entrada.
import { COMPOUNDS, DRY, fitTyre, bestCompound, compoundGrip, wearGrip } from './tyres.js';
import { repairDamage } from './damage.js';
import { paradaExtra } from './reglajeF2.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const wrapPi = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export const hasPit = (t) => !!(t && t.pit && Array.isArray(t.pit.boxI) && t.pit.boxI.length && isFinite(t.pit.lat));
// F2: sin mantas térmicas (art. 10.4.2 e), la goma sale del box a la temperatura del asfalto
export const gomaFria = (wx) => (wx?.trackT ?? 38) + 6;
const fwdN = (a, b, N) => ((b - a) % N + N) % N;         // puntos desde a hasta b en sentido de marcha

// tiempo de parada: 2,0–3,5 s (F2: cuadrilla de seis, 2,8–4,5 s según el equipo); cambiar el morro añade ~5 s
// el alerón delantero sólo se cambia (y sólo entonces se repara) si el daño es serio: por un toque leve no compensan los 4,6 s
export const ALERON_MIN = .22;
export function stopTime(rnd, damage) { return 2.05 + rnd() * rnd() * 1.4 + (damage && damage.fw > ALERON_MIN ? 4.6 : 0); }

export class PitControl {
  // slot: puesto del coche (0..21) · compound: goma a montar · done(info): aviso al terminar
  constructor(phys, slot, compound, rnd, opts = {}) {
    this.t = phys.track; this.pit = this.t.pit; this.slot = slot % this.pit.boxI.length; this.compound = compound;
    this.phase = 'entrada'; this.timer = 0; this.stopFor = stopTime(rnd, phys.damage) + (phys.category === 'F2' ? paradaExtra(phys.team?.trabajo) : 0); this.aleron = phys.damage.fw > ALERON_MIN; this.opts = opts; this.human = !!opts.human; this.gas = 0; this.gasAntes = true; this.jack = 0; this.window = false; this.salida = null;
    // tiempo que trabaja la cuadrilla; en el coche del jugador queda un margen final para salir a tiempo con el acelerador
    this.work = this.stopFor - (this.human ? .34 : .06); if (this.human) this.stopFor += .4;      // el verde queda a la vista: si no se acelera, sale solo 0,7 s después
    this.lat0 = phys.lat; this.s0 = 0; this.stopped = 0; this.speeding = false; this.stats = { t0: 0, total: 0 };
  }
  // ¿toca tomar el control? distancia necesaria para llegar a la línea del limitador a la velocidad permitida
  static shouldTake(phys) {
    const t = phys.track, p = t.pit, d = fwdN(phys.index, p.inI, t.N) * t.ds;
    const lim = p.limit || 22.2, need = Math.max(35, (phys.v * phys.v - lim * lim) / (2 * 21) + 12);
    return d <= need && d < 420;
  }
  drive(phys, dt, others) {
    const t = this.t, p = this.pit, N = t.N, lim = p.limit || 22.2, sgn = Math.sign(p.lat) || 1;
    this.stats.total += dt;
    const pos = phys.index + phys.frac, box = p.boxI[this.slot];
    const laneLen = fwdN(p.inI, p.outI, N) * t.ds;
    const sIn = ((phys.index - p.inI + N * 1.5) % N - N / 2 + phys.frac) * t.ds;      // m desde la entrada (negativo antes)
    const sBox = fwdN(p.inI, box, N) * t.ds;
    let vT, latT, aMax = 9, bMax = 26;
    const edge = sgn * (t.half - 1.3), boxLat = isFinite(p.boxLat) ? p.boxLat : p.lat + sgn * Math.min(2.4, (p.width || 4) * .5);
    if (this.phase === 'entrada') {
      vT = Math.sqrt(lim * lim + 2 * 19 * Math.max(0, -sIn - 6)) * .995; vT = Math.min(vT, t.speed[(phys.index + 3) % N] * .96);
      if (sIn < -34) latT = this.lat0 + (edge - this.lat0) * smooth((this.s0 += phys.v * dt) / 70);
      else latT = edge + (p.lat - edge) * smooth((sIn + 34) / 57);      // en el carril antes de la nariz del muro
      if (sIn > 0) { vT = lim; if (phys.v > lim + 1.6 && !this.speeding) { this.speeding = true; phys.events.push({ type: 'pitVelocidad', v: phys.v }); } }
      if (sIn > 34) this.phase = 'carril';
    } else if (this.phase === 'carril') {
      const d = sBox - sIn;
      vT = Math.min(lim, Math.sqrt(2 * 8 * Math.max(0, d - .3))); bMax = 14;
      latT = p.lat + (boxLat - p.lat) * smooth(1 - (d - 4.6) / 11);          // entra tarde (el box vecino puede estar ocupado) pero llega derecho
      // el compañero todavía está en el box: se espera justo detrás
      if (others) for (const o of others) if (o !== phys && o.pitCtl && o.pitCtl.pit.boxI[o.pitCtl.slot] === box && (o.pitCtl.phase === 'parado' || o.pitCtl.phase === 'carril' && fwdN(phys.index, o.index, N) < N / 2 && o.index !== phys.index || o.pitCtl.phase === 'salida' && fwdN(box, o.index, N) * t.ds < 7)) { vT = Math.min(vT, Math.sqrt(2 * 8 * Math.max(0, d - 6.9))); if (d > 6.5) latT = p.lat + (boxLat - p.lat) * smooth(1 - (d - 7.5) / 9); }
      if (d < .6 || (d < 1.6 && phys.v < .8)) { this.phase = 'parado'; phys.v = 0; phys.events.push({ type: 'pitParada', compound: this.compound, time: this.stopFor }); }
    } else if (this.phase === 'parado') {
      vT = 0; latT = boxLat; phys.v = 0; this.stopped += dt; const st = this.stopped;
      this.jack = smooth(st / this.work / .06) * (1 - smooth((st - this.work * .84) / (this.work * .12)));
      if (!this.puesta && st > this.work * .5) { this.puesta = true; fitTyre(phys.tyre, this.compound, phys.category === 'F2' ? gomaFria(phys.weather) : COMPOUNDS[this.compound].opt - 14); }      // con las ruedas fuera
      this.salir(phys, st);
      if (this.stopped >= this.stopFor) {
        // salir solo si nadie pasa por el carril justo al lado
        let clear = true;
        if (others) for (const o of others) if (o !== phys && o.inPit && o.v > 3) { const d = fwdN(o.index, phys.index, N) * t.ds; if (d < 32 && d > 0) clear = false; else if (o.pitCtl && o.pitCtl.phase !== 'parado' && (N * t.ds - d) < 6.5) clear = false; }
        if (clear) {
          this.jack = 0; this.window = false; if (this.aleron) repairDamage(phys, { wing: true });
          phys.stops = (phys.stops || 0) + 1; (phys.usedTyres || (phys.usedTyres = new Set())).add(this.compound);
          this.phase = 'salida'; this.sLeave = sIn;
          phys.events.push({ type: 'pitSalida', compound: this.compound, time: this.stopped });
        }
      }
    } else {
      const left = laneLen - sIn;
      vT = left > 6 ? lim : phys.P.vmax * .8; aMax = left > 6 ? 8 : 12;
      vT = Math.min(vT, t.speed[(phys.index + 4) % N]);
      latT = boxLat + (p.lat - boxLat) * smooth((sIn - this.sLeave - .8) / 10);
      if (left < 34) latT = p.lat + (edge - p.lat) * smooth((34 - left) / 78);
      if (left < -48 || (left < 0 && Math.abs(phys.lat) < t.half - 1)) { this.finish(phys); return; }
    }
    // cola en el carril: no se alcanza al de delante
    if (others && this.phase !== 'parado') for (const o of others) {
      if (o === phys || !o.inPit) continue;
      const d = (fwdN(phys.index, o.index, N) + o.frac - phys.frac) * t.ds;
      if (d > 0 && d < 26 && Math.abs(o.lat - phys.lat) < 1.9) vT = Math.min(vT, Math.max(0, o.v + (d - 7.5) * 1.2));
    }
    const dv = clamp(vT - phys.v, -bMax * dt, aMax * dt);
    phys.v = Math.max(0, phys.v + dv);
    phys.throttle = dv > 0 && vT > 1 ? clamp(.25 + dv / dt / 12, 0, 1) : 0; phys.brake = dv < -.02 ? clamp(-dv / dt / 20, .1, 1) : this.phase === 'parado' ? 1 : 0;
    phys.accel = phys.axF = dv / dt; phys.ayF *= 1 - Math.min(1, dt * 5);
    // cinemática sobre el eje de la pista con desplazamiento lateral suave
    const i = phys.index, tg = t.tan[i], sd = t.side[i];
    const lv = clamp((latT - phys.lat) * 7, -5.4, 5.4) * clamp(phys.v / 4, 0, 1);
    const kc = 1 - clamp(phys.lat * t.curv[i], -.6, .6);
    phys.pos.x += tg.x * phys.v * dt + sd.x * lv * dt; phys.pos.z += tg.z * phys.v * dt + sd.z * lv * dt;
    void kc; void pos;
    const want = Math.atan2(tg.x * phys.v + sd.x * lv, tg.z * phys.v + sd.z * lv);
    if (phys.v > .5) phys.heading += wrapPi(want - phys.heading) * Math.min(1, dt * 7);
    phys.vLat = 0; phys.yawRate = 0; phys.steer = phys.steerInput = clamp(-lv * .05, -.4, .4); phys.steerVel = 0;
    phys.slip = phys.frontSlip = phys.rearSlip = phys.lockF = phys.lockR = phys.wheelSpin = 0; phys.driftIntensity = 0; phys.surface = 'asfalto'; phys.onKerb = false;
  }
  // Salida con el acelerador (opcional, sólo el jugador): pisarlo con el semáforo en verde adelanta la salida; antes de tiempo cuesta
  // un segundo; si no se toca, el coche sale solo. Mantenerlo pisado desde antes no cuenta: tiene que ser una pisada nueva.
  salir(phys, st) {
    if (!this.human) return;
    const g = this.gas > .3, press = g && !this.gasAntes; this.gasAntes = g; this.window = st >= this.work && this.salida !== 'mal';
    if (!press || this.salida || st < .35) return;
    if (this.window) { this.salida = 'bien'; this.stopFor = st; } else { this.salida = 'mal'; this.stopFor += 1; }
    phys.events.push({ type: 'pitGas', ok: this.salida === 'bien' });
  }
  finish(phys) { phys.inPit = false; phys.pitCtl = null; phys.pitDone = this.stats.total; phys.ghostT = .35; phys.events.push({ type: 'pitFin', total: this.stats.total }); }
}
export function enterPit(phys, slot, compound, rnd, opts = {}) {
  if (!hasPit(phys.track) || phys.pitCtl || phys.retired) return false;
  phys.pitCtl = new PitControl(phys, slot, compound, rnd, opts); phys.inPit = true; phys.overtakeActive = false; phys.drsOpen = phys.drsListo = false; phys.drsPase = 0; phys.aeroMode = 0;
  phys.events.push({ type: 'pitEntrada', compound });
  return true;
}
// segundos que cuesta una parada en este circuito respecto a seguir en pista
export function pitLoss(t, ritmo = 1) {      // ritmo: velocidad en pista respecto a la normal (con auto de seguridad la parada cuesta menos)
  if (!hasPit(t)) return Infinity;
  const p = t.pit, n = fwdN(p.inI, p.outI, t.N); let onTrack = 0;
  for (let k = 0; k < n; k++) onTrack += t.ds / Math.max(15, t.speed[(p.inI + k) % t.N]);
  return n * t.ds / (p.limit || 22.2) + 2.6 + 3.4 - onTrack / ritmo;
}

// ---------- estrategia ----------
// coste relativo de una tanda (s): compuesto, desgaste acumulado y caída final
function stintCost(comp, laps, km, scale, lapT) {
  const C = COMPOUNDS[comp]; let s = 0;
  for (let l = 0; l < laps; l++) { const w = Math.min(1, (l + .5) * km / C.life * scale * .95); s += lapT * .22 * (1.014 - C.grip * wearGrip(w)) * (w > .72 ? 1.5 : 1); }
  return s;
}
// opts: { laps, km, scale, lapT, loss, rule: { minStops, minDry }, canPit, rnd, secos } → { start, stops: [{ lap, compound }] }
export function planStrategy(o) {
  const r = o.rnd || Math.random, best = [], S = o.secos || DRY, l0 = o.rule?.desde || 1, l1 = o.rule?.dsq ? Math.max(l0, o.rule.hasta - 1) : o.laps - 1;      // con norma de F2 se deja una vuelta de reserva
  const maxStops = o.canPit ? (o.laps >= 12 ? 2 : o.laps >= 3 ? 1 : 0) : 0;
  const min = o.canPit ? Math.min(maxStops, Math.max(o.rule?.minStops || 0, (o.rule?.minDry || 1) - 1)) : 0;
  const tryPlan = (comps, cuts) => {
    if (o.canPit && o.rule && new Set(comps).size < (o.rule.minDry || 1) && maxStops > 0) return;
    let c = (comps.length - 1) * o.loss, from = 0;
    comps.forEach((k, i) => { const to = i < cuts.length ? cuts[i] : o.laps; c += stintCost(k, to - from, o.km, o.scale, o.lapT); from = to; });
    best.push({ c: c * (1 + r() * .05) + r() * (o.laps < 8 ? 2.6 : 1.5), comps, cuts });      // pequeñas diferencias de criterio entre equipos
  };
  if (min === 0) for (const a of S) tryPlan([a], []);
  if (maxStops >= 1) for (const a of S) for (const b of S) for (let l = Math.max(l0, Math.round(o.laps * .2)); l <= l1; l += Math.max(1, Math.round(o.laps / 14))) tryPlan([a, b], [l]);
  if (maxStops >= 2) for (const a of S) for (const b of S) for (const d of S) for (const f of [.28, .33, .38]) tryPlan([a, b, d], [Math.round(o.laps * f), Math.round(o.laps * (f + .34))]);
  best.sort((x, y) => x.c - y.c);
  const p = best[0] || { comps: ['medio'], cuts: [] };
  return { start: p.comps[0], stops: p.cuts.map((lap, i) => ({ lap, compound: p.comps[i + 1] })), cost: p.c };
}
// decisión en carrera (una vez por vuelta, antes de la entrada): devuelve el compuesto a montar o null
export function pitDecision(phys, plan, o) {
  // o: { lap (la que se está dando), laps, wet (agua en la trazada), rain, scale, km, loss, lapT, vsc, rule, rnd }
  const ty = phys.tyre, left = o.laps - o.lap;                           // vueltas que quedan tras esta
  const C = COMPOUNDS[ty.compound], S = o.secos || DRY, debe = o.rule?.dsq && !o.cumplida, cuenta = !o.nula;
  const dryPick = () => {
    const need = (o.rule?.minDry || 1) > 1 && phys.usedTyres && phys.usedTyres.size < 2 && !phys.wetUsed ? ty.compound : null;
    let b = S[S.length - 1], bc = Infinity;
    for (const k of S) { if (k === need) continue; const c = stintCost(k, Math.max(1, left), o.km, o.scale, o.lapT); if (c < bc) { bc = c; b = k; } }
    return b;
  };
  if (left < 1) return null;
  if (ty.w.some(w => w.punct)) return o.wet > .12 ? bestCompound(o.wet, 'medio') : dryPick();
  if (phys.damage.fw > .5 && left > 1) return o.wet > .12 ? bestCompound(o.wet, 'medio') : dryPick();
  // F2: últimas vueltas en las que la parada obligatoria cuenta → se para sí o sí
  if (debe && cuenta && o.lap >= o.rule.hasta - 1) return o.wet > .12 ? bestCompound(o.wet, 'medio') : dryPick();
  // clima: cambiar cuando la ganancia de las vueltas restantes paga la parada
  const now = compoundGrip(ty.compound, o.wet) * wearGrip(ty.wear), pick = bestCompound(o.wet, C.dry ? ty.compound : dryPick());
  if (pick !== ty.compound) {
    const gain = (compoundGrip(pick, o.wet) - now) / Math.max(.3, now) * .45 * o.lapT * left;
    if (gain > o.loss * (o.sc ? .5 : o.vsc ? .7 : 1.15)) return pick;
  }
  if (o.wet > .12) return ty.wear > .8 && left > 2 ? bestCompound(o.wet, 'medio') : null;
  const next = plan && plan.stops[(o.rule?.dsq ? phys.stopsOk : phys.stops) || 0];
  if (debe && !cuenta) return null;                                      // parar ahora no serviría para la norma
  if (next && (o.lap >= next.lap || (o.vsc && o.lap >= next.lap * (o.sc ? .4 : .6)))) return debe && phys.usedTyres.size < 2 && next.compound === ty.compound ? dryPick() : next.compound;
  // goma en el acantilado: parar solo si compensa
  if (ty.wear > .74 && left >= 2) { const stay = stintCost(ty.compound, left, o.km, o.scale, o.lapT) + o.lapT * .035 * left; if (stay > o.loss) return dryPick(); }
  return null;
}
