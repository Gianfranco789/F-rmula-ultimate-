// FORMULA ULTIMATE — Voz de motor en WebAudio.
// Principal: bucles sacados de grabaciones libres (assets/motores, ver LICENSES/MOTORES.md y tools/motores/convertir.py).
// Respaldo, si no se pueden cargar: los bucles calculados en engineSynth.js.
// Cada régimen tiene un bucle con gas y otro en retención. Todos arrancan en la misma fase y su velocidad de lectura es siempre
// rpm/régimen: siguen en fase entre sí y el fundido entre dos regímenes no cancela la frecuencia de encendido.
import { ENGINES, renderEngineLoop } from './engineSynth.js';

const BASE = './assets/motores/';
let manifest = null;
const banks = new WeakMap();                  // contexto → { nombre → promesa }

// Envía un valor a un AudioParam solo si cambió de forma audible (programar automatizaciones cuesta CPU)
export function param(p, v, tau, t, rel = .007) {
  const l = p._v;
  if (l !== undefined && Math.abs(v - l) <= Math.max(Math.abs(l) * rel, 1e-4) && !(v === 0 && l !== 0)) return;
  p._v = v; p.setTargetAtTime(v, t, tau);
}

// carga diferida de un archivo de assets/motores ('f1' | 'f2' | 'fx'); devuelve null si falla
export function loadBank(ctx, name) {
  let m = banks.get(ctx); if (!m) banks.set(ctx, m = {});
  return m[name] ||= (async () => {
    try {
      manifest ||= fetch(BASE + 'motores.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
      const [man, r] = await Promise.all([manifest, fetch(BASE + name + '.mp3')]);
      if (!r.ok) return null;
      const buf = await ctx.decodeAudioData(await r.arrayBuffer()), d = buf.getChannelData(0);
      // clic de referencia al principio del archivo: mide el retardo que añade cada decodificador
      let pk = 0, at = 0; for (let i = 0, n = Math.min(d.length, buf.sampleRate * .1 | 0); i < n; i++) if (Math.abs(d[i]) > pk) { pk = Math.abs(d[i]); at = i; }
      if (pk < .3) return null;
      const off = at / buf.sampleRate - man.marca, e = man[name], piece = L => ({ buf, rpm: L.rpm, ls: L.t + off, le: L.t + off + L.d });
      if (name === 'fx') return Object.fromEntries(Object.entries(e).map(([k, v]) => [k, { buf, t: v.t + off, d: v.d }]));
      return { type: name.toUpperCase(), sample: true, on: e.on.map(piece), off: e.off.map(piece) };
    } catch { manifest = null; return null; }          // sin muestra: queda la síntesis
  })().then(x => { if (x) m[name].value = x; return x; });
}

const cache = new Map();                      // respaldo: `${tipo}@${frecuencia de muestreo}` → { on, off, done, wait }
function toBuffer(ctx, L) { const b = ctx.createBuffer(1, L.data.length, ctx.sampleRate); b.copyToChannel(L.data, 0); return { buf: b, rpm: L.rpm, ls: 0, le: 0 }; }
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
  // full: gas + retención (jugador). Los rivales usan solo dos bucles de gas.
  constructor(ctx, out, { full = true, sync = false } = {}) {
    this.ctx = ctx; this.out = out; this.full = full; this.sync = sync; this.type = null; this.set = null; this.src = []; this.lv = []; this.rpm0 = 5000;
  }
  get ready() { return !!this.set; }
  get sampled() { return !!this.set?.sample; }
  setType(type) {
    if (type === this.want) return; this.want = type;
    const name = type.toLowerCase(), pending = loadBank(this.ctx, name);
    if (pending.value) return this.build(pending.value);
    pending.then(set => {
      if (this.want !== type) return;
      if (set) return this.build(set);
      const e = engineLoops(this.ctx, type, this.sync), use = () => { if (this.want === type) this.build(e); };
      if (e.done) use(); else e.wait.push(use);
    });
  }
  build(e) {
    const ctx = this.ctx, t = ctx.currentTime + .01;
    for (const s of this.src) { s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, .03); try { s.n.stop(t + .25); } catch { /* ya parado */ } }
    this.src = []; this.set = e; this.type = e.type;
    this.level = e.sample ? (e.type === 'F1' ? 1.35 : 1.15) : 1;      // mismo volumen que el respaldo sintetizado
    const last = e.on.length - 1, use = this.full ? e.on.map((_, i) => i) : [1, last];
    this.lv = use.map(i => e.on[i].rpm);
    const add = (b, load, i) => {
      const n = ctx.createBufferSource(); n.buffer = b.buf; n.loop = true; n.loopStart = b.ls; n.loopEnd = b.le; n.playbackRate.value = this.rpm0 / b.rpm;
      const g = ctx.createGain(); g.gain.value = 0; n.connect(g); g.connect(this.out); n.start(t, b.ls);
      this.src.push({ n, g, rpm: b.rpm, load, i });
    };
    use.forEach((k, i) => add(e.on[k], 1, i)); if (this.full) use.forEach((k, i) => add(e.off[k], 0, i));
  }
  // rpm (con Doppler ya aplicado en `pitch`), carga 0..1
  update(rpm, load, pitch = 1, tau = .025) {
    if (!this.set) return;
    const t = this.ctx.currentTime, L = this.lv, n = L.length;
    this.rpm0 = rpm * pitch;
    let i = 0; while (i < n - 2 && rpm > L[i + 1]) i++;
    const u = Math.max(0, Math.min(1, (rpm - L[i]) / (L[i + 1] - L[i])));
    for (const s of this.src) {
      const w = s.i === i ? 1 - u : s.i === i + 1 ? u : 0;
      // en fase entre regímenes (fundido lineal); gas y retención se reparten por potencia
      const k = this.full ? Math.sqrt(s.load ? load : 1 - load) * (s.load ? 1 : .62) : 1;
      // los bucles que no suenan no necesitan seguir las rpm salvo que estén junto al tramo activo
      if (s.i >= i - 1 && s.i <= i + 2) param(s.n.playbackRate, Math.max(.05, rpm * pitch / s.rpm), tau, t, .003);
      param(s.g.gain, w * k * this.level, .03, t, .01);
    }
  }
}
