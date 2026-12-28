// FORMULA ULTIMATE — Torre de posiciones única (izquierda): estilo cronometraje de retransmisión, diseño propio.
// Carrera: intervalo ↔ líder, con la última vuelta de cada piloto unos segundos cada poco. Sesiones cronometradas: solo
// tiempos. Los huecos salen de los pasos reales por 24 puntos de control, no de una estimación por velocidad.
// Incluye el añadido «tiempo de vuelta» junto al velocímetro (en pantallas bajas se acopla al pie de la torre).
const K = 24, RING = K * 4, TITLES = { intervalo: 'Intervalo', lider: 'Al líder', vuelta: 'Última vuelta', mejor: 'Mejor vuelta' };
const COMP = { blando: ['B', '#E10A1E'], medio: ['M', '#FFD400'], duro: ['D', '#F3F2EE'], intermedio: ['I', '#2FA84F'], lluvia: ['L', '#4C8BE8'] };
export const TOWER_MODES = ['auto', 'intervalo', 'lider', 'vuelta'];
const SEQ = [['intervalo', 12], ['vuelta', 4], ['lider', 12], ['vuelta', 4]];
const FLAGS = { amarilla: ['Amarilla', 'y'], doble_amarilla: ['Doble amarilla', 'y'], azul: ['Azul', 'b'], blanca: ['Blanca', 'w'], bn: ['Advertencia', 'w'], aceite: ['Resbaladiza', 'y'], cuadros: ['Final', 'c'], verde: ['Verde', 'g'] };

export function createTower({ root, lapEl, getRace, settings, fmt, fsec, clock, crest, color, gapSeconds, stageBest }) {
  root.innerHTML = `<div class="tw-top"><i class="tw-fu">FU</i><span class="tw-k"></span><b class="tw-lap"></b></div><div class="tw-st"><span class="tw-ttl"></span><em></em></div><div class="tw-rows"></div><div class="tw-sec"><i></i><i></i><i></i></div>`;
  lapEl.innerHTML = '<b></b><span></span>'; const home = lapEl.parentElement;
  const q = (s) => root.querySelector(s), E = { k: q('.tw-k'), lap: q('.tw-lap'), st: q('.tw-st'), ttl: q('.tw-ttl'), flag: q('.tw-st em'), rows: q('.tw-rows'), sec: [...root.querySelectorAll('.tw-sec i')], lt: lapEl.querySelector('b'), ld: lapEl.querySelector('span') };
  const txt = (e, v) => { if (e._t !== v) { e._t = v; e.textContent = v; } }, cls = (e, c, on) => { if (e['_' + c] !== on) { e['_' + c] = on; e.classList.toggle(c, on); } };
  let R = null, tick = 0, col = '', rowH = 25, cap = 22, docked = false;

  function build(r) {
    E.rows.textContent = ''; R = { r, cars: new Map(), seq: 0, st: 0, sMe: [Infinity, Infinity, Infinity], sAll: [Infinity, Infinity, Infinity], ref: null, cur: new Float32Array(K).fill(-1), d: NaN, hold: 0, holdT: '', holdC: '', holdD: '', laps: 0 }; col = '';
    for (const c of r.cars) {
      const e = document.createElement('div'); e.className = 'tw-r' + (c.isPlayer ? ' me' : ''); e.style.setProperty('--tc', color(c.team));
      e.innerHTML = `<b></b><i class="cr">${crest(c.team)}</i><span class="nm">${c.team.abrev}</span><u></u><s></s><em></em>`; E.rows.append(e);
      const k = e.children; R.cars.set(c, { e, p: k[0], mk: k[3], ty: k[4], v: k[5], ck: -1, t: new Float32Array(RING).fill(-1), s0: -1, pos: 0, fl: 0 });
    }
    for (let s = 0; s < 3; s++) mark(s, 0, ''); measure();
  }
  // filas que caben sobre los subtítulos; en móvil, por encima de la zona de dirección
  function measure() {
    const H = innerHeight, small = H < 521, n = R ? R.r.cars.length : 20;
    if (small !== docked) { docked = small; (small ? root : home).append(lapEl); lapEl.classList.toggle('dock', small); }
    const clk = R?.r.timed || R?.r.timeTrial, free = small ? H * .66 - 78 - (clk ? 20 : 0) : H - 12 - 100 - 62 - (clk ? 34 : 0); rowH = small ? 17 : Math.max(20, Math.min(26, Math.floor(free / n)));
    cap = Math.max(5, Math.floor((free - 6) / rowH)); if (settings.hudLevel === 'esencial') cap = Math.min(cap, small ? 5 : 7); root.style.setProperty('--rh', rowH + 'px');
  }
  // paso por los puntos de control: instante interpolado
  function sample(r) {
    const N = r.track.N, seg = N / K;
    for (const [c, m] of R.cars) {
      const p = c.phys, g = p.progress + (p.frac || 0), k = Math.floor(g / seg); if (k <= m.ck) { if (k < m.ck - 2) m.ck = k; continue; }
      const back = (g - k * seg) * r.track.ds / Math.max(8, p.v), t = r.time - Math.min(back, .5); for (let j = Math.max(m.ck + 1, k - 3); j <= k; j++) if (j >= 0) m.t[j % RING] = t; m.ck = k;
      if (k < 0) continue; const i = k % K;
      if (i % 8 === 0) {
        const s = (i / 8 + 2) % 3;
        if (m.s0 >= 0) { const d = t - m.s0, ok = !p.tl?.lapInvalid || i === 0; if (ok && d > 4) { const pb = d < R.sMe[s], ab = d <= R.sAll[s]; if (ab) R.sAll[s] = d; if (c.isPlayer) { if (pb) R.sMe[s] = d; mark(s, d, ab ? 'v' : pb ? 'g' : 'n'); } } else if (c.isPlayer) mark(s, d, 'x'); }
        m.s0 = t; if (c.isPlayer && s === 0) { mark(1, 0, ''); mark(2, 0, ''); }
      }
      if (c.isPlayer && i > 0) { const lt = t - p.lapStart; if (lt > 0) { R.cur[i] = lt; R.d = R.ref && R.ref[i] > 0 ? lt - R.ref[i] : NaN; } }
    }
  }
  function mark(s, d, c) { const e = E.sec[s]; e.dataset.c = c; txt(e, d ? fsec(d, 1) : 'S' + (s + 1)); }
  // vuelta cerrada del jugador: si es la mejor, pasa a ser la referencia de la diferencia en vivo
  function lapDone(p) {
    const L = p.lapTimes, i = L.length - 1, lt = L[i], ok = p.lapValid?.[i] !== false; let b = Infinity; for (let k = 0; k < i; k++) if (p.lapValid?.[k] !== false && L[k] < b) b = L[k];
    R.holdT = fmt(lt); R.holdC = !ok ? 'x' : lt < b ? 'g' : 'r'; R.holdD = !ok ? 'Anulada' : isFinite(b) ? (lt < b ? '−' : '+') + fsec(Math.abs(lt - b), 3) : ''; R.hold = 3.5;
    if (ok && lt < b) R.ref = R.cur.slice(); R.cur.fill(-1); R.d = NaN;
  }
  function gap(a, b) { // segundos de b respecto a a, medidos en el último punto por el que han pasado los dos
    const m = R.cars.get(a), n = R.cars.get(b), k = n.ck; if (k >= 1 && k <= m.ck && m.ck - k < RING) { const x = m.t[k % RING], y = n.t[k % RING]; if (x >= 0 && y >= x && y - x < 400) return y - x; } return Math.max(0, gapSeconds(a, b));
  }
  function mode(r, S) {
    if (r.timed || r.timeTrial) return 'mejor'; const w = settings.towerMode || 'auto'; if (w !== 'auto') return w;
    const i = S.indexOf(r.player), duel = r.phase === 'race' && r.time > 8 && (i > 0 && !S[i - 1].dnf && gap(S[i - 1], r.player) < 1 || i < S.length - 1 && !S[i + 1].dnf && gap(r.player, S[i + 1]) < 1); if (duel) { R.seq = 0; R.st = 0; return 'intervalo'; }
    let m = SEQ[R.seq][0]; if (m === 'vuelta' && !S.some(c => c.phys.lapTimes.length)) { R.seq = (R.seq + 1) % 4; R.st = 0; m = SEQ[R.seq][0]; } return m;
  }
  function value(c, i, S, r, m) {
    const p = c.phys; if (c.dnf) return 'OUT'; if (c.dsq) return 'DSQ';
    if (m === 'mejor') { if (r.timeTrial) return fmt(p.bestLap); if (c.eliminated) return 'ELIM.'; const b = stageBest(c, r.timed), b0 = stageBest(S[0], r.timed); return !isFinite(b) ? (c.garage ? 'BOX' : 'Sin tiempo') : i === 0 ? fmt(b) : '+' + fsec(b - b0, 3); }
    if (p.inPit) return 'BOX'; if (m === 'vuelta') { const L = p.lapTimes; return L.length ? fmt(L[L.length - 1]) : '—'; }
    if (i === 0) return m === 'lider' ? 'Líder' : 'Intervalo'; const a = m === 'lider' ? S[0] : S[i - 1]; if (a.dnf || r.phase === 'intro' || r.phase === 'lights') return '—';
    if (p.finished && a.phys.finished) return '+' + fsec(p.finishTime - a.phys.finishTime, 3); const down = Math.floor((a.phys.progress - p.progress) / r.track.N); if (down >= 1) return `+${down} V`; let g = gap(a, c); if (m === 'lider') for (let j = 1; j < i; j++) if (!S[j].dnf && !S[j].phys.inPit) g = Math.max(g, gap(a, S[j])); return '+' + fsec(g, g < 100 ? 3 : 1);
  }
  function update(dt) {
    const r = getRace(); if (!r) return; if (!R || R.r !== r) build(r); const p = r.player.phys;
    if (r.phase === 'race' || r.phase === 'finish') sample(r); if (p.lapTimes.length !== R.laps) { const up = p.lapTimes.length > R.laps; R.laps = p.lapTimes.length; if (up) lapDone(p); }
    // tiempo de vuelta del añadido
    const on = settings.lapHud !== false && settings.hudLevel !== 'esencial' && r.phase === 'race'; cls(lapEl, 'on', on);
    if (on) {
      R.hold -= dt; if (R.hold > 0) { txt(E.lt, R.holdT); txt(E.ld, R.holdD); lapEl.dataset.c = R.holdC; }
      else { const t = p.lap >= 1 ? r.time - p.lapStart : 0, bad = !!p.tl?.lapInvalid, d = R.d; txt(E.lt, t > .05 ? fmt(t).slice(0, -2) : '0:00,0'); txt(E.ld, bad ? 'Anulada' : isFinite(d) ? (d < 0 ? '−' : '+') + fsec(Math.abs(d), 2) : ''); lapEl.dataset.c = bad ? 'x' : isFinite(d) ? (d < 0 ? 'g' : 'r') : ''; }
    }
    R.st += dt; if (R.st > SEQ[R.seq][1]) { R.st = 0; R.seq = (R.seq + 1) % 4; }
    tick -= dt; if (tick > 0) return; tick = .25; const S = r.sorted; if (!S?.length) return; measure();
    // cabecera: vuelta o reloj de la sesión, y estado de pista
    if (r.timeTrial) { txt(E.k, 'Contrarreloj'); txt(E.lap, `V${Math.max(1, p.lap)}`); } else if (r.timed) { txt(E.k, r.timed.label()); txt(E.lap, r.timed.flag ? 'Final' : clock(r.timed.left)); } else { txt(E.k, 'Vuelta'); txt(E.lap, `${Math.min(Math.max(1, p.lap), r.laps)}/${r.laps}`); }
    const f = r.vsc?.sc ? ['SC' + (r.vsc.limit ? ` · ${Math.round(r.vsc.limit * 3.6)} km/h` : ''), 'y'] : r.vsc ? ['VSC' + (r.vsc.limit ? ` · ${Math.round(r.vsc.limit * 3.6)} km/h` : ''), 'y'] : FLAGS[r.flags?.shown]; E.st.dataset.f = f ? f[1] : ''; txt(E.flag, f ? f[0] : '');
    const m = mode(r, S); if (m !== col) { col = m; txt(E.ttl, TITLES[m]); E.rows.classList.remove('flip'); void E.rows.offsetWidth; E.rows.classList.add('flip'); }
    cls(root, 'clk', !!(r.timed || r.timeTrial));
    // quién sale: todos si caben; si no, los de cabeza y una ventana alrededor del jugador
    const n = S.length, me = S.indexOf(r.player); let head = n, lo = n, end = n; if (n > cap) { head = cap >= 9 ? 3 : 1; const w = cap - head; lo = Math.max(head, Math.min(n - w, me - (w >> 1))); end = lo + w; }
    let fast = null, fb = Infinity; if (!r.timed && !r.timeTrial) for (const c of S) if (c.phys.bestLap < fb) { fb = c.phys.bestLap; fast = c; }
    let y = 0;
    S.forEach((c, i) => {
      const g = R.cars.get(c); if (!g) return; const vis = i < head || i >= lo && i < end; cls(g.e, 'off', !vis); if (!vis) { g.pos = i + 1; return; }
      if (i === lo && lo > head) y += 6; const ty = `translateY(${y}px)`; if (g._y !== ty) { g._y = ty; g.e.style.transform = ty; } y += rowH;
      if (g.pos && g.pos !== i + 1 && r.phase === 'race' && r.time > 3) { g.fl = 1.4; g.e.dataset.d = i + 1 < g.pos ? 'u' : 'd'; } g.pos = i + 1; if (g.fl > 0) { g.fl -= .25; if (g.fl <= 0) delete g.e.dataset.d; }
      txt(g.p, String(i + 1)); const v = value(c, i, S, r, m); txt(g.v, v); cls(g.e, 'out', v === 'OUT' || v === 'ELIM.'); cls(g.e, 'box', v === 'BOX');
      const pen = c.phys.penalty || 0; txt(g.mk, pen ? `+${fsec(pen, pen % 1 ? 1 : 0)}s` : ''); cls(g.e, 'fast', c === fast); const t = COMP[c.phys.tyre?.compound]; txt(g.ty, t ? t[0] : ''); if (t && g._c !== t[1]) { g._c = t[1]; g.ty.style.color = t[1]; }
    });
    const h = y + 'px'; if (E.rows._h !== h) { E.rows._h = h; E.rows.style.height = h; }
  }
  return { update, get mode() { return col; }, cycle() { tick = 0; return TOWER_MODES[(TOWER_MODES.indexOf(settings.towerMode || 'auto') + 1) % 4]; } };
}
