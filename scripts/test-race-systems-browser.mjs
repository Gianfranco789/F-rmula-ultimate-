// Sistemas de carrera en el juego real (navegador): goma y daños en el modelo 3D, parada en boxes, clima, modo sin contacto,
// fantasma de contrarreloj, neutralización y abandono. Uso: node scripts/test-race-systems-browser.mjs [carpeta de capturas]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { startServer } from '../server.mjs';
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true });
const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`); };
const errs = [];
async function open(q, settings = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 620 } });
  await ctx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?q=baja${q}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__game && (window.__game.race || document.querySelector('.screen.show')), null, { timeout: 150000, polling: 250 });
  await page.evaluate((s) => Object.assign(window.__game.settings, s), settings);
  return { page, ctx };
}
const shot = async (page, n) => { if (OUT) { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/${n}.png` }); } };
const go = (page, o = {}) => page.evaluate(async (o) => { const g = window.__game; await g.startRace(o); for (let i = 0; i < 60 && g.race.phase !== 'race'; i++) g.sim(.5); return g.race.phase; }, o);
// piloto automático para el jugador: la misma IA de los rivales
const auto = (page) => page.evaluate(async () => { const g = window.__game, { AIDriver } = await import('/js/ai.js'); g.race.player.ai = new AIDriver(g.race.player.phys, .95, 3); });

{ // 1) lluvia + parada en boxes + daños + abandono + neutralización
  const { page, ctx } = await open('&track=0', { weather: 'lluvia', damage: 'completo', collisions: 'realista' });
  await go(page); await auto(page);
  const a = await page.evaluate(() => { const g = window.__game, r = g.race, p = r.player.phys; g.sim(8); return { w: r.weather.mode, wet: r.weather.wet, comp: p.tyre.compound, dry: p.water, cat: p.category, pit: !!r.track.pit, fuel: p.fuel }; });
  ok('Lluvia: agua en pista y coches con goma de agua', a.wet > .15 && ['intermedio', 'lluvia'].includes(a.comp) && a.dry > .05, a);
  await shot(page, 'lluvia_salida');
  if (a.pit) {
    // pedir boxes como lo hará la interfaz (race.pitRequest) y conducir hasta la entrada
    const b = await page.evaluate(() => { const g = window.__game, r = g.race, p = r.player.phys, N = r.track.N; r.player.ai0 = r.player.ai; const seen = {}; let v = 0; const lap0 = p.lap; r.pitRequest = 'lluvia'; r.player.ai = null;
      // conduce la IA pero sin que el coche cuente como tal: se colocan los mandos antes de la entrada y el guiado hace el resto
      const i = (r.track.pit.inI - Math.round(150 / r.track.ds) + N) % N, k = ((i - p.index + N) % N); p.progress += k; p.index = i; p.pos.copy(r.track.pts[i]); p.heading = Math.atan2(r.track.tan[i].x, r.track.tan[i].z); p.v = 60; p.vLat = p.yawRate = 0; p.updateTrackPos();
      for (let t = 0; t < 700; t++) { g.sim(.1); if (p.pitCtl) { seen[p.pitCtl.phase] = 1; if (p.pitCtl.phase === 'carril') v = Math.max(v, p.v); if (p.pitCtl.phase === 'parado') seen.box = Math.abs(p.lat); } if (seen.salida && !p.pitCtl) break; }
      const out = { seen: Object.keys(seen), stops: p.stops, comp: p.tyre.compound, shown: r.player.shownTyre, vmax: +(v * 3.6).toFixed(1), lat: +p.lat.toFixed(1), half: r.track.half, vSalida: +(p.v * 3.6).toFixed(0), pen: p.penalty, vuelta: [lap0, p.lap] }; r.player.ai = r.player.ai0; return out; });
    ok('Boxes: entrada, limitador, parada, cambio de goma y vuelta a pista', ['entrada', 'carril', 'parado', 'salida'].every(x => b.seen.includes(x)) && b.stops === 1 && b.comp === 'lluvia' && b.shown === 'lluvia' && b.vmax < 82 && Math.abs(b.lat) < b.half && b.pen === 0, b);
  } else console.log('AVISO el circuito no publica track.pit: parada no probada');
  const c = await page.evaluate(() => { const g = window.__game, r = g.race, p = r.player.phys; const i = p.index; for (let k = 0; k < 3; k++) p.events.push({ type: 'dano', part: 'fw', amount: .7 }); p.damage.fw = .8; p.damage.frontK = .64; p.damaged = true; g.sim(.2); const n = r.visual.items.length; const o = r.cars.find(x => !x.isPlayer && !x.phys.inPit); o.phys.retired = true; o.phys.events.push({ type: 'abandono' }); let vsc = 0; for (let t = 0; t < 400; t++) { g.sim(.1); if (r.vsc) vsc = 1; else if (vsc) break; } return { restos: n, shown: r.player.shownDmg, vsc, retirado: o.garage, dnf: o.dnf, i }; });
  ok('Daños: restos en pista y modelo actualizado', c.restos > 0 && c.shown > .5, c);
  ok('Coche abandonado: neutralización virtual y retirada', c.vsc === 1 && c.retirado && c.dnf, c);
  await shot(page, 'danos');
  const d = await page.evaluate(() => { const g = window.__game, p = g.race.player.phys; p.retired = true; p.events.push({ type: 'abandono' }); for (let k = 0; k < 400 && g.race && g.race.phase !== 'done'; k++) g.sim(.5); return { phase: g.race?.phase, dnf: g.race?.player.dnf }; });
  ok('Abandono del jugador por daños: la carrera termina con resultado de abandono', d.phase === 'done' && d.dnf === true, d);
  await ctx.close();
}
{ // 2) modo sin contacto
  const { page, ctx } = await open('&track=1', { weather: 'seco', collisions: 'fantasma' });
  await go(page); await auto(page);
  const e = await page.evaluate(() => { const g = window.__game, r = g.race; let n = 0; const l = r.rc.event.bind(r.rc); r.rc.event = (c, ev) => { if (ev.type === 'contacto') n++; return l(c, ev); }; let look = 0; for (let k = 0; k < 250; k++) { g.sim(.1); if (r.cars.some(c => !c.isPlayer && c.model.root.userData.ghostLook)) look++; } return { contactos: n, translucidos: look, todos: r.cars.every(c => c.phys.ghost) }; });
  ok('Modo sin contacto: ningún choque y coches cercanos translúcidos', e.contactos === 0 && e.todos && e.translucidos > 0, e);
  await shot(page, 'modo_fantasma');
  await ctx.close();
}
{ // 3) fantasma de contrarreloj y persistencia
  const { page, ctx } = await open('&track=1', { weather: 'seco', ghostLap: true });
  await go(page, { timeTrial: true }); await auto(page);
  const f = await page.evaluate(() => { const g = window.__game, r = g.race, G = r.ghostLap, p = r.player.phys; if (!G) return null; for (let k = 0; k < 3000 && !G.best; k++) g.sim(.1); g.sim(12); r.player.ai.skill = .8; for (let k = 0; k < 400 && !(G.pose.visible && G.model?.root.visible); k++) g.sim(.1); return { best: G.best?.time, saved: G.saved, visible: G.model?.root.visible, delta: r.ghostDelta, keys: Object.keys(localStorage).filter(k => k.startsWith('fu.ghost2.')), hud: document.getElementById('hGhost')?.textContent, size: (localStorage.getItem(G.key) || '').length, lap: p.lap }; });
  ok('Contrarreloj: fantasma grabado, visible, con diferencia en vivo y guardado', !!f && f.best > 40 && f.saved && f.visible === true && typeof f.delta === 'number' && /FANTASMA[−+]/.test(f.hud) && f.size > 1000, f);
  await shot(page, 'contrarreloj_fantasma');
  const g2 = await page.evaluate(async () => { const g = window.__game, t0 = g.race.ghostLap.best.time; await g.startRace({ timeTrial: true }); return { igual: g.race.ghostLap?.best?.time === t0 }; });
  ok('El fantasma se recupera al volver a entrar', g2.igual, g2);
  await ctx.close();
}
{ // 4) salida normal, sin forzar nada: en los primeros 20 s no hay sanciones, neutralización ni aviso de desgaste sin causa
  const { page, ctx } = await open('', {});
  for (const ti of [0, 1, 4, 6, 7, 9]) {
    const g4 = await page.evaluate(async (ti) => {
      const g = window.__game; g.settings.weather = 'seco'; await g.startRace({ event: { trackIdx: ti, title: 'Prueba', sessionLabel: 'Carrera', session: { type: 'race', kind: 'race', label: 'Carrera' }, timed: false, laps: 3, seed: 7 + ti, entries: (await import('/js/tracks.js')).TEAMS.flatMap((team, k) => [0, 1].map(j => ({ driverId: k + '-' + j, teamId: team.id, isPlayer: k === 4 && j === 0, skill: .97 - k * .004, team }))) } });
      const r = g.race, seen = [], bad = []; const { AIDriver } = await import('/js/ai.js'); r.player.ai = new AIDriver(r.player.phys, .95, 3);
      const ev = r.rc.event.bind(r.rc); r.rc.event = (c, e) => { if (c.isPlayer && e.type === 'limites' || e.type === 'abandono') seen.push([+r.time.toFixed(1), e.type, e.kind || '']); return ev(c, e); };
      for (let k = 0; k < 60 && r.phase !== 'race'; k++) g.sim(.25);
      while (r.time < 20) { g.sim(1 / 15); const T = r.time.toFixed(1), txt = [...document.querySelectorAll('#hud *')].filter(n => !n.children.length && /desgaste alto/i.test(n.textContent) && n.checkVisibility?.({ opacityProperty: true })).length; if (r.vsc && !r.cars.some(c => c.phys.retired)) bad.push('vsc ' + T); if (r.time < 5 && r.player.phys.penalty > 0) bad.push('sancion ' + T); if (txt) bad.push('desgaste ' + T); if (document.getElementById('penBanner')?.classList.contains('show') && !seen.length && !r.player.penLog.length) bad.push('rotulo ' + T); }
      return { pista: r.def.id, coches: r.cars.length, t: +r.time.toFixed(1), pen: r.player.phys.penalty, motivos: r.player.penLog.map(x => x.reason), desgaste: +Math.max(...r.cars.map(c => c.phys.tyre.wear)).toFixed(3), eventos: seen.slice(0, 5), bad: bad.slice(0, 5) };
    }, ti);
    ok(`Salida limpia (${g4.pista}): sin sanción, neutralización ni desgaste sin causa`, g4.t >= 20 && g4.coches >= 20 && !g4.bad.length && g4.pen === 0 && g4.desgaste < .15, g4);
  }
  await ctx.close();
}
ok('Sin errores de página', !errs.length, errs.slice(0, 4));
console.log(`\nSistemas de carrera: ${pass} OK, ${fail} fallos`);
await browser.close(); server.close(); process.exit(fail ? 1 : 0);
