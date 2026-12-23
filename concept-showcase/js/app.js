// FORMULA ULTIMATE — Standalone Visual Concept Showcase Controller
// Uses Three.js r170 + ACESFilmicToneMapping + EffectComposer (UnrealBloomPass + OutputPass)
// + real Poly Haven CC0 HDRIs & PBR textures + CC BY 4.0 Formula F226 vehicle.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { LIVERIES } from './materials.js';
import { createFormulaVehicle } from './vehicle.js';
import { buildAtelierGarage, buildHeroMenuScene, buildGrandPrixCircuit } from './environments.js';

const params = new URLSearchParams(location.search);
const initialMode = params.get('mode') || 'menu';
const initialCam = params.get('cam') || null;
const initialHud = params.get('hud') || 'competition';
const initialLivery = params.get('livery') || 'obsidianVolt';
const initialFinish = params.get('finish') || 'gloss';
const isClean = params.get('clean') === '1';
const isStatic = params.get('static') === '1';

if (isClean) document.body.dataset.clean = '1';

// Renderer with calibrated physical lighting & ACES Filmic tone mapping
const canvas = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 900);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 1.6;
controls.maxDistance = 16;

// Post-processing: surgical HDR bloom (only catches true emissive LEDs & rain light — zero white glare!)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(new THREE.Scene(), camera);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.08, 0.22, 2.6);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// Camera Presets for Studio / Garage / Menu / Circuit Showcase
export const CAMERA_PRESETS = {
  // Vehicle Studio & Garage Angles (exact framing for before/after comparison!)
  front34:     { pos: [4.15, 1.32, 4.45],  target: [0.0, 0.48, 0.15], fov: 32 },
  side:        { pos: [6.45, 1.02, 0.08],  target: [0.0, 0.46, 0.08], fov: 28 },
  rear34:      { pos: [-4.15, 1.38, -4.35], target: [0.0, 0.50, -0.15], fov: 32 },
  wheel:       { pos: [2.25, 0.54, 2.52],  target: [0.76, 0.37, 1.72], fov: 28 },
  aero:        { pos: [2.28, 1.16, 1.65],  target: [0.18, 0.54, 0.20], fov: 28 },
  // Hero Menu Golden-Hour Framing (car framed right-of-center so left hero caption breathes!)
  menuHero:    { pos: [4.65, 1.18, 5.15],  target: [-0.65, 0.56, 0.25], fov: 32 },
  // Grand Prix Circuit Views
  raceChase:   null, // dynamically anchored behind hero car on sweeping S-curve!
  trackAsphalt: null, // low macro shot of Poly Haven asphalt_track + racing groove + wheel contact!
  trackKerbs:  null, // low shot of sculpted 3D FIA kerbs, gravel trap, barriers & cornering rivals!
  trackWide:   null  // wide motorsport broadcast shot of sweeping S-curve, gantry, grandstand & 3 cars!
};

let state = {
  mode: initialMode,
  hud: initialHud,
  camKey: initialCam || 'front34',
  livery: initialLivery,
  finish: initialFinish,
  scenes: {},
  heroCar: null,
  raceCars: [],
  ready: false
};

let activeScene = null;
const camTargetPos = new THREE.Vector3();
const camTargetLook = new THREE.Vector3();
let camLerp = false;

function snapCamera(pos, target, fov = 34) {
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.set(pos[0], pos[1], pos[2]);
  controls.target.set(target[0], target[1], target[2]);
  controls.update();
  camLerp = false;
}

function moveCameraSmooth(pos, target, fov = 34) {
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camTargetPos.set(pos[0], pos[1], pos[2]);
  camTargetLook.set(target[0], target[1], target[2]);
  camLerp = !isStatic;
  if (isStatic) snapCamera(pos, target, fov);
}

async function init() {
  // Build all 3 environments & load CC BY 4.0 Formula F226 vehicles in parallel
  const [garageEnv, menuEnv, raceEnv, heroCar, rival1, rival2] = await Promise.all([
    buildAtelierGarage(renderer),
    buildHeroMenuScene(renderer),
    buildGrandPrixCircuit(renderer),
    createFormulaVehicle({ liveryKey: initialLivery, finishKey: initialFinish }),
    createFormulaVehicle({ liveryKey: 'rossoCorsa', finishKey: 'gloss' }),
    createFormulaVehicle({ liveryKey: 'argentoPetron', finishKey: 'liquid' })
  ]);

  state.scenes = { garage: garageEnv, menu: menuEnv, race: raceEnv };
  state.heroCar = heroCar;
  state.raceCars = [heroCar, rival1, rival2];

  // Place rival cars dynamically on the sweeping Grand Prix S-curve ahead of hero car!
  const heroSlot = raceEnv.sampleTrack(0.285, -1.65);
  const r1Slot   = raceEnv.sampleTrack(0.352,  1.25);
  const r2Slot   = raceEnv.sampleTrack(0.418, -0.85);

  rival1.root.position.copy(r1Slot.pos);
  rival1.root.rotation.y = r1Slot.yaw + 0.04;
  rival1.setBrakeHeat(0.35);
  raceEnv.scene.add(rival1.root);

  rival2.root.position.copy(r2Slot.pos);
  rival2.root.rotation.y = r2Slot.yaw - 0.03;
  raceEnv.scene.add(rival2.root);

  // Compute dynamic circuit camera presets relative to hero car & sweeping S-curve!
  const back = heroSlot.tan.clone().negate();
  const right = heroSlot.right.clone();
  const hp = heroSlot.pos;

  // 1) Dynamic broadcast chase camera for Racing HUD (full hero car foreground + Rosso Corsa & Silver rivals ahead!)
  CAMERA_PRESETS.raceChase = {
    pos: [hp.x + back.x * 7.8 + right.x * 0.45, hp.y + 2.08, hp.z + back.z * 7.8 + right.z * 0.45],
    target: [hp.x + heroSlot.tan.x * 7.5 + right.x * 0.5, hp.y + 0.78, hp.z + heroSlot.tan.z * 7.5 + right.z * 0.5],
    fov: 45
  };

  // 2) Low macro asphalt & racing-line closeup right beside the hero car's rear tire & tarmac aggregate
  CAMERA_PRESETS.trackAsphalt = {
    pos: [hp.x + back.x * 2.4 + right.x * 3.1, hp.y + 0.42, hp.z + back.z * 2.4 + right.z * 3.1],
    target: [hp.x + heroSlot.tan.x * 3.6 - right.x * 0.4, hp.y + 0.16, hp.z + heroSlot.tan.z * 3.6 - right.z * 0.4],
    fov: 38
  };

  // 3) Kerbs, gravel trap & trackside barrier shot looking along the corner apex with rival cars
  const kSlot = raceEnv.sampleTrack(0.315, 7.6);
  const kLook = raceEnv.sampleTrack(0.375, 2.2);
  CAMERA_PRESETS.trackKerbs = {
    pos: [kSlot.pos.x, kSlot.pos.y + 0.95, kSlot.pos.z],
    target: [kLook.pos.x, kLook.pos.y + 0.55, kLook.pos.z],
    fov: 42
  };

  // 4) Wide motorsport broadcast shot showing sweeping S-curve, gantry, cantilevered grandstand & pack of 3 cars
  const wSlot = raceEnv.sampleTrack(0.245, -11.5);
  const wLook = raceEnv.sampleTrack(0.365, 3.0);
  CAMERA_PRESETS.trackWide = {
    pos: [wSlot.pos.x, wSlot.pos.y + 4.4, wSlot.pos.z],
    target: [wLook.pos.x, wLook.pos.y + 1.2, wLook.pos.z],
    fov: 44
  };

  state.heroSlot = heroSlot;
  state.ready = true;

  // Bind UI & activate initial mode
  bindUI();
  setHudMode(initialHud);
  setMode(initialMode, initialCam);

  // Expose deterministic inspection hook for automated high-res capture
  window.__concept = {
    ready: true,
    setMode: (m, cam) => setMode(m, cam, true),
    setHud: (h) => setHudMode(h),
    setCamera: (k) => setCameraPreset(k, true),
    setLivery: (l) => setLivery(l),
    setFinish: (f) => setFinish(f),
    setCompound: (c) => setCompound(c),
    setClean: (flag) => { document.body.dataset.clean = flag ? '1' : '0'; },
    renderNow: () => composer.render()
  };

  if (isStatic) {
    composer.render();
  } else {
    animate(0);
  }
}

function setMode(mode, camOverride = null, instant = false) {
  state.mode = mode;
  document.body.dataset.mode = mode;

  document.querySelectorAll('[data-mode-btn]').forEach((b) => {
    b.classList.toggle('active', b.dataset.modeBtn === mode);
  });

  const envKey = mode === 'menu' ? 'menu' : mode === 'race' ? 'race' : 'garage';
  const env = state.scenes[envKey];
  activeScene = env.scene;
  renderPass.scene = activeScene;
  renderer.toneMappingExposure = env.exposure;
  bloomPass.strength = mode === 'menu' ? 0.10 : mode === 'race' ? 0.06 : 0.08;

  // Reparent heroCar cleanly into active scene
  const car = state.heroCar;
  if (mode === 'race') {
    car.root.position.copy(state.heroSlot.pos);
    car.root.rotation.set(0, state.heroSlot.yaw, 0);
    car.setBrakeHeat(0.18);
    // Anchor sun shadow frustum around hero car on track
    const p = state.heroSlot.pos;
    env.sun.position.set(p.x - 42, p.y + 34, p.z + 18);
    env.sun.target.position.copy(p);
    env.sun.target.updateMatrixWorld();
  } else {
    car.root.position.set(0, 0, 0);
    car.root.rotation.set(0, 0, 0);
    car.setBrakeHeat(0.0);
  }
  if (car.root.parent !== activeScene) activeScene.add(car.root);

  const defaultCam = mode === 'menu' ? 'menuHero' : mode === 'race' ? 'raceChase' : 'front34';
  setCameraPreset(camOverride || defaultCam, instant);
  controls.enabled = mode === 'garage' || mode === 'studio';
}

function setCameraPreset(key, instant = false) {
  const p = CAMERA_PRESETS[key];
  if (!p) return;
  state.camKey = key;
  document.querySelectorAll('#garCamBtns button').forEach((b) => {
    b.classList.toggle('active', b.dataset.cam === key);
  });
  if (instant || isStatic) snapCamera(p.pos, p.target, p.fov);
  else moveCameraSmooth(p.pos, p.target, p.fov);
}

function setHudMode(hud) {
  state.hud = hud;
  document.body.dataset.hud = hud;
  const chip = document.getElementById('hudModeChip');
  if (chip) chip.textContent = hud.toUpperCase();
  document.querySelectorAll('[data-hud-btn]').forEach((b) => {
    b.classList.toggle('active', b.dataset.hudBtn === hud);
  });
}

function setLivery(key) {
  const liv = LIVERIES[key];
  if (!liv || !state.heroCar) return;
  state.livery = key;
  state.heroCar.setLivery(key);
  const tn = document.getElementById('garTeam');
  const ln = document.getElementById('garLiveryName');
  if (tn) tn.textContent = `${liv.team} · CHASSIS #${liv.number}`;
  if (ln) ln.textContent = liv.name;
  document.querySelectorAll('#garLiveryBtns button').forEach((b) => b.classList.toggle('active', b.dataset.livery === key));
}

function setFinish(key) {
  if (!state.heroCar) return;
  state.finish = key;
  state.heroCar.setFinish(key);
  document.querySelectorAll('#garFinishBtns button').forEach((b) => b.classList.toggle('active', b.dataset.finish === key));
}

function setCompound(hex) {
  if (!state.heroCar) return;
  state.heroCar.setCompound(hex);
  document.querySelectorAll('#garCompoundBtns button').forEach((b) => b.classList.toggle('active', b.dataset.comp === hex));
}

function bindUI() {
  document.querySelectorAll('[data-mode-btn]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.modeBtn)));
  document.querySelectorAll('[data-go-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.goMode)));
  document.querySelectorAll('[data-hud-btn]').forEach((b) => b.addEventListener('click', () => setHudMode(b.dataset.hudBtn)));
  document.querySelectorAll('#garCamBtns button').forEach((b) => b.addEventListener('click', () => setCameraPreset(b.dataset.cam)));
  document.querySelectorAll('#garLiveryBtns button').forEach((b) => b.addEventListener('click', () => setLivery(b.dataset.livery)));
  document.querySelectorAll('#garFinishBtns button').forEach((b) => b.addEventListener('click', () => setFinish(b.dataset.finish)));
  document.querySelectorAll('#garCompoundBtns button').forEach((b) => b.addEventListener('click', () => setCompound(b.dataset.comp)));

  window.addEventListener('keydown', (e) => {
    if (e.key === '1') setHudMode('essential');
    if (e.key === '2') setHudMode('competition');
    if (e.key === '3') setHudMode('telemetry');
  });
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });
}

function animate(ts) {
  requestAnimationFrame(animate);
  const t = ts * 0.001;

  if (camLerp) {
    camera.position.lerp(camTargetPos, 0.09);
    controls.target.lerp(camTargetLook, 0.09);
    if (camera.position.distanceTo(camTargetPos) < 0.015) camLerp = false;
  } else if (state.mode === 'menu' && !isStatic) {
    // Subtle 35mm golden-hour camera breathing
    const p = CAMERA_PRESETS.menuHero;
    camera.position.x = p.pos[0] + Math.sin(t * 0.25) * 0.28;
    camera.position.y = p.pos[1] + Math.cos(t * 0.32) * 0.06;
    camera.lookAt(p.target[0], p.target[1], p.target[2]);
  }
  controls.update();

  // Live subtle telemetry animation when running interactively (frozen cleanly in ?static=1 for crisp screenshots)
  if (state.mode === 'race' && !isStatic) {
    const spd = Math.round(306 + Math.sin(t * 1.4) * 9);
    const spdEl = document.getElementById('hudSpeed');
    if (spdEl) spdEl.textContent = String(spd);
    const arc = document.getElementById('rpmArcPath');
    if (arc) arc.setAttribute('stroke-dashoffset', String(Math.round(58 - Math.sin(t * 1.4) * 28)));
  }

  if (activeScene) composer.render();
}

init().catch((err) => {
  console.error('Concept Showcase init failed:', err);
});
