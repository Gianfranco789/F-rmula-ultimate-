// Saca de cada circuito lo que da sombra o tapa cielo (tribunas, muros, edificios, puentes, árboles) y los focos, para hornear su luz en Blender.
// node tools/blender/luz_exporta.mjs carpeta 0,6,7   →  <id>.bin (triángulos) y <id>.json; después: blender -b -P tools/blender/luz_hornea.py -- carpeta id…
import { createRequire } from 'module'; import fs from 'fs'; const R = new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), [OUT, TR] = process.argv.slice(2); const { chromium } = createRequire(R + '/')('playwright'); const { startServer } = await import(R + '/server.mjs'); const sv = await startServer(0, '127.0.0.1'); fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const t of TR.split(',')) {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.setDefaultTimeout(200000); p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?q=alta&dynres=0&nointro=1&auto=race&autopilot=1&track=${t}&clima=seco`); await p.waitForFunction(() => window.__game?.race?.player);
  const r = await p.evaluate(async () => {
    window.__freeze = true; const T = __game.race.track, g = T.group, tri = [], D = 230; const V = T.pts[0].constructor, v = new V();
    const lejos = (x, z) => { const n = T.nearest(x, z, 10); return n.i < 0 || n.d > D; };
    const mete = (geo, ini, n, m, vi = 0) => { const P = geo.attributes.position, I = geo.index?.array; for (let k = ini; k < ini + n; k += 3) { const q = []; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(P, I ? I[k + j] : k + j); if (m) v.applyMatrix4(m); q.push(v.x, v.y, v.z); } if (!lejos((q[0] + q[3] + q[6]) / 3, (q[2] + q[5] + q[8]) / 3)) tri.push(...q); } };
    g.updateMatrixWorld(true); const M = g.matrixWorld.clone(), cuenta = {};
    g.traverse(o => { if (!o.isMesh || !/^mundo_(kit|hitos|edificios)$/.test(o.name)) return; const a = tri.length;
      if (o.isBatchedMesh) { for (let i = 0; i < o._instanceInfo.length; i++) { const q = o._instanceInfo[i]; if (!q.active) continue; o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); const f = o._geometryInfo[q.geometryIndex]; mete(o.geometry, f.start, f.count, M); } }
      else mete(o.geometry, 0, o.geometry.index.count, o.matrixWorld); cuenta[o.name] = (tri.length - a) / 9; });
    const arb = []; g.traverse(o => { if (o.name === 'mundo_arboles') for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); const e = M.elements; if (!lejos(e[12], e[14])) arb.push([+e[12].toFixed(1), +e[13].toFixed(1), +e[14].toFixed(1), +e[0].toFixed(1), +e[5].toFixed(1)]); } });
    // suelo: rejilla de alturas de 4 m sólo cerca de la pista
    const MG = 120, B = T.box, x0 = Math.floor(B.min.x - MG), z0 = Math.floor(B.min.z - MG), S = Math.max(B.max.x + MG - x0, B.max.z + MG - z0), n = Math.ceil(S / 4) + 1, H = new Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + i * 4, z = z0 + j * 4, q = T.nearest(x, z, 7); let h = null; if (q.i >= 0 && q.d < MG + 10) { const d = Math.max(0, q.d - T.half[q.i] - 3), pista = T.pts[q.i].y + .05, h0 = T.heightAt(x, z); h = d <= 0 ? pista : Math.max(h0, d < 6 ? pista + (h0 - pista) * d / 6 : h0); h = +h.toFixed(2); } H[j * n + i] = h; }
    const F = new Float32Array(tri), u = new Uint8Array(F.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return { bin: btoa(s), j: { id: T.def.id, hora: T.def.hora, x0, z0, S, n, H, arb, cuenta, pts: T.pts.slice(0, T.N).map((p, i) => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +(T.half[i] ?? 6).toFixed(2), +(T.dark?.[i] ?? 1).toFixed(2)]), focos: (T.lamps || []).map(l => [l.x, l.y, l.z, l.fx, l.fz, l.big ? 1 : 0].map(v => +v.toFixed(3))) } };
  });
  fs.writeFileSync(`${OUT}/${r.j.id}.bin`, Buffer.from(r.bin, 'base64')); fs.writeFileSync(`${OUT}/${r.j.id}.json`, JSON.stringify(r.j)); console.log(r.j.id, r.j.hora, 'lado', r.j.S | 0, 'm · triángulos', JSON.stringify(r.j.cuenta), '· árboles', r.j.arb.length, '· focos', r.j.focos.length, (r.bin.length * .75 / 1e6).toFixed(0) + ' MB'); await p.close();
}
await b.close(); process.exit(0);
