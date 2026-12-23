// Calibra el límite real de cada curva con la física del juego y escribe game/js/paceData.js.
//   node scripts/calibrate-pace.mjs            (12 circuitos × F1/F2)
// Un piloto IA de pericia 1 rueda solo; en cada vuelta se prueba a subir o bajar la velocidad de cada curva y se conserva
// el cambio si el tramo mejora, sin salirse (centro del coche a menos de 0,2 m fuera de la línea) y sin aviso de límites.
import fs from 'node:fs';
import { headlessTrack, AIDriver, CarPhysics, TEAMS, DT } from './headless-race.mjs';
import { cornerStarts } from '../game/js/ai.js';
import { PACE } from '../game/js/paceData.js';
const out = { F1: {}, F2: {} };
const [desde = 0, hasta = 11, parcial] = process.argv.slice(2);   // en paralelo: node calibrate-pace.mjs 0 3 a.json … y luego juntar a.json b.json c.json
if (desde === 'juntar') { for (const f of process.argv.slice(3)) { const p = JSON.parse(fs.readFileSync(f)); Object.assign(out.F1, p.F1); Object.assign(out.F2, p.F2); } }
else for (let id = +desde; id <= +hasta; id++) {
  const t = await headlessTrack(id), st = cornerStarts(t), n = st.length;
  for (const cat of ['F1', 'F2']) {
    const team = cat === 'F1' ? { potencia: 94, aero: 94, manejo: 94 } : { potencia: 86, aero: 86, manejo: 86 };
    const run = (K) => {
      const p = new CarPhysics(t, team, { category: cat, compound: 'medio', tyreTemp: 100, tyreScale: 0, tyreLive: false, fuel: 6, seed: 5 }); p.placeOnGrid(t.grid[0]);
      PACE[cat][t.def.id] = K; const ai = new AIDriver(p, 1, 2);
      const sec = new Float64Array(n), bad = new Float64Array(n); let T = 0;
      const at = (i) => { let c = n - 1; for (let k = 0; k < n; k++) if (i >= st[k]) c = k; return i < st[0] ? n - 1 : c; };
      while (p.lapTimes.length < 2 && T < 320) {
        T += DT; ai.mistakeTimer = 9; const c = ai.control(DT, [p], T); p.step(DT, c, T, [p]);
        if (p.lap >= 1) { const k = at(p.index); sec[k] += DT; if (Math.abs(p.lat) > (t.halfAt?.[p.index] ?? t.half) + .2 || p.wallContact > 0) bad[k] += DT; for (const e of p.events) if (e.type === 'limites') bad[k] += 1; }
        p.events.length = 0;
      }
      return { lap: p.lapTimes[1] ?? 999, sec, bad };
    };
    // el F2 arranca de lo aprendido con el F1 si le sirve
    let K = Array(n).fill(1), best = run(K), seed = cat === 'F2' && out.F1[t.def.id]; if (seed) { const r = run(seed.map(x => (1 + x) / 2)); if (r.lap + 4 * r.bad.reduce((a, b) => a + b, 0) < best.lap + 4 * best.bad.reduce((a, b) => a + b, 0)) { K = seed.map(x => (1 + x) / 2); best = r; } }
    let step = Array(n).fill(.05); const first = best.lap, dead = Array(n).fill(0);
    // coste de un tramo: tiempo + castigo por cada segundo fuera (una curva de la que se sale nunca se da por buena)
    const cost = (r, c) => r.sec[c] + r.sec[(c + 1) % n] + 4 * (r.bad[c] + r.bad[(c + 1) % n]), total = (r) => r.lap + 4 * r.bad.reduce((a, b) => a + b, 0);
    for (let c = 0; c < n; c++) if (best.bad[c] > .02) step[c] = -.07;
    for (let it = 0; it < 60; it++) {
      // se alternan curvas pares e impares para que el cambio de una no contamine la medida de su vecina
      const trial = K.slice(); for (let c = it % 2; c < n; c += 2) if (dead[c] < 3) trial[c] = Math.min(1.35, Math.max(.6, K[c] + step[c]));
      const r = run(trial), next = K.slice();
      for (let c = it % 2; c < n; c += 2) {
        if (dead[c] >= 3) continue; const malo = best.bad[c] > .02;
        if (cost(best, c) - cost(r, c) > .004 && (r.bad[c] <= .02 || malo)) next[c] = trial[c]; else if (malo) step[c] = K[c] + step[c] <= .6 ? -.03 : Math.max(-.2, step[c] * 1.4); else { dead[c]++; step[c] *= dead[c] === 1 ? -.5 : -.6; }
      }
      const v = run(next); if (total(v) < total(best) - .001) { K = next; best = v; for (let c = 0; c < n; c++) if (best.bad[c] <= .02 && Math.abs(step[c]) > .05) step[c] = -.03; }
    }
    out[cat][t.def.id] = K.map(x => +x.toFixed(3)); PACE[cat][t.def.id] = out[cat][t.def.id];
    console.log(t.def.id, cat, 'curvas', n, first.toFixed(2), '->', best.lap.toFixed(2), 'fuera', best.bad.reduce((a, b) => a + b, 0).toFixed(2), out[cat][t.def.id].join(' '));
  }
}
if (parcial && desde !== 'juntar') { fs.writeFileSync(parcial, JSON.stringify(out)); process.exit(0); }
fs.writeFileSync(new URL('../game/js/paceData.js', import.meta.url), '// Generado por scripts/calibrate-pace.mjs: fracción extra de agarre utilizable en cada curva, por categoría y circuito.\n// Si cambia el trazado o la física, volver a ejecutarlo (con otro número de curvas se ignora y vale 1).\nexport const PACE = {\n' + ['F1', 'F2'].map(c => `  ${c}: {\n${Object.entries(out[c]).map(([k, v]) => `    '${k}': [${v.join(', ')}]`).join(',\n')}\n  }`).join(',\n') + '\n};\n');
