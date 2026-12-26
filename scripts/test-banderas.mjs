// Banderas: sin incidentes no hay bandera blanca; con un coche averiado que circula lento, sí.
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';
const sv = await startServer(0, '127.0.0.1'), br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let mal = 0;
const Q = [1, 5, 6, 8, 9, 4];
const uno = async () => { while (Q.length) { const t = Q.shift(), p = await br.newPage({ viewport: { width: 480, height: 270 } });
  await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?q=baja&auto=race&track=${t}&clima=seco&autopilot=1&nointro=1`); await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 90000 });
  const o = await p.evaluate(async () => { window.__freeze = true; const { computeFlag } = await import('./js/broadcast.js'), G = __game, R = G.race, st = {}; while (R.phase !== 'race') G.sim(1, 1 / 60); const n = {}; let falsas = 0;
    for (let i = 0; i < 400; i++) { G.sim(.2, 1 / 60); const f = computeFlag(R, st); if (f) n[f] = (n[f] || 0) + 1; if (f === 'blanca' && !R.cars.some(c => c.phys.damaged || c.phys.tyre.w.some(w => w.punct))) falsas++; }
    // coche lento de verdad: 150 m por delante, limitado a 12 m/s
    const c = R.sorted.find(c => !c.isPlayer), q = R.player.phys, T = R.track, st2 = {}; let vista = 0; for (let i = 0; i < 40; i++) { for (const o of R.cars) if (o !== c && !o.isPlayer) o.garage = true; c.phys.progress = q.progress + Math.round(150 / T.ds); c.phys.index = c.phys.progress % T.N; c.phys.lat = 0; c.phys.surface = 'asfalto'; c.phys.wallContact = 0; c.phys.v = Math.max(5, (T.speed[c.phys.index] || 40) * .4); R.time += .2; if (computeFlag(R, st2) === 'blanca') vista++; }
    return { id: T.def.id, n, falsas, vista }; });
  const ok = o.falsas === 0 && o.vista > 5; if (!ok) mal++; console.log(ok ? 'PASS' : 'FAIL', JSON.stringify(o)); await p.close(); } };
await Promise.all([uno(), uno(), uno()]); await br.close(); sv.close(); console.log(mal ? mal + ' fallos' : 'TODO BIEN'); process.exit(mal ? 1 : 0);
