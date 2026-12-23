// FORMULA ULTIMATE — Environment Showcase V2: aplicación (render, comparación antes/después, UI, estadísticas).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ctx, disposeObject } from './core.js';
import { LOD_COLORS } from './trees.js';

const SECTIONS = [
  { id: 'night', n: 1, label: 'Noche', load: () => import('./scenes/night.js') },
  { id: 'veg', n: 2, label: 'Vegetación 3D', load: () => import('./scenes/vegetation.js') },
  { id: 'landmarks', n: 3, label: 'Hitos', load: () => import('./scenes/landmarks.js') },
  { id: 'arch', n: 4, label: 'Arquitectura y gradas', load: () => import('./scenes/architecture.js') },
  { id: 'water', n: 5, label: 'Agua y grava', load: () => import('./scenes/watergravel.js') }
];
const GLOBAL_FEATURES = [
  { id: 'bloom', label: 'Bloom', cost: 2, on: true, note: '≈10 pasadas a resolución decreciente' },
  { id: 'shadows', label: 'Sombras dinámicas', cost: 3, on: true, note: 'Mapa de sombras PCF suave' }
];

// ---------------------------------------------------------------- estado (también vía #hash para capturas)
const qs = new URLSearchParams(location.hash.slice(1));
const state = {
  section: qs.get('s') || 'night', circuit: qs.get('c') || null, cam: qs.get('cam') || 'medium',
  mode: qs.get('mode') || 'after', quality: qs.get('q') || 'high', split: .5, features: {}
};
window.__env = { ready: false, state, get bundles() { return bundles; } };

// ---------------------------------------------------------------- render
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: qs.has('capture') });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
ctx.renderer = renderer;
ctx.pmrem = new THREE.PMREMGenerator(renderer);
ctx.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const camera = new THREE.PerspectiveCamera(50, 1, .1, 9000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = .08; controls.maxPolarAngle = Math.PI * .495;

const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
const renderPass = new RenderPass(new THREE.Scene(), camera);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .2, .4, .9);
composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(new OutputPass());
// medir solo la escena (incluye sombras y reflejos planos), sin el posproceso
let scenePass = { calls: 0, tris: 0 };
const _rp = renderPass.render.bind(renderPass);
renderPass.render = (...a) => { const i = renderer.info.render, c = i.calls, t = i.triangles; _rp(...a); scenePass = { calls: i.calls - c, tris: i.triangles - t }; };

function resize() {
  const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, state.quality === 'ultra' ? 2 : 1.5);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- escenas
let mod = null, bundles = { after: null, before: null }, building = false, buildMs = {};
const $ = (id) => document.getElementById(id);
function showLoading(on, msg = '') { $('loading').classList.toggle('off', !on); $('loading-msg').textContent = msg; }

async function ensure(variant) {
  if (bundles[variant]) return bundles[variant];
  const t0 = performance.now();
  showLoading(true, `${variant === 'after' ? 'Después (V2)' : 'Antes (juego actual)'} · ${state.quality === 'ultra' ? 'Ultra' : 'Alta'}`);
  await new Promise(r => setTimeout(r, 30));
  const b = await mod.build(state.circuit, variant, state.quality);
  b._cam = camera;
  // con scene.environment, Three ignora envMapIntensity por material: los materiales con valor propio
  // reciben el mapa explícito para conservar su ajuste (vidrio, hojas, agua)
  const envI = b.scene.environmentIntensity ?? 1;
  if (b.scene.environment) b.scene.traverse(o => {
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      if (!m || !m.isMeshStandardMaterial || m.envMap) return;
      // la vegetación está calibrada (impostores) contra la intensidad sin el refuerzo de cielo de setupDay
      if (m.userData.vegEnv) { m.envMap = b.scene.environment; m.envMapIntensity *= envI / (b.scene.userData.envBoost || 1); }
      else if (m.envMapIntensity !== 1) { m.envMap = b.scene.environment; m.envMapIntensity *= envI; }
    });
  });
  bundles[variant] = b;
  for (const f of mod.features || []) if (b.setFeature && state.features[f.id] !== undefined && state.features[f.id] !== f.on) b.setFeature(f.id, state.features[f.id]);
  // compilar y calentar sin mostrar
  renderer.compile(b.scene, camera);
  buildMs[variant] = performance.now() - t0;
  return b;
}
function drop() {
  for (const k of ['after', 'before']) if (bundles[k]) { bundles[k].dispose?.(); disposeObject(bundles[k].scene); bundles[k] = null; }
}
async function load({ keepCam = false } = {}) {
  if (building) return; building = true;
  window.__env.ready = false;
  try {
    drop();
    const S = SECTIONS.find(s => s.id === state.section) || SECTIONS[0];
    mod = await S.load();
    if (!state.circuit || !mod.circuits.some(c => c.id === state.circuit)) state.circuit = mod.circuits[0].id;
    for (const f of mod.features || []) if (state.features[f.id] === undefined) state.features[f.id] = f.on;
    await ensure('after');
    if (state.mode !== 'after') await ensure('before');
    if (!keepCam) setCam(state.cam, true);
    buildUI();
  } catch (e) { console.error(e); $('loading-msg').textContent = 'Error: ' + e.message; building = false; return; }
  showLoading(false); building = false;
  frames = 0;
}
let camAnim = null;
function setCam(name, instant = false) {
  state.cam = name;
  const c = bundles.after.cams[name]; if (!c) return;
  if (instant) { camera.position.copy(c.pos); controls.target.copy(c.target); camera.fov = c.fov || 50; camera.updateProjectionMatrix(); controls.update(); return; }
  camAnim = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), f0: camera.fov, c };
}

// ---------------------------------------------------------------- bucle
const clock = new THREE.Clock();
let frames = 0, fpsAcc = 0, fpsN = 0, fps = 0, cpuMs = 0, statsT = 0, per = {};
function renderBundle(b, left, right) {
  const t = clock.elapsedTime;
  b.update?.(0, t, camera, controls.target);
  renderer.toneMappingExposure = b.exposure ?? 1;
  bloom.enabled = state.features.bloom !== false && !!b.bloom;
  if (b.bloom) { bloom.strength = b.bloom.strength; bloom.radius = b.bloom.radius; bloom.threshold = b.bloom.threshold; }
  renderPass.scene = b.scene;
  const W = innerWidth, H = innerHeight;
  if (left !== undefined) { renderer.setScissorTest(true); renderer.setScissor(left * W, 0, (right - left) * W, H); }
  else renderer.setScissorTest(false);
  const c0 = renderer.info.render.calls, t0 = renderer.info.render.triangles;
  composer.render();
  renderer.setScissorTest(false);
  return { calls: renderer.info.render.calls - c0, tris: renderer.info.render.triangles - t0, scene: { ...scenePass } };
}
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, clock.getDelta());
  if (!bundles.after || building) return;
  if (camAnim) {
    camAnim.t = Math.min(1, camAnim.t + dt / .9);
    const k = camAnim.t < .5 ? 2 * camAnim.t * camAnim.t : 1 - (-2 * camAnim.t + 2) ** 2 / 2;
    camera.position.lerpVectors(camAnim.p0, camAnim.c.pos, k); controls.target.lerpVectors(camAnim.t0, camAnim.c.target, k);
    camera.fov = camAnim.f0 + ((camAnim.c.fov || 50) - camAnim.f0) * k; camera.updateProjectionMatrix();
    if (camAnim.t >= 1) camAnim = null;
  }
  if (dolly) dollyStep(dt);
  controls.update();
  const c0 = performance.now();
  renderer.info.reset();
  if (state.mode === 'split' && bundles.before) {
    per.before = renderBundle(bundles.before, 0, state.split);
    per.after = renderBundle(bundles.after, state.split, 1);
  } else if (state.mode === 'before' && bundles.before) { per = { before: renderBundle(bundles.before) }; }
  else per = { after: renderBundle(bundles.after) };
  cpuMs = cpuMs * .9 + (performance.now() - c0) * .1;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > .5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  frames++;
  if (frames === 6) window.__env.ready = true;
  if ((statsT += dt) > .25 || frames < 8) { statsT = 0; drawStats(); }
}

// ---------------------------------------------------------------- UI
function seg(el, items, cur, onPick, attr = 'data-v') {
  el.innerHTML = '';
  for (const it of items) {
    const b = document.createElement('button'); b.textContent = it.label; b.setAttribute(attr, it.id);
    if (it.id === cur) b.classList.add('on');
    b.onclick = () => onPick(it.id);
    el.appendChild(b);
  }
}
function buildNav() {
  const nav = $('sections'); nav.innerHTML = '';
  for (const s of SECTIONS) {
    const b = document.createElement('button'); b.innerHTML = `<i>${s.n}</i>${s.label}`;
    if (s.id === state.section) b.classList.add('on');
    b.onclick = () => { if (building || s.id === state.section) return; state.section = s.id; state.circuit = null; state.features = {}; buildNav(); load(); syncHash(); };
    nav.appendChild(b);
  }
}
function featRow(f, onChange) {
  const l = document.createElement('label'); l.className = 'feat';
  const on = state.features[f.id] ?? f.on;
  l.innerHTML = `<input type="checkbox" ${on ? 'checked' : ''}><span>${f.label}</span><span class="cost c${f.cost}">${['', 'bajo', 'medio', 'alto'][f.cost]}</span><small>${f.note || ''}</small>`;
  l.querySelector('input').onchange = (e) => onChange(e.target.checked);
  return l;
}
let extraState = {};
function buildUI() {
  seg($('circuits'), mod.circuits, state.circuit, (id) => { if (building) return; state.circuit = id; load(); syncHash(); });
  document.querySelectorAll('#cams button').forEach(b => { b.classList.toggle('on', b.dataset.cam === state.cam); b.onclick = () => { setCam(b.dataset.cam); document.querySelectorAll('#cams button').forEach(x => x.classList.toggle('on', x === b)); syncHash(); }; });
  document.querySelectorAll('#modes button').forEach(b => { b.classList.toggle('on', b.dataset.mode === state.mode); b.onclick = () => setMode(b.dataset.mode); });
  document.querySelectorAll('#quality button').forEach(b => { b.classList.toggle('on', b.dataset.q === state.quality); b.onclick = () => { if (building || state.quality === b.dataset.q) return; state.quality = b.dataset.q; resize(); load({ keepCam: true }); syncHash(); }; });
  const fe = $('features'); fe.innerHTML = '';
  for (const f of GLOBAL_FEATURES) fe.appendChild(featRow(f, (on) => setGlobal(f.id, on)));
  for (const f of mod.features || []) fe.appendChild(featRow(f, (on) => { state.features[f.id] = on; for (const k in bundles) bundles[k]?.setFeature?.(f.id, on); }));
  // demostración específica (LOD)
  const ex = bundles.after.extra, eg = $('extra-grp'), el = $('extra');
  eg.hidden = !ex; el.innerHTML = ''; extraState = {};
  if (ex) {
    const btn = (id, label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { extraState[id] = !extraState[id]; b.classList.toggle('on', extraState[id]); fn(extraState[id]); }; el.appendChild(b); return b; };
    if (ex.tint) { btn('tint', 'Colorear niveles de LOD', ex.tint); const lg = document.createElement('div'); lg.className = 'legend'; lg.innerHTML = LOD_COLORS.map((c, i) => `<span><i style="background:${c}"></i>${['LOD0', 'LOD1', 'Impostor'][i]}</span>`).join(''); el.appendChild(lg); }
    if (ex.exaggerate) btn('exa', 'Acercar transiciones (×0.3)', ex.exaggerate);
    if (ex.tint) btn('dolly', 'Travelling cerca → lejos', (on) => { dolly = on ? { t: 0 } : null; });
    if (ex.dist) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = `Distancias: LOD0 < ${ex.dist.l0} m · LOD1 < ${ex.dist.l1} m · impostor después (fundido ${ex.dist.b0}/${ex.dist.b1} m)`; el.appendChild(p); }
    if (ex.lodInfo) { const p = document.createElement('p'); p.className = 'hint'; p.innerHTML = 'Triángulos por árbol (LOD0 / LOD1 / impostor):<br>' + ex.lodInfo().join('<br>'); el.appendChild(p); }
  }
  $('caption').innerHTML = (state.mode === 'before' && bundles.before ? bundles.before.caption : bundles.after.caption) || '';
  updateSplitUI();
}
let dolly = null;
function dollyStep(dt) {
  const c = bundles.after.cams; dolly.t += dt / 14;
  const k = (1 - Math.cos(Math.min(1, dolly.t) * Math.PI)) / 2;
  camera.position.lerpVectors(c.close.pos, c.wide.pos, k); controls.target.lerpVectors(c.close.target, c.wide.target, k);
  if (dolly.t >= 1) dolly.t = 0;
}
function setGlobal(id, on) {
  state.features[id] = on;
  if (id === 'shadows') {
    renderer.shadowMap.enabled = on;
    for (const k in bundles) bundles[k]?.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); });
  }
}
async function setMode(m) {
  if (building) return;
  state.mode = m;
  if (m !== 'after' && !bundles.before) { building = true; try { await ensure('before'); } finally { building = false; showLoading(false); } }
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('caption').innerHTML = (m === 'before' ? bundles.before.caption : bundles.after.caption) || '';
  updateSplitUI(); syncHash();
}
function updateSplitUI() {
  const sp = state.mode === 'split';
  $('split-handle').hidden = !sp; $('split-handle').style.left = (state.split * 100) + '%';
  $('tag-before').hidden = state.mode === 'after'; $('tag-after').hidden = state.mode === 'before';
}
{
  const h = $('split-handle'); let drag = false;
  h.addEventListener('pointerdown', (e) => { drag = true; h.setPointerCapture(e.pointerId); e.stopPropagation(); });
  h.addEventListener('pointermove', (e) => { if (!drag) return; state.split = Math.min(.95, Math.max(.05, e.clientX / innerWidth)); h.style.left = (state.split * 100) + '%'; });
  h.addEventListener('pointerup', () => { drag = false; });
}
$('ui-toggle').onclick = () => document.body.classList.toggle('noui');
addEventListener('keydown', (e) => { if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('noui'); });
function syncHash() {
  const p = new URLSearchParams({ s: state.section, c: state.circuit || '', cam: state.cam, mode: state.mode, q: state.quality });
  history.replaceState(null, '', location.pathname + '#' + p.toString());
}
const fmt = (n) => Math.round(n).toLocaleString('es');
function drawStats() {
  const mem = renderer.info.memory, rows = [];
  const pv = (k) => per[k];
  const both = state.mode === 'split';
  const cell = (fn) => both ? `${fn(pv('before'))} | ${fn(pv('after'))}` : fn(pv(state.mode === 'before' ? 'before' : 'after'));
  if (both) rows.push(['', 'Antes | Después']);
  rows.push(['Draw calls (escena)', cell(p => p ? fmt(p.scene.calls) : '–')]);
  rows.push(['Triángulos (escena)', cell(p => p ? fmt(p.scene.tris) : '–')]);
  rows.push(['Draw calls (total)', cell(p => p ? fmt(p.calls) : '–')]);
  rows.push(['Geometrías / texturas', `${mem.geometries} / ${mem.textures}`]);
  rows.push(['Programas GPU', renderer.info.programs?.length ?? '–']);
  rows.push(['Construcción', both ? `${fmt(buildMs.before || 0)} | ${fmt(buildMs.after || 0)} ms` : `${fmt(buildMs[state.mode === 'before' ? 'before' : 'after'] || 0)} ms`]);
  rows.push(['CPU por fotograma', cpuMs.toFixed(1) + ' ms']);
  rows.push(['FPS (este equipo)', fps ? fps.toFixed(0) : '–']);
  rows.push(['Resolución', `${renderer.domElement.width}×${renderer.domElement.height}`]);
  const b = state.mode === 'before' ? bundles.before : bundles.after;
  const ex = b?.stats?.() || {};
  for (const k in ex) rows.push([k, typeof ex[k] === 'number' ? fmt(ex[k]) : ex[k]]);
  $('statlist').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd${both ? ' class="split"' : ''}>${v}</dd>`).join('');
  window.__env.stats = { per, mem: { ...mem }, programs: renderer.info.programs?.length, buildMs: { ...buildMs }, extra: ex, fps, cpuMs };
}
// API para capturas automatizadas
window.__env.set = async (o) => {
  const reload = (o.section && o.section !== state.section) || (o.circuit && o.circuit !== state.circuit) || (o.quality && o.quality !== state.quality);
  if (o.section && o.section !== state.section) state.features = {};
  Object.assign(state, o);
  if (o.quality) resize();
  if (reload) { buildNav(); await load(); }
  if (o.mode) await setMode(o.mode);
  if (o.cam) { setCam(o.cam, true); document.querySelectorAll('#cams button').forEach(b => b.classList.toggle('on', b.dataset.cam === o.cam)); }
  if (o.features) for (const k in o.features) { const on = o.features[k]; if (k === 'bloom' || k === 'shadows') setGlobal(k, on); else { state.features[k] = on; for (const v in bundles) bundles[v]?.setFeature?.(k, on); } }
  if (o.tint !== undefined) bundles.after.extra?.tint?.(o.tint);
  if (o.exaggerate !== undefined) bundles.after.extra?.exaggerate?.(o.exaggerate);
  frames = 0; window.__env.ready = false;
  await new Promise(r => { const chk = () => window.__env.ready ? r() : setTimeout(chk, 50); chk(); });
  return window.__env.stats;
};

resize(); buildNav(); load(); frame();
