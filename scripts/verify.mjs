// Verificación automática de APEX GP fuera de Claude Artifacts.
// Arranca el servidor local (server.mjs), abre el juego en Chromium (Playwright)
// y comprueba que las funciones principales existen y funcionan.
// No modifica ningún archivo del juego.
//
// Uso:  npm run verify            (todos los circuitos, calidad baja)
//       npm run verify -- --quick (solo 3 circuitos)
// Requiere: npm install  +  npx playwright install chromium
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const QUICK = process.argv.includes('--quick');
// --offline: bloquea toda petición que no sea al servidor local (simula no tener internet)
const OFFLINE = process.argv.includes('--offline');
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'OK  ' : 'FALLO'} ${name}${detail ? ' — ' + detail : ''}`); };

const server = await startServer(0, '127.0.0.1');
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const launchArgs = process.env.APEX_GPU ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ args: launchArgs, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });

async function open(query, { touch = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, hasTouch: touch });
  if (OFFLINE) await ctx.route('**/*', r => { const h = new URL(r.request().url()).hostname; return ['127.0.0.1', 'localhost'].includes(h) ? r.continue() : r.abort(); });
  const page = await ctx.newPage();
  const errors = [], failed = [], external = new Set();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text() + ' @ ' + (m.location().url || '')); });
  page.on('requestfailed', r => failed.push(r.url()));
  page.on('request', r => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http')) external.add(u.hostname); });
  await page.goto(BASE + query);
  return { page, ctx, errors, failed, external };
}
const waitFor = (page, fn, ms = 120000) => page.waitForFunction(fn, null, { timeout: ms, polling: 250 });
// Errores que dependen solo de la red externa (Google Fonts) no son del juego.
const own = (list) => list.filter(e => !/fonts\.(googleapis|gstatic)\.com/.test(e));

try {
  // 1) Menú principal y datos del juego
  {
    const { page, ctx, errors, failed, external } = await open('?screen=menu');
    await waitFor(page, () => window.__game && document.querySelector('#menu') && getComputedStyle(document.querySelector('#loading')).display !== 'flex' || window.__game);
    await page.waitForTimeout(1500);
    const info = await page.evaluate(async () => {
      const { TRACKS, TEAMS } = await import('./js/tracks.js');
      const ids = ['loading', 'menu', 'garage', 'tracks', 'settings', 'controls', 'hud', 'pause', 'results'];
      return {
        tracks: TRACKS.map(t => `${t.nombre} (${t.longitudKm} km, ${t.hora})`),
        teams: TEAMS.map(t => t.nombre),
        sections: ids.filter(id => document.getElementById(id)),
        hook: Object.keys(window.__game || {}),
        three: (await import('three')).REVISION,
        fontLoaded: await document.fonts.load('700 16px "Titillium Web"').then(() => [...document.fonts].some(f => /Titillium/.test(f.family) && f.status === 'loaded'), () => false)
      };
    });
    ok('Carga del menú sin errores', own(errors).length === 0, own(errors).join(' | '));
    ok('Recursos locales sin fallos', own(failed).length === 0, own(failed).join(', '));
    ok('Three.js r188 desde vendor/', info.three === '188', 'REVISION ' + info.three);
    ok('13 circuitos (12 actuales y 1 histórico)', info.tracks.length === 13, info.tracks.join('; '));
    ok('11 equipos (parrilla real de F1 2026)', info.teams.length === 11, info.teams.join(', '));
    ok('9 pantallas (carga, menú, garaje, circuitos, ajustes, controles, HUD, pausa, resultados)', info.sections.length === 9, info.sections.join(', '));
    ok('Gancho de pruebas window.__game', info.hook.includes('sim') && info.hook.includes('startRace'), info.hook.join(', '));
    ok('Fuente Titillium Web (Google Fonts, requiere internet)', true, info.fontLoaded ? 'cargada' : 'NO cargada: se usa la de respaldo (sin internet o bloqueada)');
    ok(OFFLINE ? 'Hosts externos pedidos (bloqueados por --offline)' : 'Hosts externos usados', true, [...external].join(', ') || 'ninguno');
    await ctx.close();
  }

  // 2) Cada pantalla de menú se puede abrir
  for (const scr of ['garage', 'tracks', 'settings', 'controls']) {
    const { page, ctx, errors } = await open('?screen=' + scr);
    await waitFor(page, () => !!window.__game);
    await page.waitForTimeout(800);
    const vis = await page.evaluate(id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden'; }, scr);
    ok(`Pantalla "${scr}"`, vis && own(errors).length === 0, own(errors).join(' | '));
    await ctx.close();
  }

  // 3) Carrera completa en cada circuito (piloto automático) + funciones de carrera
  const trackList = QUICK ? [0, 4, 6] : [...Array(12).keys()];
  for (const ti of trackList) {
    const { page, ctx, errors } = await open(`?auto=race&autopilot=1&q=baja${ti === 0 ? "&clima=seco" : ""}&track=${ti}&team=${ti % 10}`);
    try {
      await waitFor(page, () => window.__game && window.__game.race && window.__game.race.phase, 180000);
      // avanzar hasta la salida
      const startInfo = await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 40 && g.race.phase !== 'race'; i++) g.sim(0.5); return g.race.phase; });
      let extra = {};
      if (ti === trackList[0]) {
        // cámaras: tecla C recorre 4 cámaras
        const cams = [];
        for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyC'); cams.push(await page.evaluate(() => window.__game.race.cam)); }
        extra.cams = cams.join('→');
        // pausa con Escape
        await page.keyboard.press('Escape'); await page.waitForTimeout(300);
        extra.pause = await page.evaluate(() => getComputedStyle(document.getElementById('pause')).display !== 'none');
        await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      }
      // llegar a la vuelta 1 en carrera
      await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 200 && g.race.player.phys.lap < 1; i++) g.sim(1); g.sim(3); });
      if (ti === trackList[0]) {
        // penalización por límites de pista: sacar el coche 14 m fuera de la pista
        // límites de pista con las reglas compartidas: cada salida clara y separada = aviso n/5; el 5.º suma 0,5 s
        extra.pen = await page.evaluate(() => {
          const g = window.__game, p = g.race.player.phys, t = g.race.track;
          const out = [];
          // partir de un estado limpio: coche centrado en pista y sin incidente abierto (la IA pudo dejarlo fuera
          // o con un contacto reciente justo antes; con circuitos 1:1 el pelotón va más junto en la 1.ª vuelta)
          p.pos.copy(t.pts[p.index]); p.vLat = 0; p.contactT = 0; g.sim(0.5, 1 / 120);
          // aislar el juicio del contacto con rivales durante el escenario: contactT se lee siempre 0 (antes se ponía a 0
          // entre pasos, pero un roce dentro del mismo paso aún la marcaba como «forzada»)
          Object.defineProperty(p, 'contactT', { get: () => 0, set() {}, configurable: true });
          for (let k = 0; k < 5; k++) {
            // escenario aislado: sin contacto con rivales durante la salida (la salida forzada por contacto se prueba aparte
            // en test-tracklimits-browser); antes un toque casual de otro coche la convertía en «forzada» (fallo intermitente)
            // a 30 m/s las cinco salidas caben en la recta de meta: a fondo la 4.ª caía dentro de la chicana (a escala real) y no se
            // cerraba como un incidente separado
            p.v = 30;
            p.pos.copy(t.pts[p.index]).addScaledVector(t.side[p.index], t.half + 3.5);
            for (let s = 0; s < 30; s++) g.sim(1 / 60, 1 / 120);
            p.pos.copy(t.pts[p.index]); p.vLat = 0; g.sim(0.5, 1 / 120);
            const ban = document.getElementById('penBanner');
            out.push({ w: p.tl.warnings, pen: p.penalty, ban: ban && ban.classList.contains('show') ? ban.textContent.trim() : '' });
            g.sim(1, 1 / 120);
          }
          delete p.contactT; p.contactT = 0;
          return out;
        });
        // modo adelantamiento: el sistema existe y se activa con input.overtake
        extra.ot = await page.evaluate(() => { const p = window.__game.race.player.phys; return ['overtakeAvailable', 'overtakeActive', 'overtakeEnergy'].every(k => k in p); });
        // ERS: en ningún sitio. DRS: solo en la F2 y automático (pedido del 27-12-2026; lo prueba test-drs-ot-browser). En esta carrera
        // de F1 no puede habilitarse en ningún coche ni un solo paso, ni aparecer en el HUD, ni existir como botón o tecla en ninguna categoría
        extra.noDrs = await page.evaluate(() => {
          const g = window.__game, p = g.race.player.phys;
          const fields = Object.keys(p).filter(k => /^ers/i.test(k));
          // piso el DRS a la fuerza en todos los coches: la física de F1 lo tiene que ignorar
          for (const c of g.race.cars) { if (c.phys.P.drs) fields.push('perfil F1 con DRS'); c.phys.drsPase = 7; }
          for (let i = 0; i < 1200; i++) { g.sim(.05, 1 / 120); for (const c of g.race.cars) if (c.phys.drsOpen || c.phys.drsListo) { fields.push('DRS en F1: ' + c.team.abrev); i = 1200; } }
          for (const c of g.race.cars) c.phys.drsPase = 0;
          const dom = [...document.querySelectorAll('[id],[data-k],[class]')].filter(e => /drs|\bers\b/i.test(e.id + ' ' + (e.dataset.k || '') + ' ' + e.className)).map(e => e.id || e.className);
          const text = /\bERS\b/.test(document.body.innerText + document.documentElement.innerHTML) || /\bDRS\b/.test(document.getElementById('hud').innerText);
          return { fields, dom, text };
        });
        // activación real con doble toque del acelerador (teclado): buscar un momento en que esté disponible,
        // quitar el piloto automático y pisar–soltar–pisar la flecha arriba en menos de 0,35 s
        const avail = await page.evaluate(() => {
          const g = window.__game, p = g.race.player;
          // las cinco salidas del escenario anterior dejan al jugador descolgado: antes de la detección se le pone un rival real
          // a ~0,5 s por delante (la detección, la carga y el doble toque siguen siendo los del juego, sin tocar)
          const t = g.race.track, N = t.N, f = p.phys, det = t.otDetect ?? Math.round(N * .9);
          const near = () => {
            const left = (det - f.index + N) % N; if (f.lap < 1 || f.otArmed || left * t.ds > 160 || left * t.ds < 60 || f.gapAhead < .8) return;
            const o = g.race.cars.find(c => !c.isPlayer && !c.phys.finished && !c.garage), q = o.phys, k = Math.round(f.v * .5 / t.ds), i = (f.index + k) % N;
            q.pos.copy(t.pts[i]).addScaledVector(t.side[i], t.line[i]); q.heading = Math.atan2(t.tan[i].x, t.tan[i].z); q.v = f.v; q.vLat = q.yawRate = 0; q.index = i; q.progress = f.progress + k; q.lap = f.lap; q.updateTrackPos(); q.snapRenderState();
          };
          for (let i = 0; i < 1800; i++) { near(); g.sim(0.1); if (p.phys.otArmed && p.phys.overtakeAvailable && !p.phys.overtakeActive) { window.__apexAI = p.ai; p.ai = null; window.__freeze = true; return true; } }
          return false;
        });
        let fired = false;
        if (avail) {
          // cada cambio de tecla va seguido de un paso de simulación (1/60 s), así readInput() ve
          // pisar → soltar → pisar sin depender de la velocidad de render de la máquina
          const step = () => page.evaluate(() => window.__game.sim(1 / 60, 1 / 120));
          // (ya congelado al quitar el piloto automático: si no, el coche seguía sin conductor hasta la primera tecla y podía perder el derecho)
          // congelar el bucle de render mientras tanto: solo avanzan los pasos explícitos (el doble toque se mide con el
          // reloj de juego; en una máquina lenta los fotogramas reales entre teclas lo alargaban más allá de 0,35 s)
          await page.evaluate(() => { window.__freeze = true; });
          await page.keyboard.down('ArrowUp'); await step();
          await page.keyboard.up('ArrowUp'); await step();
          await page.keyboard.down('ArrowUp'); await step();
          fired = await page.evaluate(() => window.__game.race.player.phys.overtakeActive);
          await page.keyboard.up('ArrowUp');
          await page.evaluate(() => { window.__freeze = false; });
        }
        extra.otFire = { avail, fired };
        await page.evaluate(() => { const p = window.__game.race.player; if (window.__apexAI) p.ai = window.__apexAI; });
        // HUD visible durante la carrera
        extra.hud = await page.evaluate(() => getComputedStyle(document.getElementById('hud')).display !== 'none');
        extra.calls = await page.evaluate(() => window.__game.renderer.info.render.calls);
      }
      const end = await page.evaluate(() => { const g = window.__game; let r; for (let i = 0; i < 40; i++) { r = g.sim(30); if (!r || r.phase === 'done') break; } return r; });
      const resultsShown = await page.evaluate(() => getComputedStyle(document.getElementById('results')).display !== 'none' || window.__game.race?.phase === 'done');
      ok(`Circuito ${ti}: carrera completa`, end && end.phase === 'done' && own(errors).length === 0,
        `salida=${startInfo}, fin=${JSON.stringify(end)}${own(errors).length ? ' errores: ' + own(errors).join(' | ') : ''}`);
      if (extra.cams) {
        ok('Cámaras (tecla C, 4 vistas)', new Set(extra.cams.split('→')).size === 4, extra.cams);
        ok('Pausa (Escape)', extra.pause);
        ok('Límites de pista: avisos 1–4/5 y 5.º aviso = +0,5 s con rótulo arriba', extra.pen[0].w === 1 && /AVISO 1\/5/.test(extra.pen[0].ban) && extra.pen[3].w === 4 && extra.pen[4].pen === 0.5 && extra.pen[4].w === 0 && /SANCIÓN/.test(extra.pen[4].ban), JSON.stringify(extra.pen.map(x => `${x.w}/${x.pen}/${x.ban}`)));
        ok('Modo adelantamiento presente en la física', extra.ot);
        ok('Sin ERS en ningún sitio, y sin DRS en F1 (física, HUD y controles)', !extra.noDrs.fields.length && !extra.noDrs.dom.length && !extra.noDrs.text, JSON.stringify(extra.noDrs));
        ok('Modo adelantamiento se activa con doble toque del acelerador', extra.otFire.fired, JSON.stringify(extra.otFire));
        ok('HUD visible en carrera', extra.hud, `${extra.calls} draw calls en el último frame`);
        ok('Pantalla de resultados', resultsShown);
      }
    } catch (e) {
      ok(`Circuito ${ti}: carrera completa`, false, e.message.split('\n')[0] + ' ' + own(errors).join(' | '));
    }
    await ctx.close();
  }

  // 4) Calidades y controles táctiles
  for (const q of ['media', 'alta']) {
    const { page, ctx, errors } = await open(`?auto=race&autopilot=1&q=${q}&track=1`);
    try {
      await waitFor(page, () => window.__game && window.__game.race && window.__game.race.phase, 180000);
      await page.evaluate(() => window.__game.sim(20));
      await page.waitForTimeout(1500);
      ok(`Calidad "${q}" en carrera`, own(errors).length === 0, own(errors).join(' | '));
    } catch (e) { ok(`Calidad "${q}" en carrera`, false, e.message.split('\n')[0]); }
    await ctx.close();
  }
  {
    const { page, ctx, errors } = await open('?auto=race&q=baja&track=0&touch=1', { touch: true });
    await waitFor(page, () => window.__game && window.__game.race && window.__game.race.phase, 180000);
    const t = await page.evaluate(() => ({ btns: [...document.querySelectorAll('#touch [data-k]')].map(b => b.dataset.k), visible: getComputedStyle(document.getElementById('touch')).display !== 'none' }));
    ok('Controles táctiles', t.btns.includes('gas') && t.btns.includes('brake') && own(errors).length === 0, `${t.btns.join(', ')} (visibles: ${t.visible})`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}

const bad = results.filter(r => !r.pass);
console.log(`\n${results.length - bad.length}/${results.length} comprobaciones correctas.`);
process.exit(bad.length ? 1 : 0);
