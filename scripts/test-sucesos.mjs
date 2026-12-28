// Sucesos de carrera: probabilidades, auto de seguridad (nadie adelanta, el pelotón se junta, se relanza), costo de las decisiones,
// auto del día y averías de salida. Con «--navegador» prueba además la radio, el rebobinado, el limitador y las fallas en el juego.
import { makeRace, stepRace } from './headless-race.mjs';
import { formaEquipo, autoDelDia, averiaSalida } from '../game/js/sucesos.js';
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`); };
const nueva = (tr, laps, seed, o = {}) => makeRace(tr, { n: 20, laps, seed, player: 9, settings: { imprevistos: true, weather: 'seco', ...o } });
if (!process.argv.includes('--navegador')) {
  { let f = 0, c = 0, s = 0; const n = 400; for (let k = 1; k <= n; k++) { const r = await nueva(0, 6, k * 13); for (const q of r.suc.E.plan) q.que === 'falla' ? f++ : c++; s += r.suc.tocaSC; }
    ok('Fallas y choques como en la F1 real', Math.abs(f / n / 20 - .062) < .015 && Math.abs(c / n / 20 - .06) < .015, { fallas: +(f / n / 20).toFixed(3), choques: +(c / n / 20).toFixed(3) }); ok('Monza: auto de seguridad en 5 de 13 carreras', Math.abs(s / n - 5 / 13) < .08, (s / n).toFixed(2)); }
  { const r = await makeRace(0, { n: 20, laps: 4, seed: 7 }); ok('Desactivado no existe', !r.suc && !r.rc.suc); }
  for (const [tr, laps] of [[0, 6], [1, 7]]) {
    const r = await nueva(tr, laps, 5); r.suc.E.plan = []; let k = 0, pases = 0, ord = null, sal = 0, t0 = 0, fin = 0, tam = 9e9, dmin = 9e9, tarde = 0;
    while (r.time < 1500 && !fin) { stepRace(r); const E = r.suc.E; if (!t0 && r.suc.lider().phys.lap >= 1 && r.time > 40 && r.suc.sacarSC('accidente')) t0 = r.time; if (!E.sc) { if (t0) fin = r.time; continue; } if (++k % 60) continue; if (r.time - t0 > 12) tarde = 1;
      const A = r.cars.filter(c => !c.phys.retired && !c.phys.inPit).sort((a, b) => b.phys.progress + b.phys.frac - a.phys.progress - a.phys.frac), o = A.map(c => r.cars.indexOf(c)); if (ord && tarde) for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) { const a = ord.indexOf(o[i]), b = ord.indexOf(o[j]); if (a >= 0 && b >= 0 && a > b) pases++; } ord = o;
      tam = (A[0].phys.progress - A.at(-1).phys.progress) * r.track.ds; if (E.sc.fase === 'guia') { sal = Math.max(sal, E.sc.v); if (E.sc.junto > 5) dmin = Math.min(dmin, r.suc.dist(A[0].phys.index, Math.floor(E.sc.s) % r.track.N)); } }
    ok(`${r.def.id}: nadie adelanta con el auto de seguridad`, pases === 0, `${pases} pases`); ok(`${r.def.id}: el pelotón se junta y se relanza`, fin && tam < 520 && fin - t0 < r.suc.setup.lapT * 3.2, `${Math.round(tam)} m, ${Math.round(fin - t0)} s`); ok(`${r.def.id}: el líder nunca alcanza al auto de seguridad`, dmin > 6 && dmin < 60 && sal > 25, `a ${Math.round(dmin)} m, hasta ${Math.round(sal * 3.6)} km/h`);
    const v0 = r.time; while (r.time < v0 + 25) stepRace(r); ok(`${r.def.id}: después siguen a ritmo de carrera`, r.cars.filter(c => c.phys.v > 20 && !c.phys.retired).length > 14 && r.cars.every(c => c.ai.scV === Infinity), '');
  }
  { const r = await nueva(2, 10, 5), s = r.suc, H = (f) => { s.E.hist = Array.from({ length: 10 }, (_, k) => ({ n: 1, w: f(k + 1), sc: 0 })); }; s.setup.rule = { minStops: 0, minDry: 1 };
    H(l => l < 3 ? 0 : .5); const ya = s.costo('medio', [{ lap: 3, goma: 'intermedio' }]), nunca = s.costo('medio', []), t5 = s.costo('medio', [{ lap: 5, goma: 'intermedio' }]); ok('Si sigue lloviendo, parar ya es mejor que esperar y mucho mejor que quedarse', ya < t5 && t5 < nunca, { ya: Math.round(ya), espera: Math.round(t5), nunca: Math.round(nunca) });
    H(l => l === 3 ? .2 : 0); ok('Si para enseguida, quedarse con lisas gana', s.costo('medio', []) < s.costo('medio', [{ lap: 3, goma: 'intermedio' }]) - 5, '');
    H(() => 0); const n = s.costo('medio', [{ lap: 5, goma: 'duro' }]); s.E.hist[4].sc = 1; ok('Parar con auto de seguridad cuesta cerca de la mitad', s.costo('medio', [{ lap: 5, goma: 'duro' }]) < n - s.setup.loss * .3, `${Math.round(s.setup.loss)} s → ${Math.round(s.lossSC)} s`); }
  { const T = Array.from({ length: 11 }, (_, i) => ({ id: 't' + i, car: 96 - i * .75 })); let d = 0, n = 0, y = 0; for (let k = 0; k < 300; k++) { for (const t of T) { d += Math.abs(autoDelDia('c' + k, T, t.id).dif); n++; } y += !!averiaSalida('c' + k, ['a', 'b'], 'a', 1).a; } ok('El orden de los equipos cambia ~1,1 puestos por fin de semana', d / n > .8 && d / n < 1.6, (d / n).toFixed(2)); ok('Misma ronda, mismo auto', formaEquipo('x', 'y') === formaEquipo('x', 'y')); ok('Largar al fondo por una avería es raro', y / 300 > .02 && y / 300 < .11, (y / 300).toFixed(3)); }
} else {
  const { chromium } = await import('playwright'), { startServer } = await import('../server.mjs'), srv = await startServer(0, '127.0.0.1'), br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await br.newPage({ viewport: { width: 852, height: 393 }, hasTouch: true }), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('apexgp.settings', JSON.stringify({ imprevistos: true, quality: 'baja' })));
  await p.goto(`http://127.0.0.1:${srv.address().port}/index.html?q=baja&auto=race&track=0&clima=seco&nointro=1&touch=1&dynres=0`); await p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 90000 });
  const r = await p.evaluate(() => {
    window.__freeze = true; const g = __game, R = g.race, P = R.player, S = (n) => g.sim(n, 1 / 60), IA = R.cars.find(c => c.ai).ai.constructor, conIA = (n) => { P.ai = new IA(P.phys, .95, 3); S(n); P.ai = null; }, o = {}; while (R.phase !== 'race') S(1);
    R.suc.E.plan = []; R.laps = R.rc.setup.laps = 9; conIA(100); const E = R.suc.E; o.sale = R.suc.sacarSC('accidente'); conIA(20); o.guia = E.sc?.fase; o.modelo = R.autoSC?.group.visible; o.sc = { s: E.sc.s }; const pos = P.pos;
    const s1 = E.sc.s; R.reb.t = 9; R.reb.guardar(.01); conIA(3); const s2 = E.sc.s; o.reb = R.reb.empezar(); let k = 0; while (R.reb.act && k++ < 400) S(1 / 60); o.volvio = [Math.round(s1), Math.round(s2), Math.round(E.sc?.s ?? -1), !!R.vsc?.sc];
    E.hechas = {}; E.preg = null; E.frio = 0; S(.4); o.preg = E.preg?.tipo; o.botones = [...document.querySelectorAll('.hx-rad.show button')].map(b => { const q = b.getBoundingClientRect(), e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return [Math.round(q.width), Math.round(q.height), !!e && b.contains(e)]; }); return o;
  });
  ok('Sale el auto de seguridad y se ve en pista', r.sale && r.guia === 'guia' && r.modelo, r.guia); ok('Rebobinar devuelve también el auto de seguridad', r.reb && r.volvio[3] && r.volvio[2] < r.volvio[1], r.volvio); ok('La radio propone y los botones se pueden tocar', r.preg === 'sc' && r.botones.length === 2 && r.botones.every(b => b[1] >= 40 && b[2]), r.botones);
  const c = await p.evaluate(() => { const b = document.querySelector('.hx-rad.show button').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await p.touchscreen.tap(...c);
  const q = await p.evaluate(() => {
    const g = __game, R = g.race, P = R.player, S = (n) => g.sim(n, 1 / 60), E = R.suc.E, o = { pide: R.pitRequest, panel: document.querySelector('.hx-rad').classList.contains('show') }, IA = R.cars.find(c => c.ai).ai.constructor; R.pitRequest = null;
    // a fondo con el auto de seguridad: el limitador mantiene al jugador en la fila
    let mx = 0; const lim = () => R.vsc?.limit || 0; dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' })); for (let k = 0; k < 90; k++) { S(1 / 30); if (R.vsc?.sc) { mx = Math.max(mx, P.phys.v - lim()); o.vmax = Math.max(o.vmax || 0, Math.round(P.phys.v)); } } dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowUp' })); o.exceso = +mx.toFixed(1);
    R.suc.finSC(); P.ai = new IA(P.phys, .95, 3); S(12); P.ai = null; R.suc.avisar('frenos', true); S(.3); o.falla = [E.falla?.tipo, E.preg?.tipo]; R.suc.elegir(1); E.falla.fin = 1; R.suc.rnd = () => .1; P.ai = new IA(P.phys, .95, 3); S(1.5); P.ai = null; S(1); o.fren = P.phys.frenoK; o.dnf = P.dnf; o.motivo = R.motivo; return o;
  });
  ok('Elegir «Boxes» pide la parada y cierra el panel', q.pide && !q.panel, q.pide || 'nada'); ok('El limitador mantiene al jugador en la fila', q.exceso < 9 && q.vmax > 12, `${q.vmax} m/s; ${q.exceso} m/s por encima`); ok('Falla mecánica: aviso, frena menos y abandono con su motivo', q.falla[0] === 'frenos' && q.falla[1] === 'falla' && q.fren < 1 && q.dnf && q.motivo === 'frenos', q);
  await p.waitForTimeout(500); ok('Sin errores', !errs.length, errs); await br.close(); srv.close();
}
console.log(bad ? `FALLOS ${bad}` : 'TODO OK'); process.exit(bad ? 1 : 0);
