// FORMULA ULTIMATE — Voz de motor en WebAudio a partir de los bucles calculados en engineSynth.js.
// Cada régimen tiene un bucle con gas y otro en retención. Todos arrancan en la misma fase y su velocidad de lectura es siempre
// rpm/régimen: siguen en fase entre sí y el fundido entre dos regímenes no cancela armónicos.
import { ENGINES, renderEngineLoop } from './engineSynth.js';

const cache = new Map();                      // `${tipo}@${frecuencia de muestreo}` → { loops, done, wait }
function toBuffer(ctx, L) { const b = ctx.createBuffer(1, L.data.length, ctx.sampleRate); b.copyToChannel(L.data, 0); return { buf: b, rpm: L.rpm }; }
// calcula los bucles en tareas cortas (≈25 ms cada una) para no congelar la interfaz; sync: todos de golpe (medición)
export function engineLoops(ctx, type, sync = false) {
  const key = type + '@' + ctx.sampleRate; let e = cache.get(key);
  if (!e) {
    e = { type, on: [], off: [], done: false, wait: [] }; cache.set(key, e);
    const jobs = ENGINES[type].rpms.flatMap((rpm, i) => [[rpm, 1, i, 11 + i], [rpm, 0, i, 71 + i]]);
    const one = () => { const [rpm, load, i, seed] = jobs.shift(); (load ? e.on : e.off)[i] = toBuffer(ctx, renderEngineLoop({ type, rpm, load, sr: ctx.sampleRate, seed })); };
    e.finish = () => { while (jobs.length) one(); if (!e.done) { e.done = true; for (const f of e.wait.splice(0)) f(); } };
    if (!sync) { const next = () => { if (e.done) return; one(); if (jobs.length) setTimeout(next, 12); else e.finish(); }; setTimeout(next, 0); }
  }
  if (sync) e.finish();
  return e;
}

export class EngineVoice {
  // full: gas + retención (jugador). Los rivales usan solo la capa de gas.
  constructor(ctx, out, { full = true, sync = false } = {}) {
    this.ctx = ctx; this.out = out; this.full = full; this.sync = sync; this.type = null; this.set = null; this.src = []; this.rpm0 = 5000;
  }
  get ready() { return !!this.set; }
  setType(type) {
    if (type === this.want) return; this.want = type;
    const e = engineLoops(this.ctx, type, this.sync), use = () => { if (this.want === type) this.build(e); };
    if (e.done) use(); else e.wait.push(use);
  }
  build(e) {
    const ctx = this.ctx, t = ctx.currentTime + .01;
    for (const s of this.src) { s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, .03); try { s.n.stop(t + .25); } catch { /* ya parado */ } }
    this.src = []; this.set = e; this.type = e.type;
    const add = (b, load, i) => {
      const n = ctx.createBufferSource(); n.buffer = b.buf; n.loop = true; n.playbackRate.value = this.rpm0 / b.rpm;
      const g = ctx.createGain(); g.gain.value = 0; n.connect(g); g.connect(this.out); n.start(t);
      this.src.push({ n, g, rpm: b.rpm, load, i });
    };
    e.on.forEach((b, i) => add(b, 1, i)); if (this.full) e.off.forEach((b, i) => add(b, 0, i));
  }
  // rpm (con Doppler ya aplicado en `pitch`), carga 0..1
  update(rpm, load, pitch = 1, tau = .018) {
    if (!this.set) return;
    const t = this.ctx.currentTime, L = this.set.on, n = L.length;
    this.rpm0 = rpm * pitch;
    let i = 0; while (i < n - 2 && rpm > L[i + 1].rpm) i++;
    const u = Math.max(0, Math.min(1, (rpm - L[i].rpm) / (L[i + 1].rpm - L[i].rpm)));
    for (const s of this.src) {
      const w = s.i === i ? 1 - u : s.i === i + 1 ? u : 0;
      // en fase entre regímenes (fundido lineal); gas y retención se reparten por potencia
      const k = this.full ? Math.sqrt(s.load ? load : 1 - load) * (s.load ? 1 : .62) : 1;
      s.n.playbackRate.setTargetAtTime(Math.max(.05, rpm * pitch / s.rpm), t, tau);
      s.g.gain.setTargetAtTime(w * k, t, .03);
    }
  }
}
