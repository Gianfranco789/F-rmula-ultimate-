// Vuelca bucles del sintetizador (engineSynth.js) a float32 para mezclarlos con las grabaciones. Uso: node synth_ref.mjs tipo rpm carga segundos semilla salida.f32
import { writeFileSync } from 'node:fs';
import { renderEngineLoop } from '../../game/js/engineSynth.js';
const [type, rpm, load, seconds, seed, out] = process.argv.slice(2);
const L = renderEngineLoop({ type, rpm: +rpm, load: +load, seconds: +seconds, seed: +seed, sr: 44100 });
writeFileSync(out, Buffer.from(L.data.buffer));
