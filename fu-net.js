/* Fórmula Ultimate · salas online (etapa 2). WebRTC P2P en estrella con PeerJS: el anfitrión abre la sala
   "fu-<CÓDIGO>", los demás se conectan a él y el anfitrión reenvía los mensajes. Godot lee con fuNet.poll(). */
(function () {
  const Q = [];                       // eventos para Godot
  const push = (o) => Q.push(JSON.stringify(o));
  const qs = new URLSearchParams(location.search);
  const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  const OPTS = qs.get('peerhost')
    ? { host: qs.get('peerhost'), port: +(qs.get('peerport') || 9000), path: '/', secure: false, config: ICE, debug: 1 }
    : { config: ICE, debug: 1 };
  let peer = null, host = false, code = '', toHost = null;
  const conns = new Map();            // anfitrión: peerId -> conexión
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const mkCode = () => Array.from({ length: 5 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

  function wire(c) {
    c.on('data', (d) => {
      let o; try { o = typeof d === 'string' ? JSON.parse(d) : d; } catch (e) { return; }
      o.from = c.peer;
      if (host) {                     // reenviar a los demás clientes
        const s = JSON.stringify(o);
        for (const [id, k] of conns) if (id !== c.peer && k.open) k.send(s);
      }
      Q.push(JSON.stringify(o));
    });
    c.on('close', () => { conns.delete(c.peer); push({ t: 'left', from: c.peer }); if (!host) push({ t: 'net', s: 'closed' }); });
    c.on('error', (e) => push({ t: 'net', s: 'error', why: String(e && e.type || e) }));
  }
  function fail(e) { push({ t: 'net', s: 'error', why: String(e && e.type || e) }); }

  window.fuNet = {
    ok: typeof Peer !== 'undefined',
    poll() { if (!Q.length) return '[]'; const s = '[' + Q.join(',') + ']'; Q.length = 0; return s; },
    host() {
      this.leave(); host = true; code = mkCode();
      peer = new Peer('fu-' + code, OPTS);
      peer.on('open', (id) => push({ t: 'net', s: 'hosting', code, id }));
      peer.on('connection', (c) => { c.on('open', () => { conns.set(c.peer, c); push({ t: 'joined', from: c.peer }); }); wire(c); });
      peer.on('error', (e) => { if (e && e.type === 'unavailable-id') { this.host(); return; } fail(e); });
    },
    join(c) {
      this.leave(); host = false; code = String(c || '').toUpperCase().trim();
      peer = new Peer(OPTS);
      peer.on('open', (id) => {
        toHost = peer.connect('fu-' + code, { reliable: true, serialization: 'raw' });
        toHost.on('open', () => push({ t: 'net', s: 'joined', code, id }));
        wire(toHost);
      });
      peer.on('error', (e) => fail(e));
    },
    send(s) {                         // anfitrión: a todos · cliente: al anfitrión (que reenvía)
      if (host) { for (const k of conns.values()) if (k.open) k.send(s); }
      else if (toHost && toHost.open) toHost.send(s);
    },
    leave() {
      try { for (const k of conns.values()) k.close(); if (toHost) toHost.close(); if (peer) peer.destroy(); } catch (e) {}
      conns.clear(); toHost = null; peer = null; host = false;
    },
    myId() { return peer ? peer.id : ''; },
  };
  window.addEventListener('pagehide', () => window.fuNet.leave());
})();
