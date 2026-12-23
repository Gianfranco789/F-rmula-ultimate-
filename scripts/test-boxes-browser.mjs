// Boxes en todos los circuitos: entra, para derecho delante de su garaje, la cuadrilla trabaja, sale por el carril y se incorpora a la
// pista sin tocar ningún muro. Uso: node scripts/test-boxes-browser.mjs [desde] [hasta]
import { chromium } from 'playwright'; import { startServer } from '../server.mjs';
const [a = 0, z = 99] = process.argv.slice(2).map(Number), srv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0;
const ok = (n, c, d) => { if (!c) bad++; console.log(`${c ? 'OK ' : 'MAL'} ${n}${c ? '' : ' ' + JSON.stringify(d)}`); };
for (let k = a, n = 99; k <= Math.min(z, n - 1); k++) {
  const pg = await b.newPage({ viewport: { width: 480, height: 270 } }), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html?auto=race&nointro=1&dynres=0&track=${k}&team=${k % 11}&q=baja`); await pg.waitForFunction(() => window.__game?.race, null, { timeout: 90000 });
  const R = await pg.evaluate(async () => {
    window.__freeze = true; const g = window.__game, r = g.race, p = r.player.phys, t = r.track; if (!t.pit) return { sin: r.def.id, total: (await import('./js/tracks.js')).TRACKS.length };
    r.phase = 'race'; r.time = 20; const i = (t.pit.inI - Math.round(60 / t.ds) + t.N) % t.N, sg = Math.sign(t.pit.lat); r.player.ai = null; for (const c of r.cars) if (c !== r.player) { c.garage = true; c.model.root.visible = false; }
    p.lat = sg * 2; p.index = i; p.pos.copy(t.pts[i]).addScaledVector(t.side[i], p.lat); p.heading = Math.atan2(t.tan[i].x, t.tan[i].z); p.v = Math.min(34, t.speed[i] * .9); p.lap = 2; p.progress = t.N + i; p.damage.fw = 0; r.pitRequest = 'duro';
    const o = { id: r.def.id, muro: 0, total: (await import('./js/tracks.js')).TRACKS.length, cuadrilla: 0, fueraRuedas: 0 }; let prev = null, n = 0, fin = 0; const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    while (n++ < 60 * 90 && fin < 60 * 3) { g.sim(1 / 60, 1 / 60); const w = p.lat > 0 ? t.wallR[p.index] : t.wallL[p.index], C = p.pitCtl; if (C) { const x = Math.abs(p.lat), pl = Math.abs(t.pit.wallLat), dentro = ((p.index - t.pit.wallI0 + t.N) % t.N) < ((t.pit.wallI1 - t.pit.wallI0 + t.N) % t.N);
        if (dentro && x < pl + .95) { o.muro++; o.donde ||= [C.phase, +x.toFixed(1), +w.toFixed(1), +pl.toFixed(1), Math.round(((p.index - t.pit.inI + t.N) % t.N) * t.ds)]; }
        if (C.phase === 'parado') { o.lat = +(Math.abs(p.lat) - Math.abs(t.pit.boxLat)).toFixed(2); o.giro = +wrap(p.heading - Math.atan2(t.tan[p.index].x, t.tan[p.index].z)).toFixed(3); if (r.pitCrew?.car === r.player && r.pitCrew.group.visible) o.cuadrilla++; if (r.player.model.wheels.every(w => w.off)) o.fueraRuedas++; o.T = +C.stopFor.toFixed(2); } }
      if (prev === 'salida' && !C) { o.sale = { lat: +(Math.abs(p.lat) - t.half).toFixed(2), v: Math.round(p.v * 3.6), giro: +wrap(p.heading - Math.atan2(t.tan[p.index].x, t.tan[p.index].z)).toFixed(3), curva: +t.curv[p.index].toFixed(4), tras: Math.round(((p.index - t.pit.outI + t.N) % t.N) * t.ds) }; o.vel = Math.round(t.speed[p.index] * 3.6); } if (o.sale) { fin++; if (p.wallContact > 0) o.golpe = 1; } prev = C?.phase; }
    o.paradas = p.stops; o.goma = p.tyre.compound; o.ruedas = r.player.model.wheels.every(w => !w.off); return o; });
  n = R.total; if (R.sin) { console.log('--', R.sin, 'sin boxes'); await pg.close(); continue; }
  console.log(JSON.stringify(R)); ok(`${R.id}: para derecho en su plaza`, Math.abs(R.lat) < .35 && Math.abs(R.giro) < .05, R); ok(`${R.id}: cuadrilla presente y ruedas cambiadas`, R.cuadrilla > 60 && R.fueraRuedas > 10 && R.ruedas && R.goma === 'duro' && R.paradas === 1, R);
  ok(`${R.id}: sale por el carril y se incorpora dentro de la pista`, R.sale && R.sale.lat < -.5 && Math.abs(R.sale.giro) < .12 && !R.muro, R); ok(`${R.id}: sin errores`, !errs.length, errs); await pg.close();
}
console.log(bad ? `FALLOS ${bad}` : 'TODO OK'); await b.close(); process.exit(bad ? 1 : 0);
