// FORMULA ULTIMATE — Pantalla de carrera en línea: entrar, crear o unirse a una sala, elegir piloto, reglas y salida.
import { TRACKS, TEAMS } from './tracks.js';
import { raceEntries } from './modes/bridge.js';
import { refWorld, gridDrivers, entriesFor } from './modes/standalone.js';
import { pilotPicker, seg, row, whereCard, trackPicker } from './modes/ui.js';
import { crestSVG } from './crest.js';
import { Session, getRoom, watchLobby, announce, cleanNick, cleanCode, newCode } from './net.js';

const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DIF = ['Novato', 'Profesional', 'Leyenda'];

export function createOnline(api) {
  // api: { show, startRace, toMenu, audio, store, toast, state }
  const body = $('#onlineBody'), G = gridDrivers(TEAMS, 'F1'), P = G.map(d => ({ id: d.id, teamId: d.teamId, team: d.team, label: `${d.nombre} ${d.apellido}`, short: d.apellido, num: d.num }));
  const saved = api.store.get('online', {}) || {}; const me = { nick: cleanNick(saved.nick) || '', pilot: saved.elegido && P.some(p => p.id === saved.pilot) ? saved.pilot : '' };      // nadie viene elegido
  let joined = false, ses = null, rooms = [], st = 'inicio', err = '', stopLobby = null, tab = 'piloto', busy = false, code = '';
  const keep = () => api.store.set('online', me), byId = id => P.find(p => p.id === id) || P[0];

  async function open() {
    api.show('online'); if (ses) { onSession('vuelta'); return; } if (st !== 'inicio') st = 'inicio'; render();
    if (stopLobby) return; busy = true; render(); const r = await getRoom(); busy = false;
    if (!r) { st = 'sin'; render(); return; } st = 'inicio'; render(); try { stopLobby = await watchLobby(l => { rooms = l || []; if (!l) stopLobby = null; if (!ses && api.state.screen === 'online') render(); }); } catch (e) { console.warn('Salas abiertas', e); }
  }
  async function enter(c, cfg) {
    if (busy) return; me.nick = cleanNick(me.nick) || 'Piloto ' + (10 + Math.random() * 89 | 0); keep(); busy = true; err = ''; joined = !cfg; render();
    try {
      ses = await Session.open(c, me, TRACKS.length, cfg); ses.on_(onSession); tab = 'piloto'; announceMine();
    } catch (e) { ses = null; err = e?.code === 'not_permitted' ? 'Tu cuenta no puede usar salas en este juego.' : e?.code === 'limit_reached' ? 'No entran más salas ahora mismo. Prueba en un rato.' : 'No se pudo entrar a la sala. Prueba otra vez.'; }
    busy = false; render();
  }
  async function leave() { const s = ses; ses = null; announce(null); if (s) await s.close(); st = 'inicio'; render(); }
  function announceMine() { announce(ses?.isHost ? ses : null); }
  function onSession(why) {
    if (!ses) return; if (why === 'fin') { ses = null; err = 'Se cortó la conexión con la sala.'; announce(null); if (api.state.screen === 'online') render(); else api.toast('Conexión perdida', 'La sala se cerró', '#E10A1E'); return; }
    announceMine(); const c = ses.cfg, mine = c?.grid?.some(g => g[1] === ses.meId);
    if (c?.rid && c.rid !== ses.rid && c.rid !== lastRid && c.go !== c.rid && mine && api.state.screen === 'online') { launch(); return; }
    if (api.state.screen === 'online' && !body.contains(document.activeElement?.closest?.('input'))) render();
  }
  let lastRid = '';

  // ---------------- parrilla ----------------
  function start() {
    const s = ses, c = s.cfg; if (!s.isHost || s.busy) return; const used = new Set(), hum = [];
    for (const p of s.people.slice(0, 20)) { let id = P.some(x => x.id === p.pilot) ? p.pilot : ''; if (!id || used.has(id)) { const fr = P.filter(x => !used.has(x.id)); id = (id && fr.find(x => x.teamId === byId(id).teamId) || fr[Math.random() * fr.length | 0]).id; } used.add(id); hum.push([id, p.peer, p.nick]); }
    const free = P.filter(x => !used.has(x.id)); for (let i = free.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [free[i], free[j]] = [free[j], free[i]]; }
    const grid = [...hum, ...free.slice(0, Math.min(c.bots, 22 - hum.length)).map(x => [x.id, '', ''])]; for (let i = grid.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [grid[i], grid[j]] = [grid[j], grid[i]]; }
    s.callRace(grid);
  }
  function launch() {
    const s = ses, c = s.cfg; lastRid = c.rid; s.enter(c.rid); const w = refWorld(TEAMS), ents = entriesFor(w, 'F1'), all = Object.fromEntries(raceEntries(w, ents, c.dif).map(e => [e.driverId, e]));
    const entries = c.grid.filter(g => all[g[0]]).map(([id, peer, nick]) => { const e = all[id]; return { ...e, isPlayer: peer === s.meId, team: { ...e.team, isPlayer: peer === s.meId, ...(peer ? { piloto: nick || 'Piloto', abrev: (nick || 'PIL').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase() || 'PIL' } : {}) } }; });
    const event = {
      net: s, trackIdx: c.track, title: `En línea · Sala ${s.code}`, sessionLabel: 'Carrera en línea', session: { key: 'race', type: 'race', kind: 'race', label: 'Carrera en línea', laps: c.laps }, timed: false, laps: c.laps,
      entries, grid: entries.map(e => e.driverId), seed: c.seed, useGarage: false, sim: { weather: c.wx, collisions: c.col, damage: c.dmg, tyreWear: 'x1', startCompound: 'auto' },
      onDone: res => ({ title: 'Carrera en línea', sub: `${TRACKS[c.track].nombre} · ${c.laps} ${c.laps === 1 ? 'vuelta' : 'vueltas'} · Sala ${s.code}`, continueLabel: 'Volver a la sala', onContinue: open, stats: [[`P${res.player.grid} → ${res.player.dnf ? 'DNF' : 'P' + res.player.pos}`, 'Salida → llegada'], [res.player.overtakes || 0, 'Adelantamientos'], [`+${String(res.player.penaltySec || 0).replace('.', ',')} s`, 'Sanción']] }), onExit: open
    };
    api.startRace({ event });
  }

  // ---------------- vistas ----------------
  function render() {
    const sc = [body.querySelector('.rs-opts')?.scrollTop || 0, body.querySelector('.m-pilots')?.scrollLeft || 0, body.querySelector('.m-tracks')?.scrollLeft || 0];
    $('#onlineSub').textContent = ses ? `Sala ${ses.code}` : 'Juega con tus amigos'; body.innerHTML = ses ? roomView() : homeView(); body.classList.toggle('rs-body', !!ses);
    const a = body.querySelector('.rs-opts'), b = body.querySelector('.m-pilots'), t = body.querySelector('.m-tracks'); if (a) a.scrollTop = sc[0]; if (b) b.scrollLeft = sc[1]; if (t) t.scrollLeft = sc[2];
    for (const cv of body.querySelectorAll('canvas[data-map]')) api.drawTrackMap(cv, TRACKS[+cv.dataset.map], 120, 70);
  }
  function homeView() {
    if (st === 'sin') return `<div class="on-home"><h3>No hay conexión para jugar en línea</h3><p>El juego en línea funciona cuando abres el juego desde su enlace en Claude, con tu sesión iniciada. Si te lo pasó un amigo, pídele que te invite con tu cuenta.</p><div class="on-acts"><button class="btn" data-on="retry">Volver a probar</button></div></div>`;
    return `<div class="on-home">${err ? `<div class="m-flash warn">${esc(err)}</div>` : ''}
      <label class="on-f"><span>Tu nombre en pista</span><input id="onNick" maxlength="14" autocomplete="off" placeholder="Piloto" value="${esc(me.nick)}"></label>
      <div class="on-two"><div><h3>Crear una sala</h3><p>Eliges circuito, vueltas y reglas, y pasas el código a tus amigos.</p><button class="cta" data-on="create" ${busy ? 'disabled' : ''}><b>${busy ? 'Conectando…' : 'Crear sala'}</b></button></div>
      <div><h3>Unirme con un código</h3><div class="on-join"><input id="onCode" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${esc(code)}" aria-label="Código de sala"><button class="cta" data-on="join" ${busy ? 'disabled' : ''}><b>Entrar</b></button></div></div></div>
      ${rooms.length ? `<h3>Salas abiertas</h3><div class="on-rooms">${rooms.map(r => `<button data-on="room" data-v="${r.code}" ${busy ? 'disabled' : ''}><b>${r.code}</b><span>${esc(r.nick)} · ${esc(TRACKS[r.track]?.nombre || '')}</span><small>${r.num} ${r.num === 1 ? 'piloto' : 'pilotos'}${r.busy ? ' · corriendo' : ''}</small></button>`).join('')}</div>` : ''}
      <p class="on-note">Para invitar: comparte el juego desde el botón Compartir de Claude con la cuenta de cada amigo y pásale el código. Todos tienen que tener el juego abierto.</p></div>`;
  }
  function roomView() {
    const s = ses, c = s.cfg, host = s.isHost; if (!c) return `<div class="on-home"><h3>Entrando a la sala ${esc(s.code)}…</h3><p>Buscando al anfitrión.</p><div class="on-acts"><button class="btn" data-on="leave">Salir</button></div></div>`;
    const taken = {}; for (const p of s.people) if (!p.me && P.some(x => x.id === p.pilot)) taken[p.pilot] = p.nick; const mine = s.people.find(p => p.me), def = TRACKS[c.track], guests = s.people.filter(p => !p.h), ready = guests.every(p => p.ok);
    const ppl = `<div class="on-ppl">${s.people.map(p => { const d = P.find(x => x.id === p.pilot), run = c.rid && p.in === c.rid; return `<div class="${p.me ? 'me' : ''}">${d ? crestSVG(d.team, { size: 26, cls: 'crest' }) : '<i></i>'}<b>${esc(p.nick)}</b><span>${d ? `${esc(d.num)} ${esc(d.short)}` : 'Sin piloto'}</span><small class="${run ? 'run' : p.h || p.ok ? 'ok' : ''}">${run ? 'En pista' : p.h ? 'Anfitrión' : p.ok ? 'Listo' : 'Eligiendo'}</small></div>`; }).join('')}</div>`;
    const rules = host ? `${row('Vueltas', seg('laps', [1, 2, 3, 5, 8, 12, 20].map(n => [n, n]), c.laps))}${row('Rivales IA', seg('bots', [0, 4, 8, 12, 19].map(n => [n, n || 'Ninguno']), c.bots))}${row('Nivel IA', seg('dif', DIF.map((l, i) => [i, l]), c.dif))}${row('Clima', seg('wx', [['auto', 'Según circuito'], ['seco', 'Seco'], ['nublado', 'Nublado'], ['lluvia', 'Lluvia'], ['variable', 'Variable']], c.wx))}${row('Contacto', seg('col', [['libre', 'Sí, sin sanciones'], ['realista', 'Con sanciones'], ['fantasma', 'Sin choques']], c.col))}${row('Daños', seg('dmg', [['off', 'No'], ['reducido', 'Reducidos'], ['completo', 'Completos']], c.dmg))}`
      : `<p class="on-rules">${c.laps} ${c.laps === 1 ? 'vuelta' : 'vueltas'} · ${c.bots ? `${c.bots} rivales IA (${DIF[c.dif]})` : 'sin rivales IA'} · ${{ auto: 'clima según el circuito', seco: 'seco', nublado: 'nublado', lluvia: 'lluvia', variable: 'clima variable' }[c.wx]} · ${{ fantasma: 'sin choques', realista: 'choques con sanción', libre: 'choques sin sanción' }[c.col]} · daños ${{ off: 'desactivados', reducido: 'reducidos', completo: 'completos' }[c.dmg]}<br>Las reglas las elige el anfitrión.</p>`;
    const cta = s.busy ? `<button class="cta wide" disabled><b>Carrera en curso…</b></button>` : !P.some(x => x.id === (mine?.pilot || me.pilot)) ? `<button class="cta wide" disabled><b>Elige piloto</b></button>` : host ? `<button class="cta wide" data-on="start"><b>${guests.length ? ready ? 'Largar' : 'Largar igual' : 'Largar solo'}</b></button>` : `<button class="cta wide" data-on="ready"><b>${mine?.ok ? 'Listo ✓' : 'Estoy listo'}</b></button>`;
    return `<div class="rs"><div class="rs-opts"><div class="on-code"><span>Código</span><b>${esc(s.code)}</b><button class="btn" data-on="leave">Salir de la sala</button></div>${joined && s.people.length < 2 ? '<p class="on-rules">No hay nadie más en esta sala. Si esperabas encontrar a tus amigos, revisa que el código esté bien escrito.</p>' : ''}${ppl}${pilotPicker(P, mine?.pilot || me.pilot, taken)}${rules}</div>${whereCard(def)}<div class="rs-foot">${cta}${host ? trackPicker(c.track) : ''}</div></div>`;
  }
  body.addEventListener('input', e => { if (e.target.id === 'onNick') { me.nick = e.target.value; keep(); } if (e.target.id === 'onCode') { code = e.target.value = cleanCode(e.target.value); } });
  body.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') { e.stopPropagation(); if (e.key === 'Enter' && e.target.id === 'onCode' && code.length === 4) enter(code); } });
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-on],[data-act]'); if (!b || b.disabled) return; api.audio?.ui(); const v = b.dataset.v;
    switch (b.dataset.on) {
      case 'create': enter(newCode(), { track: api.getTrack(), laps: 3, bots: 8, dif: 1, wx: 'auto', col: 'libre', dmg: 'reducido', rid: '', go: '', seed: 1, grid: [] }); return;
      case 'join': if (code.length === 4) enter(code); else { err = 'El código son 4 letras.'; render(); } return;
      case 'room': enter(v); return; case 'leave': leave(); return; case 'retry': open(); return;
      case 'start': start(); return; case 'ready': ses.setMe({ ok: !ses.people.find(p => p.me)?.ok }); return;
    }
    if (!ses) return; if (b.dataset.act === 'pilot') { me.pilot = v; me.elegido = true; keep(); ses.setMe({ pilot: v }); }
    else if (b.dataset.act === 'track') ses.setCfg({ track: +v }); else if (b.dataset.act === 'seg') ses.setCfg({ [b.dataset.name]: isNaN(+v) ? v : +v });
  });
  $('#onlineBack').onclick = () => { api.audio?.ui(); if (ses) leave(); else api.toMenu(); };
  // en la sala, el coche del piloto elegido; antes, la pista
  const backdrop = () => { const d = ses?.cfg && P.find(x => x.id === (ses.people.find(p => p.me)?.pilot || me.pilot)); return d ? { team: d.team } : ses?.cfg ? { k: 'mesa', pista: ses.cfg.track } : { k: 'foto' }; };
  return { open, backdrop, get session() { return ses; } };
}
