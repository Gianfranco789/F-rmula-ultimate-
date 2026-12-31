// Intenta romper el juego ya empaquetado (dist/). Uso: npm run build && node scripts/romper.mjs [caso…]
import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DIST = path.join(ROOT, 'dist'), OUT = path.join(ROOT, 'test-results/romper');
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('No hay dist/: corré antes npm run build'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
const server = http.createServer((q, r) => {
  const f = path.join(DIST, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(DIST + path.sep)) { r.statusCode = 403; return r.end(); }
  fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); r.end(b); });
}).listen(0, '127.0.0.1'); await new Promise(k => server.on('listening', k));
const URL0 = `http://127.0.0.1:${server.address().port}/index.html`, CARRERA = '?q=baja&auto=race&track=0&clima=seco';
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const CEL = { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true };

let bien = 0, mal = 0; const ok = (n, c, i = '') => { c ? bien++ : mal++; console.log(`${c ? 'BIEN' : 'MAL '} ${n}${i === '' ? '' : '  ' + (typeof i === 'string' ? i : JSON.stringify(i))}`); };
async function abrir(query, { guardado, antes, ctx = CEL } = {}) {
  const cx = await br.newContext(ctx), err = [];
  if (guardado) await cx.addInitScript(g => { for (const k in g) localStorage.setItem(k, g[k]); }, guardado);
  const p = await cx.newPage(); p.on('pageerror', e => err.push(e.message)); if (antes) await antes(p);
  await p.goto(URL0 + query, { waitUntil: 'domcontentloaded' }); return { p, cx, err };
}
const carrera = p => p.waitForFunction(() => window.__game?.race?.phase, null, { timeout: 90000 });
const enPista = async p => { await carrera(p); await p.evaluate(() => { for (let i = 0; i < 40 && __game.race.phase !== 'race'; i++) __game.sim(1, 1 / 60); __game.sim(3, 1 / 60); }); };
const sano = p => p.evaluate(() => { const c = __game.race.player.phys; return [c.pos.x, c.pos.z, c.v, c.steerInput].every(Number.isFinite); });
const toque = async (p, cx) => { const c = await cx.newCDPSession(p); return (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); };
const centro = async (p, q) => { const b = await p.locator(q).boundingBox(); return [b.x + b.width / 2, b.y + b.height * .75]; };

const CASOS = {
  async guardado() { // partidas viejas o dañadas
    for (const [n, g] of [['ajustes que no son JSON', { 'apexgp.settings': '{roto' }], ['ajustes nulos', { 'apexgp.settings': 'null' }],
      ['ajustes con valores absurdos', { 'apexgp.settings': JSON.stringify({ quality: 'x', touchSteer: 9, touchSens: 'z', weather: 'nieve', cam: 99, volume: 'a', hudLevel: null }), 'apexgp.team': '9999' }]]) {
      const { p, cx, err } = await abrir(CARRERA, { guardado: g });
      try { await enPista(p); ok(`Arranca con ${n}`, await sano(p) && !err.length, err.slice(0, 2).join(' | ')); } catch (e) { ok(`Arranca con ${n}`, false, err[0] || e.message.split('\n')[0]); }
      await cx.close();
    }
  },
  async tactil() { // dedos cruzados, dobles y foco perdido
    const { p, cx, err } = await abrir(CARRERA); await enPista(p); const t = await toque(p, cx);
    const [L, R, B, G] = await Promise.all(['#tL', '#tR', '#tBrake', '#tGas'].map(q => centro(p, q)));
    const giro = () => p.evaluate(() => { __game.sim(.6, 1 / 60); return +__game.race.player.phys.steerInput.toFixed(2); });
    await t('touchStart', [L]); const a = await giro(); await t('touchEnd', []);
    await t('touchStart', [R]); const b = await giro(); await t('touchEnd', []);
    ok('◀ y ▶ giran a lados contrarios', a * b < 0 && Math.abs(a) > .3 && Math.abs(b) > .3, [a, b]);
    await t('touchStart', [L]); await t('touchMove', [R]); const c = await giro(); ok('Deslizar de ◀ a ▶ sin levantar cambia el giro', c * b > 0, c); await t('touchEnd', []);
    await t('touchStart', [L]); await t('touchStart', [L, R]); const d = await giro(); ok('Los dos a la vez se anulan', Math.abs(d) < .15, d); await t('touchEnd', []);
    await t('touchStart', [B, G].slice(0, 1)); await t('touchStart', [B, G]); ok('Freno y acelerador juntos', await p.evaluate(() => ['#tBrake', '#tGas'].every(q => document.querySelector(q).classList.contains('down')))); await t('touchEnd', []);
    await t('touchStart', [G]); await p.evaluate(() => dispatchEvent(new Event('blur'))); ok('Al perder el foco no queda acelerado', await p.evaluate(() => !document.querySelector('#tGas').classList.contains('down'))); await t('touchEnd', []);
    ok('Suelto, el volante se centra', Math.abs(await giro()) < .1); await p.screenshot({ path: OUT + '/tactil.png' });
    ok('Táctil sin errores', await sano(p) && !err.length, err.slice(0, 2).join(' | ')); await cx.close();
  },
  async pausa() { // pausar muchas veces y girar el teléfono en carrera
    const { p, cx, err } = await abrir(CARRERA); await enPista(p);
    for (let i = 0; i < 21; i++) await p.keyboard.press('Escape');
    ok('21 toques seguidos dejan en pausa', await p.evaluate(() => !!document.querySelector('#pause.show')));
    await p.evaluate(() => document.querySelector('#resume').click()); ok('Continuar vuelve a pista', await p.evaluate(() => !document.querySelector('#pause.show')));
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(700); ok('Girar a vertical pausa', await p.evaluate(() => !!document.querySelector('#pause.show')));
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(700); await p.evaluate(() => document.querySelector('#resume').click()); await p.waitForTimeout(700);
    ok('De vuelta en horizontal se sigue jugando', await p.evaluate(() => !document.querySelector('#pause.show') && __game.race.phase === 'race')); await p.screenshot({ path: OUT + '/pausa.png' });
    ok('Pausa sin errores', await sano(p) && !err.length, err.slice(0, 2).join(' | ')); await cx.close();
  },
  async salir() { // recargar a mitad de carga, salir en las luces y volver a correr
    const { p, cx, err } = await abrir(CARRERA); await p.waitForTimeout(1500); await p.reload({ waitUntil: 'domcontentloaded' }); await carrera(p); ok('Recargar a mitad de carga', true);
    await p.evaluate(() => { for (let i = 0; i < 20 && __game.race.phase === 'intro'; i++) __game.sim(1, 1 / 60); }); await p.keyboard.press('Escape'); await p.evaluate(() => { window.__vieja = __game.race; document.querySelector('#restart').click(); });
    await p.waitForFunction(() => __game.race?.phase && __game.race !== window.__vieja && !document.querySelector('#pause.show'), null, { timeout: 90000 }); await enPista(p); ok('Reiniciar antes de largar y correr', await sano(p));
    await p.keyboard.press('Escape'); await p.evaluate(() => { const q = document.querySelector('#quit'); q.click(); q.click(); }); await p.waitForTimeout(1500);
    ok('Doble toque en salir no rompe', await p.evaluate(() => !!document.querySelector('.screen.show')) && !err.length, err.slice(0, 2).join(' | ')); await cx.close();
  },
  async sinred() { // archivos que no bajan
    for (const [n, re] of [['logos y patrocinadores', /assets\/(logos|sponsors)\//], ['sonidos', /\.mp3/], ['fondos y mapas del entorno', /assets\/(fondos|geo)\//]]) {
      const { p, cx, err } = await abrir(CARRERA, { antes: p => p.route(re, r => r.abort()) });
      try { await enPista(p); ok(`Se corre sin ${n}`, await sano(p) && !err.length, err.slice(0, 2).join(' | ')); } catch (e) { ok(`Se corre sin ${n}`, false, err[0] || e.message.split('\n')[0]); } await cx.close();
    }
  },
  async despejado() { // celular: ningún aviso puede tapar la pista ni al auto de adelante
    const { p, cx, err } = await abrir(CARRERA); await enPista(p);
    await p.evaluate(() => { const f = __game.race.player.phys; for (const [k, v] of [['slipstream', .7], ['slipstreamDist', 42]]) Object.defineProperty(f, k, { get: () => v, set() { } }); });
    for (const [w, h] of [[568, 320], [667, 375], [844, 390], [932, 430]]) for (const nivel of ['esencial', 'competicion', 'telemetria']) {
      await p.setViewportSize({ width: w, height: h });
      const r = await p.evaluate(async nivel => {
        const g = __game; g.settings.hudLevel = nivel; document.querySelector('#hud').dataset.hud = nivel; g.sim(.8, 1 / 30); window.__fuAudio.narr.caption('¡Lo tiene ahí, está pegado a la caja de cambios!');
        const s = document.querySelector('#hudSlip'); const t0 = g.race.time, fin = performance.now() + 15000; await new Promise(k => setTimeout(k, 700)); while (g.race.time < t0 + .4 && performance.now() < fin) await new Promise(k => setTimeout(k, 50));
        const V = e => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width && c.visibility !== 'hidden' && +c.opacity > .05 ? b : null; };
        const z = { left: innerWidth * .4, right: innerWidth * .62, top: innerHeight * .36, bottom: innerHeight * .6 }, o = [], S = V(s);
        const pisa = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        for (const q of ['#hudSlip', '#otBox', '.toast', '.pen-banner', '.flagp', '.narr', '.hx-pit']) for (const e of document.querySelectorAll(q)) { const b = V(e); if (b && pisa(b, z)) o.push(q + ' tapa la pista'); }
        for (const q of ['#tGas', '#tBrake', '.mm-wrap', '.hx-row', '.hx-pit.show', '.narr.show', '.dash']) { const e = document.querySelector(q), b = e && V(e); if (b && S && pisa(S, b)) o.push('rebufo pisa ' + q); }
        return { o, s: S && `${S.width | 0}x${S.height | 0}` };
      }, nivel);
      ok(`Pista despejada ${w}×${h} ${nivel}`, !r.o.length && !!r.s, r.o.length ? r.o : 'rebufo ' + r.s); if (nivel === 'competicion') await p.screenshot({ path: `${OUT}/despejado-${w}.png` });
    }
    ok('Despejado sin errores', !err.length, err.slice(0, 2).join(' | ')); await cx.close();
  },
  async pantallas() { // que nada se pise ni se salga
    const { p, cx, err } = await abrir(CARRERA); await enPista(p);
    for (const [w, h] of [[568, 320], [667, 375], [740, 360], [844, 390], [932, 430], [1180, 820]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300); const t0 = await p.evaluate(() => { __game.sim(.8, 1 / 30); return __game.race.time; }); await p.waitForTimeout(900); await p.waitForFunction(t => __game.race.time > t + .4, t0); // la torre se acomoda cada 0,25 s de juego (dibujados: con la máquina cargada tardan más de 0,9 s reales)
      const r = await p.evaluate(() => {
        const Q = { izq: '#tL', der: '#tR', tablero: '.dash', freno: '#tBrake', gas: '#tGas', botones: '.t-top-btns', mapa: '.mm-wrap', torre: '.twr' }, B = {}, o = [];
        for (const k in Q) { const b = document.querySelector(Q[k])?.getBoundingClientRect(); if (b?.width) B[k] = b; }
        for (const k in B) if (B[k].left < -1 || B[k].top < -1 || B[k].right > innerWidth + 1 || B[k].bottom > innerHeight + 1) o.push(k + ' se sale');
        const K = Object.keys(B); K.forEach((a, i) => K.slice(i + 1).forEach(b => { const x = Math.min(B[a].right, B[b].right) - Math.max(B[a].left, B[b].left), y = Math.min(B[a].bottom, B[b].bottom) - Math.max(B[a].top, B[b].top); if (x > 1 && y > 1) o.push(`${a}/${b} ${x | 0}x${y | 0}`); }));
        return { o, n: K.length, dash: Math.round(B.tablero?.width || 0) };
      });
      ok(`Pantalla ${w}×${h}`, !r.o.length && r.n === 8, r.o.length ? r.o : `velocímetro ${r.dash} px`); await p.screenshot({ path: `${OUT}/pantalla-${w}.png` });
    }
    ok('Pantallas sin errores', !err.length, err.slice(0, 2).join(' | ')); await cx.close();
  },
};
const pedidos = process.argv.slice(2), malos = pedidos.filter(c => !CASOS[c]);
if (malos.length) { console.error(`Caso desconocido: ${malos}. Hay: ${Object.keys(CASOS).join(' ')}`); process.exit(2); }
const cola = pedidos.length ? pedidos : Object.keys(CASOS);
await Promise.all([0, 1, 2].map(async () => { for (let c; (c = cola.shift());) { try { await CASOS[c](); } catch (e) { ok(`Caso ${c}`, false, e.message.split('\n')[0]); } } }));
console.log(`\n${bien}/${bien + mal} intentos de romperlo sin daño. Capturas en test-results/romper/`);
await br.close(); server.close(); process.exit(mal ? 1 : 0);
