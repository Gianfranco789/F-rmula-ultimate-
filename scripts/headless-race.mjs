// Carrera completa en Node con los módulos reales del juego (física, IA, colisiones, dirección de carrera, boxes, clima).
import { headlessTrack } from './headless-track.mjs';
const { CarPhysics, resolveCarCollisions } = await import('../game/js/physics.js');
const { AIDriver } = await import('../game/js/ai.js');
const { createRaceSetup, RaceControl } = await import('../game/js/raceControl.js');
const { TEAMS, lapsForDistance } = await import('../game/js/tracks.js');
export { headlessTrack, CarPhysics, resolveCarCollisions, AIDriver, TEAMS };
export const DT = 1 / 120;
// carril de prueba (mismo contrato que track.pit) para circuitos que todavía no lo tengan
export function ensurePit(t) {
  if (t.pit) return t;
  const N = t.N, m = (x) => Math.round(x / t.ds), inI = (N - m(300)) % N, lat = t.half + 8;
  t.pit = { side: 1, inI, outI: m(260), boxI: Array.from({ length: 22 }, (_, k) => (N - m(200) + m(k * 16)) % N), lat, width: 4, limit: 22.2, fake: true };
  return t;
}
export async function makeRace(trackIdx, o = {}) {
  const track = typeof trackIdx === 'number' ? await headlessTrack(trackIdx) : trackIdx;
  if (o.pit) ensurePit(track); else if (o.pit === false) track.pit = null;
  const def = track.def, n = o.n ?? 22, laps = o.laps ?? 3, category = o.category || 'F1';
  const setup = createRaceSetup({ settings: o.settings || {}, track, def, laps, category, kind: o.kind || (category === 'F2' ? 'feature' : 'race'), fullLaps: o.fullLaps ?? lapsForDistance(def, 1), seed: o.seed ?? 3, nCars: n });
  const cars = [];
  for (let k = 0; k < n; k++) {
    const team = { ...TEAMS[k >> 1], cat: category }; if (category === 'F2') { team.potencia -= 7; team.aero -= 7; team.manejo -= 7; }
    const co = setup.carOpts(k, false), phys = new CarPhysics(track, team, co.phys);
    phys.placeOnGrid(track.grid[k]);
    cars.push({ team, phys, ai: new AIDriver(phys, o.skill ? o.skill(k) : .975 - k / n * .045, k), isPlayer: k === (o.player ?? n - 1), plan: co.plan, garage: false, grid: k });
  }
  const r = { cars, track, def, laps, time: 0, phase: 'race', player: cars.find(c => c.isPlayer), sorted: cars.slice(), log: [] };
  r.rc = new RaceControl(r, setup, { banner: (a, b) => r.log.push([r.time, 'BANNER', b, a]), toast: (a, b) => r.log.push([r.time, 'TOAST', a, b]), say: (a) => r.log.push([r.time, 'VOZ', a]) });
  r.on = o.on || null;
  return r;
}
export function stepRace(r) {
  const act = r.act && !r.rc.changed ? r.act : (r.rc.changed = false, r.act = r.cars.filter(c => !c.garage).map(c => c.phys));
  r.time += DT;
  for (const c of r.cars) { if (c.garage) continue; c.ai.vsc = !!r.vsc; const inp = r.input && r.input(c); c.phys.step(DT, inp || c.ai.control(DT, act, r.time), r.time, act); }
  resolveCarCollisions(act); r.rc.step(DT);
  for (const c of r.cars) { const ev = c.phys.events; if (!ev.length) continue; for (const e of ev) { r.rc.event(c, e); if (r.on) r.on(c, e, r); if (e.type === 'vuelta' && e.lap > r.laps && !c.phys.finished) { c.phys.finished = true; c.phys.finishTime = r.time; } } ev.length = 0; }
  if ((r.k = (r.k || 0) + 1) % 30 === 0) r.sorted = [...r.cars].sort((a, b) => (b.phys.progress + b.phys.frac) - (a.phys.progress + a.phys.frac));
}
export function runRace(r, maxT = 3600) { while (r.time < maxT && r.cars.some(c => !c.phys.finished && !c.dnf)) stepRace(r); return r; }

// ---------- pilotos modelo para medir el equilibrio ----------
// Sustituyen a la persona: mismo seguimiento de trazada que la IA, con los fallos (o la finura) puestos a propósito.
//  limpio: ritmo de piloto automático ordenado · excelente: exprime el coche, sin fallos ·
//  flojo: en más de la mitad de las curvas frena tarde, entra mal colocado, sale patinando o se come el piano
export class ModelDriver extends AIDriver {
  constructor(car, kind, seed = 5) { super(car, kind === 'excelente' ? .992 : .975, seed); this.kind = kind; this.errT = 4; this.human = true; }
  control(dt, cars, time) {
    this.mistakeTimer = 9;                        // sin los errores propios de la IA
    this.errT -= dt;
    if (this.kind === 'flojo' && this.errT < 0) {
      const r = this.rand();
      this.mistake = r < .4 ? { type: 'frenada', k: 1.1, t: 1.8 } : r < .7 ? { type: 'linea', off: (this.rand() < .5 ? -1 : 1) * 3, t: 2.2 } : { type: 'lento', k: .91, t: 1.8 };
      this.errT = 3.4 + this.rand() * 2.6;
    }
    const out = super.control(dt, cars, time), c = this.car;
    // como una persona: en las rectas también gasta el Boost de la batería (la IA no lo hace)
    if (!this.sinBoost && this.kind !== 'flojo' && !c.otArmed && out.throttle > .95 && out.brake < .05 && c.v > 40 && c.v < 88 && Math.abs(c.slip || 0) < .1 && c.overtakeEnergy > (c.overtakeActive ? .05 : .5)) out.otWant = true;
    return out;
  }
}
// carrera de 10 coches como la rápida del juego: jugador (su equipo) en la 8.ª plaza. Devuelve lo que pasó en pista.
export async function balanceRace(track, kind, diff, { laps = 5, seed = 3, slot = 7, teamIdx = 0, pit = false } = {}) {
  const { SKILL_RANGES } = await import('../game/js/modes/bridge.js'), [lo, hi] = SKILL_RANGES[diff], n = 10;
  const others = TEAMS.filter((_, i) => i !== teamIdx).slice(0, 9), order = [...others.slice(0, slot), TEAMS[teamIdx], ...others.slice(slot)];
  const setup = createRaceSetup({ settings: {}, track, def: track.def, laps, category: 'F1', kind: 'race', fullLaps: lapsForDistance(track.def, 1), seed, nCars: n });
  const cars = order.map((team, k) => { const co = setup.carOpts(k, k === slot), phys = new CarPhysics(track, team, co.phys); phys.placeOnGrid(track.grid[k]); const isPlayer = k === slot; return { team, phys, ai: isPlayer ? new ModelDriver(phys, kind, seed + 40) : new AIDriver(phys, hi - k / n * (hi - lo), k + seed * 13), isPlayer, plan: co.plan, garage: false, grid: k }; });
  const r = { cars, track, def: track.def, laps, time: 0, phase: 'race', player: cars[slot], sorted: cars.slice(), log: [] };
  r.rc = new RaceControl(r, setup, {});
  const me = r.player, S = { made: 0, lost: 0, madeL1: 0, lead: 0, attack: 0, near: 0, all: 0, retake: 0, hits: 0 }; let prev = null, k = 0;
  const pp = (c) => c.phys.progress + c.phys.frac; r.on = (c, e) => { if (e.type === 'contacto' && c.isPlayer) S.hits++; };
  const rel = new Map();
  while (r.time < 1500 && !me.phys.finished) {
    stepRace(r); if (++k % 12) continue;
    // adelantamiento: el orden entre dos coches cambia y se mantiene más de 6 m
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = cars[i], b = cars[j], d = (pp(a) - pp(b)) * track.ds, key = i * 20 + j, was = rel.get(key); const now = d > 6 ? 1 : d < -6 ? -1 : was || 0; if (was && now && now !== was && me.phys.lap >= 1) { S.all++; const win = now > 0 ? a : b, los = now > 0 ? b : a; if (win === me) { if (r.time < 25) S.madeL1++; else S.made++; } if (los === me) S.lost++; } rel.set(key, now); }
    const lead = !cars.some(c => c !== me && pp(c) > pp(me)); if (lead && me.phys.lap >= 1) { S.lead += .1; let g = Infinity; for (const c of cars) if (c !== me) g = Math.min(g, (pp(me) - pp(c)) * track.ds / Math.max(20, me.phys.v)); if (g < 1) S.near += .1; }
  }
  const tMe = r.time, sp = [...cars].sort((a, b) => pp(b) - pp(a)), pos = sp.indexOf(me) + 1; while (r.time < tMe + 90 && cars.some(c => !c.phys.finished)) stepRace(r);
  const ft = (c) => c.phys.finishTime || 9999, near = Math.min(...cars.filter(c => c !== me).map(c => Math.abs(ft(c) - ft(me)))), fin = [...cars].sort((a, b) => ft(a) - ft(b)), i = fin.indexOf(me);
  return { pos: i + 1, win: i === 0 ? ft(fin[1]) - ft(me) : null, toLead: ft(me) - ft(fin[0]), near, made: S.made, madeL1: S.madeL1, lost: S.lost, all: S.all, lead: S.lead, press: S.lead ? S.near / S.lead : 0, spread: ft(fin[9]) - ft(fin[0]), best: Math.min(...me.phys.lapTimes.slice(1)), avg: me.phys.lapTimes.slice(1).reduce((a, b) => a + b, 0) / Math.max(1, me.phys.lapTimes.length - 1), bestR: Math.min(...cars.filter(c => c !== me).flatMap(c => c.phys.lapTimes.slice(1))), pen: me.phys.penalty, hits: S.hits, wear: me.phys.tyre.wear, posT: pos };
}
