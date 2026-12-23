// Diagnóstico: un coche IA solo en pista para varios niveles de pericia (tiempos, salidas de pista, muros).
// uso: node diag-fisica.js [pistas=0,1,2,3] [skills=.84,.9,.95,1] [equipo=0]
const { chromium } = require('playwright');
(async () => {
  const [,, trk = '0,1,2,3', sks = '.84,.9,.95,1', team = '0'] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const ti of trk.split(',').map(Number)) {
    const p = await b.newPage({ viewport: { width: 320, height: 180 } });
    p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
    await p.goto(`http://localhost:8765/index.html?auto=race&autopilot=1&track=${ti}&q=baja`);
    await p.waitForFunction(() => window.__game && window.__game.race && window.__game.race.player && window.__game.race.player.ai, null, { timeout: 60000 });
    const res = await p.evaluate(([sks, team]) => {
      const r = window.__game.race, t = r.track;
      const CP = r.player.phys.constructor, AI = r.player.ai.constructor;
      const out = [];
      for (const sk of sks) {
        const car = new CP(t, r.cars[team].team, {});
        car.placeOnGrid(t.grid[0]);
        const ai = new AI(car, sk, 3);
        const dt = 1 / 120; let time = 0;
        let off = 0, walls = 0, maxErr = 0, vmax = 0, spin = 0; const offAt = {};
        while (car.lapTimes.length < 3 && time < 400) {
          const inp = ai.control(dt, [car], time, 1);
          car.step(dt, inp, time, [car]);
          if (Math.abs(car.slipAngle) > .3 && car.v > 8) { spin += dt; const k = 'S' + Math.round(car.index / t.N * 100); offAt[k] = (offAt[k] || 0) + dt; }
          for (const e of car.events) if (e.type === 'muro') { walls++; offAt['W' + Math.round(car.index / t.N * 100)] = (offAt['W' + Math.round(car.index / t.N * 100)] || 0) + 1; }
          car.events.length = 0;
          if (car.surface !== 'asfalto' && car.surface !== 'piano') { off += dt; const k = Math.round(car.index / t.N * 100); offAt[k] = (offAt[k] || 0) + dt; }
          maxErr = Math.max(maxErr, Math.abs(car.lat - t.line[car.index]));
          vmax = Math.max(vmax, car.v);
          time += dt;
        }
        const o = Object.entries(offAt).filter(([k, v]) => v > .2 || k[0] === 'W' || k[0] === 'S').map(([k, v]) => k + ':' + (+v).toFixed(1)).join(' ');
        out.push({ sk, lim: car.trackLimits, spin: +spin.toFixed(1), laps: car.lapTimes.map(x => x.toFixed(2)).join(' / '), off: +off.toFixed(1), walls, maxErr: +maxErr.toFixed(1), vmax: Math.round(vmax * 3.6), where: o });
      }
      return { name: r.def.nombre, half: t.half, out };
    }, [sks.split(',').map(Number), +team]);
    console.log(`\n=== ${ti} ${res.name} (semiancho ${res.half})`);
    console.table(res.out);
    await p.close();
  }
  await b.close();
})();
