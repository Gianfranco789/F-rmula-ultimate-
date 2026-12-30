// FORMULA ULTIMATE — Sucesos de carrera (puro: sin THREE ni DOM): auto de seguridad en pista, fallas mecánicas, choques de rivales,
// radio con decisiones del equipo y balance de esas decisiones al terminar.
// Las probabilidades salen de resultados reales (f1db y TracingInsights/RaceData, 2014-2026): falla mecánica por carrera 3,7 % en los tres
// mejores equipos, 6 % en el medio y 8,6 % atrás; abandono por choque 6 %; auto de seguridad en cada circuito según SC_REAL.
import { COMPOUNDS, compoundGrip, wearGrip, bestCompound } from './tyres.js';
import { pitLoss } from './pit.js';
import { refreshDamage } from './damage.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, n1 = (v) => Math.abs(v).toFixed(1).replace('.', ',');
const mulberry = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// [grandes premios con auto de seguridad, grandes premios contados]
export const SC_REAL = { monza: [5, 13], montecarlo: [7, 12], silverstone: [11, 14], spa: [8, 13], suzuka: [6, 11], interlagos: [8, 12], marinabay: [7, 11], sakhir: [8, 13], albertpark: [7, 11], montreal: [7, 11], zandvoort: [3, 6], yasmarina: [3, 13], imola: [4, 5] };
export const P_FALLA = [.037, .061, .086], P_CHOQUE = .055;
// causa: [nombre, peso real, parte afectada, aviso del ingeniero]
export const FALLAS = [
  ['motor', 52, 'pot', 'Perdemos potencia en el motor'], ['frenos', 26, 'fre', 'Los frenos están muy calientes'], ['caja', 27, 'pot', 'La caja no entra bien'],
  ['hidráulica', 19, 'pot', 'Cae la presión hidráulica'], ['temperatura', 34, 'pot', 'Temperatura de agua muy alta'], ['batería', 13, 'pot', 'La batería no entrega todo'], ['suspensión', 12, 'fre', 'Vemos algo raro en la suspensión']
];
// problemas menores del jugador: no te dejan a pie, pero esa carrera cuesta más. [clave, aviso, opciones (texto, detalle, plan)]
export const P_LEVE = .16;
export const LEVES = [
  ['aleta', 'Se soltó una aleta del alerón delantero', [['Boxes · cambiar el alerón', 'Perdés la parada y el auto vuelve a doblar bien', 'boxes'], ['Seguir así', 'La trompa se va un poco en las rápidas', 'sigue']]],
  ['frenos', 'Algo tapa la toma de aire de los frenos', [['Cuidar una vuelta', 'Más lento, pero se limpia solo', 'cuida'], ['Seguir igual', 'Vas a frenar un poco peor hasta el final', 'sigue']]],
  ['motor', 'El motor entró en modo seguro', [['Reiniciarlo ahora', 'Unos segundos casi sin potencia y queda bien', 'corta'], ['Esperar', 'Vuelta y media con menos motor', 'espera']]]
];
const pesada = (L, u) => { let s = 0; for (const x of L) s += x[1]; u *= s; for (const x of L) if ((u -= x[1]) < 0) return x; return L[0]; };
// nivel del coche en la parrilla: 0 los tres mejores equipos, 1 el medio, 2 el fondo
export function nivelEquipo(teams, id) {
  const v = (t) => (t.trabajo ?? 0) + (t.potencia + t.aero + t.manejo) / 3, L = [...new Map(teams.map(t => [t.id, t])).values()].sort((a, b) => v(b) - v(a)), k = L.findIndex(t => t.id === id);
  return k < 3 ? 0 : k < 7 ? 1 : 2;
}

export class Sucesos {
  constructor(race, setup, ui, rc) {
    this.r = race; this.setup = setup; this.ui = ui; this.rc = rc; const R = this.rnd = mulberry(setup.seed * 7411 + 29), t = race.track;
    this.hay = !setup.free && setup.laps >= 2; this.N = t.N; this.lossSC = Math.min(pitLoss(t, .62), setup.loss * .5);      // con el pelotón junto se recupera casi todo: parar cuesta cerca de la mitad
    const teams = race.cars.map(c => c.team), [a, b] = SC_REAL[race.def?.id] || [1, 2], red = setup.S.damage === 'completo' ? .6 : 1;
    // estado que el botón de rebobinar guarda y restaura
    this.E = { sc: null, plan: [], falla: null, latente: null, preg: null, pregT: 0, frio: 12, hechas: {}, log: [], paradas: [], hist: [], usoSC: 0, suerte: '', esperar: null, lluviaSC: false, luz: 0, leve: null, restos: [], nR: 0 };
    const cat = (c) => P_FALLA[nivelEquipo(teams, c.team.id)], E = this.E;
    race.cars.forEach((c, k) => {
      const u = R(), w = R(), q = R(), tipo = pesada(FALLAS, R())[0], pf = cat(c);
      if (c.isPlayer) { if (u < pf * 1.5) E.plan.push({ k, que: 'falla', tipo, en: .12 + w * .7, grave: q < .667 }); return; }      // 1 de cada 3 avisos se queda en susto
      if (u < pf) E.plan.push({ k, que: 'falla', tipo, en: .05 + w * .85, grave: true });
      else if (u < pf + P_CHOQUE * red) E.plan.push({ k, que: 'choque', en: q < .3 ? .02 + w * .1 : .08 + w * .82 });
    });
    this.tocaSC = R() < a / b; this.lluviaToca = R() < .35;      // si ya larga con agua, los autos salen con la goma buena y casi nunca hace falta
    if (this.tocaSC && !E.plan.some(p => p.que === 'choque')) { const L = race.cars.map((c, k) => k).filter(k => !race.cars[k].isPlayer && !E.plan.some(p => p.k === k)), k = L[Math.floor(L.length * (.35 + R() * .65))]; if (k != null) E.plan.push({ k, que: 'choque', en: .1 + R() * .55 }); }
    const yo = race.cars.findIndex(c => c.isPlayer), a1 = R(), a2 = R(), a3 = R(); if (yo >= 0 && !E.plan.some(p => p.k === yo) && a1 < P_LEVE) E.plan.push({ k: yo, que: 'leve', tipo: Math.floor(a2 * LEVES.length), en: .12 + a3 * .55 });      // las cuentas de arriba no cambian: esto se sortea al final
    this.ult = race.cars.map(c => c.phys.index);
  }
  get vuelta() { return this.r.player.phys.lap; }
  lider() { let b = null, bp = -Infinity; for (const c of this.r.cars) { if (c.garage || c.phys.retired || c.phys.finished || c.phys.inPit) continue; const s = c.phys.progress + c.phys.frac; if (s > bp) { bp = s; b = c; } } return b; }
  dist(i, j) { return ((j - i) % this.N + this.N) % this.N * this.r.track.ds; }      // metros desde i hasta j en sentido de marcha

  // ---------- auto de seguridad ----------
  puedeSC() { const L = this.lider(); return this.hay && this.setup.pit && !this.E.sc && !this.r.vsc && this.E.usoSC < (this.setup.laps >= 10 ? 2 : 1) && L && L.phys.lap >= 1 && this.setup.laps - L.phys.lap >= 2; }
  sacarSC(motivo, coche = null) {
    if (!this.puedeSC()) return false;
    const r = this.r, E = this.E, L = this.lider(), pit = r.track.pit, d = this.dist(L.phys.index, pit.outI); E.usoSC++;
    // sale por boxes; si el líder acaba de pasar, entra por un camino de servicio delante de él para no esperar una vuelta entera
    const porBoxes = d > 260 && d < r.track.length * .45, i = porBoxes ? pit.outI : (L.phys.index + Math.round(420 / r.track.ds)) % this.N;
    E.sc = { fase: 'espera', motivo, s: i, v: 0, lat: porBoxes ? pit.lat : (r.track.halfAt?.[i] ?? r.track.half) + 3.2, t: 0, junto: 0, entra: false, lapFin: -1, coche: coche ? r.cars.indexOf(coche) : -1 };
    r.vsc = { t: 0, dur: 1e9, over: 0, car: coche, k: .84, sc: true, limit: 0 };
    this.ui.banner?.(motivo === 'lluvia' ? 'LLUVIA MUY FUERTE' : 'ACCIDENTE EN PISTA', 'AUTO DE SEGURIDAD', 'warn');
    this.ui.say?.(motivo === 'lluvia' ? 'Demasiada agua en la pista. Sale el auto de seguridad.' : 'Accidente en la pista. Sale el auto de seguridad.', 2);
    const u = E.paradas.at(-1), p = r.player.phys;
    if (u && r.time - u.t < this.setup.lapT * .9) { E.suerte = 'mala'; this.ui.toast?.('Mala suerte', 'Paraste justo antes: los demás paran más barato', '#E10A1E'); }
    else if (!p.inPit && this.rc.canPit()) E.suerte = 'buena';
    return true;
  }
  // topes de velocidad de cada coche mientras el auto de seguridad manda
  tope(c) {
    const S = this.E.sc; if (!S) return Infinity; const p = c.phys, d = this.dist(p.index, Math.round(S.s) % this.N);
    let v = S.fase === 'fuera' ? (c === this.lider() ? 38 : Infinity) : S.fase !== 'espera' && d < 240 ? Math.max(0, S.v + (d - 15 - S.v * .25) * .38) : Infinity;
    // en fila: cada uno mantiene la distancia con el que lleva delante (más separados cuanto más rápido)
    for (const o of this.r.cars) { const q = o.phys; if (o === c || o.garage || q.retired || q.inPit || o.averia || q.v < 2.5 && p.v > 8) continue; const g = (q.progress + q.frac - p.progress - p.frac) % this.N * this.r.track.ds, h = g < 0 ? g + this.N * this.r.track.ds : g; if (h < 90) v = Math.min(v, Math.max(h > 6.5 ? 1.5 : 0, q.v + (h - 9 - Math.min(p.v, q.v + 6) * .14) * .55)); }
    return v;
  }
  // recorrido propio del auto de seguridad: la huella muy suavizada y una velocidad calculada para SU curvatura (no la del jugador, que cambia con
  // la goma y el agua). En cada punto ya incluye frenar antes y acelerar después, así nunca corrige a los tirones.
  rutaSC(agua) {
    const t = this.r.track, N = this.N, ds = t.ds;
    if (!this.ruta) {
      const m = Math.max(2, Math.round(24 / ds)); let a = Float64Array.from(t.line, v => v * .6);
      const borra = (x, n) => { for (let k = 0; k < 3; k++) { let s = 0; const b = new Float64Array(N); for (let i = -n; i <= n; i++) s += x[(i + N) % N]; for (let i = 0; i < N; i++) { b[i] = s / (2 * n + 1); s += x[(i + n + 1) % N] - x[(i - n + N) % N]; } x = b; } return x; };
      a = borra(a, m); const X = new Float64Array(N), Z = new Float64Array(N); for (let i = 0; i < N; i++) { X[i] = t.pts[i].x + t.side[i].x * a[i]; Z[i] = t.pts[i].z + t.side[i].z * a[i]; }
      const h = Math.max(2, Math.round(7 / ds)), k = new Float64Array(N); for (let i = 0; i < N; i++) { const p = (i - h + N) % N, q = (i + h) % N, ux = X[i] - X[p], uz = Z[i] - Z[p], vx = X[q] - X[i], vz = Z[q] - Z[i]; k[i] = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) / Math.max(1, (Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2); }
      this.ruta = { lat: a, k, v: null, agua: -1 };
    }
    const R = this.ruta; if (R.v && Math.abs(R.agua - agua) < .12) return R; R.agua = agua;
    const al = 13 - 5 * agua, tope = 54 - 8 * agua, fr = 6 - 1.5 * agua, ac = 4.6 - agua, v = R.v || (R.v = new Float64Array(N)); for (let i = 0; i < N; i++) v[i] = Math.min(tope, Math.sqrt(al / Math.max(1e-4, R.k[i])));
    for (let j = 2 * N; j > 0; j--) { const i = j % N, n = (i + 1) % N; v[i] = Math.min(v[i], Math.sqrt(v[n] * v[n] + 2 * fr * ds)); } for (let j = 0; j < 2 * N; j++) { const i = j % N, n = (i + 1) % N; v[n] = Math.min(v[n], Math.sqrt(v[i] * v[i] + 2 * ac * ds)); }
    return R;
  }
  moverSC(dt) {
    const S = this.E.sc, r = this.r, t = r.track, N = this.N; if (!S) return; S.t += dt; const L = this.lider(), i = Math.floor(S.s) % N; if (!L) { this.finSC(); return; }
    const dL = this.dist(L.phys.index, i), R = this.rutaSC(clamp(this.setup.wx?.wet || 0, 0, 1)), en = (A, s) => { const q = Math.floor(s), f = s - q; return A[q % N] * (1 - f) + A[(q + 1) % N] * f; };
    let vt = 0, boxes = S.fase === 'espera';
    if (S.fase === 'espera') { if (dL < 330) S.fase = 'guia'; }
    if (S.fase === 'guia') {
      const lejos = clamp((dL - 110) / 130, 0, 1); vt = en(R.v, S.s + S.v * .35 / t.ds) * (1 - .28 * lejos * lejos * (3 - 2 * lejos)); boxes = false;      // si el líder viene lejos lo espera, sin escalones
      if (dL < 90) S.junto += dt;
      const pit = t.pit, dIn = this.dist(i, pit.inI);
      if (!S.entra && dIn > 350 && dIn < 1500 && this.listoSC(S, L)) { S.entra = true; this.ui.banner?.('EL AUTO DE SEGURIDAD ENTRA EN ESTA VUELTA', 'PREPARATE', 'warn'); this.ui.say?.('El auto de seguridad entra en esta vuelta. Se viene la largada.', 2); }
      if (S.entra && dIn < 1500) vt = Math.min(vt, Math.sqrt(24 * 24 + 8 * Math.max(0, dIn - 50)));
      if (S.entra && dIn < 60) S.fase = 'entra';
    } else if (S.fase === 'entra') { vt = Math.min(24, en(R.v, S.s)); boxes = true; const d = this.dist(t.pit.inI, i); if (d > 70 && d < 2000) { S.fase = 'fuera'; S.lapFin = L.phys.lap; } }
    else if (S.fase === 'fuera') { if (L.phys.lap > S.lapFin || S.t - (S.t1 ||= S.t) > 60) { this.finSC(); return; } return; }
    // el pedal también se mueve de a poco; hacia los lados siempre apunta al recorrido, y el desvío (al salir o al entrar en boxes) se cierra sin vaivén
    const at = clamp((vt - S.v) * 1.4, -8, 5.2); S.a = (S.a || 0) + clamp(at - (S.a || 0), -16 * dt, 10 * dt); S.v = Math.max(0, S.v + S.a * dt); if (S.v < .02 && S.a < 0) S.a = 0;
    S.s = (S.s + S.v * dt / t.ds) % N; const base = boxes ? (S.fase === 'espera' ? S.lat : t.pit.lat) : en(R.lat, S.s), pend = boxes ? 0 : (en(R.lat, S.s + 1) - en(R.lat, S.s + N - 1)) / 2 / t.ds * S.v;
    if (S.base !== boxes) { S.base = boxes; S.des = S.lat - base; S.desV = (S.latV || 0) - pend; }
    const w = Math.min(.85, S.v * .055); S.desV += (-w * w * S.des - 2 * w * S.desV) * dt; S.des += S.desV * dt; S.lat = base + S.des; S.latV = pend + S.desV;
  }
  // ¿se puede relanzar? incidente despejado, pelotón junto y, con lluvia, casi todos con goma de agua
  listoSC(S, L) {
    if (S.junto < 12) return false; const run = this.r.cars.filter(c => !c.garage && !c.phys.retired && !c.phys.finished), lp = L.phys.progress;
    if (this.setup.laps - L.phys.lap <= 1) return true;
    if (S.motivo === 'lluvia') { const bien = run.filter(c => !COMPOUNDS[c.phys.tyre.compound].dry).length; if (bien < run.length * .7 && S.junto < this.setup.lapT * 2.4) return false; }
    const lejos = run.filter(c => !c.phys.inPit && ((lp - c.phys.progress) % this.N) * this.r.track.ds > run.length * 16 + 120).length;
    return lejos <= run.length * .15 || S.junto > this.setup.lapT * 1.5;
  }
  finSC() { this.E.restos = []; const v = this.r.vsc; if (v?.car && !v.car.isPlayer) this.rc.remove(v.car); this.r.vsc = null; this.E.sc = null; this.rc.vscCool = 20; for (const c of this.r.cars) if (c.ai) { c.ai.scV = Infinity; c.ai.scK = .6; } this.ui.banner?.('PISTA LIBRE', 'BANDERA VERDE', 'warn'); this.ui.say?.('¡Bandera verde! ¡Se relanza la carrera!', 2); }

  // ---------- incidentes ----------
  incidentes(d) {
    const r = this.r, E = this.E, tot = this.N * this.setup.laps;
    for (const q of E.plan) {
      if (q.ok) continue; const c = r.cars[q.k], p = c.phys; if (c.garage || p.retired || p.finished) { q.ok = true; continue; }
      if (p.inPit || r.vsc || p.progress < tot * q.en) continue;
      if (q.que === 'choque') { if (p.v < 28 || Math.abs(r.track.curv[(p.index + Math.round(p.v * 1.2 / r.track.ds)) % this.N]) < .006) continue; q.ok = true; this.chocar(c); }
      else if (q.que === 'leve') { if (E.falla || E.preg) continue; q.ok = true; this.avisarLeve(q.tipo); }
      else if (c.isPlayer) { q.ok = true; this.avisar(q.tipo, q.grave); }
      else { q.ok = true; c.averia = { t: 0, tipo: q.tipo }; p.potK = .55; p.averia = true; this.ui.say?.(`Problemas para ${c.team.piloto}. Va muy lento.`, 1); }
    }
    for (const c of r.cars) if (c.averia && !c.phys.retired) {      // se aparta y se detiene junto al borde
      const p = c.phys, a = c.averia; a.t += d; p.potK = Math.max(.15, p.potK - d * .06);
      if (a.t > 9 && (Math.abs(p.lat) > (r.track.halfAt?.[p.index] ?? r.track.half) - 2.4 || a.t > 18)) { p.retired = true; p.events.push({ type: 'abandono', reason: a.tipo }); }
    }
    // propio: falla en curso y golpe que deja algo tocado
    const p = r.player.phys, F = E.falla;
    if (E.latente && !F && (E.latente.t -= d) < 0) { E.latente = null; this.avisar('temperatura', true, true); }
    if (F && !p.retired && !p.finished) {
      F.t += d; const obj = F.grave && !F.cuida ? .8 : F.cuida ? .93 : .96; if (F.parte === 'pot') p.potK += (obj - p.potK) * Math.min(1, d * .3); else p.frenoK += ((F.cuida ? .9 : .78) - p.frenoK) * Math.min(1, d * .3);
      if (F.t > F.fin) { if (F.muere === undefined) F.muere = F.grave && this.rnd() < (F.cuida ? .35 : .85);
        if (F.muere) { p.retired = true; p.events.push({ type: 'abandono', reason: F.tipo }); } else { E.falla = null; p.potK = F.cuida ? .985 : .97; p.frenoK = 1; this.ui.toast?.('Problema controlado', 'El equipo lo resolvió · seguí', '#36c26a'); } }
    }
  }
  // problema menor: el efecto depende de lo que elijas por radio
  avisarLeve(n) {
    if (this.r.net) return; const [clave, titulo, ops] = LEVES[n], p = this.r.player.phys; if (clave === 'aleta' && this.setup.S.damage === 'off') return; if (clave === 'aleta') { p.damage.fw = Math.max(p.damage.fw, .32); refreshDamage(p); p.events.push({ type: 'dano', part: 'fw', amount: .32 }); }
    const L = clave === 'aleta' && (!this.rc.canPit() || this.setup.laps - p.lap < 1) ? ops.slice(1) : ops; this.E.leve = { clave, t: 0, modo: 'duda' }; this.preguntar('leve', titulo, L.map(([a, b, modo]) => [a, b, { modo }]), 1);
  }
  leve(d) {
    const p = this.r.player.phys, V = this.E.leve; if (!V || this.E.falla || p.retired || p.finished || V.clave === 'aleta') return; V.t += d; const lap = this.setup.lapT, va = (k, o, v = .8) => { p[k] += (o - p[k]) * Math.min(1, d * v); };
    const fin = () => { this.E.leve = null; p.potK = p.frenoK = 1; this.ui.toast?.('Problema resuelto', 'El auto está bien otra vez', '#36c26a'); };
    if (V.clave === 'frenos') { va('frenoK', V.modo === 'cuida' ? .94 : .87); if (V.modo === 'cuida') { va('potK', .93); if (V.t > lap * .9) fin(); } }
    else { va('potK', V.modo === 'corta' ? .45 : .92, V.modo === 'corta' ? 3 : .8); if (V.t > (V.modo === 'corta' ? 4 : lap * 1.5)) fin(); }
  }
  // un choque deja piezas sobre la pista: se quedan ahí hasta que los comisarios las retiran, y pisarlas se paga
  esparcir(c) {
    if (this.setup.S.damage === 'off' || this.r.net) return; const t = this.r.track, E = this.E, p = c.phys, k = this.r.cars.indexOf(c), n = 3 + Math.floor(this.rnd() * 3), h = this.r.track.halfAt?.[p.index] ?? t.half;
    for (let j = 0; j < n; j++) { const i = (p.index + Math.round((8 + j * 16 + this.rnd() * 14) / t.ds)) % this.N, cerca = j % 2 === 0, lat = clamp(cerca ? t.line[i] + (this.rnd() - .5) * 2.6 : (this.rnd() * 2 - 1) * (h - 1), -h + .8, h - .8); E.restos.push({ id: ++E.nR, i, lat: +lat.toFixed(2), k, q: j < 2 ? j : 2 + j % 2, a: this.rnd() * 6.3, t: 0 }); }
    if (E.restos.length > 12) E.restos.splice(0, E.restos.length - 12); E.avisoR = 0;
  }
  pisar(d) {
    const E = this.E, r = this.r, t = r.track, N = this.N, vida = this.setup.lapT * 1.7;
    if (E.restos.length) {
      for (const x of E.restos) x.t += d; E.restos = E.restos.filter(x => x.t < vida);
      const me = r.player.phys, prox = E.restos.map(x => [this.dist(me.index, x.i), x.lat]).filter(q => q[0] > 60 && q[0] < 420).sort((a, b) => a[0] - b[0]); if (prox.length && !me.inPit && r.time - (E.avisoR || -99) > this.setup.lapT * .6) { E.avisoR = r.time; this.ui.toast?.('Restos en pista', `A ${Math.round(prox[0][0] / 50) * 50} m, ${Math.abs(prox[0][1]) < 1 ? 'por el medio' : prox[0][1] < 0 ? 'del lado izquierdo' : 'del lado derecho'}`, '#ffd23c'); this.ui.say?.('Cuidado, hay restos en la pista.', 1); }
    }
    r.cars.forEach((c, k) => {
      const p = c.phys, a = this.ult[k], n = (p.index - a + N) % N; this.ult[k] = p.index; if (c.ai) c.ai.restos = E.restos.length ? E.restos : null; if (!E.restos.length || !n || n > 60 || c.garage || p.inPit || p.retired || p.finished || p.v < 14) return;
      for (const x of E.restos) { const m = (x.i - a + N) % N; if (!m || m > n || Math.abs(p.lat - x.lat) > 1.05) continue; x.t = 1e9; this.golpeResto(c); }
    });
  }
  golpeResto(c) {
    const p = c.phys, full = this.setup.S.damage === 'completo', u = this.rnd(), ty = p.tyre?.w; let que;
    if (full && ty && u < .22) { const w = Math.floor(this.rnd() * 4); if (!ty[w].punct) { ty[w].punct = true; p.events.push({ type: 'pinchazo', wheel: w }); } que = 'Pinchaste una goma'; }
    else if (u < .7) { p.damage.fw = Math.min(full ? 1 : .45, p.damage.fw + (full ? .16 : .08) + this.rnd() * .12); que = 'Se dañó el alerón delantero'; p.events.push({ type: 'dano', part: 'fw', amount: .2 }); }
    else { p.damage.floor = Math.min(full ? 1 : .45, p.damage.floor + .06 + this.rnd() * .1); que = 'Se dañó el piso del auto'; p.events.push({ type: 'dano', part: 'floor', amount: .15 }); }
    refreshDamage(p); if (c.isPlayer) { p.events.push({ type: 'fondo', strength: .9 }); this.ui.toast?.('Pisaste restos', que, '#E10A1E'); }
  }
  avisar(tipo, grave, golpe = false) {
    const f = FALLAS.find(x => x[0] === tipo) || FALLAS[0], lap = this.setup.lapT; this.E.falla = { tipo, parte: f[2], grave, t: 0, fin: lap * (.45 + this.rnd() * .9), cuida: false };
    this.preguntar('falla', golpe ? 'El golpe dejó algo tocado' : f[3], [['Cuidar el auto', 'Más lento, pero hay más chances de llegar', { cuida: true }], ['Seguir a fondo', 'Más rápido y más riesgo de abandonar', {}]], 1);
  }
  chocar(c) {
    const p = c.phys, s = this.rnd() < .5 ? -1 : 1; p.yawRate += s * 2.6; p.vLat += -s * p.v * .28; p.damage.fw = 1; p.damage.susp[s > 0 ? 0 : 1] = 1; p.retired = true; p.damaged = true;
    p.events.push({ type: 'dano', part: 'fw', amount: 1 }, { type: 'dano', part: 'rueda', wheel: s > 0 ? 0 : 1, amount: 1 }, { type: 'abandono', reason: 'accidente' });
  }
  // golpe fuerte del jugador: puede terminar en falla un rato después
  golpe(e) { const s = e.strength || 0; if (s < 12 || this.E.falla || this.E.latente || this.setup.S.damage === 'off') return; if (this.rnd() < clamp((s - 10) / 45, 0, .45)) this.E.latente = { t: 8 + this.rnd() * 40 }; }
  // un coche detenido junto a la pista: ¿auto de seguridad de verdad o virtual?
  porCoche(coche) { return this.tocaSC && this.puedeSC() && this.sacarSC('accidente', coche); }

  // ---------- radio: el equipo propone y vos decidís ----------
  preguntar(tipo, titulo, ops, prio = 0) {
    const E = this.E; if (E.preg && !(prio && !E.preg.prio)) return false; const p = this.r.player.phys;
    E.preg = { id: (E.n = (E.n || 0) + 1), tipo, titulo, prio, lap: p.lap, t: 0, dura: tipo === 'falla' ? 14 : 16, ops: ops.map(([txt, sub, haz]) => ({ txt, sub, haz })) }; return true;
  }
  elegir(i) {
    const E = this.E, q = E.preg, o = q?.ops[i]; if (!o) return; E.preg = null; E.frio = 14; const r = this.r, h = o.haz;
    if (q.tipo === 'leve') { if (E.leve) { E.leve.modo = h.modo; E.leve.t = 0; } if (h.modo === 'boxes') { r.pitRequest = this.rc.recommend(); this.ui.toast?.('Boxes esta vuelta', 'Alerón nuevo listo', '#36c26a'); } return; }
    if (q.tipo === 'falla') { if (E.falla) E.falla.cuida = !!h.cuida; return; }
    E.log.push({ tipo: q.tipo, lap: q.lap, ops: q.ops.map(x => x.haz.boxes ? { boxes: x.haz.boxes, lap: q.lap + (x.haz.mas || 0) } : null), sel: i });
    if (h.boxes && !h.mas) { r.pitRequest = h.boxes; this.ui.toast?.('Boxes esta vuelta', 'El equipo te espera', '#36c26a'); }
    else if (h.boxes) { E.esperar = { lap: q.lap + h.mas, goma: h.boxes }; r.pitRequest = null; this.ui.toast?.('Una vuelta más', 'Parás en la próxima', '#F3F2EE'); }
    else r.pitRequest = null;
  }
  radio(d) {
    const E = this.E, r = this.r, p = r.player.phys, S = this.setup, W = S.wx; E.frio -= d;
    if (E.preg) { E.preg.t += d; if (E.preg.t > E.preg.dura || p.inPit) { const ult = E.preg.ops.length - 1; if (p.inPit) E.preg = null; else this.elegir(ult); } return; }
    if (r.player.ai || p.finished || p.retired || p.inPit || p.lap < 1 || !this.rc.canPit()) return;
    if (E.esperar && p.lap >= E.esperar.lap) { if (this.dist(p.index, r.track.pit.inI) > 200) r.pitRequest = E.esperar.goma; E.esperar = null; return; }
    if (r.pitRequest || E.esperar) return;
    const left = S.laps - p.lap, agua = this.rc.lineWater(), seca = COMPOUNDS[p.tyre.compound].dry, dIn = this.dist(p.index, r.track.pit.inI), dos = left >= 2; if (left < 1 || dIn < 260) return;
    if (this.E.sc && !E.hechas['sc' + E.usoSC] && E.sc.t > 2) {
      E.hechas['sc' + E.usoSC] = 1; const g = this.rc.recommend(); if (p.tyre.wear < .08 && g === p.tyre.compound) return;
      const cuesta = S.loss - this.lossSC; this.preguntar('sc', E.suerte === 'mala' ? 'Auto de seguridad, justo después de tu parada' : 'Auto de seguridad: parar ahora cuesta menos', [[`Boxes · goma ${g === 'lluvia' ? 'de lluvia' : g}`, `Ahorrás unos ${Math.max(1, Math.round(cuesta))} s`, { boxes: g }], ['Seguir en pista', 'Ganás posiciones si los de adelante paran', {}]], 1); return;
    }
    if (E.frio > 0) return;
    if (seca && (W.rain > .1 && agua > .05 || agua > .13) && (E.hechas.lluvia ?? -9) < p.lap - (dos ? 0 : 9)) {
      E.hechas.lluvia = p.lap; const g = W.rain > .75 || agua > .6 ? 'lluvia' : 'intermedio', sigue = Math.max(W.forecast?.(45) || 0, W.forecast?.(90) || 0);
      this.preguntar('lluvia', sigue > .35 ? 'Llueve, y el radar dice que va a más' : sigue > .1 ? 'Llueve. El radar dice que se mantiene' : 'Llueve, pero parece que pasa rápido', [[`Boxes · goma ${g === 'lluvia' ? 'de lluvia' : g}`, 'Ya, antes que los demás', { boxes: g }], ...(dos ? [['Esperar una vuelta', 'Vemos cómo sigue', { boxes: g, mas: 1 }]] : []), ['Quedarme con lisas', 'Si para de llover, ganamos todo', {}]], 1); return;
    }
    if (!seca && agua < .1 && W.rain < .08 && (E.hechas.seca ?? -9) < p.lap) {
      E.hechas.seca = p.lap; const g = this.rc.recommend(); if (!COMPOUNDS[g].dry) return;
      this.preguntar('seca', 'La huella ya está casi seca', [[`Boxes · goma ${g === 'lluvia' ? 'de lluvia' : g}`, 'Pasamos a lisas ahora', { boxes: g }], ...(dos ? [['Esperar una vuelta', 'Que se seque un poco más', { boxes: g, mas: 1 }]] : []), ['Seguir con estas', 'Puede volver a llover', {}]], 1); return;
    }
    const plan = r.player.plan?.stops?.[p.stops || 0], ah = r.sorted?.[(r.player.pos || r.sorted.indexOf(r.player) + 1) - 2], gap = ah && !ah.phys.inPit && !ah.phys.retired ? (ah.phys.progress + ah.phys.frac - p.progress - p.frac) * r.track.ds / Math.max(25, p.v) : 99;
    if (seca && plan && p.lap >= plan.lap - 1 && dos && !E.hechas['par' + (p.stops || 0)]) {
      E.hechas['par' + (p.stops || 0)] = 1; const g = this.rc.recommend(), duelo = gap > .3 && gap < 3.5;
      this.preguntar(duelo ? 'undercut' : 'parada', duelo ? `${ah.team.abrev} a ${n1(gap)} s. Podemos parar antes que él` : 'Se abre la ventana de parada', [[`Boxes · goma ${g === 'lluvia' ? 'de lluvia' : g}`, duelo ? 'Goma nueva y a pasarlo en boxes' : 'Parada según el plan', { boxes: g }], ['Alargar una vuelta', 'Pista libre si los demás paran', { boxes: g, mas: 1 }], ['Decido yo', 'Pedís la parada cuando quieras', {}]]); return;
    }
    if (seca && p.tyre.wear > .68 && left >= 2 && (E.hechas.goma ?? -9) < p.lap - 1) { E.hechas.goma = p.lap; const g = this.rc.recommend(); this.preguntar('goma', 'La goma se está terminando', [[`Boxes · goma ${g === 'lluvia' ? 'de lluvia' : g}`, 'Perdés la parada y recuperás ritmo', { boxes: g }], ['Aguantar', 'Cada vuelta va a ser más lenta', {}]]); }
  }

  // ---------- balance: cuánto se ganó o se perdió con cada decisión, según el agua y las neutralizaciones que hubo de verdad ----------
  anotar(d) { const p = this.r.player.phys, k = p.lap - 1; if (k < 0 || p.finished || k >= this.setup.laps) return; const h = this.E.hist[k] ||= { w: 0, sc: 0, n: 0 }; h.w += this.rc.lineWater() * d; h.sc += (this.r.vsc?.sc ? 1 : 0) * d; h.n += d; }
  costo(inicio, paradas) {
    const S = this.setup, L = [...paradas].sort((a, b) => a.lap - b.lap), H = this.E.hist; let g = inicio, w = 0, s = 0, u = { w: 0, sc: 0, n: 1 }; const secos = new Set(COMPOUNDS[g].dry ? [g] : []); let agua = !COMPOUNDS[g].dry;
    for (let lap = 1; lap <= S.laps; lap++) {
      const h = H[lap - 1]?.n ? H[lap - 1] : u; u = h; const a = h.w / h.n, sc = h.sc / h.n; w = Math.min(1, w + S.km / COMPOUNDS[g].life * S.scale * .95);
      s += S.lapT * (1 + .45 * (1 / Math.max(.35, compoundGrip(g, a) * wearGrip(w)) - 1) * (1 - sc));
      for (const p of L) if (p.lap === lap) { s += S.loss + (this.lossSC - S.loss) * sc; g = p.goma; w = 0; if (COMPOUNDS[g].dry) secos.add(g); else agua = true; }
    }
    const R = S.rule; if (!agua && (L.length < (R.minStops || 0) || secos.size < (R.minDry || 1))) s += 30; return s;
  }
  balance() {
    const E = this.E, p = this.r.player.phys; if (!E.log.length || p.retired) return null; const real = E.paradas.map(x => ({ lap: x.lap, goma: x.goma })), c0 = this.costo(E.inicio, real), out = [];
    for (const q of E.log) {
      let mejor = Infinity; q.ops.forEach((o, i) => { if (i === q.sel) return; const otra = real.filter(x => x.lap < q.lap), sig = real.filter(x => x.lap >= q.lap), c = this.costo(E.inicio, o ? [...otra, { lap: o.lap, goma: o.boxes }, ...sig.slice(1)] : [...otra, ...sig.slice(q.ops[q.sel] ? 1 : 0)]); if (c < mejor) mejor = c; });
      if (mejor < Infinity) out.push({ tipo: q.tipo, lap: q.lap, s: +clamp(mejor - c0, -60, 60).toFixed(1) });
    }
    if (!out.length) return null; const s = out.reduce((a, x) => Math.abs(x.s) > Math.abs(a) ? x.s : a, 0); return { decisiones: out, bien: out.filter(x => x.s > 1).length, mal: out.filter(x => x.s < -1).length, s, suerte: E.suerte };
  }

  // ---------- ciclo ----------
  paso(dt) {      // cada paso de física: solo lo que se mueve
    const S = this.E.sc; if (!S) return; this.moverSC(dt); if (this.E.sc && this.r.vsc) this.r.vsc.k = S.fase === 'espera' ? .7 : .86;
  }
  tick(d) {      // 10 veces por segundo
    const r = this.r, E = this.E, p = r.player.phys; if (r.phase !== 'race' && r.phase !== 'finish' || !this.hay) return;
    E.inicio ||= p.tyre.compound; this.incidentes(d); this.leve(d); this.pisar(d); this.anotar(d);
    for (const c of r.cars) if (c.ai) { c.ai.scV = E.sc ? this.tope(c) : Infinity; c.ai.scK = E.sc ? r.vsc.k : .6; }
    const W = this.setup.wx; this.mojada ??= W.wet > .4; if (!E.lluviaSC && W.rain > .7 && W.wet > .68 && r.time > 25 && (!this.mojada || this.lluviaToca)) { E.lluviaSC = this.sacarSC('lluvia') || r.time > 25 && this.setup.laps - p.lap < 2; }
    if (r.phase === 'race') this.radio(d);
  }
  evento(c, e) {
    if (e.type === 'abandono' && e.reason === 'accidente' && this.hay) this.esparcir(c); if (!c.isPlayer) return; if (e.type === 'muro' || e.type === 'contacto') this.golpe(e);
    if (e.type === 'pitSalida') this.E.paradas.push({ lap: Math.max(1, c.phys.lap - (c.phys.index < this.N / 2 && c.phys.lap > 1 ? 1 : 0)), goma: e.compound, t: this.r.time });
  }
}

// ---------- fin de semana (historia): cómo viene el auto hoy y problemas antes de largar ----------
const azar = (t) => { let h = 2166136261; for (const c of String(t)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return mulberry(h >>> 0); };
// puntos de rendimiento que cada equipo gana o pierde este fin de semana (el orden cambia ~1,1 puestos de media, como en la realidad)
export function formaEquipo(clave, id, f2 = false) { const R = azar(clave + '|' + id); let u = 0; for (let i = 0; i < 4; i++) u += R(); return +(clamp((u - 2) * 2.1, -3, 3) * (f2 ? .5 : 1)).toFixed(2); }
// pericia que cada rival gana o pierde este fin de semana: siempre hay alguno inspirado y alguno perdido
export function formaPiloto(clave, id) { const R = azar(clave + '|piloto|' + id); let u = 0; for (let i = 0; i < 3; i++) u += R(); return +(clamp((u - 1.5) * .014, -.014, .014)).toFixed(4); }
export function autoDelDia(clave, equipos, mio, f2 = false) {
  const L = equipos.map(t => ({ id: t.id, v: t.car + formaEquipo(clave, t.id, f2) })).sort((a, b) => b.v - a.v), base = [...equipos].sort((a, b) => b.car - a.car).findIndex(t => t.id === mio), hoy = L.findIndex(t => t.id === mio);
  return { exp: Math.max(1, Math.round(hoy * 2 + 1.5)), normal: Math.max(1, Math.round(base * 2 + 1.5)), dif: base - hoy };
}
export const PROBLEMAS = ['cambio de caja de cambios', 'cambio de motor', 'pérdida hidráulica en la clasificación', 'falla eléctrica en la clasificación'];
// quién larga último por una avería: 2,2 % de los pilotos por carrera (dato real); el tuyo, algo más para que pase cada tanto
export function averiaSalida(clave, ids, yo, nivel) {
  const out = {}; for (const id of ids) { const R = azar(clave + '|salida|' + id), u = R(); if (u < (id === yo ? [.04, .06, .08][nivel] : .022)) out[id] = PROBLEMAS[Math.floor(R() * PROBLEMAS.length)]; } return out;
}
