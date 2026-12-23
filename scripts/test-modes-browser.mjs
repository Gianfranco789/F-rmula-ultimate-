// Recorridos completos de los modos en el navegador (motor real, interfaz real):
// Modo historia (crear piloto → ofertas → negociar → firmar → fin de semana F2 con libres, clasificación y
// carrera disputadas con la física → resto de la temporada → mercado → nueva temporada → recarga),
// Campeonato (F1 con clasificación Q1/Q2/Q3 y GP), Clasificación (una tanda) y Carrera (22 coches: parrilla real de 2026, 11 equipos).
// El coche del jugador lo conduce el piloto automático del juego para poder avanzar sin intervención.
// Uso: node scripts/test-modes-browser.mjs [ancho alto móvil(0|1)]
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const [, , vw = '1280', vh = '720', mobile = '0'] = process.argv;
const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const opts = { viewport: { width: +vw, height: +vh }, deviceScaleFactor: 1 };
if (mobile === '1') Object.assign(opts, { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
const ctx = await browser.newContext(opts);
await ctx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
const URL0 = `http://127.0.0.1:${server.address().port}/index.html?q=baja`;
// portada: cualquier tecla o toque da paso al menú
async function passTitle() {
  await page.waitForFunction(() => window.__game && document.querySelector('#title.show, #menu.show'), null, { timeout: 120000 });
  if (await page.evaluate(() => !!document.querySelector('#title.show'))) await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#menu.show'), null, { timeout: 30000 });
  await page.waitForTimeout(550);   // tras la portada se ignora 0,45 s un doble toque: se espera como una persona
}
await page.goto(URL0);
await passTitle();
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('fu.save')) localStorage.removeItem(k); });
let pass = 0, fail = 0;
const ok = (n, c, info = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof info === 'string' ? info : JSON.stringify(info)}`); };
// escenas de la historia: se juegan como lo haría una persona (avanzar, elegir, cerrar)
let vistas = 0;
async function escenas() {
  for (let k = 0; k < 6; k++) {
    const hay = await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('fu.save.career') || 'null'), d = c?.data || c; return !!document.querySelector('#dialogo.on') || !!(d?.historia?.cola.length && document.querySelector('#modes.show') && /Modo historia/i.test(document.querySelector('#modes').innerText) && document.querySelector('#modeTabs [data-tab=resumen].on, #modeTabs [data-tab=resumen][aria-selected=true]')); });
    if (!hay) return; await page.waitForSelector('#dialogo.on:not(.carga)', { timeout: 30000 });
    await page.click('.dg-skip'); await page.click('[data-o="0"]'); await page.waitForSelector('.dg-fx'); vistas++;
    for (let j = 0; j < 4 && await page.$('#dialogo.on .dg-fx'); j++) { await page.click('.dg-skip').catch(() => {}); await page.waitForTimeout(60); }
  }
}
const tap = async (sel) => { await escenas(); await page.waitForSelector(sel, { state: 'visible', timeout: 20000 }); if (mobile === '1') await page.tap(sel); else await page.click(sel); await page.waitForTimeout(120); };
const screen = () => page.evaluate(() => document.querySelector('.screen.show')?.id);
const body = () => page.evaluate(() => document.getElementById('modeBody').innerText);

// conduce una sesión del motor hasta la pantalla de resultados (piloto automático en el coche del jugador)
async function drive(label) {
  await page.waitForFunction(() => window.__game.race && document.querySelector('#hud.show'), null, { timeout: 120000 });
  const info = await page.evaluate(async () => {
    const g = window.__game, r = g.race;
    const { AIDriver } = await import('./js/ai.js');
    g.sim(9, 1 / 30);
    r.player.ai = new AIDriver(r.player.phys, .95, 0);
    return { cars: r.cars.length, timed: !!r.timed, stages: r.timed ? r.timed.stages.length : 0, laps: r.laps, title: r.event?.title || '', grid: r.player.grid + 1, slots: r.track.grid.length };
  });
  const t0 = Date.now();
  let st = {};
  for (let i = 0; i < 400; i++) {
    st = await page.evaluate(() => { const g = window.__game, r = g.race; if (!r) return { gone: true }; if (r.phase !== 'done') g.sim(20, 1 / 30); return { phase: r.phase, stage: r.timed?.stage, left: r.timed ? Math.round(r.timed.left) : null, res: document.querySelector('#results.show') != null }; });
    if (st.res || st.gone) break;
    await page.waitForTimeout(30);
  }
  await page.waitForSelector('#results.show', { timeout: 30000 }).catch(() => {});
  const res = await page.evaluate(() => ({ title: document.getElementById('resTitle').innerText, pos: document.getElementById('resPos').innerText, rows: document.querySelectorAll('#resTable tbody tr').length, stats: document.getElementById('resStats').innerText.replace(/\s+/g, ' ').slice(0, 160), btn: document.querySelector('#again b').innerText, head: [...document.querySelectorAll('#resTable thead th')].map(t => t.innerText).join('|') }));
  console.log(`   · ${label}: ${info.cars} coches${info.timed ? `, sesión cronometrada (${info.stages} tanda/s)` : `, ${info.laps} vueltas, sale P${info.grid}`} → ${res.pos} · ${((Date.now() - t0) / 1000).toFixed(0)} s reales`);
  return { info, res };
}
// los resultados ignoran toques durante 0,45 s (evita saltarlos sin querer): se espera como una persona
async function cont() { await page.waitForTimeout(550); await tap('#again'); await page.waitForFunction(() => document.querySelector('#modes.show, #menu.show'), null, { timeout: 30000 }); }
const careerState = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('fu.save.career')); const d = s.data || s; return { phase: d.phase, year: d.world.year, round: d.seasons?.F2?.round, F1r: d.seasons?.F1?.round, processed: Object.keys(d.processed).length, team: d.world.drivers[d.world.playerId].contract?.teamId, hist: d.history.length, points: d.seasons?.F2?.points?.[d.world.playerId] }; });

// ================= MODO HISTORIA =================
await tap('#storyBtn');
ok('Historia: pantalla de nuevo piloto', (await screen()) === 'modes' && /Debut en Fórmula 2/i.test(await body()));
await page.fill('[data-f=nombre]', 'Lía'); await page.fill('[data-f=apellido]', 'Prueba');
await tap('[data-act=seg][data-name=calendar][data-v=reducido]');
await tap('[data-act=newCareer]');
ok('Historia: tres ofertas de debut en F2', (await page.locator('.m-offer').count()) === 3, await page.locator('.m-offer h3').allInnerTexts());
await tap('.m-offer:first-child [data-act=negotiate]');
{ const sal = await page.inputValue('.m-neg [data-nf=salary]'); await page.fill('.m-neg [data-nf=salary]', String(Math.round(+sal * 1.5))); await page.dispatchEvent('.m-neg [data-nf=salary]', 'change'); }
await tap('[data-act=sendNeg]');
const neg1 = await page.locator('.m-flash').innerText().catch(() => '');
ok('Historia: negociación con respuesta del equipo', /contraoferta|acepta|retira/i.test(neg1), neg1.replace(/\s+/g, ' '));
await tap('.m-offer:not(.closed) [data-act=sign]');
ok('Historia: contrato firmado → pretemporada', /PRETEMPORADA/.test(await body()), (await careerState()));
await tap('[data-act=beginSeason]');
{ const b = await body(); ok('Historia: ronda 1 con libres, clasificación, sprint y principal', /Libres[\s\S]*Clasificación[\s\S]*Carrera al sprint[\s\S]*Carrera principal/i.test(b), b.slice(0, 600).replace(/\s+/g, ' ')); }
// libres disputadas con el motor (sesión cronometrada corta)
await tap('[data-act=runSession]');
const fp = await drive('Libres F2');
ok('Historia: libres con parrilla completa y resultado por mejor vuelta', fp.info.cars === 22 && fp.info.timed && fp.res.rows === fp.info.cars, fp.res);
await cont();
await tap('[data-act=runSession]');
const q = await drive('Clasificación F2');
ok('Historia: clasificación F2 (una tanda) con tiempos', q.info.timed && /Clasificación/i.test(q.res.title) && q.res.rows === 22, q.res);
await cont();
const sBefore = await careerState();
await tap('[data-act=runSession]');
const sp = await drive('Carrera al sprint F2');
ok('Historia: sprint F2 con parrilla invertida y puntos', !sp.info.timed && sp.info.cars === 22 && /Pts/i.test(sp.res.head), sp.res);
await cont();
const sAfter = await careerState();
ok('Historia: resultado registrado una sola vez', sAfter.processed === sBefore.processed + 1, { sBefore, sAfter });
await tap('[data-act=runSession]');
const ft = await drive('Carrera principal F2');
await cont();
const r1 = await careerState();
ok('Historia: ronda 1 completa (F2 y F1 avanzan juntas)', r1.round === 1 && r1.F1r === 1, r1);
// recarga a mitad de temporada: sin duplicados
await page.reload(); await passTitle();
const r1b = await careerState();
ok('Historia: recarga segura (mismo estado, sin duplicados)', JSON.stringify(r1) === JSON.stringify(r1b), r1b);
ok('Menú: Continuar apunta al Modo historia', /Modo historia/i.test(await page.locator('#continueSub').innerText()), await page.locator('#continueSub').innerText());
await tap('#continueBtn');
// resto de la temporada simulado desde la interfaz
for (let i = 0; i < 80; i++) {
  await escenas(); const st = await careerState();
  if (st.phase === 'mercado') break;
  const b = await page.$('[data-act=simSession], [data-act=advanceRound], [data-act=replace][data-v="1"]');
  if (!b) break;
  await b.click(); await page.waitForTimeout(40);
}
const endS = await careerState();
await escenas(); ok('Historia: escenas jugadas durante la temporada y camino a la F1 visible', vistas >= 8 && /CAMINO A LA F1/.test(await body()), { vistas });
ok('Historia: temporada completa → evaluación y mercado', endS.phase === 'mercado' && endS.hist === 1, endS);
await tap('[data-tab=evaluacion]');
ok('Historia: evaluación del equipo visible', /EVALUACIÓN DEL EQUIPO/.test(await body()));
await tap('[data-tab=mercado]');
const nOff = await page.locator('.m-offer:not(.closed)').count();
if (nOff) await tap('.m-offer:not(.closed) [data-act=sign]');
await tap('[data-act=closeMarket]');
if (await page.$('[data-act=closeMarket]')) await tap('[data-act=closeMarket]'); // confirmación sin contrato
const s2 = await careerState();
ok('Historia: nueva temporada tras cerrar el mercado', s2.year === 2027 && s2.phase === 'pretemporada', { ofertas: nOff, ...s2 });
for (const t of ['equipo', 'perfil', 'clasif', 'calendario', 'mensajes', 'mercado', 'historial']) { await tap(`[data-tab=${t}]`); }
// reserva de F1: el estado se prepara con las propias funciones del juego (fichaje como reserva de un equipo de F1)
await page.evaluate(async () => {
  const S = await import('./js/modes/save.js'), W = await import('./js/modes/world.js'), C = await import('./js/modes/career.js');
  const cs = S.loadSlot('career'), w = cs.world, p = w.drivers[w.playerId];
  const t = Object.values(w.teams).find(x => x.cat === 'F1');
  const res = Object.values(w.drivers).find(d => d.contract && d.contract.teamId === t.id && d.contract.role === 'reserva');
  if (res) W.release(w, res, 'sustituido');
  if (p.contract) W.release(w, p, 'traspaso');
  W.sign(w, p, t, { role: 'reserva', years: 1, salary: 300, objectives: W.makeObjectives(w, t.id, 'reserva', 6) });
  for (const cat of ['F1', 'F2']) cs.seasons[cat].lineup = cs.seasons[cat].lineup.filter(e => e.driverId !== p.id);
  W.validateWorld(w);
  C.beginCompetition(cs);
  S.saveSlot('career', cs);
});
await tap('#modeBack'); await tap('#storyBtn');
ok('Reserva: la ronda ofrece test de desarrollo en lugar de carrera', /piloto reserva: no corres esta ronda/i.test(await body()) && !!(await page.$('[data-act=runTest]')));
await tap('[data-act=runTest]');
const tst = await drive('Test de reserva (jugador + titular)');
ok('Reserva: test con el coche real junto al titular y diferencia medida', tst.info.cars === 2 && tst.info.timed && /titular/i.test(tst.res.pos + tst.res.stats), tst.res);
await cont();
await tap('[data-tab=mensajes]');
ok('Reserva: informe de ingeniería en la bandeja', /Informe de ingeniería del test/i.test(await body()));
await tap('[data-tab=resumen]');
ok('Reserva: un test por ronda', !!(await page.$('[data-act=runTest][disabled]')));
await tap('[data-act=advanceRound]');
ok('Reserva: la ronda se disputa sin el jugador y avanza', (await careerState()).F1r === 1, await careerState());
ok('Historia: todas las pestañas sin errores', errs.length === 0, errs.slice(0, 2));
await tap('#modeBack');

// ================= CAMPEONATO =================
await tap('#champBtn');
await tap('[data-act=seg][data-name=calendar][data-v=reducido]');
await tap('[data-act=seg][data-name=practice][data-v="0"]');
ok('Campeonato: sin equipo elegido no arranca', await page.locator('[data-act=champCreate]').isDisabled());
await page.locator('.m-teamopt').first().click();
await tap('[data-act=champCreate]');
ok('Campeonato: creado (F1, reducido, sin libres)', /RONDA 1\/6/.test(await body()));
await tap('[data-act=champRun]');
const cq = await drive('Clasificación F1 (Q1/Q2/Q3)');
ok('Campeonato: clasificación eliminatoria con 3 tandas', cq.info.stages === 3 && cq.res.rows === cq.info.cars, cq.res);
await cont();
await tap('[data-act=champRun]');
const cr = await drive('Gran Premio F1');
ok('Campeonato: GP con parrilla de la clasificación y puntos', !cr.info.timed && cr.info.cars === 22 && /Pts/i.test(cr.res.head), cr.res);
await cont();
const ch1 = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('fu.save.championship')); const d = s.data || s; return { round: d.season.round, pts: Object.values(d.season.points).reduce((a, b) => a + b, 0) }; });
ok('Campeonato: ronda guardada con puntos (25+18+…+1 = 101)', ch1.round === 1 && ch1.pts === 101, ch1);
for (let i = 0; i < 40; i++) { const b = await page.$('[data-act=champSim]'); if (!b) break; await b.click(); await page.waitForTimeout(30); }
ok('Campeonato: temporada completa con campeón', /CAMPEONATO TERMINADO/.test(await body()), (await body()).slice(0, 120));
await tap('#modeBack');

// ================= CLASIFICACIÓN =================
await tap('#qualiBtn');
await tap('[data-act=seg][data-name=cat][data-v=F2]');
await tap('[data-act=seg][data-name=format][data-v=single]');
await tap('[data-act=track][data-v="1"]');
ok('Clasificación: sin equipo elegido no arranca', await page.locator('[data-act=qualiStart]').isDisabled());
await page.locator('.m-row:has(select[data-f=teamId]) button').last().click();
ok('Clasificación: la flecha elige el primer equipo y habilita la salida', await page.evaluate(() => { const s = document.querySelector('select[data-f=teamId]'); return !!s.value && s.selectedIndex === 0 && !document.querySelector('[data-act=qualiStart]').disabled; }));
await tap('[data-act=qualiStart]');
const qq = await drive('Clasificación suelta F2');
ok('Clasificación: sesión cronometrada F2 completa', qq.info.timed && qq.info.cars === 22, qq.res);
await cont();
ok('Clasificación: récord guardado y mostrado', /TU RÉCORD AQUÍ[\s\S]*\d:\d\d,\d{3}/.test(await body()), (await body()).match(/TU RÉCORD AQUÍ[^\n]*\n[^\n]*/)?.[0]);
// terminar una sesión desde la pausa: la tanda se cierra con los tiempos marcados
await tap('[data-act=qualiStart]');
await page.waitForFunction(() => window.__game.race && document.querySelector('#hud.show'), null, { timeout: 120000 });
await page.evaluate(async () => { const g = window.__game, r = g.race; const { AIDriver } = await import('./js/ai.js'); g.sim(9, 1 / 30); r.player.ai = new AIDriver(r.player.phys, .95, 0); g.sim(120, 1 / 30); });
await page.keyboard.press('Escape'); await page.waitForSelector('#pause.show');
const quitLabel = await page.locator('#quit b').innerText();
await tap('#quit');
await page.waitForSelector('#results.show', { timeout: 20000 }).catch(() => {});
ok('Clasificación: «Terminar sesión» desde la pausa cierra con resultados', /terminar sesión/i.test(quitLabel) && (await screen()) === 'results', quitLabel);
await cont();
await tap('#modeBack');

// ================= CARRERA =================
await tap('#raceBtn');
await tap('[data-act=seg][data-name=start][data-v=back]');
ok('Carrera: sin piloto elegido no arranca', await page.locator('[data-act=raceStart]').isDisabled());
await page.locator('.m-pilot').first().click();
await tap('[data-act=raceStart]');
const rr = await drive('Carrera suelta F1');
ok('Carrera: 22 coches desde el fondo, resultados con puntos', rr.info.cars === 22 && rr.info.grid === 22 && /Pts/i.test(rr.res.head) && rr.res.btn === 'REPETIR CARRERA', rr.res);
await page.waitForTimeout(550); await tap('#toMenu');
ok('Carrera: vuelta al menú', (await screen()) === 'menu');
ok('Sin errores de página en todo el recorrido', errs.length === 0, errs.slice(0, 3));
console.log(`\n${pass}/${pass + fail} comprobaciones correctas`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
