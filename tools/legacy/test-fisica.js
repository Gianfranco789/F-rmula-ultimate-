// Banco de pruebas de física/IA (ronda 2): corre carreras completas con piloto automático en TODOS los circuitos
// (lee TRACKS.length en la página) y mide atascos, salidas de pista, límites de pista/penalizaciones, tiempos de
// vuelta, uso del modo adelantamiento, adelantamientos, diferencias y coste de CPU de física+IA.
// uso: node test-fisica.js [pistas=all|0,1,..] [dificultad=1] [skillJugador=.97] [vueltas=3] [detalle=1]
// Las pericias de la IA se fuerzan a los rangos de ronda 2 (Novato .86-.92, Profesional .93-.975, Leyenda .97-1).
const { chromium } = require('playwright');
const RANGES = [[.86, .92], [.93, .975], [.97, 1.0]];
(async () => {
  const [,, trk = 'all', diff = '1', pskill = '.97', laps = '3', detail = '1'] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let tracks;
  if (trk === 'all') {
    const p = await b.newPage();
    await p.goto('http://localhost:8765/index.html?screen=menu');
    const n = await p.evaluate(async () => (await import('/js/tracks.js')).TRACKS.length);
    tracks = [...Array(n).keys()];
    await p.close();
  } else tracks = trk.split(',').map(Number);
  const summary = [];
  for (const ti of tracks) {
    const p = await b.newPage({ viewport: { width: 320, height: 180 } });
    const errs = [];
    p.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
    p.on('console', m => { if (m.type() === 'error') errs.push('ERR ' + m.text()); });
    await p.addInitScript(([d, l]) => { localStorage.setItem('apexgp.diff', d); localStorage.setItem('apexgp.laps', l); }, [diff, laps]);
    await p.goto(`http://localhost:8765/index.html?auto=race&autopilot=1&track=${ti}&q=baja`);
    try { await p.waitForFunction(() => window.__game && window.__game.race && window.__game.race.player && window.__game.race.player.ai, null, { timeout: 90000 }); }
    catch (e) { console.log(`Pista ${ti}: no arrancó la carrera`, errs.join('\n')); summary.push({ pista: ti, fase: 'ERROR' }); await p.close(); continue; }
    const res = await p.evaluate(async ([pskill, range]) => {
      const G = window.__game, r = G.race;
      const AI = r.player.ai.constructor;
      // pericias de ronda 2 (mismo reparto que main.js: el primero de la parrilla es el más rápido)
      const n = r.cars.length;
      r.cars.forEach((c, k) => { if (!c.isPlayer && c.ai) c.ai = new AI(c.phys, range[1] - (k / n) * (range[1] - range[0]), k); });
      r.player.ai = new AI(r.player.phys, pskill, 0);
      const proto = r.cars[0].phys.constructor.prototype;
      const N = r.track.N;
      const M = new Map();
      for (const c of r.cars) M.set(c.phys, { name: c.team.abrev + (c.isPlayer ? '*' : ''), skill: c.ai ? +c.ai.skill.toFixed(3) : 0, walls: 0, bigWalls: 0, contacts: 0, slowT: 0, stuck: 0, maxStuck: 0, vmax: 0, offT: 0, offs: 0, wasOff: false, nan: 0, kerbT: 0, otN: 0, otT: 0, spinT: 0 });
      const orig = proto.step;
      const limAt = {};
      let physT = 0, physN = 0, aiT = 0;
      const ctl = AI.prototype.control;
      AI.prototype.control = function (...a) { const t0 = performance.now(); const o = ctl.apply(this, a); aiT += performance.now() - t0; return o; };
      proto.step = function (dt, input, time, others) {
        for (const e of this.events) if (e.type === 'contacto' && !e._c) { e._c = 1; const m = M.get(this); if (m) { if (time < 12) m.c0 = (m.c0 || 0) + 1; else { m.contacts++; if (e.strength > 6) m.bigC = (m.bigC || 0) + 1; } } }
        const n0 = this.events.length;
        const t0 = performance.now();
        orig.call(this, dt, input, time, others);
        physT += performance.now() - t0; physN++;
        const m = M.get(this); if (!m) return;
        for (let i = n0; i < this.events.length; i++) {
          const e = this.events[i];
          if (e.type === 'muro') { m.walls++; if (e.strength > 10) m.bigWalls++; }
          if (e.type === 'adelantamientoModo') m.otN++;
          if (e.type === 'limites') { const k = Math.round(((this.index - r.track.startIndex + N) % N) / N * 100); limAt[k] = (limAt[k] || 0) + 1; }
        }
        if (!isFinite(this.pos.x) || !isFinite(this.v) || !isFinite(this.heading)) m.nan++;
        if (r.phase !== 'race' && r.phase !== 'finish') return;
        if (this.finished || time < 1) { m.slowT = 0; return; }
        m.vmax = Math.max(m.vmax, this.v);
        const off = this.surface !== 'asfalto' && this.surface !== 'piano';
        if (off) { m.offT += dt; if (!m.wasOff) m.offs++; }
        m.wasOff = off;
        if (this.onKerb) m.kerbT += dt;
        if (this.overtakeActive) m.otT += dt;
        if (Math.abs(this.slipAngle || 0) > .35 && this.v > 8) m.spinT += dt;
        if (this.v < 5) { m.slowT += dt; if (m.slowT > 3 && m.slowT - dt <= 3) m.stuck++; m.maxStuck = Math.max(m.maxStuck, m.slowT); } else m.slowT = 0;
      };
      const lapSpread = [];
      let lastLeadLap = 0;
      let t = 0, overtakes = 0, prevRank = null;
      while (t < 1200) {
        G.sim(.5);
        t += .5;
        if (r.phase === 'race' && r.time > 2) {
          const ord = [...r.cars].sort((a, b) => (b.phys.progress + b.phys.frac) - (a.phys.progress + a.phys.frac));
          const rank = new Map(ord.map((c, i) => [c, i]));
          if (prevRank) for (const c of r.cars) { const d = prevRank.get(c) - rank.get(c); if (d > 0) { overtakes += d; M.get(c.phys).gained = (M.get(c.phys).gained || 0) + d; } }
          prevRank = rank;
        }
        const leader = Math.max(...r.cars.map(c => c.phys.progress));
        const leadLap = Math.floor(leader / N);
        if (leadLap > lastLeadLap && r.phase === 'race') {
          lastLeadLap = leadLap;
          const last = Math.min(...r.cars.map(c => c.phys.progress));
          lapSpread.push(+((leader - last) * r.track.ds / 60).toFixed(1));
        }
        if (r.phase === 'done') break;
        if (t % 20 === 0) await new Promise(res => setTimeout(res, 0));
      }
      proto.step = orig; AI.prototype.control = ctl;
      // tiempo final con penalizaciones
      const total = c => c.phys.finishTime + (c.phys.penalty || 0);
      const sorted = [...r.cars].sort((a, b) => total(a) - total(b));
      const lead = total(sorted[0]);
      const cars = sorted.map((c, i) => {
        const m = M.get(c.phys);
        return { P: i + 1, n: m.name, sk: m.skill, grid: r.cars.indexOf(c) + 1, gan: m.gained || 0, gap: +(total(c) - lead).toFixed(2), pen: c.phys.penalty || 0, lim: c.phys.trackLimits || 0, est: !!c.phys.estimated, best: +c.phys.bestLap.toFixed(2), laps: c.phys.lapTimes.map(x => +x.toFixed(1)).join('/'), kmh: Math.round(m.vmax * 3.6), walls: m.walls, bigW: m.bigWalls, c0: m.c0 || 0, cont: m.contacts, bigC: m.bigC || 0, stuck: m.stuck, maxSlow: +m.maxStuck.toFixed(1), offs: m.offs, offT: +m.offT.toFixed(1), spin: +m.spinT.toFixed(1), otN: m.otN, otT: +m.otT.toFixed(0), nan: m.nan };
      });
      // banco de CPU: 10 coches (IA + física + colisiones) durante 1200 pasos de 1/120 s, con tráfico real
      const { resolveCarCollisions } = await import('/js/physics.js');
      const phys = r.cars.map(c => c.phys);
      for (const c of r.cars) { c.phys.finished = false; if (!c.ai) c.ai = new AI(c.phys, .95, 9); }
      const tb0 = performance.now();
      for (let it = 0; it < 1200; it++) {
        for (const c of r.cars) { const inp = c.ai.control(1 / 120, phys, 300 + it / 120, 1); c.phys.step(1 / 120, inp, 300 + it / 120, phys); c.phys.events.length = 0; }
        resolveCarCollisions(phys);
      }
      const benchMsPerFrame = +((performance.now() - tb0) / 1200 * 2).toFixed(3);   // 2 pasos por fotograma a 60 fps
      const limTop = Object.entries(limAt).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => k + '%:' + v).join(' ');
      return { benchMsPerFrame, limTop, overtakes, phase: r.phase, simT: t, raceT: +r.time.toFixed(1), track: r.def.nombre, len: Math.round(r.track.length), lapSpread, cars, usPerCarStep: +(physT / physN * 1000).toFixed(1), aiUsPerCall: +(aiT / physN * 1000).toFixed(1) };
    }, [+pskill, RANGES[+diff]]);
    if (detail === '1') {
      console.log(`\n=== Pista ${ti}: ${res.track} (${res.len} m) fase=${res.phase} t=${res.raceT}s adelantamientos=${res.overtakes} física ${res.usPerCarStep} µs/coche·paso, IA ${res.aiUsPerCall} µs, banco ${res.benchMsPerFrame} ms/fotograma (10 coches, 2 pasos)  separación (s aprox): ${res.lapSpread.join(', ')}  límites en: ${res.limTop}`);
      console.table(res.cars);
    }
    const tot = res.cars.reduce((a, c) => { for (const k of ['walls', 'bigW', 'stuck', 'cont', 'bigC', 'nan', 'lim', 'offs', 'otN', 'spin']) a[k] = +((a[k] || 0) + c[k]).toFixed(1); return a; }, {});
    const player = res.cars.find(c => c.n.endsWith('*'));
    const bests = res.cars.map(c => c.best).filter(isFinite);
    summary.push({ pista: ti, nombre: res.track.slice(0, 22), fase: res.phase, adel: res.overtakes, ...tot, jugP: player.P, gapUlt: res.cars[res.cars.length - 1].gap, mejor: Math.min(...bests), kmh: Math.max(...res.cars.map(c => c.kmh)), limAt: res.limTop, msFrame: res.benchMsPerFrame, err: errs.length });
    if (errs.length) console.log(errs.slice(0, 10).join('\n'));
    await p.close();
  }
  console.log(`\n=== RESUMEN (dificultad ${diff}, jugador skill ${pskill}, ${laps} vueltas)`);
  console.table(summary);
  await b.close();
})();
