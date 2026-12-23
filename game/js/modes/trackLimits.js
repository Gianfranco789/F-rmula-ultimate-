// FORMULA ULTIMATE — Juez de límites de pista compartido por todos los modos.
//
// Reglas (configurables en TL_RULES):
//  · Una salida es un INCIDENTE desde que el coche queda entero fuera del límite (línea blanca + piano si existe)
//    hasta que vuelve a estar dentro. Una salida continua cuenta como un único incidente.
//  · Al terminar el incidente se juzga:
//      - correccion : poco profunda, breve y sin ventaja → no cuenta.
//      - forzado    : hubo contacto con otro coche justo antes y no se obtuvo ventaja clara → no cuenta.
//      - ventaja    : recorte por el interior manteniendo velocidad o avance anómalo → AVISO.
//      - exceso     : salida profunda o prolongada → AVISO.
//  · Al 5.º aviso se aplica una sanción fija de 0,5 s y el contador vuelve a 0 (ciclos sucesivos permitidos).
//  · En sesiones cronometradas (libres / clasificación) un incidente que cuenta ANULA la vuelta en curso
//    y no suma avisos ni sanciones de tiempo.
// Es puro (sin THREE ni DOM) para poder probarlo en Node.

export const TL_RULES = {
  warningsBeforePenalty: 5,   // al llegar al 5.º aviso → sanción
  penaltySeconds: 0.5,
  minorDepth: 0.8,            // m más allá del límite que se toleran como corrección…
  minorDuration: 1.2,         // …si además la salida dura menos de esto (s)
  contactWindow: 1.6,         // s: contacto previo que permite considerar la salida forzada
  insideCurv: 0.004,          // curvatura (1/m) a partir de la cual el interior es una curva
  cutRatio: 0.92,             // avance a lo largo de la pista / velocidad de entrada para considerar ventaja en un recorte
  gainRatio: 1.06             // avance anómalo en cualquier lado (atajo claro)
};

export function createTLState() {
  return { off: false, t0: 0, depth: 0, dur: 0, prog0: 0, vs: 0, vn: 0, inside: false, contact: false, counting: false,
    warnings: 0, cycles: 0, incidents: 0, ignored: 0, forced: 0, penalty: 0, lapInvalid: false };
}

// s: { t, out (m fuera respecto al límite, >0 fuera), backIn (true si ya volvió con margen), progressM, v,
//      curvSignLat (curvatura × signo del lado), contactRecent (bool), counting (bool), timed (bool) }
// Devuelve un evento o null.
export function tlStep(st, s, rules = TL_RULES) {
  if (!st.off) {
    if (s.out > 0) {
      st.off = true; st.t0 = s.t; st.depth = s.out; st.prog0 = s.progressM; st.vs = Math.max(5, s.v); st.vn = 1;
      st.inside = s.curvSignLat > rules.insideCurv; st.contact = !!s.contactRecent; st.counting = !!s.counting;
    }
    return null;
  }
  // sigue fuera: acumula profundidad máxima, contacto y si en algún momento estuvo por el interior de una curva
  st.depth = Math.max(st.depth, s.out);
  st.vs = (st.vs || 0) + Math.max(5, s.v); st.vn = (st.vn || 0) + 1;
  if (s.contactRecent) st.contact = true;
  if (s.curvSignLat > rules.insideCurv) st.inside = true;
  if (!s.backIn) return null;
  // vuelve a pista → juicio del incidente
  st.off = false;
  const dur = Math.max(1e-3, s.t - st.t0);
  const along = (s.progressM - st.prog0) / dur;           // m/s avanzados a lo largo del eje de la pista
  // avance a lo largo del eje frente a la distancia recorrida (velocidad media): > 1 solo si se ataja
  const ratio = along / (st.vs / st.vn);
  const advantage = (st.inside && ratio > rules.cutRatio && (st.depth > .4 || dur > .4)) || ratio > rules.gainRatio;
  const significant = st.depth > rules.minorDepth || dur > rules.minorDuration;
  const base = { type: 'limites', depth: +st.depth.toFixed(2), dur: +dur.toFixed(2), ratio: +ratio.toFixed(3) };
  if (!st.counting && !s.counting) return { ...base, kind: 'fuera_de_juicio' };
  if (st.contact && !(advantage && ratio > rules.gainRatio)) { st.forced++; return { ...base, kind: 'forzado' }; }
  if (!advantage && !significant) { st.ignored++; return { ...base, kind: 'correccion' }; }
  st.incidents++;
  const reason = advantage ? 'ventaja' : 'exceso';
  if (s.timed) { st.lapInvalid = true; return { ...base, kind: 'vuelta_anulada', reason, total: st.incidents }; }
  st.warnings++;
  st.lapInvalid = true;
  if (st.warnings >= rules.warningsBeforePenalty) {
    st.warnings = 0; st.cycles++; st.penalty = +(st.penalty + rules.penaltySeconds).toFixed(2);
    return { ...base, kind: 'sancion', reason, warnings: rules.warningsBeforePenalty, cycles: st.cycles, penalty: st.penalty, total: st.incidents };
  }
  return { ...base, kind: 'aviso', reason, warnings: st.warnings, cycles: st.cycles, penalty: st.penalty, total: st.incidents };
}
