// FORMULA ULTIMATE — Meteorología de carrera (pura y determinista por semilla).
// race.weather = { mode, rain 0..1, wet 0..1 (agua en pista), dryLine 0..1, trackT °C, ... } + step(dt).
//  seco/nublado: pista seca · lluvia: chubasco sostenido que varía · variable: fases de lluvia y secado que evolucionan.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rng = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const WEATHER_MODES = ['seco', 'nublado', 'lluvia', 'variable'];
export const WEATHER_LABEL = { seco: 'Seco', nublado: 'Nublado', lluvia: 'Lluvia', variable: 'Variable' };

// opts: { mode, duration (s previstos de sesión), hora, start: agua inicial opcional }
export function createWeather(opts = {}, seed = 1) {
  const mode = WEATHER_MODES.includes(opts.mode) ? opts.mode : 'seco';
  const R = rng((seed * 2654435761) >>> 0 || 1);
  const dur = clamp(opts.duration || 300, 120, 7200);
  const night = opts.hora === 'noche', dusk = opts.hora === 'atardecer' || opts.hora === 'crepusculo';
  const baseT = (night ? 27 : dusk ? 32 : 40) - (mode === 'nublado' ? 8 : mode === 'seco' ? 0 : 13);
  // guion de intensidades: puntos [segundo, lluvia]; el tramo intermedio se interpola
  const plan = [];
  if (mode === 'lluvia') {
    const base = .45 + R() * .3;
    for (let t = 0, k = 0; t < dur * 3; t += dur * (.18 + R() * .16), k++) plan.push([t, clamp(base + (R() - .5) * .5, .22, 1)]);
  } else if (mode === 'variable') {
    // empieza seco o húmedo y alterna: siempre hay al menos un cambio dentro de la carrera
    let wetNow = R() < .4, t = 0;
    plan.push([0, wetNow ? .4 + R() * .3 : 0]);
    while (t < dur * 3) {
      t += dur * (wetNow ? .22 + R() * .2 : .16 + R() * .22);
      plan.push([t, plan[plan.length - 1][1]]);
      wetNow = !wetNow; t += dur * (.04 + R() * .05);
      plan.push([t, wetNow ? .35 + R() * .6 : 0]);
    }
  }
  const at = (t) => {
    if (!plan.length) return 0;
    for (let i = plan.length - 1; i >= 0; i--) if (t >= plan[i][0]) {
      const a = plan[i], b = plan[i + 1];
      if (!b) return a[1];
      const u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u);
    }
    return plan[0][1];
  };
  // los tiempos de mojado/secado se comprimen en sesiones cortas para que el cambio se note dentro de la carrera
  const k = clamp(900 / dur, .8, 4);
  const w = {
    mode, seed, rain: at(0), wet: 0, dryLine: 0, trackT: baseT, airT: baseT * .62 + 4, t: 0, plan, duration: dur,
    wetAt0: 0,
    forecast(s) { return at(w.t + s); },
    step(dt, cars = 20) {
      w.t += dt;
      if (!plan.length) return w;
      const r = w.rain = at(w.t);
      // equilibrio de agua según la intensidad; la escorrentía seca hacia ese nivel, el sol y los coches terminan de secar
      const eq = r <= .02 ? 0 : clamp(.22 + r * .85, 0, 1);
      if (w.wet < eq) w.wet = Math.min(eq, w.wet + (r * .011 + .0015) * k * dt);
      else w.wet = Math.max(eq, w.wet - (.0032 + .0022 * Math.min(1, cars / 20)) * k * dt);
      // trazada seca: la abren las ruedas cuando deja de llover y la borra la lluvia
      const drying = r < .12 && w.wet > 0;
      w.dryLine = clamp(w.dryLine + (drying ? .010 * Math.min(1, cars / 12) * k : -(.01 + r * .05) * k) * dt, 0, 1);
      if (w.wet <= .001 && r <= .02) w.dryLine = 0;
      w.trackT = baseT - 7 * w.wet;
      return w;
    }
  };
  if (mode === 'lluvia') w.wet = clamp(.22 + w.rain * .85, 0, 1) * .9;
  else if (mode === 'variable' && w.rain > .1) w.wet = clamp(.22 + w.rain * .85, 0, 1) * .7;
  if (opts.start != null) w.wet = opts.start;
  w.wetAt0 = w.wet;
  return w;
}
// agua efectiva bajo un neumático: la trazada seca solo ayuda si se rueda sobre ella
export function waterAt(weather, offLine) {
  if (!weather || weather.wet <= 0) return 0;
  const near = clamp(1 - (Math.abs(offLine) - 1.3) / 1.4, 0, 1);
  return weather.wet * (1 - weather.dryLine * near * .92);
}
