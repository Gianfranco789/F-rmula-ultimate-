// Lluvia por circuito: la frecuencia simulada sigue la estadística real de cada Gran Premio y es igual para todos con la misma semilla.
import { LLUVIA, probLluvia, climaSegunCircuito } from '../game/js/lluvia.js';
import { TRACKS } from '../game/js/tracks.js';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}`, x ?? ''); }, r = {};
ok('Todos los circuitos tienen datos', TRACKS.every(t => LLUVIA[t.id] && LLUVIA[t.id][0] <= LLUVIA[t.id][1]));
let worst = 0; for (const t of TRACKS) { let w = 0; const n = 20000; for (let s = 1; s <= n; s++) if (['lluvia', 'variable'].includes(climaSegunCircuito(t.id, s * 37 + 11))) w++; r[t.id] = +(w / n * 100).toFixed(1); worst = Math.max(worst, Math.abs(w / n - probLluvia(t.id))); }
ok('Frecuencia simulada a menos de 1,5 puntos de la real', worst < .015, r);
ok('Donde nunca llovió, nunca llueve', r.sakhir === 0 && r.yasmarina === 0);
ok('Misma semilla, mismo clima', [1, 77, 912345].every(s => climaSegunCircuito('spa', s) === climaSegunCircuito('spa', s)));
process.exit(bad ? 1 : 0);
