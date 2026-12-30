// FORMULA ULTIMATE — Interfaz de los modos: Modo historia, Campeonato, Clasificación y Carrera.
// Pantalla única #modes (cabecera, pestañas y cuerpo) renderizada desde los datos puros; las sesiones se
// disputan con el motor real (startRace({ event })) y sus resultados vuelven a la temporada y se guardan.
import { LLUVIA, nivelLluvia } from '../lluvia.js';
import { TRACKS, TEAMS, N_ACTUALES, lapsForDistance } from '../tracks.js';
import { LENGTHS, CATEGORY, pointsFor, buildCalendar } from './rules.js';
import { sessionGrid, simulateSession, driverStandings, teamStandings, currentEvent, nextSession, eventEntries } from './season.js';
import { NATS, rnd, carRank, player as worldPlayer, teamsOf, raceTeamId, effRole, evaluateObjectives, ability, negoProfile, F2_TEAMS } from './world.js';
import { AJUSTES_F2 } from '../reglajeF2.js';
import * as C from './career.js';
import * as H from './historia.js';
import { formaEquipo, formaPiloto, autoDelDia, averiaSalida } from '../sucesos.js';
import { createDialogo } from './dialogo.js';
import { createChampionship, recordChampionshipSession, standaloneWorld, entriesFor, gridDrivers } from './standalone.js';
import { saveSlot, loadSlot, clearSlot, loadRecords, saveRecord, savedAt } from './save.js';
import { raceEntries } from './bridge.js';
import { crestSVG } from '../crest.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (k) => k >= 1000 ? (k / 1000).toFixed(k >= 10000 ? 1 : 2).replace('.', ',') + ' M€' : Math.round(k || 0) + ' k€';
const fmtLap = (t) => { if (!isFinite(t) || t <= 0) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(3).padStart(6, '0').replace('.', ',')}`; };
const pct = (v) => Math.round(v * 100) + ' %';
const DIFF = ['Novato', 'Profesional', 'Leyenda'];
const ROLE = { titular: 'Titular', reserva: 'Reserva' };
const TYPE = { practice: 'Libres', quali: 'Clasificación', race: 'Carrera' };
const ST_LABEL = { abierta: 'Abierta', aceptada_por_equipo: 'Acordada · lista para firmar', firmada: 'Firmada', rechazada: 'Rechazada', retirada: 'Retirada por el equipo', expirada: 'Expirada', cerrada: 'Cerrada' };

let api = null, dialogo = null;
let view = null;            // { mode, tab, ... }
let cs = null;              // partida del Modo historia
let ch = null;              // campeonato suelto
let flash = null;           // aviso temporal en la pantalla
const marca = { career: null, championship: null };      // versión que tiene esta pestaña: si otra siguió la partida, se toma la suya en vez de pisarla
const leerCs = () => { cs = loadSlot('career'); marca.career = savedAt('career'); }, leerCh = () => { ch = loadSlot('championship'); marca.championship = savedAt('championship'); };
let avisado = false, previo = null;      // previo: calendario del campeonato anterior, para que el nuevo no lo repita
function guardar(kind, d) { const ok = saveSlot(kind, d); marca[kind] = savedAt(kind); if (!ok && !avisado) { avisado = true; api.aviso?.('Este navegador no deja guardar (modo privado o sin espacio). Puedes seguir jugando, pero no cierres esta página: la partida se perdería.'); } return ok; }
// si otra pestaña guardó esta partida, se carga la suya; devuelve true si cambió
function ponerAlDia(kind) { if (savedAt(kind) === marca[kind]) return false; if (kind === 'career') leerCs(); else leerCh(); return true; }
const OTRA = 'Esta partida siguió en otra pestaña: se cargó lo último guardado.';
// resultado de una sesión que ya no corresponde a la partida guardada (la otra pestaña avanzó, o la borró)
const sigueIgual = (S, id, round, key) => !!S && S.id === id && S.round === round && nextSession(currentEvent(S))?.key === key;
const sinRegistrar = (sess, tr, onContinue) => ({ title: `${sess.label} · ${tr.nombre}`, sub: 'La partida siguió en otra pestaña: este resultado no se registró', continueLabel: 'Volver', onContinue });

export function initModes(a) {
  api = a; dialogo = createDialogo({ api, sfx: (k) => api.audio?.uiSfx?.(k) });
  $('#modeBack').onclick = () => { api.audio?.ui(); back(); };
  $('#modeTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; api.audio?.ui(); view.tab = b.dataset.tab; render(); });
  $('#modeBody').addEventListener('click', onAction);
  $('#modeBody').addEventListener('change', onChange);
  return { openStory, openChampionship, openQuali, openRace, continueLast, menuInfo, backdrop, current: () => view?.mode };
}

// ---------- navegación ----------
function open(mode, tab) { view = { mode, tab: tab || null, form: view?.mode === mode ? view.form : null, look: view?.mode === mode ? view.look : null }; api.show('modes'); render(); }
function back() {
  if (view?.sub) { view.sub = null; render(); return; }
  api.toMenu();
}
export function openStory(tab) { leerCs(); open('story', tab || 'resumen'); }
export function openChampionship(tab) { leerCh(); open('champ', tab || 'resumen'); }
export function openQuali() { open('quali'); }
export function openRace(teamId) {
  // desde el Garaje: la carrera se abre con el equipo que se estaba pintando
  if (teamId) { view = { mode: 'race', look: 'auto' }; view.form = null; saveSlot('raceForm', { ...(loadSlot('raceForm') || {}), teamId, pilotId: null, fromGarage: true, cat: TEAMS.concat(api.allTeams()).find(t => t.id === teamId)?.cat === 'F2' ? 'F2' : 'F1' }); }
  open('race');
}
// qué se ve detrás: la maqueta al elegir circuito, el coche elegido al tocar piloto o equipo, tu coche en temporada
function backdrop() {
  if (!view) return null; if (dialogo?.fondo) return dialogo.fondo; const F = view.form, team = (id, cat) => (cat === 'F2' ? F2_TEAMS : api.allTeams()).find(t => t.id === id) || null;
  // eligiendo equipo (primeras ofertas o mercado): el coche de la oferta señalada
  if (view.mode === 'story' && cs && (cs.phase === 'contrato_inicial' || view.tab === 'mercado')) { const o = cs.offers.find(x => x.id === (view.negotiate || view.selOffer) && ['abierta', 'aceptada_por_equipo'].includes(x.status)); if (o) return { team: cs.world.teams[o.loan ? o.loan.toTeamId : o.teamId] }; }
  if (view.mode === 'story') { const p = cs && worldPlayer(cs.world), c = p?.contract; return c ? { team: cs.world.teams[c.loan ? c.loan.toTeamId : c.teamId] } : { k: 'foto' }; }
  if (view.mode === 'champ' && ch) { const c = worldPlayer(ch.world)?.contract; return c ? { team: ch.world.teams[c.teamId], garage: true } : { k: 'foto' }; }
  if (view.look === 'auto' && F) { const t = team(F.teamId, F.cat); if (t) return { team: F.cat === 'F2' ? { ...t, cat: 'F2' } : t, garage: true }; }
  return { k: view.mode === 'champ' ? 'foto' : 'mesa' };
}
function continueLast() {
  const last = loadSlot('last');
  if (last?.mode === 'story' && loadSlot('career')) return openStory();
  { const h = loadSlot('championship'); if (h && !h.season.done && (last?.mode === 'champ' || !loadSlot('career'))) return openChampionship(); }
  if (loadSlot('career')) return openStory();
  if (loadSlot('championship')) return openChampionship();
  return openRace();
}
function markLast(mode) { saveSlot('last', { mode, at: Date.now() }); }
// información para el menú principal (rótulo de próxima ronda y subtítulos del raíl)
function menuInfo() {
  const c = loadSlot('career'), h = loadSlot('championship'), last = loadSlot('last');
  const out = { story: 'Empieza en F2 · contratos y mercado', champ: 'Temporada completa F1 / F2', cont: null, hero: null };
  if (c) {
    const p = worldPlayer(c.world), cat = C.playerCat(c), s = c.seasons[cat], ev = s && currentEvent(s);
    out.story = `${c.world.year} · ${cat} · ${p.contract ? c.world.teams[p.contract.loan ? p.contract.loan.toTeamId : p.contract.teamId].nombre : 'Agente libre'}`;
    const heroStory = ev ? { k: `MODO HISTORIA · ${cat} · RONDA ${ev.round + 1}/${s.events.length}`, title: TRACKS[ev.track].nombre, sub: `${TRACKS[ev.track].pais || ''} · ${p.nombre} ${p.apellido}` } : { k: `MODO HISTORIA · ${({ contrato_inicial: 'ELIGE TU PRIMER EQUIPO', pretemporada: 'PRETEMPORADA', temporada: 'TEMPORADA', mercado: 'MERCADO DE PILOTOS' })[c.phase] || 'TEMPORADA'}`, title: `${p.nombre} ${p.apellido}`, sub: `Temporada ${c.world.year}` };
    if (!last || last.mode === 'story') { out.hero = heroStory; out.cont = 'Modo historia · ' + out.story; }
  }
  if (h) {
    const s = h.season, ev = currentEvent(s);
    out.champ = s.done ? `Terminado · campeón ${h.world.drivers[s.champion]?.apellido || ''}` : `En curso · ${s.cat} · ronda ${s.round + 1}/${s.events.length}`;
    if (!out.hero || last?.mode === 'champ') { if (ev) out.hero = { k: `CAMPEONATO ${s.cat} · RONDA ${ev.round + 1}/${s.events.length}`, title: TRACKS[ev.track].nombre, sub: TRACKS[ev.track].pais || '' }; if (last?.mode === 'champ' || !c) out.cont = 'Campeonato · ' + out.champ; }
  }
  // calendario del monitor del garaje: la temporada que se está jugando
  const S0 = last?.mode === 'champ' && h ? h.season : c ? c.seasons[C.playerCat(c)] : h?.season;
  if (S0?.events) { out.calTitle = `Temporada ${S0.cat || ''}`.trim(); out.calendar = S0.events.map((e, i) => ({ n: TRACKS[e.track].nombre, r: i + 1, next: i === S0.round && !S0.done, done: i < S0.round || S0.done })); }
  if (!out.cont && c) out.cont = 'Modo historia · ' + out.story; else if (!out.cont && h) out.cont = 'Campeonato · ' + out.champ;
  if (h?.season.done && out.cont?.startsWith('Campeonato')) out.cont = c ? 'Modo historia · ' + out.story : null;
  return out;
}

// ---------- render ----------
function setHeader(title, sub, tabs = null) {
  $('#modeTitle').textContent = title; $('#modeSub').textContent = sub || '';
  const nav = $('#modeTabs');
  nav.hidden = !tabs;
  nav.innerHTML = tabs ? tabs.map(([k, l, badge]) => `<button data-tab="${k}" class="${view.tab === k ? 'on' : ''}">${l}${badge ? `<i>${badge}</i>` : ''}</button>`).join('') : '';
  const on = nav.querySelector('.on'); if (on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;   // en el celular las últimas solapas quedaban fuera de la vista
}
function render() {
  if (!view) return;
  const body = $('#modeBody');
  let html = '';
  try {
    if (view.mode === 'story') html = renderStory();
    else if (view.mode === 'champ') html = renderChamp();
    else if (view.mode === 'quali') html = renderQualiSetup();
    else if (view.mode === 'race') html = renderRaceSetup();
  } catch (e) { console.error(e); html = `<div class="m-card"><h3>Error al mostrar la pantalla</h3><p>${esc(e.message)}</p></div>`; }
  { const u = view.mode === 'story' && cs?.inbox ? cs.inbox.filter(m => !m.read).length : 0; if (flash?.kind === 'warn') api.audio?.uiSfx?.('error'); else if (u > (view._unread ?? u)) api.audio?.uiSfx?.('event'); view._unread = u; }
  if (flash) { html = `<div class="m-flash ${flash.kind || ''}">${flash.html}</div>` + html; flash = null; }
  const ox = view.keepScroll ? [body.scrollTop, body.querySelector('.rs-opts')?.scrollTop || 0, body.querySelector('.m-tracks')?.scrollLeft || 0] : [0, 0, 0];
  const af = document.activeElement?.closest?.('#modeBody') ? document.activeElement.dataset : null, afk = af ? (af.act ? `[data-act="${af.act}"]${af.name ? `[data-name="${af.name}"]` : ''}${af.v != null ? `[data-v="${af.v}"]` : ''}${af.id ? `[data-id="${af.id}"]` : ''}` : null) : null;
  body.innerHTML = html; body.classList.toggle('rs-body', !!body.querySelector('.rs'));
  body.scrollTop = ox[0]; { const a = body.querySelector('.rs-opts'), b = body.querySelector('.m-tracks'); if (a) { a.dataset.sc = ''; a.scrollTop = ox[1]; if (view.keepScroll) a.style.animation = 'none'; } if (b) b.scrollLeft = ox[2]; if (view.keepScroll) { const w = body.querySelector('.rs-where'); if (w && view._trk === view.form?.track) w.style.animation = 'none'; } view._trk = view.form?.track; }
  if (afk) body.querySelector(afk)?.focus({ preventScroll: true });
  const s0 = view.mode === 'story' && cs?.seasons?.[C.playerCat(cs)];
  api.onRender?.(view, view.mode === 'story' ? s0 && currentEvent(s0)?.track : view.mode === 'champ' && ch ? currentEvent(ch.season)?.track : view.form?.track);
  view.keepScroll = false;
  if (api.autoEscenas && view.mode === 'story' && (view.tab || 'resumen') === 'resumen') lanzarEscena(350);
}
const say = (html, kind = '') => { flash = { html, kind }; };

// componentes
export const seg = (name, opts, cur) => `<div class="seg m-seg" data-name="${name}">${opts.map(([v, l]) => `<button type="button" data-act="seg" data-name="${name}" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
export const row = (label, ctrl) => `<div class="m-row"><span>${label}</span>${ctrl}</div>`;
const bar = (v, label, cls = '') => `<div class="m-bar ${cls}"><span>${label}</span><i><em style="width:${Math.max(0, Math.min(100, v))}%"></em></i><b>${Math.round(v)}</b></div>`;
const stat = (v, l, hl) => `<div class="m-stat ${hl ? 'hl' : ''}"><b>${v}</b><span>${l}</span></div>`;
const swatch = (t) => crestSVG(t, { size: 20, cls: 'crest m-swc' });
export function trackPicker(cur) {
  return `<div class="m-tracks">${TRACKS.map((t, i) => `<button type="button" data-act="track" data-v="${i}" class="m-track ${i === cur ? 'on' : ''}"><canvas data-map="${i}" width="120" height="70"></canvas><b>${esc(t.nombre)}</b><small>${esc(t.pais || '')}${t.historico ? ' · histórico' : ''}</small></button>`).join('')}</div>`;
}
function drawMaps() { for (const cv of document.querySelectorAll('#modeBody canvas[data-map]')) { const d = TRACKS[+cv.dataset.map]; if (d && api.drawTrackMap) api.drawTrackMap(cv, d, 120, 70); } }
const afterRender = () => requestAnimationFrame(() => { drawMaps(); document.querySelector('#modeBody .m-track.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); });
const HORA_TXT = { dia: 'De día', atardecer: 'Atardecer', crepusculo: 'Crepúsculo', noche: 'De noche' };
const lluviaTxt = (id) => { const x = LLUVIA[id]; return x ? `${nivelLluvia(id)}: ${x[0]} de ${x[1]} GP con lluvia (${Math.round(x[0] / x[1] * 100)} %)` : ''; };
// ficha del circuito elegido: el relieve 3D está detrás, sobre la mesa del garaje
export const whereCard = (def, extra = '') => `<div class="rs-where"><h1>${esc(def.nombre)}</h1><p class="rs-f">${(def.longitudKm || 0).toFixed(3).replace('.', ',')}<i>km</i>${api.curves?.(def) ?? ''}<i>curvas</i>${lapsForDistance(def, 1)}<i>vueltas de GP</i></p><p>${esc(def.pais || '')} · ${HORA_TXT[def.hora] || 'De día'}${def.tipo === 'urbano' ? ' · Urbano' : ''}</p><p class="rs-ll">${lluviaTxt(def.id)}</p>${extra}</div>`;
// ajustes de simulación que comparten todos los modos (se guardan en Ajustes)
const simRow = (label, k, opts, d) => row(label, seg('set:' + k, opts, String(api.getSetting?.(k) ?? d)));
const simRows = (race) => simRow('Clima', 'weather', [['auto', 'Según circuito'], ['seco', 'Seco'], ['nublado', 'Nublado'], ['lluvia', 'Lluvia'], ['variable', 'Variable']], 'auto') + (race ? simRow('Neumáticos', 'startCompound', [['auto', 'El equipo decide'], ['blando', 'Blando'], ['medio', 'Medio'], ['duro', 'Duro']], 'auto') : '') + simRow('Contacto', 'collisions', [['libre', 'Con choques'], ['realista', 'Con sanciones'], ['fantasma', 'Fantasma']], 'libre') + simRow('Daños', 'damage', [['off', 'Sin daños'], ['reducido', 'Reducido'], ['completo', 'Completo']], 'reducido') + (race ? simRow('Imprevistos', 'imprevistos', [['false', 'No'], ['true', 'Sí']], 'false') : '') + (race ? simRow('Desgaste', 'tyreWear', [['off', 'No'], ['x1', '×1'], ['x3', '×3'], ['real', 'Según distancia']], 'x3') : '');

// F2: el coche es único; estos son los únicos ajustes que permite el reglamento
export const filasReglajeF2 = () => `<div class="m-ph"><span>Reglaje de F2</span><small>Mismo coche para todos los equipos</small></div>` + AJUSTES_F2.map(a => simRow(a.name, 'f2_' + a.key, [-2, -1, 0, 1, 2].map(v => [v, v === -2 ? a.menos : v === 2 ? a.mas : v ? (v > 0 ? '+1' : '−1') : 'Base']), '0')).join('');

function standingsTable(s, world, opts = {}) {
  const st = driverStandings(s);
  const pid = world.playerId;
  return `<table class="m-table"><thead><tr><th>Pos.</th><th>Piloto</th><th class="hm">Equipo</th><th>Pts.</th><th class="hm">Vict.</th><th class="hm">Podios</th></tr></thead><tbody>${st.slice(0, opts.limit || 99).map((x, i) => {
    const d = world.drivers[x.id], tid = lastTeamOf(s, x.id), t = world.teams[tid];
    return `<tr class="${x.id === pid ? 'me' : ''}"><td>${i + 1}</td><td>${t ? swatch(t) : ''}${esc(d ? d.nombre[0] + '. ' + d.apellido : x.id)}${x.id === pid ? ' <em class="m-you">TÚ</em>' : ''}</td><td class="hm">${esc(t?.nombre || '—')}</td><td><b>${x.pts}</b></td><td class="hm">${s.stats[x.id]?.wins || 0}</td><td class="hm">${s.stats[x.id]?.podiums || 0}</td></tr>`;
  }).join('')}</tbody></table>`;
}
function lastTeamOf(s, id) {
  for (let i = s.events.length - 1; i >= 0; i--) { const e = s.events[i].entries?.find(x => x.driverId === id); if (e) return e.teamId; }
  return s.lineup.find(x => x.driverId === id)?.teamId;
}
function teamTable(s, world) {
  const st = teamStandings(s);
  return `<table class="m-table"><thead><tr><th>Pos.</th><th>Equipo</th><th>Pts.</th></tr></thead><tbody>${st.map((x, i) => { const t = world.teams[x.id]; return `<tr><td>${i + 1}</td><td>${t ? swatch(t) : ''}${esc(t?.nombre || x.id)}</td><td><b>${x.pts}</b></td></tr>`; }).join('')}</tbody></table>`;
}
function calendarList(s, world) {
  const pid = world.playerId;
  return `<div class="m-cal">${s.events.map((ev, i) => {
    const tr = TRACKS[ev.track];
    const main = ev.sessions.filter(x => x.type === 'race' && x.done && x.result?.order);
    const res = main.map(x => { const w = world.drivers[x.result.order[0]]; const me = puestoTxt(x.result, pid); return `<span>${esc(x.label)}: ${esc(w ? w.apellido : '—')}${me !== '—' ? ` · tú ${me}` : ''}</span>`; }).join('');
    return `<div class="m-cal-ev ${ev.done ? 'done' : i === s.round ? 'next' : ''}"><b>R${String(i + 1).padStart(2, '0')}</b><div><strong>${esc(tr.nombre)}</strong><small>${esc(tr.pais || '')}${ev.sprint ? ' · Fin de semana sprint' : ''}</small>${res ? `<p>${res}</p>` : ''}</div><em>${ev.done ? 'Completada' : i === s.round ? 'Siguiente' : ''}</em></div>`;
  }).join('')}</div>`;
}
function sessionList(ev, s, world) {
  const pid = world.playerId;
  return `<ol class="m-sessions">${ev.sessions.map(x => {
    const next = !x.done && x === nextSession(ev);
    let res = '';
    if (x.done && x.skipped) res = 'Sin disputar';
    else if (x.done && x.result?.order) { const t = puestoTxt(x.result, pid); res = t === '—' ? 'Completada' : t; }
    else if (x.done) res = 'Completada';
    const info = x.type === 'race' ? `${x.laps} vueltas${x.grid ? ` · parrilla ${x.grid.startsWith('reverse') ? 'invertida (top 10)' : 'según clasificación'}` : ''}` : x.format === 'knockout' ? `Q1/Q2/Q3 · ${x.stages.map(v => Math.round(v / 60)).join('/')} min` : `${Math.round(x.duration / 60)} min`;
    return `<li class="${x.done ? 'done' : next ? 'next' : ''}"><b>${esc(x.label)}</b><small>${info}</small><em>${res || (next ? 'Siguiente' : '')}</em></li>`;
  }).join('')}</ol>`;
}

// ---------- evento con el motor real ----------
function buildEvent({ world, season, ev, sess, difficulty, title, onDone, onExit, useGarage = false, seed = 1 }) {
  const ents = eventEntries(season, ev);
  const grid = sess.type === 'race' ? sessionGrid(season, ev, sess, ents.map(e => e.driverId)) : null;
  return {
    trackIdx: ev.track, title, sessionLabel: sess.label, session: sess, timed: sess.type !== 'race', laps: sess.laps,
    entries: raceEntries(world, ents, difficulty), grid, seed, useGarage, onDone, onExit
  };
}
// «P4», o qué pasó si no llegó: en las simuladas quien abandona no está en el orden, en las corridas figura al final
const puestoTxt = (res, id) => (res.dnf || []).includes(id) ? 'Abandono' : (res.dsq || []).includes(id) ? 'Descalificado' : res.order.includes(id) ? 'P' + (res.order.indexOf(id) + 1) : '—';
// diferencia de puntos antes/después de registrar una sesión
const snapshot = (s) => ({ ...s.points });
const diffPts = (s, before) => { const o = {}; for (const [id, v] of Object.entries(s.points)) { const d = v - (before[id] || 0); if (d) o[id] = d; } return o; };
// a cuánto quedaste del ganador (o cuánto le sacaste al segundo) y del que llegó justo delante
function margenes(w, res, pid, pos) {
  const T = res.times, y = T?.[pid], d = pos > 1 ? res.order[pos - 2] : null, t1 = T?.[res.order[pos === 1 ? 1 : 0]], bien = (v) => isFinite(v) && v > 0 && v < 120 ? +v.toFixed(2) : null; if (res.type !== 'race' || !pos || !y) return {};
  const g = d && T[d] ? bien(y - T[d]) : null; return { gan: t1 ? bien(Math.abs(y - t1)) : null, del: g ? { n: w.drivers[d]?.apellido, g } : null };
}
function playerInfo(world, season, sess, res, grid, exp = 0) {
  const p = worldPlayer(world), pid = p.id, tid = lastTeamOf(season, pid);
  const rank = tid ? carRank(world, tid) : 5;
  const expPos = exp || Math.round((rank - 1) * 2 + 1.5);
  const pos = res.order.indexOf(pid) + 1 || null;
  const mate = (season.events[season.round]?.entries || season.lineup).find(e => e.teamId === tid && e.driverId !== pid);
  const matePos = mate ? res.order.indexOf(mate.driverId) + 1 || ((res.dnf || []).includes(mate.driverId) ? 99 : 0) : 0;
  return {
    type: sess.type, pos, expPos, grid: grid ? grid.indexOf(pid) + 1 : null, beatTeammate: matePos ? !!pos && pos < matePos : null,
    warnings: res.player?.warnings || res.warnings?.[pid] || 0, dnf: (res.dnf || []).includes(pid), motivo: res.player?.motivo || null, tactica: res.tactica || null, dsq: (res.dsq || []).includes(pid), lapCv: res.player?.lapCv ?? null, wallHits: res.player?.wallHits || 0, pen: res.player?.penaltySec || 0, tele: res.tele || null, ...margenes(world, res, pid, pos)
  };
}
function resultStats(sess, res, ptsGain, pid, season) {
  const P = res.player || {};
  if (sess.type === 'race') return [
    [P.best ? fmtLap(P.best) : '—', 'Mejor vuelta'],
    [`+${ptsGain[pid] || 0}`, 'Puntos', (ptsGain[pid] || 0) > 0],
    [`${P.warnings || 0} · +${String(P.penaltySec || 0).replace('.', ',')} s`, 'Avisos · sanción'],
    [`${season.points[pid] || 0}`, 'Puntos en el campeonato']
  ];
  return [[fmtLap(P.best), 'Mejor vuelta válida'], [`${P.validLaps || 0}/${P.laps || 0}`, 'Vueltas válidas'], [res.stages?.length > 1 ? res.stages.map(s => s.label).filter(l => s_has(res, l, pid)).pop() || '—' : TYPE[sess.type], 'Tanda alcanzada']];
}
const s_has = (res, label, pid) => res.stages.find(s => s.label === label)?.order.includes(pid);

// ======================================================================
// MODO HISTORIA
// ======================================================================
// ---------- escenas y planes de la historia ----------
let espera = 0;
function lanzarEscena(ms = 0) {
  if (!cs || dialogo.abierto || espera || !H.pendiente(cs)) return;
  espera = setTimeout(() => {
    espera = 0; if (!cs || view?.mode !== 'story' || !document.querySelector('#modes.show') || dialogo.abierto) return;
    if (document.querySelector('.m-signing')) return lanzarEscena(400);
    const g = H.escena(cs); if (!g) { cs.historia.cola.shift(); persistCareer(); return; }
    const w = cs.world; dialogo.abrir(g, { equipo: w.teams[g.equipo], rival: w.teams[g.rivalEquipo] }, (i) => { if (ponerAlDia('career')) { say(OTRA, 'warn'); return null; } const r = H.resolver(cs, i); persistCareer(); if (H.pendiente(cs)) dialogo.adelantar(H.escena(cs)); return r; }, () => { if (view?.mode === 'story' && document.querySelector('#modes.show')) { view.tab = 'resumen'; render(); if (cs && H.pendiente(cs)) lanzarEscena(250); } });
  }, ms);
}
const chipsFx = (l) => (l || []).filter(x => Math.abs(x[1]) >= .2).map(([n, v, ok]) => `<i class="${ok ? 'si' : 'no'}">${n} ${v > 0 ? '▲' : '▼'}</i>`).join('');
// el camino a la F1: superlicencia, puertas abiertas, confianza y presión
function caminoCard() {
  const e = H.estado(cs); if (!e || !e.enF2) return e ? estadoF1(e) : '';
  const falta = Math.max(0, H.SL_MIN - e.slFin);
  return `<div class="m-card hi-camino"><span class="m-k">CAMINO A LA F1</span>
    <div class="hi-sl"><b>${e.slFin}<small>/${H.SL_MIN}</small></b><div><span>Superlicencia ${cs.phase === 'mercado' ? 'final' : 'si la temporada terminara hoy'}</span><i class="hi-bar"><u style="width:${Math.min(100, e.slFin / H.SL_MIN * 100)}%"></u></i><small>${falta ? `Te faltan ${falta}: un ${H.SL_F2.reduce((a, v, i) => e.sl + v >= H.SL_MIN ? i + 1 : a, 0)}.º puesto final o mejor te da los puntos.` : 'Puntos suficientes para ser titular en F1.'}</small></div></div>
    ${puertasHtml(e.puertas)}
    <div class="hi-dos">${bar(e.confianza, 'Confianza del equipo')}${bar(e.presion, 'Presión', e.presion >= 65 ? 'mal' : '')}</div>
    ${e.pos ? `<p class="hi-riv">Tú <b>P${e.pos}</b> · ${esc(e.rivalD?.apellido || 'Tu rival')} <b>P${e.rivalPos}</b> en el campeonato</p>` : ''}</div>`;
}
const puertasHtml = (L) => `<div class="hi-puertas">${L.map(({ t, n }) => `<div>${crestSVG(t, { size: 30 })}<span>${esc(t.nombre)}</span><i class="hi-bar"><u style="width:${n}%"></u></i><b>${n >= 60 ? 'Quiere ficharte' : n >= 42 ? 'Te sigue de cerca' : n >= 25 ? 'Te observa' : 'Sin interés'}</b></div>`).join('')}</div>`;
const estadoF1 = (e) => `<div class="m-card hi-camino"><span class="m-k">TU LUGAR EN LA F1</span>${e.f1 ? `<p class="hi-riv">Tu asiento: <b class="${e.f1.mal ? 'mal' : ''}">${esc(e.f1.asiento)}</b></p><span class="m-k">OTROS EQUIPOS</span>${puertasHtml(e.puertas)}` : ''}<div class="hi-dos">${bar(e.confianza, 'Confianza del equipo')}${bar(e.presion, 'Presión', e.presion >= 65 ? 'mal' : '')}</div></div>`;
// el auto de este fin de semana: igual en la clasificación y en la carrera, y el equipo te juzga según lo que da hoy
const finde = (s, ev) => `${cs.world.seed}|${s.id}|${ev.round}`;
function hoy(s, ev) { const w = cs.world, id = raceTeamId(worldPlayer(w)) || worldPlayer(w).tempSeat, cat = w.teams[id]?.cat; return id ? autoDelDia(finde(s, ev), teamsOf(w, cat).map(t => ({ id: t.id, car: t.car })), id, cat === 'F2') : null; }
function conForma(s, ev, L) { return L.map(e0 => { const e = e0.isPlayer || e0.skill == null ? e0 : { ...e0, skill: +Math.min(.995, e0.skill + formaPiloto(finde(s, ev), e0.driverId)).toFixed(4) }; const t = e.team, d = formaEquipo(finde(s, ev), t.id, t.cat === 'F2'); if (t.cat === 'F2') return { ...e, team: { ...t, trabajo: +((t.trabajo ?? 85) + d).toFixed(1) } }; const k = 1 + d / 100; return { ...e, team: { ...t, potencia: +(t.potencia * k).toFixed(1), aero: +(t.aero * k).toFixed(1), manejo: +(t.manejo * k).toFixed(1) } }; }); }
const ratingDia = (s, ev) => { const f = C.ratingFn(cs), k = finde(s, ev), E = Object.fromEntries(eventEntries(s, ev).map(e => [e.driverId, e.teamId])); return (id, t) => f(id, t) + (id === cs.world.playerId && t === 'race' ? H.bonoF1(cs) : 0) + (E[id] ? formaEquipo(k, E[id], cs.world.teams[E[id]]?.cat === 'F2') * .6 : 0); };
// averías de la clasificación o cambios de motor y caja: largan al fondo (solo en la carrera principal)
function averias(s, ev, sess, ids) { if (sess?.type !== 'race' || sess.kind === 'sprint') return {}; const w = cs.world, yo = w.playerId, t = raceTeamId(worldPlayer(w)) || worldPlayer(w).tempSeat, r = t ? carRank(w, t) : 5; return averiaSalida(finde(s, ev), ids, yo, r <= 3 ? 0 : r <= 7 ? 1 : 2); }
function parrilla(s, ev, sess, ids) { const g = sessionGrid(s, ev, sess, ids), a = averias(s, ev, sess, ids); return [...g.filter(id => !a[id]), ...g.filter(id => a[id])]; }
function diaCard(sess, s, ev) {
  if (!sess || !cs.historia) return ''; const h = hoy(s, ev); if (!h) return ''; const a = averias(s, ev, sess, eventEntries(s, ev).map(e => e.driverId))[cs.world.playerId];
  const t = h.dif >= 2 ? 'El auto vino muy bien este fin de semana' : h.dif === 1 ? 'El auto está un poco mejor que lo normal' : h.dif === 0 ? 'El auto está donde siempre' : h.dif === -1 ? 'Hoy el auto está un poco por debajo' : 'Fin de semana difícil: al auto le falta ritmo';
  return `<div class="hi-dia"><span class="m-k">EL AUTO HOY</span><p>${t}. <b>El equipo espera un ${h.exp}.º puesto</b>${h.dif ? ` (lo normal sería ${h.normal}.º)` : ''}.</p>${a ? `<p class="mal"><b>Problema mecánico: ${esc(a)}.</b> Vas a largar desde el fondo; el equipo lo sabe y lo tiene en cuenta.</p>` : ''}</div>`;
}
function planCard(sess, s, ev) {
  if (sess?.type !== 'race' || !cs.historia) return ''; const ids = eventEntries(s, ev).map(e => e.driverId), P = H.planes(cs, sess, parrilla(s, ev, sess, ids)); if (!P) return '';
  return `<div class="hi-plan" role="group" aria-label="Plan de carrera"><span class="m-k">PLAN DE CARRERA</span>${P.lista.map((r, i) => `<button type="button" data-act="plan" data-v="${i}" class="${P.sel === i ? 'on' : ''}" aria-pressed="${P.sel === i}"><small>${r.x ? 'Ambicioso' : 'Prudente'}</small><b>${esc(H.retoTexto(r))}</b></button>`).join('')}</div>`;
}
const escenaCard = () => { const g = cs.historia && H.escena(cs); return g ? `<div class="m-card m-alert hi-esc"><span class="m-k">ESCENA PENDIENTE</span><h3>${esc(g.t)}</h3><div class="m-btns"><button class="cta" data-act="escena"><b>Continuar la historia</b></button></div></div>` : ''; };
function infoHistoria(p, sess, res) { const r = cs.historia && res.order.indexOf(cs.historia.rivalId); return { ...p, kind: sess.kind, key: sess.key, rivalPos: r >= 0 ? r + 1 : null }; }
function registrar(key, sess, res, pinfo) { let h = null; const ok = C.recordPlayerSession(cs, key, res, pinfo, () => { h = H.trasSesion(cs, infoHistoria(pinfo, sess, res)); }); return { ok, h }; }

function persistCareer() { guardar('career', cs); markLast('story'); }
const legacyNote = (kind) => `<div class="m-card m-alert m-legacy"><span class="m-k">PARRILLA ANTERIOR</span><h3>Esta partida usa los equipos ficticios de versiones anteriores</h3><p>Sigue siendo jugable tal cual. Las partidas nuevas usan los equipos y pilotos reales de la temporada 2026 de F1 y F2.</p><div class="m-btns"><button class="btn ghost danger" data-act="${kind === 'story' ? 'deleteCareer' : 'champDelete'}">Empezar de nuevo con la parrilla real</button></div></div>`;
function renderStory() {
  if (!cs) return renderNewCareer();
  return (cs.legacyGrid ? legacyNote('story') : '') + renderStoryInner();
}
function renderStoryInner() {
  const w = cs.world, p = worldPlayer(w), cat = C.playerCat(cs);
  const unread = cs.inbox.filter(m => !m.read).length;
  const openOffers = cs.offers.filter(o => ['abierta', 'aceptada_por_equipo'].includes(o.status)).length;
  if (cs.phase === 'contrato_inicial') {
    setHeader('Modo historia', `${p.nombre} ${p.apellido} · primeras ofertas en F2`);
    afterRender();
    return `<div class="m-intro"><span class="m-k">TEMPORADA ${w.year} · DEBUT EN FÓRMULA 2</span><h3>Elige tu primer equipo</h3><p>Tres equipos reales de la parrilla de F2 quieren contar contigo. Cada uno negocia a su manera: los grandes pagan mejor y apenas ceden; los pequeños son flexibles pero tienen menos presupuesto. Los objetivos dependen de su coche y del calendario y quedan fijados al firmar.</p><p class="m-note">Tu piloto es ficticio; equipos y rivales son los de la temporada 2026. Los logotipos son marcas de sus titulares.</p></div>${offerCards(cs.offers)}`;
  }
  const tabs = [['resumen', 'Resumen'], ['equipo', 'Equipo y contrato'], ['perfil', 'Perfil'], ['clasif', 'Clasificación'], ['calendario', 'Calendario'], ['mensajes', 'Mensajes', unread || null], ['mercado', 'Mercado', cs.phase === 'mercado' ? openOffers || null : null], ['evaluacion', 'Evaluación'], ['historial', 'Historial']];
  setHeader('Modo historia', `${p.nombre} ${p.apellido} · ${w.year} · ${cat}`, tabs);
  afterRender();
  switch (view.tab) {
    case 'equipo': return storyTeam();
    case 'perfil': return storyProfile();
    case 'clasif': return storyStandings();
    case 'calendario': return calendarList(cs.seasons[view.catView || cat], w);
    case 'mensajes': return storyInbox();
    case 'mercado': return storyMarket();
    case 'evaluacion': return storyEvaluation();
    case 'historial': return storyHistory();
    default: return storyOverview();
  }
}
function renderNewCareer() {
  setHeader('Modo historia', 'Nueva carrera profesional');
  const f = view.form || (view.form = { nombre: '', apellido: '', nat: 'Argentina', num: 27, calendar: 'reducido', length: 'corta', difficulty: 1, sprints: 1 });
  return `<div class="m-grid2"><div class="m-card"><span class="m-k">TU PILOTO</span><h3>Debut en Fórmula 2</h3>
    <label class="m-field"><span>Nombre</span><input data-f="nombre" maxlength="16" value="${esc(f.nombre)}" placeholder="Nombre"></label>
    <label class="m-field"><span>Apellido</span><input data-f="apellido" maxlength="18" value="${esc(f.apellido)}" placeholder="Apellido"></label>
    <label class="m-field"><span>Nacionalidad</span><select data-f="nat">${NATS.map(n => `<option ${n === f.nat ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="m-field"><span>Dorsal (2–99)</span><input data-f="num" type="number" min="2" max="99" value="${f.num}"></label>
  </div><div class="m-card"><span class="m-k">TEMPORADA</span><h3>Formato</h3>
    ${row('Calendario', seg('calendar', [['completo', `Completo · ${N_ACTUALES}`], ['reducido', `Reducido · ${buildCalendar(N_ACTUALES, 'reducido').length}`]], f.calendar))}
    ${row('Duración', seg('length', Object.entries(LENGTHS).map(([k, v]) => [k, v.label]), f.length))}
    ${row('Rivales', seg('difficulty', DIFF.map((l, i) => [i, l]), f.difficulty))}
    ${row('Sprints F1', seg('sprints', [[1, 'Sí'], [0, 'No']], f.sprints))}
    <p class="m-note">Empiezas en F2 con atributos de debutante. Tu reputación, tu rendimiento medido y tu potencial evolucionan por separado según lo que hagas en pista. Los puntos no cambian con el calendario; los objetivos de porcentaje y podios se ajustan al número de carreras.</p>
    <button class="cta wide" data-act="newCareer"><b>Empezar carrera</b></button></div></div>`;
}
// ---------- identidad de equipo (tarjetas, cabeceras y comparativa) ----------
const LEVEL_TXT = ['', 'Modesto', 'Media parrilla', 'Competitivo', 'Aspirante', 'Élite'];
// F2: nivel estructural e historial del equipo · F1: nivel competitivo actual según su coche en la parrilla
const teamLevel = (t) => {
  if (t.nivel) return t.nivel;
  if (t.cat === 'F1' && cs?.world?.teams?.[t.id]) { const w = cs.world, n = teamsOf(w, 'F1').length; return 5 - Math.floor((carRank(w, t.id) - 1) * 5 / n); }
  return Math.max(1, Math.min(5, Math.round((t.prestige - 30) / 13)));
};
const levelBar = (n) => `<span class="tc-lvl" role="img" aria-label="Nivel ${n} de 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
const pips = (n, max = 4) => `<span class="tc-pips" role="img" aria-label="Paciencia ${Math.max(0, n)} de ${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const teamVars = (t) => `--t1:${t.c1};--t2:${t.c2};--t3:${t.c3 || t.c2}`;
// palmarés verificado (solo se muestra si el dato existe; los equipos sin títulos lo dicen expresamente)
function honours(t) {
  const fmt = (n, one, many) => n ? `${n} ${n === 1 ? one : many}` : '';
  if (t.cat === 'F1' && typeof t.titulosConstructores === 'number') {
    const parts = [fmt(t.titulosConstructores, 'título de constructores', 'títulos de constructores'), fmt(t.titulosPilotos || 0, 'de pilotos', 'de pilotos')].filter(Boolean);
    return parts.length ? 'Mundial: ' + parts.join(' · ') : 'Sin títulos mundiales';
  }
  if (t.cat === 'F2' && typeof t.titulosEquipos === 'number') {
    const parts = [fmt(t.titulosEquipos, 'título de equipos', 'títulos de equipos'), fmt(t.titulosPilotos || 0, 'título de pilotos', 'títulos de pilotos')].filter(Boolean);
    return parts.length ? 'F2: ' + parts.join(' · ') : 'Sin títulos en F2';
  }
  return '';
}
function teamMeta(t) {
  const out = [];
  if (t.sede) out.push(esc(t.sede));
  if (t.fundado) out.push(`Fundado en ${t.fundado}`);
  else if (t.debut) out.push(`En F1 desde ${t.debut}`);
  if (t.motor) out.push(`Motor ${esc(t.motor)}`);
  return out.map(x => `<span>${x}</span>`).join('');
}
function teamBand(t, kicker, status = '') {
  return `<div class="tc-band" style="${teamVars(t)}"><div class="tc-stripe"></div><span class="tc-code" aria-hidden="true">${esc(t.codigo || t.abrev || '')}</span>
    ${crestSVG(t, { size: 76, cls: 'crest tc-badge' })}<div class="tc-kick"><span>${kicker}</span>${status ? `<em>${status}</em>` : ''}</div></div>`;
}
function teamHead(w, t) {
  const lvl = teamLevel(t), h = honours(t);
  return `<div class="tc-head"><h3>${esc(t.nombre)}</h3>${t.oficial && t.oficial !== t.nombre ? `<p class="tc-official">${esc(t.oficial)}</p>` : ''}
    <div class="tc-meta">${teamMeta(t)}</div>
    <div class="tc-tier">${levelBar(lvl)}<b>${LEVEL_TXT[lvl]}</b>${t.proyeccion || t.perfil ? `<span>${esc(t.proyeccion || t.perfil)}</span>` : ''}</div>
    ${h ? `<p class="tc-honours">${h}</p>` : ''}</div>`;
}
const OFFER_TAG = (o) => o.renewal ? 'Renovación' : o.isLoan ? 'Propuesta de cesión' : o.returnFromLoan ? 'Regreso de cesión' : o.permanent ? 'Fichaje en propiedad' : o.initial ? 'Oferta de debut' : o.role === 'reserva' ? 'Oferta de reserva' : 'Oferta';
function offerCards(list) {
  const w = cs.world;
  if (!list.length) return `<div class="m-card"><p>No hay ofertas.</p></div>`;
  const live = list.filter(o => ['abierta', 'aceptada_por_equipo'].includes(o.status));
  if (!view.selOffer || !live.some(o => o.id === view.selOffer)) view.selOffer = live[0]?.id || null;
  const cards = `<div class="m-offers">${list.map(o => {
    const t = w.teams[o.teamId], lt = o.loan ? w.teams[o.loan.toTeamId] : null, rt = lt || t;
    const isLive = ['abierta', 'aceptada_por_equipo'].includes(o.status);
    const neg = view.negotiate === o.id && isLive;
    const np = negoProfile(t);
    const n = teamsOf(w, rt.cat).length, rank = carRank(w, rt.id);
    const y0 = o.year || w.year, y1 = y0 + (o.years || 1) - 1;
    const sel = isLive && view.selOffer === o.id;
    return `<article class="m-offer tc ${isLive ? '' : 'closed'} ${sel ? 'is-sel' : ''} ${o.status === 'aceptada_por_equipo' ? 'is-agreed' : ''}" data-act="selOffer" data-id="${o.id}" style="${teamVars(t)}" aria-selected="${sel}">
      ${teamBand(t, `${t.cat} · ${OFFER_TAG(o)}`, ST_LABEL[o.status] || o.status)}
      ${teamHead(w, t)}
      <div class="tc-deal">
        <div><span>Rol</span><b>${ROLE[o.role]}</b><small>${lt ? `cedido a ${esc(lt.nombre)} (${lt.cat})` : o.role === 'reserva' ? 'tests y sustituciones' : 'asiento de carrera'}</small></div>
        <div><span>Duración</span><b>${o.years} ${o.years === 1 ? 'temporada' : 'temporadas'}</b><small>${y0 === y1 ? y0 : `${y0}–${y1}`}</small></div>
        <div class="tc-money"><span>Salario</span><b>${money(o.salary)}</b><small>por temporada</small></div>
      </div>
      <div class="tc-facts">
        <div class="tc-fact"><span>${rt.cat === 'F2' ? 'Trabajo de equipo' : 'Coche'} ${y0} (${rt.cat})</span><i class="tc-meter"><u style="width:${Math.round((n - rank + 1) / n * 100)}%"></u></i><b>${rank}.º de ${n}</b></div>
        <div class="tc-fact"><span>Interés del equipo</span><i class="tc-meter"><u style="width:${Math.round((o.interest || .5) * 100)}%"></u></i><b>${pct(o.interest || .5)}</b></div>
      </div>
      ${lt ? `<p class="tc-loan">Cesión: correrías en <b>${esc(lt.nombre)}</b> como ${ROLE[o.loan.role].toLowerCase()} hasta ${o.loan.until}; después vuelves como ${o.loan.returnRole}${o.loan.permanentOption ? ' (con opción de fichaje en propiedad)' : ''}.</p>` : ''}
      <div class="tc-obj"><h4>Objetivos <small>${o.level === 'conservador' ? 'conservadores' : o.level === 'ambicioso' ? 'ambiciosos' : 'estándar'}</small></h4>${(o.objectives || []).map(x => `<p><span>${esc(x.label)}</span><b>${C.fmtTarget(x)}</b></p>`).join('')}</div>
      <div class="tc-nego n-${t.negocio || 'f1'}"><div><span>Negociación</span><b>${esc(np.label)}</b></div>${isLive ? `<div><span>Paciencia</span>${pips(o.patience ?? np.patience)}</div>` : ''}</div>
      ${t.historia ? `<details class="tc-hist" ${sel ? 'open' : ''}><summary>Historia del equipo</summary><p>${esc(t.historia)}</p></details>` : ''}
      <ul class="tc-clauses"><li>Prima de firma ${money((o.salary || 0) * .1)}</li><li>Prima por podio ${money((o.salary || 0) * .02)}</li><li>Rescisión ${money((o.salary || 0) * (o.years || 1) * .8)}</li>${o.role === 'titular' ? '<li>Despido posible con &lt; 25 % de objetivos</li>' : ''}${(o.years || 1) >= 2 ? '<li>Opción de renovación</li>' : ''}</ul>
      ${neg ? negotiationPanel(o) : ''}
      ${isLive ? `<footer>${o.isLoan ? `<button class="cta" data-act="sign" data-id="${o.id}"><b>Aceptar cesión</b></button><button class="btn" data-act="refuseLoan" data-id="${o.id}">Pedir salir del equipo</button>` : `<button class="cta" data-act="sign" data-id="${o.id}"><b>${o.status === 'aceptada_por_equipo' ? 'Firmar lo acordado' : 'Firmar'}</b></button>${!neg && o.status === 'abierta' ? `<button class="btn" data-act="negotiate" data-id="${o.id}">Negociar</button>` : ''}<button class="btn ghost" data-act="reject" data-id="${o.id}">Rechazar</button>`}</footer>` : ''}
    </article>`;
  }).join('')}</div>`;
  return cards + (live.length >= 2 ? offerCompare(live) : '');
}
// comparativa de las ofertas abiertas: la seleccionada se resalta; el mejor valor de cada fila se marca
function offerCompare(list) {
  const w = cs.world;
  const rows = [
    ['Rol', o => ROLE[o.role] + (o.loan ? ' (cesión)' : ''), null],
    ['Salario / temporada', o => money(o.salary), o => o.salary],
    ['Duración', o => `${o.years} temp.`, null],
    ['Coche (F2: equipo)', o => { const rt = w.teams[o.loan ? o.loan.toTeamId : o.teamId]; return `${carRank(w, rt.id)}.º ${rt.cat}`; }, o => { const rt = w.teams[o.loan ? o.loan.toTeamId : o.teamId]; return (rt.cat === 'F1' ? 100 : 0) - carRank(w, rt.id); }],
    ['Nivel del equipo', o => LEVEL_TXT[teamLevel(w.teams[o.teamId])], o => teamLevel(w.teams[o.teamId])],
    ['Interés', o => pct(o.interest || .5), o => o.interest || .5],
    ['Paciencia', o => pips(o.patience ?? 0), o => o.patience ?? 0],
    ['Objetivo de campeonato', o => { const x = (o.objectives || []).find(v => v.type === 'champPos'); return x ? C.fmtTarget(x) : '—'; }, null]
  ];
  return `<section class="tc-compare" aria-label="Comparativa de ofertas"><h4>Comparativa <small>Toca una tarjeta para destacarla</small></h4><div class="tc-cmp-wrap"><table><thead><tr><th></th>${list.map(o => { const t = w.teams[o.teamId]; return `<th class="${o.id === view.selOffer ? 'sel' : ''}" style="${teamVars(t)}" data-act="selOffer" data-id="${o.id}">${crestSVG(t, { size: 26, cls: 'crest' })}<span>${esc(t.nombre)}</span></th>`; }).join('')}</tr></thead><tbody>${rows.map(([label, fmt, score]) => {
    const best = score ? Math.max(...list.map(score)) : null;
    return `<tr><th>${label}</th>${list.map(o => `<td class="${o.id === view.selOffer ? 'sel' : ''} ${score && score(o) === best && list.length > 1 ? 'best' : ''}">${fmt(o)}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table></div></section>`;
}
// celebración de fichaje: distintivo, colores del equipo y datos clave del contrato
function signingFanfare(t, o) {
  if (!t) return;
  document.querySelector('.m-signing')?.remove();
  const el = document.createElement('div');
  el.className = 'm-signing';
  el.style.cssText = teamVars(t);
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `Fichaje confirmado: ${t.nombre}`);
  el.innerHTML = `<div class="m-sg-rays"></div><div class="m-sg-card"><div class="m-sg-band"></div>${crestSVG(t, { size: 120, cls: 'crest m-sg-crest' })}<span class="m-k">FICHAJE CONFIRMADO · ${t.cat} · ${o.year || ''}</span><h2>${esc(t.nombre)}</h2><div class="m-sg-deal"><span><small>Rol</small>${ROLE[o.role] || ''}</span><span><small>Duración</small>${o.years} temporada${o.years === 1 ? '' : 's'}</span><span><small>Salario</small>${money(o.salary)}</span></div><small class="m-sg-tap">Toca para continuar</small></div>`;
  document.body.appendChild(el);
  try { window.dispatchEvent(new CustomEvent('fu-sfx', { detail: 'sign' })); } catch (e) { /* sin audio */ }
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 350); };
  el.addEventListener('pointerdown', close); setTimeout(close, 3600);
}
function negotiationPanel(o) {
  const f = view.negForm || (view.negForm = { salary: Math.round(o.salary * 1.1 / 10) * 10, years: o.years, level: o.level, role: o.role });
  const t = cs.world.teams[o.teamId], np = negoProfile(t);
  const last = view.negResult && view.negResult.id === o.id ? view.negResult : null;
  return `<div class="m-neg"><div class="m-neg-head"><span class="m-k">Tu contrapropuesta</span><div class="m-neg-pat"><small>Paciencia de ${esc(t.nombre)}</small>${pips(o.patience)}</div></div>
    <p class="m-neg-stance">${esc(np.label)}. Oferta actual: <b>${money(o.salary)}</b> · ${o.years} temp. · objetivos ${{ conservador: 'conservadores', ambicioso: 'ambiciosos' }[o.level] || 'estándar'}.</p>
    ${row('Salario (k€ / temporada)', `<input type="number" data-nf="salary" min="10" step="10" value="${f.salary}" inputmode="numeric">`)}
    ${row('Duración', seg('n_years', [[1, '1'], [2, '2'], [3, '3']], f.years))}
    ${t.cat === 'F1' ? row('Rol', seg('n_role', [['titular', 'Titular'], ['reserva', 'Reserva']], f.role)) : ''}
    ${row('Objetivos', seg('n_level', [['conservador', 'Conservadores'], ['estandar', 'Estándar'], ['ambicioso', 'Ambiciosos']], f.level))}
    ${last ? `<div class="m-neg-res ${last.result}"><b>${{ acepta: 'El equipo acepta', contraoferta: 'Contraoferta del equipo', rechaza: 'Negociación rota', cerrada: 'Oferta cerrada' }[last.result]}</b>${(last.notes || []).map(n => `<small>${esc(n)}</small>`).join('')}</div>` : ''}
    <div class="m-neg-act"><button class="cta" data-act="sendNeg" data-id="${o.id}"><b>Enviar propuesta</b></button><button class="btn ghost" data-act="cancelNeg">Cerrar</button></div></div>`;
}
function storyOverview() {
  const w = cs.world, p = worldPlayer(w), cat = C.playerCat(cs), s = cs.seasons[cat];
  const racing = C.playerRacing(cs);
  const st = driverStandings(s), myPos = st.findIndex(x => x.id === p.id) + 1;
  const team = p.contract ? w.teams[p.contract.teamId] : null, rteam = racing ? w.teams[racing.teamId] : team && p.contract.loan ? w.teams[p.contract.loan.toTeamId] : team;
  let main = '';
  const pend = cs.inbox.filter(m => m.action?.type === 'replacement' && m.action.status === 'pendiente');
  const pendHtml = pend.map(m => `<div class="m-card m-alert"><span class="m-k">OPORTUNIDAD · ${esc(m.from)}</span><h3>${esc(m.subject)}</h3><p>${esc(m.body)}</p><div class="m-btns"><button class="cta" data-act="replace" data-id="${m.id}" data-v="1"><b>Aceptar el asiento</b></button><button class="btn" data-act="replace" data-id="${m.id}" data-v="0">Rechazar</button></div></div>`).join('');
  if (cs.phase === 'pretemporada') {
    const m = cs.inbox.find(x => x.kind === 'pretemporada' && x.year === w.year);
    main = `<div class="m-card m-hero"><span class="m-k">PRETEMPORADA ${w.year}</span><h3>${rteam ? esc(rteam.nombre) : 'Sin equipo'}</h3><p>${m ? esc(m.body) : 'Empiezas el año sin asiento. Los equipos siguen tu trabajo durante la temporada.'}</p><button class="cta" data-act="beginSeason"><b>Comenzar temporada ${w.year}</b></button></div>`;
  } else if (cs.phase === 'mercado') {
    const h = cs.history[cs.history.length - 1];
    main = `<div class="m-card m-hero"><span class="m-k">FIN DE TEMPORADA ${h?.year || w.year} · MERCADO DE PILOTOS</span><h3>${h?.champPos ? `P${h.champPos} en ${h.cat}` : 'Temporada sin asiento'} · objetivos ${h ? pct(h.objectives?.score || 0) : '—'}</h3><p>Revisa la evaluación del equipo y las ofertas. Cuando cierres el mercado empieza la temporada ${w.year + 1}; las ofertas que no firmes expirarán.</p><div class="m-btns"><button class="cta" data-tab-go="mercado"><b>Ver ofertas y decisiones</b></button><button class="btn" data-tab-go="evaluacion">Evaluación</button></div></div>`;
  } else if (s && !s.done) {
    const ev = currentEvent(s), sess = nextSession(ev), tr = TRACKS[ev.track];
    const testDone = cs.pdata.testRound === `${s.id}:${ev.round}`;
    let actions = '';
    if (racing && sess) {
      actions = `<button class="cta" data-act="runSession"><b>Disputar: ${esc(sess.label)}</b></button>${sess.type === 'practice' ? '<button class="btn" data-act="skipPractice">Saltar libres</button>' : ''}<button class="btn ghost" data-act="simSession">Simular sesión</button>`;
    } else if (!racing) {
      const isRes = p.contract && effRole(p) === 'reserva';
      actions = `${isRes ? `<button class="cta" data-act="runTest" ${testDone ? 'disabled' : ''}><b>${testDone ? 'Test completado esta ronda' : 'Test de desarrollo'}</b></button>` : ''}<button class="btn" data-act="advanceRound">Ver la ronda y avanzar</button>`;
    }
    main = `<div class="m-card m-hero"><span class="m-k">${cat} · RONDA ${ev.round + 1}/${s.events.length}${ev.sprint ? ' · SPRINT' : ''}</span><h3>${esc(tr.nombre)}</h3><small>${esc(tr.pais || '')}${racing?.temp ? ' · sustitución temporal' : ''}${!racing ? (p.contract ? ' · piloto reserva: no corres esta ronda' : ' · agente libre') : ''}</small>
      <div class="m-hero-grid"><canvas data-map="${ev.track}" width="240" height="140"></canvas>${sessionList(ev, s, w)}</div>${racing ? diaCard(sess, s, ev) + planCard(sess, s, ev) : ''}<div class="m-btns">${actions}</div>${racing && cat === 'F2' ? `<details class="m-reglaje"><summary>Reglaje del coche</summary>${filasReglajeF2()}</details>` : ''}
      ${!racing && p.contract && effRole(p) === 'reserva' ? '<p class="m-note">Como reserva haces tests con el coche real junto al titular: tu ritmo frente a él cuenta para tus objetivos, tu reputación y las oportunidades de sustituirle. A mitad de temporada el equipo puede darte un fin de semana de evaluación.</p>' : ''}</div>`;
  } else main = `<div class="m-card"><p>Temporada terminada.</p></div>`;
  const recent = cs.inbox.slice(0, 3).map(m => `<li class="${m.read ? '' : 'unread'}"><b>${esc(m.subject)}</b><small>${esc(m.from)}</small></li>`).join('');
  return `<div class="m-status">${stat(rteam ? esc(rteam.abrev) : '—', rteam ? esc(rteam.nombre) : 'Sin equipo')}${stat(p.contract ? ROLE[effRole(p)] : 'Libre', 'Rol')}${stat(myPos ? 'P' + myPos : '—', 'Campeonato ' + cat)}${stat(s?.points[p.id] || 0, 'Puntos')}${stat(p.rep, 'Reputación')}${stat(money(p.money || 0), 'Ganancias')}</div>
    ${escenaCard()}${pendHtml}<div class="m-grid2 hi-top">${main}${caminoCard()}</div>
    <div class="m-grid2"><div class="m-card"><span class="m-k">CLASIFICACIÓN ${cat}</span>${s ? standingsTable(s, w, { limit: 8 }) : ''}<button class="btn ghost" data-tab-go="clasif">Ver completa</button></div>
    <div class="m-card"><span class="m-k">MENSAJES</span><ul class="m-inbox-mini">${recent}</ul><button class="btn ghost" data-tab-go="mensajes">Bandeja de entrada</button></div></div>`;
}
function storyTeam() {
  const w = cs.world, p = worldPlayer(w), c = p.contract;
  if (!c) return `<div class="m-card"><span class="m-k">SIN CONTRATO</span><h3>Agente libre</h3><p>No tienes equipo esta temporada. Las ofertas llegan al final de la temporada (y como sustituto si un equipo lo necesita).</p></div>`;
  const t = w.teams[c.teamId], lt = c.loan ? w.teams[c.loan.toTeamId] : null, rt = lt || t, cat = rt.cat, s = cs.seasons[cat];
  const mates = s.lineup.filter(e => e.teamId === rt.id && e.driverId !== p.id).map(e => w.drivers[e.driverId]);
  const st = driverStandings(s), pos = st.findIndex(x => x.id === p.id) + 1;
  const ev = objEval(p, s, pos);
  const n = teamsOf(w, cat).length, rank = carRank(w, rt.id);
  const reserve = Object.values(w.drivers).filter(d => d.contract && d.contract.teamId === rt.id && d.contract.role === 'reserva' && !d.contract.loan && d.id !== p.id);
  const drv = (d, tag) => `<li class="${d.isPlayer ? 'me' : ''}"><b class="tc-num">${d.num}</b><span>${esc(d.nombre)} <strong>${esc(d.apellido)}</strong>${d.isPlayer ? ' <em class="m-you">TÚ</em>' : ''}</span><small>${esc(d.nat || '')}${tag ? ' · ' + tag : ''}</small></li>`;
  return `<div class="tc-team">
  <section class="m-offer tc tc-solo" style="${teamVars(rt)}">${teamBand(rt, `${rt.cat} · TU EQUIPO ${w.year}`)}${teamHead(w, rt)}
    <div class="tc-facts">
      <div class="tc-fact"><span>${rt.cat === 'F2' ? 'Trabajo de equipo' : 'Coche'} ${w.year}</span><i class="tc-meter"><u style="width:${Math.round((n - rank + 1) / n * 100)}%"></u></i><b>${rank}.º de ${n}</b></div>
      <div class="tc-fact"><span>Prestigio</span><i class="tc-meter"><u style="width:${Math.round(rt.prestige)}%"></u></i><b>${Math.round(rt.prestige)}</b></div>
    </div>
    ${rt.historia ? `<div class="tc-hist-open"><h4>Historia</h4><p>${esc(rt.historia)}</p></div>` : ''}
    <div class="tc-lineup"><h4>Alineación</h4><ul>${drv(p, ROLE[effRole(p)])}${mates.map(m => drv(m, 'titular')).join('')}${reserve.map(m => drv(m, 'reserva')).join('')}</ul></div>
    ${lt ? `<p class="tc-loan">Cedido por <b>${esc(t.nombre)}</b> hasta ${c.loan.until}. Al terminar: vuelta como ${c.loan.returnRole}${c.loan.permanentOption ? ' u opción de fichaje en propiedad' : ''}.</p>` : ''}
  </section>
  <section class="m-card tc-contract"><span class="m-k">TU CONTRATO</span>
    <div class="tc-deal">
      <div><span>Rol</span><b>${ROLE[c.role]}</b><small>${lt ? 'en cesión' : 'contrato en propiedad'}</small></div>
      <div><span>Vigencia</span><b>${c.from === c.to ? c.from : `${c.from}–${c.to}`}</b><small>${((n) => `${n} temporada${n === 1 ? '' : 's'} restante${n === 1 ? '' : 's'}`)(c.to - Math.max(w.year, c.from) + 1)}</small></div>
      <div class="tc-money"><span>Salario</span><b>${money(c.salary)}</b><small>por temporada${c.bonus?.podium ? ` · podio ${money(c.bonus.podium)}` : ''}</small></div>
    </div>
    <div class="tc-obj"><h4>Objetivos firmados <small>cumplimiento actual ${ev ? pct(ev.score) : '—'}</small></h4>
    ${(c.objectives || []).map((o, i) => { const it = ev?.items[i]; return `<div class="m-objrow"><span>${esc(o.label)}</span><b>${C.fmtTarget(o)}</b><em>${it ? fmtVal(o, it.value) : '—'}</em><i><u style="width:${Math.round(Math.min(1, it?.ratio || 0) * 100)}%"></u></i></div>`; }).join('')}</div>
    <ul class="tc-clauses"><li>Rescisión ${money(c.clauses?.release || 0)}</li>${c.clauses?.dismissal ? `<li>Despido anticipado con &lt; ${pct(c.clauses.dismissal)} de objetivos</li>` : ''}<li>Indemnización ${pct(c.clauses?.compensation || 0)} del salario restante</li>${c.clauses?.renewalOption ? '<li>Opción de renovación</li>' : ''}</ul>
  </section></div>`;
}
function storyProfile() {
  const w = cs.world, p = worldPlayer(w), A = p.attrs;
  const tot = p.history.reduce((a, h) => ({ starts: a.starts + (h.starts || 0), wins: a.wins + (h.wins || 0), podiums: a.podiums + (h.podiums || 0), points: a.points + (h.points || 0) }), { starts: 0, wins: 0, podiums: 0, points: 0 });
  const cat = C.playerCat(cs), sst = cs.phase === 'mercado' ? null : cs.seasons[cat]?.stats[p.id];      // al cerrar el año, la temporada ya está sumada en la trayectoria
  return `<div class="m-grid2"><div class="m-card m-profile"><div class="m-num">${p.num}</div><span class="m-k">${esc(p.nat)} · ${p.age} años · ${p.contract ? ROLE[effRole(p)] : 'Agente libre'}</span><h3>${esc(p.nombre)} ${esc(p.apellido)}</h3>
      <div class="m-three"><div>${bar(p.rep, 'Reputación')}<small>Cómo te ven el paddock y los equipos. Sube con resultados visibles y títulos.</small></div><div>${bar(p.perf, 'Rendimiento')}<small>Nivel medido en pista frente a lo esperable con tu coche.</small></div><div>${bar(p.pot, 'Potencial')}<small>Techo estimado. Lo ajustan la edad y tu progresión.</small></div></div>
      <div class="m-status">${stat(tot.starts + (sst?.starts || 0), 'Salidas')}${stat(tot.wins + (sst?.wins || 0), 'Victorias')}${stat(tot.podiums + (sst?.podiums || 0), 'Podios')}${stat(money(p.money || 0), 'Ganancias')}</div></div>
    <div class="m-card"><span class="m-k">ATRIBUTOS · complementan tu pericia real, no la sustituyen</span>
      ${bar(A.quali, 'Ritmo a una vuelta')}${bar(A.race, 'Ritmo de carrera')}${bar(A.tyre, 'Gestión de neumáticos')}${bar(A.control, 'Control y regularidad')}${bar(A.exp, 'Experiencia')}
      <p class="m-note">Se actualizan con datos medidos: posición frente a lo esperable con tu coche, duelos con tu compañero, regularidad de tus vueltas válidas, avisos de límites de pista y abandonos. Se usan cuando una sesión se simula y para que los equipos te valoren.</p></div></div>`;
}
function storyStandings() {
  const w = cs.world, cat = view.catView || C.playerCat(cs), s = cs.seasons[cat];
  return `<div class="m-row m-row-top">${seg('catView', [['F2', 'Fórmula 2'], ['F1', 'Fórmula 1']], cat)}</div><div class="m-grid2"><div class="m-card"><span class="m-k">PILOTOS · ${cat} ${w.year}</span>${standingsTable(s, w)}</div><div class="m-card"><span class="m-k">EQUIPOS</span>${teamTable(s, w)}</div></div>`;
}
function storyInbox() {
  const open = view.msg;
  return `<div class="m-inbox">${cs.inbox.map(m => `<article class="${m.read ? '' : 'unread'} ${open === m.id ? 'open' : ''}" data-act="msg" data-id="${m.id}"><header><b>${esc(m.subject)}</b><small>${esc(m.from)} · ${m.year}</small></header>${open === m.id ? `<p>${esc(m.body)}</p>` : ''}</article>`).join('') || '<p>Sin mensajes.</p>'}</div>`;
}
function storyMarket() {
  const w = cs.world;
  if (cs.phase === 'mercado') {
    const live = cs.offers.filter(o => ['abierta', 'aceptada_por_equipo'].includes(o.status));
    const done = cs.offers.filter(o => !['abierta', 'aceptada_por_equipo'].includes(o.status));
    const p = worldPlayer(w), signedNext = p.contract && p.contract.to >= w.year + 1;
    return `<div class="m-card m-hero"><span class="m-k">MERCADO DE PILOTOS · TEMPORADA ${w.year + 1}</span><h3>${signedNext ? `Tienes contrato para ${w.year + 1}: ${esc(w.teams[p.contract.teamId].nombre)} (${ROLE[p.contract.role]})` : 'Sin contrato para la próxima temporada'}</h3><p>Los equipos con ofertas abiertas te reservan la plaza mientras decides. Al cerrar el mercado la IA completa las parrillas: renovaciones, fichajes, ascensos de reservas, cesiones y jóvenes de F2.</p><button class="cta" data-act="closeMarket"><b>Cerrar mercado y empezar ${w.year + 1}</b></button></div>
      ${offerCards(live)}${done.length ? `<details class="m-card"><summary>Ofertas cerradas (${done.length})</summary>${offerCards(done)}</details>` : ''}`;
  }
  const log = w.log.slice(-40).reverse();
  const f1 = teamsOf(w, 'F1');
  return `<div class="m-grid2"><div class="m-card"><span class="m-k">PARRILLA F1 ${w.year}</span><table class="m-table"><tbody>${f1.map(t => {
    const ds = Object.values(w.drivers).filter(d => d.contract && raceTeamId(d) === t.id && d.status !== 'retirado').sort((a, b) => (effRole(a) === 'titular' ? 0 : 1) - (effRole(b) === 'titular' ? 0 : 1));
    return `<tr><td>${swatch(t)}${esc(t.nombre)}</td><td>${ds.map(d => `${esc(d.apellido)}${effRole(d) === 'reserva' ? ' (R)' : ''} ${d.real && d.contract.from <= (cs.history[0]?.year ?? w.year) ? '' : ` <small>→${d.contract.to}</small>`}`).join(' · ')}</td></tr>`;
  }).join('')}</tbody></table></div><div class="m-card"><span class="m-k">MOVIMIENTOS DEL MERCADO</span><ul class="m-log">${log.map(l => `<li><small>${l.year}${l.round != null ? ' · R' + (l.round + 1) : ''}</small>${esc(l.text)}</li>`).join('') || '<li>Aún sin movimientos.</li>'}</ul></div></div>`;
}
function storyEvaluation() {
  const w = cs.world, p = worldPlayer(w);
  const h = cs.history[cs.history.length - 1];
  const cat = C.playerCat(cs), s = cs.seasons[cat], st = s?.stats[p.id];
  const cur = p.contract ? objEval(p, s, driverStandings(s).findIndex(x => x.id === p.id) + 1) : null;
  const evx = h?.evaluation;
  return `<div class="m-grid2"><div class="m-card"><span class="m-k">TEMPORADA EN CURSO · ${w.year}</span><h3>Cumplimiento de objetivos: ${cur ? pct(cur.score) : '—'}</h3>
    ${st ? `<div class="m-status">${stat(st.starts, 'Salidas')}${stat(st.wins, 'Victorias')}${stat(st.podiums, 'Podios')}${stat(st.poles, 'Poles')}${stat(`${st.h2h.w}-${st.h2h.l}`, 'Duelo con compañero')}${stat(st.warnings, 'Avisos de límites')}${stat(st.dnf, 'Abandonos')}</div>` : '<p>Sin carreras disputadas esta temporada.</p>'}
    ${cs.pdata.testGaps.length ? `<p>Tests: ${cs.pdata.tests} · diferencia media con el titular ${(cs.pdata.testGaps.reduce((a, b) => a + b, 0) / cs.pdata.testGaps.length).toFixed(2).replace('.', ',')} %</p>` : ''}</div>
  <div class="m-card"><span class="m-k">EVALUACIÓN DEL EQUIPO · ${h ? h.year : '—'}</span>${h ? `<h3>${h.team ? esc(h.team) : 'Sin equipo'} · ${h.champPos ? 'P' + h.champPos : '—'} · objetivos ${pct(h.objectives?.score || 0)}</h3>
    ${evx ? `${bar(50 + evx.rel * 50, 'Posición frente al coche')}${bar(evx.h2h * 100, 'Duelo con el compañero')}${bar(50 + evx.relQ * 50, 'Clasificación')}${bar(evx.cons * 100, 'Regularidad')}${bar(50 + evx.dev * 50, 'Desarrollo')}${bar(100 - evx.inc * 100, 'Limpieza (incidentes)')}` : ''}
    <p class="m-note">Puntuación global ${evx ? evx.score : '—'} · reputación ${h.rep} · rendimiento ${h.perf} · potencial ${h.pot}</p>` : '<p>La evaluación llega al final de la temporada.</p>'}</div></div>`;
}
function storyHistory() {
  const w = cs.world, p = worldPlayer(w);
  return `<div class="m-card"><span class="m-k">TRAYECTORIA</span><table class="m-table"><thead><tr><th>Año</th><th>Cat.</th><th>Equipo</th><th>Rol</th><th>Pos.</th><th class="hm">Vict.</th><th class="hm">Podios</th><th>Pts.</th></tr></thead><tbody>${p.history.filter(h => h.cat).map(h => `<tr><td>${h.year}</td><td>${h.cat}</td><td>${esc(h.team || '—')}</td><td>${h.role ? ROLE[h.role] : '—'}</td><td>${h.champPos ? 'P' + h.champPos : '—'}</td><td class="hm">${h.wins}</td><td class="hm">${h.podiums}</td><td>${h.points}</td></tr>`).join('') || '<tr><td colspan="8">Tu primera temporada está en marcha.</td></tr>'}</tbody></table>
    <span class="m-k">CONTRATOS</span><ul class="m-log">${p.history.filter(h => h.end).map(h => `<li><small>${h.year}</small>${esc(w.teams[h.teamId]?.nombre || h.teamId)} · ${esc(h.role)} · ${esc(h.end)}</li>`).join('') || '<li>Sin contratos terminados.</li>'}</ul>
    <div class="m-btns"><button class="btn ghost danger" data-act="deleteCareer">Borrar partida</button></div></div>`;
}

// cumplimiento de objetivos con los datos actuales (los de reserva usan los tests)
const EMPTY_ST = { starts: 0, wins: 0, podiums: 0, poles: 0, fl: 0, dnf: 0, warnings: 0, penalties: 0, penaltySec: 0, quali: [], race: [], h2h: { w: 0, l: 0 }, pointsRaces: 0 };
function objEval(p, s, pos) {
  const g = cs.pdata.testGaps;
  return evaluateObjectives(p.contract, s?.stats[p.id] || EMPTY_ST, pos || null, { tests: cs.pdata.tests, testGap: g.length ? Math.min(...g) : undefined });
}
function fmtVal(o, v) {
  if (v == null) return '—';
  if (o.type === 'pointsPct' || o.type === 'teammate') return Math.round(v * 100) + ' %';
  if (o.type === 'champPos') return v ? 'P' + v : '—';
  if (o.type === 'testPace') return v >= 9 ? '—' : String(v).replace('.', ',') + ' %';
  return String(v);
}

// sesiones del Modo historia
function careerEventCtx() {
  const cat = C.playerCat(cs), s = cs.seasons[cat], ev = currentEvent(s), sess = nextSession(ev);
  return { cat, s, ev, sess };
}
function runCareerSession() {
  const { cat, s, ev, sess } = careerEventCtx();
  if (!sess) return;
  const round = ev.round, key = sess.key, sid = s.id;
  const event = buildEvent({
    world: cs.world, season: s, ev, sess, difficulty: cs.config.difficulty, seed: cs.world.seed + round * 31 + key.length,
    title: `${CATEGORY[cat].name} · Ronda ${round + 1} · ${TRACKS[ev.track].nombre}`,
    onDone: (res) => {
      if (ponerAlDia('career') && !sigueIgual(cs?.seasons[cat], sid, round, key)) return sinRegistrar(sess, TRACKS[ev.track], () => openStory('resumen'));
      const s = cs.seasons[cat], ev0 = s.events[round], before = snapshot(s);
      const grid = event.grid;
      const pinfo = { ...playerInfo(cs.world, s, sess, res, grid, hoy(s, ev0)?.exp), averia };
      const { ok, h } = registrar(key, sess, res, pinfo);
      persistCareer();
      if (H.pendiente(cs)) setTimeout(() => { if (cs && H.pendiente(cs)) dialogo.adelantar(H.escena(cs)); }, 1200);      // la gente de la próxima charla se carga mientras miras los resultados
      const gain = diffPts(s, before);
      const pos = res.order.indexOf(cs.world.playerId) + 1;
      return {
        title: `${sess.label} · ${TRACKS[ev.track].nombre}`, sub: `${CATEGORY[cat].name} · Ronda ${round + 1}${ok ? '' : ' · (ya registrada)'}`,
        posText: sess.type === 'race' ? (res.player?.dnf ? 'Abandono' : pos === 1 ? 'Victoria' : pos <= 3 ? 'Podio' : 'Posición final') : sess.type === 'quali' ? (pos === 1 ? 'Pole position' : 'Clasificación') : 'Libres',
        points: sess.type === 'race' ? gain : null, stats: [...resultStats(sess, res, gain, cs.world.playerId, s), ...(h?.reto ? [[h.reto.ok ? 'Cumplido' : 'Fallado', h.reto.texto, h.reto.ok]] : [])],
        continueLabel: 'Volver a la temporada', onContinue: () => openStory('resumen')
      };
    },
    onExit: () => openStory('resumen')
  });
  const averia = event.grid ? averias(s, ev, sess, event.entries.map(e => e.driverId))[cs.world.playerId] || null : null;
  if (event.grid) event.grid = parrilla(s, ev, sess, eventEntries(s, ev).map(e => e.driverId));
  if (cs.historia) event.sim = { ...event.sim, imprevistos: true };
  event.entries = conForma(s, ev, H.ajustarInscritos(cs, event.entries));      // las piezas que ganaste y el rival bajo presión llegan a la pista
  markLast('story');
  api.startRace({ event });
}
function simCareerSession() {
  const { s, ev, sess } = careerEventCtx();
  if (!sess) return;
  const ents = eventEntries(s, ev);
  const grid = sess.type === 'race' ? parrilla(s, ev, sess, ents.map(e => e.driverId)) : null;
  const res = sess.type === 'practice' ? null : simulateSession(sess, ents, ratingDia(s, ev), () => rnd(cs.world), grid);
  if (!res) { C.skipSession(cs, sess.key); persistCareer(); say('Libres sin disputar.'); render(); return; }
  const before = snapshot(s);
  const { h } = registrar(sess.key, sess, res, playerInfo(cs.world, s, sess, res, grid, hoy(s, ev)?.exp));
  persistCareer();
  const pos = puestoTxt(res, cs.world.playerId), g = diffPts(s, before)[cs.world.playerId] || 0;
  say(`<b>${esc(sess.label)} simulada</b> · ${pos}${sess.type === 'race' ? ` · +${g} pts` : ''} (según tus atributos y el coche)${h?.reto ? `<br>Plan ${h.reto.ok ? 'cumplido' : 'fallado'}: ${esc(h.reto.texto)}` : ''}`);
  render();
}
function runReserveTest() {
  const w = cs.world, p = worldPlayer(w), t = w.teams[p.contract.teamId];
  const s = cs.seasons[t.cat], ev = currentEvent(s);
  const ref = s.lineup.filter(e => e.teamId === t.id).map(e => w.drivers[e.driverId])[0];
  const len = LENGTHS[cs.config.length] || LENGTHS.corta;
  const sess = { key: 'test', type: 'practice', label: 'Test de desarrollo', duration: Math.max(240, len.practice) };
  const entries = [{ driverId: p.id, teamId: t.id }, ...(ref ? [{ driverId: ref.id, teamId: t.id }] : [])];
  const event = {
    trackIdx: ev.track, title: `Test privado · ${t.nombre}`, sessionLabel: 'Test de desarrollo', session: sess, timed: true,
    entries: raceEntries(w, entries, cs.config.difficulty), grid: null, seed: w.seed + 7, useGarage: false,
    onDone: (res) => {
      const gap = C.recordTest(cs, { playerBest: res.times[p.id], refBest: ref ? res.times[ref.id] : NaN, laps: res.laps[p.id], validLaps: res.validLaps[p.id], trackIdx: ev.track });
      cs.pdata.testRound = `${s.id}:${ev.round}`;
      persistCareer();
      return { title: 'Test de desarrollo', sub: `${t.nombre} · ${TRACKS[ev.track].nombre}`, posText: gap == null ? 'Sin referencia válida' : `${gap >= 0 ? '+' : ''}${gap.toFixed(2).replace('.', ',')} % frente al titular`,
        stats: [[fmtLap(res.times[p.id]), 'Tu mejor vuelta'], [ref ? fmtLap(res.times[ref.id]) : '—', `Titular (${ref ? ref.apellido : '—'})`], [`${res.validLaps[p.id]}/${res.laps[p.id]}`, 'Vueltas válidas']],
        continueLabel: 'Volver a la temporada', onContinue: () => openStory('resumen') };
    },
    onExit: () => openStory('resumen')
  };
  api.startRace({ event });
}

// ======================================================================
// CAMPEONATO
// ======================================================================
function persistChamp() { guardar('championship', ch); markLast('champ'); }
function renderChamp() {
  if (!ch) return renderChampSetup();
  return (ch.legacyGrid ? legacyNote('champ') : '') + renderChampInner();
}
function renderChampInner() {
  const s = ch.season, w = ch.world;
  setHeader('Campeonato', `${CATEGORY[s.cat].name} · ${s.events.length} rondas · ${DIFF[ch.config.difficulty]}`, [['resumen', 'Resumen'], ['pilotos', 'Pilotos'], ['equipos', 'Equipos'], ['calendario', 'Calendario']]);
  afterRender();
  if (view.tab === 'pilotos') return `<div class="m-card">${standingsTable(s, w)}</div>`;
  if (view.tab === 'equipos') return `<div class="m-card">${teamTable(s, w)}</div>`;
  if (view.tab === 'calendario') return calendarList(s, w);
  const st = driverStandings(s), pid = w.playerId, me = st.findIndex(x => x.id === pid) + 1;
  if (s.done) {
    const champ = w.drivers[s.champion], tc = w.teams[s.teamChampion];
    return `<div class="m-card m-hero m-champion"><span class="m-k">CAMPEONATO TERMINADO</span><h3>Campeón: ${esc(champ.nombre)} ${esc(champ.apellido)}${s.champion === pid ? ' · ¡ERES CAMPEÓN!' : ''}</h3><p>Campeón de equipos: ${esc(tc?.nombre || '—')} · tu posición final: P${me} con ${s.points[pid] || 0} puntos.</p><div class="m-btns"><button class="cta" data-act="champNew"><b>Nuevo campeonato</b></button></div></div><div class="m-grid2"><div class="m-card">${standingsTable(s, w, { limit: 10 })}</div><div class="m-card">${teamTable(s, w)}</div></div>`;
  }
  const ev = currentEvent(s), sess = nextSession(ev), tr = TRACKS[ev.track];
  return `<div class="m-status">${stat(me ? 'P' + me : '—', 'Posición')}${stat(s.points[pid] || 0, 'Puntos')}${stat(s.stats[pid]?.wins || 0, 'Victorias')}${stat(s.stats[pid]?.podiums || 0, 'Podios')}${stat(`${s.round}/${s.events.length}`, 'Rondas')}</div>
    <div class="m-card m-hero"><span class="m-k">RONDA ${ev.round + 1}/${s.events.length}${ev.sprint ? ' · FIN DE SEMANA SPRINT' : ''}</span><h3>${esc(tr.nombre)}</h3><small>${esc(tr.pais || '')}</small>
      <div class="m-hero-grid"><canvas data-map="${ev.track}" width="240" height="140"></canvas>${sessionList(ev, s, w)}</div>
      <div class="m-btns"><button class="cta" data-act="champRun"><b>Disputar: ${esc(sess.label)}</b></button>${sess.type === 'practice' ? '<button class="btn" data-act="champSkip">Saltar libres</button>' : ''}<button class="btn ghost" data-act="champSim">Simular sesión</button></div>${s.cat === 'F2' ? `<details class="m-reglaje"><summary>Reglaje del coche</summary>${filasReglajeF2()}</details>` : ''}</div>
    <div class="m-grid2"><div class="m-card"><span class="m-k">PILOTOS</span>${standingsTable(s, w, { limit: 10 })}</div><div class="m-card"><span class="m-k">EQUIPOS</span>${teamTable(s, w)}<div class="m-btns"><button class="btn ghost danger" data-act="champDelete">Abandonar campeonato</button></div></div></div>`;
}
function champTeams(cat) { return cat === 'F1' ? api.allTeams() : null; }
function renderChampSetup() {
  setHeader('Campeonato', 'Nueva temporada');
  const f = view.form || (view.form = { cat: 'F1', teamId: null, calendar: 'reducido', custom: [0, 2, 4], length: 'corta', practice: 1, quali: 1, sprints: 1, difficulty: api.getDifficulty(), nombre: '', apellido: '' });
  const teams = setupTeams(f);
  if (!teams.some(t => t.id === f.teamId)) f.teamId = null;      // el equipo lo elige el jugador
  afterRender();
  return `<div class="m-grid2"><div class="m-card"><span class="m-k">CATEGORÍA Y EQUIPO</span>
    ${row('Categoría', seg('cat', [['F1', 'Fórmula 1'], ['F2', 'Fórmula 2']], f.cat))}
    <div class="m-teams">${teams.map(t => `<button type="button" data-act="seg" data-name="teamId" data-v="${t.id}" class="m-teamopt ${t.id === f.teamId ? 'on' : ''}">${swatch(t)}<b>${esc(t.nombre)}</b><small>${t.isCustom ? 'Escudería propia del Garaje' : `${esc(t.codigo || '')} · ${t.trabajo ? `trabajo de equipo ${t.trabajo}` : `coche ${Math.round((t.potencia + t.aero + t.manejo) / 3)}`}`}</small></button>`).join('')}</div>
    <label class="m-field"><span>Tu nombre</span><input data-f="nombre" maxlength="16" value="${esc(f.nombre)}" placeholder="Nombre"></label>
    <label class="m-field"><span>Apellido</span><input data-f="apellido" maxlength="18" value="${esc(f.apellido)}" placeholder="Apellido"></label></div>
  <div class="m-card"><span class="m-k">CALENDARIO Y REGLAS</span>
    ${row('Calendario', seg('calendar', [['completo', `Completo · ${N_ACTUALES}`], ['reducido', `Reducido · ${buildCalendar(N_ACTUALES, 'reducido').length}`], ['personalizado', 'Personalizado']], f.calendar))}
    ${f.calendar === 'personalizado' ? `<div class="m-chips">${TRACKS.map((t, i) => `<button type="button" data-act="toggleTrack" data-v="${i}" class="${f.custom.includes(i) ? 'on' : ''}">${esc(t.nombre)}</button>`).join('')}</div>` : ''}
    ${row('Duración', seg('length', Object.entries(LENGTHS).map(([k, v]) => [k, `${v.label} · ${f.cat === 'F1' ? v.F1.race : v.F2.feature} v.`]), f.length))}
    ${row('Libres', seg('practice', [[1, 'Sí'], [0, 'No']], f.practice))}
    ${row('Clasificación', seg('quali', [[1, 'Sí'], [0, 'No (parrilla por puntos)']], f.quali))}
    ${f.cat === 'F1' ? row('Sprints', seg('sprints', [[1, 'En rondas elegidas'], [0, 'No']], f.sprints)) : '<p class="m-note">F2: cada ronda tiene libres, clasificación, carrera al sprint (top 10 invertido) y carrera principal. Puntos F2: principal 25-18-15-12-10-8-6-4-2-1 + pole 2 + vuelta rápida 1; sprint 10-8-6-5-4-3-2-1 + vuelta rápida 1.</p>'}
    ${row('Rivales', seg('difficulty', DIFF.map((l, i) => [i, l]), f.difficulty))}
    <button class="cta wide" data-act="champCreate" ${f.teamId ? '' : 'disabled'}><b>${f.teamId ? 'Empezar campeonato' : 'Elige equipo'}</b></button></div></div>`;
}
function champCtx() { const s = ch.season, ev = currentEvent(s), sess = nextSession(ev); return { s, ev, sess }; }
function runChampSession() {
  const { s, ev, sess } = champCtx();
  const round = ev.round, key = sess.key, sid = s.id;
  const event = buildEvent({
    world: ch.world, season: s, ev, sess, difficulty: ch.config.difficulty, seed: 991 + round * 17 + key.length, useGarage: true,
    title: `Campeonato ${s.cat} · Ronda ${round + 1} · ${TRACKS[ev.track].nombre}`,
    onDone: (res) => {
      if (ponerAlDia('championship') && !sigueIgual(ch?.season, sid, round, key)) return sinRegistrar(sess, TRACKS[ev.track], () => openChampionship('resumen'));
      const s = ch.season, before = snapshot(s);
      const ok = recordChampionshipSession(ch, key, res, round);
      persistChamp();
      const gain = diffPts(s, before), pos = res.order.indexOf(ch.world.playerId) + 1;
      return { title: `${sess.label} · ${TRACKS[ev.track].nombre}`, sub: `Campeonato ${s.cat} · Ronda ${round + 1}${ok ? '' : ' · (ya registrada)'}`,
        posText: sess.type === 'race' ? (res.player?.dnf ? 'Abandono' : pos === 1 ? 'Victoria' : pos <= 3 ? 'Podio' : 'Posición final') : sess.type === 'quali' ? (pos === 1 ? 'Pole position' : 'Clasificación') : 'Libres',
        points: sess.type === 'race' ? gain : null, stats: resultStats(sess, res, gain, ch.world.playerId, s), continueLabel: s.done ? 'Ver campeón' : 'Volver al campeonato', onContinue: () => openChampionship('resumen') };
    },
    onExit: () => openChampionship('resumen')
  });
  markLast('champ');
  api.startRace({ event });
}

// ======================================================================
// CLASIFICACIÓN Y CARRERA (modos sueltos)
// ======================================================================
// equipos de F1 del mundo suelto: los 11 reales y, solo si el jugador la elige, su escudería propia del Garaje
function f1TeamsFor(teamId) { const all = api.allTeams(); return all.filter(t => !t.isCustom || t.id === teamId); }
function quickWorld(f) {
  const teams = f.cat === 'F1' ? f1TeamsFor(f.teamId) : TEAMS;
  const custom = teams.find(t => t.id === f.teamId && t.isCustom);
  const [nombre, ...ap] = custom ? custom.piloto.split(' ') : ['Piloto', 'Jugador'];
  return standaloneWorld({ f1Teams: teams, cat: f.cat, teamId: f.teamId, driver: { nombre, apellido: ap.join(' ') || 'Jugador', abrev: custom?.abrev, num: custom?.num }, seatId: f.pilot || null });
}
// pilotos que se pueden elegir: toda la parrilla de la categoría y, si existe, la escudería propia del Garaje
const pilotList = (f) => { const all = f.cat === 'F1' ? api.allTeams() : TEAMS; return [...all.filter(t => t.isCustom).map(t => ({ id: 'c:' + t.id, custom: true, teamId: t.id, team: t, label: t.piloto, num: t.num })), ...gridDrivers(TEAMS, f.cat).map(d => ({ id: d.id, teamId: d.teamId, team: d.team, label: `${d.nombre} ${d.apellido}`, short: d.apellido, num: d.num }))]; };
export function pilotPicker(list, cur, taken = {}) {
  return `<div class="m-pilots" role="listbox" aria-label="Piloto">${list.map(p => `<button type="button" role="option" data-act="pilot" data-v="${esc(p.id)}" class="m-pilot ${p.id === cur ? 'on' : ''}" aria-selected="${p.id === cur}" style="--tc:${esc(p.team.c1 || '#888')};--tc2:${esc(p.team.c2 || '#fff')}" ${taken[p.id] ? 'disabled' : ''}>${crestSVG(p.team, { size: 26, cls: 'crest m-pc' })}<i>${esc(p.num)}</i><b>${esc(p.short || p.label)}</b><small>${esc(taken[p.id] || p.team.nombre)}</small></button>`).join('')}</div>`;
}
function setupTeams(f) { return f.cat === 'F1' ? api.allTeams() : F2_TEAMS.map(t => ({ ...t, cat: 'F2' })); }
const gridSize = (f) => (f.cat === 'F1' ? f1TeamsFor(f.teamId).length : F2_TEAMS.length) * 2;
function renderQualiSetup() {
  const f = view.form || (view.form = { cat: 'F1', track: api.getTrack(), teamId: null, format: 'knockout', length: 'corta', difficulty: api.getDifficulty() });
  const teams = setupTeams(f);
  if (!teams.some(t => t.id === f.teamId)) f.teamId = null;
  setHeader('Clasificación', 'Sesión cronometrada · vueltas válidas y anuladas');
  const recs = loadRecords();
  const rk = `${f.cat}:${TRACKS[f.track].id}:${f.format}`;
  const rec = f.format === 'solo' ? ((t) => t && { time: t })(api.mejorContrarreloj?.(TRACKS[f.track].id, f.cat)) : recs.quali[rk];
  const L = LENGTHS[f.length];
  afterRender();
  return `<div class="rs"><div class="rs-opts">
    ${row('Categoría', seg('cat', [['F1', 'Fórmula 1'], ['F2', 'Fórmula 2']], f.cat))}
    ${row('Equipo', `<select data-f="teamId" aria-label="Equipo">${f.teamId ? '' : '<option value="" selected disabled>Elegir equipo</option>'}${teams.map(t => `<option value="${t.id}" ${t.id === f.teamId ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>`)}
    ${row('Formato', seg('format', [['knockout', 'Q1, Q2 y Q3'], ['single', 'Una tanda'], ['solo', 'Contrarreloj']], f.format))}
    ${f.format !== 'solo' ? row('Duración', seg('length', Object.entries(LENGTHS).map(([k, v]) => [k, f.format === 'knockout' ? `${v.label} ${v.q.map(x => Math.round(x / 60)).join('/')}′` : `${v.label} ${Math.round(v.qualiSingle / 60)}′`]), f.length)) : '<p class="m-note">Pista libre y tres vueltas lanzadas con tu coche del Garaje. Las que excedan los límites se anulan.</p>'}
    ${f.format !== 'solo' ? row('Rivales', seg('difficulty', DIFF.map((l, i) => [i, l]), f.difficulty)) : simRow('Vuelta fantasma', 'ghostLap', [['true', 'Sí'], ['false', 'No']], true)}
    ${simRows(false)}${f.cat === 'F2' ? filasReglajeF2() : ''}
  </div>${whereCard(TRACKS[f.track], `<div class="m-rec"><span class="m-k">TU RÉCORD AQUÍ</span><b>${rec ? fmtLap(rec.time) : '—'}</b><small>${rec ? f.format === 'solo' ? 'Tu mejor vuelta válida en contrarreloj' : `P${rec.pos} con ${esc(rec.team)}, ${new Date(rec.date).toLocaleDateString('es-ES')}` : 'Aún no has marcado tiempo en este formato'}</small></div>`)}
  <div class="rs-foot"><button class="cta wide" data-act="qualiStart" ${f.teamId ? '' : 'disabled'}><b>${f.teamId ? 'Salir a pista' : 'Elige equipo'}</b></button>${trackPicker(f.track)}</div></div>`;
}
function renderRaceSetup() {
  const f = view.form || (view.form = { cat: 'F1', track: api.getTrack(), teamId: api.activeTeamId(), laps: 3, difficulty: api.getDifficulty(), start: 'quali', pilot: null, ...(loadSlot('raceForm') || {}) });
  if (!f.elegido && !f.fromGarage) f.pilotId = null;      // formularios guardados cuando el piloto venía puesto de fábrica
  if (!(f.track >= 0 && f.track < TRACKS.length)) f.track = 0;
  // nadie viene elegido: la primera vez el piloto lo pone el jugador (después se recuerda). Desde el Garaje, el primero de ese equipo
  const pilots = pilotList(f), me = pilots.find(p => p.id === f.pilotId) || (f.fromGarage && pilots.find(p => p.teamId === f.teamId)) || null; if (me) f.elegido = true; f.fromGarage = false;
  if (me) { f.pilotId = me.id; f.pilot = me.custom ? null : me.id; f.teamId = me.teamId; } else f.pilotId = f.pilot = null;
  setHeader('Carrera rápida', 'Elige piloto, circuito y a correr');
  const def = TRACKS[f.track];
  // vueltas cortas + distancia real del GP (escala 1:1): 25 %, 50 % y 100 % de la distancia de carrera
  const dist = [[.25, '25 %'], [.5, '50 %'], [1, '100 %']].map(([k, l]) => [lapsForDistance(def, k), l]);
  const lapOpts = [...new Set([1, 3, 5, 10, ...dist.map(d => d[0])])].sort((a, b) => a - b);
  const lapLabel = (n) => { const d = dist.filter(x => x[0] === n).map(x => x[1]); return d.length ? `${n} · ${d.join('/')}` : String(n); };
  const recs = loadRecords().races.filter(r => r.track === def.id).slice(0, 3);
  afterRender();
  return `<div class="rs"><div class="rs-opts">
    ${row('Categoría', seg('cat', [['F1', 'Fórmula 1'], ['F2', 'Fórmula 2']], f.cat))}
    <div class="m-ph"><span>Piloto</span>${me ? '' : '<b>Elige con quién corres</b>'}</div>${pilotPicker(pilots, me?.id)}
    ${me ? colorRow(me.team) : ''}
    ${row('Vueltas', seg('laps', lapOpts.map(n => [n, lapLabel(n)]), f.laps))}
    ${row('Salida', seg('start', [['quali', 'Según clasificación'], ['pole', 'Pole'], ['mid', 'Media parrilla'], ['back', 'Desde el fondo']], f.start))}
    ${row('Rivales', seg('difficulty', DIFF.map((l, i) => [i, l]), f.difficulty))}
    ${simRows(true)}${f.cat === 'F2' ? filasReglajeF2() : ''}
  </div>${whereCard(def, `${me ? `<p class="rs-me"><b>${esc(me.num)}</b> ${esc(me.label)}<br>${esc(me.team.nombre)} · ${gridSize(f)} coches</p>` : ''}${recs.length ? `<div class="m-rec"><span class="m-k">Últimas carreras aquí</span>${recs.map(r => `<small>P${r.pos} con ${esc(r.team)}, ${r.laps} v., ${fmtLap(r.best)}</small>`).join('')}</div>` : ''}`)}
  <div class="rs-foot"><button class="cta wide" data-act="raceStart" ${me ? '' : 'disabled'}><b>${me ? 'A la parrilla' : 'Elige piloto'}</b></button>${trackPicker(f.track)}</div></div>`;
}
function startQuali() {
  const f = view.form; markLast('quali');
  if (f.format === 'solo') { const t = f.cat === 'F2' && F2_TEAMS.find(x => x.id === f.teamId), d = t?.pilotos[0]; api.startTimeTrial(f.track, f.teamId, t ? { ...t, cat: 'F2', piloto: `${d.nombre[0]}. ${d.apellido}`, abrev: d.abrev, num: d.num } : null); return; }
  const w = quickWorld(f), L = LENGTHS[f.length];
  const sess = f.format === 'knockout' ? { key: 'q', type: 'quali', format: 'knockout', label: 'Clasificación', stages: L.q } : { key: 'q', type: 'quali', format: 'single', label: 'Clasificación', duration: L.qualiSingle };
  const ents = entriesFor(w, f.cat);
  const event = {
    trackIdx: f.track, title: `${CATEGORY[f.cat].name} · Clasificación`, sessionLabel: 'Clasificación', session: sess, timed: true,
    entries: raceEntries(w, ents, f.difficulty), grid: null, seed: (Date.now() & 0xffff) + 1, useGarage: true,
    onDone: (res) => {
      const pid = w.playerId, best = res.times[pid], pos = res.order.indexOf(pid) + 1;
      const rk = `${f.cat}:${TRACKS[f.track].id}:${f.format}`;
      const prev = loadRecords().quali[rk];
      const team = w.teams[f.teamId]?.nombre || '';
      if (isFinite(best)) saveRecord('quali', rk, { time: best, pos, team, date: Date.now() });
      const rec = isFinite(best) && (!prev || best < prev.time);
      return { title: 'Clasificación', sub: `${TRACKS[f.track].nombre} · ${CATEGORY[f.cat].name}`, posText: pos === 1 ? 'Pole position' : 'Posición final',
        stats: [[fmtLap(best), rec ? 'Nuevo récord' : 'Mejor vuelta válida', rec], [prev ? fmtLap(prev.time) : '—', 'Récord anterior'], [`${res.player.validLaps}/${res.player.laps}`, 'Vueltas válidas'], [res.stages.length > 1 ? res.stages.filter(s => s.order.includes(pid)).pop().label : '—', 'Tanda alcanzada']],
        continueLabel: 'Configurar otra sesión', onContinue: () => openQuali() };
    },
    onExit: () => openQuali()
  };
  api.startRace({ event });
}
// colores del coche: el oficial, tus diseños del Garaje y tres combinaciones con los mismos tonos
function colorOpts(team) {
  const T = api.allTeams().find(t => t.id === team.id), P = T && api.presets(T); if (!P) return null; const o = P[0], v = (id, name, c1, c2, c3) => ({ ...o, id: 'color-' + id, name, c1, c2, c3 });
  return { T, list: [{ ...o, name: 'Oficial' }, v('noche', 'Noche', '#121418', o.c2, o.c1), v('clara', 'Clara', '#EDEDEA', o.c1, o.c2), v('inversa', 'Inversa', o.c2, o.c1, o.c3), ...P.slice(1)] };
}
function colorRow(team) {
  const C = colorOpts(team); if (!C) return ''; const L = api.livery(C.T), same = l => ['c1', 'c2', 'c3'].every(k => String(l[k]).toLowerCase() === String(L[k]).toLowerCase()), on = C.list.findIndex(same);
  return row('Colores', `<div class="m-cols">${C.list.map((l, i) => `<button type="button" data-act="color" data-v="${i}" class="${i === on ? 'on' : ''}" aria-label="Colores: ${esc(l.name)}"><i style="background:linear-gradient(115deg, ${esc(l.c1)} 0 50%, ${esc(l.c2)} 50% 78%, ${esc(l.c3)} 78%)"></i>${esc(l.name)}</button>`).join('')}</div>`);
}
function startSingleRace() {
  const f = view.form; markLast('race'); { const { cat, track, teamId, laps, difficulty, start, pilotId } = f; saveSlot('raceForm', { cat, track, teamId, laps, difficulty, start, pilotId, elegido: true }); }
  const w = quickWorld(f), ents = entriesFor(w, f.cat);
  const pid = w.playerId;
  const rating = C.ratingFn({ world: w });
  let r = (Date.now() & 0xffff) || 7;
  const rng = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  let grid = simulateSession({ type: 'quali' }, ents, rating, rng, null).order;
  grid = grid.filter(id => id !== pid);
  const at = f.start === 'pole' ? 0 : f.start === 'back' ? grid.length : f.start === 'mid' ? Math.floor(grid.length / 2) : null;
  if (at == null) { const q = simulateSession({ type: 'quali' }, ents, rating, rng, null).order; grid = q; } else grid.splice(at, 0, pid);
  const sess = { key: 'race', type: 'race', kind: 'race', label: 'Carrera', laps: f.laps };
  const event = {
    trackIdx: f.track, title: `${CATEGORY[f.cat].name} · Carrera · ${DIFF[f.difficulty]}`, sessionLabel: 'Carrera', session: sess, timed: false, laps: f.laps,
    entries: raceEntries(w, ents, f.difficulty), grid, seed: r, useGarage: true,
    onDone: (res) => {
      const pos = res.player.pos;
      saveRecord('race', null, { track: TRACKS[f.track].id, cat: f.cat, pos, laps: f.laps, team: w.teams[f.teamId]?.nombre || '', best: res.player.best, date: Date.now(), dnf: res.player.dnf });
      const pts = {}; res.order.forEach((id, i) => { const v = pointsFor(f.cat === 'F1' ? 'F1' : 'F2', f.cat === 'F1' ? 'race' : 'feature', i + 1); if (v && !(res.dnf || []).includes(id) && !(res.dsq || []).includes(id)) pts[id] = v; });
      return { title: 'Carrera', sub: `${TRACKS[f.track].nombre} · ${f.laps} vueltas · salida P${res.player.grid}`, points: pts,
        stats: [[fmtLap(res.player.best), 'Mejor vuelta'], [`P${res.player.grid} → ${res.player.dnf ? 'DNF' : res.player.dsq ? 'DSQ' : 'P' + pos}`, 'Salida → llegada'], [`${res.player.warnings} · +${String(res.player.penaltySec || 0).replace('.', ',')} s`, 'Avisos · sanción'], [res.player.overtakes || 0, 'Adelantamientos']],
        continueLabel: 'Repetir carrera', onContinue: () => { view = { mode: 'race', form: f }; startSingleRace(); } };
    },
    onExit: () => openRace()
  };
  api.startRace({ event });
}

// ======================================================================
// acciones
// ======================================================================
function onChange(e) {
  const el = e.target;
  if (el.dataset.f && view.form) { view.form[el.dataset.f] = el.type === 'number' ? +el.value : el.value; if (el.tagName === 'SELECT') { if (el.dataset.f === 'teamId') view.look = 'auto'; view.keepScroll = true; render(); } }
  if (el.dataset.nf && view.negForm) view.negForm[el.dataset.nf] = +el.value;
}
function onAction(e) {
  const tgo = e.target.closest('[data-tab-go]');
  if (tgo) { view.tab = tgo.dataset.tabGo; api.audio?.ui(); render(); return; }
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.act === 'selOffer') { // seleccionar una tarjeta de oferta para destacarla y compararla (sin tocar sus controles)
    if (e.target.closest('.m-neg, input, select, label, summary, details') || view.selOffer === b.dataset.id) return;
    api.audio?.ui(); view.selOffer = b.dataset.id; view.keepScroll = true; render(); return;
  }
  api.audio?.ui();
  { const k = view.mode === 'story' ? 'career' : view.mode === 'champ' ? 'championship' : null; if (k && ponerAlDia(k)) { view.negotiate = view.sub = null; say(OTRA, 'warn'); render(); return; } }
  const act = b.dataset.act, id = b.dataset.id, v = b.dataset.v;
  const F = view.form;
  switch (act) {
    case 'seg': {
      const name = b.dataset.name;
      if (name === 'catView') { view.catView = v; break; }
      if (name.startsWith('set:')) { api.setSetting?.(name.slice(4), v === 'true' ? true : v === 'false' ? false : v); view.keepScroll = true; break; }
      if (name.startsWith('n_')) { view.negForm[name.slice(2)] = isNaN(+v) ? v : +v; view.keepScroll = true; break; }
      if (F) F[name] = isNaN(+v) || name === 'teamId' ? v : +v; if (name === 'teamId') view.look = 'auto'; if (name === 'cat') view.look = null;
      if (name === 'difficulty') api.setDifficulty(+v);
      view.keepScroll = true; break;
    }
    case 'color': { const p = pilotList(F).find(x => x.id === F.pilotId), C = p && colorOpts(p.team); if (C?.list[+v]) api.setLivery(C.T, C.list[+v]); view.look = 'auto'; view.keepScroll = true; break; }
    case 'pilot': view.look = 'auto'; F.elegido = true; F.pilotId = v; { const p = pilotList(F).find(x => x.id === v); if (p) F.teamId = p.teamId; } view.keepScroll = true; break;
    case 'track': view.look = 'mesa'; F.track = +v; api.setTrack(+v); view.keepScroll = true; break;
    case 'toggleTrack': { const i = +v; F.custom = F.custom.includes(i) ? F.custom.filter(x => x !== i) : [...F.custom, i].sort((a, b) => a - b); view.keepScroll = true; break; }
    // ---- Modo historia ----
    case 'newCareer': {
      const nombre = (F.nombre || '').trim() || 'Alex', apellido = (F.apellido || '').trim() || 'Rivera';
      cs = C.newCareer({ nombre, apellido, nat: F.nat, num: Math.max(2, Math.min(99, F.num | 0 || 27)), calendar: F.calendar, length: F.length, difficulty: F.difficulty, sprints: !!F.sprints }, { f1Teams: TEAMS, nTracks: N_ACTUALES, nTodos: TRACKS.length });
      // el rival cambia en cada historia: se recuerdan los últimos para no repetirlos
      try { cs.evitar = JSON.parse(localStorage.getItem('fu.rivales') || '[]'); } catch { cs.evitar = []; }
      persistCareer(); view.form = null; break;
    }
    case 'negotiate': view.negotiate = id; view.negForm = null; view.negResult = null; view.keepScroll = true; break;
    case 'cancelNeg': view.negotiate = null; view.negResult = null; view.keepScroll = true; break;
    case 'sendNeg': {
      const f = view.negForm, o = cs.offers.find(x => x.id === id);
      const ask = { salary: f.salary >= 10 ? f.salary : o.salary, years: f.years, level: f.level };
      if (f.role && f.role !== o.role) ask.role = f.role;
      const r = C.negotiateOffer(cs, id, ask);
      view.negResult = { id, result: r.result, notes: r.notes };
      const tn = cs.world.teams[o.teamId].nombre;
      say(`<b>${esc(tn)}: ${{ acepta: 'acepta tu propuesta', contraoferta: 'responde con una contraoferta', rechaza: 'se retira de la negociación', cerrada: 'oferta cerrada' }[r.result]}</b> · ${(r.notes || []).map(esc).join(' · ')}`, r.result === 'acepta' ? 'ok' : r.result === 'rechaza' ? 'warn' : '');
      if (r.result === 'acepta') api.audio?.uiSfx?.('confirm'); else if (r.result === 'contraoferta') api.audio?.uiSfx?.('event');
      if (r.result === 'contraoferta') view.negForm = { salary: o.salary, years: o.years, level: o.level, role: o.role };
      persistCareer(); view.keepScroll = true; break;
    }
    case 'sign': { const of = cs.offers.find(x => x.id === id); const nueva = !cs.historia, r = C.signOffer(cs, id); persistCareer(); if (nueva && cs.historia) try { localStorage.setItem('fu.rivales', JSON.stringify([cs.world.drivers[cs.historia.rivalId].apellido, ...(cs.evitar || [])].slice(0, 4))); } catch { /* sin almacenamiento: el rival sale igual por sorteo */ } if (r.ok && of) signingFanfare(cs.world.teams[of.loan?.toTeamId || of.teamId], of); view.negotiate = null; say(r.ok ? '<b>Contrato firmado.</b>' : esc(r.error), r.ok ? 'ok' : 'warn'); if (cs.phase !== 'contrato_inicial' && view.tab !== 'mercado') view.tab = 'resumen'; break; }
    case 'reject': C.rejectOffer(cs, id); persistCareer(); view.keepScroll = true; break;
    case 'refuseLoan': C.refuseLoan(cs, id); persistCareer(); say('Rechazas la cesión: quedas libre y entras en el mercado.', 'warn'); break;
    case 'escena': lanzarEscena(0); return;
    case 'plan': H.elegirPlan(cs, +v); persistCareer(); view.keepScroll = true; break;
    case 'beginSeason': C.beginCompetition(cs); persistCareer(); break;
    case 'runSession': runCareerSession(); return;
    case 'skipPractice': { const { sess } = careerEventCtx(); C.skipSession(cs, sess.key); persistCareer(); break; }
    case 'simSession': simCareerSession(); return;
    case 'runTest': runReserveTest(); return;
    case 'advanceRound': { C.simulatePlayerRound(cs); persistCareer(); say('Ronda disputada. Revisa la clasificación y tus mensajes.'); break; }
    case 'replace': { C.answerReplacement(cs, id, v === '1'); persistCareer(); say(v === '1' ? '<b>Aceptado:</b> corres la próxima ronda con el equipo.' : 'Has rechazado la sustitución.'); break; }
    case 'closeMarket': {
      const p = worldPlayer(cs.world);
      if (!(p.contract && p.contract.to >= cs.world.year + 1) && !b.dataset.confirm) { b.dataset.confirm = '1'; b.querySelector('b').textContent = 'Sin contrato: pulsa otra vez para confirmar'; return; }
      C.closeMarket(cs); persistCareer(); view.tab = 'resumen'; say(`<b>Temporada ${cs.world.year}</b> · pretemporada en marcha.`); break;
    }
    case 'msg': { const m = cs.inbox.find(x => x.id === id); if (m) m.read = true; view.msg = view.msg === id ? null : id; persistCareer(); view.keepScroll = true; break; }
    case 'deleteCareer': if (!b.dataset.confirm) { b.dataset.confirm = '1'; b.textContent = 'Pulsa otra vez para borrar definitivamente'; return; } clearSlot('career'); marca.career = null; cs = null; view.tab = 'resumen'; break;
    // ---- Campeonato ----
    case 'champCreate': {
      const teams = F.cat === 'F1' ? f1TeamsFor(F.teamId) : TEAMS;
      const custom = teams.find(t => t.id === F.teamId && t.isCustom);
      if (F.calendar === 'personalizado' && F.custom.length < 2) { say('Elige al menos 2 circuitos para el calendario personalizado.', 'warn'); break; }
      const [cn, ...cap] = custom ? custom.piloto.split(' ') : [];
      ch = createChampionship({ previo, cat: F.cat, teamId: F.teamId, calendar: F.calendar, custom: F.custom, length: F.length, sprints: !!F.sprints, noPractice: !F.practice, noQuali: !F.quali, difficulty: F.difficulty,
        driver: { nombre: (F.nombre || '').trim() || cn || 'Piloto', apellido: (F.apellido || '').trim() || cap.join(' ') || 'Jugador', abrev: custom?.abrev, num: custom?.num } },
        { f1Teams: teams, nTracks: N_ACTUALES, nTodos: TRACKS.length });
      ch.config.difficulty = F.difficulty;
      persistChamp(); view.form = null; view.tab = 'resumen'; break;
    }
    case 'champRun': runChampSession(); return;
    case 'champSkip': { const { sess } = champCtx(); recordChampionshipSession(ch, sess.key, null, ch.season.round); persistChamp(); break; }
    case 'champSim': {
      const { s, ev, sess } = champCtx();
      const ents = eventEntries(s, ev);
      const grid = sess.type === 'race' ? sessionGrid(s, ev, sess, ents.map(x => x.driverId)) : null;
      const before = snapshot(s), round = ev.round;
      const res = sess.type === 'practice' ? null : simulateSession(sess, ents, C.ratingFn({ world: ch.world }), () => rnd(ch.world), grid);
      recordChampionshipSession(ch, sess.key, res, round); persistChamp();
      if (res) say(`<b>${esc(sess.label)} simulada</b> · ${puestoTxt(res, ch.world.playerId)}${sess.type === 'race' ? ` · +${diffPts(s, before)[ch.world.playerId] || 0} pts` : ''}`);
      break;
    }
    case 'champNew': previo = ch?.season.calendar; clearSlot('championship'); marca.championship = null; ch = null; view.form = null; break;
    case 'champDelete': if (!b.dataset.confirm) { b.dataset.confirm = '1'; b.textContent = 'Pulsa otra vez para abandonar'; return; } previo = ch?.season.calendar; clearSlot('championship'); marca.championship = null; ch = null; view.form = null; break;
    // ---- sueltos ----
    case 'qualiStart': startQuali(); return;
    case 'raceStart': startSingleRace(); return;
    default: return;
  }
  render();
}
