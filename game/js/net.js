// FORMULA ULTIMATE — Carrera en línea. Salas por código sobre el canal «room» de la página (claude.use('room')).
// Reparto: cada jugador simula SU coche y publica su estado; los rivales de la máquina los simula el primer jugador humano
// de la parrilla que siga en pista (si se va, los hereda el siguiente). Los demás los ven con predicción sobre el trazado.
// Todo lo que llega de otros se valida: es entrada ajena, nunca se usa como marcado ni como autoridad.

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const fin = (v, d = 0) => typeof v === 'number' && isFinite(v) ? v : d;
export const cleanNick = s => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const ABC = 'ABCDEFGHJKLMNPRSTUVWXYZ', COMP = ['blando', 'medio', 'duro', 'intermedio', 'lluvia'];
export const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), x => ABC[x % ABC.length]).join('');
export const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const roomName = c => 'sala-' + c.toLowerCase();

let roomP = null;
export function getRoom() {
  return roomP || (roomP = (async () => {
    if (!window.claude?.use) { await null; roomP = null; return null; }      // sin recordar el «no»: «Volver a probar» tiene que volver a mirar
    const r = await Promise.race([(async () => { try { return await window.claude.use('room'); } catch { return null; } })(), new Promise(r => setTimeout(r, 15000, null))]);
    if (!r) roomP = null; return r;
  })());
}

// configuración de sala: solo valores conocidos
export function cleanCfg(c, nTracks) {
  if (!c || typeof c !== 'object') return null;
  const pick = (v, l, d) => l.includes(v) ? v : d;
  return {
    track: clamp(fin(c.track) | 0, 0, nTracks - 1), laps: clamp(fin(c.laps, 3) | 0, 1, 80), bots: clamp(fin(c.bots, 5) | 0, 0, 19), dif: clamp(fin(c.dif, 1) | 0, 0, 2),
    wx: pick(c.wx, ['auto', 'seco', 'nublado', 'lluvia', 'variable'], 'seco'), col: pick(c.col, ['libre', 'realista', 'fantasma'], 'libre'), dmg: pick(c.dmg, ['off', 'reducido', 'completo'], 'reducido'),
    rid: String(c.rid || '').slice(0, 12), go: String(c.go || '').slice(0, 12), seed: fin(c.seed, 1) | 0,
    grid: Array.isArray(c.grid) ? c.grid.slice(0, 22).filter(g => Array.isArray(g)).map(g => [String(g[0] || '').slice(0, 40), g[1] ? String(g[1]).slice(0, 64) : '', cleanNick(g[2])]) : []
  };
}

export class Session {
  constructor(room, lobby, code, me, nTracks) { this.room = room; this.lobby = lobby; this.code = code; this.me = me; this.nT = nTracks; this.alive = true; this.cfg = null; this.host = null; this.meId = null; this.people = []; this.subs = new Set(); this.pk = new Map(); this.t0 = Date.now(); this.lastSeen = new Map(); this.sent = 0; }
  static async open(code, me, nTracks, cfg) {
    const lobby = await getRoom(); if (!lobby) throw new Error('sin-canal');
    const room = await lobby.join(roomName(code)); const s = new Session(room, lobby, code, me, nTracks);
    if (cfg) s.hostCfg = cfg;
    await room.presence({ v: 1, n: me.nick, d: me.pilot, ok: false, in: '', h: cfg ? 1 : 0, ...(cfg ? { cfg } : {}) });
    s.off = room.onPeers(c => s.onPeers(c), () => { s.alive = false; clearInterval(s.tick); s.people = s.people.filter(p => p.me); s.emit('fin'); });      // sin conexión la carrera sigue: los rivales de la máquina pasan a este aparato
    s.offC = room.onConnection(k => { s.on = k; s.emit('red'); }, () => {});
    s.tick = setInterval(() => s.keep(), 700); return s;
  }
  on_(f) { this.subs.add(f); return () => this.subs.delete(f); }
  emit(why) { for (const f of [...this.subs]) f(why); }
  onPeers({ peers }) {
    const now = performance.now(); this.people = [];
    for (const p of peers) {
      if (p.kind === 'agent') continue; const q = p.presence || {}; if (p.sameTab) this.meId = p.peer; if (q.v !== 1 && !p.sameTab) continue;
      this.lastSeen.set(p.peer, now);
      this.people.push({ peer: p.peer, me: p.sameTab, nick: cleanNick(q.n) || 'Piloto', pilot: String(q.d || '').slice(0, 40), ok: !!q.ok, in: String(q.in || ''), ld: String(q.ld || ''), h: q.h === 1, raw: q });
      if (!p.sameTab && q.s && this.race) this.packet(p.peer, q.s);
    }
    this.people.sort((a, b) => a.peer < b.peer ? -1 : 1);
    const hosts = this.people.filter(p => p.h), h = hosts[0] || null; if (h) this.noHost = 0;
    this.host = h; if (h && !h.me) { const c = cleanCfg(h.raw.cfg, this.nT); if (c) { this.cfg = c; if (this.hostCfg && this.people.find(p => p.me)?.h) { this.hostCfg = null; this.room.presence({ h: 0, cfg: null }).catch(() => {}); } } } else if (h?.me) this.cfg = cleanCfg(this.hostCfg, this.nT);
    const sig = this.people.map(p => [p.peer, p.nick, p.pilot, p.ok, p.in, p.ld, p.h].join()).join('|') + JSON.stringify(this.cfg);
    if (sig !== this.sig) { this.sig = sig; this.emit('sala'); }
  }
  get isHost() { return !!this.host?.me; }
  // sin anfitrión (se fue o la sala estaba vacía): toma el relevo el primero de la lista
  keep() {
    if (!this.alive || !this.meId) return; if (this.host) { if (this.isHost) this.hostTick(); return; }
    this.noHost = (this.noHost || 0) + 1; if (this.noHost < 4 || this.people[0]?.peer !== this.meId) return;
    this.calledAt = performance.now(); this.hostCfg = this.cfg || cleanCfg({ track: 0 }, this.nT); this.room.presence({ h: 1, cfg: this.hostCfg }).catch(() => {});
  }
  hostTick() {      // luz verde cuando han cargado todos (o a los 60 s, con los que estén)
    const c = this.hostCfg; if (!c?.rid || c.go === c.rid) return; const need = c.grid.filter(g => g[1]).map(g => this.people.find(p => p.peer === g[1])).filter(Boolean);
    if (need.length && (need.every(p => p.ld === c.rid) || performance.now() - this.calledAt > 60000 && need.some(p => p.ld === c.rid))) this.setCfg({ go: c.rid });
  }
  setMe(p) { if (p.nick !== undefined) this.me.nick = p.nick; if (p.pilot !== undefined) this.me.pilot = p.pilot; return this.room.presence({ ...(p.nick !== undefined ? { n: p.nick } : {}), ...(p.pilot !== undefined ? { d: p.pilot } : {}), ...(p.ok !== undefined ? { ok: p.ok } : {}) }).catch(() => {}); }
  setCfg(p) { if (!this.isHost) return; this.hostCfg = { ...this.hostCfg, ...p }; this.cfg = cleanCfg(this.hostCfg, this.nT); this.room.presence({ cfg: this.hostCfg }).catch(() => {}); this.emit('sala'); }
  // carrera en curso: alguien de la parrilla sigue dentro o cargando
  get busy() { const c = this.cfg; return !!c?.rid && this.people.some(p => p.in === c.rid); }
  callRace(grid) { this.calledAt = performance.now(); this.setCfg({ rid: Math.random().toString(36).slice(2, 10), go: '', seed: (Math.random() * 1e6 | 0) + 1, grid }); }

  // ---------------- en pista ----------------
  enter(rid) { this.rid = rid; this.room.presence({ in: rid, ld: '', s: null }).catch(() => {}); }
  loaded(race) {
    this.race = race; this.pk.clear(); race.net = this; const g = this.cfg.grid; this.gridPeers = g.map(x => x[1]);
    race.cars.forEach((c, k) => { c.net = { k, owner: this.gridPeers[c.netK ?? k], gone: 0 }; c.remote = !c.isPlayer; });
    this.room.presence({ ld: this.rid }).catch(() => {});
  }
  leaveRace() { this.race = null; this.rid = ''; this.room.presence({ in: '', ld: '', s: null, ok: false }).catch(() => {}); }
  get go() { return !this.alive || !!this.cfg && this.cfg.go === this.rid; }
  botOwner() { for (const id of this.gridPeers) if (id && this.people.some(p => p.peer === id && p.in === this.rid)) return id; return this.meId; }
  packet(peer, s) {
    if (!Array.isArray(s.c) || s.r !== this.rid) return; let o = this.pk.get(peer); if (!o) this.pk.set(peer, o = { off: null, t: -1 });
    const t = fin(s.t, -1); if (t === o.t || t < 0) return; o.t = t; o.at = performance.now();
    const lag = this.race.time - t; o.off = o.off === null || Math.abs(lag - o.off) > 1.5 ? lag : lag < o.off ? lag : o.off + (lag - o.off) * .02;
    const bo = this.botOwner();
    for (const a of s.c) { if (!Array.isArray(a)) continue; const c = this.race.cars.find(x => x.net.k === a[0]); if (!c || !c.remote || !(c.net.owner ? c.net.owner === peer : peer === bo)) continue; this.apply(c, a, t, o); }
  }
  apply(c, a, t, o) {
    const n = c.net, N = this.race.track.N, S = { t, o, s: clamp(fin(a[1]), -N, N * 90), lat: clamp(fin(a[2]) / 100, -90, 90), rel: clamp(fin(a[3]) / 1000, -3.2, 3.2), v: clamp(fin(a[4]) / 10, -15, 115), steer: clamp(fin(a[5]) / 100, -.7, .7), thr: clamp(fin(a[6]) / 10, 0, 1), brk: clamp(fin(a[7]) / 10, 0, 1), fl: fin(a[8]) | 0, lap: clamp(fin(a[9]) | 0, 0, 99), best: fin(a[10]) > 0 ? a[10] / 1000 : Infinity, fin: fin(a[11]) / 1000, pen: clamp(fin(a[12]) / 100, 0, 600), comp: COMP[a[13] | 0] || 'medio' };
    const L = n.last; S.dl = L && t > L.t + .01 && t - L.t < .6 ? clamp((S.lat - L.lat) / (t - L.t), -14, 14) : 0; n.last = S; n.at = performance.now();
  }
  // un paso de física de un coche ajeno
  stepRemote(c, dt) {
    const n = c.net, S = n.last, p = c.phys, t = p.track, N = t.N; p.capturePrevState();
    p.contactCool = Math.max(0, p.contactCool - dt); p.ghostT = Math.max(0, p.ghostT - dt); if (!S) return;
    const age = clamp(this.race.time - S.t - S.o.off + .06, 0, .7), i0 = ((Math.floor(S.s) % N) + N) % N, k = clamp(1 - S.lat * (t.curv[i0] || 0), .5, 1.6);
    const rate = S.v * Math.cos(S.rel) / k / t.ds, want = S.s + rate * age, wl = S.lat + S.dl * Math.min(age, .3);
    if (n.s === undefined || Math.abs(want - n.s) * t.ds > 30) { n.s = want; n.lat = wl; n.rel = S.rel; n.snap = true; }
    n.s += rate * dt; n.s += (want - n.s) * (1 - Math.exp(-dt * 7)); n.lat += (wl - n.lat) * (1 - Math.exp(-dt * 9)); n.rel += wrap(S.rel - n.rel) * (1 - Math.exp(-dt * 10));
    const b = Math.floor(n.s), f = n.s - b, i = ((b % N) + N) % N, j = (i + 1) % N, A = t.pts[i], B = t.pts[j], sa = t.side[i], sb = t.side[j], sx = sa.x + (sb.x - sa.x) * f, sz = sa.z + (sb.z - sa.z) * f;
    p.pos.x = A.x + (B.x - A.x) * f + sx * n.lat; p.pos.z = A.z + (B.z - A.z) * f + sz * n.lat;
    const ha = Math.atan2(t.tan[i].x, t.tan[i].z), hb = Math.atan2(t.tan[j].x, t.tan[j].z), h = ha + wrap(hb - ha) * f + n.rel, h0 = p.heading;
    p.heading = h; p.yawRate = clamp(wrap(h - h0) / dt, -4, 4); p.v += (S.v - p.v) * (1 - Math.exp(-dt * 12)); p.vLat = 0;
    p.index = i; p.progress = b; p.updateTrackPos(); p.pos.y = p.y;
    p.steer = p.steerInput = S.steer; p.throttle = S.thr; p.brake = S.brk; p.overtakeActive = !!(S.fl & 1); if (p.P.drs) { p.drsOpen = !!(S.fl & 16); p.aeroMode += clamp((p.drsOpen ? 1 : 0) - p.aeroMode, -dt / .16, dt / .4); } p.inPit = !!(S.fl & 2); p.boost = 0;
    p.accel = (S.thr - S.brk * 3) * 10; p.pitch += (clamp(-p.accel * .0006, -.012, .012) * -1 - p.pitch) * Math.min(1, dt * 6); p.roll += (clamp(p.yawRate * p.v * .00035, -.016, .016) - p.roll) * Math.min(1, dt * 6);
    p.lap = Math.max(p.lap, S.lap); p.bestLap = S.best; p.penalty = S.pen; if (p.tyre && p.tyre.compound !== S.comp && this.setComp) this.setComp(p, S.comp);
    p.gear = clamp(1 + Math.floor(Math.abs(p.v) / 11.5), 1, 8); p.rpm = p.P.rpmIdle + (p.P.rpmMax - p.P.rpmIdle) * clamp(.45 + .5 * ((Math.abs(p.v) / 11.5) % 1), 0, 1);
    if (S.fl & 4 && !p.finished) { p.finished = true; p.finishTime = S.fin; } if (S.fl & 8) { c.dnf = true; p.retired = true; } if (S.fl & 32) c.dsq = true;
    if (n.snap) { n.snap = false; p.snapRenderState(); }
  }
  // cada paso: relevo de la IA, desconectados y envío (20 por segundo)
  step(dt, makeAI) {
    const r = this.race; if (!r) return; this.acc = (this.acc || 0) + dt; if (this.acc < .05) return; this.acc = 0;
    const mine = this.botOwner() === this.meId, now = performance.now();
    for (const c of r.cars) {
      if (c.isPlayer) continue; const n = c.net;
      if (!n.owner) { if (mine && c.remote) { c.remote = false; c.ai = makeAI(c); } else if (!mine && !c.remote) { c.remote = true; n.last = null; n.s = undefined; } continue; }
      const P = this.people.find(p => p.peer === n.owner), out = !P || P.in !== this.rid || n.at && now - n.at > 12000;
      if (!out) n.gone = 0; else if (!n.gone) n.gone = now; if (n.gone && now - n.gone > 4000 && !c.garage && !c.phys.finished) { c.dnf = true; c.garage = true; c.model.root.visible = false; r.rc.changed = true; this.onGone?.(c); }
    }
    const pack = c => { const p = c.phys, t = p.track, i = p.index, hT = Math.atan2(t.tan[i].x, t.tan[i].z); return [c.net.k, +(p.progress + p.frac).toFixed(2), Math.round(p.lat * 100), Math.round(wrap(p.heading - hT) * 1000), Math.round(p.v * 10), Math.round(p.steer * 100), Math.round(p.throttle * 10), Math.round(p.brake * 10), (p.overtakeActive ? 1 : 0) | (p.inPit ? 2 : 0) | (p.finished && p.finishTime > 0 && !p.estimated ? 4 : 0) | (c.dnf ? 8 : 0) | (p.drsOpen ? 16 : 0) | (c.dsq ? 32 : 0), p.lap, isFinite(p.bestLap) ? Math.round(p.bestLap * 1000) : 0, p.finished && isFinite(p.finishTime) ? Math.round(p.finishTime * 1000) : 0, Math.round((p.penalty || 0) * 100), Math.max(0, COMP.indexOf(p.tyre?.compound))]; };
    this.sent++; this.room.presence({ s: { r: this.rid, t: +r.time.toFixed(3), c: r.cars.filter(c => !c.remote && !c.garage).map(pack) } }).catch(() => {});
  }
  async close() { this.alive = false; clearInterval(this.tick); this.off?.(); this.offC?.(); this.subs.clear(); try { await this.room.leave(); } catch { } }
}

// anuncio de salas abiertas en el vestíbulo común
export async function watchLobby(fn) {
  const r = await getRoom(); if (!r) return null;
  return r.onPeers(({ peers }) => { const m = new Map(); for (const p of peers) { const s = p.presence?.sala; if (!s || typeof s !== 'object' || p.sameTab) continue; const c = cleanCode(s.c); if (c.length === 4) m.set(c, { code: c, nick: cleanNick(s.n) || 'Piloto', track: fin(s.t) | 0, num: clamp(fin(s.k, 1) | 0, 1, 22), busy: !!s.b }); } fn([...m.values()]); }, () => fn(null));
}
export async function announce(s) { const r = await getRoom(); r?.presence({ sala: s ? { c: s.code, n: s.me.nick, t: s.cfg?.track || 0, k: s.people.length, b: s.busy } : null }).catch(() => {}); }
