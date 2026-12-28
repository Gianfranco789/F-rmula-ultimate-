// FORMULA ULTIMATE — Director de la retransmisión: mira la carrera y decide qué se cuenta, quién lo cuenta y cuándo callar.
// Relator, comentarista e ingeniero comparten una sola cola (js/broadcast.js); ninguna frase se repite en la misma
// carrera hasta agotar las variantes de su suceso, y el relleno solo entra tras un silencio.
import { BANK, NOMBRES, claveNombre } from './narrBank.js';

const BY = {}; for (const b of BANK) ((BY[b.ev] ||= {})[b.voz] ||= []).push(b);
const rnd = (a) => a[Math.random() * a.length | 0];
const surname = (c) => (c.team.piloto || '').replace(/^\S\.\s*/, '') || c.team.nombre;

export function createDirector({ narr, getRace, gap }) {
  let S = null;
  const fresh = (r) => ({ r, used: new Set(), at: {}, t: 0, tick: 0, big: -9, pos: null, cand: null, candT: 0, passes: [], order: null, lead: null, lap: 0, wear: 0, rain: null, wet: 0, vsc: false, pen: 0, warn: 0, dnf: new Set(), pit: new Map(), ot: false, otR: false, close: 0, press: 0, off: 0, dmg: 0, fill: 0, gapNext: 14, slip: 0, best: Infinity });
  const cur = () => { const r = getRace(); if (!r) return null; if (!S || S.r !== r) S = fresh(r); return S; };
  const cool = (k, s) => { const v = S.at[k]; if (v !== undefined && S.t - v < s) return false; S.at[k] = S.t; return true; };

  // elige una frase sin usar que se pueda decir con los datos disponibles y la manda a la cola
  function say(ev, voz = 'relator', d = {}, prio = 1, o = {}) {
    if (!cur() || !narr.enabled) return false; let L = BY[ev]?.[voz]; if (!L) return false;
    const def = S.r.def, slots = { piloto: d.car && { t: surname(d.car), k: claveNombre(d.car.team.piloto) }, rival: d.rival && { t: surname(d.rival), k: claveNombre(d.rival.team.piloto) }, equipo: d.car && { t: d.car.team.nombre, k: 't_' + (d.car.team.id || '').replace(/[^a-z0-9]/gi, '_') }, pos: d.pos && NOMBRES['p' + d.pos] && { t: NOMBRES['p' + d.pos], k: 'p' + d.pos }, circuito: { t: def.nombre, k: 'c_' + def.id } };
    const parts = (b) => (b.texto.match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1));
    const file = (k, e) => e >= 2 && narr.hasClip(`n_${k}_x`) ? `n_${k}_x` : `n_${k}`;
    const night = def.hora === 'noche' || def.hora === 'crepusculo';
    const nada = S?.r?.category === 'F2' ? /overtake|energía|batería/i : /\bDRS\b/;      // cada categoría tiene su sistema
    L = L.filter(b => !nada.test(b.texto) && parts(b).every(p => slots[p] && (!narr.hasClips || narr.hasClip(file(slots[p].k, b.energia)))) && (!o.has || o.has.test(b.texto)) && (!o.not || !o.not.test(b.texto)) && !(night && /\bsol\b/.test(b.texto)));
    if (narr.hasClips) { const w = L.filter(b => narr.hasClip(b.id)); if (w.length) L = w; }
    let F = L.filter(b => !S.used.has(b.id)); if (!F.length) { if (prio < 2 || !L.length) return false; L.forEach(b => S.used.delete(b.id)); F = L; }
    if (o.energia != null) { const w = F.filter(b => b.energia === o.energia); if (w.length) F = w; }
    const b = rnd(F); S.used.add(b.id);
    let text = b.texto.replace(/\{(\w+)\}/g, (_, k) => slots[k].t).replace(/ …/g, '…'); if ((text.match(/¡/g) || []).length > (text.match(/!/g) || []).length) text += '!'; else if (/[\wáéíóúñ]$/i.test(text)) text += '.';
    const ps = parts(b), clips = []; if (ps.length && b.texto.startsWith('{')) clips.push(file(slots[ps[0]].k, b.energia)); clips.push(b.id); if (ps.length && b.texto.endsWith('}')) clips.push(file(slots[ps[ps.length - 1]].k, b.energia));
    if (prio >= 2) { if (S.t - S.big < 2.2) prio = 1; else S.big = S.t; }
    return narr.say(text, prio, { clips, who: voz, ttl: o.ttl || (prio === 0 ? 1.5 : 5) });
  }
  const tec = (ev, d, o) => say(ev, 'comentarista', d, 1, { ttl: 9, ...o }), radio = (ev, o) => say(ev, 'ingeniero', {}, 1, { ttl: 8, ...o });
  // las frases que pueden hacer falta de inmediato se descargan antes de que ocurran
  function preload() { if (!narr.hasClips) return; const p = []; for (const e of ['salida', 'curva1', 'adelanta', 'adelantado', 'choque_yo', 'contacto', 'ultima', 'victoria']) for (const b of (BY[e]?.relator || []).slice(0, 5)) if (!S.used.has(b.id)) p.push(b.id); narr.preload(p.slice(0, 40)); }

  return {
    say,
    intro() {
      const r = getRace(); S = fresh(r); preload();
      if (r.timeTrial) { say('contrarreloj'); return; }
      if (r.timed) { say(/libres/i.test(r.timed.label()) ? 'libres' : 'clasi'); return; }
      const g = r.player.grid + 1, n = r.cars.length, pole = r.cars.find(c => c.grid === 0);
      say('bienvenida'); if (r.def.hora === 'noche' && Math.random() < .6) say('noche'); else if (r.weather?.rain > .1) tec('lluvia'); else if (r.weather?.mode === 'nublado' || r.weather?.mode === 'variable') tec('nublado');
      if (g > 1 && pole) say('pole', 'relator', { car: pole }); say(g <= 3 ? 'parrilla_del' : g >= n - 3 ? 'parrilla_fin' : 'parrilla_med'); if (n > 1) tec('previa_tec', {}, { ttl: 14 });
    },
    lights() { cur(); say('salida', 'relator', {}, 2); S.started = true; },
    launch(good) { say(good ? 'salida_buena' : 'salida_mala', 'relator', {}, 1, { ttl: 4 }); },
    crash(strength) { if (cool('crash', 9)) { say('choque_yo', 'relator', {}, 2); } },
    contact(strength) { if (strength > 5 && cool('contact', 14)) say('contacto', 'relator', {}, 1, { ttl: 2.5 }); },
    fastest(car) { if (cool('fl', 30)) { if (car.isPlayer) say('vueltarapida_yo'); else say('vueltarapida_otro', 'relator', { car }); } },
    flag(f) { if (f === 'doble_amarilla' && cool('dy', 20)) say('doble_amarilla', 'relator', {}, 1, { ttl: 3 }); else if (f === 'amarilla' && cool('ye', 45)) say('bandera', 'relator', {}, 1, { ttl: 3 }); else if (f === 'azul' && cool('bl', 60)) say('azul'); },
    timedLap(car, { valid, best, record }) { if (!cur()) return; if (car.isPlayer) say(!valid ? 'clasi_anulada' : record ? 'contrarreloj_rec' : 'clasi_vuelta', 'relator', {}, 1); else if (best && cool('tl', 25)) say('vueltarapida_otro', 'relator', { car }, 0); },
    stage(k) { say({ fin: 'clasi_fin', pasa: 'clasi_pasa', fuera: 'clasi_eliminado', pole: 'clasi_pole' }[k], 'relator', {}, k === 'fin' ? 1 : 2); },
    raw(text, prio) { const r = cur(); if (!r) return; if (/fuera de carrera|seguridad virtual/i.test(text)) return; narr.say(text, prio, { who: 'relator', ttl: 5 }); },
    finish(pos) {
      if (!cur()) return; const w = S.r.sorted?.[0]; say(pos === 1 ? 'victoria' : pos <= 3 ? 'podio' : pos <= 10 ? 'meta_puntos' : 'meta_fuera', 'relator', {}, 2);
      if (pos === 1) radio('ing_fin', { has: /Victoria|Enorme/i }); else { if (w && w !== S.r.player) say('victoria_otro', 'relator', { car: w }, 1, { ttl: 9 }); if (pos > 3) tec('meta_tec'); radio('ing_fin', { not: /Victoria/i }); }
      S.over = true;
    },
    podium() { if (!cur()) return; narr.cancel(); say('podio_cer', 'relator', {}, 2); say('cierre', 'relator', {}, 1, { ttl: 14 }); },

    // observación continua (4 veces por segundo)
    tick(dt) {
      if (!cur()) return; const r = S.r; S.t += dt; S.tick += dt; if (S.tick < .25 || r.phase !== 'race' || S.over) return; const h = S.tick; S.tick = 0;
      const me = r.player, p = me.phys, race = !r.timed && !r.timeTrial, L = r.sorted || [], pos = me.pos;
      // ---- estado del coche propio ----
      const off = ['hierba', 'grava', 'arena'].includes(p.surface) && p.v > 12; S.off = off ? S.off + h : 0; if (S.off > .5 && cool('off', 22)) say('fuera', 'relator', {}, 1, { ttl: 2 });
      if (Math.hypot(p.v, p.vLat || 0) > 9 && Math.abs(p.vLat || 0) > Math.abs(p.v) * 1.1 && cool('spin', 20)) say('trompo', 'relator', {}, 2);
      const D = p.damage, dm = D ? Math.max(D.fw || 0, D.rw || 0, D.floor || 0) : 0; if (dm > S.dmg + .22) { S.dmg = dm; if (cool('dmg', 20)) { say('dano'); radio('ing_dano'); } } else S.dmg = Math.min(S.dmg, dm);
      if ((p.tl?.warnings || 0) > S.warn && cool('warn', 25)) { if (p.tl.warnings >= 4) radio('ing_limites', { has: /Uno más/ }); else if (Math.random() < .5) say('aviso', 'relator', {}, 0); } S.warn = p.tl?.warnings || 0;
      if ((p.penalty || 0) > S.pen + .01) { S.pen = p.penalty; if (cool('pen', 18)) say('sancion', 'relator', {}, 1, { ttl: 4 }); }
      if (!race) return;
      // ---- salida y primera curva ----
      if (!S.c1 && r.time > 5 && r.time < 22 && p.v > 20 && p.brake > .3) { S.c1 = true; say('curva1', 'relator', {}, 1, { ttl: 2.5 }); }
      if (!S.s2 && r.time > 14) { S.s2 = true; if (pos < me.grid + 1 - 1) radio('ing_salida', { has: /Bien/ }); else if (pos > me.grid + 2) tec('salida_tec'); else radio('ing_salida', { not: /Bien/ }); }
      // ---- posiciones (confirmadas durante medio segundo) ----
      if (S.pos == null) S.pos = pos; if (pos !== S.pos) { if (S.cand === pos) S.candT += h; else { S.cand = pos; S.candT = 0; } if (S.candT >= .5 && r.time > 8) {
        const up = pos < S.pos, old = S.pos; S.pos = pos; S.cand = null; const other = up ? L[pos] : L[pos - 2];
        if (up && !(p.inPit)) { S.passes = S.passes.filter(t => S.t - t < 45); S.passes.push(S.t); preload();
          if (pos === 1) say('lider_yo', 'relator', {}, 2); else if (S.passes.length >= 3 && cool('racha', 60)) say('racha', 'relator', {}, 2); else if (other && !(other.phys.inPit)) say('adelanta', 'relator', { rival: other, car: me }, 2);
          if (pos === 3 && old > 3 && cool('pod', 120)) say('podio_zona', 'relator', {}, 1); else if (pos === 10 && old > 10 && cool('pts', 200)) say('puntos_zona'); else if (Math.random() < .4) tec('adelanta', { rival: other });
        } else if (!up && !p.inPit) say('adelantado', 'relator', { rival: other, car: me }, 1, { ttl: 3 });
      } } else S.cand = null;
      // ---- resto de la parrilla ----
      const ids = L.map(c => c.driverId); if (S.order && r.time > 15) for (let i = 0; i < Math.min(8, L.length - 1); i++) { const c = L[i]; if (c.isPlayer || c.phys.inPit) continue; const o = S.order.indexOf(c.driverId); if (o === i + 1 && !L[i + 1].isPlayer && !L[i + 1].phys.inPit && i > 0 && cool('otros', 26)) { say('adelanta_otro', 'relator', { car: c }, 1, { ttl: 3 }); break; } } S.order = ids;
      const lead = L[0]; if (S.lead && lead !== S.lead && !lead.isPlayer && r.time > 8 && cool('lead', 12)) say('lider_otro', 'relator', { car: lead }, 1); S.lead = lead;
      for (const c of L) {
        if (c.dnf && !S.dnf.has(c)) { S.dnf.add(c); if (!c.isPlayer) say(Math.random() < .5 ? 'choque_otro' : 'abandono', 'relator', { car: c }, 1); }
        const ip = !!c.phys.inPit, was = S.pit.has(c); if (ip && c.isPlayer) S.stop = c.phys.pitCtl?.stopped || S.stop || 0; if (ip && !was) { S.pit.set(c, S.t); if (c.isPlayer) { say('box_yo', 'relator', {}, 2); } else if (c.pos <= 6 && cool('boxo', 22)) say('box_otro', 'relator', { car: c }, 1); } else if (!ip && was) { S.pit.delete(c); if (c.isPlayer) { S.wear = 0; say((S.stop || 0) > 4.2 ? 'box_lento' : 'box_sale', 'relator', {}, 1); radio('ing_boxsale'); } }
      }
      // ---- duelos ----
      const ah = L[pos - 2], be = L[pos], ga = ah ? gap(ah, me) : 9, gb = be ? gap(me, be) : 9;
      S.close = ga > 0 && ga < .9 && !p.inPit ? S.close + h : 0; S.press = gb > 0 && gb < .8 && !be?.phys.inPit ? S.press + h : 0;
      if (S.close > 2.2 && r.time > 12 && cool('bat', 17)) { S.nb = (S.nb || 0) + 1; if (S.nb % 3 === 2) radio('ing_ataca'); else say('batalla', S.nb % 4 === 3 ? 'comentarista' : 'relator', { rival: ah, car: me }, 1, { ttl: 2.5 }) || radio('ing_ataca'); }
      else if (S.press > 2.4 && r.time > 12 && cool('def', 19)) { S.nd = (S.nd || 0) + 1; if (S.nd % 3 === 2) radio('ing_defiende', be?.phys.overtakeAvailable ? {} : { not: /tiene Overtake/ }); else say('defiende', 'relator', { rival: be, car: me }, 1, { ttl: 2.5 }); }
      if (p.overtakeActive && p.otArmed && !S.ot && cool('ot', 28)) say('overtake', 'relator', {}, 1, { ttl: 1.6 }); S.ot = !!p.overtakeActive;
      if (p.drsOpen && !S.drs && p.gapAhead < 1.2 && cool('drs', 35)) say('drs', 'relator', {}, 1, { ttl: 1.6 }); S.drs = !!p.drsOpen;
      if (be?.phys.drsOpen && !S.drsR && gb < 1.2 && cool('drsr', 35)) say('drs_rival', 'relator', {}, 1, { ttl: 1.6 }); S.drsR = !!be?.phys.drsOpen;
      const oR = !!be?.phys.otArmed && !!be?.phys.overtakeActive && gb < 1.4; if (oR && !S.otR && cool('otr', 30)) say('overtake_rival', 'relator', {}, 1, { ttl: 1.6 }); S.otR = oR;
      S.slip = (p.slipstream || 0) > .5 && p.v > 60 ? S.slip + h : 0; if (S.slip > 1 && cool('slip', 48)) say('rebufo', 'relator', {}, 0);
      // ---- gomas, clima y neutralización ----
      const w = p.tyre?.wear || 0; if (w < S.wear - .2) S.wear = 0; if (w > .72 && S.wear < .72) { S.wear = w; say('gomas'); radio('ing_gomas', { has: /parar|alto|cayendo/i }); } else if (w > .45 && S.wear < .45) { S.wear = w; tec('gomas'); }
      const W = r.weather; if (W) { if (S.rain != null) { if (W.rain > .12 && S.rain <= .12) { say('lluvia', 'relator', {}, 2); radio('ing_lluvia', { has: /llover/ }); } else if (W.rain < .04 && W.wet > .12 && !S.dry && W.wet < S.wet - .04) { S.dry = true; say('seca'); radio('ing_lluvia', { has: /secando/ }); } } if (W.rain > .12) S.dry = false; S.rain = W.rain; S.wet = Math.max(W.wet, S.wet * .999); if (W.wet > .5 && cool('moj', 70)) say('mojado', 'relator', {}, 0); }
      if (r.vsc?.sc) S.vscSC = true; else if (!r.vsc && S.vscSC) S.vscSC = false, S.vsc = false;      // el auto de seguridad lo anuncia sucesos.js
      if (!r.vsc?.sc && !!r.vsc !== S.vsc) { S.vsc = !!r.vsc; if (S.vsc) { say('sc', 'relator', {}, 2); radio('ing_sc', { has: /Respeta/ }); } else { say('sc_fin', 'relator', {}, 2); } }
      // ---- hitos por vuelta ----
      const lap = p.lap, left = r.laps - lap; if (lap !== S.lap) { const first = S.lap === 0; S.lap = lap; if (!first && lap > 1) {
        if (left === 0 && r.laps > 1) { say(pos === 1 ? 'ultima_lider' : 'ultima', 'relator', {}, 2); if (Math.random() < .5) tec('ultima_tec'); else radio('ing_ultima'); }
        else if (left === 2 && r.laps >= 6) say('ultimas'); else if (r.laps >= 4 && lap === Math.ceil(r.laps / 2) + 1) say('mitad');
        else if (pos === 1 && gb > 3.5 && cool('esc', 90)) say('escapa'); else if (lap % 3 === 0) say('posicion', 'relator', { pos }); } }
      // ---- respiro: solo tras un silencio, alternando voces ----
      const quiet = narr.busy ? 0 : (performance.now() - narr.idleAt) / 1000; if (quiet > S.gapNext && S.t - S.big > 6) { S.gapNext = 11 + Math.random() * 11;
        const n = S.fill++ % 6; const ok = n === 0 ? tec('ritmo') : n === 1 ? say('relleno', 'relator', {}, 0) : n === 2 ? (r.laps >= 5 && r.rc?.canPit?.() ? tec('estrategia') : tec('relleno') || tec('ritmo')) : n === 3 ? (cool('bo', 40) && L.some((c, i) => i && !c.isPlayer && !L[i - 1].isPlayer && gap(L[i - 1], c) < .6) ? say('batalla_otros', 'relator', {}, 0) : say('relleno', 'relator', {}, 0)) : n === 4 ? radio('ing_ritmo', { not: pos === 1 || pos > 6 ? /líder/ : /^$/ }) : say('relleno', 'relator', {}, 0); if (!ok) say('relleno', 'relator', {}, 0); }
    }
  };
}
