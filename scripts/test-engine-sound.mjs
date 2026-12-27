// Sonido del motor medido: el GameAudio real se renderiza sin tarjeta de sonido (OfflineAudioContext), se guarda en WAV y se
// comprueba el espectro (órdenes del cigüeñal), el Doppler de un rival, el nivel de pico y que el golpe no deja campana.
// Son medidas: no sustituyen a escucharlo. Uso: node scripts/test-engine-sound.mjs [carpeta para los WAV]
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { startServer } from '../server.mjs';
const OUT = process.argv[2] || null; if (OUT) mkdirSync(OUT, { recursive: true });
const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch();
const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/LICENSE`, { waitUntil: 'commit' }).catch(() => {});
let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`); };
const SR = 44100;
async function render(name, secs, scenario, real = false) {
  const b64 = await page.evaluate(async ({ secs, scenario, SR, real }) => {
    const { GameAudio } = await import('/js/audio.js');
    const off = new OfflineAudioContext(2, secs * SR, SR), save = window.AudioContext; window.AudioContext = function () { return off; };
    const a = new GameAudio(); a.sync = true; a.volume = 1; a.sfxVol = 1; a.init(); window.AudioContext = save; await a.crashReady; if (!real) a.crash = {}; else if (Object.keys(a.crash).length !== 12) throw new Error('faltan muestras de choque');
    const fn = new Function('t', 'a', scenario);
    const car = { rpm: 5000, throttle: 0, v: 0, heading: 0, pos: { x: 0, y: 0, z: 0 }, category: 'F1', surface: 'asfalto', wheels: [], slip: 0, boost: 0, water: 0, lockF: 0, lockR: 0 };
    const step = (t) => { const s = fn(t, a) || {}; Object.assign(car, s.car || {}); a.update(car, s.rivals || null, car.pos, true); };
    step(0);
    for (let t = 1 / 60; t < secs - .01; t += 1 / 60) off.suspend(t).then(() => { step(t); off.resume(); });
    const buf = await off.startRendering(), L = buf.getChannelData(0), R = buf.getChannelData(1), o = new Int16Array(L.length * 2); let pk = 0;
    for (let i = 0; i < L.length; i++) { pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { pk, d: btoa(s) };
  }, { secs, scenario, SR, real });
  const pcm = Buffer.from(b64.d, 'base64');
  if (OUT) { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); writeFileSync(`${OUT}/${name}.wav`, Buffer.concat([h, pcm])); }
  const i16 = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2), m = new Float32Array(i16.length / 2); for (let i = 0; i < m.length; i++) m[i] = (i16[i * 2] + i16[i * 2 + 1]) / 65536;
  return { m, pk: b64.pk };
}
const lvl = (m, f, t0, t1) => { const a = t0 * SR | 0, b = t1 * SR | 0, w = 2 * Math.PI * f / SR; let re = 0, im = 0; for (let i = a; i < b; i++) { const h = .5 - .5 * Math.cos(2 * Math.PI * (i - a) / (b - a)); re += m[i] * h * Math.cos(w * i); im += m[i] * h * Math.sin(w * i); } return 20 * Math.log10(Math.hypot(re, im) / (b - a) * 4 + 1e-9); };
const peakF = (m, f0, f1, t0, t1, df = 1) => { let bf = 0, bl = -999; for (let f = f0; f <= f1; f += df) { const l = lvl(m, f, t0, t1); if (l > bl) { bl = l; bf = f; } } return [bf, bl]; };
const rms = (m, t0, t1) => { let s = 0; const a = t0 * SR | 0, b = t1 * SR | 0; for (let i = a; i < b; i++) s += m[i] * m[i]; return 20 * Math.log10(Math.sqrt(s / (b - a)) + 1e-9); };
const centroid = (m, t0, t1) => { let c = 0, e = 0; for (let i = (t0 * SR | 0) + 1; i < t1 * SR; i++) { c += (m[i] - m[i - 1]) ** 2; e += m[i] ** 2; } return SR / (2 * Math.PI) * Math.sqrt(c / e); };

const res = {};
for (const [cat, rpm] of [['F1', 12000], ['F2', 8600]]) {
  const g = await render(`${cat}_gas_a_fondo`, 2, `return { car: { category: '${cat}', rpm: ${rpm}, throttle: 1, v: 80, boost: 1 } }`);
  const f3 = rpm / 60 * 3, [pf, pl] = peakF(g.m, f3 - 25, f3 + 25, .7, 1.7), between = lvl(g.m, f3 * .87, .7, 1.7), f15 = lvl(g.m, f3 / 2, .7, 1.7);
  ok(`${cat}: encendido (orden 3) en su frecuencia a ${rpm} rpm`, Math.abs(pf - f3) <= 2 && pl - between > 25, { esperado: f3, medido: pf, dB: +pl.toFixed(1), entre_ordenes: +between.toFixed(1), orden_1_5: +f15.toFixed(1) });
  const o = await render(`${cat}_retencion`, 2, `return { car: { category: '${cat}', rpm: ${rpm - 1500}, throttle: 0, v: 80, boost: 0 } }`);
  res[cat] = { gas: centroid(g.m, .7, 1.7), ret: centroid(o.m, .7, 1.7), pk: Math.max(g.pk, o.pk) };
  ok(`${cat}: en retención suena más flojo que con gas`, rms(o.m, .7, 1.7) < rms(g.m, .7, 1.7) - 2, { gas: +rms(g.m, .7, 1.7).toFixed(1), retencion: +rms(o.m, .7, 1.7).toFixed(1) });
  ok(`${cat}: sin saturación digital`, res[cat].pk < 1, res[cat].pk.toFixed(3));
}
ok('F1 y F2 tienen timbre distinto (F2 más grave)', res.F1.gas > res.F2.gas * 1.15, { F1_Hz: res.F1.gas | 0, F2_Hz: res.F2.gas | 0 });
{ // barrido de aceleración con cambios: el orden 3 sigue al régimen sin huecos de nivel
  for (const cat of ['F1', 'F2']) {
    const max = cat === 'F1' ? 12000 : 8650, min = max * .62;
    const s = await render(`${cat}_aceleracion`, 6, `const T = 1.4, g = Math.floor(t / T), u = (t % T) / T, up = a.g !== undefined && g > a.g; a.g = g; if (up) a.shift(true); return { car: { category: '${cat}', rpm: ${min} + (${max} - ${min}) * u, throttle: 1, v: 30 + t * 9, boost: 1, shiftCut: u < .03 && t > 1 ? .02 : 0 } }`);
    let lo = 0, hi = -99; for (let t = .3; t < 5.7; t += .1) { const r = rms(s.m, t, t + .1); lo = Math.min(lo, r); hi = Math.max(hi, r); }
    ok(`${cat}: barrido continuo sin silencios ni saltos grandes`, hi - lo < 14 && s.pk < 1, { min: +lo.toFixed(1), max: +hi.toFixed(1) });
  }
}
{ // Doppler: rival que llega y se va a 60 m/s (jugador parado, motor al ralentí)
  const p = await render('rival_doppler', 4, `if (!a.solo) { a.solo = 1; a.cabB.disconnect(); } const z = 120 - 60 * t; return { car: { rpm: 4000, throttle: 0 }, rivals: [a.o = Object.assign(a.o || {}, { pos: { x: 6, y: 0, z }, heading: Math.PI, v: 60, rpm: 11000, throttle: 1, category: 'F1' })] }`);
  const [a] = peakF(p.m, 440, 760, .9, 1.4, 1), [b] = peakF(p.m, 380, 640, 2.6, 3.1, 1), e = 550;
  ok('Doppler de rival: agudo al llegar, grave al alejarse', a > e * 1.12 && b < e * .91, { base: e, llega: a, se_va: b, teoria: [e * 343 / 283 | 0, e * 343 / 403 | 0] });
}
for (const kind of ['metal', 'hormigon', 'neumaticos', 'tecpro']) {
  const c = await render(`golpe_${kind}`, 2.5, `if (!a.solo) { a.solo = 1; a.cabB.disconnect(); } if (t > .5 && !a.hitDone) { a.hitDone = 1; a.impact(30, { isWall: true, side: 0, barrier: '${kind}' }); } return { car: { rpm: 3000, throttle: 0 } }`);
  // campana = un tono puro que destaca mucho sobre el resto pasados 0,5 s
  let tone = -99, sum = 0, n = 0; for (let f = 150; f < 2500; f += 9) { const l = lvl(c.m, f, 1.05, 1.45); tone = Math.max(tone, l); sum += l; n++; }
  const pk = rms(c.m, .5, .6), tail = rms(c.m, 1.3, 1.6);
  ok(`Golpe (${kind}): seco, sin campana`, tail < pk - 14 && c.pk < 1, { golpe: +pk.toFixed(1), cola: +tail.toFixed(1), tono_max: +tone.toFixed(1), media: +(sum / n).toFixed(1) });
}
// choques con las grabaciones reales: ataque inmediato, cola de restos que cae, sin tono de campana y más fuerte cuanto más golpe
{ const hit = async (n, s, o) => { const c = await render('choque_' + n, 3.4, `if (!a.solo) { a.solo = 1; a.cabB.disconnect(); } if (t > .5 && !a.hitDone) { a.hitDone = 1; a.impact(${s}, ${o}); } return { car: { rpm: 3000, throttle: 0 } }`, true); let tone = -99, sum = 0, k = 0; for (let f = 150; f < 2500; f += 9) { const l = lvl(c.m, f, .75, 1.15); tone = Math.max(tone, l); sum += l; k++; } return { pk: c.pk, at: rms(c.m, .5, .56), body: rms(c.m, .5, .9), mid: rms(c.m, 1, 1.4), end: rms(c.m, 3, 3.3), bell: tone - sum / k, hz: centroid(c.m, .5, .9) }; };
  const R = {}; for (const [n, s, o] of [['toque', 3, '{ isWall: false, side: 1 }'], ['medio', 9, "{ isWall: true, side: -1, barrier: 'metal' }"], ['fuerte', 30, "{ isWall: true, side: 0, barrier: 'hormigon' }"], ['neumaticos', 30, "{ isWall: true, side: 0, barrier: 'neumaticos' }"], ['lejos', 25, '{ isWall: true, far: .6 }']]) { const r = R[n] = await hit(n, s, o); ok(`Choque real (${n}): entra al instante y se apaga, sin campana`, r.at > r.end + 12 && r.bell < 24 && r.pk < 1, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(1)]))); }
  ok('Choque real: más fuerte cuanto más golpe', R.fuerte.body > R.medio.body && R.medio.body > R.toque.body + 3 && R.lejos.body < R.fuerte.body - 4); ok('Choque real: el fuerte arrastra restos y contra gomas suena sordo', R.fuerte.mid > R.toque.mid + 8 && R.neumaticos.hz < R.fuerte.hz * .85); }
{ const w = await render('lluvia_y_bloqueo', 3, `return { car: { rpm: 7000, throttle: .3, v: 60, water: t < 1.5 ? .7 : 0, lockF: t > 2 ? .9 : 0 } }`);
  const hf = (t0, t1) => { let e = 0; for (let i = (t0 * SR | 0) + 2; i < t1 * SR; i++) e += (w.m[i] - 2 * w.m[i - 1] + w.m[i - 2]) ** 2; return 10 * Math.log10(e / ((t1 - t0) * SR) + 1e-12); };
  ok('Agua: siseo agudo audible en las medidas', hf(.6, 1.4) > hf(1.75, 2) + 1.5, { mojado: +hf(.6, 1.4).toFixed(1), seco: +hf(1.75, 2).toFixed(1) });
  // media de la banda del chirrido (el ruido en una sola frecuencia cambia ±5 dB de una pasada a otra)
  const banda = (a, b) => { let e = 0, n = 0; for (let f = 880; f <= 1160; f += 7) { e += 10 ** (lvl(w.m, f, a, b) / 10); n++; } return 10 * Math.log10(e / n); }, con = banda(2.3, 2.9), sin = banda(1.72, 2);
  ok('Rueda bloqueada: chirrido presente', rms(w.m, 2.3, 2.9) > rms(w.m, 1.75, 2) - 6 && con > sin + 3, { con: +con.toFixed(1), sin: +sin.toFixed(1) }); }
ok('Sin errores de página', !errs.length, errs.slice(0, 3));
console.log(`\nMotor y efectos: ${pass} OK, ${fail} fallos`);
await browser.close(); server.close(); process.exit(fail ? 1 : 0);
