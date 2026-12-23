// FORMULA ULTIMATE — Síntesis del motor desde el cigüeñal (pura: sin WebAudio, se puede medir en Node).
// Cada combustión es un pulso de presión colocado en su ángulo real del cigüeñal; los pulsos recorren los colectores de cada
// bancada (longitudes distintas), se juntan en la turbina y salen por el escape con sus resonancias. De ahí salen solos los
// órdenes: 3 por vuelta (encendido de un V6 de 4 tiempos) y los medios órdenes 1,5 / 4,5… que dan carácter.
//  F1 2026: V6 1.6 a 90° con cigüeñal de 3 muñequillas → encendidos desiguales (90°/150°), hasta 12 200 rpm, muy filtrado
//           por la turbina y con zumbido eléctrico agudo.
//  F2: V6 3.4 de un turbo, encendidos casi iguales (120°), hasta 8 750 rpm, cilindros grandes: más grave, más seco y rasposo.
const TAU = Math.PI * 2;
export const ENGINES = {
  F1: {
    rpms: [4200, 6400, 8600, 10600, 12200],
    // ángulo (° de cigüeñal, ciclo de 720°) y bancada de cada encendido
    fire: [[0, 0], [90, 1], [240, 0], [330, 1], [480, 0], [570, 1]],
    pulse: .00012, decay: .00062,                 // subida y caída del pulso (s)
    bank: [[.0011, .42], [.0014, .38]],            // retardo del colector (s) y reflexión de cada bancada
    reson: [[620, 3, .5], [1500, 3, .75], [2900, 2.5, .8], [5200, 2, .5]], // Hz, Q, nivel: tubo único largo
    lp: 9500, noise: .05, cyl: .035, drive: 1.9, body: .45
  },
  F2: {
    rpms: [3600, 5000, 6400, 7700, 8750],
    fire: [[0, 0], [120, 1], [240, 0], [360, 1], [480, 0], [600, 1]],
    pulse: .00022, decay: .0013,
    bank: [[.0026, .46], [.0032, .42]],
    reson: [[260, 3, .7], [640, 3, .6], [1350, 2.5, .5], [2500, 2, .32]],
    lp: 6500, noise: .10, cyl: .10, drive: 2.3, body: .55
  }
};
const lcg = (s) => () => (s = (s * 48271) % 2147483647) / 2147483647;
function biquadPeak(x, f, q, sr, out, gain) {      // pasabanda RBJ en bucle circular (dos vueltas: sin transitorio)
  const w = TAU * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const n = x.length;
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) {
    const y = b0 * (x[i] - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; if (r) out[i] += y * gain;
  }
}
// Bucle perfecto de `cycles` ciclos a un régimen fijo. load: 1 gas a fondo · 0 retención.
export function renderEngineLoop({ type = 'F1', rpm = 9000, load = 1, sr = 44100, seconds = .55, seed = 7 }) {
  const E = ENGINES[type], R = lcg(seed + Math.round(rpm) + (load ? 0 : 991));
  const cyc = 120 / rpm;                                      // s por ciclo de 720°
  const cycles = Math.max(8, Math.round(seconds / cyc)), n = Math.round(cycles * cyc * sr);
  const T = n / sr / cycles, exact = 120 / T;                 // régimen exacto del bucle (longitud entera de muestras)
  const bank = [new Float32Array(n), new Float32Array(n)];
  const cylK = E.fire.map(() => 1 + (R() - .5) * 2 * E.cyl);  // cada cilindro quema un poco distinto
  const jit = load ? .05 : .16, amp = load ? 1 : .42;
  // en retención se quema tarde e irregular (petardeo del escape): pulsos más anchos y desiguales
  const rise = E.pulse * (load ? 1 : 1.25), dec = E.decay * (load ? 1 : 1.5), len = Math.ceil((rise * 4 + dec * 7) * sr);
  for (let c = 0; c < cycles; c++) for (let k = 0; k < E.fire.length; k++) {
    const [ang, b] = E.fire[k], t0 = (c + ang / 720) * T + (R() - .5) * T * (load ? .0012 : .006);
    let a = amp * cylK[k] * (1 + (R() - .5) * 2 * jit); if (!load && R() < .1) a *= 1.9;
    const s0 = Math.floor(t0 * sr), fr = t0 * sr - s0, B = bank[b];
    for (let i = 0; i < len; i++) { const t = (i - fr) / sr; if (t < 0) continue; B[(((s0 + i) % n) + n) % n] += a * (1 - Math.exp(-t / rise)) * Math.exp(-t / dec) * (1 - t / (dec * 2.2)); }
  }
  // colectores: onda directa + reflexiones de cada bancada (peine) y suma en la turbina
  const mix = new Float32Array(n);
  for (let b = 0; b < 2; b++) {
    const [d, g] = E.bank[b], D = Math.round(d * sr), B = bank[b], fb = new Float32Array(n);
    for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) fb[i] = B[i] - g * fb[(i - D + n * 4) % n];
    for (let i = 0; i < n; i++) mix[i] += fb[i] * (b ? .9 : 1);
  }
  // turbulencia: ruido que solo suena mientras sale gas (sincronizado con los pulsos)
  let nz = 0, env = 0;
  for (let i = 0; i < n; i++) { env = Math.max(Math.abs(mix[i]), env * .996); nz = nz * .55 + (R() * 2 - 1) * .45; mix[i] += nz * env * E.noise * 4; }
  // escape: resonancias del tubo + cuerpo directo
  const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = mix[i] * E.body;
  for (const [f, q, g] of E.reson) biquadPeak(mix, f, q, sr, out, g * 2.2);
  // saturación (presión sonora altísima) y paso bajo de la turbina
  let mean = 0; for (let i = 0; i < n; i++) mean += out[i]; mean /= n;
  let pk = 1e-6; for (let i = 0; i < n; i++) { out[i] -= mean; pk = Math.max(pk, Math.abs(out[i])); }
  const a = 1 - Math.exp(-TAU * E.lp * (load ? 1 : .55) / sr); let y = 0, y2 = 0, dc = 0;
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const x = Math.tanh(out[i] / pk * E.drive * (load ? 1.6 : 1)); y += (x - y) * a; y2 += (y - y2) * a; if (r) mix[i] = y2; }
  for (let i = 0; i < n; i++) dc += mix[i]; dc /= n;
  let rms = 0; for (let i = 0; i < n; i++) { mix[i] -= dc; rms += mix[i] * mix[i]; } rms = Math.sqrt(rms / n) || 1;
  let k = .22 / rms, mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(mix[i])); if (mx * k > .98) k = .98 / mx;
  for (let i = 0; i < n; i++) mix[i] *= k;
  return { data: mix, rpm: exact, sr, cycles };
}
// juego completo de bucles de un motor
export function renderEngineSet(type, sr = 44100) {
  return ENGINES[type].rpms.map((rpm, i) => ({ on: renderEngineLoop({ type, rpm, load: 1, sr, seed: 11 + i }), off: renderEngineLoop({ type, rpm, load: 0, sr, seed: 71 + i }) }));
}
// energía (dB) de un orden del cigüeñal en un bucle (Goertzel)
export function orderLevel(loop, order) {
  const f = loop.rpm / 60 * order, w = TAU * f / loop.sr, d = loop.data; let re = 0, im = 0;
  for (let i = 0; i < d.length; i++) { re += d[i] * Math.cos(w * i); im += d[i] * Math.sin(w * i); }
  return 20 * Math.log10(Math.hypot(re, im) / d.length * 2 + 1e-9);
}
