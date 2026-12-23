// Isolated WebGPU vs WebGL 2 compatibility & performance comparison harness (Three.js r170).
// Does NOT modify the game renderer. Runs an identical PBR + instanced + shadow scene on:
//   1) THREE.WebGLRenderer (WebGL 2 — current Formula Ultimate engine)
//   2) THREE.WebGPURenderer (auto WebGPU -> WebGL 2 fallback)
//   3) THREE.WebGPURenderer({ forceWebGL: true })
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const HTML = `<!doctype html><html><head><meta charset="utf-8"><title>WebGPU vs WebGL2 Benchmark</title></head>
<body style="margin:0;background:#111;overflow:hidden">
<canvas id="c" width="960" height="540"></canvas>
<script type="module">
window.__runBench = async function(mode) {
  const result = {
    mode,
    hasNavigatorGpu: !!navigator.gpu,
    adapterInfo: null,
    webgl2Renderer: null,
    backendUsed: null,
    initMs: 0,
    firstFrameMs: 0,
    frames: 40,
    avgMs: 0,
    medianMs: 0,
    p95Ms: 0,
    shaderMaterialCompatible: null,
    ok: false,
    error: null
  };

  try {
    // Check WebGL 2 info
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      result.webgl2Renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    }
    if (navigator.gpu) {
      try {
        const ad = await navigator.gpu.requestAdapter();
        result.adapterInfo = ad ? { isFallbackAdapter: !!ad.isFallbackAdapter, features: ad.features ? ad.features.size : 0 } : 'null_adapter';
      } catch (e) { result.adapterInfo = 'err:' + e.message; }
    }

    const THREE = mode === 'webgl2'
      ? await import('/three/three.module.js')
      : await import('/three/three.webgpu.js');

    const canvas = document.createElement('canvas');
    canvas.width = 960; canvas.height = 540;
    document.body.innerHTML = '';
    document.body.appendChild(canvas);

    const t0 = performance.now();
    let renderer;
    if (mode === 'webgl2') {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      renderer.setSize(960, 540, false);
      renderer.shadowMap.enabled = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      result.backendUsed = 'WebGLRenderer (WebGL 2)';
    } else {
      renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: mode === 'webgpu_force_webgl' });
      renderer.setSize(960, 540, false);
      renderer.shadowMap.enabled = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      await renderer.init();
      result.backendUsed = renderer.backend?.isWebGPUBackend ? 'WebGPURenderer (WebGPU)' : 'WebGPURenderer (WebGL 2 Fallback)';
    }
    result.initMs = +(performance.now() - t0).toFixed(2);

    // Build identical stress scene: PBR physical car proxy + tarmac + shadow light + 2000 instanced props
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#202630');
    const camera = new THREE.PerspectiveCamera(58, 960 / 540, 0.1, 600);
    camera.position.set(0, 4.5, 10);
    camera.lookAt(0, 0.8, 0);

    scene.add(new THREE.HemisphereLight('#b6cbe8', '#4a4640', 1.2));
    const sun = new THREE.DirectionalLight('#fff1dc', 3.0);
    sun.position.set(18, 28, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 220),
      new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.78, metalness: 0.04 })
    );
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    scene.add(road);

    const carBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.65, 5.2),
      new THREE.MeshPhysicalMaterial({ color: '#E85B32', roughness: 0.28, metalness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08 })
    );
    carBody.position.set(0, 0.55, 0);
    carBody.castShadow = true;
    scene.add(carBody);

    const treeGeo = new THREE.ConeGeometry(0.9, 3.2, 6);
    const treeMat = new THREE.MeshStandardMaterial({ color: '#3b5a34', roughness: 0.9 });
    const inst = new THREE.InstancedMesh(treeGeo, treeMat, 2000);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 2000; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (12 + (i % 40) * 1.6);
      const z = -((i >> 1) % 250) * 1.5 + 20;
      m4.makeTranslation(x, 1.6, z);
      inst.setMatrixAt(i, m4);
    }
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);

    // Check raw GLSL ShaderMaterial compatibility (used by fx.js and env.js)
    try {
      const sm = new THREE.ShaderMaterial({
        vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'void main(){ gl_FragColor = vec4(1.0, 0.35, 0.2, 1.0); }'
      });
      const smMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), sm);
      smMesh.position.set(0, 2, -3);
      scene.add(smMesh);
      const tf0 = performance.now();
      renderer.render(scene, camera);
      result.firstFrameMs = +(performance.now() - tf0).toFixed(2);
      result.shaderMaterialCompatible = true;
      scene.remove(smMesh);
      smMesh.geometry.dispose();
      sm.dispose();
    } catch (e) {
      result.shaderMaterialCompatible = 'incompatible: ' + e.message;
      // Remove custom shader mesh and benchmark standard scene
      scene.children.filter(c => c.material?.isShaderMaterial).forEach(c => scene.remove(c));
      const tf0 = performance.now();
      renderer.render(scene, camera);
      result.firstFrameMs = +(performance.now() - tf0).toFixed(2);
    }

    const times = [];
    const wallTimes = [];
    let lastWall = performance.now();
    for (let i = 0; i < result.frames; i++) {
      carBody.rotation.y = Math.sin(i * 0.1) * 0.25;
      const s = performance.now();
      renderer.render(scene, camera);
      times.push(performance.now() - s);
      await new Promise(r => requestAnimationFrame(r));
      const nowW = performance.now();
      wallTimes.push(nowW - lastWall);
      lastWall = nowW;
    }
    times.sort((a, b) => a - b);
    wallTimes.sort((a, b) => a - b);
    result.avgMs = +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2);
    result.medianMs = +times[Math.floor(times.length / 2)].toFixed(2);
    result.p95Ms = +times[Math.floor(times.length * 0.95)].toFixed(2);
    result.wallAvgMs = +(wallTimes.reduce((a, b) => a + b, 0) / wallTimes.length).toFixed(2);
    result.wallP95Ms = +wallTimes[Math.floor(wallTimes.length * 0.95)].toFixed(2);
    result.ok = true;

    renderer.dispose();
  } catch (err) {
    result.error = err?.stack || err?.message || String(err);
  }
  return result;
};
</script></body></html>`;

const srv = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1').pathname;
  if (url === '/' || url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HTML);
    return;
  }
  if (url.startsWith('/three/')) {
    const file = join(ROOT, 'node_modules/three/build', url.slice('/three/'.length));
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
    return;
  }
  res.writeHead(404).end('Not found');
});

await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

const browser = await chromium.launch({
  headless: true,
  args: [
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--enable-webgl', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'
  ]
});

try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const logs = [];
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') logs.push(`[${m.type()}] ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
  const results = [];
  for (const mode of ['webgl2', 'webgpu_auto', 'webgpu_force_webgl']) {
    const startLogIdx = logs.length;
    const r = await page.evaluate(m => window.__runBench(m), mode);
    r.consoleWarningsOrErrors = logs.slice(startLogIdx);
    results.push(r);
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  srv.close();
}
