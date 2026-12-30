// Reglas de las salas en línea sin navegador (sala falsa y reloj falso): clima según circuito, relevo de anfitrión con un jugador que no
// termina de cargar, conexión cortada antes de la largada y en carrera, y juego abierto fuera de la plataforma.
import { Session, cleanCfg, getRoom } from '../game/js/net.js'; import { climaSegunCircuito } from '../game/js/lluvia.js';
const canal = { si: 1 }; let bad = 0; const ok = (t, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${t}  ${typeof x === 'string' ? x : JSON.stringify(x)}`); if (!c) bad++; };
globalThis.window = {}; ok('Sin plataforma: no hay sala, sin error', await getRoom().catch(() => 'error') === null);
window.claude = { use() { throw new Error('no disponible'); } }; ok('Plataforma que falla al pedir la sala: no hay sala, sin error', await getRoom().catch(() => 'error') === null);
ok('«Según circuito» llega a todos los de la sala', cleanCfg({ track: 1, wx: 'auto' }, 13).wx === 'auto'); ok('Un clima desconocido se descarta', cleanCfg({ wx: '<b>' }, 13).wx === 'seco'); ok('Misma semilla, mismo clima en todos los aparatos', climaSegunCircuito('spa', 77) === climaSegunCircuito('spa', 77));
let salto = 0; const real = performance.now.bind(performance); performance.now = () => real() + salto;
const G = [['d1', 'a', 'Ana'], ['d2', 'b', 'Beto'], ['d3', 'c', 'Ceci'], ['d4', '', '']], cfg = { track: 0, laps: 3, bots: 1, rid: 'r1', go: '', seed: 4, grid: G }, esp = ms => new Promise(r => setTimeout(r, ms));
const sala = async (yo, otros) => { const st = { yo: {}, otros }; let ver, cortar; const emitir = () => ver({ peers: [{ peer: yo, sameTab: true, kind: 'viewer', presence: st.yo }, ...Object.entries(st.otros).map(([peer, presence]) => ({ peer, kind: 'viewer', presence }))] });
  window.claude = { use: async () => ({ join: async () => ({ presence: async p => { st.yo = { ...st.yo, ...p }; ver && setTimeout(emitir, 0); }, onPeers: (f, e) => { ver = f; cortar = e; setTimeout(emitir, 0); return () => {}; }, onConnection: () => () => {}, leave: async () => {} }) }) };
  Object.assign(canal, await window.claude.use()); const s = await Session.open('ABCD', { nick: yo, pilot: 'd2' }, 13); await esp(20); return { s, st, emitir, cortar: () => cortar(new Error('corte')) }; };
window.claude = { use: async () => canal }; ok('«Volver a probar» encuentra la sala cuando la plataforma responde', !!(await getRoom().catch(() => null))?.si);
{ // el anfitrión convoca y se va; Ceci nunca termina de cargar: el nuevo anfitrión tiene que dar la salida igual
  const { s, st, emitir } = await sala('b', { a: { v: 1, h: 1, n: 'Ana', in: 'r1', cfg }, c: { v: 1, n: 'Ceci', in: 'r1' } }); s.enter('r1'); await s.room.presence({ ld: 'r1' }); delete st.otros.a; emitir(); await esp(3600);
  ok('Se va el anfitrión: el siguiente toma el relevo con la misma carrera', s.isHost && s.cfg.rid === 'r1' && !s.go, { host: s.isHost, go: s.go }); salto += 61000; await esp(1500); ok('Quien no carga no frena la salida más de un minuto', s.go, { go: s.go });
  let fin = 0; s.on_(w => { if (w === 'fin') fin++; }); clearInterval(s.tick);
}
{ // se corta la conexión esperando la luz verde
  const { s, cortar } = await sala('b', { a: { v: 1, h: 1, n: 'Ana', in: 'r1', cfg }, c: { v: 1, n: 'Ceci', in: 'r1' } }); s.enter('r1'); await esp(20);
  const auto = (k, isPlayer) => ({ isPlayer, garage: false, phys: { finished: false }, model: { root: { visible: true } }, k }), race = { time: 0, rc: {}, cars: G.map((g, k) => auto(k, g[1] === 'b')) };
  s.gridPeers = G.map(g => g[1]); s.race = race; race.cars.forEach((c, k) => { c.net = { k, owner: G[k][1], gone: 0 }; c.remote = !c.isPlayer; }); let ia = 0, fin = 0; s.on_(w => { if (w === 'fin') fin++; });
  const antes = s.go, dueño = s.botOwner(); cortar(); ok('Conexión cortada antes de largar: avisa y la carrera sale igual', !antes && s.go && fin === 1, { antes, go: s.go, fin });
  const paso = () => { try { s.step(.06, () => { ia++; return {}; }); } catch { /* el envío necesita una pista real */ } }; paso(); salto += 5000; paso();
  ok('Los rivales de la máquina pasan a este aparato y los ausentes se retiran', dueño === 'a' && ia === 1 && race.cars[3].ai && race.cars[0].garage && race.cars[2].garage, { dueño, ia }); clearInterval(s.tick);
}
console.log(bad ? `FALLAN ${bad}` : 'TODO OK'); process.exit(bad ? 1 : 0);
