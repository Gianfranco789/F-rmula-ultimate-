// Podio de F2 en Silverstone con lluvia: ningún píxel inválido (NaN/infinito) en la imagen HDR y, si lo hubiera, el brillo no lo agranda.
// uso: node scripts/test-podio-browser.mjs [CARPETA de capturas]
import { chromium } from 'playwright'; import { startServer } from '../server.mjs'; import { mkdirSync } from 'node:fs';
const OUT = process.argv[2]; if (OUT) mkdirSync(OUT, { recursive: true }); let mal = 0, bien = 0;
const ok = (n, v, x = '') => { v ? bien++ : mal++; console.log(`${v ? 'BIEN' : 'MAL '} ${n}  ${typeof x === 'string' ? x : JSON.stringify(x)}`); };
const sv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1150, height: 606 } }), err = []; p.setDefaultTimeout(120000); p.on('pageerror', e => err.push(e.message));
await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?auto=race&autopilot=1&track=2&q=alta&dynres=0&nointro=1&clima=lluvia`); await p.waitForFunction(() => window.__game?.race);
await p.evaluate(async () => {
  window.__freeze = true; const W = await import('./js/modes/world.js'), g = window.__game, entries = [0, 1, 2].flatMap(i => [0, 1].map(k => ({ driverId: 'd' + i + k, team: { ...W.F2_TEAMS[i * 3], cat: 'F2', abrev: 'P' + i + k, piloto: 'Piloto ' + i + k }, skill: .95 - i * .01 - k * .005, isPlayer: !i && !k })));
  await g.startRace({ event: { trackIdx: 2, title: 'Podio', entries, grid: entries.map(e => e.driverId), laps: 1, session: { kind: 'sprint' }, sim: { weather: 'lluvia' } } });
});
const T0 = Date.now(); let hay = false;
while (!hay && Date.now() - T0 < 90000) hay = await p.evaluate(() => { const r = __game.race; if (r.player && !r.player.ai && r.phase === 'race' && !window.__ap) window.__ap = 1; for (let i = 0; i < 12 && !r.podium; i++) __game.sim(2, 1 / 60); return !!r.podium; });
ok('Llega al podio', hay); if (!hay) { await b.close(); process.exit(1); }
await p.waitForTimeout(3000);
const r = await p.evaluate(async () => {
  const THREE = await import('three'), g = __game, R = g.renderer, P = g.post, dt = 1 / 30, f = () => { const pd = g.race.podium; pd.espera = false; pd.t += dt; pd.api.update(dt, pd.t, g.camera); P.render(); };
  g.race.podium.t = Math.max(g.race.podium.t, g.race.podium.api.inicioPodio || 0);
  // cuenta de NaN/infinito leyendo los bits: comparar con isnan no es fiable en todas las GPU
  const out = new THREE.WebGLRenderTarget(1150, 606), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), m = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D t; void main(){ uvec3 e = floatBitsToUint(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb) & 0x7f800000u; gl_FragColor = vec4(any(equal(e, uvec3(0x7f800000u))) ? 1. : 0.); }', depthTest: false, toneMapped: false }); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
  const px = new Uint8Array(1150 * 606 * 4), mira = () => { m.uniforms.t.value = P.final.uniforms.tDiffuse.value; R.setRenderTarget(out); R.render(sc, cam); R.readRenderTargetPixels(out, 0, 0, 1150, 606, px); R.setRenderTarget(null); let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i]) n++; return n; };
  let malos = 0, peor = 0, N = 0; for (let k = 0; k < 40; k++) { for (let j = 0; j < 9; j++) { const pd = g.race.podium; pd.t += dt; pd.api.update(dt, pd.t, g.camera); } f(); const n = mira(); N++; if (n) malos++; peor = Math.max(peor, n); }
  // un punto NaN puesto a propósito delante de la cámara: ¿cuántos píxeles negros puros aparecen alrededor?
  const lee = () => { const gl = R.getContext(), a = new Uint8Array(240 * 240 * 4); P.render(); gl.readPixels(1150 / 2 - 120, 303 - 120, 240, 240, gl.RGBA, gl.UNSIGNED_BYTE, a); let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] === 0) n++; return n; };
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(position.xy * .006, -1., 1.); }', fragmentShader: 'uniform float z; void main(){ gl_FragColor = vec4(vec3(uintBitsToFloat(0x7fc00000u)), 1.); }', uniforms: { z: { value: 0 } }, depthTest: false, transparent: true })); q.frustumCulled = false; q.renderOrder = 1e6;
  const antes = lee(); g.race.scene.add(q); const con = lee(), nan = mira(); g.race.scene.remove(q); f();
  return { N, malos, peor, lluvia: +(g.race.weather.rain || g.race.weather.wet || 0).toFixed(2), antes, con, nan, lente: P.final.uniforms.lens.value };
});
ok(`Sin píxeles inválidos en ${r.N} imágenes del podio`, r.malos === 0, { imagenes: r.malos, peor: r.peor });
ok('El punto inválido de prueba existe', r.nan > 5, { puestos: r.nan });
ok('El brillo no lo convierte en un cuadrado negro', r.con - r.antes <= r.nan * 1.6 + 8, { negros: r.con - r.antes, puestos: r.nan });
ok("Llueve en la carrera y no hay gotas sobre la lente bajo el techo del podio", r.lluvia > .1 && r.lente < .02, { lluvia: r.lluvia, lente: r.lente });
ok('Sin errores', !err.length, err.slice(0, 2).join(' | '));
if (OUT) for (const [i, w] of [[1, 'cara'], [2, 'plano']]) {   // de cerca: la cara del ganador y la captura del podio
  await p.evaluate(([k]) => { const g = __game, R = g.renderer, pd = g.race.podium, G = pd.api.group; let h = null; G.traverse(o => { if (!h && o.isBone && /head/i.test(o.name)) h = o; }); const c = g.camera; if (k === 1 && h) { const a = c.position.clone(), q = h.getWorldPosition(a.clone()), d = a.clone().sub(q).setY(0).normalize(); c.position.copy(q).addScaledVector(d, .75); c.position.y += .08; q.y += .08; c.lookAt(q); c.updateMatrixWorld(); } g.post.render(); }, [i]);
  await p.screenshot({ path: `${OUT}/${w}.png` }); await p.evaluate(() => { const g = __game, pd = g.race.podium; pd.t += .03; pd.api.update(.03, pd.t, g.camera); });
}
console.log(`${bien}/${bien + mal} comprobaciones correctas`); await b.close(); process.exit(mal ? 1 : 0);
