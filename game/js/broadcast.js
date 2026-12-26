// FORMULA ULTIMATE — Retransmisión: reproductor de voces grabadas (con voz del sistema como reserva) + subtítulo breve,
// y banderas de pista F1/F2 (verde, amarilla, doble amarilla, azul, blanca, blanca y negra, rayas rojas y amarillas,
// cuadros) calculadas a partir del estado real de la carrera.


// ---------------- voces de la retransmisión ----------------
import { VOZ_LISTA } from './vozManifest.js';
const VOZ_DIR = 'assets/voz/', LRU_MAX = 64;

export class Narrator {
  // Reproduce frases grabadas (assets/voz) encadenando nombre + frase sin huecos; si a una frase le falta algún clip se
  // usa la voz del sistema en español y, sin ella, solo el subtítulo. Una única cola: nunca se solapan dos frases, y una
  // frase importante (prio 2) corta la que suena con un fundido corto.
  constructor(el) {
    this.el = el; this.enabled = true; this.captionsOn = true; this.voz = true; this.volume = .8; this.queue = []; this.busy = false; this.hideT = null; this.nextT = null;
    this.gen = 0; this.onDuck = null; this.spoken = 0; this.captions = 0; this.played = 0; this.audio = null; this.idleAt = 0;
    this.lista = new Set(VOZ_LISTA); this.buf = new Map(); this.live = []; this.bus = null;
    let synth = null;
    try { synth = typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null; } catch (_) { synth = null; }
    this.synth = synth; this.voice = null;
    const choose = () => {
      if (!this.synth) return;
      try {
        const vs = this.synth.getVoices() || [];
        this.voice = vs.find(v => /^es[-_](AR|419|MX|US)/i.test(v.lang) && /natural|neural|online/i.test(v.name)) || vs.find(v => /^es/i.test(v.lang) && /natural|neural|online/i.test(v.name)) || vs.find(v => /^es[-_]ES/i.test(v.lang)) || vs.find(v => /^es/i.test(v.lang)) || null;
      } catch (_) { this.voice = null; }
    };
    choose();
    if (this.synth) {
      try { if (this.synth.addEventListener) this.synth.addEventListener('voiceschanged', choose); else this.synth.onvoiceschanged = choose; } catch (_) { /* */ }
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) this.cancel(); });
  }
  get hasVoice() { return !!(this.synth && this.voice); }
  get hasClips() { return this.lista.size > 0; }
  hasClip(id) { return this.lista.has(id); }
  // ---- clips: descarga perezosa, decodificación y memoria limitada ----
  load(id) {
    const c = this.buf.get(id); if (c) { this.buf.delete(id); this.buf.set(id, c); return c; }
    const ctx = this.audio?.ctx; if (!ctx || !this.lista.has(id)) return Promise.resolve(null);
    const pr = fetch(`${VOZ_DIR}${id}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).then(b => b && ctx.decodeAudioData(b)).then(b => { pr.b = b ? trim(b) : null; return pr.b; }).catch(() => null);
    this.buf.set(id, pr); while (this.buf.size > LRU_MAX) this.buf.delete(this.buf.keys().next().value);
    return pr;
  }
  preload(ids) { if (this.enabled && this.voz) for (const id of ids) this.load(id); }
  // cadena de retransmisión: recorte de graves, presencia y compresión; la radio del ingeniero va con banda estrecha
  chain() {
    const a = this.audio, c = a.ctx; if (this.bus) return this.bus; const f = (type, fr, g, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = fr; if (g) n.gain.value = g; if (q) n.Q.value = q; return n; };
    const out = c.createGain(), comp = c.createDynamicsCompressor(); comp.threshold.value = -22; comp.ratio.value = 3.6; comp.attack.value = .004; comp.release.value = .16; comp.connect(out); out.connect(a.mainOut || c.destination);
    const tv = f('highpass', 105), pres = f('peaking', 2900, 3.2, .8), air = f('highshelf', 8500, 1.5); tv.connect(pres); pres.connect(air); air.connect(comp);
    const rd = f('highpass', 420, 0, .8), rl = f('lowpass', 3100, 0, .9), ws = c.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.4) * .72; ws.curve = cv; rd.connect(rl); rl.connect(ws); ws.connect(comp);
    return this.bus = { out, tv, radio: rd };
  }
  // prio: 0 ambiente · 1 normal · 2 importante (corta lo que se esté diciendo)
  // o: { clips: [ids en orden], who: 'relator'|'comentarista'|'ingeniero', ttl: segundos de vigencia en cola }
  say(text, prio = 1, o = {}) {
    if (!this.enabled || !text) return false;
    if (prio >= 2) { this.cancel(); }
    else if (this.queue.length > 1 && prio === 0) return false;     // no acumular comentarios de ambiente
    // cola llena: se sacrifica la frase menos importante, no la que lleva más tiempo esperando
    if (this.queue.length > 4) { let k = 0; this.queue.forEach((x, i) => { if (x.prio < this.queue[k].prio) k = i; }); if (this.queue[k].prio > prio) return false; this.queue.splice(k, 1); }
    if (o.clips && this.voz) for (const id of o.clips) this.load(id);
    this.queue.push({ text, prio, ...o, exp: performance.now() + (o.ttl || 60) * 1000 });
    if (!this.busy) this.next();
    return true;
  }
  _duck(on) { if (this.onDuck) try { this.onDuck(on); } catch (_) { /* */ } }
  next() {
    clearTimeout(this.nextT); this.nextT = null;
    let it = this.queue.shift(); while (it && it.exp < performance.now()) it = this.queue.shift();
    if (!it || !this.enabled) { this.busy = false; this.idleAt = performance.now(); this._duck(false); this.hide(1200); return; }
    this.busy = true;
    const g = ++this.gen, ctx = this.audio?.ctx;
    if (this.voz && it.clips?.length && ctx?.state === 'running' && it.clips.every(id => this.lista.has(id))) {
      // si la red tarda más de 0,7 s, la frase ha perdido su momento: sale por la vía de reserva
      Promise.race([Promise.all(it.clips.map(id => this.load(id))), new Promise(r => setTimeout(r, 700))]).then(bs => { if (g !== this.gen) return; if (bs && bs.every(Boolean)) this.playClips(it, bs, g); else this.speak(it, g); });
      return;
    }
    this.speak(it, g);
  }
  playClips(it, bs, g) {
    const c = this.audio.ctx, B = this.chain(), gn = c.createGain(); gn.gain.value = 1; gn.connect(it.who === 'ingeniero' ? B.radio : B.tv); B.out.gain.value = Math.max(0, Math.min(1.4, this.volume * 1.25));
    let t = c.currentTime + .02; const t0 = t; this._duck(true); this.caption(it.text, it.who); this.captions++; this.played++; this.live.push(gn);
    bs.forEach((b, i) => { const s = c.createBufferSource(); s.buffer = b; s.connect(gn); s.start(t); t += b.duration + (i < bs.length - 1 ? .035 : 0); });
    this.nextT = setTimeout(() => { if (g !== this.gen) return; this.live = this.live.filter(x => x !== gn); gn.disconnect(); this._duck(false); this.next(); }, (t - t0) * 1000 + (it.who === 'ingeniero' ? 120 : 190));
  }
  speak(it, g) {
    const text = it.text; this.caption(text, it.who); this.captions++;
    const dur = 900 + text.length * 62;
    const go = () => { if (g !== this.gen) return; this.nextT = setTimeout(() => { if (g === this.gen) this.next(); }, 220); };
    if (this.voz && this.hasVoice) {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.voice = this.voice; u.lang = this.voice.lang; u.rate = it.who === 'comentarista' ? 1.03 : 1.12; u.pitch = it.who === 'comentarista' ? .92 : it.who === 'ingeniero' ? .85 : 1.04; u.volume = Math.max(0, Math.min(1, this.volume));
        let done = false; const fin = () => { if (done) return; done = true; if (g === this.gen) this._duck(false); go(); };
        u.onend = fin; u.onerror = fin;
        setTimeout(fin, dur + 4000);          // red de seguridad si el navegador no avisa del final
        try { if (this.synth.paused) this.synth.resume(); } catch (_) { /* */ }
        this._duck(true);
        this.synth.speak(u); this.spoken++;
        return;
      } catch (_) { this._duck(false); /* sin voz: solo rótulo */ }
    }
    this.nextT = setTimeout(() => { if (g === this.gen) this.next(); }, dur);
  }
  caption(text, who = 'relator') {
    if (!this.el || !this.captionsOn) return;
    clearTimeout(this.hideT);
    const p = this.el.querySelector('p'), b = this.el.querySelector('b'); if (p) p.textContent = text; if (b) b.textContent = who === 'ingeniero' ? 'Radio' : '';
    this.el.dataset.who = who; this.el.classList.remove('show'); void this.el.offsetWidth; this.el.classList.add('show');
    this.hideT = setTimeout(() => this.el.classList.remove('show'), 1600 + text.length * 68);
  }
  hide(ms = 0) { if (!this.el) return; clearTimeout(this.hideT); this.hideT = setTimeout(() => this.el.classList.remove('show'), ms); }
  cancel() {
    this.gen++; this.queue.length = 0; this.busy = false; clearTimeout(this.nextT); this.nextT = null; this.idleAt = typeof performance !== 'undefined' ? performance.now() : 0;
    for (const g of this.live) try { const t = this.audio.ctx.currentTime; g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + .07); setTimeout(() => g.disconnect(), 120); } catch (_) { /* */ }
    this.live.length = 0;
    if (this.synth) try { this.synth.cancel(); } catch (_) { /* */ }
    this._duck(false);
  }
  stop() { this.cancel(); this.hide(0); }
}
// el codificador MP3 añade silencio al principio y al final: se recorta para encadenar nombre y frase sin hueco
function trim(b) {
  const d = b.getChannelData(0), sr = b.sampleRate, th = .006; let i = 0, j = d.length - 1; while (i < j && Math.abs(d[i]) < th) i++; while (j > i && Math.abs(d[j]) < th) j--;
  i = Math.max(0, i - (sr * .008 | 0)); j = Math.min(d.length, j + (sr * .03 | 0)); if (i < sr * .015 && d.length - j < sr * .02) return b;
  const o = new AudioBuffer({ length: Math.max(1, j - i), numberOfChannels: b.numberOfChannels, sampleRate: sr }); for (let k = 0; k < b.numberOfChannels; k++) o.copyToChannel(b.getChannelData(k).subarray(i, j), k); return o;
}

// ---------------- banderas ----------------
// devuelve la bandera prioritaria que ve el jugador en su tramo
export const FLAG_INFO = {
  verde: { t: 'Bandera verde', s: 'Pista despejada' },
  amarilla: { t: 'Bandera amarilla', s: 'Peligro delante · reduce, no adelantes' },
  doble_amarilla: { t: 'Doble amarilla', s: 'Coche parado en pista · prepárate para detenerte' },
  azul: { t: 'Bandera azul', s: 'Te van a doblar · deja pasar' },
  blanca: { t: 'Bandera blanca', s: 'Vehículo lento en pista' },
  bn: { t: 'Blanca y negra', s: 'Advertencia por límites de pista' },
  aceite: { t: 'Rayas rojas y amarillas', s: 'Superficie deslizante · tierra en la pista' },
  cuadros: { t: 'Bandera a cuadros', s: 'Fin de la carrera' }
};
export function computeFlag(r, state) {
  const p = r.player.phys, t = r.track, N = t.N;
  if (r.phase !== 'race') return null;
  if (p.finished) return 'cuadros';
  const now = r.time;
  // blanca y negra: 3.º o 4.º aviso por límites (como en F1/F2)
  if ((p.tl?.warnings || 0) >= 3 && now - (state.bnT ?? -99) < 6) return 'bn';
  const ahead = (c) => { let d = ((c.phys.progress - p.progress) % N + N) % N; return d * t.ds; };
  let flag = null, best = Infinity; const lentos = state.lentos || (state.lentos = new Map());
  for (const c of r.cars) {
    if (c.isPlayer || c.garage || c.phys.finished || c.phys.inPit) continue;
    if (now < 10 && (c.phys.lap || 0) <= 1 && !c.dnf && !(c.phys.wallContact > 0)) continue; // aún saliendo de la parrilla
    const d = ahead(c);
    if (d > 0 && d < 420) {
      const v = Math.abs(c.phys.v);
      // lentitud relativa a la velocidad normal de ese punto (una chicane lenta no es un coche lento)
      const ratio = v / Math.max(14, (t.speed && t.speed[c.phys.index]) || 40);
      // en una horquilla con tráfico van todos despacio: solo es «lento» quien lo es un rato seguido y sin otro coche justo delante
      const cola = r.cars.some(o => { if (o === c || o.garage || o.phys.inPit) return false; const g = ((o.phys.progress - c.phys.progress) % N + N) % N * t.ds; return g > 0 && g < 45; });
      if (ratio >= .5 || cola) lentos.delete(c); else if (!lentos.has(c) || lentos.get(c) > now) lentos.set(c, now);
      const lleva = lentos.has(c) ? now - lentos.get(c) : 0;
      const off = c.phys.surface && c.phys.surface !== 'asfalto' && c.phys.surface !== 'piano';
      if (v < 4 && Math.abs(c.phys.lat) < (t.halfAt?.[c.phys.index] ?? t.half) + 1) { if (d < best || flag !== 'doble_amarilla') { flag = 'doble_amarilla'; best = d; } }
      else if (flag !== 'doble_amarilla' && ((off && v < 30) || (c.phys.wallContact || 0) > 0 || (ratio < .3 && lleva > .7 && now > 8))) { flag = 'amarilla'; best = Math.min(best, d); }
      else if (!flag && lleva > 2.5 && now > 8) flag = 'blanca';
    }
  }
  if (flag) return flag;
  // azul: un coche con una vuelta de ventaja a menos de 1,2 s detrás
  for (const c of r.cars) {
    if (c.isPlayer || c.garage) continue;
    if (c.phys.progress - p.progress > N * .5) {
      const behind = ((p.progress - c.phys.progress) % N + N) % N * t.ds;
      if (behind > 0 && behind / Math.max(20, c.phys.v) < 1.2) return 'azul';
    }
  }
  if (now - (state.dirtT ?? -99) < 5) return 'aceite';
  if (state.prev && state.prev !== 'verde' && state.prev !== 'cuadros' && now - (state.clearT ?? 0) < 2.5) return 'verde';
  return null;
}
