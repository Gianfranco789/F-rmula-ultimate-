// Coches de costado (y uno de frente/atrás) con la pintura del juego. Uso: node scripts/ver-autos.mjs salida.jpg lado|frente|atras id,id,… [calidad]
import { chromium } from 'playwright'; import { startServer } from '../server.mjs';
const [out, view = 'lado', ids = '', q = 'ultra'] = process.argv.slice(2), sv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 800, height: 450 } }); p.on('pageerror', e => console.log('ERR', e.stack?.slice(0, 400))); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 300)));
await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?nointro=1&q=${q}`); await p.waitForFunction(() => window.__game?.showroom, null, { timeout: 90000 }); await p.evaluate(() => { window.requestAnimationFrame = () => 0; });
const data = await p.evaluate(async ({ view, ids }) => {
  const THREE = await import('three'), C = await import('./js/car.js'), D = { ...await import('./js/tracks.js'), ...await import('./js/modes/world.js') }, L = await import('./js/carGlb.js'); await C.preloadCars();
  const all = Object.values(D).flatMap(v => Array.isArray(v) ? v.filter(t => t && t.id && t.c1) : []), seen = new Set(), T = all.filter(t => !seen.has(t.id) && seen.add(t.id)).filter(t => !ids || ids.split(',').includes(t.id));
  const W = 1000, H = view === 'lado' ? 260 : 420, R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(W, H); R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true;
  const S = new THREE.Scene(); S.background = new THREE.Color('#8f979d'); S.add(new THREE.HemisphereLight('#dfe9ff', '#777', 1.6)); const s = new THREE.DirectionalLight('#fff3e0', 3.2); s.position.set(view === 'atras' ? 2 : 5, 6, view === 'atras' ? -6 : 4); S.add(s);
  const pm = new THREE.PMREMGenerator(R), e = new THREE.Scene(); e.background = new THREE.Color('#9fb4c8'); const sky = new THREE.Mesh(new THREE.BoxGeometry(6, .2, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5) })); sky.position.y = 8; e.add(sky); const g = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#44464a' })); g.position.y = -1; e.add(g); S.environment = pm.fromScene(e, .02).texture;
  const cam = view === 'lado' ? new THREE.OrthographicCamera(-2.95, 2.95, .767 * 1.02, -.767 * 1.02, .1, 50) : new THREE.PerspectiveCamera(30, W / H, .1, 60); if (view === 'lado') cam.position.set(10, .60, .05), cam.lookAt(0, .60, .05); else { const k = view === 'frente' ? 1 : -1; cam.position.set(3.2, 1.7, 7.2 * k); cam.lookAt(0, .35, .2 * k); }
  const o = document.createElement('canvas'), col = view === 'lado' ? 2 : 2; o.width = W * col; o.height = H * Math.ceil(T.length / col); const x = o.getContext('2d');
  T.forEach((t, i) => { const m = C.buildCar({ num: 12, ...t }, { player: true, isPlayer: true, category: t.id.startsWith('f2-') ? 'F2' : 'F1', hero: true }); S.add(m.root); m.update?.({}, .016); R.render(S, cam); x.drawImage(R.domElement, i % col * W, Math.floor(i / col) * H); S.remove(m.root); });
  return o.toDataURL('image/jpeg', .9);
}, { view, ids });
(await import('node:fs')).writeFileSync(out, Buffer.from(data.split(',')[1], 'base64')); await b.close(); process.exit(0);
