// FORMULA ULTIMATE — Modo historia: el camino de la F2 a la F1 (puro: sin THREE ni DOM).
// Personas inventadas (rival, ingeniero, jefe de equipo, representante) dentro de una parrilla real. Lo que pasa en pista, los planes
// de carrera y las decisiones de cada escena mueven la confianza del equipo, la presión, la prensa y el interés de tres equipos de F1.
// Al acabar la temporada, el interés y los puntos de superlicencia deciden qué ofertas de F1 llegan (concludeSeason → aplicarMercado).
import { rnd, player, teamsOf, lineupOf, raceTeamId, effRole, carRank, release, sign, salaryFor, makeObjectives, evaluateObjectives, vacancies, createDriver, ability } from './world.js';
import { driverStandings, currentEvent } from './season.js';
import { enF1, trasSesionF1, trasRondaF1, comienzoF1, antesF1, quiereF1, mercadoF1, cierreF1, nuevaF1, estadoF1, escenasF1, ajustarF1 } from './historiaF1.js';
export { bonoF1 } from './historiaF1.js';

const cl = (v, a = 0, b = 100) => Math.min(b, Math.max(a, v)), R = Math.round;
// Reparto de cada partida: nadie se repite en dos historias seguidas ni en dos equipos. cabeza = modelo de people.js
export const RIVALES = [
  { nombre: 'Matteo', apellido: 'Valmaggia', abrev: 'VLM', nat: 'Italia', cabeza: 3 }, { nombre: 'Lukas', apellido: 'Reinholt', abrev: 'RNH', nat: 'Alemania', cabeza: 7 }, { nombre: 'Thiago', apellido: 'Monteverde', abrev: 'MVD', nat: 'Brasil', cabeza: 8 },
  { nombre: 'Idris', apellido: 'Bellamare', abrev: 'BLM', nat: 'Francia', cabeza: 9 }, { nombre: 'Ren', apellido: 'Hayasaka', abrev: 'HYS', nat: 'Japón', cabeza: 2 }, { nombre: 'Kaito', apellido: 'Morinobe', abrev: 'MRB', nat: 'Japón', cabeza: 10 }
];
const JEFES = [['Kenji Arakawa', 4], ['Walter Hochfeld', 5], ['Emmanuel Okorie', 6], ['Shunsuke Tamaoki', 4], ['Alain Desrosiers', 5], ['Desmond Achterbeek', 6]], INGENIEROS = [['Samuel Adeyemi', 1], ['Fergus Dunmore', 11]], CARAS_PILOTO = [2, 3, 7, 8, 9, 10];
const semilla = (t) => { let h = 7; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
/** Cara de un piloto cualquiera de la parrilla: siempre la misma para el mismo apellido (caras genéricas, no retratos). */
export const caraDe = (apellido) => RIVALES.find(r => r.apellido === apellido)?.cabeza ?? CARAS_PILOTO[semilla(apellido) % CARAS_PILOTO.length];
const persona = ([nombre, cabeza], rol) => ({ nombre, cabeza, rol });
// jefe: uno por equipo, con otra cara si vienes de otro sitio · ingeniero: te acompaña toda la carrera · rival: su propio piloto
export function reparto(save) {
  const h = save.historia, w = save.world, R = h.reparto ||= {}, t = raceTeamId(player(w)) || (w.teams[h.equipo] ? h.equipo : Object.keys(w.teams)[0]), rd = w.drivers[h.rivalId]; R.jefes ||= {};
  R.ing ||= h.v >= 2 ? persona(INGENIEROS[w.seed % INGENIEROS.length], CAST.ing.rol) : persona(INGENIEROS[0], CAST.ing.rol);
  if (!R.jefes[t]) { const ya = Object.values(R.jefes), k0 = h.v >= 2 || ya.length ? semilla(t + w.seed) : 0, L = JEFES.map((_, i) => JEFES[(k0 + i) % JEFES.length]); R.jefes[t] = persona(L.find(j => !ya.some(y => y.nombre === j[0]) && ya.at(-1)?.cabeza !== j[1]) || L[0], CAST.jefe.rol); }
  if (R.director == null || R.director === R.jefes[t].cabeza) R.director = [5, 6, 4].find(c => c !== R.jefes[t].cabeza);      // nunca la cara de tu jefe
  return { ing: R.ing, jefe: R.jefes[t], director: { cabeza: R.director }, mate: { cabeza: caraDe(h.mateAp) }, rival: { nombre: rd ? nom(rd) : CAST.rival.nombre, cabeza: caraDe(rd?.apellido), rol: CAST.rival.rol } };
}
export const CAST = {
  tu: { cabeza: 0 }, ing: { nombre: 'Samuel Adeyemi', rol: 'Ingeniero de pista', cabeza: 1 }, jefe: { nombre: 'Kenji Arakawa', rol: 'Jefe de equipo', cabeza: 2 },
  rival: { nombre: 'Matteo Valmaggia', rol: 'Tu rival', cabeza: 3 }, agente: { nombre: 'Julia Ferrer', rol: 'Tu representante · videollamada', voz: true },
  prensa: { nombre: 'Clara Dumont', rol: 'Periodista', voz: true }, ojeador: { nombre: 'Helena Brandt', rol: 'Observadora de F1 · videollamada', voz: true },
  mate: { nombre: 'Tu compañero', rol: 'Piloto', cabeza: 2 }, director: { nombre: 'Anselm Brockhurst', rol: 'Director de carrera', cabeza: 5 }, emisario: { nombre: 'Número oculto', rol: 'Otro equipo de F1 · llamada', voz: true }
};
// superlicencia de la FIA: puntos por la posición final en F2 (hacen falta 40 para ser titular en F1)
export const SL_F2 = [40, 40, 40, 30, 20, 10, 8, 6, 4, 3], SL_MIN = 40, SL_INICIO = 20;
export const superlicencia = (h, year) => Object.entries(h.sl).reduce((a, [y, p]) => a + (year - y < 3 ? p : 0), 0);
export const slPorPuesto = (pos) => SL_F2[pos - 1] || 0;
const nRondas = (save) => save.seasons.F2?.events.length || 6;
const nom = (d) => `${d.nombre} ${d.apellido}`;

// ---------- comienzo: al firmar el primer contrato entra el rival en un equipo de nivel parecido ----------
export function iniciar(save) {
  const w = save.world, p = player(w), libres = RIVALES.filter(r => !(save.evitar || []).includes(r.apellido) && r.apellido !== p.apellido), yo = (libres.length ? libres : RIVALES)[semilla(w.seed) % (libres.length || RIVALES.length)], mio = w.teams[raceTeamId(p)];
  const t = teamsOf(w, 'F2').filter(x => x.id !== mio.id).sort((a, b) => Math.abs(a.car - mio.car) - Math.abs(b.car - mio.car) || b.car - a.car)[0];
  const fuera = lineupOf(w, t.id).sort((a, b) => ability(a) - ability(b))[0]; if (fuera) release(w, fuera, 'sustituido');
  const usados = new Set(Object.values(w.drivers).map(d => d.num)); let num = 77; while (usados.has(num)) num--;
  const d = createDriver(w, { cat: 'F2', age: 20, lo: 71, hi: 74, potLo: 84, potHi: 87, nombre: yo.nombre, apellido: yo.apellido, abrev: yo.abrev, num, nat: yo.nat });
  w.drivers[d.id] = d; sign(w, d, t, { role: 'titular', years: 2, salary: salaryFor(w, d, t, 'titular') });
  // tres puertas a la F1: un equipo modesto, uno medio y uno grande
  const f1 = teamsOf(w, 'F1').sort((a, b) => a.car - b.car), g = Math.floor(f1.length / 3), en = (a, b) => f1[a + Math.floor(rnd(w) * Math.max(1, b - a))].id;
  const puertas = [en(0, g), en(g, 2 * g), en(2 * g, f1.length)];
  save.historia = { v: 2, rivalId: d.id, equipo: mio.id, confianza: 50, presion: 35, prensa: 50, rival: 0, mate: 0, sl: { [w.year - 1]: SL_INICIO }, interes: Object.fromEntries(puertas.map((id, i) => [id, [22, 15, 8][i]])), puertas, pieza: 0, reto: null, retos: [0, 0], cola: [], vistas: {}, diario: [] };
  encolar(save, 'firma'); encolar(save, 'ingeniero');
}
export const activa = (save) => !!save?.historia;
function encolar(save, id, ctx = {}, clave = id) { const h = save.historia, k = `${clave}-${save.world.year}`; if (h.vistas[k] || h.cola.some(c => c.id === id)) return false; h.vistas[k] = 1; h.cola.push({ id, ctx }); return true; }
export const pendiente = (save) => save?.historia?.cola[0] || null;

// ---------- efectos ----------
const U = (save) => ({ encolar: (id, ctx, clave) => encolar(save, id, ctx, clave), aplicar: (e) => aplicar(save, e), anotar: (t) => anotar(save, t) });
const NOM = { dinero: 'Ganancias',  confianza: 'Confianza del equipo', presion: 'Presión', prensa: 'Prensa', rival: 'Relación con tu rival', mate: 'Relación con tu compañero', interes: 'Interés de F1', sl: 'Superlicencia', pieza: 'Puesta a punto' };
export function aplicar(save, e = {}) {
  const h = save.historia, out = [];
  for (const [k, v] of Object.entries(e)) {
    if (!v) continue;
    if (k === 'interes') for (const id of h.puertas) h.interes[id] = cl(h.interes[id] + v);
    else if (k === 'sl') h.sl[save.world.year] = (h.sl[save.world.year] || 0) + v;
    else if (k === 'dinero') { const p = player(save.world); p.money = R((p.money || 0) + v); }
    else if (k === 'pieza') h.pieza = cl(h.pieza + v, -1, 4);
    else h[k] = cl(h[k] + v, k === 'rival' || k === 'mate' ? -100 : 0);
    out.push([NOM[k], v, k === 'presion' ? v < 0 : v > 0]);
  }
  return out;
}
const anotar = (save, t) => { const h = save.historia; h.diario.unshift({ year: save.world.year, r: (save.seasons[enF1(save) ? 'F1' : 'F2']?.round ?? 0) + 1, t }); h.diario.length = Math.min(h.diario.length, 40); };

// ---------- plan de carrera: el ingeniero propone y tú eliges cuánto arriesgas ----------
const RETOS = {
  remonta: { t: (n) => `Gana ${n} posiciones desde la salida`, ok: (i, n) => i.pos && i.grid && i.grid - i.pos >= n },
  rival: { t: (n) => `Termina por delante de ${n || 'tu rival'}`, ok: (i) => i.pos && (!i.rivalPos || i.pos < i.rivalPos) },
  mate: { t: () => 'Termina por delante de tu compañero', ok: (i) => i.beatTeammate === true || (i.pos && i.beatTeammate == null) },
  puntos: { t: (n) => `Termina entre los ${n} primeros`, ok: (i, n) => i.pos && i.pos <= n },
  limpia: { t: () => 'Carrera limpia: sin abandonar y con 1 aviso como máximo', ok: (i) => !i.dnf && !i.dsq && i.warnings <= 1 }
};
export const retoTexto = (r) => r ? RETOS[r.k].t(r.n) : '';
export function planes(save, sess, grid) {
  if (!activa(save) || sess?.type !== 'race') return null;
  const h = save.historia, w = save.world, p = player(w), s = save.seasons[w.teams[raceTeamId(p) || p.tempSeat]?.cat || 'F2'], key = `${s.id}:${s.round}:${sess.key}`;
  if (h.planes?.key !== key) {
    const pos = grid ? grid.indexOf(p.id) + 1 : 11, exp = (carRank(w, raceTeamId(p) || p.tempSeat) - 1) * 2 + 2, seed = rnd(w), f2 = s.cat === 'F2';
    const seguro = seed < .5 ? { k: 'limpia' } : pos > 14 ? { k: 'remonta', n: 2 } : { k: 'mate' };
    const valiente = f2 && seed > .3 && seed < .75 ? { k: 'rival', n: w.drivers[h.rivalId]?.apellido } : pos > 8 ? { k: 'remonta', n: Math.min(8, Math.max(4, R((pos - 1) * .4))) } : { k: 'puntos', n: Math.max(1, Math.min(8, R(Math.min(exp, pos) * .7))) };
    h.planes = { key, lista: [seguro, { ...valiente, x: 1 }], sel: 0 };
  }
  return h.planes;
}
export function elegirPlan(save, i) { const P = save.historia?.planes; if (P && P.lista[i]) P.sel = i; }
export const retoActual = (save) => { const P = save.historia?.planes; return P ? P.lista[P.sel] : null; };

// ---------- después de cada sesión ----------
// i: { type, kind, pos, grid, expPos, beatTeammate, warnings, dnf, wallHits, rivalPos, key, played }
export function trasSesion(save, i) {
  if (!activa(save)) return null;
  const h = save.historia, w = save.world, k = 6 / nRondas(save), peso = i.kind === 'sprint' ? .5 : 1, res = []; trasSesionF1(save, i, U(save));
  if (i.type === 'quali' && i.pos) { if (i.pos === 1) aplicar(save, { confianza: 4, prensa: 4, interes: 3 * k }); else if (i.pos <= i.expPos - 3) aplicar(save, { confianza: 2, interes: 1.2 * k }); return null; }
  if (i.type !== 'race') return null; aprender(h, i);
  const mejor = cl((i.expPos - (i.pos || 22)) * .55, -5, 5), gana = i.pos === 1 ? 6 : i.pos <= 3 ? 3.5 : i.pos <= 8 ? 1 : 0;
  const e = { confianza: R((mejor * .9 + (i.dnf ? -4 : 0) + (i.beatTeammate ? 1.5 : -1)) * peso), presion: R((i.dnf ? 5 : -mejor * 1.1 - gana * .6 + 1) * peso), prensa: R((gana * 1.2 + (i.dnf ? -2 : 0)) * peso), interes: +((mejor * .9 + gana * 1.25 + (i.dnf ? -2 : 0)) * peso * k).toFixed(2) };
  if (i.rivalPos && i.pos) e.presion += i.pos < i.rivalPos ? -1 : 1;
  // falla mecánica: no es culpa tuya, ni el equipo ni el plan te la cobran
  if (i.dnf && i.motivo) { e.confianza = 1; e.presion = 1; e.interes = 0; if (h.planes) h.planes = null; anotar(save, `Abandono por falla mecánica (${i.motivo}). El equipo te pidió disculpas.`); }
  else if (i.averia && i.pos) { e.confianza += 1.5 * peso; e.presion = Math.min(e.presion, 0); anotar(save, `Largaste desde el fondo por ${i.averia} y terminaste P${i.pos}.`); }
  // las decisiones que tomaste por radio suman o restan, según lo que calculó el equipo
  if (i.tactica && !i.dnf && Math.abs(i.tactica.s) > 1) { const s = i.tactica.s, mala = s < 0 && i.tactica.suerte === 'mala'; e.confianza += cl(s * .22, -2.5, 3) * (mala ? .4 : 1); if (s > 3) { e.prensa += 1; e.interes += .8 * k; } anotar(save, s > 0 ? `Tu decisión de boxes hizo ganar ${Math.abs(s).toFixed(1).replace('.', ',')} s.` : mala ? 'El auto de seguridad salió justo después de tu parada: mala suerte.' : `Tu decisión de boxes costó ${Math.abs(s).toFixed(1).replace('.', ',')} s.`); }
  const r = h.planes && i.key && h.planes.key.endsWith(':' + i.key) ? h.planes.lista[h.planes.sel] : null;
  if (r) {
    const ok = !!RETOS[r.k].ok(i, r.n); h.retos[ok ? 0 : 1]++; h.planes = null;
    const f = r.x ? (ok ? { confianza: 6, interes: 3 * k, presion: -4 } : { confianza: -3, interes: 0, presion: 6 }) : (ok ? { confianza: 3, interes: 1 * k, presion: -2 } : { confianza: -3, interes: -1 * k, presion: 3 });
    for (const q in f) e[q] = (e[q] || 0) + f[q]; h.ultimo = { texto: retoTexto(r), ok }; res.push(h.ultimo);
    anotar(save, `${ok ? 'Plan cumplido' : 'Plan fallado'}: ${retoTexto(r).toLowerCase()} (P${i.pos || '—'}).`);
  }
  aplicar(save, e); h.res = [...(h.res || []), { pos: i.pos, dnf: i.dnf, rivalPos: i.rivalPos, exp: i.expPos }].slice(-12);
  return { efectos: e, reto: res[0] || null };
}
// ronda completada (la llama career.js antes de cerrar la temporada)
export function trasRonda(save, r) {
  if (!activa(save)) return; trasRondaF1(save, r, U(save));
  const h = save.historia, w = save.world, p = player(w), n = nRondas(save), f2 = save.seasons.F2, u = h.res?.at(-1), cat = w.teams[raceTeamId(p)]?.cat;
  if (r === n - 1 || cat !== 'F2' || effRole(p) !== 'titular') return;
  const at = (f) => r === Math.max(0, Math.min(n - 2, R(n * f) - 1)), pos = driverStandings(f2).findIndex(x => x.id === p.id) + 1;
  if (r === 0) encolar(save, 'prensa', { bien: !!u?.pos && u.pos <= u.exp, pos: u?.pos || 0 });
  if (at(.34)) encolar(save, 'pieza', { si: h.confianza >= 55 });
  if (u && !h.vistas['choque-' + w.year] && (u.dnf || (u.rivalPos && u.pos && Math.abs(u.pos - u.rivalPos) === 1))) encolar(save, 'choque', { dnf: u.dnf, delante: u.pos < u.rivalPos });
  if (at(.5)) encolar(save, 'mitad', { nivel: h.confianza >= 62 ? 2 : h.confianza >= 42 ? 1 : 0, pos });
  if (at(.6)) { const id = mejorPuerta(save); encolar(save, 'agente', { equipo: id, bien: h.interes[id] >= 30 }); }
  if (at(.7) && h.interes[mejorPuerta(save)] >= 36) encolar(save, 'libre1', { equipo: mejorPuerta(save) });
  if (at(.8)) encolar(save, 'orden', { pos });
  if (r === n - 2) encolar(save, 'final', { pos, sl: superlicencia(h, w.year) + slPorPuesto(pos), equipo: mejorPuerta(save) });
}
export function comienzoTemporada(save) { if (!activa(save) || save.phase !== 'temporada' || !player(save.world).contract) return; if (w2(save) === 'F2') presentar(save); else comienzoF1(save, U(save)); }
// al empezar cada temporada: si cambiaste de equipo te recibe su jefe; si tu rival ya no corre en F2 (subió, se retiró), el puesto lo toma el mejor de los que quedan
function presentar(save) {
  const h = save.historia, w = save.world, p = player(w), t = raceTeamId(p); if (h.equipo && h.equipo !== t) encolar(save, 'firma', { nuevo: true }); h.equipo = t;
  const r = w.drivers[h.rivalId]; let cambio = false;
  if (!r || w.teams[raceTeamId(r)]?.cat !== 'F2' || effRole(r) !== 'titular') {
    const n = teamsOf(w, 'F2').filter(x => x.id !== t).flatMap(x => lineupOf(w, x.id)).filter(d => !d.isPlayer).sort((a, b) => ability(b) - ability(a))[0];
    if (n) { anotar(save, `${r ? nom(r) + ' ya no corre en la F2. ' : ''}${nom(n)} es ahora tu rival.`); h.rivalId = n.id; h.rival = 0; cambio = true; }
  }
  encolar(save, 'rival', { otraVez: !cambio && w.year > (h.debut ??= w.year), mate: raceTeamId(w.drivers[h.rivalId]) === t });
}
const w2 = (save) => save.world.teams[raceTeamId(player(save.world))]?.cat;
export const mejorPuerta = (save) => [...save.historia.puertas].sort((a, b) => save.historia.interes[b] - save.historia.interes[a])[0];

// en F2 el coche no se puede modificar: lo que consigues mejora la puesta a punto y los boxes; con mucha presión el rival huele sangre
export function ajustarInscritos(save, list) {
  if (!activa(save)) return list; const h = save.historia, k = 1 + h.pieza * .004, mio = list.find(e => e.isPlayer)?.teamId;
  return list.map(e => {
    if (e.isPlayer) { if (e.team.cat === 'F2') return h.pieza ? { ...e, team: { ...e.team, trabajo: +((e.team.trabajo ?? 85) + h.pieza * .75).toFixed(1) } } : e; const t = e.team; return ajustarF1(save, k === 1 ? e : { ...e, team: { ...t, potencia: +(t.potencia * k).toFixed(1), aero: +(t.aero * k).toFixed(1), manejo: +(t.manejo * k).toFixed(1) } }); }
    const r = e.driverId === h.rivalId ? .002 + (h.presion >= 65 ? .003 : 0) : 0; return ajustarF1(save, { ...e, skill: +Math.min(.995, e.skill + r + (h.ritmo ?? RITMO0)).toFixed(4) }, true, mio);
  });
}
// los rivales aprenden de una carrera a la otra (nunca durante la carrera): si ganas con mucha ventaja, la próxima vez aprietan más; si el año se
// hace cuesta arriba, aflojan. Busca victorias por 2 a 4 segundos.
const RITMO0 = .004;
export function aprender(h, i) {
  let d = 0; if (i.dnf || !i.pos) return; if (i.pos === 1 && i.gan != null) d = cl((i.gan - 3) * .0035, -.003, .009); else if (i.pos > i.expPos + 3) d = -.003; else if (i.pos > i.expPos + 1) d = -.001;
  h.ritmo = +cl((h.ritmo ?? RITMO0) + d, -.01, .05).toFixed(4);
}

// ---------- fin de temporada: superlicencia, interés y ofertas de F1 ----------
export function antesDeMercado(save, champPos, cat) { // prepara asientos: un equipo muy interesado hace sitio
  if (!activa(save)) return; const h = save.historia, w = save.world;
  if (cat === 'F2' && champPos) { aplicar(save, { sl: slPorPuesto(champPos), interes: champPos === 1 ? 18 : champPos <= 3 ? 11 : champPos <= 5 ? 5 : champPos > 12 ? -6 : 0 }); h.champPos = champPos; }
  if (cat === 'F1') antesF1(save, champPos); else if (champPos === 1) h.interes[h.puertas[0]] = Math.max(h.interes[h.puertas[0]], 66); // al campeón siempre le queda una puerta abierta
  for (const id of h.puertas) if (id !== player(w).contract?.teamId && (cat === 'F1' ? quiereF1(save, id) : h.interes[id]) >= 60 && superlicencia(h, w.year) >= SL_MIN) {
    const L = lineupOf(w, id).filter(x => !x.isPlayer && !x.contract?.loan).sort((a, b) => ability(a) - ability(b)), y = w.year + 1, vence = L.filter(x => x.contract?.to < y);
    const vac = vacancies(w, w.teams[id], y).titular, pacto = cat === 'F1' && h.f1?.trato?.firme && h.f1.trato.equipo === id; if (pacto) (w.playerHolds ||= []).push({ teamId: id, role: 'titular' });      // lo prometido no se lo dan a otro
    if (!vence.length && vac) continue;      // ya hay un asiento vacío de verdad
    const d = vence[0] || L[0]; if (d?.contract) { d.contract.to = w.year; d.salida = w.year; } // no se renueva: ese asiento queda para ti
  }
}
export function aplicarMercado(save, market, nR) {
  if (!activa(save)) return market; const h = save.historia, w = save.world, p = player(w), y = w.year + 1, sl = superlicencia(h, w.year);
  if (save.history.at(-1)?.cat === 'F1') return mercadoF1(save, market, nR);
  // sin 40 puntos nadie puede ser titular en F1: esas ofertas pasan a ser de reserva
  let out = market.filter(o => { if (o.cat !== 'F1' || o.role !== 'titular' || sl >= SL_MIN) return true; return false; });
  for (const id of h.puertas) {
    const t = w.teams[id], n = h.interes[id], v = vacancies(w, t, y), role = sl >= SL_MIN && n >= 60 && v.titular ? 'titular' : n >= 42 ? 'reserva' : null; if (!role) continue;
    const ya = out.find(o => o.teamId === id); if (ya && (ya.role === 'titular' || role === 'reserva')) continue; out = out.filter(o => o !== ya);
    const o = { id: 'of' + (w.nextId++), teamId: id, cat: 'F1', role, salary: salaryFor(w, p, t, role), years: role === 'titular' ? 2 : 1, level: 'estandar', interest: +(cl(n, 30, 98) / 100).toFixed(2), rounds: 0, patience: 3, status: 'abierta', year: y, nRaces: nR, historia: true };
    if (role === 'reserva') { const f2 = teamsOf(w, 'F2').filter(x => vacancies(w, x, y).titular > 0).sort((a, b) => b.car - a.car)[0]; if (f2) o.loan = { toTeamId: f2.id, role: 'titular', from: y, until: y, returnRole: 'reserva', permanentOption: false }; }
    o.objectives = makeObjectives(w, o.loan ? o.loan.toTeamId : id, o.loan ? 'titular' : role, nR, 'estandar'); out.push(o);
    const H = (w.heldSeats[id] = w.heldSeats[id] || { titular: 0, reserva: 0 }); H[role]++;
  }
  out.sort((a, b) => (b.cat === 'F1') - (a.cat === 'F1') || (b.role === 'titular') - (a.role === 'titular') || w.teams[b.teamId].prestige - w.teams[a.teamId].prestige);
  return out;
}
export function cierre(save) {
  if (!activa(save)) return; const h = save.historia, w = save.world, op = save.offers.filter(o => o.status === 'abierta'), f1 = op.find(o => o.cat === 'F1' && o.role === 'titular') || op.find(o => w.teams[o.teamId].cat === 'F1');
  if (save.history.at(-1)?.cat === 'F1') return cierreF1(save, U(save));
  const r = f1 ? (f1.role === 'titular' ? 'f1' : 'reserva') : op.length || player(w).contract?.to > w.year ? 'otra' : 'nada';
  encolar(save, 'cierre', { r, equipo: f1?.teamId || null, pos: h.champPos || 0, sl: superlicencia(h, w.year) });
}
export function trasFirma(save, o) { if (activa(save) && w3(save, o) === 'F1' && o.role === 'titular' && !o.loan) { const h = save.historia; if (!h.ascenso) { h.ascenso = save.world.year + 1; h.cola = h.cola.filter(c => c.id !== 'cierre'); encolar(save, 'ascenso', { equipo: o.teamId }); anotar(save, `Firmas como titular de F1 con ${save.world.teams[o.teamId].nombre}.`); } } }
const w3 = (save, o) => save.world.teams[o.teamId]?.cat;
export function nuevaTemporada(save) { if (!activa(save)) return; const h = save.historia; nuevaF1(save); h.confianza = R(50 + (h.confianza - 50) * .4); h.presion = R(38 + (h.presion - 38) * .4 + 6); h.pieza = 0; h.res = []; h.planes = null; for (const id of h.puertas) h.interes[id] = R(h.interes[id] * .6); h.cola = h.cola.filter(c => c.id === 'ascenso'); }

// ---------- resumen para la interfaz ----------
export function estado(save) {
  if (!activa(save)) return null; const h = save.historia, w = save.world, p = player(w), f1 = enF1(save), s = save.seasons[f1 ? 'F1' : 'F2'], st = s ? driverStandings(s) : [], pos = st.findIndex(x => x.id === p.id) + 1, rp = st.findIndex(x => x.id === h.rivalId) + 1;
  const sl = superlicencia(h, w.year), corrida = s && s.results.length > 0;
  return { ...h, pos: corrida ? pos : 0, rivalPos: corrida ? rp : 0, rivalD: w.drivers[h.rivalId], sl, slFin: save.phase === 'mercado' ? sl : sl + (corrida ? slPorPuesto(pos) : 0), puertas: h.puertas.map(id => ({ t: w.teams[id], n: R(h.interes[id]) })).sort((a, b) => b.n - a.n), enF2: w2(save) === 'F2', f1: f1 ? estadoF1(save) : null };
}

// ---------- escenas ----------
// lugar: 'despacho' | 'box' | 'muro' | 'prensa' | 'telefono' · líneas [quién, texto, gesto?, ánimo?] · opciones [texto, efectos, réplica]
export function escena(save, c = pendiente(save)) {
  if (!c) return null; const h = save.historia, w = save.world, p = player(w), t = w.teams[raceTeamId(p) || h.equipo] || Object.values(w.teams)[0], x = c.ctx || {}, E = x.equipo ? w.teams[x.equipo].nombre : 'un equipo de F1';
  const s = save.seasons[enF1(save) ? 'F1' : 'F2'], mate = s?.lineup.find(e => e.teamId === t.id && e.driverId !== p.id), M = mate ? w.drivers[mate.driverId].apellido : 'tu compañero', obj = p.contract?.objectives?.[0], TK = s ? w.teams[raceTeamId(w.drivers[h.rivalId])]?.nombre || 'otro equipo' : '';
  h.mateAp = M; const rep = reparto(save), rd = w.drivers[h.rivalId], RV = rd?.apellido || 'Tu rival', RN = rd?.nombre || '', ING = rep.ing.nombre.split(' ')[0];
  const G = {
    firma: () => ({ t: x.nuevo ? 'Un equipo nuevo' : 'La firma', lugar: 'despacho', l: x.nuevo ? [['jefe', `${rep.jefe.nombre}. Dirijo ${t.nombre}. Lo que hiciste en tu equipo anterior me sirvió para llamarte; desde hoy no cuenta.`, 'reposo', .4], ['jefe', `${ING} viene contigo: fue tu condición y me pareció sensata. El resto lo aprendes aquí.`, 'brazos_cruzados'], ['jefe', '¿Con qué idea llegas?', 'reposo']] : [['jefe', `Esto es ${t.nombre}, ${p.nombre}. Aquí tienes un coche, un ingeniero y una temporada.`, 'reposo', .5], ['jefe', 'Te lo digo claro: no fichamos a debutantes para que aprendan despacio. Hay una lista de espera para ese asiento.', 'brazos_cruzados'], ['jefe', 'Un buen año aquí y la Fórmula 1 te mira. Un mal año y no se acuerda nadie. ¿Qué has venido a hacer?', 'brazos_cruzados']],
      o: [['«A ganar. Un año aquí y a la F1.»', { presion: 9, prensa: 5, confianza: 3, interes: 2 }, 'Me gusta. Ahora demuéstralo, porque lo voy a repetir en cada reunión.'], ['«A trabajar carrera a carrera.»', { presion: -5, confianza: 4 }, 'Cabeza fría. Eso, en este campeonato, vale medio segundo.'], ['«A tener el coche mejor puesto a punto.»', { confianza: 1, pieza: .5, presion: 2 }, 'Entonces siéntate con ' + ING + '. Si le das buenos datos, él te da un buen coche.']] }),
    ingeniero: () => ({ t: 'Tu ingeniero', lugar: 'box', l: [['ing', `${ING}. Voy a ser la voz que oigas por la radio. Con ${M} al otro lado del box, los dos usáis el mismo coche: no hay excusas.`, 'tableta', .4], ['ing', 'Antes de cada carrera te daré un plan prudente y uno ambicioso. El ambicioso suma el doble… si sale.', 'tableta'], ['ing', 'Nos queda una tarde de pruebas. ¿En qué la gastamos?', 'reposo']],
      o: [['En el ritmo a una vuelta', { interes: 1, confianza: 2, presion: 1 }, 'Salir delante es media carrera. Hecho.', { quali: 2 }], ['En cuidar los neumáticos', { confianza: 2, presion: -2 }, 'Bien pensado: la carrera larga es la que da más puntos.', { tyre: 3 }], ['En practicar salidas y defensa', { confianza: 2 }, 'La primera vuelta de la F2 es una guerra. Vamos a prepararla.', { race: 2 }]] }),
    rival: () => ({ t: RV, lugar: 'box', l: x.mate ? [['rival', `Mismo box, mismo coche. Ya no hay a quién echarle la culpa, ¿eh?`, 'brazos_cruzados', .4], ['rival', 'El año pasado te medías conmigo desde lejos. Ahora van a comparar cada vuelta.', 'brazos_cruzados'], ['rival', 'Y arriba sigue habiendo un solo asiento.', 'reposo']]
      : x.otraVez ? [['rival', `Otro año más por aquí. Yo sigo en esto con ${TK}.`, 'brazos_cruzados', .3], ['rival', 'Ya nos conocemos. Sé dónde frenas y tú sabes dónde ataco.', 'brazos_cruzados'], ['rival', 'Uno de los dos no va a estar en la F2 el año que viene. Pienso ser yo.', 'reposo', .5]] : [['rival', `Así que tú eres quien ficharon en ${t.nombre}. ${RN} ${RV}, ${TK}.`, 'brazos_cruzados', .3], ['rival', 'Los mismos ojeadores que te miran a ti me miran a mí. Y arriba hay un asiento, no dos.', 'brazos_cruzados'], ['rival', 'Nada personal. Cuando me veas en el retrovisor, facilita las cosas.', 'reposo', .6]],
      o: [['«En el retrovisor te voy a ver yo.»', { rival: -20, presion: 4, prensa: 4 }, 'Ja. Al menos va a ser divertido.'], ['«Que gane el mejor.»', { rival: 15, presion: -2 }, 'Eso dicen todos en la primera carrera. Suerte.'], ['No decir nada y seguir', { rival: -5, presion: -3, confianza: 1 }, 'Ni una palabra. Ya me contestarás en la pista.']] }),
    prensa: () => ({ t: 'Primera rueda de prensa', lugar: 'prensa', l: [['prensa', x.bien ? `P${x.pos} en tu primer fin de semana. ¿Te sorprende o esperabas más?` : 'Un debut difícil. ¿Se te ha hecho grande la categoría?'], ['tu', x.bien ? 'El coche iba bien y el equipo hizo un gran trabajo.' : 'Es la primera carrera. Hay mucho que revisar.', 'reposo', x.bien ? .5 : 0], ['prensa', RV + ' dice que este año solo hay un piloto listo para la F1, y que es él. ¿Qué le contestas?']],
      o: [['«Que hable. Yo corro.»', { presion: -3, prensa: 3, rival: 3 }, 'Titular elegante. Gracias.'], ['«Me verá subir a mí.»', { prensa: 9, presion: 8, rival: -15, interes: 2 }, 'Esto abre portada mañana.'], ['«Prefiero hablar del equipo.»', { confianza: 5, prensa: -3 }, 'Entendido. En tu box lo van a agradecer.']] }),
    pieza: () => ({ t: 'Un hueco en el simulador', lugar: 'muro', l: [['ing', x.si ? 'Aquí el coche es igual para todos: se gana en los reglajes. Hay una sola jornada de simulador antes de la próxima… y el jefe quiere que la uses tú.' : `Aquí el coche es igual para todos: se gana en los reglajes. Hay una sola jornada de simulador y, de momento, el jefe se inclina por ${M}.`, 'tableta', x.si ? .7 : 0], ['ing', x.si ? 'Son horas largas y repetitivas. Pero el que llega con el coche afinado, sale delante.' : 'No está cerrado. Si quieres pelearla, es ahora.', 'reposo']],
      o: x.si ? [['Hacerla entera', { pieza: 1, presion: 5, confianza: 1, mate: -8 }, 'Bien. Mañana tenemos otra base.'], [`Compartirla con ${M}`, { mate: 20, confianza: 5, pieza: .5 }, 'Un gesto que no se olvida. Los datos nos sirven a los dos.']] : [['Ir a hablar con el jefe', { confianza: -3, pieza: .75, presion: 6, mate: -10 }, 'Le has convencido a medias: media jornada para cada uno.'], ['Ganártela en la pista', { confianza: 5, presion: 2 }, 'Esa es la respuesta que quería oír él, te lo aseguro.'], ['Ayudar a prepararla con tus datos', { mate: 12, confianza: 4, pieza: .25 }, 'Con tus datos afinamos antes. Buen trabajo de equipo.']] }),
    choque: () => ({ t: 'Cara a cara', lugar: 'box', l: x.dnf ? [['ing', 'Fin de carrera. El coche está peor de lo que parece y los mecánicos van a pasar la noche aquí.', 'brazos_cruzados'], ['ing', 'Nadie te va a señalar por atacar. Pero los puntos que faltan hoy van a hacer falta en la última.', 'reposo']] : [['rival', x.delante ? 'Bonita defensa. Un poco más y acabamos los dos en el muro.' : 'Te estuve esperando toda la carrera y no llegaste.', 'brazos_cruzados', x.delante ? 0 : .6], ['rival', 'La próxima no levanto el pie. Tenlo claro.', 'reposo']],
      o: x.dnf ? [['Quedarte la noche con los mecánicos', { confianza: 8, presion: 2 }, 'Te vieron con el mono sucio a las tres de la mañana. Eso vale más que un podio.'], ['Pedir perdón al equipo e irte a descansar', { confianza: 2, presion: -5 }, 'Descansa. Mañana lo miramos con calma.'], ['«El coche no iba.»', { confianza: -8, presion: -2 }, 'Los datos dicen otra cosa. Mejor no lo repitas en voz alta.']] : [['«Yo tampoco.»', { rival: -15, presion: 4, interes: 1.5 }, 'Entonces nos vemos en la primera curva.'], [`«Buena carrera, ${RN}.»`, { rival: 18, presion: -4 }, '…Buena carrera. La próxima es mía.'], ['Dar media vuelta', { rival: -5, presion: -1 }, 'Eso, vete.']] }),
    mitad: () => ({ t: 'Mitad de temporada', lugar: 'despacho', l: [['jefe', `Vamos por la mitad y estás ${x.pos}.º en el campeonato.${obj?.type === 'champPos' ? ` Firmamos P${obj.target} o mejor.` : ''}`, 'brazos_cruzados'], ['jefe', ['No voy a adornarlo: así no llegas a fin de año conmigo. Tengo a dos chicos llamando cada semana.', 'Cumples, pero nadie se enamora de un piloto que cumple. Te falta un golpe sobre la mesa.', 'Estás por encima de lo que pedí. La gente de arriba empieza a preguntarme por ti y no me gusta perder pilotos.'][x.nivel], x.nivel === 2 ? 'reposo' : 'brazos_cruzados', x.nivel === 2 ? .6 : 0], ['jefe', '¿Qué necesitas de mí?', 'reposo']],
      o: [['«Confianza. Los resultados van a llegar.»', x.nivel ? { confianza: 5, presion: -6 } : { confianza: 1, presion: -2 }, x.nivel ? 'La tienes.' : 'La confianza no se pide. Se gana.'], ['«Más horas de simulador.»', x.nivel ? { pieza: 1, confianza: -2, presion: 4 } : { confianza: -6, presion: 5 }, x.nivel ? 'Las tendrás. Que se note.' : '¿Más horas? Primero lleva el coche donde tiene que estar.'], ['«Un objetivo más alto.»', { presion: 10, confianza: 7, interes: 2.5 }, 'Hecho. Podio antes de fin de año. Lo apunto.']] }),
    agente: () => ({ t: 'Llamada de Julia', lugar: 'telefono', l: [['agente', x.bien ? `Siéntate. Me ha llamado ${E}. Quieren tus datos de telemetría.` : `He tanteado a ${E}. Saben quién eres, poco más. Hay que darles un motivo.`], ['tu', x.bien ? '¿Es en serio?' : '¿Y qué necesitan ver?', 'reposo', x.bien ? .8 : 0], ['agente', 'Puedo moverme fuerte, pero en tu equipo se enteran de todo. ¿Cómo lo jugamos?']],
      o: [['Que se muevan ya', { interes: 7, confianza: -6, presion: 5 }, 'Voy con todo. Prepárate para las preguntas en tu box.'], ['Con discreción', { interes: 3, presion: 1 }, 'Una comida, sin prensa. Me gusta.'], ['Nada hasta terminar la temporada', { confianza: 6, presion: -5, interes: -1 }, 'Leal. Que se note en la pista, entonces.']] }),
    libre1: () => ({ t: 'Un viernes de Fórmula 1', lugar: 'telefono', l: [['ojeador', `Hablo en nombre de ${E}. Tenemos una sesión de libres para un debutante y tu nombre está en la mesa.`], ['ojeador', 'Son sesenta minutos en un Fórmula 1. Suma un punto de superlicencia y nos permite verte con nuestros ingenieros.'], ['tu', 'Es la misma semana que preparamos la próxima carrera de F2…', 'reposo']],
      o: [['Aceptar', { sl: 1, interes: 9, presion: 8, confianza: -4 }, 'Te esperamos el viernes. No intentes impresionar en la primera vuelta.'], ['Pedirles otra fecha', { interes: 2, confianza: 4 }, 'Lo entiendo. Habla bien de ti, aunque no sé si habrá otra.'], ['Rechazarla: el título es lo primero', { confianza: 8, interes: -3, presion: -3 }, 'Una respuesta poco común. La recordaremos… para bien o para mal.']] }),
    orden: () => ({ t: 'Orden de equipo', lugar: 'despacho', l: [['jefe', `${M} se juega puntos importantes para el equipo. Si te lo encuentras detrás y va más rápido, le dejas pasar.`, 'brazos_cruzados'], ['tu', '¿Y si soy yo el que va más rápido?', 'reposo'], ['jefe', 'Entonces no lo tendrás detrás. ¿Cuento contigo?', 'brazos_cruzados']],
      o: [['«Cuenta conmigo.»', { confianza: 9, mate: 15, interes: -2 }, 'Gracias. Esto también lo miran los equipos de F1.'], ['«Si es más rápido, que me pase.»', { confianza: -7, interes: 4, presion: 5, mate: -10 }, 'Un campeón contestaría eso. Un empleado, no.'], ['«Solo si él hace lo mismo por mí.»', { confianza: 2, mate: 5 }, 'Justo. Se lo diré con esas palabras.']] }),
    final: () => ({ t: 'La última carrera', lugar: 'muro', l: [['ing', `Llegamos a la última ${x.pos}.º. ${x.sl >= SL_MIN ? `Si terminas así, sumas ${x.sl} puntos de superlicencia: te alcanza para la F1.` : `Si terminas así, sumas ${x.sl} puntos de superlicencia. Hacen falta ${SL_MIN}.`}`, 'tableta'], ['ing', `${E} manda gente este fin de semana. Van a estar en nuestro muro.`, 'reposo'], ['ing', 'Todo lo que hicimos este año cabe en este domingo. ¿Cómo lo quieres correr?', 'reposo', .3]],
      o: [['Sin mirar la clasificación', { presion: -10, confianza: 3 }, 'Entonces apago la pantalla. Solo tú y la pista.'], ['Quiero saberlo todo por radio', { presion: 5, interes: 2, confianza: 2 }, 'Te lo voy a contar vuelta a vuelta.'], ['«Este domingo nos vamos a la F1.»', { presion: 9, prensa: 5, interes: 3, confianza: 4 }, 'Lo ha oído todo el box. Mira sus caras: se lo creen.']] }),
    cierre: () => ({ t: 'La llamada', lugar: x.r === 'nada' ? 'despacho' : 'telefono', l: x.r === 'f1' ? [['agente', '¿Hay alguien contigo? Siéntate un momento.'], ['tu', 'Julia, dilo ya.', 'reposo', .2], ['agente', `${E}. Titular. Fórmula 1. El contrato está en tu bandeja.`], ['tu', '…', 'festejo', 1]]
      : x.r === 'reserva' ? [['agente', `${E} te quiere cerca: piloto reserva y un asiento en F2 para seguir corriendo.`], ['agente', x.sl >= SL_MIN ? 'Tienes la superlicencia. Les faltó verte dominar un poco más.' : `Te quedaste en ${x.sl} de ${SL_MIN} puntos de superlicencia. Con eso, el reglamento no te deja ser titular.`], ['tu', 'Entonces la puerta está abierta.', 'reposo', .4]]
      : x.r === 'otra' ? [['agente', 'Este año la Fórmula 1 no ha llamado. No te voy a mentir.'], ['agente', `Terminaste ${x.pos}.º y sumas ${x.sl} de ${SL_MIN} puntos de superlicencia. Hay ofertas para volver a intentarlo.`], ['tu', 'Entonces lo hacemos otra vez. Mejor.', 'reposo']]
      : [['jefe', 'Se terminó. El asiento es de otro el año que viene.', 'brazos_cruzados'], ['jefe', 'He visto a pilotos volver desde peor sitio. No muchos, pero los he visto.', 'reposo'], ['tu', 'Uno más, entonces.', 'reposo']],
      o: x.r === 'f1' ? [['«Vamos a ver ese contrato.»', { presion: -10 }, 'Te lo has ganado. Todo.']] : [['Ver las ofertas', { presion: -6 }, 'Piénsalo con calma. Esta decisión marca tu carrera.']] }),
    ascenso: () => ({ t: 'Piloto de Fórmula 1', lugar: 'estreno', equipo: x.equipo, l: [['tu', 'Es más bajo de lo que imaginaba.', 'reposo', .6], ['ing', `¿Creías que te ibas a librar de mí? ${E} preguntó quién te hablaba por la radio.`, 'brazos_cruzados', .7], ['ing', `Desde aquí, los que tienes al lado son los que veías por la tele. Este es tu coche, ${p.nombre}.`, 'reposo', .5], ['tu', 'Entonces vamos a usarlo.', 'pulgar', 1]], o: [['Empezar la nueva etapa', { presion: 5, confianza: 5, prensa: 8 }, 'Ya eres piloto de Fórmula 1.']] })
  };
  const g = (c.id.startsWith('f1_') ? escenasF1(save, c, { p, t, E, ING, h, w, rep }) : G)[c.id]?.(); return g ? { id: c.id, ...g, tu: nom(p), reparto: rep, equipo: g.equipo || t.id, rivalEquipo: raceTeamId(w.drivers[h.rivalId]) } : null;
}
export function resolver(save, i) {
  const h = save.historia, c = pendiente(save); if (!c) return null; const g = escena(save, c), o = g?.o[i] || g?.o[0]; h.cola.shift(); if (!o) return null;
  if (o[3]) { const A = player(save.world).attrs; for (const k in o[3]) A[k] = Math.min(99, A[k] + o[3][k]); } const efectos = aplicar(save, o[1]); o[4]?.();
  anotar(save, `${g.t}: ${o[0].replace(/[«»]/g, '')}`); return { replica: o[2], efectos };
}
