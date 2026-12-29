// Canal «room» simulado entre pestañas (BroadcastChannel) para probar las salas sin la plataforma: mismas llamadas, 4 KiB por
// presencia, envío agrupado a 30 por segundo y latencia configurable (window.__lag, ms). Solo para pruebas.
(() => {
  const peer = 'p' + Math.random().toString(36).slice(2, 12), T0 = 60;
  function mk(name) {
    const ch = new BroadcastChannel('room-' + name), P = new Map(), subs = new Set(), conn = new Set(); let me = {}, dirty = false, alive = true, snap = [];
    const S = (id, pr) => Object.freeze({ peer: id, by: null, isMe: id === peer, sameTab: id === peer, kind: 'viewer', guest: false, presence: Object.freeze(pr), updatedAt: Date.now() });
    const fire = (joined, updated, left) => { snap = Object.freeze([...P.values()]); for (const f of subs) f({ peers: snap, joined, updated, left }); };
    P.set(peer, S(peer, {})); let ult = 0; const send = m => { const t = performance.now(); ult = Math.max(ult + 1, t + (window.__lag ?? T0) * (.7 + Math.random() * .6)); setTimeout(() => alive && ch.postMessage({ ...m, from: peer }), ult - t); };      // retardo variable, pero cada uno entrega en orden (si no, un estado viejo pisaba al último)
    ch.onmessage = ({ data: d }) => { if (d.k === 'bye') { const o = P.get(d.from); P.delete(d.from); if (o) fire([], [], [o]); return; } if (d.k === 'hi') send({ k: 'pr', pr: me, hello: 1 }); if (d.pr) { const nw = !P.has(d.from), s = S(d.from, d.pr); P.set(d.from, s); fire(nw ? [s] : [], nw ? [] : [s], []); } };
    send({ k: 'hi', pr: me }); const iv = setInterval(() => { if (dirty) { dirty = false; window.__tx = (window.__tx || 0) + 1; send({ k: 'pr', pr: structuredClone(me) }); } }, 33);
    addEventListener('pagehide', () => ch.postMessage({ k: 'bye', from: peer }));
    return { name, presence: async p => { const n = { ...me }; for (const k in p) if (p[k] === null) delete n[k]; else n[k] = p[k]; const L = new TextEncoder().encode(JSON.stringify(n)).length; window.__maxPres = Math.max(window.__maxPres || 0, L); if (L > 4096) { window.__over = L; throw { code: 'invalid_argument' }; } me = JSON.parse(JSON.stringify(n)); dirty = true; P.set(peer, S(peer, me)); setTimeout(() => fire([], [P.get(peer)], []), 0); },
      peers: () => snap, onPeers: f => { subs.add(f); setTimeout(() => { snap = [...P.values()]; f({ peers: snap, joined: snap, updated: [], left: [] }); }, 0); return () => subs.delete(f); }, connected: () => true, onConnection: f => { conn.add(f); setTimeout(() => f(true), 0); return () => conn.delete(f); }, emit: async () => {}, on: () => () => {}, leave: async () => { ch.postMessage({ k: 'bye', from: peer }); alive = false; clearInterval(iv); ch.close(); subs.clear(); } };
  }
  const lobby = { ...mk('_lobby'), join: async n => mk(n) }; window.claude = { use: async n => n === 'room' ? lobby : null };
})();
