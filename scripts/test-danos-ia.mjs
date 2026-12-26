// Un rival con el coche dañado tiene que bajar el ritmo y seguir en pista, no salirse en cada curva.
import { headlessTrack, CarPhysics, AIDriver, TEAMS, DT } from './headless-race.mjs';
import { refreshDamage } from '../game/js/damage.js';
const CASOS = { sano: () => {}, 'aleron 50 %': p => { p.damage.fw = .5; }, 'aleron 100 %': p => { p.damage.fw = 1; }, 'suspension 50 %': p => { p.damage.susp[1] = .5; }, 'fondo y trasero 50 %': p => { p.damage.floor = .5; p.damage.rw = .5; }, 'pinchazo delantero': p => { p.tyre.w[0].punct = true; }, 'pinchazo trasero': p => { p.tyre.w[3].punct = true; } };
let mal = 0;
for (const id of [0, 3, 1]) { const t = await headlessTrack(id);
  for (const [n, f] of Object.entries(CASOS)) { const p = new CarPhysics(t, { ...TEAMS[0], potencia: 94, aero: 94, manejo: 94 }, { category: 'F1', compound: 'medio', tyreTemp: 100, tyreScale: 1, tyreLive: true, fuel: 20, seed: 5, damageLevel: 'reducido' }); p.placeOnGrid(t.grid[0]);
    const ai = new AIDriver(p, .95, 3), a = [p]; let time = 0, fuera = 0, sal = 0, en = false, max = 0; while (time < 25) { time += DT; p.step(DT, ai.control(DT, a, time), time, a); } f(p); refreshDamage(p); const L0 = p.lap, i0 = p.progress; ai.mistakeTimer = 1e9;
    let tt = 0; while (p.progress - i0 < t.N && tt < 260) { tt += DT; time += DT; p.step(DT, ai.control(DT, a, time), time, a); const d = Math.abs(p.lat) - (t.halfAt?.[p.index] ?? t.half) - 1.6; if (d > 0) { fuera += DT; max = Math.max(max, d); if (!en) sal++; en = true; } else if (d < -1.5) en = false; }
    const ok = p.progress - i0 >= t.N && sal <= 1 && max < 4; if (!ok) mal++; console.log(`${ok ? 'PASS' : 'FAIL'} ${t.def.id} · ${n}: vuelta ${tt.toFixed(1)} s, salidas ${sal}, fuera ${fuera.toFixed(1)} s, hasta ${max.toFixed(1)} m`); } }
console.log(mal ? `${mal} casos con salidas` : 'TODO BIEN'); process.exit(mal ? 1 : 0);
