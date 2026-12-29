// FORMULA ULTIMATE — Modo historia, etapa de Fórmula 1 (puro: sin THREE ni DOM). La F1 es un negocio: cada fin de semana hay charla con el
// ingeniero después de clasificar, reunión con el jefe antes de la carrera y análisis al terminar; los resultados traen renovaciones, ofertas
// por debajo de la mesa, advertencias o el banco de reserva. Los pilotos reales no hablan: hablan de ellos las personas inventadas del equipo.
import { rnd, player, teamsOf, lineupOf, raceTeamId, effRole, carRank, vacancies, salaryFor, makeObjectives, ability } from './world.js';
import { driverStandings, currentEvent } from './season.js';
import { TRACKS } from '../tracks.js';
import { CURVAS, nombreCurva } from '../telemetria.js';

const R = Math.round, cl = (v, a = 0, b = 100) => Math.min(b, Math.max(a, v)), seg = (v) => Math.abs(v).toFixed(2).replace('.', ','), seg1 = (v) => Math.abs(v).toFixed(1).replace('.', ',');
const F = (save) => save.historia.f1 ||= { rondas: 0, malas: 0, avisos: 0, meta: null, baja: null, trato: null, ajuste: null, dev: { potencia: 0, aero: 0, manejo: 0 } };
const nom = (d) => `${d.nombre} ${d.apellido}`, mk = (n) => n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')} M€` : `${R(n)} k€`;
export const enF1 = (save) => { const w = save.world, p = player(w), t = raceTeamId(p) || p.tempSeat; return w.teams[t]?.cat === 'F1'; };
const temp = (save) => save.seasons.F1;
const puesto = (save, id) => driverStandings(temp(save)).findIndex(x => x.id === id) + 1;
const companero = (save) => { const w = save.world, p = player(w), t = raceTeamId(p) || p.tempSeat || save.historia.equipo, s = temp(save), e = (currentEvent(s)?.entries || s.lineup).find(e => e.teamId === t && e.driverId !== p.id); return e ? w.drivers[e.driverId] : null; };
const pistaDe = (save, r) => TRACKS[temp(save).events[r]?.track];

// ---------- reglaje del fin de semana y rumbo del auto: cambian de verdad potencia, apoyo y manejo del coche con el que corrés ----------
export const AJUSTES = {
  aero: { n: 'Más carga aerodinámica', d: { aero: 1.7, potencia: -.8 }, por: 'para las curvas rápidas' },
  manejo: { n: 'Más tracción y agarre mecánico', d: { manejo: 1.7, potencia: -.7 }, por: 'para las curvas lentas' },
  potencia: { n: 'Menos ala', d: { potencia: 1.7, aero: -.9 }, por: 'para ganar en velocidad punta' }
};
const claveRonda = (save, r = temp(save).round) => `${temp(save).id}:${r}`;
// a lo largo del año todos mejoran su auto: el tuyo donde se lo pidas a la fábrica (también el de tu compañero) y los demás un poco en todo
export function ajustarF1(save, e, otro = false, mio = null) {
  const f = save.historia.f1; if (!f || e.team.cat !== 'F1') return e; if (otro && e.teamId !== mio) { const g = Math.min(1.2, temp(save).round * .13), t = { ...e.team }; for (const k of ['potencia', 'aero', 'manejo']) t[k] = +(t[k] + g).toFixed(1); return { ...e, team: t }; }
  const a = !otro && f.ajuste && f.ajuste.key === claveRonda(save) ? AJUSTES[f.ajuste.k]?.d : null, t = { ...e.team };
  for (const k of ['potencia', 'aero', 'manejo']) t[k] = +(t[k] + (f.dev[k] || 0) + (a?.[k] || 0)).toFixed(1); return { ...e, team: t };
}
// lo mismo para las sesiones simuladas: acertar con el reglaje vale algo; errarlo, cuesta un poco
export function bonoF1(save) { const f = save.historia?.f1; if (!f) return 0; const v = f.dev.potencia + f.dev.aero + f.dev.manejo; return v * .2 + (f.ajuste?.key === claveRonda(save) ? (f.ajuste.ok ? .9 : -.3) : 0); }

// dónde está el problema: con la telemetría real de tu vuelta; si la sesión fue simulada, con el punto más flojo del auto
function diagnostico(save, tele, r) {
  const w = save.world, p = player(w), t = w.teams[raceTeamId(p) || p.tempSeat], id = pistaDe(save, r)?.id;
  if (tele?.curvas?.length) {
    const C = [...tele.curvas].sort((a, b) => b.d - a.d), c = C[0], g = C.at(-1), recta = tele.recta > Math.max(.08, c.d);
    return { real: true, mate: tele.mate, c, c2: C[1]?.d > .03 ? C[1] : null, g: g.d < -.02 ? g : null, total: tele.total, recta: recta ? tele.recta : 0, k: recta ? 'potencia' : c.v >= 165 ? 'aero' : 'manejo', gana: c.d < .02 && !recta };
  }
  const T = teamsOf(w, 'F1'), dif = (k) => t[k] - T.reduce((a, x) => a + x[k], 0) / T.length, k = ['potencia', 'aero', 'manejo'].sort((a, b) => dif(a) - dif(b))[0], L = CURVAS[id] || [], c = L[(r * 7 + w.year) % Math.max(1, L.length)];
  return { real: false, k, c: c ? { n: c[0], nombre: c[1] } : null };
}
const cv = (c) => nombreCurva([c.n, c.nombre]);
function textoDiag(D) {
  if (!D.real) return `Mirando el auto, lo que más nos falta es ${{ potencia: 'velocidad en las rectas', aero: 'apoyo en las curvas rápidas', manejo: 'tracción a la salida de las lentas' }[D.k]}${D.c ? `, y aquí eso se nota sobre todo en ${cv(D.c)}` : ''}.`;
  const contra = D.mate ? 'tu compañero' : 'la mejor vuelta'; if (D.gana) return `Curva por curva no pierdes con ${contra} en ninguna${D.g ? `, y en ${cv(D.g)} le ganas ${seg(D.g.d)} s` : ''}. Queda afinar para la carrera.`;
  if (D.recta) return `Comparé tu vuelta con ${contra}: en las curvas están iguales. Los ${seg(D.recta)} s se van en las rectas.`;
  return `Comparé tu vuelta con ${contra}. Donde más pierdes es en ${cv(D.c)}: ${seg(D.c.d)} s, ${D.c.entra > D.c.sale ? 'casi todo en la frenada y la entrada' : 'casi todo a la salida, al volver a acelerar'}.${D.c2 ? ` La segunda es ${cv(D.c2)}, ${seg(D.c2.d)} s.` : ''}`;
}
const opcionesAjuste = (save, D, key) => { const L = [D.k, ...Object.keys(AJUSTES).filter(k => k !== D.k)]; return L.map((k, i) => [`${AJUSTES[k].n}, ${AJUSTES[k].por}`, i ? { confianza: -1 } : { confianza: 2 }, i ? 'Lo hago como dices, aunque los datos apuntaban a otra cosa. En carrera lo sabremos.' : 'Es lo que piden los datos. Lo dejamos así para la carrera.', null, () => { F(save).ajuste = { key, k, ok: !i }; }]); };

// ---------- sesiones ----------
export function trasSesionF1(save, i, U) {
  const s = temp(save), r = s.round, f = F(save); if (!enF1(save)) return; abrirPuertas(save); if (i.type === 'quali' && i.key === 'q' && i.pos) {
    const D = diagnostico(save, i.tele, r); U.encolar('f1_quali', { r, pos: i.pos, exp: i.expPos, mate: i.beatTeammate, D, averia: i.averia || null }, `f1_quali-${r}`);
    const m = R(cl((i.expPos * .6 + i.pos * .4), 1, 20)); f.meta = { r, n: Math.max(1, i.pos <= 3 ? Math.min(3, m) : m) }; U.encolar('f1_jefe', { r, pos: i.pos, n: f.meta.n }, `f1_jefe-${r}`);
  }
  if (i.type === 'race' && i.kind === 'race') {
    const m = f.meta?.r === r ? f.meta.n : null, ok = m && i.pos && !i.dnf ? i.pos <= m : false, mecanica = i.dnf && i.motivo; f.rondas++; f.meta = null;
    if (!mecanica) { U.aplicar({ confianza: ok ? 3 : -2 }); f.malas = i.dnf || i.pos > i.expPos + 2 ? f.malas + 1 : 0; }
    U.encolar('f1_post', { r, pos: i.pos, grid: i.grid, exp: i.expPos, dnf: !!i.dnf, motivo: i.motivo || null, m, ok, mate: i.beatTeammate, gan: i.gan ?? null, del: i.del || null, D: i.dnf ? null : diagnostico(save, i.tele, r) }, `f1_post-${r}`);
    if ((i.pen || 0) >= 5 || i.warnings >= 4 || i.dsq) U.encolar('f1_director', { pen: i.pen || 0, av: i.warnings, dsq: !!i.dsq }, `f1_director-${r}`);
  }
}

// ---------- rondas: negocio, advertencias y banco ----------
export function trasRondaF1(save, r, U) {
  const w = save.world, p = player(w), h = save.historia, f = F(save), s = temp(save), n = s.events.length, t = w.teams[raceTeamId(p)], cedido = !!p.contract?.loan; if (!t || t.cat !== 'F1') return;
  const at = (x) => r === Math.max(0, Math.min(n - 2, R(n * x) - 1)), quedan = n - 1 - r;
  if (effRole(p) !== 'titular') { if (f.baja) volver(save, r, U, quedan); else if (quedan > 0 && r % 3 === 0 && !p.tempSeat) U.encolar('f1_banco', { tests: save.pdata.tests }, `f1_banco-${r}`); return; }
  if (quedan <= 0) return; const pos = puesto(save, p.id), lugar = (carRank(w, t.id) - 1) * 2 + 1.5, bien = pos <= lugar + .5, puerta = [...h.puertas].sort((a, b) => h.interes[b] - h.interes[a])[0];
  // advertencia primero; si sigue mal, el asiento pasa al reserva unas carreras
  if (r >= 1 && !f.baja && !cedido) {
    const mal = h.confianza < 34 && f.malas >= 1, medio = h.confianza < 46 && f.malas >= 2;
    if (f.avisos && (mal || medio) && quedan >= 2 && r > f.avisoR && bajar(save, r, U)) return;
    if ((mal || medio) && !f.avisos) { f.avisos = 1; f.avisoR = r; U.encolar('f1_aviso', { pos }, 'f1_aviso'); return; }
  }
  if (r === 0) { U.encolar('f1_prensa', { pos: h.res?.at(-1)?.pos || 0 }); return; }
  if (at(.3)) U.encolar('f1_patro', {});
  if (at(.45) && h.confianza >= 66 && bien && !cedido && !p.contract.renovado) U.encolar('f1_renueva', {});
  else if (at(.5)) U.encolar('f1_mitad', { pos, nivel: h.confianza >= 60 ? 2 : h.confianza >= 42 ? 1 : 0 });
  if (at(.65) && h.interes[puerta] >= 40 && !f.trato) U.encolar('f1_oferta', { equipo: puerta });
  if (f.trato?.r === r - 1 && f.trato.filtra) { f.trato.filtra = false; U.encolar('f1_filtro', { equipo: f.trato.equipo }); }
  if (at(.8)) { const m = companero(save), pm = m ? puesto(save, m.id) : 0; if (m) U.encolar('f1_orden', { primero: pos < pm, pm, pos }); }
}
const cambiarRol = (d, rol) => { d.contract.role = rol; d.status = rol; };
function bajar(save, r, U) {
  const w = save.world, p = player(w), t = p.contract.teamId, res = Object.values(w.drivers).find(d => !d.isPlayer && d.contract?.teamId === t && d.contract.role === 'reserva' && !d.contract.loan && !d.tempSeat && !(d.injuredRounds > 0)); if (!res) return false;
  cambiarRol(p, 'reserva'); cambiarRol(res, 'titular'); const f = F(save); f.baja = { id: res.id, r, hasta: r + 2, tests: save.pdata.testGaps.length }; f.malas = 0;
  U.anotar(`El equipo te pasa a reserva. ${nom(res)} ocupa tu asiento.`); U.encolar('f1_baja', { id: res.id }, `f1_baja-${r}`); return true;
}
// se vuelve por mérito: buenos tests, o porque quien te reemplaza no mejora lo tuyo
function volver(save, r, U, quedan) {
  const w = save.world, p = player(w), f = F(save), b = f.baja, d = w.drivers[b.id], g = save.pdata.testGaps.slice(b.tests), test = g.length ? Math.min(...g) : null, S = temp(save).stats[b.id], u = (S?.race || []).slice(-(r - b.r)).filter(x => x > 0), exp = (carRank(w, p.contract.teamId) - 1) * 2 + 2;
  if (r < b.hasta || quedan <= 0) { if (quedan > 0) U.encolar('f1_banco', { baja: true, id: b.id, tests: g.length, g: test }, `f1_banco-${r}`); return; }
  const flojo = !u.length || u.reduce((a, x) => a + x, 0) / u.length > exp + 1.5;
  if (!(test !== null && test < 1.2 || flojo)) { b.hasta = r + 1; U.encolar('f1_banco', { baja: true, id: b.id, tests: g.length, g: test, sigue: true }, `f1_banco-${r}`); return; }
  if (d?.contract?.teamId === p.contract.teamId) cambiarRol(d, 'reserva'); cambiarRol(p, 'titular'); f.baja = null; f.avisos = 0; save.historia.confianza = Math.max(save.historia.confianza, 46); U.anotar('Recuperas tu asiento de titular.'); U.encolar('f1_vuelta', { test, id: b.id }, `f1_vuelta-${r}`);
}

// ---------- temporada ----------
export function comienzoF1(save, U) {
  const w = save.world, p = player(w), h = save.historia, t = w.teams[raceTeamId(p)], nuevo = h.f1?.equipo !== t.id; abrirPuertas(save, nuevo);
  U.encolar(effRole(p) === 'titular' ? 'f1_llegada' : 'f1_reserva', { nuevo });
}
// tres equipos que pueden venir a buscarte: uno de atrás, uno parecido y uno de adelante (también en partidas que ya estaban en F1)
function abrirPuertas(save, nuevo = false) {
  const w = save.world, p = player(w), h = save.historia, t = w.teams[raceTeamId(p)], f = F(save); if (t?.cat !== 'F1' || f.equipo === t.id && !nuevo && !h.puertas.includes(t.id)) return; nuevo ||= f.equipo !== t.id; f.equipo = h.equipo = t.id;
  const L = teamsOf(w, 'F1').filter(x => x.id !== t.id).sort((a, b) => b.car - a.car), k = carRank(w, t.id) - 1, el = (i) => L[cl(i, 0, L.length - 1)].id, set = [...new Set([el(k + 3), el(k), el(k - 3), el(k + 1), el(k - 1), el(0), el(L.length - 1)])].slice(0, 3);
  if (nuevo || h.puertas.includes(t.id)) { h.puertas = set; h.interes = Object.fromEntries(set.map(id => [id, h.interes[id] ?? 14])); }
}
export function antesF1(save, champPos) {
  const h = save.historia, w = save.world, p = player(w), f = F(save); h.sl[w.year] = Math.max(h.sl[w.year] || 0, 40); if (!champPos || !p.contract) return;      // quien corre en F1 conserva la licencia
  const lugar = (carRank(w, raceTeamId(p)) - 1) * 2 + 1.5, m = cl((lugar - champPos) * 2.2, -14, 16) + (champPos === 1 ? 14 : champPos <= 3 ? 7 : 0); for (const id of h.puertas) h.interes[id] = cl(h.interes[id] + m);
  if (effRole(p) === 'titular' && h.confianza < 24 && !f.trato && p.contract.to > w.year) p.salida = w.year;
}
// a quién le abren la puerta: el trato secreto siempre se cumple
export const quiereF1 = (save, id) => save.historia.f1?.trato?.equipo === id && save.historia.f1.trato.firme ? 100 : save.historia.interes[id];
export function mercadoF1(save, market, nR) {
  const h = save.historia, w = save.world, p = player(w), y = w.year + 1; let out = market;
  for (const id of h.puertas) {
    if (id === p.contract?.teamId) continue; const t = w.teams[id], tr = h.f1?.trato, firme = tr?.firme && tr.equipo === id, n = quiereF1(save, id); if (n < 60 || !firme && !vacancies(w, t, y).titular) continue; const ya = out.find(o => o.teamId === id); if (ya?.role === 'titular' && !firme) continue; out = out.filter(o => o !== ya);
    const o = { id: 'of' + (w.nextId++), teamId: id, cat: 'F1', role: 'titular', salary: R(salaryFor(w, p, t, 'titular') * (firme ? 1.25 : 1) / 10) * 10, years: 2, level: 'estandar', interest: +(cl(n, 30, 98) / 100).toFixed(2), rounds: 0, patience: 3, status: 'abierta', year: y, nRaces: nR, historia: true }; o.objectives = makeObjectives(w, id, 'titular', nR, 'estandar'); out.push(o);
    if (!ya || ya.role !== 'titular') { const H = (w.heldSeats[id] = w.heldSeats[id] || { titular: 0, reserva: 0 }); H.titular++; }
  }
  return out.sort((a, b) => (b.cat === 'F1') - (a.cat === 'F1') || (b.role === 'titular') - (a.role === 'titular') || w.teams[b.teamId].prestige - w.teams[a.teamId].prestige);
}
export function cierreF1(save, U) {
  const w = save.world, p = player(w), f = F(save), op = save.offers.filter(o => o.status === 'abierta'), mia = op.find(o => o.renewal && o.role === 'titular'), otra = op.find(o => o.cat === 'F1' && o.role === 'titular' && o.teamId !== p.contract?.teamId), sigue = p.contract && p.contract.to > w.year && effRole(p) === 'titular';
  U.encolar('f1_cierre', { pos: save.history.at(-1)?.champPos || 0, r: otra && f.trato?.firme && otra.teamId === f.trato.equipo ? 'trato' : mia && otra ? 'dos' : mia ? 'renueva' : otra ? 'otra' : sigue ? 'sigue' : p.contract?.to > w.year ? 'banco' : 'fuera', equipo: otra?.teamId || null });
}
export function nuevaF1(save) { const f = save.historia.f1; if (!f) return; Object.assign(f, { rondas: 0, malas: 0, avisos: 0, meta: null, baja: null, trato: null, ajuste: null, dev: { potencia: 0, aero: 0, manejo: 0 } }); }
export function estadoF1(save) {
  const h = save.historia, w = save.world, p = player(w), f = h.f1; const c = h.confianza, tit = effRole(p) === 'titular';
  return { asiento: !tit ? (f?.baja ? 'En el banco: el reserva corre en tu lugar' : 'Piloto reserva') : f?.avisos ? 'Con una advertencia del equipo' : c >= 60 ? 'Firme' : c >= 42 ? 'En observación' : 'En peligro', mal: !tit || !!f?.avisos || c < 42, dev: f?.dev };
}

// ---------- escenas ----------
export function escenasF1(save, c, X) {
  const x = c.ctx || {}, { p, t, E, ING, h, w } = X, f = F(save), mD = companero(save), M = mD ? mD.apellido : 'tu compañero', S = x.id ? w.drivers[x.id] : null, SN = S ? nom(S) : 'el reserva', J = X.rep.jefe.nombre, TR = x.r != null ? pistaDe(save, x.r) : null, GP = TR?.nombre || 'este circuito';
  const v = (L, extra = 0) => L[((x.r ?? temp(save)?.round ?? 0) + w.year + extra) % L.length], rank = carRank(w, t.id), sueldo = p.contract?.salary || 0, key = x.r != null ? claveRonda(save, x.r) : '';
  const dev = (k) => () => { f.dev[k] = +Math.min(1.6, f.dev[k] + .4).toFixed(1); };
  const lugarT = `${rank}.º mejor auto`;
  return {
    f1_llegada: () => ({ t: x.nuevo ? 'Bienvenida a la Fórmula 1' : 'Otra temporada', lugar: 'despacho', l: x.nuevo ? [['jefe', `${J}. Esto es ${t.nombre}: cientos de personas trabajan para que ${M} y tú salgan a pista.`, 'reposo', .5], ['jefe', `Tenemos el ${lugarT} de la parrilla. Lo que espero de ti sale de ahí, no de lo que hiciste en la F2.`, 'brazos_cruzados'], ['jefe', 'Y esto es un negocio. Si rindes, te van a venir a buscar. Si no, tengo un reserva que duerme con el casco puesto. ¿Queda claro?', 'brazos_cruzados']] : [['jefe', `Otro año juntos. Este invierno salió el ${lugarT}.`, 'reposo', .4], ['jefe', `${M} y tú empiezan de cero. El que vaya delante a mitad de año tendrá las piezas nuevas primero.`, 'brazos_cruzados'], ['jefe', '¿Qué quieres de esta temporada?', 'reposo']],
      o: [['«Ganarle a mi compañero.»', { presion: 5, confianza: 3, mate: -8 }, 'Es el único que lleva tu mismo coche. Buena vara de medir.'], ['«Sumar puntos y aprender rápido.»', { presion: -5, confianza: 3 }, 'Los puntos pagan sueldos. Me sirve.'], ['«Que otros equipos me quieran.»', { interes: 5, confianza: -4, presion: 3 }, 'Por lo menos eres sincero. Que te quieran por lo que hagas aquí.']] }),
    f1_reserva: () => ({ t: 'Tercer piloto', lugar: 'despacho', l: [['jefe', `Eres el reserva de ${t.nombre}. No es un premio ni un castigo: es estar listo.`, 'reposo', .2], ['jefe', 'Harás tests con el coche real y te compararé con los titulares. Si uno se baja, te subes tú.', 'brazos_cruzados']], o: [['«Voy a estar listo.»', { confianza: 4 }, 'Eso es todo lo que pido.'], ['«Quiero ese asiento.»', { confianza: 1, presion: 5, interes: 2 }, 'Entonces quítaselo a alguien, con tiempos.']] }),
    f1_quali: () => {
      const D = x.D, mala = x.pos > x.exp + 2, buena = x.pos <= 3 || x.pos < x.exp - 2;
      return { t: mala ? 'Charla después de clasificar' : 'Análisis de la clasificación', lugar: 'box', l: [['ing', mala ? v([`P${x.pos}. Esperábamos estar cerca del ${x.exp}.º. Siéntate, que esto lo arreglamos con datos y no con enojo.`, `P${x.pos} no es nuestro lugar. Antes de que hables con la prensa quiero que veas esto.`, `Largamos ${x.pos}.º. Duele, lo sé. Vamos a ver dónde se fue el tiempo.`]) : buena ? v([`¡P${x.pos}! Con este auto es para enmarcar. Pero los puntos se dan mañana.`, `P${x.pos}. El muro entero gritó. Ahora, a trabajar en la carrera.`, `Largas ${x.pos}.º. Vueltas así las recuerda todo el garaje.`]) : v([`P${x.pos}, donde nos tocaba. Se puede encontrar algo más.`, `Largamos ${x.pos}.º. Ni drama ni fiesta: hay margen.`, `P${x.pos}. Correcto. Vamos curva por curva.`]), 'tableta', mala ? 0 : .5],
        ['ing', textoDiag(D), 'tableta'], ...(x.mate === false && !D.gana ? [['tu', `¿Y ${M} qué está haciendo distinto?`, 'reposo'], ['ing', D.real && D.mate && !D.recta ? (D.c.entra > D.c.sale ? 'Lleva más velocidad al entrar. Prueba a frenar más suave y a soltar el freno antes, para que el auto gire.' : 'Acelera antes a la salida. Espera a tener el auto derecho y abre el gas de una sola vez.') : 'Repite la misma vuelta una y otra vez. Eso es lo que hay que buscar.', 'reposo']] : []), ['ing', '¿Qué tocamos para la carrera?', 'reposo']], o: opcionesAjuste(save, D, key) };
    },
    f1_jefe: () => {
      const solo = (x.r + w.year) % 2 === 0 || h.confianza < 40, alto = x.pos > x.n; const base = solo ? [['jefe', v([`Un minuto a solas, ${p.nombre}.`, `Cierra la puerta. Esto es solo para ti.`, `Antes de que te pongas el casco, escúchame.`]), 'reposo', .2]] : [['jefe', v([`Los dos, por favor. ${M}, ${p.nombre}: esto va para ambos.`, `Reunión corta con mis dos pilotos. ${M} larga con su plan y tú con el tuyo.`, `Quiero que lo escuchen juntos, así nadie dice que no lo sabía.`]), 'brazos_cruzados']];
      return { t: solo ? 'Lo que espera el equipo' : 'Reunión con los dos pilotos', lugar: solo ? 'despacho' : 'muro', presentes: solo || !mD ? [] : ['mate'], l: [...base, ['jefe', `En ${GP} necesito que termines ${x.n === 1 ? 'primero: hay auto para ganar' : `entre los ${x.n} primeros`}${alto ? `. Largas ${x.pos}.º, así que habrá que pasar gente` : ', y largas en buen lugar para hacerlo'}.`, 'brazos_cruzados'], ['jefe', solo ? (h.confianza < 40 ? 'No te voy a mentir: arriba preguntan por ti cada lunes. Dame algo para contestarles.' : 'Si lo haces, el lunes yo tengo la reunión fácil y tú también.') : 'Entre ustedes se corre limpio. Si se tocan y perdemos los dos coches, no quiero escuchar de quién fue la culpa.', solo ? 'reposo' : 'brazos_cruzados']],
        o: solo ? [['«Lo vas a tener.»', { presion: 4, confianza: 2 }, 'Bien. Te tomo la palabra.'], ['«Voy a dar lo que el auto permita.»', { presion: -3 }, 'El auto permite eso que te pedí. Hice las cuentas.'], ['«Necesito la mejor estrategia para mí.»', { confianza: h.confianza >= 60 ? 1 : -3, mate: -6, presion: 2 }, h.confianza >= 60 ? 'La tendrás: paras primero si hace falta.' : 'La estrategia se gana. Hoy va para el que esté delante.']] : [[`«Con ${M}, sin problemas.»`, { mate: 8, confianza: 2 }, 'Así trabajan los equipos que ganan.'], ['«Si estoy más rápido, quiero pasar.»', { mate: -6, presion: 3, interes: 1 }, 'Si estás más rápido te lo diré por radio. No antes.'], ['Asentir y salir', { presion: -2 }, 'Pocas palabras. Mejor.']] };
    },
    f1_post: () => {
      const D = x.D, L = []; let T = 'Análisis de la carrera';
      if (x.dnf && x.motivo) { T = 'Se rompió el auto'; L.push(['ing', `Fue ${x.motivo}. No hiciste nada mal: nos falló a nosotros.`, 'brazos_cruzados'], ['ing', 'Esta noche desarmamos todo. Si aparece un defecto de fábrica, lo cambian en los dos autos.', 'reposo']); }
      else if (x.dnf) { T = 'Un auto menos'; L.push(['ing', 'Lo primero: ¿estás bien?', 'reposo'], ['tu', 'Sí. El auto, no tanto.', 'reposo'], ['ing', 'Los mecánicos ya están con eso. El jefe va a preguntar qué pasó. Yo le doy los datos; la explicación es tuya.', 'brazos_cruzados']); }
      else {
        L.push(['ing', x.pos === 1 ? v([`¡Ganaste en ${GP}! Disfrútalo cinco minutos, que después quiero mostrarte algo.`, `Victoria. ${x.gan ? `Por ${seg1(x.gan)} s. ` : ''}En la fábrica están gritando todavía.`]) : x.pos <= 3 ? `Podio, P${x.pos}. ${x.gan ? `A ${seg1(x.gan)} s de la victoria. ` : ''}Trabajo serio.` : x.pos <= x.exp ? `P${x.pos}, mejor o igual de lo que daba el auto. ${x.del ? `Terminaste a ${seg1(x.del.g)} s de ${x.del.n}.` : ''}` : `P${x.pos}. Hoy el auto daba para el ${x.exp}.º. ${x.del ? `${x.del.n} estaba ahí, a ${seg1(x.del.g)} s.` : ''}`, 'tableta', x.pos <= 3 ? .8 : 0]);
        if (x.m) L.push(['ing', x.ok ? `El jefe pidió ${x.m === 1 ? 'ganar' : `estar entre los ${x.m} primeros`} y cumpliste. Eso queda anotado.` : `El jefe pidió ${x.m === 1 ? 'ganar' : `estar entre los ${x.m} primeros`}. No llegamos, y lo va a recordar.`, 'reposo']);
        if (D?.real) L.push(['ing', textoDiag(D).replace('Comparé tu vuelta con', 'Miré tu mejor vuelta de carrera contra'), 'tableta']);
      }
      L.push(['ing', 'El lunes hablo con la fábrica. ¿Qué les pido?', 'reposo']);
      return { t: T, lugar: x.dnf ? 'box' : 'muro', l: L, o: x.dnf && !x.motivo ? [['«Fue mi error. Pido disculpas.»', { confianza: 4, presion: 3 }, 'Eso lo respeta cualquiera. Vamos a la próxima.'], ['«Fue un incidente de carrera.»', { presion: -2 }, 'Puede ser. Los datos dirán.'], ['Quedarme a ayudar con el auto', { confianza: 6, presion: 1 }, 'Trae guantes. Va a ser una noche larga.']]
        : [['Más velocidad en las rectas', { confianza: 1 }, 'Lo paso a motores y carrocería. Algo llegará para la próxima.', null, dev('potencia')], ['Más apoyo en las curvas rápidas', { confianza: 1 }, 'Aerodinámica ya tiene un fondo en el túnel. Lo empujo.', null, dev('aero')], ['Mejor salida de las curvas lentas', { confianza: 1 }, 'Suspensión y diferencial. Es trabajo fino, pero se nota.', null, dev('manejo')]] };
    },
    f1_director: () => ({ t: 'Citación de dirección de carrera', lugar: 'despacho', l: [['director', x.dsq ? 'La citación es por la descalificación. El reglamento no deja margen en esto.' : x.pen >= 5 ? `La citación es por los ${x.pen} segundos de sanción de hoy.` : `${x.av} avisos por límites de pista en una carrera. Son demasiados.`, 'brazos_cruzados'], ['director', 'No me interesa el espectáculo de la radio. Me interesa que todos lleguen a su casa y que las líneas signifiquen lo mismo para todos.', 'brazos_cruzados'], ['director', '¿Tiene algo que decir?', 'reposo']],
      o: [['«Tiene razón. No va a repetirse.»', { presion: -3, confianza: 2, prensa: -1 }, 'Bien. Queda en una advertencia.'], ['«Otros hicieron lo mismo.»', { presion: 3, prensa: 2 }, 'También los voy a citar. Hoy hablamos de usted.'], ['«Quiero ver las imágenes.»', { presion: 1, confianza: 1 }, 'Aquí están. Mírelas con calma y verá la rueda fuera de la línea.']] }),
    f1_prensa: () => ({ t: 'La prensa de la F1', lugar: 'prensa', l: [['prensa', x.pos && x.pos <= 10 ? `P${x.pos} para empezar el año. ¿Ya hay que hablar de ti?` : 'Un comienzo complicado. ¿La F1 es más dura de lo que parecía?'], ['prensa', `En tu garaje está ${M}. ¿Quién es el número uno en ${t.nombre}?`]],
      o: [['«El cronómetro decide.»', { prensa: 4, presion: 2, mate: -3 }, 'Una frase corta y un titular largo. Gracias.'], ['«Somos un equipo.»', { mate: 8, confianza: 4, prensa: -2 }, 'Respuesta de manual. En tu garaje van a sonreír.'], ['«Pregúntamelo a fin de año.»', { prensa: 6, presion: 5, interes: 2 }, 'Lo vamos a hacer. Queda grabado.']] }),
    f1_patro: () => ({ t: 'El negocio', lugar: 'telefono', l: [['agente', `Esto también es la Fórmula 1: un patrocinador de ${t.nombre} te quiere dos días en un evento. Pagan ${mk(sueldo * .08)}.`], ['agente', 'Pero son los mismos dos días que tenías en el simulador.'], ['tu', '¿Y qué dice el equipo?', 'reposo'], ['agente', 'Que el auto lo pagan ellos. Tú decides.']],
      o: [['Ir al evento', { dinero: R(sueldo * .08), prensa: 5, presion: 3 }, 'Lleva una sonrisa y descansa en el avión.'], ['Quedarme en el simulador', { pieza: 1, confianza: 3, prensa: -3 }, 'Se lo digo con palabras bonitas. A ver si llegan esas décimas.'], ['Un día y un día', { dinero: R(sueldo * .04), pieza: .5, presion: 4 }, 'Media paga y medio trabajo. Vas a terminar muy cansado.']] }),
    f1_renueva: () => ({ t: 'Antes de que llamen otros', lugar: 'despacho', l: [['jefe', 'No suelo hacer esto a mitad de año. Pero sé quién te está mirando y prefiero adelantarme.', 'reposo', .5], ['jefe', `Un año más de contrato y ${mk(sueldo * 1.2)} por temporada. Se firma hoy.`, 'brazos_cruzados'], ['jefe', 'Si sales por esa puerta sin firmar, el precio puede subir. O bajar.', 'reposo']],
      o: [['Firmar', { confianza: 8, presion: -6, interes: -8 }, 'Bienvenido a casa. Ahora, a ganar carreras.', null, () => { const k = p.contract; k.to++; k.salary = R(k.salary * 1.2 / 10) * 10; k.renovado = w.year; }], ['«Quiero esperar a fin de año.»', { interes: 6, confianza: -3, presion: 4 }, 'Estás en tu derecho. Yo también voy a mirar opciones.'], ['«Firmo si soy el número uno.»', h.confianza >= 78 ? { confianza: 4, mate: -20, presion: 6 } : { confianza: -5, mate: -10, presion: 4 }, h.confianza >= 78 ? `Hecho. A ${M} se lo digo yo.` : 'Aquí el número uno lo marca la tabla. Vuelve cuando estés delante.', null, () => { if (h.confianza >= 78) { const k = p.contract; k.to++; k.salary = R(k.salary * 1.2 / 10) * 10; k.renovado = w.year; } }]] }),
    f1_mitad: () => ({ t: 'Revisión de mitad de año', lugar: 'despacho', l: [['jefe', `Mitad de temporada: ${x.pos}.º en el campeonato con el ${lugarT}.`, 'brazos_cruzados'], ['jefe', ['No alcanza. No busco excusas, busco un motivo para que sigas en ese asiento.', 'Ni bien ni mal, y en la Fórmula 1 eso es peligroso. Los pilotos correctos se cambian por otros más baratos.', 'Estás haciendo más de lo que da el coche. La gente que firma los cheques ya sabe tu nombre.'][x.nivel], x.nivel === 2 ? 'reposo' : 'brazos_cruzados', x.nivel === 2 ? .6 : 0], ['jefe', '¿Qué hacemos con la segunda mitad?', 'reposo']],
      o: [['«Dame las piezas nuevas primero.»', x.nivel === 2 ? { pieza: 1, mate: -10, confianza: 1 } : { confianza: -4, presion: 3 }, x.nivel === 2 ? 'Las tienes desde la próxima carrera.' : 'Las piezas van al que suma. Suma.'], ['«Déjame trabajar con mi ingeniero.»', { confianza: 3, presion: -4 }, `Entonces ${ING} y tú tienen la agenda libre esta semana.`], ['«Pídeme más.»', { presion: 9, confianza: 6, interes: 3 }, 'Eso quería oír. Te lo voy a recordar.']] }),
    f1_oferta: () => ({ t: 'Una llamada que no existió', lugar: 'telefono', l: [['emisario', `Hablo de parte de ${E}. Si alguien pregunta, esta conversación nunca pasó.`], ['emisario', 'Para el año que viene queremos cambiar uno de los asientos. Te queremos a ti. Dos temporadas, y un sueldo mejor que el que tienes.'], ['tu', `Tengo contrato con ${t.nombre}.`, 'reposo'], ['emisario', 'Todos tienen contrato. Dime sí ahora y el asiento es tuyo; los abogados se ocupan del resto.']],
      o: [['Cerrar el trato en secreto', { interes: 6, presion: 8 }, 'Perfecto. Ni una palabra, ni siquiera a tu ingeniero. Nos vemos en el mercado.', null, () => { f.trato = { equipo: x.equipo, firme: true, r: temp(save).round - 1, filtra: rnd(w) < .4 }; h.interes[x.equipo] = Math.max(h.interes[x.equipo], 75); }], ['«Hablemos a fin de año.»', { interes: 7, presion: 2 }, 'La puerta queda abierta. No para siempre.', null, () => { f.trato = { equipo: x.equipo, firme: false }; }], ['Contárselo a mi jefe', { confianza: 10, presion: -2, interes: -10 }, 'Qué decepción. Suerte, entonces.', null, () => { f.trato = { equipo: x.equipo, firme: false, leal: true }; const k = p.contract; k.salary = R(k.salary * 1.1 / 10) * 10; }]] }),
    f1_filtro: () => ({ t: 'Se filtró', lugar: 'despacho', l: [['jefe', `Me enteré por un periodista de que hablaste con ${E}. Por un periodista.`, 'brazos_cruzados'], ['jefe', 'No me molesta que te quieran. Me molesta ser el último en saberlo.', 'brazos_cruzados'], ['jefe', '¿Es verdad?', 'reposo']],
      o: [['«Sí. Pero hasta fin de año corro para ti.»', { confianza: -5, presion: 4 }, 'Al menos me lo dices de frente. Entonces corre.'], ['«Son rumores.»', { confianza: -12, presion: 7, prensa: 3 }, 'Tengo la hora de la llamada. No vuelvas a hacer eso.'], ['«Ya no hay trato.»', { confianza: 6, interes: -12, presion: -3 }, 'Bien. Lo que tengas que pedir, me lo pides a mí.', null, () => { if (f.trato) f.trato.firme = false; }]] }),
    f1_orden: () => ({ t: 'Quién ayuda a quién', lugar: 'despacho', l: x.primero ? [['jefe', `Tú estás ${x.pos}.º y ${M}, ${x.pm}.º. En lo que queda, el equipo corre para ti.`, 'reposo', .5], ['jefe', `${M} ya lo sabe. No le gustó, y a ti tampoco te gustaría.`, 'brazos_cruzados'], ['jefe', 'Que valga la pena.', 'reposo']] : [['jefe', `${M} va ${x.pm}.º en el campeonato y tú, ${x.pos}.º. Hacen falta todos los puntos.`, 'brazos_cruzados'], ['jefe', 'Si lo tienes detrás y viene más rápido, te corres. Es una orden, no un favor.', 'brazos_cruzados'], ['tu', '¿Y si el que viene más rápido soy yo?', 'reposo'], ['jefe', 'Entonces pasa y demuéstramelo.', 'reposo']],
      o: x.primero ? [['«Gracias. No voy a fallar.»', { confianza: 4, presion: 5 }, 'Cuento con eso.'], [`«Quiero ganarle a ${M} en pista.»`, { mate: 14, presion: 2, prensa: 3 }, 'Romántico. Mientras traigas los puntos, me da igual.']] : [['«Cuenta conmigo.»', { confianza: 8, mate: 14, interes: -2 }, 'Esto no se olvida.'], ['«Voy a correr mi carrera.»', { confianza: -7, mate: -12, interes: 4, presion: 5 }, 'Otros equipos van a aplaudirte. Yo no.'], ['«Solo si me deben una.»', { confianza: 1, mate: 4 }, 'Te la debemos. Palabra.']] }),
    f1_aviso: () => ({ t: 'Advertencia', lugar: 'despacho', l: [['jefe', 'Siéntate. Hoy me pasé dos horas con la junta y hablamos de ti.', 'brazos_cruzados'], ['jefe', `Los resultados no están. Tenemos un piloto reserva que hace buenos tiempos y sale más barato.`, 'brazos_cruzados'], ['jefe', 'Te conseguí tiempo, no mucho. Otra carrera floja y el que se sube al auto es otro.', 'reposo']],
      o: [['«Dame la próxima carrera.»', { presion: 7, confianza: 3 }, 'La tienes. Es la última que te regalo.'], ['«El auto no acompaña.»', { confianza: -6, presion: 3 }, `${M} lleva el mismo auto.`], ['Pedir ayuda a mi ingeniero', { pieza: .5, confianza: 2, presion: 2 }, `Buena idea. ${ING} se queda contigo hasta que esto salga.`]] }),
    f1_baja: () => ({ t: 'Fuera del auto', lugar: 'despacho', l: [['jefe', `No hay forma linda de decirlo: en las próximas carreras corre ${SN}. Tú pasas a reserva.`, 'brazos_cruzados'], ['tu', '¿Por cuánto tiempo?', 'reposo'], ['jefe', 'Dos carreras, por lo menos. Haz los tests: si tus tiempos son buenos, o si quien te reemplaza no mejora lo tuyo, vuelves.', 'reposo'], ['jefe', 'Esto es un negocio. Hoy te tocó el lado feo.', 'brazos_cruzados']],
      o: [['«Voy a ganarme el asiento otra vez.»', { confianza: 6, presion: -8 }, 'Los tests empiezan esta semana. Demuéstralo ahí.'], ['Llamar a mi representante', { interes: 8, confianza: -4 }, 'Haz lo que tengas que hacer. Mientras tanto, preséntate a los tests.'], ['Irme sin decir nada', { confianza: -3, presion: -3 }, 'Mañana a las nueve, en el simulador.']] }),
    f1_banco: () => ({ t: x.sigue ? 'Una carrera más afuera' : 'Desde el otro lado del muro', lugar: 'muro', l: x.baja ? [['ing', x.sigue ? `${SN} sumó y el jefe quiere verlo una más. Yo no lo decidí.` : `Hoy le hablé por radio a ${SN}. Se me escapó tu nombre dos veces.`, 'tableta', .2], ['ing', x.tests ? (x.g < 1.2 ? 'Tus tiempos de los tests ya están en la mesa del jefe. Son buenos. Sigue así.' : 'Tus tiempos de los tests ya están en la mesa del jefe. Todavía te falta: necesitamos estar a menos del 1,2 % del titular.') : 'Todavía no hiciste ningún test desde que te bajaron. Sin tiempos no tengo con qué defenderte.', 'reposo']] : [['ing', `Los titulares se pasan el día pidiendo cosas. Tú haces preguntas. ${x.tests ? `Van ${x.tests} tests y se nota.` : 'Me gusta, pero quiero verte en un test.'}`, 'tableta', .3], ['ing', '¿Dónde te sirvo esta semana?', 'reposo']],
      o: [['En el simulador', { pieza: .5, confianza: 2 }, 'Mil kilómetros sin salir de la fábrica. Vamos.'], ['Escuchando la radio de carrera', { confianza: 2, presion: -2 }, 'Aquí se aprende lo que nadie explica.'], ['Que mi representante se mueva', { interes: 4, confianza: -2 }, 'Lo entiendo. Yo no escuché nada.']] }),
    f1_vuelta: () => ({ t: 'Tu asiento', lugar: 'estreno', l: [['ing', x.test != null && x.test < 1.2 ? 'Tus tests convencieron al jefe. El auto vuelve a tener tu número.' : `${SN} no mejoró lo tuyo. El auto vuelve a tener tu número.`, 'reposo', .7], ['ing', 'La advertencia se borró. Lo que hagas desde hoy es una hoja nueva.', 'reposo', .3], ['tu', 'No me vuelvo a bajar.', 'pulgar', .8]], o: [['Volver a la pista', { confianza: 4, presion: 4, prensa: 4 }, 'Entonces ponte el casco.']] }),
    f1_cierre: () => ({ t: 'El mercado', lugar: x.r === 'fuera' || x.r === 'banco' ? 'despacho' : 'telefono', l: x.r === 'trato' ? [['agente', `Cumplieron. El contrato de ${E} está en tu bandeja, con todo lo que prometieron por teléfono.`], ['agente', 'Falta tu firma. Cuando firmes, se entera todo el mundo.'], ['tu', 'Que se entere.', 'reposo', .6]]
      : x.r === 'dos' ? [['agente', `Buen problema: ${t.nombre} quiere renovarte y ${E} también te quiere.`], ['agente', 'Mira el auto, el sueldo y con quién vas a compartir garaje. En ese orden.']] : x.r === 'renueva' ? [['agente', `${t.nombre} te ofrece renovar. Terminaste ${x.pos ? `${x.pos}.º` : 'el año'} y quieren seguir.`], ['agente', 'Se puede negociar. Siempre se puede.']] : x.r === 'otra' ? [['agente', `En tu equipo no hay una oferta nueva, pero ${E} llamó esta mañana.`], ['agente', 'Es un asiento de titular. De esos hay muy pocos.']]
      : x.r === 'sigue' ? [['agente', `Tienes contrato y ${t.nombre} lo respeta. Terminaste ${x.pos ? `${x.pos}.º` : 'el año'}.`], ['agente', 'Este año nadie más puso un asiento sobre la mesa. El que viene, que hagan fila.']] : x.r === 'banco' ? [['jefe', 'El año que viene sigues como reserva. El asiento no es tuyo, por ahora.', 'brazos_cruzados'], ['jefe', 'Hay quien volvió desde ahí. Hazlo tú también.', 'reposo']] : [['jefe', 'No vamos a seguir juntos. Gracias por el trabajo.', 'brazos_cruzados'], ['jefe', 'La F1 es así: hoy sobra gente y mañana falta. No desaparezcas.', 'reposo']],
      o: [['Ver las ofertas', { presion: -6 }, 'Tómate tu tiempo. Esto define los próximos años.']] })
  };
}
