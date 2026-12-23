// Límites de pista con la física real del juego (navegador): los 8 escenarios del reglamento compartido.
// El coche del jugador lo conduce el piloto automático; cada escenario fija la posición lateral del coche
// paso a paso (la física sigue avanzando y el juez evalúa la geometría real de la pista y del coche).
// Uso: node scripts/test-tracklimits-browser.mjs
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja&auto=race&autopilot=1&track=0`);
await page.waitForFunction(() => window.__game?.race && ['intro', 'lights', 'race'].includes(window.__game.race.phase), null, { timeout: 120000 });
let pass = 0, fail = 0;
const ok = (n, c, info) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${info === undefined ? '' : JSON.stringify(info)}`); };

const R = await page.evaluate(async () => {
  const { PHYS } = await import('./js/physics.js');
  const { createTLState, TL_RULES } = await import('./js/modes/trackLimits.js');
  const g = window.__game;
  g.sim(22, 1 / 60); // salida y primeras curvas (contando desde la vuelta 1)
  const race = g.race, P = race.player, p = P.phys, t = race.track;
  const seen = [];
  const orig = p.checkTrackLimits.bind(p);
  p.checkTrackLimits = function (rt) { const n = this.events.length; orig(rt); for (let i = n; i < this.events.length; i++) if (this.events[i].type === 'limites') seen.push(this.events[i]); };
  const lim = (i, side) => (t.halfAt?.[i] ?? t.half) + ((side > 0 ? t.kerbR[i] : t.kerbL[i]) ? (t.kerbW || 1.5) : 0.3);
  const inner = PHYS.halfWidth;
  // solo se corrige la componente lateral: el coche sigue avanzando a lo largo de la pista con su velocidad real
  const place = (lat) => { const i = p.index; p.pos.addScaledVector(t.side[i], lat - p.lat); p.lat = lat; p.vLat = 0; p.yawRate = 0; p.heading = Math.atan2(t.tan[i].x, t.tan[i].z); };
  // el coche se recoloca a mano de lado a lado: durante esa maniobra no choca con rivales (ghostT), porque la separación de dos
  // coches solapados lo empujaría a lo largo de la pista y falsearía el avance que mide el juez. El contacto se prueba en el 5.
  const hold = (side, extra, secs) => { for (let s = 0; s < secs; s += 1 / 60) { const i = p.index; place(side * (lim(i, side) + inner + extra)); p.contactT = 0; p.ghostT = .1; g.sim(1 / 60, 1 / 120); } };
  const back = (secs = .7) => { for (let s = 0; s < secs; s += 1 / 60) { place(t.line[p.index] || 0); p.ghostT = .1; g.sim(1 / 60, 1 / 120); } };
  const fresh = () => { p.tl = createTLState(); seen.length = 0; };
  const kinds = () => seen.map(e => e.kind + (e.reason ? ':' + e.reason : ''));
  const curvAt = (i) => t.curv[i] || 0;
  // busca un tramo recto (para salidas sin ventaja) o una curva (para el recorte por el interior)
  const seek = (pred, maxS = 60) => { for (let s = 0; s < maxS; s += .05) { if (pred(p.index)) return true; g.sim(.05, 1 / 60); } return false; };
  const straight = (i) => { for (let k = 0; k < 40; k++) if (Math.abs(curvAt((i + k) % t.N)) > .002) return false; return true; };
  const corner = (i) => Math.abs(curvAt((i + 3) % t.N)) > .009;
  const out = {};

  // 1) salida leve sin ventaja (corrección menor)
  fresh(); seek(straight); hold(1, .3, .35); back();
  out.minor = { kinds: kinds(), w: p.tl.warnings };
  // 2) salida significativa con ventaja (recorte por el interior de una curva)
  fresh(); back(); seek(corner); { const side = Math.sign(curvAt((p.index + 3) % t.N)) || 1; hold(side, 1.2, .7); } back();
  out.advantage = { kinds: kinds(), w: p.tl.warnings, ev: seen.map(e => ({ d: e.depth, dur: e.dur, r: e.ratio })) };
  // 3) salida continua de 4 s = un único incidente
  fresh(); seek(straight); hold(-1, 2.0, 4); back();
  out.continuous = { kinds: kinds(), w: p.tl.warnings, inc: p.tl.incidents };
  // 4) varias salidas independientes
  fresh(); for (let k = 0; k < 3; k++) { seek(straight); hold(k % 2 ? 1 : -1, 1.5, .6); back(1.2); }
  out.multiple = { kinds: kinds(), w: p.tl.warnings };
  // 5) sacado de pista por otro coche (contacto real con un rival colocado al lado)
  fresh(); seek(straight); back(.3);
  const rival = race.cars.find(c => !c.isPlayer).phys;
  let contact = 0; p.ghostT = 0;
  for (let s = 0; s < .5 && !contact; s += 1 / 120) {
    const i = p.index;
    rival.pos.copy(t.pts[i]).addScaledVector(t.side[i], (t.line[i] || 0) - 1.4).addScaledVector(t.tan[i], 0.4);
    rival.heading = p.heading; rival.v = p.v; rival.vLat = 3; rival.index = i;
    g.sim(1 / 120, 1 / 120); contact = p.contactT;
  }
  for (let s = 0; s < .6; s += 1 / 60) { const i = p.index; place(lim(i, 1) + inner + 1.4); g.sim(1 / 60, 1 / 120); } // sin borrar el contacto
  back();
  out.forced = { contact: +contact.toFixed(2), kinds: kinds(), w: p.tl.warnings };
  // 6) sin volver a pista no hay incidente nuevo; tras volver, sí
  fresh(); seek(straight);
  hold(1, 1.5, .5);
  for (let s = 0; s < .5; s += 1 / 60) { const i = p.index; place(lim(i, 1) + inner - .25); g.sim(1 / 60, 1 / 120); } // casi dentro, sin volver con margen
  hold(1, 1.5, .5);
  const midInc = seen.length;
  back(1.2); seek(straight); hold(1, 1.5, .6); back();
  out.reentry = { beforeReturn: midInc, kinds: kinds(), w: p.tl.warnings };
  // 7) quinto aviso = +0,5 s y el contador vuelve a 0
  fresh(); const banners = [];
  for (let k = 0; k < 5; k++) { seek(straight); hold(-1, 1.5, .6); back(1.2); const b = document.getElementById('penBanner'); banners.push(b.classList.contains('show') ? b.textContent.trim() : ''); }
  out.fifth = { kinds: kinds(), w: p.tl.warnings, pen: p.penalty, cycles: p.tl.cycles, banners };
  // aquí solo se comprueba la sanción por límites: el piloto automático no puede ganarse otra por colisión en las vueltas restantes
  P.lastBlame = Infinity;
  // 8) la sanción llega a la clasificación final: se termina la carrera con el piloto automático
  for (let i = 0; i < 60 && race.phase !== 'done'; i++) g.sim(20, 1 / 60);
  const rows = [...document.querySelectorAll('#resTable tbody tr')].map(tr => [...tr.cells].map(c => c.textContent.trim()));
  const total = (c) => c.phys.finishTime + (c.phys.penalty || 0);
  const order = [...race.cars].sort((a, b) => total(a) - total(b));
  out.final = {
    phase: race.phase, playerPen: p.penalty, playerRow: rows.find((r, i) => i === order.indexOf(P)) || null,
    orderMatches: rows.every((r, i) => r[1].includes(order[i].team.piloto)), playerPos: order.indexOf(P) + 1,
    withoutPen: [...race.cars].sort((a, b) => a.phys.finishTime - b.phys.finishTime).indexOf(P) + 1
  };
  out.rules = TL_RULES;
  return out;
});

ok('1. Salida leve sin ventaja: corrección, sin aviso', R.minor.w === 0 && R.minor.kinds.length === 1 && R.minor.kinds[0] === 'correccion', R.minor);
ok('2. Salida significativa con ventaja (recorte): aviso por ventaja', R.advantage.w === 1 && R.advantage.kinds.includes('aviso:ventaja'), R.advantage);
ok('3. Salida continua (4 s): un único incidente', R.continuous.inc === 1 && R.continuous.w === 1 && R.continuous.kinds.length === 1, R.continuous);
ok('4. Tres salidas independientes: tres avisos', R.multiple.w === 3, R.multiple);
ok('5. Sacado de pista por contacto real: salida forzada, sin aviso', R.forced.contact > 0 && R.forced.w === 0 && R.forced.kinds.includes('forzado'), R.forced);
ok('6. Sin volver a pista no hay segundo incidente; tras volver, sí', R.reentry.beforeReturn === 0 && R.reentry.w === 2, R.reentry);
ok('7. 5.º aviso: +0,5 s, contador a 0 y rótulo «SANCIÓN»', R.fifth.pen === 0.5 && R.fifth.w === 0 && R.fifth.cycles === 1 && /SANCIÓN/.test(R.fifth.banners[4]) && /AVISO 4\/5/.test(R.fifth.banners[3]), R.fifth);
ok('8. Clasificación final con la sanción aplicada (orden por tiempo + sanción)', R.final.phase === 'done' && R.final.orderMatches && R.final.playerPen === 0.5 && /0,5 s/.test((R.final.playerRow || []).join(' ')), R.final);
ok('Sin errores de página', errs.length === 0, errs.slice(0, 3));
console.log(`\n${pass}/${pass + fail} escenarios correctos`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
