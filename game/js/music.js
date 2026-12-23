// FORMULA ULTIMATE — Banda sonora original de los menús «Parrilla 26» (WebAudio, 100 % sintetizada, sin muestras).
//
// Composición propia: electrónica de 128 BPM en Re menor, 72 compases (~2 min 15 s) con arreglo completo:
//   intro (pads, campanas FM, arpegio filtrado) → groove (bombo, bajo rodante con sidechain, plucks con delay ping-pong)
//   → build (redoble, riser, filtro que se abre) → drop (acordes supersaw anchos, lead con gancho, impacto y crash)
//   → breakdown (pads abiertos y melodía de campanas) → build 2 → drop 2 → outro que enlaza sin corte con la intro.
//
// Se renderiza en diferido con OfflineAudioContext, en 9 bloques de 8 compases (15 s) generados en momentos de reposo
// del hilo principal: la carga del juego no se bloquea y la reproducción arranca en cuanto existe el primer bloque.
// Cada bloque se renderiza con 4 s de cola (reverb por convolución con respuesta al impulso generada, delays) y esa
// cola se suma al principio del bloque siguiente; la cola del último se suma a una copia del primero, de modo que el
// bucle es continuo (sin clic ni corte de reverb). Si OfflineAudioContext no existe o falla, o el primer bloque aún
// no está listo, suena el motor en tiempo real (LiveLoop) y se pasa al tema renderizado con un fundido cruzado.

const BPM = 128, BEAT = 60 / BPM, BAR = BEAT * 4, S16 = BEAT / 4;
const BARS = 72, CHUNK_BARS = 8, NCHUNK = BARS / CHUNK_BARS, TAIL = 4;
const CHUNK_DUR = CHUNK_BARS * BAR;          // 15 s exactos a 128 BPM
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---------------- partitura ----------------
const SECTIONS = [['intro', 0], ['groove', 8], ['build', 24], ['drop', 32], ['break', 48], ['build2', 56], ['drop2', 60], ['outro', 68]];
function sectionOf(bar) { let s = SECTIONS[0]; for (const x of SECTIONS) if (bar >= x[1]) s = x; return { name: s[0], start: s[1], lb: bar - s[1] }; }
// progresiones (un acorde por compás; n2 = cambio en la segunda mitad del compás)
const PA = [{ r: 38, n: [57, 60, 64, 65, 69] }, { r: 34, n: [57, 60, 62, 65, 70] }, { r: 43, n: [58, 62, 65, 69] }, { r: 45, n: [57, 62, 64, 69], n2: [57, 61, 64, 69] }];
const PB = [{ r: 34, n: [58, 62, 65, 72] }, { r: 36, n: [60, 64, 67, 74] }, { r: 33, n: [57, 60, 64, 67] }, { r: 38, n: [57, 62, 65, 69] }];
const PC = [{ r: 43, n: [58, 62, 65, 69] }, { r: 34, n: [57, 62, 65, 70] }, { r: 41, n: [57, 60, 65, 67] }, { r: 36, n: [60, 65, 67, 72], n2: [60, 64, 67, 72] }];
function chordAt(bar) {
  const s = sectionOf(bar).name;
  const P = s === 'drop' || s === 'drop2' || s === 'outro' ? PB : s === 'break' || s === 'build2' ? PC : PA;
  return P[bar % 4];
}
// gancho del drop: [paso de semicorchea, nota MIDI, duración en semicorcheas]
const HOOK = [
  [[0, 74, 3], [3, 77, 3], [6, 81, 2], [8, 79, 2], [10, 77, 2], [12, 74, 4]],
  [[0, 76, 3], [3, 79, 3], [6, 84, 2], [8, 82, 2], [10, 81, 2], [12, 79, 4]],
  [[0, 81, 3], [3, 76, 3], [6, 77, 2], [8, 76, 2], [10, 72, 2], [12, 74, 4]],
  [[0, 77, 6], [6, 76, 2], [8, 74, 8]]
];
const HOOK_ALT = [HOOK[0], HOOK[1], [[0, 81, 3], [3, 84, 3], [6, 86, 2], [8, 84, 2], [10, 81, 2], [12, 79, 4]], [[0, 81, 8], [8, 77, 4], [12, 74, 4]]];
// melodía de campanas del breakdown (dos frases; la segunda, una octava arriba con final suspendido)
const BREAK_MEL = [
  [[0, 74, 6], [6, 72, 2], [8, 70, 4], [12, 69, 4]],
  [[0, 70, 6], [6, 69, 2], [8, 65, 8]],
  [[0, 69, 6], [6, 67, 2], [8, 65, 4], [12, 64, 4]],
  [[0, 67, 8], [8, 64, 4], [12, 67, 4]],
  [[0, 86, 6], [6, 84, 2], [8, 82, 4], [12, 81, 4]],
  [[0, 82, 6], [6, 81, 2], [8, 77, 8]],
  [[0, 81, 6], [6, 79, 2], [8, 77, 4], [12, 76, 4]],
  [[0, 79, 4], [4, 81, 12]]
];
const ARP = [0, 2, 3, 1, 2, 4, 3, 1, 0, 2, 4, 3, 2, 1, 3, 4];
const kickSteps = (bar) => {
  const { name, lb } = sectionOf(bar);
  if (name === 'intro') return lb < 4 ? [] : lb === 7 ? [0, 4, 8] : [0, 4, 8, 12];
  if (name === 'build') return lb === 7 ? [] : [0, 4, 8, 12];
  if (name === 'break') return [];
  if (name === 'build2') return lb < 2 ? [0, 8] : lb === 2 ? [0, 4, 8, 12] : [];
  if (name === 'outro') return lb === 3 ? [0, 4, 8] : [0, 4, 8, 12];
  return [0, 4, 8, 12];
};
// frecuencia de corte de pads/supersaw según el punto del arreglo (compás fraccionario)
function cutAt(b) {
  const { name, start } = sectionOf(Math.floor(b)), x = b - start;
  const exp = (a, z, k) => a * Math.pow(z / a, Math.max(0, Math.min(1, k)));
  switch (name) {
    case 'intro': return exp(750, 2200, x / 8);
    case 'groove': return exp(1500, 2600, x / 16);
    case 'build': return exp(1400, 9000, x / 8);
    case 'drop': return 10500;
    case 'break': return exp(1100, 2800, x / 8);
    case 'build2': return exp(1600, 9500, x / 4);
    case 'drop2': return 11000;
    case 'outro': return exp(6500, 500, x / 4);
  }
  return 2000;
}

// ---------------- recursos compartidos (independientes del contexto) ----------------
function makeAssets(sr) {
  const r = rng(2026);
  const white = new AudioBuffer({ numberOfChannels: 1, length: sr * 2, sampleRate: sr });
  const w = white.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = r() * 2 - 1;
  const white2 = new AudioBuffer({ numberOfChannels: 1, length: sr * 2, sampleRate: sr });
  const w2 = white2.getChannelData(0); for (let i = 0; i < w2.length; i++) w2[i] = r() * 2 - 1;
  return { white, white2, ir: makeIR(sr, 3.2, 2.5, 7), irShort: makeIR(sr, 1.2, .9, 11) };
}
// respuesta al impulso estéreo: predelay, reflexiones tempranas y cola decorrelada con amortiguación de agudos
export function makeIR(sr, secs, rt60, seed) {
  const len = Math.floor(sr * secs), pre = Math.floor(.018 * sr);
  const b = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch), r = rng(seed * 97 + ch * 31 + 1);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sr;
      const a = .07 + .88 * Math.exp(-t * 2.4);            // el filtro se cierra con el tiempo: cola más oscura
      lp += a * ((r() * 2 - 1) - lp);
      const fadeIn = Math.min(1, t / .006);
      d[i] = lp * Math.exp(-6.9 * t / rt60) * fadeIn;
    }
    for (let k = 0; k < 9; k++) { const idx = pre + Math.floor((.003 + r() * .075) * sr); if (idx < len) d[idx] += (r() < .5 ? -1 : 1) * (.55 - k * .05); }
  }
  return b;
}

// ---------------- estudio por bloque (un OfflineAudioContext) ----------------
class Rig {
  constructor(ctx, A) {
    this.ctx = ctx; this.A = A; this.r = rng(1);
    const g = (v, dest) => { const n = ctx.createGain(); n.gain.value = v; if (dest) n.connect(dest); return n; };
    this.g = g;
    // salida: recorte suave sin estado (igual en todos los bloques, de modo que las costuras no cambian)
    const clip = ctx.createWaveShaper(), cc = new Float32Array(2048);
    for (let i = 0; i < cc.length; i++) { const x = (i / 1023.5 - 1) * 1.25, ax = Math.abs(x); cc[i] = Math.sign(x) * (ax < .72 ? ax : .72 + .26 * Math.tanh((ax - .72) / .26)); }
    clip.curve = cc; clip.oversample = '2x'; clip.connect(ctx.destination);
    const pre = g(.8, clip);
    const ls = ctx.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 95; ls.gain.value = -2.5;
    const hs = ctx.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 5200; hs.gain.value = 4.5;
    ls.connect(hs); hs.connect(pre);
    this.out = g(.56, ls);
    // batería: saturación suave para pegada
    const sh = ctx.createWaveShaper(); const c = new Float32Array(1024);
    for (let i = 0; i < c.length; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * 1.6) / Math.tanh(1.6); }
    sh.curve = c; sh.connect(this.out); this.drums = g(.8, sh);
    // bus con sidechain (bajo, pads, acordes)
    this.duck = g(1, this.out);
    this.lead = g(1, this.out);
    // reverb por convolución
    const verb = ctx.createConvolver(); verb.buffer = A.ir;
    const vhp = ctx.createBiquadFilter(); vhp.type = 'highpass'; vhp.frequency.value = 220;
    this.rv = g(1, vhp); vhp.connect(verb); verb.connect(g(.85, this.out));
    // delay ping-pong a corchea con puntillo, filtrado
    const dl = ctx.createDelay(2), dr = ctx.createDelay(2); dl.delayTime.value = dr.delayTime.value = BEAT * .75;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4800;
    this.dl = g(1, hp); hp.connect(lp); lp.connect(dl);
    const fl = g(.46, dr), fr = g(.46, dl); dl.connect(fl); dr.connect(fr);
    const pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner(); pl.pan.value = -.75; pr.pan.value = .75;
    dl.connect(pl); dr.connect(pr); const dOut = g(.55, this.out); pl.connect(dOut); pr.connect(dOut); dOut.connect(g(.25, this.rv));
    // sierras con fase aleatoria (evita el pico de arranque de muchas voces en fase)
    this.saws = [];
    for (let k = 0; k < 8; k++) {
      const N = 80, re = new Float32Array(N), im = new Float32Array(N), ph = this.r() * Math.PI * 2;
      for (let h = 1; h < N; h++) { re[h] = Math.sin(h * ph) / h; im[h] = Math.cos(h * ph) / h; }
      this.saws.push(ctx.createPeriodicWave(re, im));
    }
  }
  osc(f, t, end, type = 'sine', det = 0) {
    const o = this.ctx.createOscillator();
    if (type === 'saw') o.setPeriodicWave(this.saws[(this.r() * 8) | 0]); else o.type = type;
    o.frequency.value = f; o.detune.value = det; o.start(Math.max(0, t)); o.stop(end); return o;
  }
  env(gp, t, a, peak, holdEnd, tc) {
    gp.setValueAtTime(0, t); gp.linearRampToValueAtTime(peak, t + a);
    if (holdEnd > t + a) gp.setValueAtTime(peak, holdEnd);
    gp.setTargetAtTime(0, Math.max(t + a, holdEnd), tc);
  }
  pan(p, dest) { const n = this.ctx.createStereoPanner(); n.pan.value = p; n.connect(dest); return n; }
  noise(t, { f = 1000, type = 'bandpass', q = 1, peak = .2, a = .001, tc = .05, dest = this.out, white2 = false, pan = 0, send = 0, len }) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = white2 ? this.A.white2 : this.A.white;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const gg = ctx.createGain(); this.env(gg.gain, t, a, peak, t + a, tc);
    s.connect(fl); fl.connect(gg);
    const d = pan ? this.pan(pan, dest) : dest; gg.connect(d);
    if (send) gg.connect(this.g(send, this.rv));
    s.start(t, this.r() * 1.2); s.stop(t + (len || a + tc * 7) + .02);
    return { fl, gg };
  }
  // ---- batería ----
  kick(t, v = 1) {
    const o = this.osc(180, t, t + .8), gg = this.ctx.createGain();
    o.frequency.setValueAtTime(185, t); o.frequency.exponentialRampToValueAtTime(54, t + .065); o.frequency.exponentialRampToValueAtTime(43, t + .35);
    gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(v, t + .0015); gg.gain.setTargetAtTime(0, t + .06, .12);
    o.connect(gg); gg.connect(this.drums);
    this.noise(t, { f: 3800, type: 'highpass', q: .7, peak: .28 * v, a: .0005, tc: .004, dest: this.drums });
  }
  sidechain(dp, t, depth = .18) { dp.setTargetAtTime(depth, t, .003); dp.setTargetAtTime(1, t + .045, .075); }
  clap(t, v = 1) {
    for (let i = 0; i < 3; i++) this.noise(t + i * .011, { f: 1350, q: 1.2, peak: .3 * v, a: .0008, tc: .007, dest: this.drums, white2: i === 1 });
    this.noise(t + .03, { f: 1350, q: .9, peak: .26 * v, a: .001, tc: .055, dest: this.drums, send: .35 });
  }
  snare(t, v = 1, pitch = 0) {
    const o = this.osc(200 + pitch, t, t + .25, 'triangle'), gg = this.ctx.createGain();
    o.frequency.setValueAtTime(215 + pitch, t); o.frequency.exponentialRampToValueAtTime(165 + pitch * .8, t + .06);
    this.env(gg.gain, t, .001, .28 * v, t + .001, .045); o.connect(gg); gg.connect(this.drums);
    this.noise(t, { f: 1900 + pitch * 4, type: 'highpass', q: .6, peak: .2 * v, a: .001, tc: .06, dest: this.drums, send: .25 });
  }
  hat(t, v = 1, open = false, pan = 0) {
    this.noise(t, { f: 7600, type: 'highpass', q: .8, peak: (open ? .15 : .2) * v, a: .0008, tc: open ? .11 : .024, dest: this.drums, pan, send: open ? .08 : 0 });
    this.noise(t, { f: 11000, q: 1.4, peak: .09 * v, a: .0008, tc: open ? .08 : .018, dest: this.drums, white2: true, pan });
  }
  shaker(t, v = 1, pan = 0) { this.noise(t, { f: 6200, q: 1.6, peak: .085 * v, a: .004, tc: .03, dest: this.drums, pan }); }
  crash(t, v = 1) {
    this.noise(t, { f: 4200, type: 'highpass', q: .6, peak: .14 * v, a: .001, tc: .65, dest: this.out, pan: -.35, send: .4, len: 4 });
    this.noise(t, { f: 5200, type: 'highpass', q: .6, peak: .14 * v, a: .001, tc: .6, dest: this.out, pan: .35, white2: true, send: .4, len: 4 });
  }
  impact(t, v = 1) {
    const o = this.osc(70, t, t + 2.5), gg = this.ctx.createGain();
    o.frequency.setValueAtTime(78, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.4);
    this.env(gg.gain, t, .003, .45 * v, t + .05, .42); o.connect(gg); gg.connect(this.out);
    this.noise(t, { f: 420, type: 'lowpass', q: .8, peak: .32 * v, a: .002, tc: .22, dest: this.out, send: .7, len: 2 });
  }
  riser(t, dur, v = 1) {
    for (const [p, w2] of [[-.55, false], [.55, true]]) {
      const n = this.noise(t, { f: 300, q: 1.6, peak: 0, a: .01, tc: 1, dest: this.out, pan: p, white2: w2, send: .35, len: dur });
      n.fl.frequency.setValueAtTime(260, t); n.fl.frequency.exponentialRampToValueAtTime(7500, t + dur);
      const gp = n.gg.gain; gp.cancelScheduledValues(t); gp.setValueAtTime(0, t); gp.linearRampToValueAtTime(.16 * v, t + dur * .97); gp.linearRampToValueAtTime(0, t + dur);
    }
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    const gg = this.ctx.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(.035 * v, t + dur * .97); gg.gain.linearRampToValueAtTime(0, t + dur);
    for (const det of [-14, 14]) { const o = this.osc(110, t, t + dur + .01, 'saw', det); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + dur); o.connect(lp); }
    lp.connect(gg); gg.connect(this.out); gg.connect(this.g(.4, this.rv));
  }
  downlifter(t, dur, v = 1) {
    const n = this.noise(t, { f: 6000, q: 1.2, peak: .13 * v, a: .01, tc: dur / 3, dest: this.out, send: .5, len: dur + .5 });
    n.fl.frequency.setValueAtTime(7000, t); n.fl.frequency.exponentialRampToValueAtTime(250, t + dur);
  }
  revCym(t, dur, v = 1) {
    const n = this.noise(t, { f: 5000, type: 'highpass', q: .6, peak: 0, a: .01, tc: 1, dest: this.out, send: .3, len: dur });
    const gp = n.gg.gain; gp.cancelScheduledValues(t); gp.setValueAtTime(.0001, t); gp.exponentialRampToValueAtTime(.13 * v, t + dur * .98); gp.linearRampToValueAtTime(0, t + dur);
  }
  // ---- instrumentos ----
  bass(t, m, len, cut, v = 1, a = .003) {
    const f = mtof(m), end = t + len + .3, lp = this.ctx.createBiquadFilter(), gg = this.ctx.createGain(), gs = this.ctx.createGain();
    lp.type = 'lowpass'; lp.Q.value = 3.5; lp.frequency.setValueAtTime(cut * 2.6, t); lp.frequency.setTargetAtTime(cut, t, .05);
    this.osc(f, t, end, 'saw', -7).connect(lp); this.osc(f, t, end, 'saw', 7).connect(lp);
    lp.connect(gg); this.env(gg.gain, t, a, .14 * v, t + len * .85, .025); gg.connect(this.duck);
    this.osc(f / 2, t, end, 'sine').connect(gs); this.env(gs.gain, t, a, .2 * v, t + len * .85, .025); gs.connect(this.duck);
  }
  pad(t, notes, len, c0, c1, v = 1) {
    const ctx = this.ctx, lp = ctx.createBiquadFilter(), gg = ctx.createGain(), end = t + len + 2;
    lp.type = 'lowpass'; lp.Q.value = .6; lp.frequency.setValueAtTime(c0, t); lp.frequency.exponentialRampToValueAtTime(Math.max(60, c1), t + len);
    const P = [-.85, -.45, 0, .45, .85].map(p => this.pan(p, lp));
    notes.forEach((m, i) => {
      const f = mtof(m - 12);
      this.osc(f, t, end, 'saw', -9).connect(P[i % 2 ? 0 : 1]);
      this.osc(f, t, end, 'saw', 9).connect(P[i % 2 ? 4 : 3]);
      this.osc(f * 2, t, end, 'triangle', 3).connect(P[2]);
    });
    lp.connect(gg);
    this.env(gg.gain, t, Math.min(.9, len * .3), .065 * v, t + len - .05, .35);
    gg.connect(this.duck); gg.connect(this.g(.6, this.rv));
  }
  supersaw(t, notes, len, c0, c1, v = 1, octave = false) {
    const ctx = this.ctx, lp = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter(), gg = ctx.createGain(), end = t + len + .75;
    lp.type = 'lowpass'; lp.Q.value = .9; lp.frequency.setValueAtTime(c0, t); lp.frequency.exponentialRampToValueAtTime(Math.max(80, c1), t + len);
    hp.type = 'highpass'; hp.frequency.value = 190;
    const P = [-.8, .8, -.5, 0, .5, -.25, .25].map(p => this.pan(p, lp));
    const det = [-23, 23, -14, 0, 14, -6, 6];
    const all = octave ? [...notes, notes[notes.length - 1] + 12, notes[1] + 12] : notes;
    for (const m of all) det.forEach((d, i) => this.osc(mtof(m), t, end, 'saw', d + (this.r() - .5) * 3).connect(P[i]));
    lp.connect(hp); hp.connect(gg);
    this.env(gg.gain, t, .012, .034 * v, t + len - .03, .12);
    gg.connect(this.duck); gg.connect(this.g(.35, this.rv));
  }
  pluck(t, m, v = 1, cut = 3000, pan = 0) {
    const ctx = this.ctx, lp = ctx.createBiquadFilter(), gg = ctx.createGain(), end = t + .7;
    lp.type = 'lowpass'; lp.Q.value = 2.5; lp.frequency.setValueAtTime(cut * 1.4, t); lp.frequency.setTargetAtTime(Math.max(300, cut * .22), t, .055);
    this.osc(mtof(m), t, end, 'square').connect(lp); this.osc(mtof(m), t, end, 'saw', 8).connect(lp);
    lp.connect(gg); this.env(gg.gain, t, .002, .1 * v, t + .002, .085);
    const d = this.pan(pan, this.duck); gg.connect(d); gg.connect(this.g(.42, this.dl)); gg.connect(this.g(.15, this.rv));
  }
  bell(t, m, len, v = 1, pan = 0) {
    const ctx = this.ctx, f = mtof(m), end = t + len + 2.5;
    const car = this.osc(f, t, end), m1 = this.osc(f * 3.5, t, end), m2 = this.osc(f, t, end);
    const i1 = ctx.createGain(), i2 = ctx.createGain();
    i1.gain.setValueAtTime(f * 2.2, t); i1.gain.setTargetAtTime(0, t, .22);
    i2.gain.setValueAtTime(f * .7, t); i2.gain.setTargetAtTime(f * .08, t, .6);
    m1.connect(i1); i1.connect(car.frequency); m2.connect(i2); i2.connect(car.frequency);
    const gg = ctx.createGain(); this.env(gg.gain, t, .002, .09 * v, t + .002, Math.max(.35, len * .45));
    car.connect(gg); const d = this.pan(pan, this.out); gg.connect(d); gg.connect(this.g(.6, this.rv)); gg.connect(this.g(.3, this.dl));
  }
  leadNote(t, m, len, v = 1) {
    const ctx = this.ctx, f = mtof(m), end = t + len + .6, lp = ctx.createBiquadFilter(), gg = ctx.createGain();
    lp.type = 'lowpass'; lp.Q.value = 1.6; lp.frequency.setValueAtTime(1600, t); lp.frequency.linearRampToValueAtTime(6200, t + .02); lp.frequency.setTargetAtTime(4800, t + .03, .12);
    const oscs = [[-11, -.4], [0, 0], [11, .4]].map(([d, p]) => { const o = this.osc(f, t, end, 'saw', d); o.connect(this.pan(p, lp)); return o; });
    const sq = this.osc(f / 2, t, end, 'square'); const sg = this.g(.35, lp); sq.connect(sg); oscs.push(sq);
    if (len > BEAT * .7) {           // vibrato en notas largas
      const lfo = this.osc(5.4, t, end), dg = ctx.createGain(); dg.gain.setValueAtTime(0, t); dg.gain.linearRampToValueAtTime(9, t + Math.min(len, .45));
      lfo.connect(dg); for (const o of oscs) dg.connect(o.detune);
    }
    lp.connect(gg); this.env(gg.gain, t, .006, .13 * v, t + len - .02, .07);
    gg.connect(this.lead); gg.connect(this.g(.28, this.dl)); gg.connect(this.g(.3, this.rv));
  }
}

// compone un compás completo (tiempos locales del bloque)
function composeBar(R, bar, tb) {
  const { name, lb } = sectionOf(bar), ch = chordAt(bar), st = (s) => tb + s * S16;
  const drop = name === 'drop' || name === 'drop2', cut = cutAt(bar), cutEnd = cutAt(bar + .999);
  // ---- batería ----
  for (const s of kickSteps(bar)) R.kick(st(s), drop ? .95 : .82);
  const clapOn = name === 'groove' || drop || (name === 'build' && lb < 7) || (name === 'outro' && lb < 3) || (name === 'build2' && lb === 2);
  if (clapOn) { R.clap(st(4), .95); R.clap(st(12), 1); if (drop) { R.snare(st(4), .5); R.snare(st(12), .55); } }
  const hatsOn = name === 'groove' || drop || name === 'build' || name === 'outro' || (name === 'intro' && lb >= 4) || name === 'build2';
  if (hatsOn) for (const s of [2, 6, 10, 14]) {
    if (drop) R.hat(st(s), .9, true, (s % 4 === 2 ? -.15 : .15)); else R.hat(st(s), name === 'intro' ? .55 : .85, false, .1);
  }
  if ((name === 'groove' && lb >= 4) || drop || (name === 'build' && lb < 6)) for (let s = 0; s < 16; s++) if (s % 2 === 1) R.shaker(st(s) + (s % 4 === 3 ? S16 * .08 : 0), s % 4 === 3 ? .9 : .6, (s % 8 < 4 ? -.3 : .3));
  if (drop && lb % 2 === 1) R.hat(st(15), .5, false, .3);
  // redobles de los builds
  if (name === 'build' && lb >= 4) {
    const div = [4, 2, 1, 1][lb - 4], top = lb === 7 ? 12 : 16;
    for (let s = 0; s < top; s += div) { const k = (lb - 4 + s / 16) / 4; R.snare(st(s), .25 + k * .7, k * 120); }
  }
  if (name === 'build2') {
    const div = [2, 1, 1, .5][lb], top = lb === 3 ? 12 : 16;
    for (let s = 0; s < top; s += div) { const k = (lb + s / 16) / 4; R.snare(st(s), .3 + k * .65, k * 150); }
  }
  // efectos de transición
  if (bar === 6) R.riser(tb, BAR * 2, .55);
  if (bar === 7) R.revCym(tb + BAR / 2, BAR / 2, .8);
  if (bar === 8) { R.impact(tb, .55); R.crash(tb, .7); }
  if (bar === 16 || bar === 40 || bar === 64) R.crash(tb, .75);
  if (bar === 24) R.riser(tb, BAR * 8 - BEAT, 1);
  if (bar === 32 || bar === 60) { R.impact(tb, 1); R.crash(tb, 1); }
  if (bar === 47) R.revCym(tb, BAR, .9);
  if (bar === 48) { R.impact(tb, .7); R.downlifter(tb, BAR * 2, .9); }
  if (bar === 56) R.riser(tb, BAR * 4 - BEAT, 1);
  if (bar === 68) R.downlifter(tb + BAR * 2, BAR * 2, .7);
  // ---- bajo ----
  const bcut = drop ? 900 : name === 'groove' ? 520 + lb * 18 : 600;
  const rolling = (v = 1) => { for (let s = 0; s < 16; s++) if (s % 4) R.bass(st(s), ch.r + 12 + (drop && (s === 7 || s === 15) ? 12 : 0), S16 * .82, bcut, (s % 4 === 2 ? 1 : .78) * v); };
  const eighths = (v = 1) => { for (let s = 2; s < 16; s += 4) R.bass(st(s), ch.r + 12, S16 * 1.7, bcut, v); };
  if (name === 'intro' && lb >= 4) R.bass(tb, ch.r + 12, BAR - .05, 260, .55, .25);
  else if (name === 'groove' || drop) rolling(drop ? 1 : .85);
  else if (name === 'build') { if (lb < 6) rolling(); else if (lb === 6) eighths(); }
  else if (name === 'break') R.bass(tb, ch.r + 12, BAR - .05, 300, .6, .4);
  else if (name === 'build2') { if (lb < 2) eighths(.9); else if (lb === 2) rolling(.9); }
  else if (name === 'outro') { if (lb < 2) rolling(.9); else if (lb === 2) eighths(.8); }
  // ---- armonía ----
  const half = ch.n2 ? BAR / 2 : BAR;
  const chords = ch.n2 ? [[tb, ch.n], [tb + half, ch.n2]] : [[tb, ch.n]];
  for (const [t, n] of chords) {
    const c0 = cutAt(bar + (t - tb) / BAR), c1 = cutAt(bar + (t - tb + half) / BAR - .001);
    if (name === 'intro' || name === 'groove' || name === 'build' || name === 'break' || name === 'outro') R.pad(t, n, half, Math.min(2600, c0), Math.min(2600, c1), name === 'break' ? 2.2 : name === 'intro' ? 1.9 : name === 'groove' ? 1.05 : 1);
    if ((name === 'groove' && lb >= 8) || name === 'build') R.supersaw(t, n, half, c0 * .7, c1 * .7, name === 'build' ? .55 + lb * .06 : .45);
    if (drop) R.supersaw(t, n, half, c0, c1, 1, true);
    if (name === 'break' && lb >= 4) R.supersaw(t, n, half, c0 * 1.2, c1 * 1.2, .45);
    if (name === 'build2') R.supersaw(t, n, half, c0, c1, .7 + lb * .08);
    if (name === 'outro') R.supersaw(t, n, half, c0, c1, .8, lb < 2);
  }
  // ---- arpegio de plucks ----
  const arpOn = (name === 'intro' && lb >= 2) || (name === 'groove' && lb >= 4) || (name === 'build' && lb < 7) || name === 'drop2' || (name === 'outro' && lb < 3);
  if (arpOn) {
    const pc = name === 'intro' ? cut * 1.2 : drop ? 4200 : Math.min(5200, cut * 1.3);
    for (let s = 0; s < 16; s++) {
      const notes = ch.n2 && s >= 8 ? ch.n2 : ch.n;
      R.pluck(st(s), notes[ARP[s] % notes.length] + 12, (s % 4 === 0 ? 1 : s % 2 ? .62 : .8) * (drop ? .7 : 1), pc, s % 2 ? .3 : -.3);
    }
  }
  // ---- campanas FM ----
  if (name === 'intro') {
    const n = ch.n;
    R.bell(tb, n[n.length - 1] + 12, BEAT * 2, 1.1, -.25);
    if (lb % 2 === 1) { R.bell(st(6), n[2] + 12, BEAT, .6, .3); R.bell(st(10), n[1] + 24, BEAT * 1.5, .5, .1); }
  }
  if (name === 'break') for (const [s, m, d] of BREAK_MEL[lb]) R.bell(st(s), m, d * S16, 1, (m % 2 ? -.2 : .2));
  // ---- lead ----
  if (drop) {
    const H = name === 'drop2' && lb % 8 >= 4 ? HOOK_ALT : HOOK;
    for (const [s, m, d] of H[bar % 4]) {
      R.leadNote(st(s), m, d * S16 * .94, 1);
      if (lb >= 8 || name === 'drop2') R.leadNote(st(s), m + 12, d * S16 * .94, .42);
      if (name === 'drop' && lb >= 8 && s % 4 === 0) R.bell(st(s), m + 12, d * S16, .4, .2);
    }
  }
}

async function renderChunk(ci, sr, A) {
  const len = Math.round((CHUNK_DUR + TAIL) * sr);
  const ctx = new OfflineAudioContext(2, len, sr);
  // Cada compás se compone justo antes de sonar (suspend/resume del contexto diferido) y los nodos de compases ya
  // terminados se desconectan: el grafo se mantiene pequeño y el render es varias veces más rápido.
  const buckets = []; let cur = null;
  for (const fn of ['createOscillator', 'createGain', 'createBiquadFilter', 'createStereoPanner', 'createBufferSource', 'createWaveShaper']) {
    const orig = ctx[fn].bind(ctx);
    ctx[fn] = (...args) => {
      const n = orig(...args), bk = cur;
      if (bk) { bk.nodes.push(n); if (n.stop) { const st = n.stop.bind(n); n.stop = (w = 0) => { bk.end = Math.max(bk.end, w); st(w); }; } }
      return n;
    };
  }
  const R = new Rig(ctx, A);
  const b0 = ci * CHUNK_BARS;
  const compose = (b) => { cur = { nodes: [], end: 0 }; composeBar(R, b0 + b, b * BAR); buckets.push(cur); cur = null; };
  const sweep = () => {
    const now = ctx.currentTime;
    for (let i = buckets.length - 1; i >= 0; i--) if (buckets[i].end + .05 < now) { for (const n of buckets[i].nodes) { try { n.disconnect(); } catch (e) { /* */ } } buckets.splice(i, 1); }
  };
  // sidechain: bombos del bloque y de los compases de la cola (para que las colas respiren igual)
  const dp = R.duck.gain;
  for (let b = 0; b < CHUNK_BARS + 2; b++) for (const s of kickSteps((b0 + b) % BARS)) R.sidechain(dp, b * BAR + s * S16, sectionOf((b0 + b) % BARS).name.startsWith('drop') ? .16 : .3);
  const q = (t) => Math.floor(t * sr / 128) * 128 / sr;
  if (typeof ctx.suspend === 'function') {
    compose(0);
    for (let b = 1; b < CHUNK_BARS; b++) ctx.suspend(q(b * BAR - .03)).then(() => { sweep(); compose(b); ctx.resume(); });
    for (let k = 1; k <= TAIL; k++) ctx.suspend(q(CHUNK_DUR + k - .5)).then(() => { sweep(); ctx.resume(); });
  } else for (let b = 0; b < CHUNK_BARS; b++) compose(b);
  return ctx.startRendering();
}

const idle = () => new Promise(res => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => res(), { timeout: 400 }) : setTimeout(res, 30)));

// render diferido por bloques, con colas cosidas al bloque siguiente (y la última, a una copia del primero)
class RenderedTrack {
  constructor() {
    this.supported = typeof OfflineAudioContext === 'function' && typeof AudioBuffer === 'function';
    const mobile = typeof navigator !== 'undefined' && (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '') || (navigator.deviceMemory && navigator.deviceMemory <= 4));
    this.sr = mobile ? 32000 : 44100;
    this.chunks = new Array(NCHUNK).fill(null); this.loop0 = null; this.pending = null;
    this.wanted = false; this.busy = false; this.done = false; this.failed = false; this.stats = []; this.onChunk = null;
  }
  get chunkDur() { return CHUNK_DUR; }
  request() { this.wanted = true; if (!this.busy && !this.done && this.supported && !this.failed) this._run(); }
  async _run() {
    this.busy = true;
    try {
      if (!this.A) this.A = makeAssets(this.sr);
      for (let i = 0; i < NCHUNK; i++) {
        if (this.chunks[i]) continue;
        if (!this.wanted) { this.busy = false; return; }
        await idle();
        const t0 = performance.now();
        const full = await renderChunk(i, this.sr, this.A);
        this._store(i, full);
        this.stats.push(Math.round(performance.now() - t0));
        if (this.onChunk) try { this.onChunk(i); } catch (e) { /* */ }
      }
      this.done = true; this.A = null;
    } catch (e) { console.warn('[música] render diferido no disponible, se usa el motor en tiempo real:', e); this.failed = true; }
    this.busy = false;
  }
  _store(i, full) {
    const sr = this.sr, n = Math.round(CHUNK_DUR * sr), tl = full.length - n;
    const main = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
    const tail = [new Float32Array(tl), new Float32Array(tl)];
    for (let c = 0; c < 2; c++) {
      const src = full.getChannelData(c), d = main.getChannelData(c);
      d.set(src.subarray(0, n)); tail[c].set(src.subarray(n));
      if (this.pending) { const p = this.pending[c]; for (let k = 0; k < p.length && k < n; k++) d[k] += p[k]; }
    }
    this.pending = tail;
    this.chunks[i] = main;
    if (i === NCHUNK - 1) {
      const l0 = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
      for (let c = 0; c < 2; c++) { const d = l0.getChannelData(c); d.set(this.chunks[0].getChannelData(c)); const p = tail[c]; for (let k = 0; k < p.length && k < n; k++) d[k] += p[k]; }
      this.loop0 = l0; this.pending = null;
    }
  }
}

// ---------------- motor en tiempo real (reserva) ----------------
const LB = 120, LSPB = 60 / LB, LSTEP = LSPB / 4;
const LCH = [{ root: 38, notes: [62, 65, 69, 74] }, { root: 34, notes: [62, 65, 70, 74] }, { root: 41, notes: [60, 65, 69, 72] }, { root: 36, notes: [60, 64, 67, 72] }];
class LiveLoop {
  constructor(audio, dest) {
    this.audio = audio; const ctx = audio.ctx; this.step = 0; this.bar = 0; this.timer = null;
    this.out = ctx.createGain(); this.out.gain.value = 1; this.out.connect(dest);
    this.duck = ctx.createGain(); this.duck.connect(this.out);
    const d1 = ctx.createDelay(1), d2 = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), wet = ctx.createGain();
    d1.delayTime.value = LSPB * .75; d2.delayTime.value = LSPB * .5; fb.gain.value = .32; lp.type = 'lowpass'; lp.frequency.value = 2600; wet.gain.value = .22;
    this.send = ctx.createGain(); this.send.connect(d1); d1.connect(lp); lp.connect(d2); d2.connect(fb); fb.connect(d1); lp.connect(wet); wet.connect(this.out);
  }
  start() { const ctx = this.audio.ctx; this.next = ctx.currentTime + .1; this.timer = setInterval(() => this._schedule(), 50); }
  stop() { clearInterval(this.timer); this.timer = null; try { this.out.disconnect(); } catch (e) { /* */ } }
  _schedule() {
    const ctx = this.audio.ctx; if (!ctx) return;
    if (this.next < ctx.currentTime - .2) this.next = ctx.currentTime + .05;
    while (this.next < ctx.currentTime + .25) { this._play(this.step, this.next); this.next += LSTEP; this.step++; if (this.step % 16 === 0) this.bar++; }
  }
  _play(step, t) {
    const s = step % 16, bar = this.bar, ch = LCH[bar % 4], sec = Math.floor(bar / 8) % 4, full = sec !== 0, brk = sec === 2;
    if (s % 4 === 0 && !brk) { this._kick(t); const g = this.duck.gain; g.setValueAtTime(.3, t); g.setTargetAtTime(1, t + .02, .09); }
    if (full && (s === 4 || s === 12)) this._noise(t, .07, 1500, .8, .16);
    if (s % 2 === 1 || (full && s % 4 === 2)) this._noise(t, .018, 8500, .9, .05, 'highpass');
    if (!brk && s % 2 === 0) this._bass(mtof(ch.root + (s % 8 === 6 ? 12 : 0)), t, LSTEP * 1.7);
    if (s === 0) this._pad(ch.notes, t, LSPB * 4);
    if (full || brk) { const arp = [0, 2, 1, 3, 2, 1, 3, 0]; this._pluck(mtof(ch.notes[arp[s % 8]] + 12), t, s % 4 === 0 ? 1 : .7); }
  }
  _env(g, t, a, peak, d) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(.0001, t + a, d); }
  _kick(t) { const ctx = this.audio.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + .12); this._env(g, t, .003, .9, .09); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + .5); }
  _noise(t, dur, f, q, peak, type = 'bandpass') {
    const ctx = this.audio.ctx, src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.audio.noiseBuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    this._env(g, t, .002, peak, dur); src.connect(fl); fl.connect(g); g.connect(this.out); src.start(t, Math.random() * .5); src.stop(t + dur * 6 + .05);
  }
  _bass(f, t, d) {
    const ctx = this.audio.ctx, o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(900, t); lp.frequency.setTargetAtTime(220, t, .06);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.22, t + .005); g.gain.setTargetAtTime(.0001, t + d * .6, .03);
    o.connect(lp); lp.connect(g); g.connect(this.duck); o.start(t); o.stop(t + d + .2);
  }
  _pad(notes, t, d) {
    const ctx = this.audio.ctx;
    for (const m of notes) for (const det of [-9, 9]) {
      const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = mtof(m - 12); o.detune.value = det; lp.type = 'lowpass'; lp.frequency.value = 1100;
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.022, t + .4); g.gain.setTargetAtTime(.0001, t + d - .3, .25);
      o.connect(lp); lp.connect(g); g.connect(this.duck); g.connect(this.send); o.start(t); o.stop(t + d + 1.2);
    }
  }
  _pluck(f, t, k) {
    const ctx = this.audio.ctx, o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.setTargetAtTime(700, t, .05);
    this._env(g, t, .003, .045 * k, .07); o.connect(lp); lp.connect(g); g.connect(this.out); g.connect(this.send); o.start(t); o.stop(t + .5);
  }
}

// ---------------- reproductor de menús ----------------
export class MenuMusic {
  constructor(audio) {
    this.audio = audio; this.on = false; this.want = false; this.level = .9;
    this.track = new RenderedTrack();
    this.mode = null;            // 'stream' (tema renderizado) | 'live' (reserva en tiempo real) | null
    this.sources = []; this.timer = null; this.killT = null; this.live = null; this.sg = null;
    this.track.onChunk = (i) => { if (i === 0 && this.on && this.mode === 'live') this._liveToStream(); };
  }
  get info() { return { on: this.on, mode: this.mode, sources: this.sources.length, chunk: this.curIdx ?? null, rendered: this.track.chunks.filter(Boolean).length, total: NCHUNK, done: this.track.done, failed: this.track.failed, sr: this.track.sr, renderMs: this.track.stats.slice(), loopSeconds: BARS * BAR }; }
  _ensure() {
    const a = this.audio; if (!a.ctx) return false;
    if (this.out) return true;
    this.out = a.ctx.createGain(); this.out.gain.value = 0;
    this.out.connect(a.musicBus || a.master);
    return true;
  }
  setEnabled(v) {
    this.want = !!v;
    if (this.want) this.track.request(); else this.track.wanted = false;   // en carrera el render se pausa
    v ? this.start() : this.stop();
  }
  start() {
    if (!this.want || !this._ensure()) return;
    const ctx = this.audio.ctx, now = ctx.currentTime;
    if (this.killT) { clearTimeout(this.killT); this.killT = null; }
    this.out.gain.cancelScheduledValues(now); this.out.gain.setValueAtTime(this.out.gain.value, now); this.out.gain.setTargetAtTime(this.level, now, .5);
    if (this.on) return;
    this.on = true;
    if (this.mode) return;                       // se reanuda un fundido de salida en curso: nunca dos instancias
    if (this.track.chunks[0]) this._startStream(0);
    else this._startLive();
  }
  stop(fade = .9) {
    if (!this.on) return;
    this.on = false;
    const ctx = this.audio.ctx; if (!ctx || !this.out) return;
    this.out.gain.cancelScheduledValues(ctx.currentTime); this.out.gain.setValueAtTime(this.out.gain.value, ctx.currentTime);
    this.out.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
    clearTimeout(this.killT); this.killT = setTimeout(() => { this.killT = null; if (!this.on) this._kill(); }, fade * 1000 + 300);
  }
  _kill() {
    clearInterval(this.timer); this.timer = null;
    for (const s of this.sources) { try { s.onended = null; s.stop(); s.disconnect(); } catch (e) { /* */ } }
    this.sources = [];
    if (this.sg) { try { this.sg.disconnect(); } catch (e) { /* */ } this.sg = null; }
    if (this.live) { this.live.stop(); this.live = null; }
    this.mode = null; this.curIdx = null;
  }
  _startLive() {
    const ctx = this.audio.ctx;
    this.mode = 'live';
    const g = ctx.createGain(); g.gain.value = .55; g.connect(this.out);
    this.live = new LiveLoop(this.audio, g); this.live.gain = g; this.live.start();
    if (this.track.supported && !this.track.failed) this.track.request();
  }
  _liveToStream() {
    const ctx = this.audio.ctx, live = this.live, t = ctx.currentTime;
    if (live) { live.gain.gain.setTargetAtTime(0, t, .5); setTimeout(() => live.stop(), 2500); this.live = null; }
    this._startStream(1.5);
  }
  _startStream(fadeIn = 0) {
    const ctx = this.audio.ctx;
    this.mode = 'stream';
    this.sg = ctx.createGain(); this.sg.connect(this.out);
    if (fadeIn) { this.sg.gain.setValueAtTime(0, ctx.currentTime); this.sg.gain.linearRampToValueAtTime(1, ctx.currentTime + fadeIn); }
    this.nextIdx = 0; this.firstPass = true; this.nextT = ctx.currentTime + .06;
    clearInterval(this.timer); this.timer = setInterval(() => this._tick(), 200);
    this._tick();
  }
  _tick() {
    const ctx = this.audio.ctx; if (!ctx || this.mode !== 'stream') return;
    const T = this.track;
    for (let guard = 0; guard < 3 && this.nextT < ctx.currentTime + 2.5; guard++) {
      const buf = this.nextIdx === 0 && !this.firstPass ? T.loop0 || T.chunks[0] : T.chunks[this.nextIdx];
      if (!buf) { if (!T.busy && !T.done && !T.failed) T.request(); break; }
      if (this.nextT < ctx.currentTime + .02) this.nextT = ctx.currentTime + .05;      // bloque llegó tarde: se resincroniza
      const s = ctx.createBufferSource(); s.buffer = buf; s.connect(this.sg); s.start(this.nextT);
      const idx = this.nextIdx, at = this.nextT;
      s.onended = () => { const k = this.sources.indexOf(s); if (k >= 0) this.sources.splice(k, 1); };
      this.sources.push(s);
      setTimeout(() => { if (this.mode === 'stream') this.curIdx = idx; }, Math.max(0, (at - ctx.currentTime) * 1000));
      if (this.nextIdx === 0) this.firstPass = false;
      this.nextT += T.chunkDur; this.nextIdx = (this.nextIdx + 1) % NCHUNK;
    }
  }
}

// utilidad para QA: renderiza los primeros `seconds` del tema (bloques cosidos) en un AudioBuffer estéreo
export async function renderPreview(seconds = 20, sr = 44100) {
  const A = makeAssets(sr), n = Math.round(CHUNK_DUR * sr), need = Math.ceil(seconds / CHUNK_DUR);
  const out = [new Float32Array(Math.round(seconds * sr)), new Float32Array(Math.round(seconds * sr))];
  for (let i = 0; i < Math.min(NCHUNK, need); i++) {
    const full = await renderChunk(i, sr, A);
    for (let c = 0; c < 2; c++) { const d = full.getChannelData(c), o = out[c]; for (let k = 0; k < d.length && i * n + k < o.length; k++) o[i * n + k] += d[k]; }
  }
  return out;
}
export const MUSIC_INFO = { title: 'Parrilla 26', bpm: BPM, bars: BARS, seconds: BARS * BAR, chunks: NCHUNK, chunkSeconds: CHUNK_DUR };
