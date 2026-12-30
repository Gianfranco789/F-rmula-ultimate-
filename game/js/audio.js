// Audio en WebAudio. Motor F1 / F2: bucles sacados de grabaciones libres (engineVoice.js, LICENSES/MOTORES.md), con el
// sintetizador de cigüeñal (engineSynth.js) de respaldo; el resto es sintetizado: turbo con soplo de válvula, zumbido eléctrico del modo adelantamiento, viento, chirrido de neumáticos, pianos, grava, golpes,
// petardeo al reducir y rivales con efecto Doppler y panorama. Todo con envolventes suaves (sin clics).
import { UiSound } from './uiSound.js';
import { EngineVoice, loadBank, param as P } from './engineVoice.js';

const PASS_PEAK = 1.4;                        // s dentro de la pasada grabada en que el coche cruza el micrófono

export class GameAudio {
  constructor() { this.ctx = null; this.enabled = true; this.volume = .8; this.sfxVol = .9; this.musicVol = .7; this.ui_ = new UiSound(this); }

  init() {
    if (this.ctx) { this.revive(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    // cadena maestra: efectos (this.master, volumen de efectos) → atenuación por narrador → salida general (volumen)
    //   música (musicBus, volumen de música) → salida general
    //   salida general → compresor de bus suave → limitador (-2 dBFS) → recorte suave sin estado (techo < 0 dBFS)
    this.mainOut = ctx.createGain(); this.mainOut.gain.value = this.volume;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -16; glue.knee.value = 10; glue.ratio.value = 2.5; glue.attack.value = .012; glue.release.value = .25;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 1; lim.ratio.value = 20; lim.attack.value = .0015; lim.release.value = .15;
    const clip = ctx.createWaveShaper(), cc = new Float32Array(2048);
    for (let i = 0; i < cc.length; i++) { const x = i / 1023.5 - 1, ax = Math.abs(x); cc[i] = Math.sign(x) * (ax < .8 ? ax : .8 + .18 * Math.tanh((ax - .8) / .18)); }
    clip.curve = cc; clip.oversample = '2x';
    this.mainOut.connect(glue); glue.connect(lim); lim.connect(clip); clip.connect(ctx.destination);
    this.limiter = lim;
    this.duckG = ctx.createGain(); this.duckG.gain.value = 1; this.duckG.connect(this.mainOut);
    this.master = ctx.createGain(); this.master.gain.value = this.sfxVol; this.master.connect(this.duckG);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol; this.musicBus.connect(this.mainOut);
    // bus de efectos puntuales (golpes, cambios) con su propio nivel
    this.fxBus = ctx.createGain(); this.fxBus.gain.value = .9; this.fxBus.connect(this.master);
    this.uiBus = ctx.createGain(); this.uiBus.gain.value = .9; this.uiBus.connect(this.master);      // la interfaz va aparte: sigue sonando cuando se callan los de pista
    this.uT = -1; this.blipT = 0; this.passT = -9; this.fx = null;
    // crashReady: en modo de medición (sync) espera también las muestras de motor
    this.crashReady = Promise.all([this.loadCrash(), loadBank(ctx, 'fx').then(x => { this.fx = x; }), this.sync && loadBank(ctx, 'f1'), this.sync && loadBank(ctx, 'f2')]);

    // ---------- formas de onda del motor (armónicos del ciclo de 4 tiempos; el 6º es la frecuencia de encendido del V6) ----------
    this.waveLoad = this.engineWave([[1, .04], [2, .07], [3, .22], [4, .05], [5, .04], [6, 1], [7, .06], [8, .05], [9, .32], [10, .05], [12, .6], [15, .18], [18, .34], [21, .08], [24, .18], [27, .05], [30, .1], [36, .06]], .05, 11);
    this.waveOff = this.engineWave([[1, .05], [2, .06], [3, .34], [6, .75], [9, .38], [12, .22], [15, .1], [18, .07], [24, .03]], .025, 23);

    // ---------- motor del jugador ----------
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 45; hp.Q.value = .7;
    this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 2500; this.engineFilter.Q.value = .9;
    // resonancia del escape: pico que sigue a la frecuencia de encendido ×2
    this.exhPeak = ctx.createBiquadFilter(); this.exhPeak.type = 'peaking'; this.exhPeak.frequency.value = 900; this.exhPeak.Q.value = 2.5; this.exhPeak.gain.value = 5;
    const shaper = ctx.createWaveShaper(); shaper.curve = this.curve(1.6); shaper.oversample = '2x';
    const pre = ctx.createGain(); pre.gain.value = .55;
    const mk = (wave, detune) => {
      const o = ctx.createOscillator(); o.setPeriodicWave(wave); o.detune.value = detune;
      const gg = ctx.createGain(); gg.gain.value = 0; o.connect(gg); gg.connect(pre); o.start();
      return { o, g: gg };
    };
    this.eLoad = mk(this.waveLoad, 0); this.eLoad2 = mk(this.waveLoad, 7); this.eOff = mk(this.waveOff, -4);
    // aspereza de combustión: modulación de amplitud a la frecuencia del ciclo
    this.rough = ctx.createOscillator(); this.rough.type = 'triangle';
    this.roughG = ctx.createGain(); this.roughG.gain.value = .12;
    this.rough.connect(this.roughG); this.roughG.connect(pre.gain); this.rough.start();
    pre.connect(shaper); shaper.connect(hp); hp.connect(this.exhPeak); this.exhPeak.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    // timbre según la cámara: fuera, escape abierto; en cabina, monocasco y casco (menos agudos, más cuerpo)
    this.cabF = ctx.createBiquadFilter(); this.cabF.type = 'lowpass'; this.cabF.frequency.value = 16000; this.cabF.Q.value = .5;
    this.cabB = ctx.createBiquadFilter(); this.cabB.type = 'peaking'; this.cabB.frequency.value = 230; this.cabB.Q.value = .8; this.cabB.gain.value = 0;
    this.engineGain.connect(this.cabF); this.cabF.connect(this.cabB); this.cabB.connect(this.master);
    // en cabina, además, la primera reflexión del monocasco (un retardo corto y fijo)
    const cabDelay = ctx.createDelay(.02); cabDelay.delayTime.value = .0031; this.cabR = ctx.createGain(); this.cabR.gain.value = 0;
    this.cabB.connect(cabDelay); cabDelay.connect(this.cabR); this.cabR.connect(this.master);
    // motor principal: bucles del modelo de cigüeñal. Los osciladores de arriba suenan solo mientras se calculan.
    this.engLP = ctx.createBiquadFilter(); this.engLP.type = 'lowpass'; this.engLP.frequency.value = 5000; this.engLP.Q.value = .6;
    this.engLP.connect(this.engineGain);
    this.voice = new EngineVoice(ctx, this.engLP, { sync: !!this.sync }); this.voice.setType('F1');

    // ---------- ruido base ----------
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    // ruido rosado aproximado (menos áspero que el blanco)
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * .1848) * .18;
    }
    // fundido en el bucle para que no haga clic
    for (let i = 0; i < 256; i++) { const f = i / 256; d[i] *= f; d[d.length - 1 - i] *= f; }
    this.noiseBuf = noiseBuf;
    const white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const wd = white.getChannelData(0); for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.whiteBuf = white;
    const noise = (type, f, q, buf = noiseBuf) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(fl); fl.connect(g); g.connect(this.master); src.start(0, Math.random());
      return { g, fl, src };
    };
    this.wind = noise('bandpass', 700, .6);
    this.wind2 = noise('highpass', 3000, .5);
    this.screech = noise('bandpass', 1850, 7.5, white);
    this.screech2 = noise('bandpass', 1050, 4.2, noiseBuf);
    this.gravel = noise('bandpass', 900, .8, white);
    this.intake = noise('bandpass', 1800, 2.5);
    // pianos: ruido grave modulado en amplitud al ritmo de las franjas, con panorama estéreo por lado
    this.rumble = noise('lowpass', 175, 1.4);
    this.rumbleAM = ctx.createGain(); this.rumbleAM.gain.value = .5;
    this.rumblePan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    this.rumble.fl.disconnect(); this.rumble.fl.connect(this.rumbleAM);
    if (this.rumblePan) { this.rumbleAM.connect(this.rumblePan); this.rumblePan.connect(this.rumble.g); }
    else this.rumbleAM.connect(this.rumble.g);
    this.rumbleLfo = ctx.createOscillator(); this.rumbleLfo.type = 'triangle'; this.rumbleLfo.frequency.value = 20;
    const rl = ctx.createGain(); rl.gain.value = .45; this.rumbleLfo.connect(rl); rl.connect(this.rumbleAM.gain); this.rumbleLfo.start();
    // pianos: capa media (resonancia del monocasco de carbono) con modulación cuadrada, más "trrr" y menos zumbido
    this.kerbMid = noise('bandpass', 430, 2.2);
    this.kerbMidAM = ctx.createGain(); this.kerbMidAM.gain.value = .5;
    this.kerbMid.fl.disconnect(); this.kerbMid.fl.connect(this.kerbMidAM); this.kerbMidAM.connect(this.kerbMid.g);
    this.kerbSq = ctx.createOscillator(); this.kerbSq.type = 'square'; this.kerbSq.frequency.value = 20;
    const kq = ctx.createGain(); kq.gain.value = .5; this.kerbSq.connect(kq); kq.connect(this.kerbMidAM.gain); this.kerbSq.start();
    // rodadura: rumor de la goma sobre el asfalto (banda media que sube con la velocidad) + siseo del dibujo,
    // con una leve modulación a la frecuencia de giro de la rueda (r ≈ 0,36 m) para que se sienta girar
    this.roll = noise('bandpass', 260, .9);
    this.rollAM = ctx.createGain(); this.rollAM.gain.value = .85;
    this.roll.fl.disconnect(); this.roll.fl.connect(this.rollAM); this.rollAM.connect(this.roll.g);
    this.rollLfo = ctx.createOscillator(); this.rollLfo.type = 'sine'; this.rollLfo.frequency.value = 5;
    const rlg = ctx.createGain(); rlg.gain.value = .15; this.rollLfo.connect(rlg); rlg.connect(this.rollAM.gain); this.rollLfo.start();
    this.rollLow = noise('lowpass', 90, .7);
    this.tread = noise('bandpass', 2600, .7);
    // roce continuo contra el muro (carbono contra hormigón / guardarraíl)
    this.scrape = noise('bandpass', 1500, 1.3, white);
    this.scrapeAM = ctx.createGain(); this.scrapeAM.gain.value = .6;
    this.scrape.fl.disconnect(); this.scrape.fl.connect(this.scrapeAM); this.scrapeAM.connect(this.scrape.g);
    this.scrapeLfo = ctx.createOscillator(); this.scrapeLfo.type = 'sawtooth'; this.scrapeLfo.frequency.value = 23;
    const slg = ctx.createGain(); slg.gain.value = .4; this.scrapeLfo.connect(slg); slg.connect(this.scrapeAM.gain); this.scrapeLfo.start();
    // lluvia y goma de agua: siseo del agua evacuada (agudo) + golpeteo grave bajo el coche
    this.spray = noise('highpass', 3800, .4, white);
    this.sprayLow = noise('bandpass', 620, .7);
    // rueda bloqueada: chirrido tonal áspero, distinto del derrape (goma arrastrada sin girar)
    this.lockS = noise('bandpass', 980, 14, white);
    this.lockS2 = noise('bandpass', 2310, 16, white);
    // turbo: silbido que sube con la presión
    this.turbo = ctx.createOscillator(); this.turbo.type = 'sine';
    this.turboG = ctx.createGain(); this.turboG.gain.value = 0;
    this.turbo.connect(this.turboG); this.turboG.connect(this.master); this.turbo.start();
    this.spool = 0;
    // caja de cambios de dientes rectos: silbido mecánico ligado a la velocidad de las ruedas (muy discreto)
    this.whine = ctx.createOscillator(); this.whine.type = 'triangle';
    const wbp = ctx.createBiquadFilter(); wbp.type = 'bandpass'; wbp.Q.value = 3; wbp.frequency.value = 2000; this.whineF = wbp;
    this.whineG = ctx.createGain(); this.whineG.gain.value = 0;
    this.whine.connect(wbp); wbp.connect(this.whineG); this.whineG.connect(this.master); this.whine.start();
    // modo adelantamiento: zumbido eléctrico del MGU-K (dos parciales) que sube con la velocidad
    this.otOsc = ctx.createOscillator(); this.otOsc.type = 'sawtooth';
    this.otOsc2 = ctx.createOscillator(); this.otOsc2.type = 'sine';
    const otF = ctx.createBiquadFilter(); otF.type = 'bandpass'; otF.frequency.value = 3000; otF.Q.value = 2; this.otF = otF;
    this.otG = ctx.createGain(); this.otG.gain.value = 0;
    this.otOsc.connect(otF); this.otOsc2.connect(otF); otF.connect(this.otG); this.otG.connect(this.master);
    this.otOsc.start(); this.otOsc2.start();

    // ---------- rivales: hasta tres motores a la vez, con Doppler, distancia, orientación y panorama ----------
    this.rivalG = ctx.createGain(); this.rivalG.gain.value = 1; this.rivalG.connect(this.master);
    this.rivals = [0, 1, 2].map(() => {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; f.Q.value = .5;
      const g = ctx.createGain(); g.gain.value = 0; f.connect(g);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) { g.connect(pan); pan.connect(this.rivalG); } else g.connect(this.rivalG);
      return { f, g, pan, v: new EngineVoice(ctx, f, { full: false, sync: !!this.sync }), car: null, d: 0, t: 0, vr: 0, along: 0 };
    });
    this.prevThrottle = 0; this.prevRpm = 0; this.lastPop = 0; this.flutterT = 0;
  }

  engineWave(harm, noiseAmt, seed) {
    const n = 48, re = new Float32Array(n), im = new Float32Array(n);
    let s = seed;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 1; i < n; i++) im[i] = noiseAmt * rnd() / Math.sqrt(i);
    for (const [h, a] of harm) if (h < n) { im[h] = a; re[h] = a * (rnd() - .5) * .4; }
    return this.ctx.createPeriodicWave(re, im, { disableNormalization: false });
  }

  curve(k) {
    const n = 2048, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); }
    return c;
  }

  setVolume(v) { this.volume = v; if (this.mainOut) this.mainOut.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
  setSfxVolume(v) { this.sfxVol = Math.max(0, Math.min(1, +v || 0)); if (this.master) this.master.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, .05); }
  setMusicVolume(v) { this.musicVol = Math.max(0, Math.min(1, +v || 0)); if (this.musicBus) this.musicBus.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, .08); }
  // el narrador habla: el sonido de carrera baja un poco (no la música)
  duck(on) { if (!this.duckG) return; const t = this.ctx.currentTime; this.duckG.gain.cancelScheduledValues(t); this.duckG.gain.setTargetAtTime(on ? .62 : 1, t, on ? .12 : .45); this.ducked = !!on; }
  // sonidos de interfaz: 'move','select','confirm','back','open','sign','event','error'
  uiSfx(kind) { return this.ui_.play(kind); }

  // cockpit: 0 fuera · 1 cabina
  setCockpit(k) { this.cockpit = k; }

  // rival: el más cercano (o una lista de hasta 3, de más cerca a más lejos)
  update(car, rival, listenerPos, active) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const on = active ? 1 : 0;
    // ~30 veces por segundo bastan; un corte de cambio, el golpe de gas o pausar se atienden al momento
    const cut = (car.shiftCut || 0) > 0 ? 1 : 0, blip = t < this.blipT ? 1 : 0, key = on + cut * 2 + blip * 4;
    const dt = this.uT < 0 ? 1 / 60 : Math.min(.1, t - this.uT);
    if (this.uT >= 0 && dt < 1 / 32 && key === this.uK) return;
    this.uT = t; this.uK = key; const frames = dt * 60;
    const rpm = Math.max(3000, car.rpm || 4000);
    const thr = car.throttle || 0;
    const sp = Math.abs(car.v);
    const f0 = rpm / 120;            // ciclo del motor; ×6 = encendido del V6
    const load = blip ? Math.max(.8, thr) : Math.min(1, thr) * (cut ? .12 : 1);   // corte real de la caja · golpe de gas al reducir
    const F2 = car.category === 'F2'; this.voice.setType(F2 ? 'F2' : 'F1');
    const synth = this.voice.ready ? 1 : 0;
    // con los bucles listos, los osciladores provisionales se paran del todo (no vuelven a hacer falta)
    if (synth && !this.oscOff) { this.oscOff = true; for (const e of [this.eLoad, this.eLoad2, this.eOff]) { e.o.stop(t + .2); e.g.gain.setTargetAtTime(0, t, .04); } this.rough.stop(t + .2); setTimeout(() => this.engineFilter.disconnect(), 400); }
    this.voice.update(rpm, load);
    P(this.engLP.frequency, Math.min(14000, (F2 ? 1500 : 1900) + load * (F2 ? 4200 : 6200) + Math.max(0, rpm - 4000) * .35), .03, t);
    const cab = this.cockpit || 0;
    P(this.cabF.frequency, cab ? 3600 : 16000, .08, t); P(this.cabB.gain, cab ? 5 : 0, .08, t); P(this.cabR.gain, cab * .42, .08, t);
    const k = .025;
    if (!synth) {
      for (const e of [this.eLoad, this.eLoad2, this.eOff]) e.o.frequency.setTargetAtTime(f0, t, k);
      P(this.rough.frequency, f0 * .5, k, t);
      P(this.eLoad.g.gain, .25 + load * .55, .04, t);
      P(this.eLoad2.g.gain, load * .25, .04, t);
      P(this.eOff.g.gain, .35 * (1 - load) + .05, .04, t);
      P(this.engineFilter.frequency, Math.min(9000, 1100 + load * 2600 + rpm * .28), .04, t);
      P(this.exhPeak.frequency, Math.min(6000, f0 * 12), .05, t);
    }
    const rn = Math.max(0, Math.min(1, (rpm - 4000) / (F2 ? 4750 : 8200)));
    P(this.engineGain.gain, on * (synth ? .2 + load * .17 + rn * .1 : .12 + load * .1 + rn * .06) * (cut ? .7 : 1), cut ? .006 : .025, t);

    // turbo: la presión sube con carga y rpm, cae al levantar (con soplo de válvula)
    const spoolT = car.boost !== undefined ? Math.min(1, car.boost) * (.25 + .75 * load) : load * Math.min(1, Math.max(0, (rpm - 5500) / 5000));
    this.spool += (spoolT - this.spool) * (1 - Math.pow(spoolT > this.spool ? .95 : .85, frames));
    P(this.turbo.frequency, (F2 ? 1900 : 2600) + this.spool * (F2 ? 2600 : 4400), .06, t);
    P(this.turboG.gain, on * this.spool * (F2 ? .009 : .006), .06, t);
    const wf = 300 + sp * 26;
    P(this.whine.frequency, wf, .05, t); P(this.whineF.frequency, wf, .05, t);
    P(this.whineG.gain, on * Math.min(1, sp / 45) * (.004 + load * .004), .08, t);
    P(this.intake.fl.frequency, 1200 + rpm * .15, .05, t);
    P(this.intake.g.gain, on * load * rn * .05, .05, t);
    if (on && this.prevThrottle > .7 && thr < .2 && rn > .45) { this.blowOff(); if (F2) this.flutter(); }
    // petardeo en retención (al levantar a altas rpm, aleatorio)
    if (on && thr < .1 && rn > .4 && sp > 25 && t - this.lastPop > .06 && Math.random() < (F2 ? .2 : .09) * frames) { this.lastPop = t; this.pop(F2 ? .75 : .45); }
    this.prevThrottle = thr; this.prevRpm = rpm;

    // viento
    P(this.wind.g.gain, on * Math.min(.2, sp * sp * .000022), .12, t);
    P(this.wind.fl.frequency, 350 + sp * 9, .12, t);
    P(this.wind2.g.gain, on * Math.min(.05, sp * sp * .000006), .12, t);
    // neumáticos: dos capas (aviso de apoyo/goma progresiva antes del límite + chillido real al derrapar)
    const gripEdge = Math.max(0, Math.max(car.frontSlip || 0, car.rearSlip || 0) - 0.72) / 0.9;
    const slip = Math.max(0, (car.slip || 0) - .16) / .84;
    const drift = car.driftIntensity || 0;
    const tarmac = (car.surface === 'asfalto' || car.surface === 'piano') ? 1 : .25;
    const scrubLow = on * Math.min(.14, (gripEdge * .08 + drift * .09)) * (sp > 8 ? 1 : 0) * tarmac;
    const scHi = on * Math.min(.095, (slip * .1 + drift * .045)) * (sp > 6 ? 1 : 0) * tarmac;
    P(this.screech2.g.gain, scrubLow, .045, t);
    P(this.screech2.fl.frequency, 880 + Math.min(1, gripEdge) * 420 + drift * 220, .05, t);
    P(this.screech.g.gain, scHi, .05, t);
    P(this.screech.fl.frequency, 1750 + slip * 580 + Math.sin(t * 11) * 55, .05, t);
    // bloqueo de frenos: la goma patina parada
    const lk = on * tarmac * Math.max(car.lockF || 0, (car.lockR || 0) * .8) * (sp > 5 ? 1 : 0) * (1 - Math.min(.8, (car.water || 0) * 1.4));
    P(this.lockS.g.gain, Math.min(.62, lk * .68), .03, t); P(this.lockS2.g.gain, Math.min(.2, lk * .22), .03, t);
    P(this.lockS.fl.frequency, 820 + sp * 3.2 + Math.sin(t * 23) * 30, .03, t); P(this.lockS2.fl.frequency, 2050 + sp * 6, .03, t);
    // agua: siseo proporcional a la velocidad y a la lámina de agua
    const wetK = on * Math.min(1, (car.water || 0) * 1.5) * Math.min(1, sp / 55) * (1 - cab * .45);
    P(this.spray.g.gain, wetK * .075, .1, t); P(this.spray.fl.frequency, 4600 - sp * 14, .1, t);
    P(this.sprayLow.g.gain, wetK * .1, .1, t);
    // pianos con panorama direccional (izquierda/derecha según las ruedas apoyadas)
    let kerbL = 0, kerbR = 0;
    if (car.wheels && car.wheels.length === 4) {
      kerbL = (car.wheels[0].onKerb ? 0.6 : 0) + (car.wheels[2].onKerb ? 0.4 : 0);
      kerbR = (car.wheels[1].onKerb ? 0.6 : 0) + (car.wheels[3].onKerb ? 0.4 : 0);
    } else if (car.onKerb) {
      if ((car.lat || 0) < 0) kerbL = 1; else kerbR = 1;
    }
    const kerbAmt = Math.max(kerbL, kerbR);
    P(this.rumbleLfo.frequency, Math.max(5, sp / 0.68), .04, t);
    P(this.rumble.g.gain, on * kerbAmt * .34 * Math.min(1, sp / 18), .025, t);
    P(this.kerbSq.frequency, Math.max(5, sp / 0.68), .04, t);
    P(this.kerbMid.g.gain, on * kerbAmt * .2 * Math.min(1, sp / 18), .025, t);
    P(this.kerbMid.fl.frequency, 360 + Math.min(1, sp / 70) * 180, .1, t);
    // rodadura sobre el asfalto (más fuerte con carga aerodinámica a alta velocidad)
    const onTarmac = car.surface === 'asfalto' || car.surface === 'piano' ? 1 : car.surface === 'escapatoria' ? .7 : .2;
    const rollAmt = on * onTarmac * Math.min(1, sp / 70);
    P(this.roll.g.gain, rollAmt * (.05 + Math.min(1, sp / 80) * .07), .08, t);
    P(this.roll.fl.frequency, 180 + sp * 5.5, .1, t);
    P(this.rollLfo.frequency, Math.max(1, sp / (2 * Math.PI * .36)), .05, t);
    P(this.rollLow.g.gain, rollAmt * .06, .1, t);
    P(this.tread.g.gain, on * onTarmac * Math.min(.035, sp * sp * .0000075), .1, t);
    P(this.tread.fl.frequency, 2000 + sp * 14, .1, t);
    // roce con el muro mientras dura el contacto
    const scr = on * ((car.wallContact || 0) > 0 && sp > 3 ? Math.min(1, sp / 30) : 0);
    P(this.scrape.g.gain, scr * .11, scr ? .02 : .08, t);
    P(this.scrape.fl.frequency, 1100 + sp * 18, .05, t);
    P(this.scrapeLfo.frequency, 14 + sp * .9, .05, t);
    if (this.rumblePan) P(this.rumblePan.pan, Math.max(-0.85, Math.min(0.85, (kerbR - kerbL) * 0.85)), .04, t);
    const offt = car.surface === 'hierba' || car.surface === 'grava' || car.surface === 'arena' || car.surface === 'escapatoria' || car.surface === 'acera';
    P(this.gravel.g.gain, on * (offt ? (car.surface === 'grava' || car.surface === 'arena' ? .14 : .08) : 0) * Math.min(1, sp / 15), .05, t);
    P(this.gravel.fl.frequency, car.surface === 'hierba' ? 520 : 1050, .1, t);
    // modo adelantamiento: zumbido eléctrico mientras está activo
    const otOn = car.overtakeActive ? 1 : 0;
    P(this.otOsc.frequency, 600 + sp * 30, .05, t);
    P(this.otOsc2.frequency, (600 + sp * 30) * 2.01, .05, t);
    P(this.otF.frequency, 1500 + sp * 40, .05, t);
    P(this.otG.gain, on * otOn * .04, .08, t);

    // rivales
    const list = Array.isArray(rival) ? rival : rival ? [rival] : [];
    for (const R of this.rivals) if (!on || (R.car && !list.includes(R.car))) R.car = null;
    if (on) for (const o of list) if (!this.rivals.some(R => R.car === o)) { const R = this.rivals.find(R => !R.car); if (R) { R.car = o; R.t = -1; R.vr = 0; } }
    const fwx = Math.sin(car.heading), fwz = Math.cos(car.heading);
    for (const R of this.rivals) {
      const o = R.car; if (!o) { P(R.g.gain, 0, .08, t); continue; }
      const dx = o.pos.x - listenerPos.x, dz = o.pos.z - listenerPos.z, d = Math.hypot(dx, dz);
      const along = dx * fwx + dz * fwz, lat = (dx * -fwz + dz * fwx) / Math.max(1, d);   // derecha del coche = (-fz, fx)
      if (R.t >= 0 && t > R.t) {
        const vr = (d - R.d) / Math.max(1e-3, t - R.t);         // velocidad radial (+ se aleja)
        R.vr += (Math.max(-90, Math.min(90, vr)) - R.vr) * (1 - Math.pow(.7, frames));
        // pasada: cruza de delante a detrás (o al revés) muy cerca → golpe de aire
        if (Math.sign(along) !== Math.sign(R.along) && d < 9 && Math.abs(car.v - o.v) > 4) { this.whooshPan(-lat); this.passBy(lat, Math.abs(car.v - o.v), o.category === 'F2', cab); }
      }
      R.d = d; R.t = t; R.along = along;
      R.v.setType(o.category === 'F2' ? 'F2' : 'F1');
      const ol = o.throttle || 0;
      R.v.update(Math.max(3000, o.rpm || 4000), 1, 343 / (343 + R.vr), .035);
      // el escape apunta hacia atrás: detrás del rival se oye más abierto que por delante
      const behind = d > .5 ? (dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) / d : 0, open = .5 + .5 * Math.max(-1, Math.min(1, behind));
      const vol = Math.min(1, 14 / (d + 6)) * Math.max(0, 1 - d / 170) * (.12 + .16 * ol) * (.7 + .5 * open) * (1 - cab * .35);
      P(R.g.gain, vol, .05, t);
      P(R.f.frequency, (700 + ol * 2600 + open * 1800) * (.35 + .65 * Math.exp(-d / 70)) + 250, .05, t);
      if (R.pan) P(R.pan.pan, Math.max(-.9, Math.min(.9, lat * .9 * Math.min(1, d / 4))), .05, t);
    }
  }

  // ---------- efectos puntuales ----------
  env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(.0001, t + attack + dur);
  }
  burst({ freq = 200, dur = .25, gain = .5, type = 'lowpass', q = 1, at = 0, attack = .004, white = false, pan = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + at;
    const src = ctx.createBufferSource(); src.buffer = white ? this.whiteBuf : this.noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
    const g = ctx.createGain(); this.env(g, t, gain, attack, dur);
    src.connect(fl); fl.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.fxBus); }
    else g.connect(this.fxBus);
    src.start(t, Math.random() * .9); src.stop(t + attack + dur + .05);
    return fl;
  }
  tone({ f0 = 100, f1 = 50, dur = .2, gain = .3, type = 'sine', at = 0 } = {}) {
    const ctx = this.ctx, t = ctx.currentTime + at;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); this.env(g, t, gain, .004, dur);
    o.connect(g); g.connect(this.fxBus); o.start(t); o.stop(t + dur + .05);
  }
  pop(s = 1, at = 0) {
    if (!this.ctx) return;
    this.burst({ freq: 300 + Math.random() * 500, dur: .035 + Math.random() * .03, gain: .22 * s, type: 'bandpass', q: 1.2, at, attack: .002, white: true });
    this.tone({ f0: 160 + Math.random() * 80, f1: 60, dur: .05, gain: .16 * s, type: 'triangle', at });
  }
  // compresor en bombeo al cortar gas (F2): ráfaga de soplidos cada vez más lentos
  flutter() { for (let i = 0; i < 5; i++) this.burst({ freq: 2100 - i * 170, dur: .035, gain: .034 * (1 - i * .16), type: 'bandpass', q: 2.4, attack: .006, white: true, at: .04 + i * (.038 + i * .004) }); }
  blowOff() { this.burst({ freq: 4500, dur: .25, gain: .05, type: 'highpass', q: .5, attack: .01, white: true }); }
  // golpe real por capas: impulso grave del monocasco · crujido/astillado de fibra de carbono · tipo de barrera
  // (guardarraíl metálico con resonancia inarmónica, muro de hormigón seco o barrera de neumáticos blanda) ·
  // lluvia de piezas que rebotan y se arrastran. Contacto entre coches: carbono contra carbono + goma contra goma.
  // grabaciones reales de choques (CC0, ver LICENSES/CHOQUES.md): se cargan al empezar; mientras tanto suena la versión sintetizada
  async loadCrash() {
    if (this.crash || !this.ctx) return; this.crash = {};
    await Promise.all(['fuerte1', 'fuerte2', 'fuerte3', 'medio1', 'medio2', 'medio3', 'toque1', 'toque2', 'toque3', 'restos1', 'restos2', 'roce1'].map(async n => {
      try { const r = await fetch(`./assets/choques/${n}.mp3`); if (!r.ok) return; const b = await this.ctx.decodeAudioData(await r.arrayBuffer()), d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .02) i++; b.t0 = Math.max(0, i / b.sampleRate - .002); this.crash[n] = b; } catch { /* sin muestra: queda la síntesis */ }
    }));
  }
  sample(name, { gain = 1, rate = 1, pan = 0, at = 0, lp = 0, hp = 0 } = {}) {
    const b = this.crash?.[name]; if (!b) return false; const ctx = this.ctx, t = ctx.currentTime + at, s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; let n = s;
    const add = x => { n.connect(x); n = x; }; if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = .5; add(f); } if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; add(f); }
    const g = ctx.createGain(); g.gain.value = gain; add(g); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); add(p); } n.connect(this.fxBus); s.start(t, b.t0); return true;
  }
  impactReal(s, opts, pan) {
    const C = this.crash; if (!C?.fuerte1 || !C.medio1 || !C.toque1) return false; const now = this.ctx.currentTime, far = Math.max(0, Math.min(1, opts.far || 0));
    if (now - (this.hitT ?? -9) < .13 && s < (this.hitS || 0) * 1.4) return true; this.hitT = now; this.hitS = s;      // el mismo golpe repartido en varios pasos suena una vez
    const v = this.hitN = ((this.hitN ?? Math.random() * 3 | 0) + 1) % 3, id = p => p + (v + 1), r = .94 + Math.random() * .12, wall = opts.isWall !== false, soft = opts.barrier === 'tecpro' || opts.barrier === 'neumaticos';
    const lp = far ? 5200 - far * 4000 : soft ? 2300 : 0, G = (1 - far) ** 1.6, o = { pan, lp };
    if (s < 5) this.sample(id('toque'), { ...o, rate: r, gain: (.22 + s * .07) * G });
    else if (s < 13) { const k = (s - 5) / 8; this.sample(id('medio'), { ...o, rate: r * (1.06 - k * .08), gain: (.55 + k * .4) * G }); if (!wall) this.sample(id('toque'), { ...o, rate: r * .9, gain: .35 * G }); }
    else { const k = Math.min(1, (s - 13) / 17); this.sample(id('fuerte'), { ...o, rate: r * (1.04 - k * .1), gain: (.85 + k * .35) * G }); this.sample(v % 2 ? 'restos1' : 'restos2', { ...o, rate: r, at: .22 + Math.random() * .15, gain: (.18 + k * .3) * G, pan: pan * .4 }); }
    if (wall && !soft && s > 6 && !far) this.sample('roce1', { pan, rate: r, at: .05, gain: Math.min(.26, s * .012), hp: 300 });
    if (s > 7 && !far) this.tone({ f0: 62, f1: 34, dur: .13 + Math.min(.14, s * .005), gain: Math.min(.34, .1 + s * .011), type: 'sine' });      // el golpe que se siente en el cuerpo, desde el habitáculo
    return true;
  }
  impact(s, opts = {}) {
    if (!this.ctx) return;
    s = Math.max(0, Math.min(40, s || 0));
    if (this.impactReal(s, opts, Math.max(-.85, Math.min(.85, (opts.side || 0) * .65)))) return;
    if (opts.far) return;
    const k = Math.min(1, s / 22);
    const pan = Math.max(-0.85, Math.min(0.85, (opts.side || 0) * 0.65));
    const wall = opts.isWall !== false;
    const kind = wall ? (opts.barrier || (Math.random() < .5 ? 'metal' : 'hormigon')) : 'coche';
    // 1) impulso grave del chasis (no estridente)
    this.tone({ f0: wall ? 88 : 120, f1: 30, dur: .18 + k * .3, gain: .3 + k * .45, type: 'sine' });
    this.burst({ freq: 160 + k * 120, dur: .12 + k * .2, gain: .25 + k * .4, type: 'lowpass', q: .9, pan });
    // 2) crujido de carbono: transitorio seco + astillado (ráfagas cortas en medios-agudos)
    this.burst({ freq: 1800 + Math.random() * 900, dur: .03 + k * .03, gain: .12 + k * .22, type: 'bandpass', q: 1.4, pan, white: true, attack: .001 });
    const cracks = 1 + Math.round(k * 4);
    for (let i = 0; i < cracks; i++) this.burst({ freq: 900 + Math.random() * 2200, dur: .018 + Math.random() * .03, gain: (.05 + k * .1) * (1 - i / (cracks + 1)), type: 'bandpass', q: 3, pan, white: true, attack: .001, at: .01 + i * (.018 + Math.random() * .02) });
    // 3) barrera
    if (kind === 'metal') {
      // guardarraíl: chapa atornillada a postes. Parciales inarmónicos muy amortiguados (sin campana) y traqueteo de los anclajes
      const f = 170 + Math.random() * 60;
      [[1, .13], [2.76, .07], [5.4, .035]].forEach(([m, gg], i) => this.tone({ f0: f * m, f1: f * m * .9, dur: (.13 + k * .12) / (1 + i * .7), gain: gg * (.4 + k), type: 'triangle', at: .004 }));
      this.burst({ freq: 760, dur: .09 + k * .12, gain: .12 + k * .22, type: 'bandpass', q: 1.1, pan, white: true, attack: .002 });
      for (let i = 0; i < 2 + k * 3; i++) this.burst({ freq: 420 + Math.random() * 500, dur: .03, gain: (.05 + k * .08) * (1 - i * .15), type: 'bandpass', q: 1.8, pan, at: .05 + i * (.045 + Math.random() * .03) });
    } else if (kind === 'hormigon') {
      this.burst({ freq: 380, dur: .08 + k * .1, gain: .15 + k * .2, type: 'lowpass', q: 2, pan, at: .002 });
    } else if (kind === 'tecpro') {
      // bloques de espuma con piel de plástico: golpe hueco y largo, casi sin agudos
      this.tone({ f0: 92, f1: 44, dur: .22 + k * .12, gain: .24 * (.5 + k), type: 'sine' });
      this.burst({ freq: 300, dur: .16 + k * .14, gain: .14 + k * .2, type: 'lowpass', q: .8, pan, attack: .008 });
    } else if (kind === 'neumaticos') {
      this.tone({ f0: 70, f1: 40, dur: .25, gain: .25 * (.5 + k), type: 'sine' });
    } else {
      // coche contra coche: goma contra goma (chirrido grave corto) + golpe de alerón
      this.burst({ freq: 620 + Math.random() * 200, dur: .12 + k * .15, gain: .06 + k * .12, type: 'bandpass', q: 4, pan, at: .015 });
      this.tone({ f0: 300, f1: 140, dur: .06, gain: .06 + k * .08, type: 'triangle', at: .01 });
    }
    // 4) piezas: tintineos y arrastres aleatorios durante ~0,6 s en golpes fuertes
    if (k > .35) {
      const n = 3 + Math.round(k * 6);
      for (let i = 0; i < n; i++) {
        const at = .06 + Math.random() * (.25 + k * .45);
        this.burst({ freq: 1400 + Math.random() * 3000, dur: .015 + Math.random() * .03, gain: .03 + Math.random() * .04 * k, type: 'bandpass', q: 5, pan: pan + (Math.random() - .5) * .6, white: true, attack: .001, at });
      }
      this.burst({ freq: 2400, dur: .3 + k * .4, gain: .025 + k * .035, type: 'bandpass', q: 1.2, pan, white: true, attack: .03, at: .08 });
    }
  }
  // fondo contra el asfalto: chispazo breve de los patines de titanio + golpe sordo amortiguado (sin chasquido feo)
  plank(s = 1) {
    if (!this.ctx) return;
    const k = Math.max(.2, Math.min(1.5, s));
    this.burst({ freq: 3200 + Math.random() * 900, dur: .05 + k * .07, gain: .035 + k * .035, type: 'bandpass', q: 1.6, white: true, attack: .003 });
    this.burst({ freq: 1300, dur: .04 + k * .05, gain: .02 + k * .02, type: 'bandpass', q: 2, white: true, attack: .002, at: .01 });
    this.tone({ f0: 95, f1: 55, dur: .07 + k * .04, gain: .07 + k * .06, type: 'sine' });
  }
  // pistola neumática de boxes: silbido de aire + martilleo de la llave
  wheelGun(level = 1, dur = .3, at = 0) {
    if (!this.ctx || level <= .02) return; const n = Math.round(dur * 46);
    this.burst({ freq: 3400, dur: dur + .08, gain: .05 * level, type: 'bandpass', q: .9, white: true, attack: .01, at });
    for (let i = 0; i < n; i++) this.burst({ freq: 1500 + i / n * 900, dur: .012, gain: .05 * level, type: 'bandpass', q: 3, white: true, attack: .001, at: at + i / 46 });
  }
  // público: rugido que crece y aplausos (ruido filtrado con ráfagas), para la salida y el podio
  crowd(dur = 6, level = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = .6;
    const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.16 * level, t + 1.2); g.gain.setTargetAtTime(.07 * level, t + 2, 1.5); g.gain.setTargetAtTime(.0001, t + dur - 1.2, .5);
    src.connect(f); f.connect(g); g.connect(this.fxBus); src.start(t, Math.random()); src.stop(t + dur + .5);
    for (let i = 0; i < dur * 14; i++) this.burst({ freq: 1500 + Math.random() * 1800, dur: .02, gain: .02 * level * Math.random(), type: 'bandpass', q: 2, white: true, attack: .001, at: .5 + Math.random() * (dur - 1.5), pan: (Math.random() - .5) * 1.6 });
  }
  // fanfarria de metales sintetizada (acordes de sierra filtrada) para el podio
  fanfare() {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + .1;
    const seq = [[0, .32, [392, 494, 587]], [.36, .32, [440, 554, 659]], [.72, .5, [523, 659, 784]], [1.3, .26, [494, 587, 740]], [1.6, 1.4, [523, 659, 784, 1047]]];
    for (const [at, d, notes] of seq) for (const fq of notes) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fq; o.detune.value = (Math.random() - .5) * 8;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t0 + at); lp.frequency.linearRampToValueAtTime(2600, t0 + at + .08); lp.frequency.setTargetAtTime(1400, t0 + at + .1, .2);
      const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t0 + at); g.gain.linearRampToValueAtTime(.035, t0 + at + .04); g.gain.setTargetAtTime(.024, t0 + at + .1, .15); g.gain.setTargetAtTime(.0001, t0 + at + d, .12);
      o.connect(lp); lp.connect(g); g.connect(this.fxBus); o.start(t0 + at); o.stop(t0 + at + d + .8);
    }
  }
  firework() {
    if (!this.ctx) return;
    const pan = (Math.random() - .5) * 1.2;
    this.burst({ freq: 140, dur: .35, gain: .12, type: 'lowpass', q: .8, pan });
    for (let i = 0; i < 8; i++) this.burst({ freq: 2500 + Math.random() * 3000, dur: .02, gain: .025, type: 'bandpass', q: 3, white: true, attack: .001, at: .15 + Math.random() * .6, pan: pan + (Math.random() - .5) * .4 });
  }
  shift(up) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // golpe mecánico seco de la caja secuencial. El corte de encendido lo marca la física (car.shiftCut).
    this.tone({ f0: up ? 145 : 115, f1: 58, dur: .055, gain: .1, type: 'triangle' });
    this.burst({ freq: up ? 1150 : 680, dur: .042, gain: .06, type: 'bandpass', q: 2.2 });
    this.blipT = up ? 0 : t + .13;
    if (up) this.clip('cambio', { gain: .2, rate: this.voice.type === 'F2' ? .78 : 1 });
    if (up) this.pop(.55, .022);            // al volver el encendido, estallido del combustible sin quemar
    if (!up) {
      // golpe de gas al reducir + petardeo del escape
      const n = 2 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) this.pop(.7 + Math.random() * .5, .03 + i * (.04 + Math.random() * .05));
    }
  }
  // trozo de assets/motores/fx.mp3
  clip(name, { gain = 1, rate = 1, pan = 0, from = 0, fade = .006 } = {}) {
    const b = this.fx?.[name]; if (!b) return false;
    const ctx = this.ctx, t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = b.buf; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + fade); s.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.fxBus); } else g.connect(this.fxBus);
    s.start(t, b.t + from, b.d - from); return true;
  }
  // adelantamiento pegado: cola de una pasada exterior grabada (desde justo antes del cruce), con su propio Doppler
  passBy(lat, rel, f2, cab = 0) {
    const t = this.ctx.currentTime; if (t - this.passT < 1.6 || rel < 8) return; this.passT = t;
    this.clip('pasada', { gain: Math.min(.14, .05 + rel * .002) * (1 - cab * .45), rate: (f2 ? .84 : 1.04) * (.95 + Math.random() * .1), pan: -lat * .7, from: PASS_PEAK - .22, fade: .09 });
  }
  beep(high = false) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const f = high ? 1320 : 660, dur = high ? .55 : .22;
    for (const [type, mul, gn] of [['sine', 1, .1], ['triangle', 2, .03]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mul;
      const g = ctx.createGain(); this.env(g, t, gn, .005, dur);
      o.connect(g); g.connect(this.fxBus); o.start(t); o.stop(t + dur + .1);
    }
  }
  whoosh() { this.whooshPan(0); }
  whooshPan(pan = 0) {
    if (!this.ctx) return;
    const fl = this.burst({ freq: 600, dur: .55, gain: .16, type: 'bandpass', q: .9, attack: .12, pan });
    if (fl) { const t = this.ctx.currentTime; fl.frequency.setValueAtTime(500, t); fl.frequency.exponentialRampToValueAtTime(2200, t + .15); fl.frequency.exponentialRampToValueAtTime(400, t + .6); }
  }
  // aviso de penalización: dos pitidos graves de "dirección de carrera"
  penaltyBeep() {
    if (!this.ctx) return;
    this.tone({ f0: 660, f1: 660, dur: .12, gain: .12, type: 'square' });
    this.tone({ f0: 520, f1: 520, dur: .16, gain: .12, type: 'square', at: .16 });
  }
  // activación del modo adelantamiento: barrido eléctrico ascendente
  overtakeOn() {
    if (!this.ctx) return;
    this.tone({ f0: 300, f1: 1400, dur: .35, gain: .08, type: 'sawtooth' });
    this.whoosh();
  }
  ui() { this.uiSfx('select'); }
  // iOS deja el audio «interrupted» tras una llamada o al cambiar de app: también hay que reanudarlo
  get parado() { return !!this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed'; }
  revive() { if (this.parado) this.ctx.resume()?.catch?.(() => { /* hace falta un toque */ }); }
  silence() {
    if (!this.engineGain) return;
    const t = this.ctx.currentTime;
    // lo ya programado (fanfarria, público, fuegos, golpes, pistolas de boxes) se va con su canal; lo que suene después usa uno nuevo
    const viejo = this.fxBus; viejo.gain.setTargetAtTime(0, t, .04); setTimeout(() => viejo.disconnect(), 400);
    this.fxBus = this.ctx.createGain(); this.fxBus.gain.value = .9; this.fxBus.connect(this.master);
    for (const g of [this.engineGain.gain, this.wind.g.gain, this.wind2.g.gain, this.screech.g.gain, this.screech2.g.gain, this.gravel.g.gain, this.intake.g.gain, this.rumble.g.gain, this.turboG.gain, this.otG.gain, ...this.rivals.map(R => R.g.gain), this.spray.g.gain, this.sprayLow.g.gain, this.lockS.g.gain, this.lockS2.g.gain, this.kerbMid.g.gain, this.roll.g.gain, this.rollLow.g.gain, this.tread.g.gain, this.scrape.g.gain, this.whineG.gain]) {
      g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .05); g._v = 0;
    }
    this.spool = 0; this.uT = -1;
  }
}
