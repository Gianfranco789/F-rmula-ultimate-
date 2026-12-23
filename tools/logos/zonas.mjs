// Mide qué parte de la chapa se ve de costado en el modelo del juego (máscara de 1 cm). Uso: node tools/logos/zonas.mjs <carpeta de salida>
import { chromium } from 'playwright'; import { startServer } from '../../server.mjs'; import fs from 'node:fs';
const out = process.argv[2], sv = await startServer(0, '127.0.0.1'), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?nointro=1&q=media`); await p.waitForFunction(() => window.__game?.showroom, null, { timeout: 60000 }); await p.evaluate(() => { window.requestAnimationFrame = () => 0; });
for (const cat of ['F1', 'F2']) {
  const d = await p.evaluate(async cat => {
    const THREE = await import('three'), C = await import('./js/car.js'), { TEAMS } = await import('./js/tracks.js'); await C.preloadCars(); const K = 4, W = 590 * K, H = 120 * K;
    const R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); R.setPixelRatio(1); R.setSize(W, H); const cam = new THREE.OrthographicCamera(-2.95, 2.95, .6, -.6, .1, 50); cam.position.set(10, .6, 0); cam.lookAt(0, .6, 0);
    const m = C.buildCar({ ...TEAMS[0], cat }, { player: true, category: cat, hero: true }), S = new THREE.Scene(); S.background = new THREE.Color(0, 0, 0); S.add(m.root); let map = null, big = 0;
    m.root.traverse(o => { if (o.isMesh) for (const q of [o.material].flat()) if (q.map?.image?.width === q.map?.image?.height && q.clearcoat > .4 && q.map.image.width > big) { big = q.map.image.width; map = q.map; } });
    const paint = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ gl_FragColor = u.y < .4 ? vec4(1.,0.,0.,1.) : u.y > .8 && u.y < .92 && u.x < .25 ? vec4(0.,1.,0.,1.) : u.y > .8 && u.y < .92 && u.x < .5 ? vec4(0.,0.,1.,1.) : vec4(.3,.3,.3,1.); }', side: THREE.DoubleSide }), black = new THREE.MeshBasicMaterial({ color: '#000', side: THREE.DoubleSide });
    m.root.traverse(o => { if (o.isMesh) { const f = q => q.map === map ? paint : q.transparent ? new THREE.MeshBasicMaterial({ visible: false }) : black; o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material); } }); R.render(S, cam); return [R.domElement.toDataURL('image/png'), big, map?.uuid];
  }, cat); fs.writeFileSync(`${out}/zona-${cat}.png`, Buffer.from(d[0].split(',')[1], 'base64')); console.log(cat, d[1], d[2]);
}
await b.close(); process.exit(0);
