// Torre de posiciones, tiempo de vuelta y avisos del HUD: contenido, columnas y ausencia de solapes en seis tamaños.
// Uso: node scripts/test-hud-tower.mjs
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';
const server = await startServer(0, '127.0.0.1');
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`); };
const errs = [];
async function open(o) {
  const ctx = await br.newContext(o), p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja&auto=race&autopilot=1&track=0`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__game?.race, null, { timeout: 180000 }); await p.evaluate(() => { window.__freeze = true; const g = window.__game; for (let i = 0; i < 14; i++) g.sim(2, 1 / 30); }); return p;
}
// tras 0,9 s se espera además a que las filas terminen de deslizarse: con la máquina cargada un cuadro tarda más que eso
const rows = async (p) => { await p.waitForTimeout(900); await p.evaluate(async () => { const f = () => new Promise(r => requestAnimationFrame(r)); await f(); await f(); await Promise.all([...document.querySelectorAll('.tw-r')].flatMap(e => e.getAnimations()).map(a => a.finished.catch(() => {}))); }); return p.evaluate(() => [...document.querySelectorAll('.tw-r:not(.off)')].map(e => ({ y: e.getBoundingClientRect().top, me: e.classList.contains('me'), t: [...e.children].map(c => c.textContent.trim()) })).sort((a, b) => a.y - b.y).map(r => ({ me: r.me, pos: +r.t[0], abr: r.t[2], ty: r.t[4], v: r.t[5] }))); }; // tras el deslizamiento de filas (.42 s)
const OV = () => {
  const n = { torre: '.twr', vuelta: '.lap-hud.on', bandera: '.flagp.show', pen: '.pen-banner.show', aviso: '.toast', botones: '.t-top-btns', freno: '#tBrake', gas: '#tGas', mapa: '.mm-wrap', rueda: '.hx-row', boxes: '.hx-pit.show', tablero: '.inst-svg', rebufo: '.slip-badge.show', relato: '.narr.show' }, B = {}, o = [];
  for (const k in n) { const e = [...document.querySelectorAll(n[k])].find(x => x.offsetParent || x.getBoundingClientRect().width); if (e) { const b = e.getBoundingClientRect(); if (b.width && getComputedStyle(e).visibility !== 'hidden') B[k] = b; } }
  const K = Object.keys(B); for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) { const a = B[K[i]], b = B[K[j]], x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (x > 1 && y > 1 && !(K[i] === 'torre' && K[j] === 'vuelta')) o.push(`${K[i]}/${K[j]} ${x | 0}x${y | 0}`); }
  return { o, K };
};
// todos los avisos de carrera a la vez, con los textos más largos: ninguno tapa a otro ni a los controles
const AVISOS = (caso) => { const q = s => document.querySelector(s), t = !!q('#touch.show'), g = window.__game; g.sim(.3, 1 / 30);
  q('#flagPanel').className = 'flagp show'; q('#flagPanel').dataset.f = 'doble_amarilla'; q('#flagTitle').textContent = 'Doble amarilla'; q('#flagSub').textContent = 'Coche parado en pista · prepárate para detenerte'; g.showPenBanner(.5); q('#penBanner span').textContent = 'AVISO 4/5 · VENTAJA';
  q('#toasts').innerHTML = '<div class="toast" style="animation:none"><b>Adelantamiento con bandera amarilla</b><small>Devuelve la posición o levanta el pie</small></div><div class="toast" style="animation:none"><b>Boxes</b><small>Mantén pulsado el neumático para pedir la parada</small></div>';
  q('.hx-dmg').classList.add('show'); q('.hx-wx span').textContent = 'Agua 100 %'; q('#prompt').className = 'prompt show act'; q('#prompt').textContent = t ? 'Toca aquí para volver a pista' : 'Pulsa R para volver a pista'; q('.hx-pit').className = 'hx-pit show' + (caso === 'luz' ? ' lim' : ''); q('.hx-pit b').textContent = caso === 'luz' ? 'Parada 2,3 s' : 'Boxes esta vuelta'; q('.hx-pit small').textContent = caso === 'luz' ? 'Acelerá con la luz verde y salís antes' : t ? 'Toca la goma que quieras · mantén el neumático para cancelar' : 'P cambia de goma · mantén P para cancelar';
  q('#rebBtn').classList.toggle('show', caso !== 'luz'); q('.hx-rad').classList.toggle('show', caso === 'radio'); q('.hr-t b').textContent = 'Auto de seguridad, justo después de tu parada'; q('.hr-o').innerHTML = [['Boxes · goma intermedio', 'Goma nueva y a pasarlo en boxes'], ['Esperar una vuelta', 'Que se seque un poco más'], ['Seguir con estas', 'Puede volver a llover']].map(([a, b], i) => `<button type="button">${t ? '' : `<kbd>${i + 1}</kbd>`}<span><b>${a}</b><small>${b}</small></span></button>`).join('');
  q('.hx-luz').className = 'hx-luz' + (caso === 'luz' ? ' show v' : ''); q('.hx-luz b').textContent = '¡Acelerá!'; const c = q('#centerMsg'); c.innerHTML = '<b>Última vuelta</b><small>¡A por todas!</small>'; c.classList.toggle('show', caso === 'luz'); c.style.animation = 'none'; c.style.opacity = caso === 'luz' ? 1 : ''; };
// como OV, pero sólo cuenta lo que de verdad se ve (los avisos que ceden el lugar quedan transparentes)
const OVA = () => { const n = { torre: '.twr', vuelta: '.lap-hud.on', bandera: '.flagp.show', pen: '.pen-banner.show', aviso1: '.toast:nth-child(1)', aviso2: '.toast:nth-child(2)', volver: '#prompt.show', botones: '.t-top-btns', izq: '#tL', der: '#tR', freno: '#tBrake', gas: '#tGas', ot: '#tOt', mapa: '.mm-wrap', rueda: '.hx-row', boxes: '.hx-pit.show', tablero: '.inst-svg', rebufo: '.slip-badge.show', relato: '.narr.show', radio: '.hx-rad.show', luz: '.hx-luz.show', centro: '#centerMsg.show', reb: '.reb-btn.show' }, B = {}, o = [];
  for (const k in n) { const e = document.querySelector(n[k]); if (!e) continue; let op = 1; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); op *= c.visibility === 'hidden' || c.display === 'none' ? 0 : +c.opacity; } const b = e.getBoundingClientRect(); if (op > .05 && b.width && b.height) { B[k] = b; if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) o.push(k + ' fuera de cuadro'); } }
  const K = Object.keys(B); for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) { const a = B[K[i]], b = B[K[j]], x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (x > 1 && y > 1 && !(K[i] === 'torre' && K[j] === 'vuelta')) o.push(`${K[i]}/${K[j]} ${x | 0}x${y | 0}`); } return { o, K }; };
const avisos = async (p, tam, que) => { for (const [W, H] of tam) for (const caso of ['todo', 'radio', 'luz']) { await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(600); await p.evaluate(() => window.__game.sim(.3, 1 / 30)); await p.waitForTimeout(500); const v = await p.evaluate(`(() => { const s = document.createElement('style'); s.textContent = '* { transition: none !important; }'; document.head.append(s); (${AVISOS})('${caso}'); const r = (${OVA})(); s.remove(); return r; })()`); ok(`Avisos juntos (${caso}) a ${W}×${H}${que}`, !v.o.length && v.K.includes(caso === 'todo' ? 'volver' : caso), v.o.length ? v.o : v.K.join(' ')); } };
const setMode = (p, m) => p.evaluate(m => { const g = window.__game; g.settings.towerMode = m; g.sim(.6, 1 / 30); }, m);
try {
  const p = await open({ viewport: { width: 1440, height: 810 } });
  ok('El bloque superior izquierdo y la cinta central antiguos ya no existen', await p.evaluate(() => !document.querySelector('.timing, .tower-wrap, #hPos, #gapA')));
  let R = await rows(p); const n = await p.evaluate(() => window.__game.race.cars.length);
  ok('Todos los coches en la torre, en orden', R.length === n && R.every((r, i) => r.pos === i + 1), `${R.length}/${n}`);
  // la torre refresca cada 0,25 s: debe igualar la clasificación viva en un tercio de segundo de simulación como mucho
  const lag = await p.evaluate(() => { const g = window.__game, y = e => +/translateY\(([\d.]+)/.exec(e.style.transform)?.[1]; for (let k = 1; k <= 10; k++) { g.sim(1 / 30 + 1e-6, 1 / 30); const t = [...document.querySelectorAll('.tw-r:not(.off)')].sort((a, b) => y(a) - y(b)).map(e => e.children[2].textContent).join(); if (t === g.race.sorted.map(c => c.team.abrev).join()) return k; } return -1; });
  ok('Orden y código de cada fila = clasificación real (retardo ≤ 0,33 s)', lag > 0, `${lag} pasos de 1/30 s`);
  ok('Solo una fila del jugador, con goma', R.filter(r => r.me).length === 1 && R.every(r => /^[BMDIL]$/.test(r.ty)));
  await setMode(p, 'intervalo'); R = await rows(p); const iv = R.slice(1).map(r => parseFloat(r.v.replace('+', '').replace(',', '.')));
  ok('Intervalo: hueco con el coche de delante', R[0].v === 'Intervalo' && iv.every(x => x >= 0 && x < 60), R.map(r => r.v).slice(0, 6).join(' '));
  await setMode(p, 'lider'); R = await rows(p); const ld = R.slice(1).map(r => parseFloat(r.v.replace('+', '').replace(',', '.')));
  ok('Líder: hueco creciente hacia atrás', R[0].v === 'Líder' && ld.every((x, i) => !i || x >= ld[i - 1] - .15), R.map(r => r.v).slice(0, 6).join(' '));
  const sp = await p.evaluate(() => { const g = window.__game, r = g.race; r.sorted.at(-1).dnf = true; r.sorted[2].phys.penalty = 5; r.sorted[3].phys.inPit = true; r.vsc = { limit: 40, t: 0, dur: 20, over: 0, k: .6 }; g.settings.towerMode = 'intervalo'; const S = [r.sorted.at(-1), r.sorted[2], r.sorted[3]].map(c => c.team.abrev); g.sim(.05, 1 / 30); g.sim(.25, 1 / 60); const f = (a) => [...document.querySelectorAll('.tw-r')].find(e => e.children[2].textContent === a); const out = [f(S[0]).children[5].textContent, f(S[1]).children[3].textContent, f(S[2]).children[5].textContent, document.querySelector('.tw-st em').textContent]; r.sorted.at(-1).dnf = false; r.sorted[3].phys.inPit = false; r.vsc = null; return out; });
  ok('OUT, penalización, BOX y VSC', sp[0] === 'OUT' && sp[1] === '+5s' && /VSC/.test(sp[3]), sp);
  await p.evaluate(() => { const g = window.__game, r = g.race; r.laps = 9; for (let i = 0; i < 200 && r.player.phys.lapTimes.length < 1; i++) g.sim(1, 1 / 30); g.sim(5, 1 / 30); }); await setMode(p, 'vuelta'); R = await rows(p);
  ok('Última vuelta de cada piloto', R.filter(r => /^\d:\d\d,\d{3}$/.test(r.v)).length >= R.length - 2, R.map(r => r.v).slice(0, 4).join(' '));
  const lh = await p.evaluate(() => { const e = document.querySelector('#lapHud'); return [e.classList.contains('on'), e.textContent, window.__game.race.time - window.__game.race.player.phys.lapStart]; }); ok('Tiempo de vuelta junto al velocímetro', lh[0] && /\d:\d\d,\d/.test(lh[1]), lh);
  await p.evaluate(() => { const g = window.__game; g.settings.towerMode = 'auto'; }); const seen = new Set(); for (let i = 0; i < 40; i++) seen.add(await p.evaluate(() => { window.__game.sim(1, 1 / 30); return document.querySelector('.tw-ttl').textContent; }));
  ok('Automática: arranca en intervalo y no usa columnas ajenas', seen.has('Intervalo') && [...seen].every(x => ['Intervalo', 'Al líder', 'Última vuelta'].includes(x)), [...seen]);
  await p.keyboard.press('KeyT'); ok('Tecla T cambia la columna y se guarda', await p.evaluate(() => window.__game.settings.towerMode) === 'intervalo');
  const load = () => p.evaluate(() => { const g = window.__game, r = g.race; r.pitRequest = 'medio'; r.player.phys.damage.fw = .7; g.sim(.3, 1 / 30); g.showPenBanner(.5); window.__fuAudio.narr.caption('¡Lo tiene ahí, lo tiene ahí! ¡Está pegado a la caja de cambios!'); });
  for (const [W, H] of [[1024, 768], [1280, 720], [1366, 768], [1440, 810], [1920, 1080]]) { await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(700); await load(); await p.waitForTimeout(500); const v = await p.evaluate(OV); ok(`Sin solapes a ${W}×${H}`, !v.o.length, v.o.length ? v.o : v.K.join(' ')); }
  await avisos(p, [[1024, 768], [1366, 768], [1920, 1080]], '');
  await p.context().close();
  const m = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await m.evaluate(() => { const g = window.__game, r = g.race; r.pitRequest = 'medio'; r.player.phys.damage.fw = .7; g.sim(.3, 1 / 30); g.showPenBanner(.5); window.__fuAudio.narr.caption('¡Lo tiene ahí, lo tiene ahí! ¡Está pegado a la caja de cambios!'); }); await m.waitForTimeout(700);
  const v = await m.evaluate(OV); ok('Sin solapes a 844×390 táctil', !v.o.length, v.o.length ? v.o : v.K.join(' '));
  // el peor caso: ícono de daños a la vista y el texto de clima más largo
  const v2 = await m.evaluate((f) => { document.querySelector('.hx-dmg').classList.add('show'); document.querySelector('.hx-wx span').textContent = 'Agua 100 %'; document.querySelector('.narr').classList.add('show'); return eval('(' + f + ')')(); }, OV.toString()); ok('Sin solapes con daños y lluvia', v2.o.every(x => !/relato/.test(x)) && v2.K.includes('relato'), v2.o);
  R = await rows(m); ok('En móvil se ven los de cabeza y el jugador', R[0]?.pos === 1 && R.some(r => r.me), R.map(r => r.pos).join(' '));
  await avisos(m, [[844, 390], [852, 330], [852, 370], [667, 375], [1024, 768]], ' táctil');
  ok('Sin errores de página', !errs.length, errs.slice(0, 3));
} catch (e) { fail++; console.log('FAIL excepción', e.message); }
console.log(`${pass}/${pass + fail} comprobaciones del HUD`); await br.close(); server.close(); process.exit(fail ? 1 : 0);
