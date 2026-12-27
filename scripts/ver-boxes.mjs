// Parada en boxes del jugador, fotograma a fotograma: node scripts/ver-boxes.mjs carpeta [pista] [calidad] [w] [h] [cam] [instantes,…]
// instantes: e<m> = m antes de la plaza · p<0-1> = fracción de la parada · s<m> = m después de salir. Avisa de cualquier error de consola.
import { chromium } from 'playwright'; import fs from 'node:fs'; import { startServer } from '../server.mjs';
const [out, trk = '0', q = 'media', w = '1280', h = '720', cam = '0', L = 'e45,e14,p.03,p.12,p.27,p.42,p.58,p.75,p.97,s4,s30,s170'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const srv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await b.newPage({ viewport: { width: +w, height: +h } });
pg.on('pageerror', e => console.log('ERROR', e.message)); pg.on('console', m => /error|warn/i.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(m.type(), m.text().slice(0, 200)));
await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html?auto=race&nointro=1&dynres=0&track=${trk}&team=${process.env.EQ || 1}&q=${q}`); await pg.waitForFunction(() => window.__game?.race?.phase === 'race' || window.__game?.race?.phase === 'intro', null, { timeout: 90000 });
if (process.env.F2) await pg.evaluate(async () => { const W = await import('./js/modes/world.js');   // F2=1: la parada con autos de Fórmula 2
  const entries = W.F2_TEAMS.slice(0, 3).flatMap((t, i) => [0, 1].map(k => ({ driverId: 'd' + i + k, team: { ...t, cat: 'F2', abrev: 'P' + i + k, piloto: 'Piloto ' + i + k }, skill: .9, isPlayer: !i && !k })));
  await window.__game.startRace({ event: { trackIdx: 0, title: 'F2', entries, grid: entries.map(e => e.driverId), laps: 8, session: { kind: 'sprint' }, sim: { weather: 'seco' } } }); });
const r0 = await pg.evaluate(({ cam }) => { const g = window.__game, r = g.race; window.__freeze = true; r.phase = 'race'; r.time = 20; r.cam = cam; const p = r.player.phys, t = r.track, i = (t.pit.inI - Math.round(60 / t.ds) + t.N) % t.N;
  p.index = i; p.pos.copy(t.pts[i]); p.heading = Math.atan2(t.tan[i].x, t.tan[i].z); p.v = 34; p.lat = Math.sign(t.pit.lat) * 2; p.pos.addScaledVector(t.side[i], p.lat); p.lap = 2; p.progress = t.N + i; r.pitRequest = 'duro'; r.player.ai = null; for (const c of r.cars) if (c !== r.player) { c.garage = true; c.model.root.visible = false; } return { cuadrilla: !!r.pitCrew, pit: { in: t.pit.inI, out: t.pit.outI } }; }, { cam: +cam });
console.log(JSON.stringify(r0));
for (const k of L.split(',')) {
  const st = await pg.evaluate(async k => { const g = window.__game, r = g.race, p = r.player.phys, t = r.track, v = +k.slice(1); let n = 0; const d = () => ((((t.pit.boxI[p.pitCtl?.slot ?? 0] - p.index) % t.N) + t.N * 1.5) % t.N - t.N / 2 - p.frac) * t.ds;
    const ok = () => k[0] === 'e' ? p.pitCtl && d() <= v : k[0] === 'p' ? p.pitCtl?.phase === 'parado' && p.pitCtl.stopped / p.pitCtl.stopFor >= v || p.pitCtl?.phase === 'salida' : (p.pitCtl?.phase === 'salida' || p.stops) && d() <= -v;
    while (!ok() && n++ < 4000) g.sim(1 / 60, 1 / 60); await new Promise(q => requestAnimationFrame(() => requestAnimationFrame(q))); return { k, fase: p.pitCtl?.phase || 'pista', v: +(p.v * 3.6).toFixed(0), lat: +p.lat.toFixed(2), half: +t.half.toFixed(1), d: +d().toFixed(1), hop: +p.hop.toFixed(3), goma: p.tyre.compound, T: p.pitCtl?.stopFor?.toFixed(2) }; }, k);
  console.log(JSON.stringify(st)); await pg.screenshot({ path: `${out}/${k}.jpg`, type: 'jpeg', quality: 85 });
}
await b.close(); process.exit(0);
