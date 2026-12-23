// FORMULA ULTIMATE — Sonidos de interfaz (WebAudio, sintetizados, sin muestras).
// Set táctil y "premium": clic mecánico corto + cuerpo grave + tono de cristal / campana FM, con una sala corta propia.
//   move    · desplazarse/pasar por encima entre opciones (muy discreto)
//   select  · pulsar una opción
//   confirm · confirmar / entrar en un modo
//   back    · volver
//   open    · se abre una pantalla
//   sign    · contrato firmado (impacto + acorde de metales + arpegio de campanas)
//   event   · aviso importante de carrera deportiva (mensaje, oferta, contraoferta)
//   error   · acción denegada / rechazo
export const UI_KINDS = ['move', 'select', 'confirm', 'back', 'open', 'sign', 'event', 'error'];

// prioridad: un sonido menor que llega justo después de uno mayor se omite (evita capas sucias en un mismo clic)
const PRIO = { move: 0, select: 1, open: 2, back: 3, confirm: 3, event: 3, error: 4, sign: 5 };
const MIN_GAP = { move: 55, select: 35, open: 120, back: 60, confirm: 60, event: 150, error: 120, sign: 400 };

export class UiSound {
  constructor(audio) { this.audio = audio; this.last = {}; this.lastBig = { t: -1e9, p: 0 }; this.count = 0; this.errors = 0; }
  _bus() {
    const a = this.audio, ctx = a.ctx;
    if (this.bus) return this.bus;
    this.bus = ctx.createGain(); this.bus.gain.value = .9; this.bus.connect(a.fxBus || a.master);
    // sala corta (respuesta al impulso generada)
    const len = Math.floor(ctx.sampleRate * 1.1), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let s = 12345 + c * 777, lp = 0;
      for (let i = 0; i < len; i++) { s = (s * 16807) % 2147483647; const t = i / ctx.sampleRate; lp += (.15 + .8 * Math.exp(-t * 5)) * ((s / 2147483647) * 2 - 1 - lp); d[i] = lp * Math.exp(-t * 6.5) * Math.min(1, t / .004); }
    }
    const cv = ctx.createConvolver(); cv.buffer = ir;
    this.verb = ctx.createGain(); this.verb.gain.value = 1; this.verb.connect(cv);
    const ret = ctx.createGain(); ret.gain.value = .45; cv.connect(ret); ret.connect(this.bus);
    return this.bus;
  }
  play(kind) {
    const a = this.audio; if (!a.ctx) return false;
    if (!UI_KINDS.includes(kind)) kind = 'select';
    const now = performance.now(), p = PRIO[kind];
    if (now - (this.last[kind] || -1e9) < MIN_GAP[kind]) return false;
    if (p < this.lastBig.p && now - this.lastBig.t < 140) return false;
    this.last[kind] = now; if (p >= 2) this.lastBig = { t: now, p };
    try { this._bus(); this[kind](a.ctx.currentTime + .004); this.count++; return true; } catch (e) { this.errors++; return false; }
  }
  // ---------- primitivas ----------
  _g(t, peak, a, dec, dest) { const g = this.audio.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + a, dec); g.connect(dest || this.bus); return g; }
  _tone(t, f0, f1, dur, peak, type = 'sine', { a = .002, send = 0, pan = 0, lp = 0 } = {}) {
    const ctx = this.audio.ctx, o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    let dest = this.bus;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.bus); dest = p; }
    const g = this._g(t, peak, a, dur / 3, dest);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(this.verb); }
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); f.connect(g); } else o.connect(g);
    o.start(t); o.stop(t + dur * 2.5 + .05);
  }
  _noise(t, f, q, peak, dec, { type = 'bandpass', sweep = 0, dur = 0, send = 0, pan = 0, a = .001 } = {}) {
    const ctx = this.audio.ctx, s = ctx.createBufferSource(); s.buffer = this.audio.whiteBuf || this.audio.noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (sweep) fl.frequency.exponentialRampToValueAtTime(sweep, t + (dur || dec * 3));
    let dest = this.bus;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.setValueAtTime(pan, t); if (dur) p.pan.linearRampToValueAtTime(-pan, t + dur); p.connect(this.bus); dest = p; }
    const g = this._g(t, peak, a, dec, dest);
    if (send) { const sg = ctx.createGain(); sg.gain.value = send; g.connect(sg); sg.connect(this.verb); }
    s.connect(fl); fl.connect(g); s.start(t, Math.random() * .5); s.stop(t + Math.max(dur, dec * 6) + .05);
  }
  _bell(t, f, peak, dec, { ratio = 3.5, index = 2, send = .4, pan = 0 } = {}) {
    const ctx = this.audio.ctx, c = ctx.createOscillator(), m = ctx.createOscillator(), mi = ctx.createGain();
    c.frequency.value = f; m.frequency.value = f * ratio;
    mi.gain.setValueAtTime(f * index, t); mi.gain.setTargetAtTime(0, t, dec * .35);
    m.connect(mi); mi.connect(c.frequency);
    let dest = this.bus;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.bus); dest = p; }
    const g = this._g(t, peak, .002, dec, dest);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(this.verb); }
    c.connect(g); c.start(t); m.start(t); c.stop(t + dec * 6 + .05); m.stop(t + dec * 6 + .05);
  }
  // ---------- sonidos ----------
  move(t) {
    this._noise(t, 5200, 2.2, .045, .005);
    this._tone(t, 2350, 2080, .03, .022, 'sine');
    this._tone(t, 420, 300, .02, .03, 'sine');
  }
  select(t) {
    this._noise(t, 3600, 1.6, .06, .007);
    this._tone(t, 190, 118, .055, .1, 'sine');
    this._tone(t, 1046.5, 1040, .09, .045, 'triangle', { send: .15 });
    this._tone(t + .004, 1568, 1560, .07, .022, 'sine', { send: .15 });
  }
  confirm(t) {
    this._tone(t, 150, 58, .14, .16, 'sine');
    this._noise(t, 3000, 1.4, .05, .008);
    this._bell(t, 1318.5, .06, .3, { ratio: 2, index: 1.4, send: .35, pan: -.15 });
    this._bell(t + .07, 1975.5, .055, .38, { ratio: 2, index: 1.2, send: .4, pan: .15 });
    this._noise(t, 1500, 1, .028, .07, { sweep: 6500, dur: .22, send: .3 });
  }
  back(t) {
    this._noise(t, 2600, 1.6, .045, .006);
    this._tone(t, 784, 770, .1, .042, 'triangle', { lp: 2600, send: .12 });
    this._tone(t + .06, 587.3, 580, .13, .04, 'triangle', { lp: 2200, send: .12 });
    this._noise(t, 3000, 1, .018, .05, { sweep: 900, dur: .14 });
  }
  open(t) {
    this._noise(t, 420, 1.1, .05, .09, { sweep: 2900, dur: .24, send: .3, pan: -.35, a: .05 });
    this._tone(t, 92, 50, .18, .1, 'sine', { a: .01 });
    this._tone(t + .08, 2637, 2630, .25, .016, 'sine', { send: .5 });
  }
  sign(t) {
    const ctx = this.audio.ctx;
    // impacto
    this._tone(t, 82, 32, .9, .28, 'sine');
    this._noise(t, 320, .8, .14, .22, { type: 'lowpass', send: .5 });
    // acorde de metales (Re mayor, sierras desafinadas con filtro que se abre)
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(700, t); lp.frequency.linearRampToValueAtTime(4200, t + .09); lp.frequency.setTargetAtTime(1700, t + .12, .3);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.028, t + .03); g.gain.setTargetAtTime(.018, t + .12, .25); g.gain.setTargetAtTime(0, t + 1.0, .25);
    lp.connect(g); g.connect(this.bus); const s = ctx.createGain(); s.gain.value = .5; g.connect(s); s.connect(this.verb);
    for (const f of [293.66, 369.99, 440, 587.33, 739.99]) for (const d of [-9, 0, 9]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + 2.4); }
    // arpegio de campanas y brillo
    [1174.66, 1479.98, 1760, 2349.32].forEach((f, i) => this._bell(t + .12 + i * .08, f, .04, .9, { ratio: 3.5, index: 1.6, send: .6, pan: (i - 1.5) * .25 }));
    this._noise(t + .05, 7500, .7, .02, .4, { type: 'highpass', send: .6 });
  }
  event(t) {
    this._tone(t, 220, 200, .1, .04, 'sine');
    this._bell(t, 880, .07, .5, { ratio: 2, index: 1.6, send: .45, pan: -.1 });
    this._bell(t + .12, 1318.5, .065, .7, { ratio: 3.5, index: 1.1, send: .5, pan: .1 });
  }
  error(t) {
    this._tone(t, 233, 226, .09, .06, 'square', { lp: 1100 });
    this._tone(t, 116.5, 113, .09, .07, 'sine');
    this._tone(t + .115, 196, 188, .13, .06, 'square', { lp: 950 });
    this._tone(t + .115, 98, 94, .13, .07, 'sine');
  }
}
