// Mapas de luz horneados: cada circuito tiene el suyo, con el tamaño y el encuadre que dice luzMapas.js, y la pista queda dentro.
import fs from 'node:fs'; import path from 'node:path';
const R = path.resolve(import.meta.dirname, '..'); const { LUZ_MAPAS } = await import(R + '/game/js/luzMapas.js'); const { TRACKS } = await import(R + '/game/js/trackData.js').then(m => m.TRACKS ? m : import(R + '/game/js/tracks.js'));
let mal = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'MAL  ') + t); if (!c) mal++; };
const tam = (f) => { const b = fs.readFileSync(f), t = b.toString('latin1', 12, 16); return t === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : t === 'VP8L' ? (v => [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1])(b.readUInt32LE(21)) : [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]; };
for (const t of TRACKS) {
  const m = LUZ_MAPAS[t.id]; ok(!!m, `${t.id}: tiene mapa de luz`); if (!m) continue; const f = `${R}/game/assets/luz/${t.id}.webp`; ok(fs.existsSync(f), `${t.id}: archivo`); if (!fs.existsSync(f)) continue;
  const [w, h] = tam(f), foco = t.hora === 'noche' || t.hora === 'crepusculo'; ok(!!m[6] === foco, `${t.id}: canal de focos ${foco ? 'sí' : 'no'} (${t.hora})`); ok(w === m[4] && h === m[5] * (m[6] ? 2 : 1), `${t.id}: tamaño ${w}×${h}`); ok(m[2] > 300 && m[3] > 300 && Math.max(w, m[5]) <= 2048 && fs.statSync(f).size < 200e3, `${t.id}: encuadre ${m[2] | 0}×${m[3] | 0} m y peso`);
}
console.log(mal ? `FALLAN ${mal}` : 'TODO OK'); process.exit(mal ? 1 : 0);
