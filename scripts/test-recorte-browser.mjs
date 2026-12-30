// Lotes del mundo: cada pieza de la lista de dibujo tiene que ir con su propia forma, también después de redibujar la sombra lejana.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright'); const { startServer } = await import('../server.mjs'), sv = await startServer(0, '127.0.0.1');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 640, height: 296 } }); p.setDefaultTimeout(150000); let mal = 0; const ok = (n, v, x = '') => { console.log(v ? 'OK  ' : 'FALLA', n, x); if (!v) mal++; }; p.on('pageerror', e => ok('sin errores', false, e.message));
await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?q=alta&gfx=mobile&dynres=0&nointro=1&auto=race&autopilot=1&track=0&clima=seco`); await p.waitForFunction(() => window.__game?.race?.player);
const R = await p.evaluate(() => {
  __freeze = true; const g = __game, L = []; const raiz = g.scene || g.race.scene; raiz.traverse(o => { if (o.isBatchedMesh && o._instanceInfo.length) L.push(o) /* los tramos de pista son un lote sin piezas: no pasan por recorte.js */; });
  // formas que tuvo cada pieza: al cambiar el nivel de detalle puede seguir un rato con la anterior, que también es suya
  for (const o of L) { o.__f = o._instanceInfo.map(q => new Set([q.geometryIndex])); const f = o.setGeometryIdAt; o.setGeometryIdAt = function (i, g) { (o.__f[i] ||= new Set()).add(g); return f.call(this, i, g); }; }
  // se mira en el momento de dibujar: sombra lejana, sombra cercana y cámara
  let lejanas = 0; const N = { lejana: 0, cercana: 0, camara: 0 }, mira = (o, c) => { const B = o.geometry.index.array.BYTES_PER_ELEMENT, I = o._indirectTexture.image.data; for (let k = 0; k < o._multiDrawCount; k++) if (![...(o.__f[I[k]] || [])].some(g => o._geometryInfo[g].start * B === o._multiDrawStarts[k])) N[c]++; };
  for (const o of L) { const f = o.onBeforeShadow, h = o.onBeforeRender; o.onBeforeShadow = function (r, x, c, lc, ...q) { f.call(this, r, x, c, lc, ...q); if (lc.right > 100) lejanas++; mira(this, lc.right > 100 ? 'lejana' : 'cercana'); }; o.onBeforeRender = function (...a) { h.apply(this, a); mira(this, 'camara'); }; }
  let piezas = 0; g.sim(20); g.post.render(); lejanas = N.lejana = N.cercana = N.camara = 0; /* ya en marcha: las listas armadas antes de anotar no cuentan */ for (let i = 0; i < 24; i++) { g.sim(.5); g.post.render(); } for (const o of L) piezas += o._multiDrawCount; return { lotes: L.length, piezas, lejanas, ...N };
});
ok('hay lotes con lista propia y se redibujó la sombra lejana', R.lotes > 0 && R.piezas > 100 && R.lejanas > 0, JSON.stringify(R)); ok('ninguna pieza se dibuja con la forma de otra', R.lejana + R.cercana + R.camara === 0);
await b.close(); console.log(mal ? `${mal} FALLAS` : 'TODO OK'); process.exit(mal ? 1 : 0);
