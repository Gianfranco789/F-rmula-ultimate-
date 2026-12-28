// FORMULA ULTIMATE — Añadidos discretos del HUD: neumáticos, clima, daños (solo si los hay), boxes, limitador y VSC.
// Tolera que falte cualquiera de los sistemas de simulación.
import { COMPOUNDS } from './tyres.js';
const COL = { blando: '#E10A1E', medio: '#FFD400', duro: '#F3F2EE', intermedio: '#2FA84F', lluvia: '#2C6FD6' }, NOM = { blando: 'Blando', medio: 'Medio', duro: 'Duro', intermedio: 'Intermedio', lluvia: 'Lluvia' };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, R = 17, LEN = 2 * Math.PI * R;
const ICON = {
  seco: '<circle cx="12" cy="12" r="4.6" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" stroke="currentColor" stroke-width="2"/>',
  noche: '<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z" fill="currentColor"/>',
  nublado: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.1 3.5 3.5 0 0 0 7 18z" fill="currentColor"/>',
  lluvia: '<path d="M7 14h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 7.1 3.5 3.5 0 0 0 7 14z" fill="currentColor"/><path d="m8.5 16.5-1.4 4M13 16.5l-1.4 4M17.5 16.5l-1.4 4" stroke="#6FA8E8" stroke-width="2"/>'
};
const CAR = `<svg viewBox="0 0 44 78"><path data-p="fw" d="M4 4h36v7H4z"/><path data-p="body" d="M19 12h6l3 20 5 6v18l-6 8H17l-6-8V38l5-6z"/><path data-p="floor" d="M9 38h3v20H9zM32 38h3v20h-3z"/><path data-p="rw" d="M9 68h26v7H9z"/><path data-p="w0" d="M3 15h8v13H3z"/><path data-p="w1" d="M33 15h8v13h-8z"/><path data-p="w2" d="M2 53h9v14H2z"/><path data-p="w3" d="M33 53h9v14h-9z"/></svg>`;

export function createHudExtras({ root, getRace, toast, audio, isTouch }) {
  root.innerHTML = `<div class="hx-lane"><div class="hx-vsc"><b>VSC</b><span></span></div></div>
  <div class="hx-luz" aria-live="assertive"><i></i><i></i><b></b></div>
  <div class="hx-rad" role="group" aria-label="Radio del equipo"><div class="hr-t"><i>RADIO</i><b></b></div><div class="hr-o"></div><u></u></div>
  <div class="hx-pit"><b></b><div class="hx-cs">${Object.keys(COL).map(k => `<i data-c="${k}" style="--c:${COL[k]}">${NOM[k][0]}</i>`).join('')}</div><small></small></div>
  <div class="hx-row"><div class="hx-dmg">${CAR}</div><div class="hx-wx"><svg viewBox="0 0 24 24"></svg><span></span></div>
  <button type="button" class="hx-ty" aria-label="Neumáticos y boxes"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="${R}" class="bg"/><circle cx="22" cy="22" r="${R}" class="fg" transform="rotate(-90 22 22)" stroke-dasharray="${LEN}"/><circle cx="22" cy="22" r="${R}" class="hd" transform="rotate(-90 22 22)" stroke-dasharray="${LEN}" stroke-dashoffset="${LEN}" style="--l:${LEN}"/><text x="22" y="28.5"></text></svg><div class="hx-w4"><i></i><i></i><i></i><i></i></div><div class="hx-tx"><b></b><span></span></div></button></div>`;
  const q = (s) => root.querySelector(s), E = { vsc: q('.hx-vsc'), vscT: q('.hx-vsc span'), pit: q('.hx-pit'), pitB: q('.hx-pit b'), pitS: q('.hx-pit small'), cs: [...root.querySelectorAll('.hx-cs i')], dmg: q('.hx-dmg'), wx: q('.hx-wx'), wxI: q('.hx-wx svg'), wxT: q('.hx-wx span'), ty: q('.hx-ty'), fg: q('.fg'), tx: q('.hx-ty text'), w4: [...root.querySelectorAll('.hx-w4 i')], b: q('.hx-tx b'), s: q('.hx-tx span') };
  const L = { el: q('.hx-luz'), b: q('.hx-luz b'), st: '', sal: 0 }, RD = { el: q('.hx-rad'), t: q('.hr-t b'), o: q('.hr-o'), u: q('.hx-rad u'), id: 0 };
  // semáforo grande de la parada: rojo mientras trabajan, verde cuando ya podés salir
  function luces(dt) {
    const r = getRace(), c = r?.player.phys.pitCtl; let st = '';
    if (c && c.phase === 'parado') { st = c.window ? 'v' : 'r'; L.sal = 1.6; } else if (c && c.phase === 'salida' && L.sal > 0) { L.sal -= dt; st = 'f'; } else if (!c) L.sal = 0;
    if (st === L.st) return; if (st === 'v') { audio?.beep?.(true); navigator.vibrate?.(60); } L.st = st; L.el.className = 'hx-luz' + (st ? ' show ' + (st === 'r' ? 'r' : 'v') : ''); if (st) L.b.textContent = st === 'r' ? 'Esperá' : st === 'v' ? '¡Acelerá!' : '¡Afuera!';
  }
  // radio: el equipo propone y se contesta con 1, 2 y 3 o tocando
  function radio() {
    const s = getRace()?.suc, k = s?.E.preg, id = k?.id || 0;
    if (id !== RD.id) { RD.id = id; RD.el.classList.toggle('show', !!k); if (k) { RD.t.textContent = k.titulo; RD.o.innerHTML = k.ops.map((o, i) => `<button type="button" data-i="${i}">${isTouch ? '' : `<kbd>${i + 1}</kbd>`}<span><b>${o.txt}</b><small>${o.sub}</small></span></button>`).join(''); audio?.beep?.(false); navigator.vibrate?.(25); } }
    if (k) RD.u.style.transform = `scaleX(${Math.max(0, 1 - k.t / k.dura).toFixed(3)})`;
  }
  function responder(i) { const s = getRace()?.suc; if (!s?.E.preg?.ops[i]) return false; s.elegir(i); audio?.beep?.(true); radio(); return true; }
  RD.o.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); e.preventDefault(); responder(+b.dataset.i); });
  const last = new Map(), set = (el, v) => { if (last.get(el) !== v) { last.set(el, v); el.textContent = v; } };
  let t = 0, wxK = '', order = null, idx = -1;
  // Pedir boxes es una decisión, no un roce: hay que MANTENER P (o el neumático) hasta que se llena el aro. Después se elige goma
  // con un toque corto o tocando la letra, y se cancela manteniendo otra vez.
  const HOLD = 700; let hold = 0, done = false, holdT = 0, hintT = -9e9;
  function holdDone() { done = true; root.classList.remove('hold'); const q = getRace(); if (!q || q.phase !== 'race') return; if (q.pitRequest) { q.pitRequest = null; idx = -1; t = 0; audio?.beep?.(false); toast('Parada cancelada', 'Sigues en pista', '#899096'); } else requestPit(); navigator.vibrate?.(30); }
  function pitBtn(down) {
    const r = getRace();
    if (!down) { const was = hold; clearTimeout(hold); hold = 0; root.classList.remove('hold'); if (was && !done && performance.now() - holdT >= HOLD) { holdDone(); return; } if (!was || done || !r || r.phase !== 'race') return;
      if (r.pitRequest) { cycle(r); return; } const n = performance.now(); if (n - hintT > 2500 && !r.player.phys.inPit) { hintT = n; toast('Boxes', isTouch ? 'Mantén pulsado el neumático para pedir la parada' : 'Mantén pulsada la P para pedir la parada', '#899096'); } return; }
    if (hold || !r || r.phase !== 'race' || r.player.phys.inPit) return; done = false; holdT = performance.now(); root.classList.add('hold');
    hold = setTimeout(holdDone, HOLD);
  }
  function cycle(r) { if (!order) return; idx = (Math.max(0, idx) + 1) % order.length; r.pitRequest = order[idx]; audio?.beep?.(true); t = 0; }
  function choose(k) { const r = getRace(); if (!r?.pitRequest || r.player.phys.inPit || !COMPOUNDS[k] || COMPOUNDS[k].dry && r.rc?.setup?.secos && !r.rc.setup.secos.includes(k)) return; r.pitRequest = k; if (order) idx = Math.max(0, order.indexOf(k)); audio?.beep?.(true); t = 0; }
  function requestPit() {
    const r = getRace(); if (!r || r.phase !== 'race') return; const rc = r.rc, p = r.player.phys;
    if (!rc?.canPit?.()) { toast('Sin parada en boxes', r.timed || r.timeTrial ? 'No hace falta en esta sesión' : 'Este circuito no tiene calle de boxes', '#899096'); return; }
    if (p.inPit || r.pitRequest) return; { const rec = rc.recommend?.() || 'medio', wet = (r.weather?.wet || 0) > .1, dry = rc.setup?.secos || ['blando', 'medio', 'duro'], base = wet ? ['intermedio', 'lluvia', dry.includes('medio') ? 'medio' : dry[0]] : dry; order = [rec, ...base.filter(k => k !== rec)]; idx = 0; }
    r.pitRequest = order && idx < order.length ? order[idx] : null; if (!r.pitRequest) idx = -1; audio?.beep?.(!!r.pitRequest); t = 0;
  }
  E.ty.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); E.ty.setPointerCapture?.(e.pointerId); pitBtn(true); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) E.ty.addEventListener(n, () => pitBtn(false));
  E.ty.addEventListener('contextmenu', e => e.preventDefault());
  for (const i of E.cs) i.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); choose(i.dataset.c); });
  function update(dt) {
    luces(dt); t -= dt; if (t > 0) return; t = .2; const r = getRace(); if (!r) return; const p = r.player.phys, ty = p.tyre, live = r.phase === 'race' || r.phase === 'lights';
    root.classList.toggle('on', live); radio();
    if (ty) { const c = COL[ty.compound] || '#fff', left = clamp(1 - (ty.wear || 0), 0, 1), warn = left < .3; E.ty.style.setProperty('--c', c); E.ty.classList.toggle('warn', warn); E.fg.style.strokeDashoffset = (LEN * (1 - left)).toFixed(1); set(E.tx, NOM[ty.compound]?.[0] || '?'); set(E.b, Math.round(left * 100) + ' %'); set(E.s, ty.laps >= 1 ? `${Math.floor(ty.laps)} ${ty.laps < 2 ? 'vuelta' : 'vueltas'}` : NOM[ty.compound] || '');
      const opt = COMPOUNDS[ty.compound]?.opt || 95; for (let i = 0; i < 4; i++) { const w = ty.w?.[i], T = (w?.temp ?? ty.temp ?? opt) - opt, k = T < -18 ? '#5C9CE0' : T > 22 ? '#E0402F' : T > 12 ? '#E8A33A' : '#C9CDD2'; const el = E.w4[i], v = w?.punct ? '#000' : k; if (last.get(el) !== v) { last.set(el, v); el.style.background = v; } } }
    E.ty.hidden = !ty;
    const W = r.weather; if (W) { const k = W.rain > .08 ? 'lluvia' : W.mode === 'nublado' || W.mode === 'variable' || W.mode === 'lluvia' ? 'nublado' : r.def.hora === 'noche' ? 'noche' : 'seco'; if (k !== wxK) { wxK = k; E.wxI.innerHTML = ICON[k]; }
      const f = W.forecast && W.rain < .08 && W.mode !== 'seco' && W.mode !== 'nublado' ? [30, 60, 90, 120, 180].find(s => W.forecast(s) > .12) : 0; set(E.wxT, W.wet > .06 ? `Agua ${Math.round(W.wet * 100)} %` : f ? `Lluvia en ${f < 60 ? f + ' s' : Math.round(f / 60) + ' min'}` : W.trackT ? `${Math.round(W.trackT)} °C` : ''); } E.wx.hidden = !W;
    const D = p.damage; let any = 0; if (D) { const c = (v) => v > .6 ? '#E10A1E' : v > .25 ? '#F08A1E' : v > .05 ? '#F5C518' : 'rgba(243,242,238,.32)', P = { fw: D.fw, rw: D.rw, floor: D.floor, w0: D.wheelOff?.[0] ? 1 : D.susp?.[0], w1: D.wheelOff?.[1] ? 1 : D.susp?.[1], w2: D.wheelOff?.[2] ? 1 : D.susp?.[2], w3: D.wheelOff?.[3] ? 1 : D.susp?.[3] }; for (const k in P) { const v = P[k] || 0; any = Math.max(any, v); const el = E['d_' + k] ||= q(`[data-p=${k}]`), col = c(v); if (last.get(el) !== col) { last.set(el, col); el.style.fill = col; } } } E.dmg.classList.toggle('show', any > .05);
    const pr = r.pitRequest, lim = p.inPit; E.pit.classList.toggle('show', !!(pr || lim)); E.pit.classList.toggle('lim', !!lim);
    if (lim) { const st = p.pitCtl?.phase === 'parado'; set(E.pitB, st ? `Parada ${(p.pitCtl.stopped || 0).toFixed(1).replace('.', ',')} s` : 'Limitador 80'); const k = p.pitCtl; set(E.pitS, !st || !k.human ? '' : k.salida === 'mal' ? 'Muy pronto: un segundo más' : k.window ? '¡Acelerá!' : k.salida ? '' : 'Acelerá con la luz verde y salís antes'); } else if (pr) { set(E.pitB, 'Boxes esta vuelta'); const n = r.track.N, d = ((r.track.pit.inI - p.index + n) % n) * r.track.ds; set(E.pitS, d < 1000 ? `Entrada a ${Math.round(d / 10) * 10} m` : isTouch ? 'Toca la goma que quieras · mantén el neumático para cancelar' : 'P cambia de goma · mantén P para cancelar'); }
    const sel = lim ? p.pitCtl?.compound : pr; for (const i of E.cs) { i.classList.toggle('on', i.dataset.c === sel); const no = !!(COMPOUNDS[i.dataset.c].dry && r.rc?.setup?.secos && !r.rc.setup.secos.includes(i.dataset.c)); if (i.hidden !== no) i.hidden = no; }
    const v = r.vsc; E.vsc.classList.toggle('show', !!v); if (v) set(E.vscT, v.limit ? `Máximo ${Math.round(v.limit * 3.6)} km/h` : 'Reduce, sin adelantar');
  }
  return { update, requestPit, pitBtn, responder };
}
