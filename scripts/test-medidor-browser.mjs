// Medidor: tocar el contador de FPS en carrera mide por partes, muestra el resultado, deja todo como estaba y queda en pausa.
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';
const sv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 852, height: 330 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }); p.setDefaultTimeout(170000);
let mal = 0; const ok = (c, t, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + t, x); if (!c) mal++; }, errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /medidor/.test(m.text()) && errs.push(m.text()));
await p.addInitScript(() => localStorage.setItem('apexgp.settings', JSON.stringify({ showFps: true })));
await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?q=alta&gfx=mobile&touch=1&dynres=0&nointro=1&auto=race&autopilot=1&fps=1&track=0&clima=seco`); await p.waitForFunction(() => window.__game?.race?.player);
ok(await p.evaluate(() => getComputedStyle(document.querySelector('#fps')).pointerEvents) === 'none', 'fuera de la carrera el contador no recibe toques');
await p.evaluate(() => { __game.sim(12); }); await p.waitForFunction(() => document.querySelector('#fps.toca'));
const foto = () => p.evaluate(() => { const g = __game, L = []; (g.race.scene || g.scene).traverse(o => L.push(o.layers.mask)); return { capas: L.join(''), bloom: g.post.final.uniforms.bloomK.value, aa: g.post.final.uniforms.aa.value, esc: g.post.scale, som: g.renderer.shadowMap.autoUpdate, t: g.race.time }; }), A = await foto();
const c = await p.locator('#fps').boundingBox(); await p.touchscreen.tap(c.x + c.width / 2, c.y - 6); await p.waitForSelector('#medidor'); const t0 = await p.evaluate(() => __game.race.time);
await p.waitForSelector('#medCerrar'); const t1 = await p.evaluate(() => __game.race.time); await p.screenshot({ path: 'test-results/medidor.png' });
ok(t0 === t1, 'la carrera queda quieta mientras mide'); const alto = await p.evaluate(() => [document.querySelector('#medidor').scrollHeight, innerHeight]); ok(alto[0] <= alto[1] + 1, 'el resultado entra entero en un iPhone apaisado', alto.join('/'));
await p.locator('#medCerrar').tap(); await p.waitForFunction(() => !document.querySelector('#medidor') && window.__medida); const r = await p.evaluate(() => __medida), B = await foto();
ok(r.filas.length >= 8 && r.base > 0 && r.ordenes > 300 && r.fondo < r.base, 'da el costo de cada parte y las órdenes reales', JSON.stringify({ base: r.base.toFixed(0), fondo: r.fondo.toFixed(0), ord: r.ordenes, partes: r.filas.length }));
ok(A.capas.length === B.capas.length && A.capas === B.capas && A.bloom === B.bloom && A.aa === B.aa && A.esc === B.esc && A.som === B.som, 'la imagen vuelve a como estaba'); ok(await p.evaluate(() => !!document.querySelector('#pause.show')), 'al cerrar queda en pausa');
await p.evaluate(() => document.querySelector('#resume').click()); await p.waitForFunction(t => __game.race.time > t, B.t); ok(true, 'Continuar sigue la carrera'); ok(!errs.length, 'sin errores', errs.join(' | '));
await b.close(); process.exit(mal ? 1 : 0);
