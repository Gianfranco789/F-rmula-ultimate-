// DRS automático de la F2 y botón de Overtake de la F1 en el juego real (navegador, táctil simulado: no es un teléfono físico).
//  · F2: sin Overtake; el flap se abre solo, únicamente dentro de una zona, tras pasar la detección a < 1 s (o cronometrada); nunca en la
//    primera vuelta, con agua, amarilla o neutralización; se cierra al frenar; da velocidad punta; la IA lo tiene igual
//  · F1: OT se activa subiendo el pulgar desde el acelerador sin que el gas baje del 100 %, o con Espacio; el doble toque del pedal
//    ya no lo dispara en el teléfono, y dosificar despacio sigue funcionando
// Uso: node scripts/test-drs-ot-browser.mjs
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';
const server = await startServer(0, '127.0.0.1'), base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0; const errs = [];
const ok = (n, c, i) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${i === undefined ? '' : JSON.stringify(i)}`); };
const abrir = async (q, o = {}) => {
  const cx = await browser.newContext({ viewport: { width: 852, height: 393 }, ...o }); await cx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  const p = await cx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '?q=baja&auto=race&nointro=1&clima=seco&' + q);
  await p.waitForFunction(() => window.__game?.race && window.__game.race.phase !== 'intro', null, { timeout: 180000 }); return p;
};
// carrera F2 real: los equipos y pilotos del mundo del juego, 10 coches
const enF2 = (p, piloto) => p.evaluate(async piloto => {
  const W = await import('./js/modes/world.js'), { AIDriver } = await import('./js/ai.js'), teams = W.F2_TEAMS.slice(0, 5).map(t => ({ ...t, cat: 'F2' }));
  const entries = teams.flatMap((team, i) => [0, 1].map(k => ({ driverId: 'd' + i + k, team: { ...team, abrev: 'P' + i + k, piloto: 'Piloto ' + i + k }, skill: .95 - (i * 2 + k) * .004, isPlayer: i === 2 && k === 0 })));
  await __game.startRace({ event: { trackIdx: 0, title: 'Prueba', entries, grid: entries.map(e => e.driverId), laps: 4, session: { kind: 'sprint' }, sim: { weather: 'seco' } } });
  if (piloto) __game.race.player.ai = new AIDriver(__game.race.player.phys, .95, 0);
  for (let i = 0; i < 60 && __game.race.phase !== 'race'; i++) __game.sim(.5);
}, piloto);
const f2 = async () => {
  const p = await abrir('track=0'); await enF2(p, true);
  const R = await p.evaluate(() => {
    window.__freeze = true; const g = __game, r = g.race, t = r.track, N = t.N, o = { cat: r.category, abre: 0, fuera: 0, v1: 0, freno: 0, sinPase: 0, ot: 0, ia: 0, pases: 0, max: 0 }, st = new Map();
    const enZona = i => t.drsZonas.findIndex(z => (i - z.ini + N) % N < (z.fin - z.ini + N) % N);
    for (let s = 0; s < 230 && r.phase !== 'done'; s += 1 / 40) {
      g.sim(1 / 40, 1 / 120);
      for (const c of r.cars) { const q = c.phys, a = st.get(c) || {};
        if (q.overtakeActive || q.otArmed) o.ot++;
        if (q.drsPase && !a.pase) { o.pases++; if (!(q.otGapAtDetect < 1)) o.sinPase++; }
        if (q.drsOpen) { if (!a.open) { o.abre++; if (!c.isPlayer) o.ia++; } if (enZona(q.index) < 0) o.fuera++; if (q.lap < 2) o.v1++; if (q.brake > .05) o.freno++; o.max = Math.max(o.max, q.aeroMode); }
        st.set(c, { open: q.drsOpen, pase: q.drsPase }); }
    }
    return o;
  });
  ok('F2: no hay Overtake en ningún coche', R.cat === 'F2' && R.ot === 0, R);
  ok('F2: el DRS se abre solo y también en la IA', R.abre > 5 && R.ia > 0 && R.max > .95);
  ok('F2: nunca fuera de zona, en la 1.ª vuelta, frenando ni sin pasar la detección a < 1 s', !R.fuera && !R.v1 && !R.freno && !R.sinPase);
  const V = await p.evaluate(() => {
    const r = __game.race, q = r.player.phys, D = 1 / 120, o = {}; r.player.ai = null; const Z = r.track.drsZonas, z = [...Z].sort((a, b) => ((b.fin - b.ini + r.track.N) % r.track.N) - ((a.fin - a.ini + r.track.N) % r.track.N))[0];
    const corre = (pase, extra = {}) => { q.finished = false; q.inPit = false; q.placeAt ? q.placeAt(z.ini + 3) : 0; q.index = z.ini + 3; const P = r.track.pts[q.index], T = r.track.tan[q.index]; q.pos.set(P.x, P.y, P.z); q.heading = Math.atan2(T.x, T.z); q.progress = z.ini + 3 + r.track.N * 3; q.lap = 3; q.v = 62; q.vLat = q.yawRate = q.lat = 0; q.gear = 5; q.brake = 0; q.aeroMode = 0; q.drsOpen = false; q.drsT = -9.5; q.drsPrev = -1; q.drsZona = z === undefined ? -1 : Z.indexOf(z); q.drsPase = pase ? 1 << Z.indexOf(z) : 0; q.otNeutral = q.drsBloq = false; Object.assign(q, extra);
      for (let i = 0; i < 6 / D; i++) { const T = r.track.tan[q.index], h = Math.atan2(T.x, T.z); q.heading = h; q.vLat = q.yawRate = 0; q.step(D, { throttle: 1, brake: 0, steer: 0, tc: true, abs: true }, 200, [q]); if (i === 60) o.a = q.drsOpen; } return [o.a, q.v]; };
    const W = q.weather; o.con = corre(true); o.sin = corre(false); o.ama = corre(true, { drsBloq: true }); o.neu = corre(true, { otNeutral: true }); o.agua = corre(true, { weather: { ...(W || {}), wet: .6, rain: .5, dryLine: 0, trackT: 24 } }); q.weather = W; o.crono = corre(false, { timedSession: true }); q.timedSession = false;
    corre(true); q.step(D, { throttle: 0, brake: 1, steer: 0, tc: true, abs: true }, 200, [q]); o.frena = q.drsOpen; for (let i = 0; i < 24; i++) q.step(D, { throttle: 0, brake: 1, steer: 0, tc: true, abs: true }, 200, [q]); o.cerrado = q.aeroMode; return o;
  });
  ok('F2: abre con pase y da velocidad (3–20 km/h en 6 s)', V.con[0] && !V.sin[0] && (V.con[1] - V.sin[1]) * 3.6 > 3 && (V.con[1] - V.sin[1]) * 3.6 < 20, { con: +(V.con[1] * 3.6).toFixed(1), sin: +(V.sin[1] * 3.6).toFixed(1) });
  ok('F2: cerrado con amarilla, neutralización y agua; libre en cronometrada', !V.ama[0] && !V.neu[0] && !V.agua[0] && V.crono[0], V);
  ok('F2: frenar lo cierra (< 0,2 s)', !V.frena && V.cerrado < .05, V.cerrado); await p.context().close();
};
const tactil = async () => {
  const p = await abrir('track=0&touch=1', { hasTouch: true, isMobile: true }), c = await p.context().newCDPSession(p);
  await p.evaluate(() => { for (let i = 0; i < 60 && __game.race.phase !== 'race'; i++) __game.sim(.5); __game.sim(3); });
  const G = await p.evaluate(() => { const R = q => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left + r.width / 2, t: r.top, b: r.bottom, w: r.width }; }; return { g: R('#tGas'), o: R('#tOt') }; });
  ok('F1: el botón OT está encima del acelerador, sin pisarlo, y entra en el dedo (≥ 48 px)', G.o.b < G.g.t && G.g.t - G.o.b < 16 && G.o.w >= 60 && G.o.b - G.o.t >= 48, G);
  const T = (t, pts) => c.send('Input.dispatchTouchEvent', { type: t, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const prep = e => p.evaluate(e => { const q = __game.race.player.phys; q.finished = false; q.otNeutral = false; q.overtakeActive = false; q.overtakeEnergy = e; __min = 1; }, e);
  await p.evaluate(() => { window.__min = 1; window.__mide = false; const tick = () => { const m = parseFloat(document.querySelector('#tGas').style.getPropertyValue('--p')); if (window.__mide) __min = Math.min(__min, m || 0); requestAnimationFrame(tick); }; new MutationObserver(() => { if (window.__mide) __min = Math.min(__min, parseFloat(document.querySelector('#tGas').style.getPropertyValue('--p')) || 0); }).observe(document.querySelector('#tGas'), { attributes: true }); tick(); });
  const act = () => p.evaluate(() => { __game.sim(.05, 1 / 120); return __game.race.player.phys.overtakeActive; }), espera = ms => p.waitForTimeout(ms);
  await prep(1); const y0 = G.g.t + (G.g.b - G.g.t) * .55, y1 = G.o.t + (G.o.b - G.o.t) * .5;
  await T('touchStart', [[G.g.x, y0]]); await espera(200); await p.evaluate(() => { __freeze = true; __min = 1; __mide = true; }); await espera(150);   // sin dibujar: el gesto dura lo que dura de verdad
  for (let k = 1; k <= 8; k++) { T('touchMove', [[G.g.x, y0 + (y1 - y0) * k / 8]]); await espera(28); } await espera(250);   // ~0,22 s: un pulgar normal
  const on0 = await act(); await p.evaluate(() => { __freeze = false; });
  const r1 = await p.evaluate(() => ({ min: __min, on: __game.race.player.phys.overtakeActive })); r1.on = r1.on || on0;
  ok('F1: subir el pulgar a OT lo activa y el acelerador no baja del 100 %', r1.on && r1.min === 1, r1);
  await T('touchMove', [[G.g.x, y0]]); await espera(200); ok('F1: volver al pedal no lo apaga', await act());
  await p.evaluate(() => { __mide = false; }); await T('touchEnd', []); await espera(80); await prep(1);
  await T('touchStart', [[G.o.x, y1]]); await espera(120); const directo = await p.evaluate(() => parseFloat(document.querySelector('#tGas').style.getPropertyValue('--p'))); const on2 = await act(); await T('touchEnd', []); ok('F1: tocar OT directamente también acelera a fondo y activa', on2 && directo === 1, { on2, directo });
  await espera(400); await prep(1); for (let k = 0; k < 2; k++) { await T('touchStart', [[G.g.x, y0]]); await espera(60); await T('touchEnd', []); await espera(50); } await T('touchStart', [[G.g.x, y0]]); await espera(100); ok('F1: repetir toques del pedal ya no activa por accidente', !(await act()));
  for (let k = 1; k <= 14; k++) { await T('touchMove', [[G.g.x, y0 - 4 * k]]); await espera(35); } await espera(200); const dos = await p.evaluate(() => parseFloat(document.querySelector('#tGas').style.getPropertyValue('--p'))); await T('touchEnd', []);
  ok('F1: subir despacio sigue dosificando', dos < .9 && dos > .4 && !(await act()), dos);
  await prep(1); await p.keyboard.down('KeyW'); await espera(150); await p.keyboard.press('Space'); await espera(250); ok('Teclado: Espacio lo activa con W apretada', await act()); await p.keyboard.up('KeyW');
  await p.screenshot({ path: process.env.CAPTURA || '/tmp/ot.png' }); await p.context().close();
};
const pantallaF2 = async () => {
  const q = await abrir('track=0&touch=1', { hasTouch: true, isMobile: true }); await enF2(q, false); await q.waitForTimeout(500);
  const h = await q.evaluate(() => ({ ot: getComputedStyle(document.querySelector('#tOt')).display, lbl: document.querySelector('#hudOtState').ownerSVGElement.textContent })); ok('F2: sin botón OT y la esfera dice DRS', h.ot === 'none' && /DRS/.test(h.lbl) && !/OVERTAKE/.test(h.lbl), h);
  if (process.env.CAPTURA) await q.screenshot({ path: process.env.CAPTURA.replace('.png', '_f2.png') }); await q.context().close();
};
const solo = process.argv[2]; if (!solo || solo === 'f2') await f2(); if (!solo || solo === 'ot') await tactil(); if (!solo || solo === 'pantalla') await pantallaF2();      // de a una: tres carreras juntas en un equipo sin placa de video no llegan a cargar
ok('Sin errores de página', !errs.length, errs.slice(0, 3)); console.log(`\n${pass}/${pass + fail} comprobaciones correctas`);
await browser.close(); server.close(); process.exit(fail ? 1 : 0);
