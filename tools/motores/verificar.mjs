// Comprobación offline de los motores grabados: render con el GameAudio real (OfflineAudioContext) y medidas de
// frecuencia de encendido contra las rpm, clics, pico, nivel y coste (fuentes y automatizaciones programadas).
// Uso: node tools/motores/verificar.mjs CARPETA_SALIDA [--sin-muestras]
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { startServer } from '../../server.mjs';
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true }); const block = process.argv.includes('--sin-muestras');
const server = await startServer(0, '127.0.0.1'), browser = await chromium.launch(), page = await browser.newPage(), errs = [];
page.on('pageerror', e => errs.push(e.message));
if (block) await page.route('**/assets/motores/**', r => r.abort());
await page.goto(`http://127.0.0.1:${server.address().port}/LICENSE`, { waitUntil: 'commit' }).catch(() => {});
const SR = 44100;
async function render(name, secs, scenario) {
  const r = await page.evaluate(async ({ secs, scenario, SR }) => {
    const { GameAudio } = await import('/js/audio.js');
    const off = new OfflineAudioContext(2, secs * SR, SR), save = window.AudioContext; window.AudioContext = function () { return off; };
    let sched = 0; const P = AudioParam.prototype, st = P.__st || (P.__st = P.setTargetAtTime); P.setTargetAtTime = function (...a) { sched++; return st.apply(this, a); };
    const a = new GameAudio(); a.sync = true; a.volume = 1; a.sfxVol = 1; a.init(); window.AudioContext = save; await a.crashReady;
    const fn = new Function('t', 'a', scenario);
    const car = { rpm: 5000, throttle: 0, v: 0, heading: 0, pos: { x: 0, y: 0, z: 0 }, category: 'F1', surface: 'asfalto', wheels: [], slip: 0, boost: 0, water: 0, lockF: 0, lockR: 0 };
    const step = (t) => { const s = fn(t, a) || {}; Object.assign(car, s.car || {}); a.update(car, s.rivals || null, car.pos, true); };
    step(0);
    for (let t = 1 / 60; t < secs - .01; t += 1 / 60) off.suspend(t).then(() => { step(t); off.resume(); });
    const buf = await off.startRendering(), L = buf.getChannelData(0), R = buf.getChannelData(1), o = new Int16Array(L.length * 2); let pk = 0;
    for (let i = 0; i < L.length; i++) { pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return { pk, d: btoa(s), sampled: !!a.voice.sampled, voices: a.voice.src.length + a.rivals.reduce((n, R) => n + R.v.src.length, 0), sched: Math.round(sched / secs) };
  }, { secs, scenario, SR });
  const pcm = Buffer.from(r.d, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(`${OUT}/${name}.wav`, Buffer.concat([h, pcm]));
  const i16 = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2), m = new Float32Array(i16.length / 2); for (let i = 0; i < m.length; i++) m[i] = (i16[i * 2] + i16[i * 2 + 1]) / 65536;
  return { ...r, d: undefined, m };
}
const lvl = (m, f, a, b) => { const w = 2 * Math.PI * f / SR; let re = 0, im = 0; for (let i = a; i < b; i++) { const h = .5 - .5 * Math.cos(2 * Math.PI * (i - a) / (b - a)); re += m[i] * h * Math.cos(w * i); im += m[i] * h * Math.sin(w * i); } return Math.hypot(re, im) / (b - a) * 4; };
const rmsDb = (m, a, b) => { let s = 0; for (let i = a; i < b; i++) s += m[i] * m[i]; return 20 * Math.log10(Math.sqrt(s / (b - a)) + 1e-9); };
// salto entre muestras fuera de lo que da el propio material (un clic destaca sobre el percentil 99,9)
const clicks = m => { const d = []; for (let i = SR * .2 | 0; i < m.length; i++) d.push(Math.abs(m[i] - 2 * m[i - 1] + m[i - 2])); const s = [...d].sort((x, y) => x - y); return +(s[s.length - 1] / s[s.length * .999 | 0]).toFixed(2); };
const report = {};
for (const [cat, lo, hi] of [['F1', 4500, 12200], ['F2', 3500, 8750]]) {
  // rampa lenta de vueltas con gas: la línea de encendido tiene que seguir rpm/20
  const r = await render(`${cat}_rampa`, 10, `return { car: { category: '${cat}', rpm: ${lo} + (${hi} - ${lo}) * Math.min(1, t / 9.6), throttle: 1, v: 40, boost: 1 } }`);
  let worst = 0, mn = 99, mx = -99; const errsF = [];
  for (let t = .6; t < 9.4; t += .4) {
    const a = t * SR | 0, b = (t + .2) * SR | 0, f = (lo + (hi - lo) * (t + .06) / 9.6) / 20; let bf = 0, bl = 0;
    for (let g = f * .9; g <= f * 1.1; g += 1) { const l = lvl(r.m, g, a, b); if (l > bl) { bl = l; bf = g; } }
    errsF.push(Math.abs(bf / f - 1) * 100); const db = rmsDb(r.m, a, b); mn = Math.min(mn, db); mx = Math.max(mx, db);
  }
  errsF.sort((x, y) => x - y); worst = errsF.at(-1);
  report[cat] = { muestras: r.sampled, fuentes: r.voices, automatizaciones_por_s: r.sched, error_encendido_mediano_pct: +errsF[errsF.length >> 1].toFixed(2), error_max_pct: +worst.toFixed(2), rms_min: +mn.toFixed(1), rms_max: +mx.toFixed(1), pico: +r.pk.toFixed(3), indice_clic: clicks(r.m) };
  // a bordo: salida, subida de marchas, levantada y reducciones, en cabina
  const max = cat === 'F1' ? 11800 : 8500;
  const o = await render(`${cat}_a_bordo`, 11, `a.setCockpit(1); const M = ${max}; let rpm, thr = 1, v = 30 + Math.min(t, 7) * 9;
    if (t < 1) { rpm = 4500 + 2500 * t; v = 0; } else if (t < 7) { const u = ((t - 1) % 1.5) / 1.5, g = Math.floor((t - 1) / 1.5); rpm = M * (.66 + .34 * u); if (g > (a.g || 0)) { a.g = g; a.shift(true); a.sc = t + .03; } }
    else { thr = t > 9.6 ? 1 : 0; const u = ((t - 7) % .65) / .65, g = Math.floor((t - 7) / .65); rpm = t > 9.6 ? M * (.62 + (t - 9.6) * .2) : M * (.9 - .28 * u); if (g > (a.dn || 0) && t < 9.6) { a.dn = g; a.shift(false); } v = t > 9.6 ? 30 : 90 - (t - 7) * 22; }
    return { car: { category: '${cat}', rpm, throttle: thr, v, boost: thr, shiftCut: a.sc > t ? .02 : 0 } }`);
  report[cat + '_a_bordo'] = { pico: +o.pk.toFixed(3), indice_clic: clicks(o.m), automatizaciones_por_s: o.sched, rms: +rmsDb(o.m, SR, 10 * SR).toFixed(1) };
}
// pasada: rival F1 que adelanta al jugador, parado a un lado, a 70 m/s
const p = await render('pasada', 5, `const z = -130 + 70 * t; return { car: { rpm: 3500, throttle: 0, v: 0 }, rivals: [a.o = Object.assign(a.o || {}, { pos: { x: 5, y: 0, z }, heading: 0, v: 70, rpm: 10500, throttle: 1, category: 'F1' })] }`);
report.pasada = { pico: +p.pk.toFixed(3), indice_clic: clicks(p.m), fuentes: p.voices, automatizaciones_por_s: p.sched };
report.errores = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close(); server.close();
