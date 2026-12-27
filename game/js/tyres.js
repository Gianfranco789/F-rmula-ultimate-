// FORMULA ULTIMATE — Neumáticos: compuestos, ventana térmica, graneado, desgaste con «acantilado», planos por
// bloqueo, pinchazos y agarre sobre mojado (aquaplaning y trazada seca). Puro: sin THREE ni DOM.
// Contrato: phys.tyre = { compound, wear 0..1, temp °C, laps, w: [{ wear, temp, flat, grain, punct }×4] }.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// life: km hasta desgaste 1 a ritmo de carrera · opt/win: centro y semiancho de la ventana térmica (°C)
// tread: capacidad de evacuar agua (0 liso … 1 lluvia extrema)
export const COMPOUNDS = {
  blando: { id: 'blando', letra: 'B', color: '#E10A1E', grip: 1.014, life: 105, opt: 96, win: 14, tread: 0, dry: true, graining: 1.0 },
  medio: { id: 'medio', letra: 'M', color: '#FFD400', grip: 1.0, life: 165, opt: 103, win: 15, tread: 0, dry: true, graining: .6 },
  duro: { id: 'duro', letra: 'D', color: '#F3F2EE', grip: .987, life: 240, opt: 109, win: 16, tread: 0, dry: true, graining: .35 },
  intermedio: { id: 'intermedio', letra: 'I', color: '#2FA84F', grip: .925, life: 150, opt: 78, win: 20, tread: .55, dry: false, graining: 0 },
  lluvia: { id: 'lluvia', letra: 'L', color: '#2C6FD6', grip: .865, life: 190, opt: 66, win: 22, tread: 1, dry: false, graining: 0 }
};
export const DRY = ['blando', 'medio', 'duro'];
const DEF = COMPOUNDS.medio;

export function createTyre(compound = 'medio', temp = null) {
  const C = COMPOUNDS[compound] || DEF, T = temp ?? C.opt;
  return {
    compound: C.id, wear: 0, temp: T, laps: 0, km: 0, C,
    w: [0, 1, 2, 3].map(() => ({ wear: 0, temp: T, flat: 0, grain: 0, punct: false, grip: 1 }))
  };
}
// montar un juego nuevo sin crear objetos (parada en boxes)
export function fitTyre(ty, compound, temp = null) {
  const C = COMPOUNDS[compound] || DEF, T = temp ?? C.opt - 12;
  ty.compound = C.id; ty.C = C; ty.wear = 0; ty.temp = T; ty.laps = 0; ty.km = 0;
  for (const w of ty.w) { w.wear = 0; w.temp = T; w.flat = 0; w.grain = 0; w.punct = false; w.grip = 1; }
  return ty;
}

// pérdida de agarre por desgaste: casi lineal hasta 0,72 (≈ −4 %) y «acantilado» después (hasta −20 %)
export function wearGrip(w) { return w < .72 ? 1 - .055 * w : 1 - .0396 - .16 * ((w - .72) / .28) ** 1.4; }
// ventana térmica: meseta dentro de la ventana y caída suave fuera
export function tempGrip(C, T) {
  const d = Math.abs(T - C.opt) - C.win;
  return d <= 0 ? 1 : 1 - Math.min(.13, .13 * (d / 48) ** 1.25);
}
// agarre relativo por agua (0 seco … 1 pista encharcada) y dibujo del neumático
export function wetGrip(C, wet, v = 40) {
  if (wet <= .001) return 1;
  let k;
  if (C.tread < .1) k = 1 - .62 * Math.pow(wet, .95);                  // liso: se hunde con muy poca agua
  else if (C.tread < .8) k = 1.0 - .30 * Math.pow(wet, 1.25) + (wet < .3 ? .02 * wet / .3 : .02);
  else k = 1.0 - .15 * Math.pow(wet, 1.15) + .02 * Math.min(1, wet / .3);
  // aquaplaning: por encima de una velocidad crítica (más alta cuanto más dibujo y menos agua) el neumático flota
  if (wet > .25) {
    const vc = 38 + C.tread * 52 + (1 - wet) * 34;
    if (v > vc) k *= 1 - Math.min(.5, (v - vc) / 70 * (.35 + wet * .5));
  }
  return k;
}
export const compoundGrip = (id, wet, v = 45) => { const C = COMPOUNDS[id] || DEF; return C.grip * wetGrip(C, wet, v); };
// compuesto más rápido para el agua actual (con histéresis fuera: lo usa la estrategia de la IA)
export function bestCompound(wet, dryChoice = 'medio') {
  const s = compoundGrip(dryChoice, wet), i = compoundGrip('intermedio', wet), l = compoundGrip('lluvia', wet, 60);
  return s >= i && s >= l ? dryChoice : i >= l * .985 ? 'intermedio' : 'lluvia';
}

// multiplicador de desgaste según el ajuste y la distancia de la carrera
//  off = sin desgaste · x1 = kilometraje real · x3 = triple · real = proporcional a la duración: una carrera corta gasta
//  las gomas como un Gran Premio completo (hasta ×4, equivalente al 25 % de la distancia)
export function wearScale(mode, raceKm = 305) {
  if (mode === 'off') return 0;
  if (mode === 'x1') return 1;
  if (mode === 'real') return clamp(305 / Math.max(1, raceKm), 1, 4);
  return 3;
}

// Un paso de neumáticos. st: { v, wetAt(i)→agua bajo esa rueda, track °C, slipF, slipR, ayF, axF, scale, cap, soft }
// Devuelve la media de agarre del coche (referencia para la IA). Sin asignaciones.
export function stepTyres(phys, dt, st) {
  const ty = phys.tyre, C = ty.C, W = phys.wheels, v = Math.abs(phys.v);
  let sw = 0, sT = 0, sg = 0, mw = 0;
  const scale = st.scale, air = st.trackT;
  for (let i = 0; i < 4; i++) {
    const t = ty.w[i], w = W[i];
    const wet = w.wet || 0;
    const lat = Math.min(1.6, w.front ? phys.frontSlip : phys.rearSlip) || 0;
    const load = w.load / w.staticLoad;                       // 1 en parado, 2–5 con carga
    const use = lat * load;                                    // trabajo relativo de la goma
    const long = w.front ? phys.lockF * 1.6 : phys.wheelSpin * 1.1 + phys.throttle * .10;
    // energía de deslizamiento + flexión de la carcasa; refrigera el aire y, mucho más, el agua
    const heat = (use * (.30 + .62 * lat) + long * 2.2 + .16 * load) * Math.min(1, v / 30) * (C.dry ? 1 : 1.25);
    const cool = (t.temp - air) * (.0105 + v * .00032 + wet * .034 * (1 + v * .008));
    // la goma se autorregula: caliente se vuelve grasienta y roza (y se calienta) menos; fría, agarra peor y patina más
    const reg = clamp(1.05 - (t.temp - C.opt) / 60, .3, 1.5);
    t.temp = clamp(t.temp + (heat * 4.1 * reg - cool) * dt, air - 5, 190);
    // desgaste por km, ponderado por el trabajo de esa rueda, sobretemperatura, piso seco con goma de agua, patinazos y bloqueo
    if (scale > 0) {
      const over = Math.max(0, t.temp - C.opt - C.win) / 30;
      const under = Math.max(0, C.opt - C.win - t.temp) / 30;
      const dryPen = C.dry ? 1 : 1 + 5 * Math.max(0, .22 - wet) / .22 * C.tread;
      const rate = v / 1000 / C.life * scale * (.30 + .26 * use + .8 * over + long * 5) * dryPen * (C.dry && wet > .1 ? .5 : 1) * (phys.tyreCare || 1) * (phys.setupCare || 1);
      t.wear = Math.min(st.cap, t.wear + rate * dt);
      // graneado: goma fría forzada; se limpia rodando en su ventana
      t.grain = clamp(t.grain + (under > .1 && lat > .6 ? under * lat * .02 * C.graining * Math.min(2, scale) : -.006) * dt, 0, .6);
    }
    // plano: bloqueo prolongado con la rueda sin girar
    if (w.lock > .6 && v > 12 && wet < .4) t.flat = Math.min(1, t.flat + dt * .34 * (scale > 0 ? 1 : .4));
    t.grip = C.grip * wetGrip(C, wet, v) * tempGrip(C, t.temp) * wearGrip(t.wear) * (1 - t.grain * .05) * (1 - t.flat * .035) * (t.punct ? .42 : 1);
    sw += t.wear; sT += t.temp; sg += t.grip; if (t.wear > mw) mw = t.wear;
  }
  ty.wear = sw * .25; ty.temp = sT * .25; ty.max = mw; ty.km += v * dt / 1000;
  return sg * .25;
}
