// Banco de pruebas de dirección: mide la autoridad de giro y la conducción en lazo cerrado por tipo de curva
// (horquillas lentas, curvas medias, curvas rápidas y eses) comparando entradas de jugador:
//   - 'digital'  : izquierda/derecha todo-nada (teclado o zonas táctiles antiguas), con reacción humana y pulsos
//   - 'analog'   : entrada proporcional de mando (con la curva ^1.32 de la física)
//   - 'touch'    : entrada proporcional lineal (volante táctil analógico, input.linear)
// El conductor modelo es una aproximación: sirve para comparar entradas entre sí, no para medir el ritmo humano.
// Uso: node scripts/verify-steering.mjs [--tracks 0,1,4] [--json out.json]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { startServer } from '../server.mjs';

const argv = process.argv.slice(2);
const argOf = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const trackIds = argOf('--tracks', '0,1,2,4').split(',').map(Number);
const jsonOut = argOf('--json', null);

const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];

function inPage(cfg) {
  const g = window.__game, r = g.race, t = r.track, p = r.player.phys, N = t.N, ds = t.ds;
  const FIX = 1 / 120;
  // ---- clasificación de curvas a partir de la curvatura del trazado ----
  const corners = [];
  let i0 = -1;
  for (let i = 0; i <= N; i++) {
    const k = Math.abs(t.curv[i % N]);
    if (k > 0.006 && i0 < 0) i0 = i;
    else if ((k <= 0.006 || i === N) && i0 >= 0) {
      let kmax = 0, sgn = 0, imax = i0;
      for (let j = i0; j < i; j++) { const kk = Math.abs(t.curv[j % N]); if (kk > kmax) { kmax = kk; sgn = Math.sign(t.curv[j % N]); imax = j; } }
      if ((i - i0) * ds > 8) corners.push({ a: i0, b: i, apex: imax % N, r: 1 / kmax, sgn });
      i0 = -1;
    }
  }
  for (let c = 0; c < corners.length; c++) {
    const C = corners[c], nx = corners[(c + 1) % corners.length], pv = corners[(c - 1 + corners.length) % corners.length];
    const gapN = ((nx.a - C.b) % N + N) % N, gapP = ((C.a - pv.b) % N + N) % N;
    const s = (nx.sgn !== C.sgn && gapN * ds < 45) || (pv.sgn !== C.sgn && gapP * ds < 45);
    C.type = s ? 'ese' : C.r < 45 ? 'horquilla' : C.r < 140 ? 'media' : 'rapida';
  }
  const cornerAt = new Int16Array(N).fill(-1);
  corners.forEach((C, ci) => { for (let j = C.a - 6; j < C.b + 6; j++) cornerAt[((j % N) + N) % N] = ci; });

  // ---- 1) autoridad en régimen estacionario (superficie forzada a asfalto) ----
  const origSurf = p._evalSurfaceAt;
  const authority = [];
  if (cfg.authority) {
    const keep = { c: p.collideWalls, w: p.wallAssist, l: p.checkTrackLimits };
    p._evalSurfaceAt = function () { return { surface: 'asfalto', onKerb: false, grip: 1, rollRes: 0, surfDrag: 0 }; };
    p.collideWalls = p.wallAssist = p.checkTrackLimits = function () { };
    for (const vs of [15, 25, 40, 60, 80]) {
      for (const sIn of [1, 0.6, 0.3]) {
        p.placeOnGrid(t.grid[0]); p.v = vs;
        let ay = 0, yr = 0, n = 0, tRise = -1;
        for (let k = 0; k < 360; k++) {
          const thr = p.v < vs ? Math.min(1, (vs - p.v) * .5 + .25) : 0.18;
          p.step(FIX, { throttle: thr, brake: 0, steer: sIn, tc: true, abs: true }, 10 + k * FIX, []);
          if (tRise < 0 && Math.abs(p.yawRate) * Math.max(p.v, 1) > 0.63 * 9.81 * 1.0 * Math.min(1, sIn * 2)) tRise = k * FIX;
          if (k > 240) { ay += Math.abs(p.ayF); yr += Math.abs(p.yawRate); n++; }
        }
        const lim = p.maxLatAcc(vs);
        authority.push({ v: vs, sIn, ayG: +(ay / n / 9.81).toFixed(2), limG: +(lim / 9.81).toFixed(2), use: +((ay / n) / lim).toFixed(2), radius: +((p.v / (yr / n))).toFixed(1), steerDeg: +(p.steer * 57.3).toFixed(1), rangeDeg: +(p.steerRange(vs) * 57.3).toFixed(1), fSlip: +p.frontSlip.toFixed(2), rSlip: +p.rearSlip.toFixed(2) });
      }
    }
    // respuesta a un escalón todo-nada (tiempo hasta 90 % de volante y 63 % de la aceleración lateral final)
    for (const vs of [20, 45, 75]) {
      p.placeOnGrid(t.grid[0]); p.v = vs;
      let t90 = -1, t63 = -1; const ays = [];
      for (let k = 0; k < 240; k++) {
        p.step(FIX, { throttle: p.v < vs ? .6 : .2, brake: 0, steer: 1, tc: true, abs: true }, 30 + k * FIX, []);
        if (t90 < 0 && p.steerInput >= .9) t90 = k * FIX; ays.push(Math.abs(p.ayF));
      }
      const fin = ays[ays.length - 1];
      t63 = ays.findIndex(a => a >= .63 * fin) * FIX;
      authority.push({ resp: true, v: vs, t90: +t90.toFixed(3), t63: +t63.toFixed(3) });
    }
    p._evalSurfaceAt = origSurf; p.collideWalls = keep.c; p.wallAssist = keep.w; p.checkTrackLimits = keep.l;
  }

  // ---- 2) conducción en lazo cerrado sobre la pista real ----
  function drive(mode, pace) {
    p.placeOnGrid(t.grid[0]);
    p.v = 30;
    const delayN = Math.max(1, Math.round((cfg.delay ?? 0.11) / FIX)); // reacción humana ≈ 110 ms
    const hist = new Array(delayN).fill(0);
    let dig = 0, time = 0, offT = 0, maxOut = 0, sat = 0, steps = 0, wallHits = 0;
    const per = corners.map(() => ({ off: 0, maxOut: 0, minV: 999, tgtV: 999 }));
    const startProg = p.progress, lapN = N;
    while (p.progress - startProg < lapN && time < 260) {
      const v = Math.max(p.v, 1), i = p.index;
      // conductor modelo: anticipación de curvatura del trazado + corrección de rumbo y posición lateral
      const Lh = Math.max(10, v * 0.55), kk = Math.max(1, Math.round(Lh * 0.5 / ds));
      let kff = 0; for (let j = 0; j <= kk; j++) kff += t.curv[(i + j) % N]; kff /= (kk + 1);
      const tg = t.tan[i];
      let rel = p.heading - Math.atan2(tg.x, tg.z); while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
      const kap = kff + 1.6 * rel / Lh - 1.0 * p.lat / (Lh * Lh);
      const need = p.steerForCurv(kap);
      const cmdRaw = need / Math.max(1e-3, p.steerRange(p.v));
      hist.push(cmdRaw); const cmd = hist.shift();
      if (Math.abs(cmdRaw) > 1.0) sat++;
      if (cfg.debug && steps % 600 === 0) dbg.push([+p.v.toFixed(1), +kap.toFixed(4), +(need * 57.3).toFixed(2), +(p.steerRange(p.v) * 57.3).toFixed(2), +cmdRaw.toFixed(2), +p.lat.toFixed(1)]);
      let steer;
      if (mode === 'analog' || mode === 'touch') steer = Math.max(-1, Math.min(1, cmd));
      else { // todo-nada con histéresis (pulsos del pulgar)
        const a = Math.abs(cmd);
        if (dig === 0 && a > 0.38) dig = Math.sign(cmd);
        else if (dig !== 0 && (a < 0.16 || Math.sign(cmd) !== dig)) dig = 0;
        steer = dig;
      }
      // control de velocidad: mismo criterio de anticipación que la ayuda de frenada
      let vt = Infinity;
      for (let k = 0; k < 60; k += 2) vt = Math.min(vt, t.speed[(i + k) % N] * pace + k * ds * 0.09);
      const thr = p.v < vt - 1.5 ? 1 : p.v < vt ? 0.4 : 0;
      const brk = p.v > vt + 1 ? Math.min(1, (p.v - vt) / 7) : 0;
      p.step(FIX, { throttle: thr, brake: brk, steer, linear: mode === 'touch', tc: true, abs: true }, 20 + time, []);
      time += FIX; steps++;
      const out = Math.max(0, Math.abs(p.lat) - t.half);
      if (out > 0.6) offT += FIX;
      if (out > maxOut) maxOut = out;
      if (p.surface === 'hierba' || p.surface === 'grava') wallHits += 0;
      const ci = cornerAt[p.index];
      if (ci >= 0) { const P = per[ci]; if (out > 0.6) P.off += FIX; P.maxOut = Math.max(P.maxOut, out); P.minV = Math.min(P.minV, p.v); P.tgtV = Math.min(P.tgtV, t.speed[p.index] * pace); }
    }
    const byType = {};
    corners.forEach((C, ci) => {
      const B = byType[C.type] || (byType[C.type] = { n: 0, offN: 0, offT: 0, maxOut: 0, vRatio: 0 });
      B.n++; if (per[ci].off > 0.05) B.offN++; B.offT += per[ci].off; B.maxOut = Math.max(B.maxOut, per[ci].maxOut);
      B.vRatio += per[ci].minV / Math.max(1, per[ci].tgtV);
    });
    for (const k in byType) { const B = byType[k]; B.offT = +B.offT.toFixed(2); B.maxOut = +B.maxOut.toFixed(1); B.vRatio = +(B.vRatio / B.n).toFixed(2); }
    return { mode, pace, lap: +time.toFixed(2), completed: p.progress - startProg >= lapN, offT: +offT.toFixed(2), maxOut: +maxOut.toFixed(1), satPct: +(100 * sat / steps).toFixed(1), byType };
  }
  const dbg = [];
  const runs = [];
  for (const pace of cfg.paces) for (const mode of ['digital', 'analog', 'touch']) runs.push(drive(mode, pace));
  const counts = {}; corners.forEach(C => counts[C.type] = (counts[C.type] || 0) + 1);
  return { dbg, track: t.def ? (t.def.nombre || t.def.id) : '?', corners: counts, authority, runs };
}

try {
  for (const id of trackIds) {
    const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
    await ctx.route('**/*', rt => ['127.0.0.1', 'localhost'].includes(new URL(rt.request().url()).hostname) ? rt.continue() : rt.abort());
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?auto=race&q=baja&track=${id}&team=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game && window.__game.race && window.__game.race.phase, null, { timeout: 120000, polling: 250 });
    const res = await page.evaluate(inPage, { authority: id === trackIds[0] && !argv.includes('--noauth'), paces: (argOf("--paces","0.9,1.0")).split(",").map(Number), delay: +argOf("--delay","0.11"), debug: argv.includes('--debug') });
    results.push(res);
    console.log(`\n=== ${res.track} · curvas ${JSON.stringify(res.corners)}`);
    if (res.authority.length) {
      console.log('autoridad (asfalto forzado): v m/s | entrada | ay g / límite g | uso | radio m | rueda° / rango° | slip F/R');
      for (const a of res.authority) if (a.resp) console.log(`  respuesta escalón @${a.v} m/s: volante 90% ${a.t90}s · ay 63% ${a.t63}s`); else console.log(`  ${a.v} | ${a.sIn} | ${a.ayG}/${a.limG} | ${a.use} | ${a.radius} | ${a.steerDeg}/${a.rangeDeg} | ${a.fSlip}/${a.rSlip}`);
    }
    if (res.dbg.length) console.log('dbg v,kap,need°,range°,cmd,lat', JSON.stringify(res.dbg.slice(0, 30)));
    for (const run of res.runs) {
      console.log(`  ${run.mode.padEnd(7)} ritmo ${run.pace}: vuelta ${run.lap}s ${run.completed ? '' : '(INCOMPLETA)'} fuera ${run.offT}s máx ${run.maxOut}m · demanda>rango ${run.satPct}%`);
      for (const [k, B] of Object.entries(run.byType)) console.log(`      ${k.padEnd(9)} n=${B.n} salidas=${B.offN} t.fuera=${B.offT}s máx=${B.maxOut}m vmin/obj=${B.vRatio}`);
    }
    await ctx.close();
  }
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify(results, null, 1));
} finally {
  await browser.close();
  server.close();
}
