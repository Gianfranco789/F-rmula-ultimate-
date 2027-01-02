// Medidor: tocar el contador de FPS en carrera mide por partes, muestra el resultado, deja todo como estaba y queda en pausa.
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';
const sv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 852, height: 330 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }); p.setDefaultTimeout(170000);
let mal = 0; const ok = (c, t, x = '') => { console.log((c ? 'OK    ' : 'FALLA ') + t, x); if (!c) mal++; }, errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /medidor/.test(m.text()) && errs.push(m.text()));
await p.addInitScript(() => localStorage.setItem('apexgp.settings', JSON.stringify({ showFps: true })));
// conteo aparte del que hace el medidor: se cuenta en el navegador mismo (los prototipos), así incluye lo que de verdad recibe la placa
await p.addInitScript(() => { const P = WebGL2RenderingContext.prototype, suma = (o, k, f) => { const v = o[k]; if (v) o[k] = function (...a) { window.__nat = (window.__nat || 0) + f(a); return v.apply(this, a); }; }; for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) suma(P, k, () => 1);
  const g = P.getExtension; let ya = false; P.getExtension = function (n) { const e = g.call(this, n); if (e && n === 'WEBGL_multi_draw' && !ya) { ya = true; const q = Object.getPrototypeOf(e); for (const k of ['multiDrawElementsWEBGL', 'multiDrawArraysWEBGL', 'multiDrawElementsInstancedWEBGL', 'multiDrawArraysInstancedWEBGL']) suma(q, k, a => a[a.length - 1]); } return e; }; });
await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?q=alta&gfx=mobile&touch=1&dynres=0&nointro=1&auto=race&autopilot=1&fps=1&track=0&clima=seco`); await p.waitForFunction(() => window.__game?.race?.player);
ok(await p.evaluate(() => getComputedStyle(document.querySelector('#fps')).pointerEvents) === 'none', 'fuera de la carrera el contador no recibe toques');
await p.evaluate(() => { __game.sim(12); }); await p.waitForFunction(() => document.querySelector('#fps.toca'));
const foto = () => p.evaluate(() => { const g = __game, L = []; (g.race.scene || g.scene).traverse(o => L.push(o.layers.mask)); return { capas: L.join(''), bloom: g.post.final.uniforms.bloomK.value, aa: g.post.final.uniforms.aa.value, esc: g.post.scale, som: g.renderer.shadowMap.autoUpdate, t: g.race.time }; }), A = await foto();
const c = await p.locator('#fps').boundingBox(); await p.touchscreen.tap(c.x + c.width / 2, c.y - 6); await p.waitForSelector('#medidor'); const t0 = await p.evaluate(() => __game.race.time);
await p.waitForSelector('#medCerrar'); const t1 = await p.evaluate(() => __game.race.time); await p.screenshot({ path: 'test-results/medidor.png' });
ok(t0 === t1, 'la carrera queda quieta mientras mide'); const alto = await p.evaluate(() => [document.querySelector('#medidor').scrollHeight, innerHeight]); ok(alto[0] <= alto[1] + 1, 'el resultado entra entero en un iPhone apaisado', alto.join('/'));
await p.locator('#medCerrar').tap(); await p.waitForFunction(() => !document.querySelector('#medidor') && window.__medida); const r = await p.evaluate(() => __medida), B = await foto();
const nat = await p.evaluate(() => { __game.post.render(); window.__nat = 0; __game.renderer.info.reset(); __game.post.render(); return { placa: window.__nat }; });
ok(nat.placa > 130 && Math.abs(r.ordenes - nat.placa) <= nat.placa * .05, 'las órdenes del medidor son las que recibe la placa', JSON.stringify({ medidor: r.ordenes, placa: nat.placa }));
ok(r.filas.length >= 8 && r.base > 0 && r.fondo < r.base, 'da el costo de cada parte y las órdenes reales', JSON.stringify({ base: r.base.toFixed(0), fondo: r.fondo.toFixed(0), ord: r.ordenes, partes: r.filas.length }));
ok(A.capas.length === B.capas.length && A.capas === B.capas && A.bloom === B.bloom && A.aa === B.aa && A.esc === B.esc && A.som === B.som, 'la imagen vuelve a como estaba'); ok(await p.evaluate(() => !!document.querySelector('#pause.show')), 'al cerrar queda en pausa');
await p.evaluate(() => document.querySelector('#resume').click()); await p.waitForFunction(t => __game.race.time > t, B.t); ok(true, 'Continuar sigue la carrera'); ok(!errs.length, 'sin errores', errs.join(' | '));
await b.close(); process.exit(mal ? 1 : 0);
