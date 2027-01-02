// FORMULA ULTIMATE — bucle principal, menús, garaje 3D, carrera, cámaras y HUD multinivel.
import * as THREE from 'three';
import { TRACKS, TEAMS, lapsForDistance } from './tracks.js';
import { buildTrack } from './trackBuilder.js';
import { preloadWorld } from './worldKit.js';
import { preloadSocios } from './socios.js';
import { createWeatherFx } from './weatherFx.js';
import { buildCar, animateCar, preloadCars, spawnDebris } from './car.js';
import { CarPhysics, resolveCarCollisions } from './physics.js';
import { condensacion } from './aeroCircuito.js';
import { AIDriver, speedProfile } from './ai.js';
import { createRaceSetup, RaceControl } from './raceControl.js';
import { GhostLap, setGhostLook, disposeGhostLook, ghostTag } from './ghost.js';
import { COMPOUNDS, fitTyre } from './tyres.js';
import { CarVisualState } from './carState.js';
import { GameAudio } from './audio.js';
import { DrivingFeedback } from './haptics.js';
import { createComposer, makeParticleSystems, SkidMarks } from './fx.js';
import { setupEnvironment } from './env.js';
import { buildInstrument, updateInstrument, layoutInstrument } from './hudInstrument.js';
import * as TX from './textures.js';
import { SKILL_RANGES, timedReleaseOrder, orderByBest, estimateStageTime, lapCv } from './modes/bridge.js';
import { knockoutCuts } from './modes/rules.js';
import { caraDe } from './modes/historia.js';
import { initModes } from './modes/ui.js';
import { Narrator, computeFlag, FLAG_INFO } from './broadcast.js';
import { createDirector } from './commentary.js';
import { createPodium } from './podium.js';
import { preloadPeople, preloadCara, createDrivers } from './people.js';
import { monosCarrera, monosPodio, soltarMonos } from './monosReales.js';
import { createPitCrew } from './pitCrew.js';
import { createAutoSeguridad, preloadAutoSC } from './autoSeguridad.js';
import { FALLAS } from './sucesos.js';
import { Telemetria } from './telemetria.js';
import { createTaller } from './tallerDiferido.js';
import { createFondo, EQUIPOS } from './fondo.js';
import { createCameras } from './cameras.js';
import { Rebobinador } from './rebobinar.js';
import { createCine } from './cine.js';
import { createOnline } from './online.js';
import { createShell } from './menuShell.js';
import { createTower } from './hudTower.js';
import { createHudExtras } from './hudExtras.js';
import { crestSVG, logoOf } from './crest.js';
import { afinarEscena, dormirOculto } from './rendimiento.js';
import { MenuMusic } from './music.js';
import {
  garageStore, PATTERNS, FINISHES, NUM_FONTS, SPONSOR_CATALOG, SPONSOR_LABELS,
  EDITORIAL_SWATCHES, SPONSOR_BOUNDS, UPGRADE_DEFS, effectiveTeamStats
} from './garageData.js';
import { AJUSTES_F2, REGLAJE_MAX, reglajeDeAjustes, nivelTxt } from './reglajeF2.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = THREE.MathUtils.clamp;
const _crestCache = new Map();
const towerCrest = (t) => { const k = t.id || t.nombre; let v = _crestCache.get(k); if (!v) { v = crestSVG(t, { size: 16 }); _crestCache.set(k, v); } return v; };
// color de acento para textos y luces: el primero del equipo que no sea ni blanco ni negro
const teamCol = (t) => { const ok = h => { const v = parseInt(String(h).slice(1), 16), r = v >> 16, g = v >> 8 & 255, b = v & 255, l = (r * .299 + g * .587 + b * .114) / 255; return l > .24 && Math.max(r, g, b) - Math.min(r, g, b) > 40; }; return [t.c2, t.c1, t.c3].find(ok) || (/^#[0-5]/.test(t.c2) ? t.c1 : t.c2); };

// ---------------- estado y ajustes ----------------
const store = {
  get(k, d) { try { const v = localStorage.getItem('apexgp.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('apexgp.' + k, JSON.stringify(v)); } catch { } }
};
const HUD_LEVELS = ['esencial', 'competicion', 'telemetria'];
const HUD_LABELS = { esencial: 'Esencial', competicion: 'Competición', telemetria: 'Telemetría' };
// móvil: arranca en calidad Media (la elección se guarda)
const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) || (matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 900);
const FABRICA = { quality: isMobile ? 'media' : 'alta', brakeAssist: true, tc: true, abs: true, cam: 0, volume: .8, blur: true, showFps: false, dynRes: true, autoQ: true, hudLevel: 'competicion', towerMode: 'auto', lapHud: true, touchSteer: 'buttons', touchSens: 'normal', narrator: true, narrVoice: false, music: true, musicVol: .7, sfxVol: .9, narrVol: .9, collisions: 'libre', damage: 'reducido', tyreWear: 'x3', weather: 'auto', ghostLap: true, imprevistos: false, startCompound: 'auto', camFov: 0, narrCaptions: true };
const settings = Object.assign({}, FABRICA, store.get('settings', {}));
// guardado dañado: lo que no sea del mismo tipo que el valor de fábrica (o un número no finito) vuelve a ese valor
for (const k in FABRICA) if (typeof settings[k] !== typeof FABRICA[k] || typeof settings[k] === 'number' && !Number.isFinite(settings[k])) settings[k] = FABRICA[k];
for (const k of ['volume', 'musicVol', 'sfxVol', 'narrVol']) settings[k] = Math.min(1, Math.max(0, settings[k]));
if (!['baja', 'media', 'alta', 'ultra'].includes(settings.quality)) settings.quality = 'media';
if (!HUD_LEVELS.includes(settings.hudLevel)) settings.hudLevel = 'competicion';
delete settings.autoGas;
// «realista» era el valor de fábrica; ahora el contacto no se sanciona salvo que se elija de nuevo
if (!settings.colV) { settings.colV = 2; if (settings.collisions === 'realista') settings.collisions = 'libre'; }
// «seco» era el valor de fábrica: el clima pasa a salir de la estadística de cada circuito salvo que se elija de nuevo
if (!settings.wxV) { settings.wxV = 2; if (settings.weather === 'seco') settings.weather = 'auto'; }
// «deslizar» era el valor de fábrica del giro táctil: ahora son los botones, salvo que se elija de nuevo
if (!settings.girV) { settings.girV = 2; settings.touchSteer = 'buttons'; }
let teamIdx = store.get('team', 0), trackIdx = store.get('track', 0);
let laps = store.get('laps', 3), difficulty = store.get('diff', 1);
const career = Object.assign({ races: 0, wins: 0, podiums: 0, best: {}, ttBest: {} }, store.get('career', {}));
if (!career.ttBest) career.ttBest = {};
const claveTT = (id, cat) => cat === 'F2' ? id + ':F2' : id;      // la F2 tiene sus propios récords de contrarreloj

function allTeams() { return garageStore.getAllTeams(TEAMS); }
// la selección se guarda por identificador (antes por índice: al cambiar el número de equipos apuntaba a otro)
function saveTeam(i) { store.set('team', i); const t = allTeams()[i]; if (t) store.set('teamId', t.id); }
{ const id = store.get('teamId', null), i = id ? allTeams().findIndex(t => t.id === id) : -1; if (i >= 0) teamIdx = i; else if (teamIdx >= allTeams().length) teamIdx = 0; }
function activeTeam() {
  const list = allTeams();
  teamIdx = clamp(teamIdx | 0, 0, list.length - 1);
  return list[teamIdx];
}
function activeLivery() { return garageStore.getLivery(activeTeam()); }
function activeUpgrades() { return garageStore.getUpgrades(activeTeam()); }

const params = new URLSearchParams(location.search);
if (params.get('q')) settings.quality = params.get('q');
if (params.get('dynres') === '0') settings.dynRes = false;
if (params.has('fps')) settings.showFps = true;
if (params.get('hud') && HUD_LEVELS.includes(params.get('hud'))) settings.hudLevel = params.get('hud');
const isTouch = matchMedia('(pointer:coarse)').matches || params.has('touch');
// [envLab] modo de pruebas de entorno, solo desarrollo: se carga únicamente con ?envlab=1 (desactivado por defecto)
let envLab = null;

// ---------------- renderizador ----------------
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.debug.checkShaderErrors = params.has('glcheck');   // comprobar cada sombreador obliga a esperar a la placa uno por uno; sólo para desarrollo
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// primera ejecución (sin calidad guardada ni ?q=): elige el nivel según la capacidad real del dispositivo
// (móvil → Media, o Baja si tiene poca memoria/núcleos; escritorio → Alta, o Ultra con GPU dedicada reconocible)
if (!params.get('q') && !(store.get('settings', {}) || {}).quality) {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  let gpu = '';
  try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''); } catch { /* sin info de GPU */ }
  const soft = /SwiftShader|llvmpipe|Software|Basic Render/i.test(gpu);
  const integrada = /Intel|Iris|Vega|Radeon(\(TM\))? (\d+M |HD |R\d )?Graphics|Microsoft/i.test(gpu) && !/Arc\(?/i.test(gpu);
  const discrete = /NVIDIA|GeForce|RTX|Radeon RX|Radeon Pro|Arc A/i.test(gpu) && !/Intel\(R\) (HD|UHD)/i.test(gpu);
  if (isMobile) settings.quality = (mem <= 3 || cores <= 4) ? 'baja' : 'media';
  else settings.quality = soft || integrada || cores <= 4 ? 'media' : (discrete && cores >= 8 && renderer.capabilities.maxTextureSize >= 16384) ? 'ultra' : 'alta';
}
renderer.shadowMap.enabled = settings.quality !== 'baja';
renderer.shadowMap.type = THREE.PCFShadowMap; // PCF con radio por luz (penumbra controlada por calidad)
TX.setMaxAniso(Math.min(settings.quality === 'ultra' ? 16 : settings.quality === 'alta' ? 8 : 4, renderer.capabilities.getMaxAnisotropy()));
TX.setQuality(settings.quality);
// presupuesto por calidad (Alta = iPhone 16 / GTX 1050 Ti a 60 fps; Ultra = GPU de escritorio dedicada)
const QUALITY = {
  baja: { pr: .75, shadow: 0, label: 'Baja: sin sombras ni posprocesado, resolución 0,75x, vegetación mínima y LOD cercanos' },
  media: { pr: 1, shadow: 1024, label: 'Media: sombras 1024 suaves, bloom, antialias FXAA, anisotrópico 4x y coche de menú en alta definición' },
  alta: { pr: 1.5, shadow: 2048, label: 'Alta: resolución 1,5x, MSAA 4x, sombras 2048, reflejos en el suelo del menú y escenografía densa' },
  ultra: { pr: 2, shadow: 4096, label: 'Ultra: resolución hasta 2x, sombras 4096, reflejos a media resolución, anisotrópico 16x, LOD lejanos y vegetación máxima · GPU dedicada' }
};
// Perfil móvil (teléfonos y tabletas): mismos cuatro niveles, otro reparto del presupuesto.
// Las pantallas móviles tienen 3x de densidad: renderizar a 1x (antes 'media') y escalar 3x es lo que más emborronaba.
// El MSAA ×4 no cuesta mucho cálculo en estas GPU, pero WebGL reserva su memoria entera (64 MB en un iPhone 16): el perfil móvil
// suaviza los bordes en el pase final (FXAA), sube algo la resolución base y limita la caída de la
// resolución dinámica para que no vuelva a 1x. Escenografía, materiales y partículas siguen la tabla común.
const MOBILE_Q = {
  baja: { pr: 1, shadow: 0, samples: 0, dynMin: .75, label: 'Baja (perfil móvil): sin sombras ni posprocesado, resolución 1x' },
  media: { pr: 1.5, shadow: 1024, samples: 0, dynMin: .75, label: 'Media (perfil móvil): resolución 1,5x, bordes suavizados, sombras 1024 y bloom' },
  alta: { pr: 2, shadow: 1024, samples: 0, dynMin: .7, label: 'Alta (perfil móvil): resolución 2x, bordes suavizados, sombras 1024, escenografía densa' },
  ultra: { pr: 2.5, shadow: 2048, samples: 0, dynMin: .7, label: 'Ultra (perfil móvil): resolución 2,5x, sombras 2048 · solo teléfonos de gama alta' }
};
// ?gfx=mobile | ?gfx=desktop fuerza un perfil (solo para comparar en desarrollo)
const mobileGfx = params.get('gfx') === 'desktop' ? false : params.get('gfx') === 'mobile' ? true : isMobile;
TX.setLight(mobileGfx);
const qProfile = () => (mobileGfx ? MOBILE_Q : QUALITY)[settings.quality] || (mobileGfx ? MOBILE_Q : QUALITY).media;
// resolución dinámica: escala dynMin..1 sobre el pixelRatio base de la calidad (escritorio 0,6; móvil 0,7–0,75)
const dyn = { scale: 1, ema: 16.7, t: 0 }, tam = { w: 0, h: 0 };
function basePR() { return Math.min(devicePixelRatio, qProfile().pr); }
function aviso(texto) { const d = document.createElement('div'); d.className = 'aviso-mem'; d.setAttribute('role', 'status'); d.textContent = texto; document.body.appendChild(d); setTimeout(() => d.remove(), 14000); }
function applyPixelRatio() {
  // con posprocesado la escala dinámica va por dentro (post.setScale) y el lienzo no cambia de tamaño
  const s = settings.dynRes && dyn.pista ? dyn.scale : 1, dentro = post && !post.direct, pr = Math.max(.5, basePR() * (dentro ? 1 : s));
  if (renderer.getPixelRatio() !== pr || tam.w !== innerWidth || tam.h !== innerHeight) { tam.w = innerWidth; tam.h = innerHeight; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); }
  if (post) { post.setSize(); if (dentro) post.setScale(s); }
}
let post = null;
applyPixelRatio();
// Red de seguridad en teléfonos: si el sistema cerró la página en plena carrera (sin memoria), la próxima vez arranca con un nivel menos.
const menos = { ultra: 'alta', alta: 'media', media: 'baja' }; let avisoMemoria = '';
function enPista(on) { if (isMobile) store.set('enPista', on ? Date.now() : 0); }
function bajarCalidad() { const q = menos[settings.quality]; if (q) { settings.quality = q; store.set('settings', settings); } return q; }
if (isMobile && !params.has('q')) {
  if (store.get('enPista', 0)) { const q = bajarCalidad(); if (q) { TX.setQuality(q); renderer.shadowMap.enabled = q !== 'baja'; applyPixelRatio(); } avisoMemoria = q ? `La carrera anterior se cerró por falta de memoria: la calidad pasó a ${q === 'baja' ? 'Baja' : q === 'media' ? 'Media' : 'Alta'}` : 'La carrera anterior se cerró por falta de memoria: cierra otras apps antes de correr'; }
  enPista(false);
  addEventListener('pagehide', () => enPista(false)); document.addEventListener('visibilitychange', () => enPista(!document.hidden && state.mode === 'race'));
}
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (isMobile && Date.now() - store.get('sinPlaca', 0) > 60000) { store.set('sinPlaca', Date.now()); store.set('enPista', Date.now()); location.reload(); } });

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .1, 12000);
let scene = new THREE.Scene();
function rebuildComposer(sc, cam = camera, look = 'menu', venue = '') {
  if (post) post.dispose();
  // teléfonos: en garaje y menú hay un solo auto y memoria de sobra, así que ahí sí van las muestras; en carrera se liberan
  post = createComposer(renderer, sc, cam, settings.quality, { samples: mobileGfx && look === 'menu' && (settings.quality === 'alta' || settings.quality === 'ultra') ? 4 : qProfile().samples, enfoque: !mobileGfx });
  post.look(look, venue); dyn.pista = look !== 'menu'; applyPixelRatio();
}
// ajusta el tamaño de las sombras de las luces de la escena a la calidad (PCF normal)
function applyShadowBudget(sc) {
  const base = qProfile().shadow;
  sc.traverse(o => { const size = o.userData.fina ? base && Math.max(2048, base) : base;
    if (!o.isLight || !o.shadow || o.userData.noShadow) return;
    if (!size) { o.castShadow = false; return; }
    o.castShadow = true;
    if (o.shadow.mapSize.x !== size) { o.shadow.mapSize.set(size, size); if (o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; } }
  });
}

const audio = new GameAudio();
const music = new MenuMusic(audio);
// música de menús: suena fuera de pista (menús, garaje, modos, resultados) y se apaga en carrera y en pausa
const MUSIC_OFF = new Set(['hud', 'pause', 'loading']);
function syncMusicChip() { const c = document.getElementById('musicChip'); if (c) { c.classList.toggle('off', !settings.music); const t = document.getElementById('musicChipTxt'); if (t) t.textContent = settings.music ? 'Parrilla 26' : 'Apagada'; c.setAttribute('aria-pressed', settings.music ? 'true' : 'false'); } }
document.getElementById('musicChip')?.addEventListener('click', (e) => { e.stopPropagation(); settings.music = !settings.music; store.set('settings', settings); audio.init(); syncMusic(); try { syncSettings(); } catch (err) { /* ajustes aún sin pintar */ } });
function syncMusic() { syncMusicChip(); let racing = false; try { racing = !!(race && race.phase !== 'done' && state.screen !== 'results'); } catch (e) { /* aún sin carrera */ } music.setEnabled(settings.music && !MUSIC_OFF.has(state.screen) && !racing); }
window.addEventListener('fu-music', syncMusic);
window.addEventListener('fu-sfx', (e) => { audio.init(); if (e.detail === 'fanfare') audio.fanfare(); else audio.uiSfx(e.detail); });
// el audio arranca con el primer toque y se recupera con el siguiente si algo lo cortó (iOS solo lo permite al levantar el dedo)
const despertarAudio = () => { if (!music.on || !audio.ctx || audio.parado) { audio.init(); syncMusic(); } };
for (const n of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(n, despertarAudio, { capture: true });
const narr = new Narrator(document.getElementById('narr'));
// al cambiar de pestaña o de app se congela el juego: el motor se calla y el audio se suspende (también la música de los menús)
// primero se apaga del todo, así al volver no suena un resto: se espera al reloj del audio, que con el equipo cargado va atrás del de la página
function dormirAudio(t0, n = 0) { setTimeout(() => { if (!document.hidden) return; if (audio.ctx && audio.ctx.currentTime - t0 < .25 && n < 12) return dormirAudio(t0, n + 1); audio.ctx?.suspend()?.catch?.(() => { }); }, n ? 60 : 180); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state.mode === 'race') { audio.silence(); haptics.silence(); } dormirAudio(audio.ctx?.currentTime || 0); } else audio.revive(); });
narr.enabled = settings.narrator !== false; narr.voz = !!settings.narrVoice;
audio.setVolume(settings.volume);
audio.setMusicVolume(settings.musicVol); audio.setSfxVolume(settings.sfxVol); narr.onDuck = (on) => audio.duck(on);
narr.audio = audio; narr.captionsOn = settings.narrCaptions !== false; narr.volume = settings.volume * settings.narrVol;
const tv = createDirector({ narr, getRace: () => race, gap: (a, b) => gapSeconds(a, b) });   // relato de la carrera (js/commentary.js)
window.__fuAudio = { audio, music, narr, tv };
document.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.rail-btn, .mitem, .tcard, .m-offer, #menu button, .seg button, .cta, .btn'); if (b && !b.contains(e.relatedTarget) && !b.disabled) audio.uiSfx('move'); });
document.addEventListener('click', (e) => { if (e.target.closest?.('.back, #modeBack')) audio.uiSfx('back'); }, true);
const haptics = new DrivingFeedback();

function applyHudLevel(lvl = settings.hudLevel) {
  settings.hudLevel = HUD_LEVELS.includes(lvl) ? lvl : 'competicion';
  store.set('settings', settings);
  const hud = $('#hud');
  if (hud) hud.dataset.hud = settings.hudLevel;
  const pb = $('#pauseHud b');
  if (pb) pb.textContent = 'HUD: ' + HUD_LABELS[settings.hudLevel];
}
function cycleTower() { settings.towerMode = tower.cycle(); store.set('settings', settings); toast('Torre', { auto: 'Automática', intervalo: 'Intervalo', lider: 'Diferencia al líder', vuelta: 'Última vuelta' }[settings.towerMode], '#E10A1E'); }
function cycleHudLevel() {
  const i = (HUD_LEVELS.indexOf(settings.hudLevel) + 1) % HUD_LEVELS.length;
  applyHudLevel(HUD_LEVELS[i]);
  if (state.mode === 'race') toast('HUD ' + HUD_LABELS[settings.hudLevel], 'Nivel de información', '#E10A1E');
}

// ---------------- pantallas ----------------
const state = { screen: 'loading', mode: 'menu', paused: false };
let shell = null;   // consola de menús (js/menuShell.js)
let hx = null;      // añadidos del HUD (js/hudExtras.js)
function syncShowroomCar(force) {
  if (TX.getLight() && !force && backdrop().k !== 'taller') { showroom.dropCar(); const l = activeLivery(); document.documentElement.style.setProperty('--team', teamCol(l)); return; }
  showroom.setTeam(activeTeam(), activeLivery(), activeUpgrades()); }
function show(id) {
  // durante la ceremonia de podio la clasificación espera a que termine (o a que el jugador la salte)
  if (id === 'results' && race?.podium && !race.podium.over) { race.podium.pending = true; return; }
  const prev = state.screen;
  if (prev !== id && prev !== 'loading' && !['hud', 'loading'].includes(id)) audio.uiSfx('open');
  $$('.screen').forEach(s => s.classList.toggle('show', s.id === id));
  $('#hud').classList.toggle('show', id === 'hud' || id === 'pause' || id === 'results');
  state.screen = id; shell?.screenChanged(id, prev);
  if (state.mode === 'race' && !race && !['hud', 'pause', 'results'].includes(id)) enterMenuScene();
  syncMusic();
  if (id === 'garage' || id === 'menu') {
    showroom.setMode(id === 'garage' ? 'garage' : 'menu');
    syncShowroomCar();
  }
  if (id === 'tracks') renderTrackList();
  if (id === 'menu') renderMenu();
  if (id === 'garage') renderGarage();
  if (id === 'championship') renderChampionship();
  if (id === 'settings') syncSettings();
  if (id !== 'garage' && state.mode === 'menu' && id !== 'loading') showroom.setMode('menu');
  shell?.onShow(id, prev);
  // la tabla no entra entera en el celular: arranca mostrando la fila del jugador
  if (id === 'results') setTimeout(() => { const w = $('.res-table-wrap'), e = $('#resTable tr.me'); w.scrollTop = e ? Math.max(0, e.offsetTop - w.clientHeight / 2) : 0; }, 40);
  if (prev !== id && id !== 'menu' && document.body.classList.contains('kbnav')) setTimeout(() => shell?.focusFirst(), 30);
}

// Sube de una vez a la tarjeta gráfica todo lo del circuito (mallas, texturas y sombreadores): si no, cada cosa se sube la primera
// vez que entra en cuadro y aparece tarde o da un tirón en plena recta.
// Los sombreadores se compilan UNA vez, con el mismo destino con que se dibujará la carrera (lienzo en Baja, HDR en el resto): si el
// destino no coincide, Three genera otra versión de cada uno. La espera es asíncrona: el controlador compila en paralelo.
async function precargarGrupo(g, sc) {
  const rt = settings.quality === 'baja' ? null : new THREE.WebGLRenderTarget(32, 18, { type: THREE.HalfFloatType }), prev = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(rt); const listo = renderer.compileAsync(g, camera, sc); renderer.setRenderTarget(prev); const seen = new Set(); let t0 = performance.now();
    const tx = []; g.traverse(o => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (t?.isTexture && !t.isRenderTargetTexture && t.image && !seen.has(t)) { seen.add(t); tx.push(t); } } });
    for (const t of tx) { renderer.initTexture(t); if (performance.now() - t0 > 10) { await nextFrame(); t0 = performance.now(); } } await listo;
  } catch (e) { console.warn('Precarga del podio', e); } finally { rt?.dispose(); }
}
async function warmUp(sc, cam = camera, sigue = () => true) {
  const hid = [], direct = settings.quality === 'baja', rt = direct ? null : new THREE.WebGLRenderTarget(32, 18, { type: THREE.HalfFloatType }), prev = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(rt); const listo = renderer.compileAsync(sc, cam); renderer.setRenderTarget(prev);
    await Promise.race([listo, new Promise(r => setTimeout(r, 20000))]); if (!sigue()) return;
    const seen = new Set(), tx = []; sc.traverse(o => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (t?.isTexture && !t.isRenderTargetTexture && t.image && !seen.has(t)) { seen.add(t); tx.push(t); } } });
    // texturas de a tandas: la barra de carga sigue viva y el teléfono no acumula todo en un solo cuadro
    let t0 = performance.now(); for (const t of tx) { renderer.initTexture(t); if (performance.now() - t0 > 24) { await nextFrame(); t0 = performance.now(); } }
    sc.traverse(o => { if (o.frustumCulled && (o.isMesh || o.isPoints || o.isLine)) { o.frustumCulled = false; hid.push(o); } });
    renderer.setRenderTarget(rt); renderer.render(sc, cam);
    // texturas que solo conoce el sombreador (no son propiedades del material), también las de lo que ahora está oculto
    const pr = renderer.properties; t0 = performance.now();
    const mats = new Set(); sc.traverse(o => { for (const m of [].concat(o.material || [])) mats.add(m); });
    for (const m of mats) { const us = [pr.get(m)?.uniforms, m.uniforms]; for (const U of us) for (const k in U || {}) { if (/shadow/i.test(k)) continue; for (const t of [].concat(U[k]?.value)) if (t?.isTexture && !t.isRenderTargetTexture && t.image && !seen.has(t)) { seen.add(t); renderer.initTexture(t); if (performance.now() - t0 > 24) { await nextFrame(); t0 = performance.now(); } } } }
  } catch (e) { console.warn('Precarga', e); } finally { renderer.setRenderTarget(prev); for (const o of hid) o.frustumCulled = true; rt?.dispose(); }
}
// Escenas de la historia: el box, la gente y la luz se arman y se suben a la placa de a poco, detrás de una foto; recién listas se muestran
let escLista = false, escN = 0;
async function ponerEscena(e, coche) {
  const n = ++escN; escLista = false; await nextFrame(); if (n !== escN) return false; showroom.setMode('menu'); if (coche) showroom.setTeam(e.equipo, null, null);
  if (!await showroom.ponerEscena(e) || n !== escN) return false;
  for (let k = 0; coche && !showroom.listo && k < 60; k++) await new Promise(r => setTimeout(r, 50));
  showroom.update(.016, clock.elapsedTime); await dePoco(showroom.scene, showroom.camera, () => n === escN); if (n !== escN || state.mode !== 'menu') return false;
  if (post) { post.setScene(showroom.scene, showroom.camera); post.render(); await nextFrame(); if (n !== escN) return false; }
  return escLista = true;
}
// caras de la próxima charla: se bajan y decodifican antes (en los resultados o durante la charla anterior), sin ocupar la placa
async function adelantarCaras(caras) { for (const k of new Set(caras)) { await new Promise(r => setTimeout(r, 120)); await preloadCara(k, true).catch(() => {}); } }
// Lo que puede aparecer con la carrera ya en marcha: rivales que en clasificación salen de a uno, todos los niveles de detalle, piezas que saltan
// en un toque y auto de seguridad. Se deja visible delante de la cámara mientras se precalienta; la función devuelta lo deja como estaba.
function ensayo(r) {
  const vis = [], lods = [], cull = [], g = new THREE.Group(), ver = o => { if (o && !o.visible) { vis.push(o); o.visible = true; } }, todo = o => o.traverse(x => { if (x.isLOD) { lods.push([x, x.autoUpdate, x.levels.map(l => l.object.visible)]); x.autoUpdate = false; for (const l of x.levels) l.object.visible = true; } if (x.isMesh && x.frustumCulled) { x.frustumCulled = false; cull.push(x); } });
  const otros = r.cars.filter(c => !c.isPlayer), L = [r.player, ...otros.slice(0, 2)]; for (const c of L) { ver(c.model.root); todo(c.model.root); } if (r.autoSC?.group) { ver(r.autoSC.group); todo(r.autoSC.group); }
  try { ['shard', 'fw', 'shard', 'wheel', 'shard', 'fwl', 'shard', 'fwr', 'shard'].forEach((k, i) => { const m = spawnDebris(k, (otros[0] || r.player).model); if (m) { m.position.set(i * .5 - 2, .3, 0); g.add(m); } }); } catch (e) { console.warn('Ensayo', e); }
  g.position.copy(r.player.phys.pos); g.position.y += 1; todo(g); r.scene.add(g);
  return () => { r.scene.remove(g); for (const o of vis) o.visible = false; for (const [x, a, v] of lods) { x.autoUpdate = a; x.levels.forEach((l, i) => { l.object.visible = v[i]; }); } for (const m of cull) m.frustumCulled = true; };
}
// Igual que warmUp pero en trozos cortos y solo con lo que se ve: mientras tanto el texto de la charla sigue corriendo sin tirones
async function dePoco(sc, cam, sigue) {
  const pausa = async (lim) => { if (performance.now() - t0 > lim) { await nextFrame(); t0 = performance.now(); } }, L = [], mats = new Set(), tx = new Set(), apag = [], prev = renderer.getRenderTarget(), rt = settings.quality === 'baja' ? null : new THREE.WebGLRenderTarget(32, 18, { type: THREE.HalfFloatType }); let t0 = performance.now();
  sc.traverseVisible(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material) L.push(o); });
  try {
    for (const o of L) { const N = [].concat(o.material).filter(m => !mats.has(m)); if (!N.length) continue; N.forEach(m => mats.add(m)); renderer.setRenderTarget(rt); renderer.compile(o, cam, sc); renderer.setRenderTarget(prev); await pausa(8); if (!sigue()) return; }
    // compileAsync falla si la charla se cierra en medio (el material ya no existe): se pregunta programa por programa
    for (const fin = performance.now() + 12000; performance.now() < fin && !renderer.info.programs.every(p => p.isReady?.() !== false);) { await nextFrame(); if (!sigue()) return; } t0 = performance.now();
    for (const m of mats) { const U = [m, renderer.properties.get(m)?.uniforms, m.uniforms]; for (const u of U) for (const k in u || {}) { if (/shadow/i.test(k)) continue; for (const t of [].concat(u === m ? m[k] : u[k]?.value)) if (t?.isTexture && !t.isRenderTargetTexture && t.image && !tx.has(t)) { tx.add(t); renderer.initTexture(t); await pausa(8); if (!sigue()) return; } } }
    // mallas a la placa por tandas: cada pasada dibuja unas pocas en un lienzo mínimo
    const sombra = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    try { for (let i = 0; i < L.length; i += 10) { const T = new Set(L.slice(i, i + 10)), c = []; for (const o of L) { apag.push([o, o.layers.mask]); if (!T.has(o)) o.layers.mask = 0; else if (o.frustumCulled) { o.frustumCulled = false; c.push(o); } } renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(prev); for (const [o, m] of apag) o.layers.mask = m; apag.length = 0; for (const o of c) o.frustumCulled = true; await pausa(8); if (!sigue()) return; } } finally { renderer.shadowMap.autoUpdate = sombra; }
  } catch (e) { console.warn('Precarga de la escena', e); } finally { renderer.setRenderTarget(prev); for (const [o, m] of apag) o.layers.mask = m; rt?.dispose(); }
}
// logotipos de la torre: se piden y decodifican durante la carga, no con la carrera ya en marcha
const _logos = new Map();
const logosTorre = (cars) => Promise.race([Promise.all(cars.map(c => { const l = logoOf(c.team); if (!l || _logos.has(l.src)) return null; const im = new Image(); im.src = l.src; _logos.set(l.src, im); return im.decode().catch(() => {}); })), new Promise(r => setTimeout(r, 4000))]);
function setLoad(p, text) {
  shell?.progress(p);
  $('#loadBar').style.width = (p * 100).toFixed(0) + '%';
  if (text) $('#loadText').textContent = text;
}
const TIPS = [
  'Fórmula 2: el DRS se abre solo en la recta si pasas la detección a menos de 1 s del de delante. Tú solo acelera.',
  'Overtake (F1, FIA 2026): pasa la detección, antes de la última curva, a menos de 1 s del de delante y tendrás la batería llena y toda la potencia extra.',
  'La batería se recarga al frenar y al levantar el pie. Lo que no uses se guarda para la vuelta siguiente.',
  'Sin Overtake habilitado, el mismo botón da el Boost: menos potencia, pero lo puedes usar en cualquier parte de la vuelta.',
  'Con pista mojada no hay Overtake ni DRS: ahí mandan las gomas y la frenada.',
  'Límites de pista: salir con las cuatro ruedas suma un aviso, y cada cinco avisos son 0,5 s de sanción.',
  '¿Te saliste o chocaste? Puedes rebobinar unos 6 segundos, hasta tres veces por carrera.',
  'Cambia el nivel de HUD en carrera con la tecla H (Esencial, Competición, Telemetría).',
  'Pégate al rebufo del rival en las rectas: el indicador contextual muestra distancia e intensidad.',
  'Personaliza tu librea, patrocinadores y mejoras funcionales en el Garaje 3D.'
];
$('#loadTip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

// ---------------- SHOWROOM (Menú al atardecer + Garaje 3D de paddock) ----------------
const showroom = createTaller({ renderer, getQuality: () => settings.quality, disposeObject, teamColor: teamCol });
// entrada: carrera al atardecer detrás de la portada y del menú principal; el garaje queda para la opción Garaje y las listas
const cine = createCine({ renderer, getQuality: () => settings.quality, disposeObject, shadowBudget: applyShadowBudget, warm: (sc, c) => warmUp(sc, c) });
const cineOn = params.has('cine') || !(params.has('auto') || params.has('screen') || params.has('nointro') || params.has('envlab'));
let cineLive = false, cineFail = false, cineKick = 0;
const cinePrepare = () => cineOn ? cine.prepare(activeTeam(), activeLivery(), activeUpgrades()).then(ok => { cineFail = !ok; if (state.mode !== 'menu') { cine.dispose(); return false; } if (!cineLive && state.mode === 'menu') renderer.toneMappingExposure = 1; return ok; }) : Promise.resolve(false);
// Fondo de cada pantalla. El taller con el coche es solo del Garaje; la mesa con la maqueta, de elegir circuito; el resto, la pista:
// en acción en la portada, detenida en los menús y con un único coche cuando se elige piloto o equipo.
function backdrop() {
  const s = state.screen; if (s === 'title') return { k: 'accion' }; if (s === 'garage') return { k: 'taller' };
  const b = s === 'modes' ? modes?.backdrop() : s === 'online' ? online?.backdrop() : null; if (!b) return { k: 'foto' };
  return b.team ? { k: 'auto', car: { team: b.team, livery: b.garage && allTeams().some(t => t.id === b.team.id) ? garageStore.getLivery(b.team) : null } } : b;
}
let bg = { k: 'foto' }, bgPrev = '', pistaVista = -1;
// Los fondos de los menús son fotos fijas del propio juego en todas las calidades (?cine=vivo: escena 3D, para sacar esas fotos)
const fondo = createFondo($('#fondo')), conFotos = () => cineOn && params.get('cine') !== 'vivo';
function fotoDe(b) {   // null: hace falta la escena 3D (coche con pintura propia, taller, historia)
  if (b.k === 'accion' || b.k === 'foto') return 'menu'; if (b.k === 'mesa') return 'pista-' + (TRACKS[b.pista] || TRACKS[pistaVista] || TRACKS[trackIdx] || TRACKS[0]).id;
  if (b.k === 'auto' && b.car && EQUIPOS.has(b.car.team.id) && !(b.car.livery && garageStore.liveries[b.car.team.id])) return 'auto-' + b.car.team.id; return null;
}
cine.onCut = () => { const c = $('#gl'); c.classList.remove('corte'); void c.offsetWidth; c.classList.add('corte'); };
const cineWanted = () => { bg = backdrop(); showroom.showCar(bg.k === 'taller' || !!bg.coche); if (TX.getLight() && bg.k !== 'escena' && (bg.k === 'taller') !== (bgPrev === 'taller')) syncShowroomCar(); if (bg.k !== 'taller' && bg.k !== 'mesa' && bg.k !== 'escena') cine.setMode(bg.k, bg.car); if (bg.k === 'mesa' && bgPrev !== 'mesa') { showroom.setMode('menu'); showroom.setMenuContext('quick'); showroom.snapShot('quick'); } bgPrev = bg.k; return bg.k !== 'taller' && bg.k !== 'mesa' && bg.k !== 'escena'; };
function cineActive() {
  const w = cineWanted(); if (w && conFotos() && fotoDe(bg)) return false;
  const hide = w && cineOn && !cineFail && !cine.ready;
  if (hide && !cineKick) cineKick = setTimeout(() => { cineKick = 0; if (state.mode === 'menu' && !cine.ready) cinePrepare(); }, 200);
 canvas.classList.toggle('esperando', hide);   // mientras se arma la pista: negro, nunca el garaje
  return w && cine.ready;
}
function cineSwitch(on) {
  if (on === cineLive) return; cineLive = on;
  if (on) { post.look(...cine.look); renderer.toneMappingExposure = cine.exposure; } else { post.look('menu'); renderer.toneMappingExposure = 1; }
}

// Interacción 360° y zoom del Garaje 3D (ratón y táctil)
{
  const el = $('#garage');
  const activePtrs = new Map();
  let pinchDist = 0;
  const syncViewButtons = () => {
    $$('#garageViews button').forEach(b => b.classList.toggle('on', b.dataset.view === showroom.orbit.view));
  };
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('button, input, select, label, .garage-panel, .bar-top')) return;
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePtrs.size === 1) {
      showroom.drag.on = true; showroom.drag.x = e.clientX; showroom.drag.y = e.clientY;
    } else if (activePtrs.size === 2) {
      const [a, b] = [...activePtrs.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      showroom.drag.on = false;
    }
  });
  addEventListener('pointermove', e => {
    if (!activePtrs.has(e.pointerId)) return;
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePtrs.size === 2) {
      const [a, b] = [...activePtrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) showroom.zoomBy((pinchDist - d) * 0.015);
      pinchDist = d;
      return;
    }
    if (!showroom.drag.on) return;
    const dx = e.clientX - showroom.drag.x, dy = e.clientY - showroom.drag.y;
    showroom.drag.x = e.clientX; showroom.drag.y = e.clientY;
    showroom.orbitBy(dx, dy);
    syncViewButtons();
  });
  const endPtr = e => {
    activePtrs.delete(e.pointerId);
    if (activePtrs.size < 2) pinchDist = 0;
    if (activePtrs.size === 0) showroom.drag.on = false;
  };
  addEventListener('pointerup', endPtr);
  addEventListener('pointercancel', endPtr);
  el.addEventListener('wheel', e => {
    if (e.target.closest('.garage-panel')) return;
    e.preventDefault();
    showroom.zoomBy(e.deltaY * 0.004);
  }, { passive: false });
  $('#garageViews').addEventListener('click', e => {
    const b = e.target.closest('button[data-view]'); if (!b) return;
    audio.ui(); showroom.setView(b.dataset.view); syncViewButtons();
  });
  $('#zoomIn').onclick = () => { audio.ui(); showroom.zoomBy(-0.9); };
  $('#zoomOut').onclick = () => { audio.ui(); showroom.zoomBy(0.9); };
}

// ---------------- tarjetas UI, Menú Principal, Garaje 3D y Campeonato ----------------
const STAT_N = [['Potencia', 'potencia'], ['Aerodinámica', 'aero'], ['Manejo', 'manejo']];
function statRows(team, upgrades = null) {
  const eff = effectiveTeamStats(team, upgrades);
  return STAT_N.map(([n, k]) => {
    const base = team[k] || 92, val = eff[k];
    const up = val > base;
    return `<div class="stat"><span>${n}</span><div class="sb"><i class="${up ? 'up' : ''}" style="width:${clamp((val - 80) * 5.2, 6, 100)}%"></i></div><b>${val}</b></div>`;
  }).join('');
}
const lapsTxt = (n) => typeof n === 'string' && /^d\d+$/.test(n) ? `${n.slice(1)} % de distancia` : n + (n === 1 ? ' vuelta' : ' vueltas');

const F1_ORDER = () => TEAMS.filter(t => t.cat !== 'F2').map(t => ({ t, k: (t.potencia + t.aero + t.manejo) / 3 })).sort((a, b) => b.k - a.k);
// datos del escenario 3D del menú: maqueta, monitores de tiempos, calendario y contrato
function feedSet(trk = trackIdx) {
  if (showroom.enEscena) return;   // en una escena de la historia el box es del equipo de la escena
  const set = showroom.set; if (!set) return; const t = activeTeam(), liv = activeLivery(), def = TRACKS[trk] || TRACKS[0], mi = modes?.menuInfo(), o = F1_ORDER();
  set.setTeam?.({ c1: liv.c1, c2: liv.c2, c3: liv.c3, num: liv.num });
  set.setInfo({ def, team: t.nombre, driver: t.piloto, num: liv.num, accent: teamCol(liv), track: def.nombre, sub: `${trackInfo(def).km} km · ${trackInfo(def).curves} curvas`, ref: (def.longitudKm || 5) * 1000 / 63,
    calendar: mi?.calendar || null, champTitle: mi?.calTitle || 'Calendario', board: [...o, ...o].slice(0, 16).map((e, i) => ({ a: e.t.abrev, g: i * .093 + (o[0].k - e.k) * .05, col: teamCol(e.t) })),
    setup: [['Volumen', settings.volume], ['Música', settings.musicVol], ['Efectos', settings.sfxVol], ['Relato', settings.narrVol]] });
}
function renderMenu() {
  const t = activeTeam(), liv = activeLivery(), def = TRACKS[trackIdx] || TRACKS[0], mi = modes ? modes.menuInfo() : null;
  $('#career').textContent = career.races ? ` · ${career.wins} ${career.wins === 1 ? 'victoria' : 'victorias'} en ${career.races} ${career.races === 1 ? 'carrera' : 'carreras'}` : '';
  const evDef = mi?.hero ? TRACKS.find(x => x.nombre === mi.hero.title) || null : def;
  $('#heroCaption').hidden = !mi?.hero;      // sin nada elegido por el jugador no se muestra ni equipo ni circuito
  $('#mhcK').textContent = mi?.hero ? mi.hero.k : 'Circuito elegido';
  $('#mhcTitle').textContent = mi?.hero ? mi.hero.title : def.nombre;
  $('#mhcSub').textContent = mi?.hero ? mi.hero.sub : def.pais || '';
  if (evDef) { const inf = trackInfo(evDef); $('#mhcTech').textContent = `${inf.km} km · ${inf.curves} curvas`; } else $('#mhcTech').textContent = '';
  // «Continuar» es discreto y solo aparece si hay una historia o un campeonato a medias; abre su pantalla, nunca larga una carrera
  $('#continueBtn').hidden = !mi?.cont; $('#continueSub').textContent = mi?.cont || '';
  if (mi) { $('#storyMenuSub').textContent = mi.story; $('#champMenuSub').textContent = mi.champ; }
  $('#menuTrackName').textContent = def.nombre;
  shell?.setInfo({ story: mi?.story || '', champ: mi?.champ || '', quali: 'Q1, Q2 y Q3, una tanda o contrarreloj', quick: 'Elige piloto, circuito y a correr', garage: 'Pinta y mejora los autos' });
  feedSet();
}
$('#continueBtn').onclick = () => { audio.init(); audio.ui(); modes?.continueLast(); };

// ---------------- GARAJE 3D: 3 secciones (Diseño y pintura · Mejoras · Equipo) ----------------
let garageTab = 'paint';
let activeColorSlot = 'c2';
let activeSponsorSlot = 'side';

function setGarageTab(tab) {
  garageTab = ['paint', 'upgrades', 'team'].includes(tab) ? tab : 'paint';
  $$('#garageTabs .gtab').forEach(b => {
    const on = b.dataset.gtab === garageTab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('#gpPaint').classList.toggle('show', garageTab === 'paint');
  $('#gpUpgrades').classList.toggle('show', garageTab === 'upgrades');
  $('#gpTeam').classList.toggle('show', garageTab === 'team');
}
$('#garageTabs').addEventListener('click', e => {
  const b = e.target.closest('.gtab'); if (!b) return;
  audio.ui(); setGarageTab(b.dataset.gtab);
});

function updateLiveryField(mutator) {
  const t = activeTeam();
  const liv = garageStore.getLivery(t);
  mutator(liv);
  garageStore.setLivery(t, liv);
  syncShowroomCar();
  renderGarage();
}

function renderGaragePaint(t, liv) {
  const presets = garageStore.getPresets(t);
  const sel = $('#livPresetSel');
  sel.innerHTML = presets.map(p => `<option value="${p.id}" ${p.id === liv.id ? 'selected' : ''}>${p.name}</option>`).join('');
  $('#livName').value = liv.name || '';
  $('#livC1').value = liv.c1; $('#livC1Hex').textContent = liv.c1.toUpperCase();
  $('#livC2').value = liv.c2; $('#livC2Hex').textContent = liv.c2.toUpperCase();
  $('#livC3').value = liv.c3; $('#livC3Hex').textContent = liv.c3.toUpperCase();
  const finObj = FINISHES.find(f => f.id === liv.finish) || FINISHES[0];
  $('#livFinishTag').textContent = finObj.label;

  $('#editorialSwatches').innerHTML = EDITORIAL_SWATCHES.map(hex =>
    `<button type="button" data-hex="${hex}" style="background:${hex}" title="Aplicar ${hex}"></button>`).join('');
  $('#livPatterns').innerHTML = PATTERNS.map(p =>
    `<button type="button" class="${p.id === liv.pattern ? 'on' : ''}" data-pat="${p.id}">${p.label}</button>`).join('');
  $('#livFinishes').innerHTML = FINISHES.map(f =>
    `<button type="button" class="${f.id === liv.finish ? 'on' : ''}" data-fin="${f.id}">${f.label}</button>`).join('');
  $('#livNum').value = liv.num;
  $('#livFonts').innerHTML = NUM_FONTS.map(f =>
    `<button type="button" class="${f.id === liv.numFont ? 'on' : ''}" data-nfont="${f.id}">${f.label}</button>`).join('');

  $$('#spSlotTabs button').forEach(b => b.classList.toggle('on', b.dataset.slot === activeSponsorSlot));
  const spData = liv.sponsors[activeSponsorSlot];
  const bnd = SPONSOR_BOUNDS[activeSponsorSlot];
  const spSel = $('#spNameSel');
  spSel.innerHTML = SPONSOR_CATALOG.map(n => `<option value="${n}" ${n === spData.name ? 'selected' : ''}>${SPONSOR_LABELS[n]}</option>`).join('');
  const sz = $('#spPosZ'); sz.min = bnd.zMin; sz.max = bnd.zMax; sz.value = spData.z;
  $('#spPosZVal').textContent = Number(spData.z).toFixed(2);
  const yRow = $('#spPosYRow');
  if (activeSponsorSlot === 'nose') {
    yRow.style.display = 'none';
  } else {
    yRow.style.display = '';
    const sy = $('#spPosY'); sy.min = bnd.yMin; sy.max = bnd.yMax; sy.value = spData.y;
    $('#spPosYVal').textContent = Number(spData.y).toFixed(2);
  }
  const ss = $('#spScale'); ss.min = bnd.sMin; ss.max = bnd.sMax; ss.value = spData.scale;
  $('#spScaleVal').textContent = Math.round(spData.scale * 100) + '%';
}

function renderGarageUpgrades(t, upg) {
  $('#upgStatsSummary').innerHTML = statRows(t, upg);
  $('#upgList').innerHTML = UPGRADE_DEFS.map(u => {
    const lvl = upg[u.key] || 0;
    return `<div class="upg-card">
      <div class="upg-top"><b>${u.name}</b><span>NV. ${lvl} / 3</span></div>
      <div class="upg-desc">${u.desc}</div>
      <div class="upg-meta"><span>${u.effectPerLvl}</span><span>3D: ${u.visual}</span></div>
      <div class="upg-ctrl">
        <div class="upg-pips">${[1, 2, 3].map(k => `<i class="${lvl >= k ? 'on' : ''}"></i>`).join('')}</div>
        <div class="upg-btns">
          <button type="button" data-upg="${u.key}" data-d="-1" ${lvl <= 0 ? 'disabled' : ''} aria-label="Bajar ${u.name}">−</button>
          <button type="button" data-upg="${u.key}" data-d="1" ${lvl >= 3 ? 'disabled' : ''} aria-label="Subir ${u.name}">+</button>
        </div>
      </div>
    </div>`;
  }).join('') + reglajeF2Html();
}
// Fórmula 2: el coche está homologado, así que en vez de mejoras hay reglajes, y valen para cualquier equipo de F2
function reglajeF2Html() {
  const r = reglajeDeAjustes(k => settings[k]);
  return `<div class="gp-h" id="reglajeF2"><span>Reglaje de Fórmula 2</span><small>Mismo coche para todos</small></div>` + AJUSTES_F2.map(a => { const v = r[a.key]; return `<div class="upg-card">
      <div class="upg-top"><b>${a.name}</b><span>${nivelTxt(a, v)}</span></div>
      <div class="upg-desc">${a.desc}</div>
      <div class="upg-ctrl">
        <div class="upg-pips">${[-2, -1, 0, 1, 2].map(k => `<i class="${k === v ? 'on' : ''}"></i>`).join('')}</div>
        <div class="upg-btns">
          <button type="button" data-f2set="${a.key}" data-d="-1" ${v <= -REGLAJE_MAX ? 'disabled' : ''} aria-label="${a.name}: ${a.menos}">−</button>
          <button type="button" data-f2set="${a.key}" data-d="1" ${v >= REGLAJE_MAX ? 'disabled' : ''} aria-label="${a.name}: ${a.mas}">+</button>
        </div>
      </div>
    </div>`; }).join('');
}

function renderGarageTeam(t, liv, upg) {
  const list = allTeams();
  $('#teamScopeTag').textContent = t.isCustom ? 'Escudería Campeonato' : `Parrilla ${teamIdx + 1}/${list.length}`;
  $('#garageInfo').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline">
      <strong style="font-family:var(--font-display);font-size:22px;text-transform:uppercase">${t.nombre}</strong>
      <span class="mono" style="color:var(--orange)">#${liv.num} · ${t.abrev}</span>
    </div>
    <div>${t.piloto}${t.pais ? ' · ' + t.pais : ''}</div>
    ${statRows(t, upg)}`;
  $('#swatches').innerHTML = list.map((tm, i) => {
    const tl = garageStore.getLivery(tm);
    return `<button type="button" class="${i === teamIdx ? 'on' : ''}" data-i="${i}" style="--tc:${teamCol(tl.c2 ? tl : tm)}">
      <i></i><b>${tl.num}</b><span>${tm.nombre}<small>${tm.piloto}</small></span>${tm.isCustom ? '<em>PROPIA</em>' : ''}
    </button>`;
  }).join('');
  // Sincronizar formulario de escudería propia de Campeonato
  const ct = garageStore.customTeam;
  if (ct && !$('#ctNombre').matches(':focus')) {
    $('#ctNombre').value = ct.nombre;
    $('#ctPiloto').value = ct.piloto;
    $('#ctAbrev').value = ct.abrev;
    $('#ctNum').value = ct.num;
    $('#ctPais').value = ct.pais || 'Argentina';
    $('#ctC1').value = ct.c1; $('#ctC2').value = ct.c2; $('#ctC3').value = ct.c3;
  }
}

function renderGarage() {
  const t = activeTeam(), liv = activeLivery(), upg = activeUpgrades();
  const list = allTeams();
  $('#garageCount').textContent = `${list.length} escuderías · Box #${liv.num}`;
  $('#garageBadge').innerHTML = `<small>${t.isCustom ? 'ESCUDERÍA DE CAMPEONATO' : 'BOX OFICIAL'} · #${liv.num}</small><b>${t.nombre}</b><span>${t.piloto} · ${liv.name}</span>`;
  setGarageTab(garageTab);
  renderGaragePaint(t, liv);
  renderGarageUpgrades(t, upg);
  renderGarageTeam(t, liv, upg);
}

function setTeam(i) {
  const list = allTeams();
  teamIdx = (i + list.length) % list.length;
  saveTeam(teamIdx);
  audio.ui();
  syncShowroomCar();
  renderGarage();
}

// Eventos de personalización del Garaje
$('#livPresetSel').addEventListener('change', e => {
  const t = activeTeam();
  const found = garageStore.getPresets(t).find(p => p.id === e.target.value);
  if (!found) return;
  audio.ui();
  garageStore.setLivery(t, found);
  syncShowroomCar();
  renderGarage();
});
$('#livSave').onclick = () => {
  const t = activeTeam(), liv = garageStore.getLivery(t);
  garageStore.savePreset(t, liv, $('#livName').value || liv.name);
  audio.ui(); renderGarage();
};
$('#livDup').onclick = () => {
  const t = activeTeam(), liv = garageStore.getLivery(t);
  garageStore.duplicatePreset(t, liv);
  audio.ui(); syncShowroomCar(); renderGarage();
};
$('#livRestore').onclick = () => {
  const t = activeTeam();
  garageStore.restoreLivery(t);
  audio.ui(); syncShowroomCar(); renderGarage();
};
for (const [id, key] of [['#livC1', 'c1'], ['#livC2', 'c2'], ['#livC3', 'c3']]) {
  $(id).addEventListener('focus', () => { activeColorSlot = key; });
  $(id).addEventListener('input', e => { activeColorSlot = key; updateLiveryField(l => { l[key] = e.target.value; }); });
}
$('#editorialSwatches').addEventListener('click', e => {
  const b = e.target.closest('button[data-hex]'); if (!b) return;
  audio.ui(); updateLiveryField(l => { l[activeColorSlot] = b.dataset.hex; });
});
$('#livPatterns').addEventListener('click', e => {
  const b = e.target.closest('button[data-pat]'); if (!b) return;
  audio.ui(); updateLiveryField(l => { l.pattern = b.dataset.pat; });
});
$('#livFinishes').addEventListener('click', e => {
  const b = e.target.closest('button[data-fin]'); if (!b) return;
  audio.ui(); updateLiveryField(l => { l.finish = b.dataset.fin; });
});
$('#livNum').addEventListener('input', e => {
  const v = clamp(parseInt(e.target.value, 10) || 1, 1, 99);
  updateLiveryField(l => { l.num = v; });
});
$('#livFonts').addEventListener('click', e => {
  const b = e.target.closest('button[data-nfont]'); if (!b) return;
  audio.ui(); updateLiveryField(l => { l.numFont = b.dataset.nfont; });
});
$('#spSlotTabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-slot]'); if (!b) return;
  activeSponsorSlot = b.dataset.slot; audio.ui(); renderGarage();
});
$('#spNameSel').addEventListener('change', e => {
  audio.ui(); updateLiveryField(l => { l.sponsors[activeSponsorSlot].name = e.target.value; });
});
$('#spPosZ').addEventListener('input', e => { updateLiveryField(l => { l.sponsors[activeSponsorSlot].z = +e.target.value; }); });
$('#spPosY').addEventListener('input', e => { updateLiveryField(l => { if (activeSponsorSlot !== 'nose') l.sponsors[activeSponsorSlot].y = +e.target.value; }); });
$('#spScale').addEventListener('input', e => { updateLiveryField(l => { l.sponsors[activeSponsorSlot].scale = +e.target.value; }); });

// Mejoras funcionales y visuales
$('#upgList').addEventListener('click', e => {
  const f = e.target.closest('button[data-f2set]');
  if (f) { const k = f.dataset.f2set, r = reglajeDeAjustes(q => settings[q]); settings['f2_' + k] = String(clamp(r[k] + (+f.dataset.d), -REGLAJE_MAX, REGLAJE_MAX)); store.set('settings', settings); audio.ui(); renderGarage(); return; }
  const b = e.target.closest('button[data-upg]'); if (!b) return;
  const t = activeTeam(), upg = garageStore.getUpgrades(t);
  garageStore.setUpgradeLevel(t, b.dataset.upg, (upg[b.dataset.upg] || 0) + (+b.dataset.d));
  audio.ui(); syncShowroomCar(); renderGarage();
});

// Selección de equipo y creación de Escudería propia de Campeonato
$('#swatches').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b) return; setTeam(+b.dataset.i); });
$('#prevCar').onclick = () => setTeam(teamIdx - 1);
$('#nextCar').onclick = () => setTeam(teamIdx + 1);
$('#customTeamForm').addEventListener('submit', e => {
  e.preventDefault();
  const team = garageStore.saveCustomTeam({
    nombre: $('#ctNombre').value,
    piloto: $('#ctPiloto').value,
    abrev: $('#ctAbrev').value,
    num: $('#ctNum').value,
    pais: $('#ctPais').value,
    c1: $('#ctC1').value,
    c2: $('#ctC2').value,
    c3: $('#ctC3').value
  });
  const list = allTeams();
  teamIdx = list.findIndex(x => x.id === team.id);
  saveTeam(teamIdx);
  audio.ui();
  syncShowroomCar();
  renderGarage();
});

// ---------------- CAMPEONATO ----------------
let champSetupRounds = 6;
function renderChampionship() {
  const ch = garageStore.championship;
  const list = allTeams();
  const curTeam = activeTeam();
  if (ch && ch.active) {
    const nextDef = TRACKS[ch.round % TRACKS.length];
    $('#champSub').textContent = `Ronda ${ch.round + 1} de ${ch.rounds} · ${nextDef.nombre}`;
    const rows = list.map(tm => ({ tm, pts: ch.standings[tm.id] || 0 }))
      .sort((a, b) => b.pts - a.pts);
    $('#champBody').innerHTML = `<div class="champ-grid">
      <div class="champ-card">
        <span class="status-k">TEMPORADA ACTIVA · RONDA ${ch.round + 1}/${ch.rounds}</span>
        <h3>${nextDef.nombre}</h3>
        <p>${nextDef.pais} · ${lapsTxt(laps)} · Dificultad: ${['Novato', 'Profesional', 'Leyenda'][ch.difficulty]}</p>
        <p>Escudería inscrita: <strong>${(list.find(x => x.id === ch.teamId) || curTeam).nombre}</strong></p>
        <div class="status-actions">
          <button class="cta" id="champLaunchRound"><b>Correr Ronda ${ch.round + 1}</b><svg><use href="#i-play"/></svg></button>
          <button class="btn" id="champReset">Nueva temporada</button>
        </div>
      </div>
      <div class="champ-card">
        <span class="status-k">CLASIFICACIÓN GENERAL</span>
        <table class="champ-table">
          <thead><tr><th>Pos</th><th>Escudería</th><th>Piloto</th><th>Pts</th></tr></thead>
          <tbody>${rows.map((r, i) => `<tr class="${r.tm.id === ch.teamId ? 'me' : ''}"><td class="mono">${i + 1}</td><td>${r.tm.nombre}</td><td>${r.tm.piloto}</td><td class="mono">${r.pts}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`;
    $('#champLaunchRound').onclick = () => {
      audio.init();
      const idx = list.findIndex(x => x.id === ch.teamId);
      if (idx >= 0) { teamIdx = idx; saveTeam(teamIdx); }
      trackIdx = ch.round % TRACKS.length;
      difficulty = ch.difficulty;
      startRace({ championshipRound: true });
    };
    $('#champReset').onclick = () => {
      audio.ui();
      garageStore.championship = null; garageStore.persist();
      renderChampionship();
    };
  } else {
    $('#champSub').textContent = 'Configurar nueva temporada';
    $('#champBody').innerHTML = `<div class="champ-grid">
      <div class="champ-card">
        <span class="status-k">CAMPEONATO DE MONOPLAZAS</span>
        <h3>Nueva temporada</h3>
        <p>Compite a lo largo del calendario con cualquiera de las 10 escuderías oficiales o con tu <strong>escudería propia de Campeonato</strong> creada en el Garaje.</p>
        <div class="seg-row"><span>Fechas</span><div class="seg" id="champRoundsSeg">${[4, 6, 12].map(n => `<button class="${n === champSetupRounds ? 'on' : ''}" data-r="${n}">${n} carreras</button>`).join('')}</div></div>
        <div class="seg-row"><span>Rivales</span><div class="seg" id="champDiffSeg">${['Novato', 'Profesional', 'Leyenda'].map((l, i) => `<button class="${i === difficulty ? 'on' : ''}" data-d="${i}">${l}</button>`).join('')}</div></div>
        <div class="seg-row"><span>Tu escudería</span><strong style="color:var(--paper)">${curTeam.nombre}${curTeam.isCustom ? ' (Propia)' : ''}</strong></div>
        <div class="status-actions">
          <button class="cta" id="champStartBtn"><b>Iniciar campeonato</b><svg><use href="#i-play"/></svg></button>
          <button class="btn" id="champEditTeamBtn">Crear / elegir escudería en Garaje</button>
        </div>
      </div>
      <div class="champ-card">
        <span class="status-k">SISTEMA DE PUNTUACIÓN</span>
        <h3>25 · 18 · 15 · 12 · 10 · 8 · 6 · 4 · 2 · 1</h3>
        <p>Las mejoras instaladas en el Garaje y tu diseño personalizado se aplican directamente a cada fecha del campeonato.</p>
        ${ch && ch.history?.length ? `<p>Última temporada completada (${ch.rounds} fechas). Puedes iniciar una nueva cuando quieras.</p>` : ''}
      </div>
    </div>`;
    $('#champRoundsSeg').onclick = e => { const b = e.target.closest('button[data-r]'); if (!b) return; champSetupRounds = +b.dataset.r; audio.ui(); renderChampionship(); };
    $('#champDiffSeg').onclick = e => { const b = e.target.closest('button[data-d]'); if (!b) return; difficulty = +b.dataset.d; store.set('diff', difficulty); audio.ui(); renderChampionship(); };
    $('#champEditTeamBtn').onclick = () => { audio.ui(); garageTab = 'team'; show('garage'); };
    $('#champStartBtn').onclick = () => {
      audio.init();
      garageStore.startChampionship({ rounds: champSetupRounds, difficulty, teamId: curTeam.id, allTeams: list });
      trackIdx = 0;
      startRace({ championshipRound: true });
    };
  }
}

const HORA = { dia: 'Día', atardecer: 'Atardecer', crepusculo: 'Crepúsculo', noche: 'Noche' };
const trackInfoCache = new Map();
function trackInfo(def) {
  if (trackInfoCache.has(def.id)) return trackInfoCache.get(def.id);
  const curve = new THREE.CatmullRomCurve3(def.points.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
  const L = curve.getLength(), n = 400, pts = curve.getSpacedPoints(n);
  const w = Math.max(2, Math.round(40 / (L / n)));
  const hd = (i) => { const a = pts[i % n], b = pts[(i + 1) % n]; return Math.atan2(b.x - a.x, b.z - a.z); };
  let curves = 0, prev = false;
  for (let i = 0; i < n; i++) { let d = hd(i + w) - hd(i); while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; const on = Math.abs(d) > .3; if (on && !prev) curves++; prev = on; }
  const km = def.longitudKm ? (+def.longitudKm).toFixed(3) : (L / 1000).toFixed(3);
  const info = { km: km.replace('.', ','), curves, pts };
  trackInfoCache.set(def.id, info);
  return info;
}
// mapa del trazado: línea blanca sobre fondo transparente, salida en rojo y sentido de giro
function drawTrackMap(cv, def, W, H, big = false) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr;
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
  const { pts } = trackInfo(def);
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (const p of pts) { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); minz = Math.min(minz, p.z); maxz = Math.max(maxz, p.z); }
  const pad = big ? 22 : 12;
  // vista desde arriba con +x a la derecha y +z hacia arriba (espejo de pantalla para que el sentido coincida con el juego)
  const s = Math.min((W - pad * 2) / (maxx - minx || 1), (H - pad * 2) / (maxz - minz || 1));
  const ox = (W - (maxx - minx) * s) / 2, oz = (H - (maxz - minz) * s) / 2;
  const map = (p) => [W - (ox + (p.x - minx) * s), H - (oz + (p.z - minz) * s)];
  ctx.lineJoin = ctx.lineCap = 'round';
  const path = () => { ctx.beginPath(); pts.forEach((p, i) => { const [x, y] = map(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); };
  ctx.strokeStyle = 'rgba(243,242,238,.14)'; ctx.lineWidth = big ? 12 : 7; path(); ctx.stroke();
  ctx.strokeStyle = '#F3F2EE'; ctx.lineWidth = big ? 3.5 : 2.2; path(); ctx.stroke();
  const [sx, sy] = map(pts[0]), [nx, ny] = map(pts[4]);
  const a = Math.atan2(ny - sy, nx - sx);
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
  ctx.fillStyle = '#E10A1E'; ctx.fillRect(-2, -(big ? 9 : 6), 4, big ? 18 : 12);
  if (big) { ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(7, -5); ctx.lineTo(7, 5); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
// compatibilidad: pantalla de carga
function drawTrackPreview(cv, def) { drawTrackMap(cv, def, 420, 240, true); }

// distancia de carrera independiente de la escala del circuito (1:1): vueltas fijas o % de la distancia oficial de GP
const DIST_PCT = { d25: .25, d50: .5, d100: 1 };
function resolveLaps(def, v) { return DIST_PCT[v] ? lapsForDistance(def, DIST_PCT[v]) : Math.max(1, +v || 3); }
function lapOptions(def) { return [[1, '1'], [3, '3'], [5, '5'], ['d25', `25 % · ${lapsForDistance(def, .25)}`], ['d50', `50 % · ${lapsForDistance(def, .5)}`], ['d100', `100 % · ${lapsForDistance(def, 1)}`]]; }
// modo con el que se abrió la pantalla de circuitos (configuración previa de cada modo)
let raceMode = 'quick';
let modes = null;
const MODE_INFO = {
  quick: { title: 'Carrera rápida', cta: 'A la parrilla', desc: 'Carrera suelta contra 9 rivales: elige circuito, vueltas y nivel. Suma a tu historial.' },
  tt: { title: 'Contrarreloj', cta: 'Salir a pista', desc: 'Pista libre, sin rivales. Cada vuelta con un límite de pista excedido queda invalidada y no cuenta para el récord.' }
};
function setRaceMode(m) {
  raceMode = MODE_INFO[m] ? m : 'quick';
  const mi = MODE_INFO[raceMode];
  $('#tracksTitle').textContent = mi.title;
  $('#tdMode').textContent = mi.desc;
  $('#rowDiff').hidden = raceMode === 'tt';
  $('#startRace b').textContent = mi.cta;
  $('#tracks').dataset.mode = raceMode;
  renderTrackDetail();
}
function renderTrackDetail() {
  const def = TRACKS[trackIdx], inf = trackInfo(def);
  const box = $('#tdMap').parentElement.getBoundingClientRect();
  drawTrackMap($('#tdMap'), def, Math.max(160, box.width | 0), Math.max(90, box.height | 0), true);
  $('#tdHora').textContent = (HORA[def.hora] || 'Día') + ' · ' + (def.tipo === 'urbano' ? 'Urbano' : 'Permanente');
  $('#tdRound').textContent = 'Ronda ' + String(trackIdx + 1).padStart(2, '0');
  $('#tdName').textContent = def.nombre;
  $('#tdPais').textContent = def.pais || '';
  const best = raceMode === 'tt' ? (career.ttBest || {})[def.id] : career.best[def.id];
  $('#tdStats').innerHTML = [[inf.km + ' km', 'Longitud'], [inf.curves, 'Curvas'], [lapsForDistance(def, 1), 'Vueltas GP'], [best ? fmt(best) : '—', 'Tu récord']]
    .map(([v, n]) => `<div><b>${v}</b><span>${n}</span></div>`).join('');
  const opts = lapOptions(def);
  $('#optLaps').innerHTML = opts.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('');
  syncSeg('#optLaps', laps); syncSeg('#optDiff', difficulty);
}
function renderTrackList() {
  const el = $('#trackList');
  el.innerHTML = TRACKS.map((t, i) => `<button class="tcard ${i === trackIdx ? 'on' : ''}" data-i="${i}"><span class="tc-r">${String(i + 1).padStart(2, '0')}</span><canvas></canvas><span class="tc-n">${t.nombre}</span><span class="tc-p">${t.pais || ''}</span></button>`).join('');
  el.querySelectorAll('.tcard').forEach((b, i) => drawTrackMap(b.querySelector('canvas'), TRACKS[i], 120, 64));
  $('#trackCount').textContent = TRACKS.length + ' circuitos';
  requestAnimationFrame(renderTrackDetail);
}
function syncSeg(sel, v) { $$(sel + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); }
$('#trackList').addEventListener('click', e => {
  const b = e.target.closest('.tcard'); if (!b) return;
  const i = +b.dataset.i;
  if (i === trackIdx && e.detail >= 2) { startRace(); return; }
  trackIdx = i; store.set('track', trackIdx); audio.ui();
  $$('#trackList .tcard').forEach((c, k) => c.classList.toggle('on', k === trackIdx));
  renderTrackDetail();
});
$('#optLaps').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; laps = DIST_PCT[b.dataset.v] ? b.dataset.v : +b.dataset.v; store.set('laps', laps); audio.ui(); syncSeg('#optLaps', laps); });
$('#optDiff').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; difficulty = +b.dataset.v; store.set('diff', difficulty); audio.ui(); syncSeg('#optDiff', difficulty); });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  audio.init(); audio.ui();
  // desde la pausa: Ajustes y Controles se abren y "Volver" regresa a la pausa
  if (state.mode === 'race' && state.paused) { show(['settings', 'controls'].includes(b.dataset.go) ? b.dataset.go : 'pause'); return; }
  if (b.dataset.go === 'tracks') setRaceMode('quick');
  show(b.dataset.go);
});
// modos de juego (Modo historia, Campeonato, Clasificación y Carrera): pantalla #modes de js/modes/ui.js
modes = initModes({
  show, startRace, toMenu, allTeams, audio, aviso,
  drawTrackMap: (cv, def, W, H) => drawTrackMap(cv, def, W, H, false),
  getDifficulty: () => difficulty, setDifficulty: (v) => { difficulty = v; store.set('diff', v); },
  getTrack: () => trackIdx, setTrack: (i) => { trackIdx = i; store.set('track', i); },
  activeTeamId: () => activeTeam().id,
  curves: (def) => trackInfo(def).curves,
  // escenas 3D de la historia: el coche solo se arma si sale en el plano
  escena: { poner: ponerEscena, adelantar: adelantarCaras, linea: (...a) => { if (escLista) showroom.escena.linea(...a); }, quitar: () => { escN++; escLista = false; showroom.quitarEscena(); if (TX.getLight()) showroom.dropCar(); } },
  autoEscenas: !params.has('nointro') || params.has('escenas'),
  getSetting: (k) => settings[k], setSetting: (k, v) => { settings[k] = v; store.set('settings', settings); },
  presets: (t) => { const T = allTeams().find(x => x.id === t.id); return T ? garageStore.getPresets(T) : null; }, livery: (t) => garageStore.getLivery(t), setLivery: (t, l) => garageStore.setLivery(t, l),
  onRender: (view, trk) => { pistaVista = trk ?? pistaVista; if (state.screen !== 'modes') return; shell?.zoneFor(view.mode, view.tab); if (trk != null) feedSet(trk); },
  // Contrarreloj (formato en solitario del modo Clasificación): conserva el flujo, la validez y los récords propios
  mejorContrarreloj: (id, cat) => career.ttBest[claveTT(id, cat)] || null,
  startTimeTrial: (tIdx, teamId, equipoF2 = null) => { trackIdx = tIdx; store.set('track', tIdx); if (equipoF2) return startRace({ timeTrial: true, team: equipoF2 }); const i = allTeams().findIndex(t => t.id === teamId); if (i >= 0) { teamIdx = i; saveTeam(i); } startRace({ timeTrial: true }); }
});
$('#storyBtn').onclick = () => { audio.init(); audio.uiSfx('confirm'); modes.openStory(); };
$('#champBtn').onclick = () => { audio.init(); audio.uiSfx('confirm'); modes.openChampionship(); };
$('#qualiBtn').onclick = () => { audio.init(); audio.uiSfx('confirm'); modes.openQuali(); };
const online = createOnline({ show, startRace, toMenu, audio, store, toast, state, getTrack: () => trackIdx, drawTrackMap: (cv, def, W, H) => drawTrackMap(cv, def, W, H, false) });
$('#onlineBtn').onclick = () => { audio.init(); audio.uiSfx('confirm'); online.open(); };
$('#garageRace').onclick = () => { audio.init(); audio.uiSfx('confirm'); modes.openRace(activeTeam().id); };
$('#raceBtn').onclick = () => { audio.init(); audio.uiSfx('confirm'); modes.openRace(); };

// ajustes (controles segmentados)
const BOOL_SET = ['autoQ', 'brakeAssist', 'tc', 'abs', 'blur', 'showFps', 'dynRes', 'narrator', 'narrVoice', 'music', 'ghostLap', 'narrCaptions', 'lapHud', 'imprevistos'];
function syncSettings() {
  if (mobileGfx) $('[data-set="blur"]').closest('.opt').style.display = 'none';
  $$('#settingsForm .seg').forEach(sg => {
    const k = sg.dataset.set; const v = settings[k];
    const sv = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
    sg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === sv));
  });
  const vol = $('#setVol'); vol.value = settings.volume; vol.style.setProperty('--p', settings.volume * 100 + '%');
  for (const [id, k, tx] of [['#setMusicVol', 'musicVol', '#musicVolTxt'], ['#setSfxVol', 'sfxVol', '#sfxVolTxt'], ['#setNarrVol', 'narrVol', '#narrVolTxt']]) { const el = $(id); if (el) { el.value = settings[k]; el.style.setProperty('--p', settings[k] * 100 + '%'); $(tx).textContent = Math.round(settings[k] * 100) + ' %'; } }
  $('#volTxt').textContent = Math.round(settings.volume * 100) + ' %';
  $('#qualityHint').textContent = qProfile().label;
  $('#fps').classList.toggle('show', !!settings.showFps);
}
function applyQuality() {
  dyn.scale = 1;
  TX.setQuality(settings.quality);
  TX.setMaxAniso(Math.min(settings.quality === 'ultra' ? 16 : settings.quality === 'alta' ? 8 : 4, renderer.capabilities.getMaxAnisotropy()));
  renderer.shadowMap.enabled = settings.quality !== 'baja';
  applyPixelRatio();
  showroom.applyShadows();
  if (cine.ready) { cineSwitch(false); cine.dispose(); if (!conFotos()) setTimeout(() => { if (state.mode === 'menu') cinePrepare(); }, 600); }   // la escena de entrada se rehace con la calidad nueva
  if (state.mode === 'race' && race) { applyShadowBudget(scene); rebuildComposer(scene, camera, race.def.hora, race.def.id); }
  else rebuildComposer(showroom.scene, showroom.camera, 'menu');
  // los materiales deben recompilarse si cambia la presencia de sombras
  scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
}
$('#settingsForm').addEventListener('click', e => {
  const b = e.target.closest('.seg button'); if (!b) return;
  const k = b.parentElement.dataset.set, raw = b.dataset.v;
  if (!k) return; // controles sin ajuste persistente (p. ej. el grupo de desarrollo)
  const v = BOOL_SET.includes(k) ? raw === '1' : k === 'cam' || k === 'camFov' ? +raw : raw;
  const changed = settings[k] !== v;
  settings[k] = v; store.set('settings', settings); audio.ui(); syncSettings();
  if (changed && k === 'quality') { settings.autoQ = false; store.set('settings', settings); syncSettings(); dyn.alivio = false; dyn.lento = 0; applyQuality(); }   // elegida a mano: se respeta
  if (changed && k === 'dynRes') { dyn.scale = 1; applyPixelRatio(); }
  if (changed && k === 'hudLevel') applyHudLevel(v);
  if (changed && k === 'narrCaptions') { narr.captionsOn = v; if (!v) narr.hide(); }
  if (changed && k === 'narrVoice') { narr.cancel(); narr.voz = v; }
  if (changed && k === 'narrator') { narr.enabled = v; if (!v) narr.stop(); }
  if (changed && k === 'music') window.dispatchEvent(new CustomEvent('fu-music', { detail: v }));
  if (changed && (k === 'touchSteer' || k === 'touchSens')) applyTouchMode();
});
// ---------------- desarrollo: Env Lab sin parámetros de URL ----------------
// El grupo "Desarrollo" de Configuración aparece al tocar 7 veces el título "Configuración" (o con ?dev=1).
// Activar el Env Lab carga el módulo bajo demanda; la próxima carrera se construye con él (igual que ?envlab=1).
{
  const grp = $('#devGroup'), seg = $('#devEnvLab');
  const sync = () => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === (envLab ? '1' : '0')));
  const unlock = () => { grp.hidden = false; store.set('devUnlocked', true); sync(); };
  if (store.get('devUnlocked', false) || params.has('dev') || params.has('envlab')) unlock();
  let taps = 0, tapT = 0;
  $('#settings h2').addEventListener('click', () => {
    const now = performance.now(); taps = now - tapT < 900 ? taps + 1 : 1; tapT = now;
    if (taps >= 7 && grp.hidden) { unlock(); toast('Desarrollo', 'Opciones internas visibles en Configuración', '#899096'); }
  });
  seg.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const want = b.dataset.v === '1';
    if (want && !envLab) {
      try { envLab = (await import('./envLab/index.js')).createEnvLab({ renderer, camera, params }); } catch (err) { console.error('[envLab]', err); envLab = null; }
    } else if (!want && envLab) {
      if (race) envLab.detach?.();
      document.getElementById('envLab')?.remove(); envLab = null;
    }
    store.set('devEnvLab', !!envLab); audio.ui(); sync();
  });
}
for (const [id, k, tx, fn] of [['#setMusicVol', 'musicVol', '#musicVolTxt', 'setMusicVolume'], ['#setSfxVol', 'sfxVol', '#sfxVolTxt', 'setSfxVolume']]) $(id)?.addEventListener('input', e => { settings[k] = +e.target.value; audio[fn](settings[k]); store.set('settings', settings); e.target.style.setProperty('--p', settings[k] * 100 + '%'); $(tx).textContent = Math.round(settings[k] * 100) + ' %'; if (k === 'sfxVol') audio.uiSfx('select'); });
$('#setNarrVol')?.addEventListener('input', e => { settings.narrVol = +e.target.value; narr.volume = settings.volume * settings.narrVol; store.set('settings', settings); e.target.style.setProperty('--p', settings.narrVol * 100 + '%'); $('#narrVolTxt').textContent = Math.round(settings.narrVol * 100) + ' %'; });
$('#setVol').oninput = e => { settings.volume = +e.target.value; narr.volume = settings.volume * settings.narrVol; audio.setVolume(settings.volume); store.set('settings', settings); e.target.style.setProperty('--p', settings.volume * 100 + '%'); $('#volTxt').textContent = Math.round(settings.volume * 100) + ' %'; };

// ---------------- consola de menús: portada, núcleo, navegación y controles propios (js/menuShell.js) ----------------
shell = createShell({ state, show, audio, showroom, cine, settings, isTouch, togglePause: () => togglePause(), setTeamBy: (d) => setTeam(teamIdx + d), getMode: () => modes?.current?.() });
const menuKey = (e) => shell.key(e), pollMenuPad = (dt) => shell.pollPad(dt);
if (avisoMemoria) aviso(avisoMemoria);
showroom.ready?.then(() => { if (state.mode === 'menu') { feedSet(); if (state.screen !== 'loading') shell.onShow(state.screen, state.screen); } });

// ---------------- entrada ----------------
const keys = new Set();
const touch = { left: 0, right: 0, gas: 0, brake: 0, steer: 0, steerOn: false };
addEventListener('keydown', e => {
  if (menuKey(e)) return;
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (state.mode === 'race' && race) {
    if (race.phase === 'intro' && !e.repeat) { skipIntro(); return; }
    if (race.podium && !race.podium.over && !e.repeat && race.podium.t > .8) { skipPodium(race); return; }
    if (state.screen === 'results') return;
    if (!state.paused && e.code === 'KeyC') cycleCam();
    if (!state.paused && e.code === 'KeyH') cycleHudLevel();
    if (!state.paused && e.code === 'KeyT' && !e.repeat) cycleTower();
    if (e.code === 'Escape') togglePause();
    if (e.code === 'KeyP' && !e.repeat) { if (state.paused) togglePause(); else hx?.pitBtn(true); }
    if (!state.paused && e.code === 'KeyR') respawn();
    if (e.code === 'KeyZ' && !e.repeat) rebobinar();
    if (!state.paused && !e.repeat && /^(Digit|Numpad)[1-3]$/.test(e.code)) hx?.responder(+e.code.slice(-1) - 1);
  }
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyP') hx?.pitBtn(false); });
// soltar todo: al perder el foco, al pasar a otra app y si el sistema se tragó el «levantar» de un dedo (ya no queda ninguno apoyado)
const sueltas = []; function soltarTodo() { keys.clear(); hx?.pitBtn(false); for (const k in touch) touch[k] = 0; for (const f of sueltas) f(); }
addEventListener('blur', soltarTodo); addEventListener('pagehide', soltarTodo); document.addEventListener('visibilitychange', () => { if (document.hidden) soltarTodo(); });
for (const n of ['touchend', 'touchcancel']) addEventListener(n, e => { if (!e.touches.length) for (const f of sueltas) f(true); });
addEventListener('pointerdown', () => { if (state.mode === 'race' && race && race.phase === 'intro') skipIntro(); else if (state.mode === 'race' && race?.podium && !race.podium.over && race.podium.t > .8) skipPodium(race); });
$('#rebBtn').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); rebobinar(); });
$('#prompt').addEventListener('pointerdown', e => { if (e.currentTarget.classList.contains('act')) { e.stopPropagation(); respawn(); } });
// táctil: dirección (mitad izquierda), pedales (derecha), pausa/cámara/HUD arriba izquierda
//  - 'slide': volante analógico de origen flotante. El pulgar se apoya en cualquier punto de la zona y el giro
//    es proporcional al desplazamiento horizontal (zona muerta + curva suave). Si el pulgar se pasa del recorrido, el origen
//    le sigue: invertir el giro en una ese cuesta lo mismo que girar desde el centro. Solo el primer dedo dirige.
//  - 'buttons' (por defecto): izquierda/derecha; la física suaviza el giro como con el teclado.
const TOUCH_TRAVEL = { suave: 1.3, normal: 1, rapida: .72 };
const CAMBIO = .3;   // parte del botón vecino que hay que pisar para que el dedo cambie de botón o de pedal
const touchTravelPx = () => Math.round(Math.max(84, Math.min(210, innerWidth * .165)) * (TOUCH_TRAVEL[settings.touchSens] || 1));
let reapuntar = null;
function applyTouchMode() {
  const t = $('#touch');
  t.classList.toggle('mode-slide', settings.touchSteer !== 'buttons');
  t.classList.toggle('mode-buttons', settings.touchSteer === 'buttons');
  t.style.setProperty('--tw-travel', touchTravelPx() + 'px');
}
{
  const zone = $('#tSteer'), L = $('#tL'), R = $('#tR');
  const wheel = $('#tWheel'), knob = $('#twKnob'), fill = $('#twFill');
  const ptrs = new Map(), lado = new Map(); let bL = null, bR = null;
  let lead = null, anchor = 0;
  // cada dedo se queda con su botón: para pasar al otro hay que entrar de verdad en él, no alcanza con desviarse hacia el hueco
  // cuánto gira: depende de en qué parte del botón está el dedo (borde de adentro = poco, de la mitad hacia afuera = todo) y de la velocidad:
  // en horquillas casi cualquier toque es giro completo; a 250 km/h el mismo toque es una corrección
  const cuanto = (x, d, v) => { const t = clamp(d === 1 ? (bL.right - x) / bL.width : (x - bR.left) / bR.width, 0, 1), k = clamp((v - 18) / 50, 0, 1), min = .72 - .44 * k; return min + (1 - min) * clamp(t / (.45 + .3 * k), 0, 1) ** (1 + .35 * k); };
  const elegir = (x, d) => d === 1 ? (x > bR.left + bR.width * CAMBIO ? 2 : 1) : d === 2 ? (x < bL.right - bL.width * CAMBIO ? 1 : 2) : x < (bL.right + bR.left) / 2 ? 1 : 2;
  reapuntar = () => { if (ptrs.size && settings.touchSteer === 'buttons') upd(); };      // la velocidad cambia aunque el dedo esté quieto
  const drawWheel = raw => {
    const tr = touchTravelPx();
    if (lead !== null) wheel.style.setProperty('--tw-x', (anchor - zone.getBoundingClientRect().left) + 'px');
    else wheel.style.removeProperty('--tw-x');
    knob.style.transform = `translate(${(raw * tr).toFixed(1)}px, 0)`;
    fill.style.transform = `scaleX(${raw.toFixed(3)})`;
  };
  const upd = () => {
    if (settings.touchSteer === 'buttons') {
      let l = 0, r = 0; const v = race?.player?.phys.v || 0;
      if (ptrs.size && !bL) { bL = L.getBoundingClientRect(); bR = R.getBoundingClientRect(); }
      for (const [id, x] of ptrs) { const d = elegir(x, lado.get(id)); lado.set(id, d); const g = cuanto(x, d, v); if (d === 1) l = Math.max(l, g); else r = Math.max(r, g); }
      touch.left = l; touch.right = r; touch.steer = 0; touch.steerOn = false;
      L.classList.toggle('down', !!l); R.classList.toggle('down', !!r); L.style.setProperty('--g', l.toFixed(2)); R.style.setProperty('--g', r.toFixed(2));
      return;
    }
    touch.left = touch.right = 0;
    if (lead === null || !ptrs.has(lead)) {
      lead = null; touch.steer = 0; touch.steerOn = false;
      zone.classList.remove('active'); drawWheel(0); return;
    }
    const tr = touchTravelPx();
    let dx = ptrs.get(lead) - anchor;
    if (Math.abs(dx) > tr) { anchor += dx - Math.sign(dx) * tr; dx = Math.sign(dx) * tr; }
    const raw = dx / tr;
    touch.steer = raw; touch.steerOn = true;
    zone.classList.add('active');
    drawWheel(raw);
  };
  zone.addEventListener('pointerdown', e => {
    e.preventDefault(); zone.setPointerCapture?.(e.pointerId); if (!ptrs.size) bL = null; ptrs.set(e.pointerId, e.clientX);
    if (lead === null) { lead = e.pointerId; anchor = e.clientX; }
    upd();
  });
  zone.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, e.clientX);
    if (e.pointerId === lead || settings.touchSteer === 'buttons') upd();
  });
  const end = e => { if (!ptrs.delete(e.pointerId)) return; lado.delete(e.pointerId); if (e.pointerId === lead) lead = null; upd(); };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  sueltas.push(() => { if (!ptrs.size) return; ptrs.clear(); lado.clear(); lead = null; upd(); });
  addEventListener('resize', () => { bL = null; applyTouchMode(); });
}
// pedales: una sola zona para freno y acelerador. Cada dedo se asigna al pedal bajo su posición y puede deslizarse
// de uno a otro sin levantarlo, pero solo cambia al entrar de verdad en el otro (CAMBIO): desviarse hacia el hueco no suelta el pedal.
// Presión analógica: tocar en cualquier punto es pedal a fondo; al deslizar el dedo hacia arriba desde donde se apoyó, pasada una
// holgura que perdona el temblor del pulgar, la presión baja de forma progresiva (freno 100→35 %, acelerador 100→45 %): permite
// soltar el freno al entrar en curva (trail braking) y dosificar la tracción a la salida sin levantar el pulgar.
let otPulso = false;      // petición de Overtake pendiente (la consume readInput)
const PEDAL_HOLGURA = 26, PEDAL_REC = 70;
const PEDAL_MIN = { brake: .35, gas: .45 };
{
  const zone = $('#tPedals'), els = { gas: $('#tGas'), brake: $('#tBrake') }, otEl = $('#tOt');
  const ptrs = new Map(); // id → { p: 'gas'|'brake', y, ot }
  let g = null, b = null, o = null, gracia = 0; const medir = () => { g = els.gas.getBoundingClientRect(); b = els.brake.getBoundingClientRect(); o = otEl.getBoundingClientRect(); };
  // botón OT (solo F1), encima del acelerador: pisarlo TAMBIÉN es acelerar a fondo, así que se activa subiendo el pulgar desde el
  // pedal o tocándolo, y en ningún momento se levanta el pie. Dispara una vez al entrar; para pausar se vuelve a tocar.
  const enOt = (x, y, dentro) => o.width > 0 && x > o.left - 24 && y > o.top - 40 && y < o.bottom + (dentro ? 12 : 0);
  const entrarOt = q => { q.ot = true; q.lento = 0; otPulso = true; navigator.vibrate?.(18); };
  const pick = (x, prev) => {
    if (prev === 'gas') return x < b.right - b.width * CAMBIO ? 'brake' : 'gas';
    if (prev === 'brake') return x > g.left + g.width * CAMBIO ? 'gas' : 'brake';
    return x >= (b.right + g.left) / 2 ? 'gas' : 'brake';
  };
  const presion = q => 1 - (1 - PEDAL_MIN[q.p]) * clamp((q.y0 - q.y - PEDAL_HOLGURA) / PEDAL_REC, 0, 1);
  // subir rápido hacia OT no es dosificar: mientras dura ese gesto se mantiene la presión que había
  const press = q => q.ot ? 1 : q.lento > performance.now() ? q.pf : presion(q);
  const upd = () => {
    const v = { gas: 0, brake: 0 };
    for (const q of ptrs.values()) v[q.p] = Math.max(v[q.p], press(q));
    if ((v.gas && !touch.gas) || (v.brake && !touch.brake)) navigator.vibrate?.(8);
    touch.gas = v.gas; touch.brake = v.brake;
    otEl.classList.toggle('down', [...ptrs.values()].some(q => q.ot));
    for (const p of ['gas', 'brake']) {
      els[p].classList.toggle('down', v[p] > 0);
      els[p].classList.toggle('partial', v[p] > 0 && v[p] < 1);
      els[p].style.setProperty('--p', v[p].toFixed(3));
    }
  };
  zone.addEventListener('pointerdown', e => { e.preventDefault(); zone.setPointerCapture?.(e.pointerId); if (!ptrs.size) medir(); clearTimeout(gracia); const q = { p: pick(e.clientX), y: e.clientY, y0: e.clientY, t: e.timeStamp, ot: false, lento: 0, pf: 1 }; if (enOt(e.clientX, e.clientY)) { q.p = 'gas'; q.y0 = g.top + g.height * .5; entrarOt(q); } ptrs.set(e.pointerId, q); upd(); });
  zone.addEventListener('pointermove', e => {
    const q = ptrs.get(e.pointerId); if (!q) return;
    if (q.p === 'gas' && enOt(e.clientX, e.clientY, q.ot)) { if (!q.ot) entrarOt(q); q.y = e.clientY; q.t = e.timeStamp; upd(); return; }
    if (q.ot) { q.ot = false; q.y0 = Math.max(e.clientY, g.top + g.height * .5); }
    if (q.p === 'gas' && o.width > 0) {
      const vy = (q.y - e.clientY) / clamp(e.timeStamp - q.t, 1, 50);      // px/ms hacia arriba; el rato con el dedo quieto no cuenta
      if (vy > .25) { if (!(q.lento > performance.now())) q.pf = presion(q); q.lento = performance.now() + 160; clearTimeout(q.fin); q.fin = setTimeout(upd, 175); }
    }
    q.t = e.timeStamp;
    const n = pick(e.clientX, q.p); if (n !== q.p) { q.p = n; q.y0 = e.clientY; q.lento = 0; } q.y = e.clientY; upd();
  });
  const end = e => {
    const q = ptrs.get(e.pointerId); if (!q) return; clearTimeout(q.fin);
    // con el Overtake listo, soltar el pedal para ir a tocar OT no corta el gas durante ese salto (0,13 s); frenar lo cancela al instante
    const P = race?.player?.phys, salto = q.p === 'gas' && !q.ot && e.type === 'pointerup' && ptrs.size === 1 && o.width > 0 && P?.otArmed && P.overtakeAvailable;
    ptrs.delete(e.pointerId); if (salto) { clearTimeout(gracia); gracia = setTimeout(upd, 130); } else upd();
  };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  sueltas.push(soloDedos => { if (soloDedos && !ptrs.size) return; clearTimeout(gracia); ptrs.clear(); upd(); }); addEventListener('resize', () => { if (ptrs.size) medir(); });
}
$$('#touch [data-k]').forEach(b => {
  const k = b.dataset.k;
  if (k === 'gas' || k === 'brake') return; // los pedales los gestiona la zona #tPedals
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (k === 'pause') togglePause(); else if (k === 'cam') cycleCam(); else if (k === 'hud') cycleHudLevel();
    b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 140);
  });
});
// Overtake: botón propio, sin soltar el acelerador. Táctil: botón OT encima del pedal · teclado: Espacio o E · mando: A / ✕.
// En teclado y mando sigue valiendo además el doble toque del acelerador (pisar, soltar y volver a pisar en < 0,35 s).
const OT_WINDOW = .35;
const otTap = { down: false, lastPress: -9 };
addEventListener('keydown', e => { if ((e.code === 'Space' || e.code === 'KeyE') && !e.repeat && !state.paused && state.screen === 'hud' && race?.phase === 'race') otPulso = true; });
function detectOvertake(throttle, now) {
  if (otPulso) { otPulso = false; otTap.lastPress = -9; otTap.down = throttle > .3; return true; }
  if (isTouch && touch.gas) { otTap.down = false; otTap.lastPress = -9; return false; }   // en el teléfono el pedal solo acelera
  // histéresis para gatillos analógicos
  const down = otTap.down ? throttle > .3 : throttle > (touch.gas ? .4 : .6);
  let fire = false;
  if (down && !otTap.down) {
    if (now - otTap.lastPress < OT_WINDOW) { fire = true; otTap.lastPress = -9; }
    else otTap.lastPress = now;
  }
  otTap.down = down;
  return fire;
}
// volante táctil: zona muerta 5 % y curva progresiva que se afina con la velocidad. Un movimiento corto corrige; el
// recorrido completo sigue dando todo el giro. ¼ de recorrido ≈ 13 % de giro en horquilla y 7 % a 300 km/h; ½ ≈ 38 % y 27 %.
const TOUCH_EXPO = { suave: .3, normal: 0, rapida: -.3 };
function shapeTouch(raw, v) {
  const a = Math.min(1, Math.max(0, (Math.abs(raw) - .05) / .95)), k = clamp((v - 15) / 60, 0, 1);
  return Math.sign(raw) * a ** (1.3 + .45 * k + (TOUCH_EXPO[settings.touchSens] || 0));
}
let padPrev = {}, padNuevo = false;   // padNuevo: al volver de la pausa, lo que ya está apretado no cuenta como recién apretado
// reloj de entrada: avanza con el dt de cada fotograma de juego (igual al tiempo real jugando, y determinista
// en simulación acelerada o en máquinas lentas)
let inputClock = 0;
function readInput(dt = 0) {
  inputClock += dt;
  const k = (...c) => c.some(x => keys.has(x));
  let throttle = k('KeyW', 'ArrowUp') ? 1 : +touch.gas || 0; // pedales táctiles: presión analógica 0..1
  let brake = k('KeyS', 'ArrowDown') ? 1 : +touch.brake || 0;
  reapuntar?.();
  let steer = (k('KeyD', 'ArrowRight') ? 1 : +touch.right || 0) - (k('KeyA', 'ArrowLeft') ? 1 : +touch.left || 0);
  // volante táctil analógico: ya trae su curva → la física no aplica la curva de mando (linear)
  let linear = steer !== 0 && Math.abs(steer) < 1;      // botones táctiles: ya vienen con su medida
  if (touch.steerOn && steer === 0) { steer = shapeTouch(touch.steer, race?.player?.phys.v || 0); linear = true; }
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes[0] || 0;
    if (Math.abs(ax) > .1) { steer = Math.sign(ax) * ((Math.abs(ax) - .1) / .9) ** 1.5; linear = false; }
    const rt = p.buttons[7]?.value || 0, lt = p.buttons[6]?.value || 0;
    if (rt > .04) throttle = Math.max(throttle, rt); if (lt > .04) brake = Math.max(brake, lt);
    const any = p.buttons.some(b => b.pressed), leer = () => ({ a: p.buttons[0]?.pressed, x: p.buttons[2]?.pressed, y: p.buttons[3]?.pressed, start: p.buttons[9]?.pressed, b: p.buttons[1]?.pressed, back: p.buttons[5]?.pressed, pit: p.buttons[4]?.pressed, up: p.buttons[12]?.pressed, down: p.buttons[13]?.pressed, any });
    if (padNuevo) { padNuevo = false; padPrev = leer(); }
    if (any && !padPrev.any && race && race.phase === 'intro') skipIntro();
    if (any && !padPrev.any && race?.podium && !race.podium.over && race.podium.t > .8) skipPodium(race);
    if (p.buttons[0]?.pressed && !padPrev.a && race?.phase === 'race' && !state.paused) otPulso = true;
    if (p.buttons[2]?.pressed && !padPrev.x) cycleHudLevel();
    if (p.buttons[3]?.pressed && !padPrev.y) cycleCam();
    if (p.buttons[12]?.pressed && !padPrev.up) cycleTower();
    if (p.buttons[13]?.pressed && !padPrev.down) rebobinar();
    if (!!p.buttons[4]?.pressed !== !!padPrev.pit) hx?.pitBtn(!!p.buttons[4]?.pressed);
    if (p.buttons[9]?.pressed && !padPrev.start) togglePause();
    if (p.buttons[1]?.pressed && !padPrev.b && state.screen === 'hud') respawn();
    padPrev = leer();
    break;
  }
  const overtake = detectOvertake(throttle, inputClock);
  return { throttle, brake, steer, linear, overtake, tc: !!settings.tc, abs: !!settings.abs };
}

// ---------------- orientación (móvil en horizontal) ----------------
const isPortraitPhone = () => innerHeight > innerWidth && innerWidth < 820;
function checkOrientation() {
  const p = isPortraitPhone();
  document.body.classList.toggle('portrait', p);
  if (p) pausaVertical();
}
// con el teléfono en vertical el aviso de girar tapa todo: la carrera espera, también si se giró durante la presentación o el semáforo
function pausaVertical() { if (state.mode === 'race' && race && (race.phase === 'race' || race.phase === 'lights') && !state.paused && isPortraitPhone()) togglePause(); }
addEventListener('resize', checkOrientation);
addEventListener('orientationchange', checkOrientation);
let triedLock = false;
addEventListener('pointerdown', () => {
  if (triedLock || !isTouch || state.screen === 'title') return; triedLock = true;   // la portada solo desbloquea el audio
  // pantalla completa + bloqueo en horizontal (no disponible en todos los navegadores: se ignoran los errores)
  const de = document.documentElement;
  const fs = de.requestFullscreen ? de.requestFullscreen({ navigationUI: 'hide' }).catch(() => { }) : Promise.resolve();
  Promise.resolve(fs).then(() => { try { const r = screen.orientation?.lock?.('landscape'); if (r && r.catch) r.catch(() => { }); } catch { } });
}, { capture: true });

// ---------------- CARRERA ----------------
let race = null;
const CAM_NAMES = ['Cerca', 'Lejos', 'T-cam', 'Cabina', 'Morro'];
function cycleCam() { if (!race || race.phase !== 'race') return; race.cam = (race.cam + 1) % CAM_NAMES.length; toast(CAM_NAMES[race.cam], 'Cámara', '#ffffff'); }

function disposeObject(o) {
  if (!o) return;
  const seen = new Set();
  const disposeTex = (t) => {
    if (!t || !t.isTexture || t.isRenderTargetTexture || t.userData?.shared || seen.has(t)) return;
    seen.add(t);
    t.dispose();
  };
  const disposeMat = (m) => {
    if (!m || m.userData?.shared || seen.has(m)) return;
    seen.add(m);
    for (const k in m) disposeTex(m[k]);
    if (m.uniforms) {
      for (const u in m.uniforms) {
        const v = m.uniforms[u]?.value;
        if (Array.isArray(v)) for (const x of v) disposeTex(x);
        else disposeTex(v);
      }
    }
    m.dispose();
  };
  o.traverse(n => {
    if (n.geometry && !n.geometry.userData?.shared && !seen.has(n.geometry)) {
      seen.add(n.geometry);
      n.geometry.dispose();
    }
    if (n.material) for (const m of [].concat(n.material)) disposeMat(m);
    if (n.customDepthMaterial) disposeMat(n.customDepthMaterial);
    if (n.customDistanceMaterial) disposeMat(n.customDistanceMaterial);
    if ((n.isInstancedMesh || n.isBatchedMesh) && !n.userData?.shared && typeof n.dispose === 'function' && !seen.has(n)) {
      seen.add(n);
      n.dispose();
    }
    if (n.isLight && !n.userData?.shared && typeof n.dispose === 'function' && !seen.has(n)) {
      seen.add(n);
      n.dispose();
      if (n.shadow) { n.shadow.map = null; n.shadow.mapPass = null; }
    }
  });
}

const INTRO_T = 7.5;
// si la carga falla a mitad de camino (memoria, red, un modelo dañado) no se queda en la pantalla de carga: se vuelve atrás y se avisa
async function startRace(opts = {}) {
  if (state.mode === 'loading') return;
  try { await cargarCarrera(opts); } catch (e) {
    console.error('No se pudo cargar la carrera', e); if (race) endRace(); enPista(false); opts.event?.net?.leaveRace(); enterMenuScene();
    if (opts.event?.onExit) opts.event.onExit(); else show('menu'); aviso('No se pudo cargar la carrera. Prueba otra vez; si se repite, baja la calidad en Ajustes.');
  }
}
async function cargarCarrera(opts) {
  state.mode = 'loading'; state.paused = false;
  audio.init();
  // evento de un modo (Historia, Campeonato, Clasificación, Carrera): circuito, inscritos, parrilla y sesión
  const ev = opts.event || null;
  const tIdx = ev ? ev.trackIdx : trackIdx;
  const w = $('#wipe'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go');
  await new Promise(r => setTimeout(r, 300));
  enPista(true); show('loading');
  $('#loadTrack').innerHTML = `${TRACKS[tIdx].nombre}<small>${ev ? ev.title : TRACKS[tIdx].pais || ''}</small>`;
  { const d = TRACKS[tIdx], inf = trackInfo(d), best = career.best[d.id]; shell.loading(d, [[inf.km + ' km', 'por vuelta'], [inf.curves, 'curvas'], [d.width + ' m', 'de ancho'], ...(best ? [[fmt(best), 'tu mejor vuelta']] : [[HORA[d.hora] || 'Día', d.tipo === 'urbano' ? 'circuito urbano' : 'circuito permanente']])]); }
  $('#loadTip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  document.body.classList.remove('arranque'); $('#loading').style.setProperty('--foto', `url("${fondo.url('pista-' + TRACKS[tIdx].id)}")`);
  setLoad(.05, 'Construyendo el circuito…');
  await nextFrame();
  if (race) endRace();
  if (cine.ready) { if (post) post.setScene(showroom.scene, showroom.camera); cineSwitch(false); cine.dispose(); }   // un solo circuito en memoria
  if (TX.getLight()) { showroom.lighten(); bgPrev = ''; await nextFrame(); }
  const raceScene = new THREE.Scene();
  scene = raceScene;
  const def = Object.assign({}, TRACKS[tIdx]);
  const cats = [...new Set(ev ? ev.entries.map(e => e.team.cat === 'F2' ? 'F2' : 'F1') : [(opts.team || activeTeam()).cat === 'F2' ? 'F2' : 'F1'])], modelos = Promise.all([preloadCars(cats), preloadPeople()]);   // baja en paralelo con el circuito
  if (envLab) await preloadSocios(); else await preloadWorld(settings.quality, def);   // kit 3D del circuito (si falla, versión procedural)
  const track = buildTrack(def, settings.quality, { lab: !!envLab });
  raceScene.add(track.group);
  setLoad(.45, 'Iluminando el circuito…');
  await nextFrame();
  const env = setupEnvironment(raceScene, renderer, def);
  setLoad(.6, 'Preparando monoplazas…');
  await modelos;
  await nextFrame();
  // parrilla: 10 coches, el jugador sale 8º con su librea y mejoras activas del Garaje
  const playerTeam = opts.team || activeTeam();      // opts.team: contrarreloj con un equipo de F2, que no pasa por el Garaje
  const playerLivery = opts.team ? null : activeLivery();
  const playerUpgrades = opts.team ? null : activeUpgrades();
  // en un evento manda el equipo elegido allí, no el que esté puesto en el Garaje
  const evTeam = ev?.useGarage ? allTeams().find(t => t.id === ev.entries.find(e => e.isPlayer)?.team.id) : null;
  const timeTrial = !ev && !!opts.timeTrial && !opts.championshipRound;
  if (!ev) garageStore.setLastContext({ mode: opts.championshipRound ? 'championship' : timeTrial ? 'timetrial' : 'quick', trackIdx, teamId: playerTeam.id });
  const cars = [];
  const skills = SKILL_RANGES[difficulty];
  let entryOrder;
  if (ev) {
    // inscritos del evento: en carrera, en el orden de parrilla; en sesiones cronometradas, el jugador sale primero
    const byId = Object.fromEntries(ev.entries.map(e => [e.driverId, e]));
    const g = (ev.grid || []).filter(id => byId[id]);
    const ids = ev.timed ? timedReleaseOrder(ev.entries, ev.seed || 1).map(e => e.driverId) : [...g, ...ev.entries.map(e => e.driverId).filter(id => !g.includes(id))];
    entryOrder = ids.map(id => byId[id]);
  } else {
    // parrilla: 10 coches, el jugador sale 8º con su librea y mejoras activas del Garaje
    const others = TEAMS.filter(t => t.id !== playerTeam.id).slice(0, 9);
    const order = timeTrial ? [playerTeam] : [...others.slice(0, 7), playerTeam, ...others.slice(7)];
    entryOrder = order.map((team, k) => ({ team, isPlayer: team === playerTeam, skill: skills[1] - (k / order.length) * (skills[1] - skills[0]) }));
  }
  // reglaje de carrera (clima, gomas, combustible, daños y estrategia) según ajustes, distancia y categoría
  const category = entryOrder.some(e => e.team.cat === 'F2') ? 'F2' : 'F1';
  const nLaps = ev ? (ev.timed ? 99 : ev.laps) : resolveLaps(def, laps);
  const setup = createRaceSetup({ settings: ev?.sim ? { ...settings, ...ev.sim } : settings, track, def, laps: nLaps, category, kind: ev?.session?.kind || 'race', timed: !!ev?.timed, timeTrial, fullLaps: lapsForDistance(def, 1), seed: ev?.seed || (Math.random() * 1e6 | 0) + 1, weather: ev?.weather || params.get('clima'), nCars: entryOrder.length });
  entryOrder.forEach((en, k) => {
    const team = en.team, isPlayer = !!en.isPlayer;
    const useGarage = isPlayer && (!ev || !!ev.useGarage);
    const slot = track.grid[Math.min(ev?.timed && isPlayer ? 0 : k, track.grid.length - 1)];
    const simCar = setup.carOpts(k, isPlayer);
    const phys = new CarPhysics(track, team, { ...simCar.phys, isPlayer, upgrades: useGarage ? evTeam ? garageStore.getUpgrades(evTeam) : ev ? null : playerUpgrades : null, reglaje: isPlayer && category === 'F2' ? reglajeDeAjustes(k => settings[k]) : null, timedSession: timeTrial || !!ev?.timed });
    // velocidad ideal del circuito: la del coche que corre hoy (F1 o F2, goma, agua y gasolina), no la de un modelo genérico
    if (isPlayer) track.speed.set(speedProfile(phys, .93, .8));
    phys.placeOnGrid(slot);
    const model = buildCar(team, {
      isPlayer,
      livery: useGarage ? evTeam ? garageStore.getLivery(evTeam) : ev ? null : playerLivery : null,
      upgrades: useGarage ? evTeam ? garageStore.getUpgrades(evTeam) : ev ? null : playerUpgrades : null,
      compound: COMPOUNDS[phys.tyre.compound].color, category
    });
    raceScene.add(model.root);
    const ai = isPlayer || ev?.net ? null : new AIDriver(phys, en.skill ?? skills[0], k);   // en línea, la IA la crea quien la simula
    const car = { team, phys, model, ai, isPlayer, grid: k, prevPos: k + 1, flashT: 0, driverId: en.driverId || team.id, garage: false, eliminated: false, plan: simCar.plan, skill: en.skill ?? skills[0] };
    if (ev?.net && !isPlayer) phys.damageLevel = 'off';   // los daños de un coche ajeno los decide su dueño
    // sesión cronometrada: la IA espera en el garaje y sale a pista escalonada
    if (ev?.timed && !isPlayer) { car.garage = true; model.root.visible = false; }
    cars.push(car);
  });
  try { await monosCarrera(cars.map(c => c.team), cars.find(c => c.isPlayer)?.team, async t => { renderer.initTexture(t); await nextFrame(); }); } catch (e) { console.warn('Monos', e); }
  let drivers = null; try { drivers = createDrivers(raceScene, cars); } catch (e) { console.warn('Pilotos', e); }   // si falla, queda el piloto del modelo
  let pitCrew = null; if (setup.pit && !setup.free) try { pitCrew = createPitCrew({ scene: raceScene, track, getQuality: () => settings.quality, audio }); if (pitCrew) dormirOculto(pitCrew.group); } catch (e) { console.warn('Cuadrilla', e); }
  setLoad(.85, 'Calentando neumáticos…');
  await nextFrame();
  const fx = makeParticleSystems(raceScene, settings.quality);
  const skids = new SkidMarks(raceScene, settings.quality === 'baja' ? 800 : 1600);
  if (envLab) await envLab.attach({ scene: raceScene, track, env, def, quality: settings.quality });
  applyShadowBudget(raceScene);
  renderer.shadowMap.enabled = settings.quality !== 'baja';
  rebuildComposer(raceScene, camera, def.hora, def.id);
  camera.clearViewOffset();
  camera.position.set(0, 10, 0); camera.lookAt(0, 0, 10);
  const player = cars.find(c => c.isPlayer);
  buildLeds();
  applyHudLevel(settings.hudLevel);
  const nextRace = {
    scene: raceScene, def, track, env, cars, player, fx, skids, laps: ev ? (ev.timed ? 999 : ev.laps) : resolveLaps(def, laps),
    championshipRound: !ev && !!opts.championshipRound, timeTrial, ttValid: [], ttLim: 0,
    event: ev, timed: ev?.timed ? newTimedState(ev, cars) : null,
    ttTeam: opts.team || null, time: -1, phase: 'intro', phaseT: 0, cam: settings.cam,
    camPos: new THREE.Vector3(), camLook: new THREE.Vector3(), shake: 0, fov: 62, pull: 0,
    lastPos: cars.indexOf(player) + 1, results: null, lightsOut: 0, finishT: 0, perfectStart: false, lastApex: -99,
    stats: { top: 0, overtakes: 0, perfect: 0, hits: 0 }, lastOvertakeT: -9, slipT: 0, slipToastT: -99,
    tv: null, flash: 0, penShown: 0, otHints: 0, otWasAvail: false
  };
  nextRace.category = category; nextRace.drivers = drivers; nextRace.pitCrew = pitCrew;
  nextRace.weatherFx = createWeatherFx({ scene: raceScene, camera, track, env, quality: settings.quality, cars, final: () => post?.final });
  nextRace.rc = new RaceControl(nextRace, setup, {
    banner: tlBanner, toast, say: (t, p) => tv.raw(t, p),
    retire: (m) => { if (race !== nextRace || nextRace.phase !== 'race') return; nextRace.abandon = true; const f = FALLAS.find(x => x[0] === m); nextRace.motivo = f ? m : null; centerMsg('Abandono', f ? `Falla mecánica: ${m}` : 'Daños irreparables', 2600); finishPlayer(true); }
  });
  if (nextRace.suc?.hay && setup.pit) try { await preloadAutoSC(renderer); nextRace.autoSC = createAutoSeguridad(raceScene, track); } catch (e) { console.warn('Auto de seguridad', e); }
  nextRace.visual = new CarVisualState(raceScene, track); nextRace.tele = ev && !ev.net ? new Telemetria(nextRace) : null;
  nextRace.reb = !ev?.net && !ev?.timed && !timeTrial ? new Rebobinador(nextRace) : null;
  // fantasma de la mejor vuelta (contrarreloj)
  if (timeTrial && setup.S.ghostLap) {
    const gl = nextRace.ghostLap = new GhostLap(def.id, category, track.N);
    try {
      gl.model = buildCar(playerTeam, { livery: playerLivery, category, ghost: true });
      gl.model.root.visible = false; raceScene.add(gl.model.root); setGhostLook(gl.model, true, .4);
      gl.phys = new CarPhysics(track, playerTeam, { category }); gl.phys.ghost = true;
    } catch (e) { console.warn('Fantasma sin modelo:', e); gl.model = null; }
  }
  // el precalentado va al final, con lluvia, agua y efectos ya creados y el cielo del clima horneado: nada se compila en pista
  { const p0 = player.phys; camera.position.copy(p0.pos).add(new THREE.Vector3(-Math.sin(p0.heading) * 7, 2.6, -Math.cos(p0.heading) * 7)); camera.lookAt(p0.pos); camera.updateMatrixWorld(); }
  try { for (const f of track.animated || []) f(0); track.updateWorld?.(camera, 0); drivers?.update(0, camera, false); } catch (e) { console.warn('Entorno', e); }
  try { env.setWeather?.(nextRace.weather, 0); nextRace.weatherFx?.update(0, nextRace.weather, camera, { cockpit: false }); } catch (e) { console.warn('Clima', e); }
  if (nextRace.weather && nextRace.weather.mode !== 'seco') try { env.preLluvia?.(); } catch (e) { console.warn('Clima', e); }
  afinarEscena(raceScene);
  const finEnsayo = ensayo(nextRace); await Promise.all([warmUp(raceScene), logosTorre(cars)]);
  if (post) try { post.setScene(raceScene, camera); raceScene.traverse(o => { if (o.isLight && o.shadow) o.shadow.needsUpdate = true; }); post.render(); finEnsayo(); post.render(); } catch (e) { console.warn('Postproceso', e); } finEnsayo();   // primer cuadro completo, detrás de la pantalla de carga
  penBannerT = 0;
  $('#penBanner').classList.remove('show');
  $('#hudSlip').classList.remove('show', 'strong');
  setupMinimap(track, category === 'F2');
  setLoad(1, '¡Listo!');
  await nextFrame();
  race = nextRace;
  if (ev?.net) { ev.net.loaded(race); ev.net.setComp = (p, k) => fitTyre(p.tyre, k); ev.net.onGone = c => toast(c.team.piloto, 'Se desconectó', '#899096'); }
  race.sorted = standings();
  state.mode = 'race';
  show('hud');
  $('#touch').classList.toggle('show', isTouch); $('#touch').classList.toggle('f2', category === 'F2'); applyTouchMode(); $('#rebBtn').classList.remove('show'); document.body.classList.remove('rebobinando');
  $('#hud').classList.toggle('touchon', isTouch);
  $('#hud').classList.toggle('tt', timeTrial);
  $('#hud').classList.toggle('timed', !!race.timed);
  $('#startLights').classList.remove('show', 'go');
  [...$('#startLights').querySelectorAll('i')].forEach(i => i.classList.remove('on'));
  $('#hud').classList.add('cinematic'); $('#hud').classList.remove('done');
  $('#tvTag').classList.remove('show');
  $('#skipHint').textContent = ev?.net ? 'Esperando a que carguen todos…' : isTouch ? 'Toca la pantalla para saltar' : 'Pulsa cualquier tecla para saltar';
  $('#skipHint').classList.add('show');
  const inf = trackInfo(def);
  const ic = $('#introCard');
  const icTop = ev ? ev.title : `${opts.championshipRound ? 'Campeonato · ' : timeTrial ? 'Contrarreloj · ' : ''}Ronda ${String(trackIdx + 1).padStart(2, '0')}`;
  const icLen = race.timed ? `<div><b>${race.timed.stages.length > 1 ? race.timed.stages.map(x => Math.round(x / 60)).join('/') : Math.round(race.timed.stages[0] / 60)} min</b><span>${race.timed.stages.length > 1 ? 'Q1 / Q2 / Q3' : 'Duración'}</span></div>`
    : `<div><b>${race.laps}</b><span>${race.laps === 1 ? 'Vuelta' : 'Vueltas'}</span></div>`;
  ic.innerHTML = `<div class="ic-top"><span>${icTop}</span>${def.pais || ''}</div><h1>${ev ? ev.sessionLabel : def.nombre}</h1><div class="meta"><div><b>${ev ? def.nombre : inf.km + ' km'}</b><span>${ev ? 'Circuito' : 'Longitud'}</span></div>${icLen}<div><b>${inf.curves}</b><span>Curvas</span></div><div><b>${HORA[def.hora] || 'Día'}</b><span>Hora</span></div></div>`;
  ic.classList.add('show');
}

function skipIntro() { if (!race || race.phase !== 'intro' || race.net) return; if (race.phaseT > .25) race.phaseT = INTRO_T; else race.skipQueued = true; }

function endRace() {
  const r = race;
  if (!r) return;
  race = null; r.net?.leaveRace(); enPista(false); soltarMonos();
  const raceScene = r.scene;
  if (envLab) envLab.detach();
  if (post && raceScene && scene === raceScene) post.setScene(showroom.scene, showroom.camera);
  r.visual?.clear(); ghostTag(null, false);
  for (const c of r.cars) disposeGhostLook(c.model);
  if (r.ghostLap?.model) disposeGhostLook(r.ghostLap.model);
  if (r.track?.group) {
    disposeObject(r.track.group);
    if (raceScene && r.track.group.parent === raceScene) raceScene.remove(r.track.group);
  }
  if (raceScene) {
    disposeObject(raceScene);
    raceScene.environment = null;
    raceScene.background = null;
    raceScene.clear();
  }
  r.pitCrew?.dispose(); r.autoSC?.dispose(); r.drivers?.dispose(); r.weatherFx?.dispose();
  if (r.env) r.env.dispose();
  if (scene === raceScene) scene = showroom.scene;
  if (r.podium) { try { r.podium.api.dispose(); } catch (_) { /* escena ya liberada */ } r.podium = null; }
  $('#podiumTag').classList.remove('show'); $('#flagPanel').classList.remove('show'); narr.stop();
  audio.silence();
  haptics.reset();
}

function respawn() {
  if (!race || race.phase !== 'race') return;
  const p = race.player.phys, t = race.track;
  if (p.inPit) return;
  const i = p.index;
  p.pos.copy(t.pts[i]).addScaledVector(t.side[i], t.line[i]);
  p.heading = Math.atan2(t.tan[i].x, t.tan[i].z);
  p.v = clamp(p.v, 0, 20); p.vLat = 0; p.yawRate = 0; p.reversing = false;
  p.steerInput = 0; p.steerVel = 0;
  race.rc?.respawned(p);
  p.updateTrackPos();
  p.pos.y = p.y;
  p.snapRenderState();
  haptics.reset();
  toast('De vuelta a pista', '', '#F3F2EE');
}

// rebobinar: vuelve unos segundos atrás (3 por carrera). El botón y el aviso solo salen después de un error
function rebobinar() {
  if (!race?.reb || state.paused || state.screen !== 'hud') return;
  if (!race.reb.empezar()) { if (race.phase === 'race' && !race.reb.act && !race.reb.quedan) toast('Sin rebobinados', 'Eran 3 por carrera', '#899096'); return; }
  race.reb.avisoT = -99; $('#rebBtn').classList.remove('show'); haptics.reset(); audio.ui(); document.body.classList.add('rebobinando');
}
function avisoRebobinar(r) {
  const b = r.reb; if (!b) return; const p = r.player.phys, mal = p.spinning || Math.abs(p.slipAngle) > .6 && p.v > 8 || p.wallHit > 6 || p.wallContact > 0 && p.v > 10 || p.surface === 'hierba' || p.surface === 'grava' || Math.abs(p.lat) > r.track.halfAt[p.index] + 3 && !p.inPit;
  if (mal && r.phase === 'race' && !r.player.ai) b.avisoT = r.time;
  const on = b.puede && r.time - b.avisoT < 6 && r.time >= b.avisoT, el = $('#rebBtn'); if (on !== el.classList.contains('show')) { el.classList.toggle('show', on); if (on) $('#rebN').textContent = `${isTouch ? '' : 'Tecla Z · '}quedan ${b.quedan}`; }
}

// al cambiar de app o de pestaña la carrera queda en pausa (en línea no: los demás siguen corriendo). En la computadora, también al pasar a otra ventana
function pausaApp() { if (state.mode === 'race' && race && !race.net && !state.paused && state.screen === 'hud' && (race.phase === 'race' || race.phase === 'lights')) togglePause(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pausaApp(); });
if (!isMobile) addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) pausaApp(); }, 0));

function togglePause() {
  if (!race || race.phase === 'done' || race.phase === 'intro' && !race.net) return;
  if (state.paused && isPortraitPhone()) return;
  state.paused = !state.paused;
  if (state.paused) {
    const p = race.player.phys;
    const lapCell = race.timed ? `<div><b>${fmtClock(race.timed.left)}</b><span>${race.timed.label()}</span></div>` : `<div><b>${Math.min(Math.max(1, p.lap), race.laps)}/${race.laps}</b><span>Vuelta</span></div>`;
    $('#pauseInfo').innerHTML = `<div><b>P${race.player.pos}</b><span>Posición</span></div>${lapCell}<div><b>${fmt(p.bestLap)}</b><span>Mejor vuelta</span></div><div><b>${fsec(p.penalty || 0, 1)} s · ${(p.tl?.warnings || 0)}/5</b><span>Sanción · avisos</span></div>`;
    $('#restart b').textContent = race.event ? 'Reiniciar sesión' : 'Reiniciar carrera';
    $('#restart').hidden = !!race.net;
    $('#quit b').textContent = race.event ? (race.timed ? 'Terminar sesión' : 'Abandonar carrera') : 'Salir al menú';
    $('#pauseCam b').textContent = 'Cámara: ' + CAM_NAMES[race.cam];
    $('#pauseHud b').textContent = 'HUD: ' + HUD_LABELS[settings.hudLevel];
    show('pause'); audio.silence(); haptics.silence(); if (!race.net) narr.stop();
  } else { padNuevo = true; show('hud'); }
}
$('#resume').onclick = () => togglePause();
$('#pauseHud').onclick = () => { audio.ui(); cycleHudLevel(); };
$('#pauseCam').onclick = () => { race.cam = (race.cam + 1) % CAM_NAMES.length; $('#pauseCam b').textContent = 'Cámara: ' + CAM_NAMES[race.cam]; };
$('#restart').onclick = () => { const ev = race?.event, isChamp = !!race?.championshipRound, tt = !!race?.timeTrial, team = race?.ttTeam; state.paused = false; startRace(ev ? { event: ev } : { championshipRound: isChamp, timeTrial: tt, team }); };
$('#quit').onclick = () => {
  state.paused = false;
  // en un evento, salir cierra la sesión con lo hecho hasta ahora (carrera: abandono; cronometrada: tiempos marcados)
  if (race?.event && race.phase !== 'done' && race.phase !== 'intro' && race.phase !== 'lights') { show('hud'); abandonSession(); return; }
  if (race?.event && race.phase !== 'done') { const ev = race.event; endRace(); if (ev.onExit) ev.onExit(); else toMenu(); return; }
  endRace(); toMenu();
};
$('#again').onclick = () => {
  if (race?.event) { const ev = race.event, out = race.eventOut; endRace(); if (out?.onContinue) out.onContinue(); else if (ev.onExit) ev.onExit(); else toMenu(); return; }
  const ch = garageStore.championship;
  if (race?.championshipRound && ch && ch.active) {
    trackIdx = ch.round % TRACKS.length;
    startRace({ championshipRound: true });
  } else {
    startRace({ timeTrial: !!race?.timeTrial, team: race?.ttTeam });
  }
};
$('#toMenu').onclick = () => { endRace(); toMenu(); }; // la sesión del evento ya está registrada al mostrar resultados
$('#startRace').onclick = () => startRace({ timeTrial: raceMode === 'tt' });
function enterMenuScene() {
  state.mode = 'menu'; state.paused = false;
  scene = showroom.scene;
  renderer.toneMappingExposure = 1;
  rebuildComposer(showroom.scene, showroom.camera, 'menu'); cineLive = false;
  ajusteAutomatico();
  if (!cine.ready && !conFotos()) setTimeout(() => { if (state.mode === 'menu') cinePrepare(); }, 350);
  $('#hud').classList.remove('cinematic', 'done');
}
function toMenu() { enterMenuScene(); show('menu'); }
function ajusteAutomatico() {   // tras una carrera que no alcanzó la fluidez mínima
  if (!dyn.alivio) return; dyn.alivio = false; dyn.lento = 0; const q = bajarCalidad(); if (q) { applyQuality(); aviso(`Para que vaya más fluido, la calidad pasó a ${q === 'baja' ? 'Baja' : q === 'media' ? 'Media' : 'Alta'}. Se cambia en Ajustes.`); }
}

// ---------------- HUD ----------------
function toast(text, sub = '', col = '#F3F2EE') {
  const el = document.createElement('div');
  el.className = 'toast'; el.style.setProperty('--tcol', col);
  el.innerHTML = `<b>${text}</b>` + (sub ? `<small>${sub}</small>` : '');
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 2600);
  while ($('#toasts').children.length > 2) $('#toasts').firstChild.remove();
}
let cmTimer = 0;
function centerMsg(text, sub = '', ms = 1200) {
  const el = $('#centerMsg');
  el.innerHTML = `<b>${text}</b>` + (sub ? `<small>${sub}</small>` : '');
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(cmTimer); cmTimer = setTimeout(() => el.classList.remove('show'), ms);
}
// aviso de límites de pista: rótulo centrado arriba, estilo retransmisión
let penBannerT = 0;
function tlBanner(text, head = 'LÍMITES DE PISTA', kind = '') {
  const el = $('#penBanner');
  el.querySelector('b').textContent = head;
  el.querySelector('span').textContent = text;
  el.dataset.k = kind;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  penBannerT = 3.2;
}
function showPenBanner(add = 0.5) { tlBanner(race?.timeTrial ? 'VUELTA ANULADA' : `+${String(add).replace('.', ',')} s PENALIZACIÓN`, 'LÍMITES DE PISTA', 'pen'); }
// juez de límites de pista (reglas compartidas): mensajes claros para el jugador
function tlNotice(e) {
  if (e.kind === 'aviso' && race?.flags && e.warnings >= 3) race.flags.bnT = race.time;
  if (e.kind === 'aviso') { tlBanner(`AVISO ${e.warnings}/5${e.reason === 'ventaja' ? ' · VENTAJA' : ''}`, 'LÍMITES DE PISTA', 'warn'); audio.penaltyBeep(); }
  else if (e.kind === 'sancion') { tlBanner(`5.º AVISO · +0,5 s`, 'SANCIÓN', 'pen'); audio.penaltyBeep(); }
  else if (e.kind === 'vuelta_anulada') { tlBanner('VUELTA ANULADA', 'LÍMITES DE PISTA', 'warn'); audio.penaltyBeep(); }
  else if (e.kind === 'forzado') toast('Salida forzada', 'Sin aviso: contacto con otro coche', '#899096');
}
function buildLeds() { buildInstrument($('#instSvg')); }
let instLayoutT = 0;
function relayoutInstrument() {
  const top = layoutInstrument(document.querySelector('#hud .dash'), { touch: H('hud').classList.contains('touchon'), cockpit: !!race?.cockpitUI });
  if (top) H('hud').style.setProperty('--instTop', `${Math.round(top)}px`);
}
const fmt = (t) => { if (!isFinite(t) || t <= 0) return '-:--,---'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(3).padStart(6, '0').replace('.', ',')}`; };
const fsec = (x, d = 1) => x.toFixed(d).replace('.', ',');

let mm = null;
function setupMinimap(track, esF2 = false) {
  const cv = $('#minimap'), ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (const p of track.pts) { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); minz = Math.min(minz, p.z); maxz = Math.max(maxz, p.z); }
  const s = Math.min((W - 30) / (maxx - minx || 1), (H - 30) / (maxz - minz || 1));
  const ox = (W - (maxx - minx) * s) / 2, oz = (H - (maxz - minz) * s) / 2;
  const map = (p) => [W - (ox + (p.x - minx) * s), H - (oz + (p.z - minz) * s)];
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const b = bg.getContext('2d');
  b.lineJoin = b.lineCap = 'round';
  const path = () => { b.beginPath(); track.pts.forEach((p, i) => { const [x, y] = map(p); i ? b.lineTo(x, y) : b.moveTo(x, y); }); b.closePath(); };
  b.strokeStyle = 'rgba(21,23,26,.9)'; b.lineWidth = 9; path(); b.stroke();
  b.strokeStyle = 'rgba(243,242,238,.9)'; b.lineWidth = 3.5; path(); b.stroke();
  const [sx, sy] = map(track.pts[0]); b.fillStyle = '#E10A1E'; b.fillRect(sx - 3, sy - 3, 6, 6);
  // F2: tramos con DRS en verde y una raya roja en cada detección. F1: la detección de Overtake
  const dets = esF2 ? track.drsZonas.map(z => z.det) : track.otDetect != null ? [track.otDetect] : [];
  if (esF2) for (const z of track.drsZonas) {
    b.strokeStyle = '#3FD07A'; b.lineWidth = 3.5; b.beginPath();
    for (let k = 0, n = (z.fin - z.ini + track.N) % track.N; k <= n; k++) { const [x, y] = map(track.pts[(z.ini + k) % track.N]); k ? b.lineTo(x, y) : b.moveTo(x, y); } b.stroke();
  }
  for (const i of dets) {
    const a = track.pts[i], sd = track.side[i];
    const [x0, y0] = map({ x: a.x + sd.x * 14, z: a.z + sd.z * 14 }), [x1, y1] = map({ x: a.x - sd.x * 14, z: a.z - sd.z * 14 });
    const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L * 7, uy = (y1 - y0) / L * 7, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    b.strokeStyle = '#E10A1E'; b.lineWidth = 3; b.lineCap = 'butt'; b.beginPath(); b.moveTo(cx - ux, cy - uy); b.lineTo(cx + ux, cy + uy); b.stroke();
  }
  mm = { ctx, bg, map, W, H };
}
function drawMinimap() {
  if (!mm || !race) return;
  if ((mm.n = (mm.n | 0) + 1) & 1 && mm.n > 1) return;   // a mitad de ritmo: los puntos se mueven menos de un píxel por fotograma
  const { ctx, bg, map, W, H } = mm;
  ctx.clearRect(0, 0, W, H); ctx.drawImage(bg, 0, 0);
  for (const c of race.cars) {
    if (c.isPlayer || c.garage) continue;
    const [x, y] = map(c.phys.pos);
    ctx.beginPath(); ctx.arc(x, y, 4, 0, 7);
    ctx.fillStyle = teamCol(c.team); ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#15171A'; ctx.stroke();
  }
  const p = race.player.phys; const [x, y] = map(p.pos);
  ctx.save(); ctx.translate(x, y); ctx.rotate(-p.heading);
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath();
  ctx.fillStyle = '#E10A1E'; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = '#F3F2EE'; ctx.stroke();
  ctx.restore();
}

function standings() {
  if (race.timed) {
    const tm = race.timed;
    const best = (c) => c.eliminated ? Infinity : stageBest(c, tm);
    const elimRank = (c) => c.eliminated ? tm.elimOrder.indexOf(c.driverId) : -1;
    const bt = (c) => { const b = best(c); return isFinite(b) ? b : 1e9 + c.grid; };
    return [...race.cars].sort((a, b) => elimRank(a) - elimRank(b) || bt(a) - bt(b))
      .map((c, i) => { c.pos = i + 1; return c; });
  }
  return [...race.cars].sort((a, b) => {
    if (a.phys.finished && b.phys.finished) return a.phys.finishTime - b.phys.finishTime;
    if (a.phys.finished) return -1; if (b.phys.finished) return 1;
    return (b.phys.progress + b.phys.frac) - (a.phys.progress + a.phys.frac) || 0;
  }).map((c, i) => { c.pos = i + 1; return c; });
}
const hudEl = {};
function H(id) { return hudEl[id] || (hudEl[id] = document.getElementById(id)); }
let tower = null;
function gapSeconds(a, b) { // segundos que b va por detrás de a (aprox.)
  return ((a.phys.progress + a.phys.frac) - (b.phys.progress + b.phys.frac)) * race.track.ds / Math.max(25, b.phys.v);
}
const setTxt = (id, v) => { const e = H(id); if (!e) return; v = String(v); if (e.textContent !== v) e.textContent = v; };
function updateHUD(dt) {
  const r = race, p = r.player.phys;
  const sorted = r.sorted;
  tower?.update(dt);
  setTxt('mmTrack', r.def ? r.def.nombre.toUpperCase() : 'CIRCUITO');
  penBannerT -= dt; if (penBannerT <= 0) H('penBanner').classList.remove('show');

  // módulo central: velocidad protagonista + marcha integrada + RPM
  const kmh = Math.round(Math.abs(p.v) * 3.6);
  if (p.v > 0) r.stats.top = Math.max(r.stats.top, kmh);
  const gearTxt = p.reversing ? 'R' : Math.abs(p.v) < .5 && p.throttle < .1 ? 'N' : p.gear;

  // Overtake independiente (potencia eléctrica + energía y consumo)
  const energy = clamp(p.overtakeEnergy ?? 1, 0, 1);
  const active = !!p.overtakeActive, avail = !!p.overtakeAvailable && !active && r.phase === 'race';
  // instrumento abierto: velocidad, marcha, RPM reales, luces de cambio, Overtake, pedales y ayudas
  const f2 = !!p.P.drs, ab = f2 ? clamp(p.aeroMode || 0, 0, 1) : 0;
  updateInstrument({
    kmh, gear: gearTxt, reverse: !!p.reversing, rpm: p.rpm || 4000, throttle: p.throttle || 0, brake: p.brake || 0,
    energy: f2 ? ab : energy, otActive: f2 ? !!p.drsOpen : active, otAvail: avail && p.otArmed, tc: !!settings.tc, abs: !!settings.abs,
    tcOn: !!(p.tcActive ?? (p.tcCut > .05)), absOn: !!p.absActive, otLocked: false, now: performance.now()
  });
  esferaDRS(f2, p);
  instLayoutT -= dt; if (instLayoutT <= 0) { instLayoutT = .5; relayoutInstrument(); }
  updateFlags(r, dt);
  const drainPct = Math.round((p.overtakeDrainRate || 0) * 100);

  const ot = H('otBox');
  const listo = f2 ? !!p.drsListo && !p.drsOpen && !r.timed && !r.timeTrial : avail && p.otArmed;
  ot.classList.toggle('show', (active || listo) && r.phase === 'race');
  ot.classList.toggle('active', active); ot.classList.toggle('avail', listo);
  if (f2) { if (listo) { setTxt('otTitle', 'DRS HABILITADO'); setTxt('otSub', 'Se abre solo en la recta'); } }
  else if (active) { setTxt('otTitle', p.otArmed ? 'OVERTAKE ACTIVO' : 'BOOST ACTIVO'); setTxt('otSub', `Energía ${Math.round(energy * 100)}% · −${drainPct}%/s · ${isTouch ? 'toca OT' : 'Espacio'} para pausar`); }
  else if (listo) { setTxt('otTitle', 'OVERTAKE DISPONIBLE'); setTxt('otSub', `${Math.round(energy * 100)}% · ${isTouch ? 'sube el pulgar a OT' : 'pulsa Espacio (mando: A)'}`); }
  if (isTouch && !f2) { const b = H('tOt'); b.classList.toggle('listo', listo); b.classList.toggle('on', active); b.style.setProperty('--e', energy.toFixed(2)); setTxt('tOtSub', active ? 'pausar' : listo ? 'listo' : p.otNeutral ? 'no' : energy < .05 ? 'sin carga' : 'boost'); }
  H('otBar').style.width = ((f2 ? 1 : energy) * 100).toFixed(1) + '%';
  r.otWasAvail = listo;

  // Rebufo contextual: distancia en metros e intensidad (solo visible cuando existe rebufo)
  const slip = clamp(p.slipstream || 0, 0, 1);
  const slipEl = H('hudSlip');
  const slipOn = slip > 0.04 && r.phase === 'race';
  slipEl.classList.toggle('show', slipOn);
  slipEl.classList.toggle('strong', slip > 0.55);
  if (slipOn) {
    const distM = isFinite(p.slipstreamDist) ? Math.round(p.slipstreamDist) : Math.round((1 - slip) * 50);
    setTxt('slipDist', `${distM} m`);
    H('slipBar').style.width = Math.round(slip * 100) + '%';
    setTxt('slipPct', `${Math.round(slip * 100)}%`);
  }

  // Nivel Telemetría: pedales, RPM exactas, fuerzas G y deriva
  if (settings.hudLevel === 'telemetria') {
    H('teleGas').style.width = Math.round((p.throttle || 0) * 100) + '%';
    H('teleBrake').style.width = Math.round((p.brake || 0) * 100) + '%';
    setTxt('teleRpm', Math.round(p.rpm || 0));
    setTxt('teleGLat', fsec((p.latAcc || 0) / 9.81, 1));
    setTxt('teleGLon', fsec((p.accel || 0) / 9.81, 1));
    setTxt('teleSlip', `${Math.round(clamp(p.slip || 0, 0, 1) * 100)}%`);
  }

  // aviso contextual
  let pr = '', act = false;
  if (r.phase === 'race') {
    if (p.surface === 'hierba' || p.surface === 'arena') { pr = isTouch ? 'Fuera de pista · toca aquí para volver' : 'Fuera de pista · <kbd>R</kbd> volver a pista'; act = true; }
    else if (Math.abs(p.v) < 2 && !p.reversing && !p.inPit && r.time > 6) { r.stuckT = (r.stuckT || 0) + dt; if (r.stuckT > 2) { pr = isTouch ? '¿Atascado? · toca aquí para volver a pista' : '¿Atascado? <kbd>R</kbd> volver a pista · freno: marcha atrás'; act = true; } }
    if (Math.abs(p.v) >= 2 || p.reversing) r.stuckT = 0;
  }
  const pe = H('prompt');
  if (pe.dataset.t !== pr) { pe.innerHTML = pr; pe.dataset.t = pr; }
  pe.classList.toggle('show', !!pr); pe.classList.toggle('act', act);

  drawMinimap();
  updateTags(); hx?.update(dt);
  const ck = r.cam === 3 && r.phase === 'race';
  if (ck !== r.cockpitUI) { r.cockpitUI = ck; H('hud').classList.toggle('cockpit', ck); relayoutInstrument(); }
}
function hitFX(k) {
  if (k < .15) return;
  const el = H('hitFx');
  el.style.setProperty('--k', Math.min(1, k).toFixed(2));
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
}
// etiquetas de rivales cercanos (posición + piloto) sobre los coches
const _tp = new THREE.Vector3();
function updateTags() {
  const box = H('tags'), r = race;
  if (!box.childElementCount) box.innerHTML = '<div class="tag"></div>'.repeat(3);
  const els = box.children;
  const list = [];
  if (r.phase === 'race' && r.cam <= 1) {
    for (const c of r.cars) {
      if (c.isPlayer || c.garage) continue;
      const d = c.phys.pos.distanceTo(camera.position);
      if (d < 7 || d > 70) continue;
      _tp.copy(c.phys.pos); _tp.y += 1.35; _tp.project(camera);
      if (_tp.z > 1 || Math.abs(_tp.x) > .85 || _tp.y > .7 || _tp.y < -.6) continue;
      list.push({ c, d, x: _tp.x, y: _tp.y });
    }
    list.sort((a, b) => a.d - b.d);
    for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      if (list[j].skip) continue;
      if (Math.abs(list[i].x - list[j].x) * tam.w < 150 && Math.abs(list[i].y - list[j].y) * tam.h < 44) { list[i].skip = true; break; }
    }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].skip) list.splice(i, 1);
  }
  for (let i = 0; i < 3; i++) {
    const el = els[i], t = list[i];
    if (!t) { el.classList.remove('show'); continue; }
    const key = t.c.pos + t.c.team.abrev;
    if (el.dataset.k !== key) { el.dataset.k = key; el.innerHTML = `<b>${t.c.pos}</b>${t.c.team.abrev}`; el.style.setProperty('--tc', teamCol(t.c.team)); }
    el.style.transform = `translate(${((t.x + 1) / 2 * tam.w).toFixed(0)}px,${((1 - t.y) / 2 * tam.h).toFixed(0)}px) translate(-50%,-100%)`;
    el.style.opacity = clamp((70 - t.d) / 15, 0, 1).toFixed(2);
    el.classList.add('show');
  }
}
// F2: la misma esfera izquierda del instrumento (idéntica en dibujo) muestra el DRS en vez del Overtake: apertura del flap y estado
function esferaDRS(f2, p) {
  const st = document.getElementById('hudOtState'); if (!st) return;
  const E = esferaDRS.e?.st === st ? esferaDRS.e : (esferaDRS.e = { st, lbl: [...st.ownerSVGElement.querySelectorAll('text')].find(t => t.textContent === 'OVERTAKE' || t.textContent === 'DRS') });
  const lbl = f2 ? 'DRS' : 'OVERTAKE'; if (E.lbl && E.lbl.textContent !== lbl) E.lbl.textContent = lbl;
  if (!f2) return;
  const s = p.drsOpen ? 'ABIERTO' : p.drsListo ? 'HABILITADO' : 'CERRADO', c = p.drsOpen ? '#E85B32' : p.drsListo ? '#F3F2EE' : '#899096';
  if (st.textContent !== s) st.textContent = s; if (st.getAttribute('fill') !== c) st.setAttribute('fill', c);
}
// banderas de pista: se recalculan 4 veces por segundo a partir del estado real de la carrera
function updateFlags(r, dt) {
  const fs = r.flags || (r.flags = { t: 0, prev: null, clearT: 0, bnT: -99, dirtT: -99, shown: null });
  fs.t -= dt; if (fs.t > 0) return; fs.t = .25;
  if (r.timeTrial || r.timed) { H('flagPanel').classList.remove('show'); return; }
  // tierra/grava arrastrada a la pista por un coche que vuelve delante del jugador
  const p = r.player.phys, N = r.track.N;
  for (const c of r.cars) {
    const off = c.phys.surface === 'grava' || c.phys.surface === 'arena' || c.phys.surface === 'hierba';
    if (c._off && !off && !c.isPlayer) { const d = ((c.phys.progress - p.progress) % N + N) % N * r.track.ds; if (d > 30 && d < 500) fs.dirtT = r.time; }
    c._off = off;
  }
  // en los primeros segundos la parrilla está arrancando: un coche casi parado no es un incidente
  const f = r.phase === 'race' && r.time < 4 ? null : computeFlag(r, fs);
  if ((fs.prev === 'amarilla' || fs.prev === 'doble_amarilla') && !f) fs.clearT = r.time;
  const shown = f || null;
  const el = H('flagPanel');
  if (shown !== fs.shown) {
    fs.shown = shown;
    if (shown) {
      el.dataset.f = shown; setTxt('flagTitle', FLAG_INFO[shown].t); setTxt('flagSub', FLAG_INFO[shown].s);
      el.classList.add('show');
      if (shown === 'azul' || shown === 'doble_amarilla') audio.beep(false);
      tv.flag(shown);
    } else el.classList.remove('show');
  }
  // adelantar bajo amarilla: aviso (como haría la dirección de carrera)
  if ((f === 'amarilla' || f === 'doble_amarilla') && fs.lastPos && r.player.pos < fs.lastPos) toast('Adelantamiento con bandera amarilla', 'Devuelve la posición o levanta el pie', '#F5C518');
  fs.lastPos = r.player.pos;
  fs.prev = f;
}
// radio del ingeniero al cruzar la meta: hueco con el coche de atrás (y el de delante si está cerca)
function radioGap(r) {
  const me = r.player.pos, behind = r.sorted[me], ahead = r.sorted[me - 2];
  if (!behind && !ahead) return;
  const gb = behind ? gapSeconds(r.player, behind) : NaN, ga = ahead ? gapSeconds(ahead, r.player) : NaN;
  const lines = [];
  if (isFinite(gb)) lines.push(gb < 1 ? `${behind.team.abrev} a ${fsec(gb, 1)} s detrás${behind.phys.otArmed ? ' · tiene Overtake' : ''}` : `${behind.team.abrev} a ${fsec(gb, 1)} s detrás`);
  if (isFinite(ga) && ga < 2.5) lines.push(`${ahead.team.abrev} a ${fsec(ga, 1)} s delante`);
  if (lines.length) setTimeout(() => race === r && toast('Radio · Hueco', lines.join(' · '), gb < 1 ? '#E10A1E' : '#899096'), 1200);
}

// ---------------- cámara (js/cameras.js) ----------------
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Vector3(), _a = new THREE.Vector3();
const camRig = createCameras({ camera, haptics, settings, getRace: () => race, INTRO_T, lookBack: () => keys.has('KeyB') || touch.back || padPrev.back });
hx = createHudExtras({ root: $('#hudExtras'), getRace: () => race, toast: (...a) => toast(...a), audio, isTouch });
tower = createTower({ root: $('#tower'), lapEl: $('#lapHud'), getRace: () => race, settings, fmt, fsec, clock: (t) => fmtClock(t), crest: towerCrest, color: teamCol, gapSeconds, stageBest: (c, t) => stageBest(c, t) });
const updateCamera = (dt) => camRig.update(dt);

// ---------------- efectos por coche ----------------
const _r = new THREE.Vector3(), _p = new THREE.Vector3(), _vel = new THREE.Vector3();
function carFX(c, dt) {
  const p = c.phys, fx = race.fx, eje = c.model?.wheels, zd = eje?.[0]?.steer.position.z ?? 1.8, zt = eje?.[2]?.steer.position.z ?? -1.8;      // el F2 tiene otra batalla
  const fw = p.forwardVec(_v);
  const right = _r.set(-fw.z, 0, fw.x);
  const distCam = camera.position.distanceTo(p.pos);
  if (distCam > 160) return;
  const smokeAmt = Math.max(p.slip - .35, 0) * 1.5 + p.wheelSpin + (p.brake > .9 && p.v > 50 && p.surface === 'asfalto' ? .07 : 0);
  if (smokeAmt > .05 && p.v > 3) {
    for (const sx of [-1, 1]) {
      if (Math.random() > smokeAmt * 1.2) continue;
      _p.copy(p.pos).addScaledVector(fw, zt - .05).addScaledVector(right, sx * .8); _p.y += .25;
      fx.smoke.emit(_p, _vel.set((Math.random() - .5) * 2, .6 + Math.random(), (Math.random() - .5) * 2).addScaledVector(fw, p.v * .25),
        { color: race.def.hora === 'noche' ? [.32, .32, .35] : [.62, .62, .64], alpha: .18 * Math.min(1, smokeAmt) * (c.isPlayer ? clamp((distCam - 2) / 10, .15, 1) * (p.v < 15 ? .45 : 1) : clamp(distCam / 25, .35, 1)), size: .8, grow: 3.2, life: 1.6 + Math.random(), drag: 1.2, grav: -.4 });
    }
  }
  // humo y marcas delanteras en bloqueo real de frenada
  if (p.lockF > .25 && p.v > 10 && p.surface !== 'hierba' && p.surface !== 'grava') {
    for (const sx of [-1, 1]) {
      _p.copy(p.pos).addScaledVector(fw, zd).addScaledVector(right, sx * .8);
      race.skids.add(c.grid * 4 + 2 + (sx > 0 ? 1 : 0), _p, right, Math.min(1, p.lockF));
      if (Math.random() < p.lockF * .8) {
        _p.y += .22;
        fx.smoke.emit(_p, _vel.set((Math.random() - .5) * 1.5, .5 + Math.random() * .7, (Math.random() - .5) * 1.5).addScaledVector(fw, p.v * .2),
          { color: [.72, .72, .74], alpha: .2 * p.lockF, size: .65, grow: 2.6, life: 1.1, drag: 1.3, grav: -.3 });
      }
    }
  } else { race.skids.cut(c.grid * 4 + 2); race.skids.cut(c.grid * 4 + 3); }
  if ((p.slip > .5 || p.wheelSpin > .4 || p.driftIntensity > .35) && p.surface !== 'hierba' && p.surface !== 'grava' && p.surface !== 'arena') {
    for (const sx of [-1, 1]) {
      _p.copy(p.pos).addScaledVector(fw, zt - .05).addScaledVector(right, sx * .79);
      race.skids.add(c.grid * 4 + (sx > 0 ? 1 : 0), _p, right, Math.min(1, Math.max(p.slip, p.driftIntensity * .85)));
    }
  } else { race.skids.cut(c.grid * 4); race.skids.cut(c.grid * 4 + 1); }
  if ((p.surface === 'hierba' || p.surface === 'grava' || p.surface === 'arena') && p.v > 8) {
    for (let k = 0; k < 2; k++) {
      _p.copy(p.pos).addScaledVector(fw, zt).addScaledVector(right, (Math.random() - .5) * 1.8); _p.y += .2;
      const sand = p.surface === 'arena' || p.surface === 'grava';
      fx.dust.emit(_p, _vel.set((Math.random() - .5) * 3, 1 + Math.random() * 2, (Math.random() - .5) * 3).addScaledVector(fw, p.v * .3),
        { color: sand ? [.82, .72, .56] : [.45, .4, .28], alpha: .5, size: 1, grow: 3, life: 1.4, drag: 1.4, grav: .5 });
    }
  }
  // desierto: arena fina levantada por la estela de los coches incluso sobre asfalto
  if (race.def.id === 'desierto' && p.v > 35 && p.surface === 'asfalto' && Math.random() < .2) {
    _p.copy(p.pos).addScaledVector(fw, -2.4).addScaledVector(right, (Math.random() - .5) * 1.6); _p.y += .3;
    fx.dust.emit(_p, _vel.set((Math.random() - .5) * 2, .5 + Math.random(), (Math.random() - .5) * 2).addScaledVector(fw, p.v * .35),
      { color: [.92, .74, .54], alpha: .09 * Math.min(1, p.v / 80), size: 1.2, grow: 4, life: 1.4 + Math.random() * .6, drag: 1.2, grav: -.1 });
  }
  condensacion(fx, p, camera.position, dt, race.weather);     // vapor en las puntas del alerón (aeroCircuito.js)
  if (p.v > 60 && (p.onKerb || Math.random() < .015 * (p.v / 90))) {
    for (let k = 0; k < (p.onKerb ? 3 : 4); k++) {
      _p.copy(p.pos).addScaledVector(fw, -.8 - Math.random() * 1.2).addScaledVector(right, (Math.random() - .5) * 1.2); _p.y += .04;
      fx.sparks.emit(_p, _vel.copy(fw).multiplyScalar(p.v * .55 + Math.random() * 8).add(_w.set((Math.random() - .5) * 4, Math.random() * 3, (Math.random() - .5) * 4)),
        { color: [1, .62, .25], alpha: 1, size: .14, grow: -.1, life: .25 + Math.random() * .3, drag: 2, grav: 9 });
    }
  }
}
function barrierKind(t, i, side) {
  const b = (side > 0 ? t.barrierR : t.barrierL)?.[i];
  return b === 2 ? 'neumaticos' : b === 1 ? 'neumaticos' : 'hormigon';   // 1 = bloques de espuma, 2 = neumáticos
}
function plankSparks(p, strength) {
  const fw = p.forwardVec(_w), sd = race.track.side[p.index];
  for (let k = 0; k < Math.min(40, 8 + strength * 22); k++) {
    _p.copy(p.pos).addScaledVector(fw, -.6 + Math.random() * 1.6).addScaledVector(sd, (Math.random() - .5) * 1.1); _p.y += .05;
    race.fx.sparks.emit(_p, _vel.copy(fw).multiplyScalar(p.v * (.55 + Math.random() * .35)).add(_q.set((Math.random() - .5) * 3, Math.random() * 1.6, (Math.random() - .5) * 3)),
      { color: [1, .78 + Math.random() * .15, .45], alpha: 1, size: .09 + Math.random() * .06, grow: -.1, life: .18 + Math.random() * .3, drag: 2.5, grav: 9 });
  }
}
function impactSparks(pos, dir, strength) {
  for (let k = 0; k < Math.min(60, 10 + strength * 3); k++) {
    race.fx.sparks.emit(pos, _vel.set((Math.random() - .5) * 14, Math.random() * 8, (Math.random() - .5) * 14).addScaledVector(dir, 10),
      { color: [1, .7 + Math.random() * .2, .35], alpha: 1, size: .18, grow: -.15, life: .4 + Math.random() * .5, drag: 1.5, grav: 12 });
  }
  for (let k = 0; k < 6; k++) race.fx.smoke.emit(pos, _vel.set((Math.random() - .5) * 3, 1.5, (Math.random() - .5) * 3), { color: [.6, .6, .62], alpha: .35, size: 1, grow: 3, life: 1.5, drag: 1 });
}

// ---------------- lógica de carrera ----------------
const FIXED = 1 / 120;
let acc = 0;
function raceUpdate(dt) {
  const r = race;
  r.phaseT += dt;
  const inp = state.paused ? { throttle: 0, brake: 0, steer: 0, linear: false, overtake: false, tc: true, abs: true } : readInput(dt);
  // fases
  if (r.phase === 'intro') {
    // en línea la salida es común: se espera a que todos hayan cargado
    if (r.net) { if (r.net.go) { r.skipQueued = true; } else r.phaseT = Math.min(r.phaseT, INTRO_T - .1); }
    if (!r.narrIntro && r.phaseT > .35) {
      r.narrIntro = true; narr.volume = settings.volume * settings.narrVol; tv.intro();
    }
    if (r.skipQueued && r.phaseT > .25) { r.skipQueued = false; r.phaseT = INTRO_T; }
    $('#introCard').classList.toggle('show', r.phaseT > .3 && r.phaseT < 5.0);
    if (r.phaseT >= INTRO_T && r.timed) {
      // sesión cronometrada: sin semáforo, el reloj corre desde que se abre el pit lane
      r.phase = 'race'; r.phaseT = 0; r.time = 0; r.lightsHidden = true;
      $('#hud').classList.remove('cinematic'); $('#introCard').classList.remove('show'); $('#skipHint').classList.remove('show');
      centerMsg(r.timed.label(), 'Pit lane abierto · ' + fmtClock(r.timed.left), 1800);
    } else if (r.phaseT >= INTRO_T) {
      r.phase = 'lights'; r.phaseT = 0; r.lightsOut = 4.2 + (r.net ? (r.event.seed % 97) / 97 : Math.random()) * 1.2;
      $('#startLights').classList.add('show');
      $('#hud').classList.remove('cinematic'); $('#introCard').classList.remove('show'); $('#skipHint').classList.remove('show');
    }
  } else if (r.phase === 'lights') {
    const n = Math.min(5, Math.floor(r.phaseT / .8));
    const cols = $('#startLights').children;
    for (let i = 0; i < 5; i++) {
      const on = i < n && r.phaseT < r.lightsOut;
      if (on && !cols[i].firstChild.classList.contains('on')) audio.beep(false);
      for (const l of cols[i].children) l.classList.toggle('on', on);
      for (const m of r.track.startLights[i] || []) m.emissiveIntensity = on ? 8 : 0;
    }
    if (!r.player.ai) r.rc?.lights(inp.throttle, r.phaseT >= 4, r.lightsOut - r.phaseT);
    if (r.phaseT >= r.lightsOut) {
      r.phase = 'race'; r.time = 0; r.lightsHidden = false; audio.beep(true);
      $('#startLights').classList.add('go');
      setTimeout(() => { if (race === r && !r.lightsHidden) { r.lightsHidden = true; $('#startLights').classList.remove('show', 'go'); } }, 800);
      centerMsg('¡Luces fuera!', '', 900);
      r.reactT = 0;
      tv.lights(); audio.crowd(5, .7);
    }
  }
  const racing = r.phase === 'race' || r.phase === 'finish' || r.phase === 'done';
  const p = r.player.phys;
  if (r.phase === 'race' && !r.lightsHidden && r.time >= .8) { r.lightsHidden = true; $('#startLights').classList.remove('show', 'go'); }
  if (r.phase === 'race' && r.reactT !== undefined && r.reactT < .5) {
    r.reactT += dt;
    if (inp.throttle > .5 && !r.perfectStart && r.reactT < .35) { r.perfectStart = true; r.flash = .25; tv.launch(true); toast('Gran salida', 'Reacción ' + (r.reactT * 1000 | 0) + ' ms', '#ffffff'); }
  }
  // simulación de paso fijo (independiente del framerate) + interpolación de render
  const atras = !!r.reb?.avanzar(dt); if (!atras) { document.body.classList.remove('rebobinando'); r.reb?.guardar(Math.min(dt, .05)); } avisoRebobinar(r);
  if (atras) acc = 0; else acc += Math.min(dt, .05);
  let physCars = r.cars.filter(c => !c.garage).map(c => c.phys);
  let otPending = !!inp.overtake && !p.P.drs;
  // si lo pide y no puede, se le dice por qué (antes no pasaba nada y parecía roto)
  if (otPending && r.phase === 'race' && !p.overtakeActive && !p.overtakeAvailable && !r.timed && !r.timeTrial && !r.player.ai && performance.now() - (r.otWhyT || 0) > 4000 && r.time > 6) {
    r.otWhyT = performance.now();
    toast(p.otNeutral ? 'Overtake desactivado' : 'Batería sin carga', p.otNeutral ? 'Carrera neutralizada' : 'Se recarga al frenar o levantar el pie', '#899096');
  }
  while (acc >= FIXED) {
    acc -= FIXED;
    if (racing) r.time += FIXED;
    for (const c of r.cars) {
      if (c.garage) continue;
      if (c.remote) { r.net.stepRemote(c, FIXED); continue; }
      let input;
      if (!racing) input = { throttle: 0, brake: 1, steer: 0, overtake: false, tc: !!settings.tc, abs: !!settings.abs };
      else if (c.isPlayer && !c.ai && !c.phys.finished) {
        input = { ...inp, overtake: otPending }; otPending = false;
        if (settings.brakeAssist) {
          let vt = Infinity; const t = r.track;
          // perfil del coche real en este momento (categoría, goma, agua, daños), rehecho cada 2 s
          if (!r.assistProf || r.time - r.assistT > 2) { r.assistT = r.time; r.assistProf = speedProfile(c.phys, .93, .8, r.assistProf); }
          for (let k = 0; k < 30; k += 2) vt = Math.min(vt, r.assistProf[(c.phys.index + k) % t.N] * 1.03 + k * .6);
          if (c.phys.v > vt + 1) { input.brake = Math.max(input.brake, clamp((c.phys.v - vt) / 8, .2, 1)); input.throttle = Math.min(input.throttle, .3); }
        }
        // con el auto de seguridad el coche respeta el ritmo de la fila: corta gas y frena suave si te pasás
        if (r.vsc?.sc && r.vsc.t > 3 && r.vsc.limit) { const x = c.phys.v - r.vsc.limit; if (x > -1) { input.throttle = Math.min(input.throttle, clamp(-x, 0, 1)); if (x > 2) input.brake = Math.max(input.brake, clamp(x / 14, .08, .8)); input.overtake = false; } }
      } else {
        // sin goma elástica: los rivales corren con el mismo coche y las mismas reglas que el jugador, vaya delante o detrás
        if (!c.ai) c.ai = new AIDriver(c.phys, c.skill ?? .9, 1);
        c.ai.vsc = !!r.vsc;
        input = c.ai.control(FIXED, physCars, r.time);
      }
      c.phys.step(FIXED, input, r.time, physCars);
    }
    resolveCarCollisions(physCars);
    if (r.net) { r.net.step(FIXED, c => new AIDriver(c.phys, c.skill, c.net.k)); if (r.rc.changed) { r.rc.changed = false; physCars = r.cars.filter(c => !c.garage).map(c => c.phys); } }
    if (racing && r.rc) { r.rc.step(FIXED); if (r.rc.changed) { r.rc.changed = false; physCars = r.cars.filter(c => !c.garage).map(c => c.phys); } }
    if (r.ghostLap && r.phase === 'race' && p.lap >= 1) r.ghostLap.sample(p, r.time - p.lapStart);
    if (r.timed && r.phase === 'race' && timedStep(r, FIXED)) physCars = r.cars.filter(c => !c.garage).map(c => c.phys);
  }
  r.tele?.tick(); const renderAlpha = clamp(acc / FIXED, 0, 1);
  for (const c of r.cars) c.phys.syncRenderState(renderAlpha);
  // eventos
  for (const c of r.cars) {
    const ev = c.phys.events; c.phys.events = [];
    for (const e0 of ev) {
      const e = typeof e0 === 'string' ? { type: e0 } : e0; if (e.type === 'mejorVuelta') r.tele?.vuelta(c, e.time);
      if (r.rc && r.rc.event(c, e)) continue;
      if (e.type === 'dano') { r.visual?.spawn(c, e); continue; }
      if (e.type === 'limites') {
        if (c.isPlayer && r.phase === 'race') tlNotice(e);
      } else if (e.type === 'adelantamientoModo') {
        if (c.isPlayer) { audio.overtakeOn(); r.stats.otUses = (r.stats.otUses || 0) + 1; }
      } else if (e.type === 'otHabilitado' && r.phase === 'race') {
        if (c.isPlayer) toast('Overtake habilitado', `A ${fsec(e.gap, 1)} s en la detección · ${isTouch ? 'sube el pulgar a OT' : 'pulsa Espacio'}`, '#E10A1E');
        else if (r.sorted[r.player.pos] === c) toast(`${c.team.abrev} tiene Overtake`, 'Te sigue a menos de 1 s · defiende la recta', '#899096');
      } else if (e.type === 'drsAbre') {
        if (c.isPlayer) { audio.whoosh?.(); r.stats.otUses = (r.stats.otUses || 0) + 1; }
      } else if (e.type === 'drsHabilitado' && r.phase === 'race') {
        if (!c.isPlayer && r.sorted[r.player.pos] === c && r.time - (r.drsAvisoT ?? -99) > 25) { r.drsAvisoT = r.time; toast(`${c.team.abrev} tiene DRS`, 'Te sigue a menos de 1 s · defiende la recta', '#899096'); }
      } else if (e.type === 'otPerdido' && c.isPlayer && r.phase === 'race') {
        toast('Sin Overtake', 'A más de 1 s en la detección · te queda el Boost', '#899096');
      } else if (e.type === 'otAgotado' && c.isPlayer && r.phase === 'race') {
        toast('Batería agotada', 'Se recarga al frenar o levantar el pie', '#899096');
      } else if (e.type === 'muro') {
        _p.copy(c.phys.pos).addScaledVector(r.track.side[c.phys.index], e.side * 1);
        _p.y += .3;
        if (camera.position.distanceTo(_p) < 150) impactSparks(_p, c.phys.forwardVec(_w), e.strength);
        if (!c.isPlayer && e.strength > 4) { const d = c.phys.pos.distanceTo(p.pos); if (d < 140) audio.impact(e.strength, { isWall: true, far: .15 + d / 165, barrier: barrierKind(r.track, c.phys.index, e.side) }); }
        if (c.isPlayer) { r.shake = Math.min(1.5, e.strength / 15); haptics.onCollision(e.strength, e.side, true); audio.impact(e.strength, { isWall: true, side: e.side, barrier: e.barrier || barrierKind(r.track, c.phys.index, e.side) }); if (e.strength > 14 && r.phase === 'race') tv.crash(e.strength); hitFX(e.strength / 18); post.final.uniforms.hit.value = Math.min(1, e.strength / 20); r.stats.hits++; }
      } else if (e.type === 'contacto' && c.isPlayer && e.strength > 3) {
        r.shake = Math.min(1, e.strength / 20); haptics.onCollision(e.strength * .85, e.side || 0, false); audio.impact(e.strength * .75, { isWall: false, side: e.side || 0 }); hitFX(e.strength / 24);
        _p.lerpVectors(c.phys.pos, e.other.pos, .5); _p.y += .4; impactSparks(_p, c.phys.forwardVec(_w), e.strength * .5); if (r.phase === 'race') tv.contact(e.strength);
      } else if (e.type === 'fondo') {
        // patines de titanio del fondo: chispas bajo el coche, hacia atrás (como en la F1 real)
        if (camera.position.distanceTo(c.phys.pos) < 120) plankSparks(c.phys, e.strength);
        if (c.isPlayer) { audio.plank(e.strength); r.shake = Math.max(r.shake || 0, .12 * e.strength); }
      } else if (e.type === 'marcha' && c.isPlayer) { audio.shift(e.up); haptics.onGearShift(e.up); }
      else if (e.type === 'vuelta' && c.isPlayer && r.timed) timedLap(r, c, e);
      else if (e.type === 'vuelta' && c.isPlayer) {
        if (r.ghostLap) { if (e.lap > 1) { const L = c.phys.lapTimes, i = L.length - 1; if (r.ghostLap.endLap(L[i], c.phys.lapValid[i] !== false) && i > 0) toast('Nuevo fantasma', 'Mejor vuelta guardada', '#9E72E6'); } else r.ghostLap.startLap(); }
        if (r.timeTrial) {
          if (e.lap > 1) {
            const valid = c.phys.lapValid[c.phys.lapValid.length - 1] !== false;
            r.ttValid.push(valid);
            if (!valid) toast('Vuelta anulada', 'Límites de pista', '#E10A1E');
          }
          r.ttLim = c.phys.trackLimits;
        }
        if (e.lap > r.laps) finishPlayer();
        else if (e.lap === r.laps && r.laps > 1) { centerMsg('Última vuelta', '¡A por todas!', 1800); }
        else if (e.lap > 1) toast('Vuelta ' + e.lap + ' / ' + r.laps, '', '#F3F2EE');
        if (e.lap > 1 && e.lap <= r.laps && !r.timed && !r.timeTrial) radioGap(r);
      } else if (e.type === 'mejorVuelta' && c.isPlayer && c.phys.lapTimes.length > 1) { toast('Vuelta rápida', fmt(e.time), '#9E72E6'); if (!r.timed && !r.timeTrial) tv.fastest(c); else tv.timedLap(c, { valid: true, record: r.timeTrial }); }
      if (e.type === 'vuelta' && !c.isPlayer && r.timed) timedLap(r, c, e);
      else if (e.type === 'vuelta' && !c.isPlayer && e.lap > r.laps && !c.phys.finished) { c.phys.finished = true; c.phys.finishTime = r.time; }
    }
  }
  // retroalimentación háptica centralizada (gamepad + cámara física + FFB)
  haptics.update(p, dt, r.phase === 'race');
  // posiciones y adelantamientos
  r.sorted = standings(); tv.tick(dt);
  if (r.phase === 'race' && r.time > 3 && !r.timed) {
    if (r.player.pos < r.lastPos && r.time - r.lastOvertakeT > 1.2) {
      const passed = r.sorted[r.player.pos];
      r.stats.overtakes++; r.lastOvertakeT = r.time;
      toast('Adelantamiento', passed ? 'a ' + passed.team.piloto : '', '#F3F2EE');
    }
    r.lastPos = r.player.pos;
  } else r.lastPos = r.player.pos;
  if (r.phase === 'race' && !r.timed) {
    const first = r.cars.filter(c => c.phys.finished && !c.isPlayer).reduce((m, c) => Math.min(m, c.phys.finishTime), Infinity);
    if (r.time - first > (r.net ? 75 : 40)) { finishPlayer(true); }
  }
  if (r.phase === 'finish' && !r.timed) {
    // con momentos grabados, la retransmisión alcanza a mostrar la repetición antes de los resultados
    if (r.phaseT > 7 || (r.phaseT > 6 || !r.reel?.list.length) && r.cars.every(c => c.phys.finished || c.dnf)) showResults();
  } else if (r.phase === 'done' && !r.resultsShown && (r.phaseT >= .6 || (r.doneAt && performance.now() - r.doneAt >= 600))) {
    r.resultsShown = true; show('results');
  }
  // visuales
  const t = performance.now() / 1000;
  if (!r.carasPodio && r.phase === 'race' && !r.timed && !r.timeTrial && p.progress > r.track.N * (r.laps - .6)) prepararCaras(r);
  if (r.podium && !r.podium.over && r.podium.espera && (r.podium.esp += dt) < 1.4) { /* la ceremonia se termina de subir a la placa detrás del corte */ }
  else if (r.podium && !r.podium.over) { r.podium.espera = false; r.podium.t += dt; r.podium.api.update(dt, r.podium.t, camera); if (r.podium.t > (r.podium.api.duration || 13)) endPodium(r); }
  for (const c of r.cars) {
    if (c.garage || c.onPodium) continue;
    animateCar(c.model, c.phys, dt, t);
    if (racing) carFX(c, dt);
    // coches sin contacto (protegidos tras reaparecer, o cercanos en modo fantasma): translúcidos
    if (c.phys.ghost || c.phys.ghostT > 0 || c.ghosted) { const d = c.phys.ghost && !c.isPlayer ? c.phys.pos.distanceTo(p.pos) : 1e9, k = Math.max(clamp(c.phys.ghostT / .5, 0, 1), clamp((15 - d) / 6, 0, 1));
      c.ghosted = k > .02; setGhostLook(c.model, c.ghosted, 1 - .12 * Math.ceil(k * 16) / 16); }      // entra y sale de a poco: aparecer de golpe al lado se veía como un destello
  }
  r.visual?.update(r.cars, dt); r.visual?.restos(r.suc?.E.restos, r.cars);
  if (r.ghostLap) updateGhostCar(r, p, dt, t);
  r.fx.smoke.update(dt); r.fx.sparks.update(dt); r.fx.dust.update(dt);
  for (const f of r.track.animated) f(t);
  updateCamera(dt); r.pitCrew?.update(dt, r, camera); r.autoSC?.update(dt, r.suc?.E.sc, false, (1 - clamp(acc / FIXED, 0, 1)) * FIXED); r.drivers?.update(dt, camera, r.cam === 3 && r.phase !== 'intro' && r.phase !== 'finish' && r.phase !== 'done');
  r.env.setMomento?.(r.timed || r.timeTrial ? 0 : (r.track.N ? p.progress / (r.track.N * r.laps) : 0));   // ficha: anochecer real (Yas Marina, Sakhir)
  r.env.setWeather?.(r.weather, dt); r.weatherFx?.update(dt, r.weather, camera, { cockpit: r.cam === 3 && r.phase === 'race', techo: !!r.podium && !r.podium.over });
  r.env.follow(p.renderPos || p.pos, camera);
  r.track.updateWorld?.(camera, dt);
  // posprocesado según velocidad (un único pase barato)
  const fu = post.final.uniforms;
  fu.time.value = t;
  // desenfoque de fondo: sólo en computadora y sólo en el podio y las repeticiones de después de la meta; corriendo, nunca
  if (r.podium && !r.podium.over) post.enfoca(r.podium.api.foco?.(camera) || 0, 2.2, 5, 1.1); else post.enfoca(r.phase === 'finish' && r.tvFoco || 0, 3.5, 5, 1.2);
  const chase = r.cam <= 1 && r.phase === 'race';
  const estela = settings.blur && !mobileGfx;      // en el celular, el desenfoque de velocidad va siempre apagado
  fu.speed.value = estela && r.phase === 'race' ? clamp((p.v - 55) / 50, 0, 1) * (chase ? 1 : .5) : 0;
  fu.boost.value += (((p.overtakeActive || p.drsOpen) && estela && r.phase === 'race' ? 1 : 0) - fu.boost.value) * Math.min(1, dt * 4);
  fu.hit.value = Math.max(0, fu.hit.value - dt * 2);
  r.flash = Math.max(0, r.flash - dt * 1.6); fu.flash.value = r.flash * r.flash * .6;
  // audio
  // los tres rivales más cercanos (sin crear objetos)
  const near3 = r.near3 || (r.near3 = []); near3.length = 0;
  for (const c of r.cars) if (!c.isPlayer && !c.garage) { const d = c.phys.hearD = c.phys.pos.distanceTo(p.pos); if (d > 170) continue; let k = near3.length; while (k > 0 && near3[k - 1].hearD > d) k--; if (k < 3) { near3.splice(k, 0, c.phys); if (near3.length > 3) near3.length = 3; } }
  audio.setCockpit(r.phase === 'race' && r.cam >= 2 ? (r.cam === 3 ? 1 : .4) : 0);
  audio.update(p, near3, p.pos, racing || r.phase === 'lights' || r.phase === 'intro');
  if (r.phase !== 'intro') updateHUD(dt);
}

// coche fantasma de la mejor vuelta: posición exacta de la grabación y ruedas girando a su velocidad
function updateGhostCar(r, p, dt, t) {
  const g = r.ghostLap, live = r.phase === 'race' && p.lap >= 1, q = g.play(live ? r.time - p.lapStart : -1, p);
  r.ghostDelta = live ? g.delta : null; ghostTag(r.ghostDelta);
  if (!g.model) return;
  const near = q.visible ? Math.hypot(q.x - p.pos.x, q.z - p.pos.z) : 0;
  g.model.root.visible = q.visible && near > 3.2;      // superpuesto al jugador estorba: se oculta
  if (!g.model.root.visible) return;
  const f = g.phys; f.pos.set(q.x, q.y, q.z); f.heading = q.heading; f.v = q.v; f.rpm = 9000; f.snapRenderState();
  animateCar(g.model, f, dt, t);
}

function finishPlayer(dnf = false) {
  const r = race, p = r.player.phys;
  if (r.phase !== 'race') { if (!p.finished && !dnf) { p.finished = true; p.finishTime = r.time; } return; }
  if (dnf) { p.finished = false; if (r.abandon) r.player.dnf = true; } else { p.finished = true; p.finishTime = r.time; }
  r.phase = 'finish'; r.phaseT = 0; r.tv = null;
  r.player.ai = new AIDriver(p, .8, 0);
  const pos = r.player.pos;
  if (r.player.dsq) centerMsg('Descalificado', 'Norma de neumáticos y parada', 3500);
  else if (!(dnf && r.abandon)) centerMsg(pos === 1 ? '¡Victoria!' : `P${pos}`, pos <= 3 ? '¡Al podio!' : 'Bandera a cuadros', 3500);
  if (!dnf && !r.player.dsq && !r.timed && !r.timeTrial) tv.finish(pos);
  $('#hud').classList.add('cinematic');
  $('#tvTag').classList.add('show');
  $('#prompt').classList.remove('show');
}

// a poco del final se cargan las caras de los que pueden subir al podio, de a una: tú, los cuatro primeros… cada uno con la suya
async function prepararCaras(r) {
  const m = r.carasPodio = new Map(), usadas = new Set([0]); m.set(r.player, 0);
  for (const c of [...r.cars].filter(c => !c.isPlayer && !c.phys.dnf).sort((a, b) => b.phys.progress - a.phys.progress).slice(0, 5)) { let k = caraDe((c.team.piloto || '').split(' ').pop()), n = 0; const L = [2, 3, 7, 8, 9, 10]; while (usadas.has(k) && n < 6) k = L[n++]; usadas.add(k); m.set(c, k); }
  for (const k of m.values()) { await preloadCara(k, settings.quality !== 'baja'); await nextFrame(); if (race !== r) return; }
}
function startPodium(r, sorted) {
  const top3 = sorted.slice(0, 3), nombres = top3.map(c => c.team.piloto).join(' · ');
  if (top3.length < 3 || r.podium) return;
  try {
    monosPodio(top3.map(c => c.team));
    const api = createPodium(r.scene, r.track, top3.map(c => ({ team: c.team, model: c.model, cabeza: r.carasPodio?.get(c) })), {
      fx: r.fx, title: `GRAN PREMIO DE ${r.def.pais.toUpperCase()}`, sub: `${r.def.nombre.toUpperCase()} · FORMULA ULTIMATE`, onFirework: () => audio.firework(),
      drivers: r.drivers, mePos: sorted.indexOf(r.player) + 1 || 99, onPodium: () => { $('#podiumTag b').textContent = 'PODIO'; $('#podiumTag small').textContent = 'Toca o pulsa una tecla para ver la clasificación'; setTxt('podiumTitle', nombres); audio.fanfare(); audio.crowd(9, 1); tv.podium(); }
    });
    for (const c of r.cars) { if (top3.includes(c)) c.onPodium = true; else if (c.model) (c.model.root || c.model).visible = false; }
    const pd = r.podium = { api, t: 0, over: false, pending: false, espera: true, esp: 0 };
    { const w = $('#wipe'); w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); }
    // personas, copas y tablero se compilan antes de empezar: si no, el primer segundo del podio iba a tirones
    precargarGrupo(api.group, r.scene).finally(() => { pd.espera = false; });
    $('#hud').classList.add('cinematic'); $('#tvTag').classList.remove('show');
    $('#podiumTag').classList.add('show');
    if (api.inicioPodio > 0) { const f = r.player && sorted.indexOf(r.player) < 3 ? r.player : top3[0]; $('#podiumTag b').textContent = 'PARQUE CERRADO'; $('#podiumTag small').textContent = 'Toca o pulsa una tecla para ir al podio'; setTxt('podiumTitle', f.team.piloto); audio.crowd(11, 1); }
    else { $('#podiumTag b').textContent = 'PODIO'; $('#podiumTag small').textContent = 'Toca o pulsa una tecla para ver la clasificación'; setTxt('podiumTitle', nombres); audio.fanfare(); audio.crowd(11, 1); tv.podium(); }
  } catch (err) { console.warn('podio', err); r.podium = null; }
}
// primer toque: del parque cerrado al podio; segundo: a la clasificación
function skipPodium(r) { const t = r.podium.api.skip?.(r.podium.t); if (t) r.podium.t = t; else endPodium(r); }
function endPodium(r) {
  if (!r.podium || r.podium.over) return;
  r.podium.over = true;
  $('#podiumTag').classList.remove('show');
  if (r.podium.pending || r.phase === 'done') { r.resultsShown = true; show('results'); }
}
function showResults() {
  const r = race;
  if (r.phase === 'done') return;
  r.phase = 'done'; r.phaseT = 0;
  if (!r.player.phys.finished) { r.player.phys.finished = true; r.player.phys.finishTime = 0; }
  for (const c of r.cars) if (c.dnf) c.phys.finishTime = Infinity;
  for (const c of r.cars) if (!c.dnf && (!c.phys.finished || !(c.phys.finishTime > 0))) {
    const remaining = (r.laps + 1) * r.track.N - c.phys.progress;
    c.phys.finishTime = r.time + Math.max(0, remaining) * r.track.ds / Math.max(40, c.phys.v);
    c.phys.finished = true; c.phys.estimated = true;
  }
  if (!r.player.ai) r.player.ai = new AIDriver(r.player.phys, .8, 0);
  // clasificación oficial: tiempo de carrera + penalizaciones por límites de pista
  const total = (c) => c.phys.finishTime + (c.phys.penalty || 0);
  const sorted = [...r.cars].sort((a, b) => (a.dnf - b.dnf) || (!!a.dsq - !!b.dsq) || total(a) - total(b));
  const lead = total(sorted[0]);
  const fastest = Math.min(...r.cars.map(c => c.phys.bestLap));
  if (!r.timeTrial && !r.timed && !r.abandon) startPodium(r, sorted.filter(c => !c.dnf && !c.dsq));
  const tb = $('#resTable tbody');
  tb.innerHTML = sorted.map((c, i) => {
    const fl = c.phys.bestLap === fastest && isFinite(fastest);
    const pen = c.phys.penalty || 0;
    const tt = c.dnf ? 'Abandono' : c.dsq ? 'Descalificado' : i === 0 ? fmt(total(c)) : '+' + fsec(total(c) - lead, 3);
    return `<tr class="${c.isPlayer ? 'me' : ''}" style="animation-delay:${i * 35}ms"><td class="ps">${i + 1}</td><td class="dr"><span class="sw" style="background:${teamCol(c.team)}"></span>${c.team.piloto}</td><td class="hm tm">${c.team.nombre}</td><td class="t">${tt}</td><td class="pen ${pen ? 'on' : ''}">${pen ? '+' + fsec(pen, pen % 1 ? 1 : 0) + ' s' : '—'}</td><td class="hm ${fl ? 'fl' : ''}">${fmt(c.phys.bestLap)}</td></tr>`;
  }).join('');
  if (r.timeTrial) { showTimeTrialResults(r); return; }
  if (r.event) { showEventRaceResults(r, sorted, fastest); return; }
  $('#resTable thead').innerHTML = '<tr><th>Pos.</th><th>Piloto</th><th class="hm">Escudería</th><th>Tiempo</th><th>Pen.</th><th class="hm">V. rápida</th></tr>';
  const myPos = sorted.indexOf(r.player) + 1;
  $('#resPos').textContent = 'P' + myPos;
  $('#resPos').parentElement.classList.toggle('podium', myPos <= 3);
  $('#resPosTxt').textContent = myPos === 1 ? 'Victoria' : myPos <= 3 ? 'Podio' : 'Posición final';
  $('#resTitle').firstChild.textContent = 'Clasificación final';
  const champRes = r.championshipRound ? garageStore.recordChampionshipRound(sorted, r.def.nombre) : null;
  $('#resSub').textContent = `${r.def.nombre} · ${lapsTxt(r.laps)} · ${['Novato', 'Profesional', 'Leyenda'][difficulty]}${champRes ? ` · +${champRes.pts} pts campeonato` : ''}`;
  $('#again b').textContent = champRes && !champRes.finished ? 'Siguiente ronda' : 'Revancha';
  const p = r.player.phys;
  const best = p.bestLap;
  const prevRec = career.best[r.def.id];
  const rec = isFinite(best) && (!prevRec || best < prevRec);
  const bal = r.suc?.balance();
  $('#resStats').innerHTML = [
    [fmt(best), rec ? 'Récord personal' : 'Mejor vuelta', rec],
    [r.stats.top + ' km/h', 'Velocidad punta'],
    [r.stats.overtakes, 'Adelantamientos'],
    [(p.trackLimits || 0) + (p.penalty ? ` · +${fsec(p.penalty, p.penalty % 1 ? 1 : 0)} s` : ''), 'Límites de pista'],
    [`${r.stats.otUses || 0}`, r.player.phys.P.drs ? 'Usos de DRS' : 'Usos de Overtake'], ...filaTactica(bal)
  ].map(([v, n, hl]) => `<div class="${hl ? 'hl' : ''}"><span>${n}</span><b>${v}</b></div>`).join('');
  career.races++; if (myPos === 1) career.wins++; if (myPos <= 3) career.podiums++;
  if (rec) career.best[r.def.id] = best;
  store.set('career', career);
  $('#hud').classList.remove('cinematic'); $('#hud').classList.add('done');
  $('#centerMsg').classList.remove('show'); $('#toasts').innerHTML = ''; $('#penBanner').classList.remove('show');
  r.resultsShown = false; r.doneAt = performance.now();
  setTimeout(() => { if (race === r && r.phase === 'done' && !r.resultsShown) { r.resultsShown = true; show('results'); } }, 600);
}

// ================= motor de sesiones de los modos =================
// Sesiones cronometradas (libres, clasificación a una tanda o eliminatoria Q1/Q2/Q3) con la física real:
// la IA sale del garaje escalonada, las vueltas con límites excedidos se anulan, bandera a cuadros al acabar el
// tiempo (se completa la vuelta en curso), eliminaciones por tanda y clasificación por mejor vuelta válida.
const fmtClock = (t) => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function newTimedState(ev, cars) {
  const stages = ev.session.format === 'knockout' ? ev.session.stages.slice() : [ev.session.duration];
  const pre = ev.session.key === 'sq' ? 'SQ' : 'Q';
  const labels = stages.length > 1 ? stages.map((_, i) => pre + (i + 1)) : [ev.session.type === 'practice' ? 'LIBRES' : 'CLASIF.'];
  const tm = {
    stages, labels, stage: 0, dur: stages[0], left: stages[0], flag: false, flagT: 0, stageOver: false, done: false,
    queue: cars.filter(c => !c.isPlayer), releaseT: 2.5, slot: 1, lapIdx: new Map(), stageResults: [], elimOrder: [], n0: cars.length,
    format: ev.session.format || 'single', rnd: mulberrySeed(ev.seed || 7)
  };
  tm.label = () => tm.labels[tm.stage];
  return tm;
}
function mulberrySeed(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// mejor vuelta válida de la tanda actual (o estimada si la tanda se cerró antes de tiempo)
function stageBest(c, tm) {
  if (tm.est && tm.est[c.driverId] != null) return tm.est[c.driverId];
  const i0 = tm.lapIdx.get(c) || 0, L = c.phys.lapTimes, V = c.phys.lapValid;
  let b = Infinity;
  for (let i = i0; i < L.length; i++) if (V[i] !== false && L[i] < b) b = L[i];
  return b;
}
function sessionBest(c) { const L = c.phys.lapTimes, V = c.phys.lapValid; let b = Infinity; for (let i = 0; i < L.length; i++) if (V[i] !== false && L[i] < b) b = L[i]; return b; }
function toGarage(c) { c.garage = true; if (!c.isPlayer) c.model.root.visible = false; }
function releaseCar(c, slot) {
  c.garage = false; c.model.root.visible = true;
  c.phys.placeOnGrid(slot); c.phys.snapRenderState?.();
}
// devuelve true si cambió el conjunto de coches en pista
function timedStep(r, dt) {
  const tm = r.timed;
  if (tm.stageOver || tm.done) return false;
  tm.left -= dt;
  let changed = false;
  if (!tm.flag && tm.left <= 0) {
    tm.flag = true; tm.flagT = 0;
    tv.stage('fin');
    centerMsg('Bandera a cuadros', r.player.garage ? '' : 'Termina tu vuelta lanzada', 2200);
    for (const c of tm.queue) c.garage = true;
    tm.queue = [];
  }
  if (tm.flag) { tm.flagT += dt; if (tm.flagT > 150) { endStage(r); return true; } }
  tm.releaseT -= dt;
  if (!tm.flag && tm.releaseT <= 0 && tm.queue.length) {
    const slot = r.track.grid[tm.slot % 2];
    const clear = r.cars.every(o => o.garage || o.phys.pos.distanceTo(slot.pos) > 32);
    if (clear) { releaseCar(tm.queue.shift(), slot); tm.slot++; tm.releaseT = 2.6 + tm.rnd() * 2.4; changed = true; }
    else tm.releaseT = .4;
  }
  return changed;
}
function timedLap(r, c, e) {
  const tm = r.timed;
  if (c.isPlayer && e.lap > 1) {
    const L = c.phys.lapTimes, lt = L[L.length - 1], valid = c.phys.lapValid[L.length - 1] !== false;
    if (!valid) toast('Vuelta anulada', 'Límites de pista · no cuenta', '#E10A1E');
  }
  if (tm.flag && !tm.stageOver) {
    toGarage(c);
    if (c.isPlayer) endStage(r);
  }
}
// cierre de tanda: clasificación por mejor vuelta válida, eliminaciones y paso a la siguiente
function endStage(r, early = false) {
  const tm = r.timed;
  if (tm.stageOver || tm.done) return;
  tm.stageOver = true;
  const active = r.cars.filter(c => !c.eliminated);
  const best = {};
  for (const c of active) best[c.driverId] = stageBest(c, tm);
  // tanda cerrada antes de tiempo o coches sin vuelta: tiempo estimado a partir de sus vueltas reales en la sesión
  const fieldBest = Math.min(...Object.values(best).filter(isFinite), ...r.cars.map(sessionBest).filter(isFinite));
  const leftFrac = Math.max(0, tm.left) / tm.dur;
  for (const c of active) {
    if (c.isPlayer) continue;
    if (!isFinite(best[c.driverId]) || (early && leftFrac > .25)) {
      const est = estimateStageTime({ ownBest: isFinite(best[c.driverId]) ? best[c.driverId] : sessionBest(c), refBest: fieldBest, skill: c.ai?.skill ?? .9, carK: c.phys.statPower ? Math.min(1.05, c.phys.statPower) : 1, stage: tm.stage, rnd: tm.rnd });
      best[c.driverId] = Math.min(best[c.driverId], est);
    }
  }
  const prevOrder = tm.stageResults.length ? tm.stageResults[tm.stageResults.length - 1].order : r.cars.map(c => c.driverId);
  const ids = orderByBest(active.map(c => c.driverId), best, prevOrder);
  tm.stageResults.push({ label: tm.label(), order: ids, times: best });
  const cuts = tm.format === 'knockout' ? knockoutCuts(tm.n0) : [];
  if (tm.stage < tm.stages.length - 1 && cuts[tm.stage] != null) {
    const keep = new Set(ids.slice(0, cuts[tm.stage]));
    const out = ids.filter(id => !keep.has(id));
    tm.elimOrder = [...out, ...tm.elimOrder];
    for (const c of active) if (!keep.has(c.driverId)) { c.eliminated = true; toGarage(c); }
    if (r.player.eliminated) { simulateRemainingStages(r); finishTimedSession(r); return; }
    startStage(r, tm.stage + 1, out);
  } else finishTimedSession(r);
}
function startStage(r, k, outIds = []) {
  const tm = r.timed;
  tm.stage = k; tm.dur = tm.left = tm.stages[k]; tm.flag = false; tm.flagT = 0; tm.stageOver = false; tm.est = null;
  for (const c of r.cars) { tm.lapIdx.set(c, c.phys.lapTimes.length); if (!c.isPlayer) toGarage(c); }
  const remaining = r.cars.filter(c => !c.eliminated && !c.isPlayer);
  tm.queue = timedReleaseOrder(remaining.map(c => ({ c, isPlayer: false, driverId: c.driverId })), (r.event.seed || 1) + k).map(x => x.c);
  releaseCar(r.player, r.track.grid[0]); r.player.garage = false;
  tm.releaseT = 2.5; tm.slot = 1;
  const outNames = r.cars.filter(c => outIds.includes(c.driverId)).map(c => c.team.abrev).join(' · ');
  centerMsg(`${tm.label()} · ${fmtClock(tm.left)}`, outNames ? 'Eliminados: ' + outNames : 'Pasas a la siguiente tanda', 2600);
  tv.stage('pasa');
  toast(`Pasas a ${tm.label()}`, `P${tm.stageResults[k - 1].order.indexOf(r.player.driverId) + 1} en ${tm.labels[k - 1]}`, '#E10A1E');
}
// el jugador ya no está en pista (eliminado): las tandas restantes se resuelven con el ritmo real medido de cada coche
function simulateRemainingStages(r) {
  const tm = r.timed;
  const cuts = tm.format === 'knockout' ? knockoutCuts(tm.n0) : [];
  for (let k = tm.stage + 1; k < tm.stages.length; k++) {
    const alive = r.cars.filter(c => !c.eliminated);
    const ref = Math.min(...alive.map(sessionBest).filter(isFinite));
    const best = {};
    for (const c of alive) best[c.driverId] = estimateStageTime({ ownBest: sessionBest(c), refBest: ref, skill: c.ai?.skill ?? .9, stage: k, rnd: tm.rnd });
    const prev = tm.stageResults[tm.stageResults.length - 1].order;
    const ids = orderByBest(alive.map(c => c.driverId), best, prev);
    tm.stageResults.push({ label: tm.labels[k], order: ids, times: best, simulated: true });
    if (cuts[k] != null && k < tm.stages.length - 1) { const keep = new Set(ids.slice(0, cuts[k])); const out = ids.filter(id => !keep.has(id)); tm.elimOrder = [...out, ...tm.elimOrder]; for (const c of alive) if (!keep.has(c.driverId)) c.eliminated = true; }
  }
}
// registra la sesión en su modo; si algo falla, los resultados se muestran igual y se puede salir
function cerrarEvento(r, result) { let out = null; try { out = r.event.onDone?.(result) || null; } catch (e) { console.error('No se pudo registrar la sesión', e); } return r.eventOut = out; }
function finishTimedSession(r) {
  const tm = r.timed;
  if (tm.done) return;
  tm.done = true; tm.stageOver = true;
  const final = [], seen = new Set();
  for (let k = tm.stageResults.length - 1; k >= 0; k--) for (const id of tm.stageResults[k].order) if (!seen.has(id)) { seen.add(id); final.push(id); }
  for (const c of r.cars) if (!seen.has(c.driverId)) final.push(c.driverId);
  const times = {}, laps = {}, valid = {};
  for (const c of r.cars) {
    let b = Infinity;
    for (const st of tm.stageResults) if (st.times[c.driverId] != null) b = Math.min(b, st.times[c.driverId]);
    times[c.driverId] = b; laps[c.driverId] = c.phys.lapTimes.length; valid[c.driverId] = c.phys.lapValid.filter(Boolean).length;
  }
  const p = r.player, pid = p.driverId;
  const result = {
    type: r.event.session.type, order: final, times, laps, validLaps: valid,
    stages: tm.stageResults.map(s => ({ label: s.label, order: s.order, times: s.times, simulated: !!s.simulated })),
    player: { pos: final.indexOf(pid) + 1, best: times[pid], laps: laps[pid], validLaps: valid[pid], lapTimes: p.phys.lapTimes.slice(), lapValid: p.phys.lapValid.slice(), lapCv: lapCv(p.phys.lapTimes.filter((_, i) => p.phys.lapValid[i])), wallHits: r.stats.hits }
  };
  result.tele = r.tele?.resumen() || null; r.phase = 'done'; r.phaseT = 0;
  for (const c of r.cars) if (!c.isPlayer) toGarage(c);
  if (!p.ai) p.ai = new AIDriver(p.phys, .8, 0);
  const out = cerrarEvento(r, result);
  if (result.player.pos === 1 && r.event.session.type !== 'practice') tv.stage('pole'); else if (tm.stages.length > 1 && r.player.eliminated) tv.stage('fuera');
  renderEventResults(r, result, out);
}
function abandonSession() {
  const r = race;
  if (!r || !r.event || r.phase === 'done') return;
  if (r.timed) { endStageEarlyAll(r); return; }
  r.abandon = true;
  if (r.phase === 'race') finishPlayer(true);
  showResults();
}
// terminar sesión cronometrada desde la pausa: la tanda en curso y las restantes se cierran con los tiempos marcados
function endStageEarlyAll(r) {
  const tm = r.timed;
  r.player.eliminated = tm.stage < tm.stages.length - 1; // sin más tandas para el jugador
  endStage(r, true);
  if (!tm.done) { simulateRemainingStages(r); finishTimedSession(r); }
}
function renderEventResults(r, result, out) {
  const name = Object.fromEntries(r.cars.map(c => [c.driverId, c]));
  const best0 = result.times[result.order[0]];
  $('#resTable thead').innerHTML = `<tr><th>Pos.</th><th>Piloto</th><th class="hm">Escudería</th><th>Mejor vuelta</th><th>Dif.</th><th class="hm">${result.stages.length > 1 ? 'Tanda' : 'Vueltas'}</th></tr>`;
  $('#resTable tbody').innerHTML = result.order.map((id, i) => {
    const c = name[id], t = result.times[id];
    const st = result.stages.length > 1 ? (result.stages.reduce((lab, s) => s.order.includes(id) ? s.label : lab, '')) : `${result.validLaps[id] || 0}/${result.laps[id] || 0}`;
    return `<tr class="${c.isPlayer ? 'me' : ''}" style="animation-delay:${i * 30}ms"><td class="ps">${i + 1}</td><td class="dr"><span class="sw" style="background:${teamCol(c.team)}"></span>${c.team.piloto}</td><td class="hm tm">${c.team.nombre}</td><td class="t">${isFinite(t) ? fmt(t) : 'Sin tiempo'}</td><td class="t">${i === 0 || !isFinite(t) ? '—' : '+' + fsec(t - best0, 3)}</td><td class="hm">${st}</td></tr>`;
  }).join('');
  const pos = result.player.pos;
  $('#resPos').textContent = 'P' + pos;
  $('#resPos').parentElement.classList.toggle('podium', pos <= 3);
  $('#resPosTxt').textContent = out?.posText || (result.type === 'practice' ? 'Libres' : pos === 1 ? 'Pole position' : 'Posición de salida');
  $('#resTitle').firstChild.textContent = out?.title || r.event.sessionLabel;
  $('#resSub').textContent = out?.sub || `${r.def.nombre} · ${r.event.title}`;
  $('#resStats').innerHTML = (out?.stats || [
    [isFinite(result.player.best) ? fmt(result.player.best) : '—', 'Mejor vuelta válida'],
    [`${result.player.validLaps}/${result.player.laps}`, 'Vueltas válidas'],
    [r.stats.top + ' km/h', 'Velocidad punta']
  ]).map(([v, n, hl]) => `<div class="${hl ? 'hl' : ''}"><span>${n}</span><b>${v}</b></div>`).join('');
  $('#again b').textContent = out?.continueLabel || 'Continuar';
  $('#hud').classList.remove('cinematic'); $('#hud').classList.add('done');
  $('#centerMsg').classList.remove('show'); $('#toasts').innerHTML = ''; $('#penBanner').classList.remove('show');
  r.resultsShown = false; r.doneAt = performance.now();
  setTimeout(() => { if (race === r && r.phase === 'done' && !r.resultsShown) { r.resultsShown = true; show('results'); } }, 700);
}
// carrera de un evento: resultado oficial (sanciones aplicadas), registro en la temporada y pantalla de resultados
// lo que las decisiones de radio te hicieron ganar o perder, según el cálculo del equipo
const filaTactica = (b) => b ? [[`${b.s > 0 ? 'Ganaste' : b.s < 0 ? 'Perdiste' : 'Igual:'} ${fsec(Math.abs(b.s), 1)} s`, 'Decisión clave de boxes (cálculo del equipo)', b.s > 1]] : [];
function showEventRaceResults(r, sorted, fastest) {
  const fl = r.cars.find(c => c.phys.bestLap === fastest && isFinite(fastest));
  const pen = {}, warn = {}, times = {};
  for (const c of r.cars) {
    if (c.phys.penalty) pen[c.driverId] = c.phys.penalty;
    const wn = (c.phys.tl?.cycles || 0) * 5 + (c.phys.tl?.warnings || 0);
    if (wn) warn[c.driverId] = wn;
    times[c.driverId] = c.dnf ? null : c.phys.finishTime + (c.phys.penalty || 0);
  }
  const p = r.player;
  const result = {
    type: 'race', order: sorted.map(c => c.driverId), dnf: r.cars.filter(c => c.dnf).map(c => c.driverId), dsq: r.cars.filter(c => c.dsq && !c.dnf).map(c => c.driverId), fastest: fl ? fl.driverId : null,
    penalties: pen, warnings: warn, times,
    player: { pos: sorted.indexOf(p) + 1, grid: p.grid + 1, dnf: !!p.dnf, dsq: !!p.dsq && !p.dnf, warnings: warn[p.driverId] || 0, penaltySec: pen[p.driverId] || 0, best: p.phys.bestLap, lapCv: lapCv(p.phys.lapTimes.filter((_, i) => p.phys.lapValid[i])), wallHits: r.stats.hits, overtakes: r.stats.overtakes }
  };
  result.player.motivo = p.dnf ? r.motivo || null : null; const bal = result.tactica = r.suc?.balance() || null; result.tele = r.tele?.resumen() || null;
  const out = cerrarEvento(r, result);
  const myPos = result.player.pos;
  $('#resTable thead').innerHTML = `<tr><th>Pos.</th><th>Piloto</th><th class="hm">Escudería</th><th>Tiempo</th><th>Pen.</th><th class="hm">${out?.points ? 'Pts.' : 'V. rápida'}</th></tr>`;
  if (out?.points) [...$('#resTable tbody').rows].forEach((tr, i) => { const td = tr.lastElementChild; const pts = out.points[sorted[i].driverId] || 0; td.textContent = pts ? '+' + pts : '—'; td.classList.toggle('fl', sorted[i].driverId === result.fastest); });
  $('#resPos').textContent = result.player.dnf ? 'DNF' : result.player.dsq ? 'DSQ' : 'P' + myPos;
  $('#resPos').parentElement.classList.toggle('podium', !result.player.dnf && !result.player.dsq && myPos <= 3);
  $('#resPosTxt').textContent = result.player.dsq ? 'Descalificado' : out?.posText || (result.player.dnf ? 'Abandono' : myPos === 1 ? 'Victoria' : myPos <= 3 ? 'Podio' : 'Posición final');
  $('#resTitle').firstChild.textContent = out?.title || r.event.sessionLabel;
  $('#resSub').textContent = out?.sub || `${r.def.nombre} · ${lapsTxt(r.laps)}`;
  $('#resStats').innerHTML = (out?.stats || [
    [fmt(p.phys.bestLap), 'Mejor vuelta'],
    [r.stats.overtakes, 'Adelantamientos'],
    [`${result.player.warnings} · +${fsec(result.player.penaltySec, 1)} s`, 'Avisos · sanción']
  ]).concat(filaTactica(bal)).map(([v, n, hl]) => `<div class="${hl ? 'hl' : ''}"><span>${n}</span><b>${v}</b></div>`).join('');
  $('#again b').textContent = out?.continueLabel || 'Continuar';
  $('#hud').classList.remove('cinematic'); $('#hud').classList.add('done');
  $('#centerMsg').classList.remove('show'); $('#toasts').innerHTML = ''; $('#penBanner').classList.remove('show');
  r.resultsShown = false; r.doneAt = performance.now();
  setTimeout(() => { if (race === r && r.phase === 'done' && !r.resultsShown) { r.resultsShown = true; show('results'); } }, 600);
}

// Resultados de Contrarreloj: tabla de vueltas con validez, delta a la mejor y récord personal propio del modo
function showTimeTrialResults(r) {
  const p = r.player.phys;
  const laps = p.lapTimes.slice(0, r.laps);
  const valid = laps.map((_, i) => r.ttValid[i] !== false);
  const validTimes = laps.filter((_, i) => valid[i]);
  const best = validTimes.length ? Math.min(...validTimes) : Infinity;
  const prevRec = career.ttBest[claveTT(r.def.id, r.category)];
  const rec = isFinite(best) && (!prevRec || best < prevRec);
  $('#resTable thead').innerHTML = '<tr><th>Vuelta</th><th>Tiempo</th><th>Δ mejor</th><th>Estado</th></tr>';
  $('#resTable tbody').innerHTML = laps.map((t, i) => {
    const isBest = valid[i] && t === best;
    return `<tr class="${isBest ? 'me' : ''}" style="animation-delay:${i * 45}ms"><td class="ps">${i + 1}</td><td class="t">${fmt(t)}</td><td class="t">${isBest ? '—' : valid[i] && isFinite(best) ? '+' + fsec(t - best, 3) : '—'}</td><td class="pen ${valid[i] ? '' : 'on'}">${valid[i] ? (isBest ? 'Mejor vuelta' : 'Válida') : 'Invalidada'}</td></tr>`;
  }).join('') || '<tr><td colspan="4">Sin vueltas completadas</td></tr>';
  $('#resPos').textContent = isFinite(best) ? fmt(best) : '—';
  $('#resPos').parentElement.classList.toggle('podium', rec);
  $('#resPosTxt').textContent = rec ? 'Nuevo récord personal' : isFinite(best) ? 'Mejor vuelta válida' : 'Ninguna vuelta válida';
  $('#resTitle').firstChild.textContent = 'Contrarreloj';
  $('#resSub').textContent = `${r.def.nombre} · ${lapsTxt(r.laps)}${prevRec ? ' · récord previo ' + fmt(prevRec) : ''}`;
  $('#again b').textContent = 'Reintentar';
  const nInvalid = valid.filter(v => !v).length;
  $('#resStats').innerHTML = [
    [isFinite(best) ? fmt(best) : '—', rec ? 'Récord personal' : 'Mejor vuelta', rec],
    [prevRec ? fmt(prevRec) : '—', 'Récord anterior'],
    [rec && prevRec ? '−' + fsec(prevRec - best, 3) + ' s' : '—', 'Mejora'],
    [r.stats.top + ' km/h', 'Velocidad punta'],
    [`${laps.length - nInvalid}/${laps.length}`, 'Vueltas válidas']
  ].map(([v, n, hl]) => `<div class="${hl ? 'hl' : ''}"><span>${n}</span><b>${v}</b></div>`).join('');
  if (rec) { career.ttBest[claveTT(r.def.id, r.category)] = best; store.set('career', career); }
  $('#hud').classList.remove('cinematic'); $('#hud').classList.add('done');
  $('#centerMsg').classList.remove('show'); $('#toasts').innerHTML = ''; $('#penBanner').classList.remove('show');
  r.resultsShown = false; r.doneAt = performance.now();
  setTimeout(() => { if (race === r && r.phase === 'done' && !r.resultsShown) { r.resultsShown = true; show('results'); } }, 600);
}

// ---------------- bucle ----------------
const clock = { last: performance.now(), elapsedTime: 0, getDelta() { const n = performance.now(), d = (n - this.last) / 1000; this.last = n; this.elapsedTime += d; return d; } };
let fpsAcc = 0, fpsN = 0, fpsShowAcc = 0, fpsShowN = 0, fpsPeor = 0, cpuT0 = 0, cpuAcc = 0;
const SOLID = new Set(['tracks', 'settings', 'controls', 'loading', 'championship', 'modes', 'online']);
function updateDynRes(dt) {
  if (!settings.dynRes || state.mode !== 'race') return;
  if (!(dt > 0) || dt > .25) return; // descarta pausas largas (cambio de pestaña / segundo plano)
  const sampleDt = Math.min(dt, .05);
  dyn.ema += (sampleDt * 1000 - dyn.ema) * .05;
  dyn.t += sampleDt;
  // ni con la resolución al mínimo llega a 34 cuadros: aligera en el acto y, al terminar, baja un nivel de calidad
  if (settings.autoQ && dyn.scale <= (qProfile().dynMin || .6) + .01) { dyn.lento = dyn.ema > 29 ? (dyn.lento || 0) + sampleDt : Math.max(0, (dyn.lento || 0) - sampleDt * .5); if (dyn.lento > 7 && !dyn.alivio) { dyn.alivio = true; post.final.uniforms.bloomK.value = 0; } }
  if (dyn.t < (post?.direct ? 1.5 : .6)) return;   // sin posprocesado cambiar de tamaño sigue costando: más espaciado
  let ns = dyn.scale;
  const dynMin = (qProfile().dynMin || .6) * (dyn.alivio ? .8 : 1);
  if (dyn.ema > 18.5 && dyn.scale > dynMin) ns = Math.max(dynMin, dyn.scale - (dyn.ema > 22 ? .12 : .06));
  // a 60 Hz un cuadro nunca baja de 16,7 ms: «va sobrado» es ir clavado a ese ritmo
  else if (dyn.ema < 17.3 && dyn.scale < 1 && dyn.t > (dyn.hold || 1.5)) ns = Math.min(1, dyn.scale + .05);
  // cambiar de resolución cuesta un tirón: tras bajar espera un rato antes de volver a probar, y más si al subir no aguantó
  if (ns !== dyn.scale) { if (ns < dyn.scale) dyn.hold = dyn.subio ? Math.min(120, (dyn.espera = (dyn.espera || 12) * 2)) : 12; else dyn.hold = 6; dyn.subio = ns > dyn.scale; dyn.scale = ns; dyn.t = 0; applyPixelRatio(); }
}
// reloj de fotograma: usa la marca de tiempo de la pantalla (no el momento en que arranca el código) y reparte las pequeñas
// irregularidades entre fotogramas; así un cuadro que tarda un poco más no se ve como un tirón
const pace = { last: 0, ema: 1 / 60, debt: 0 };
function frameDt(now, raw) {
  const real = pace.last && now > pace.last ? (now - pace.last) / 1000 : raw; pace.last = now;
  if (!(real < .1)) { pace.debt = 0; return Math.min(real || raw, .1); }
  pace.ema += (real - pace.ema) * .12;
  if (Math.abs(real - pace.ema) > pace.ema * .8) { pace.debt = 0; return real; }     // cambio de ritmo de verdad: se acepta tal cual
  pace.debt += real - pace.ema; const pay = pace.debt * .15; pace.debt -= pay; return Math.max(.001, pace.ema + pay);
}
function frame(now = performance.now()) {
  requestAnimationFrame(frame); cpuT0 = performance.now();
  const rawDt = clock.getDelta();
  if (medidor.activo) return;
  const dt = frameDt(now, rawDt);
  const t = clock.elapsedTime;
  if (state.mode === 'menu') {
    pollMenuPad(dt);
    // el escenario 3D acompaña a todas las pantallas; detrás de listas y formularios se dibuja a menor ritmo (ahorro)
    const rd = post ? shell.shouldRender(dt) : 0;
    if (rd) {
      const live = cineActive(), foto = cineOn && !(bg.k === 'taller' || bg.k === 'escena') ? fotoDe(bg) : null, fija = foto && conFotos(); cineSwitch(live);
      if (bg.k === 'escena' && !escLista) { fondo.ver(EQUIPOS.has(bg.eq) ? 'auto-' + bg.eq : 'menu'); return finFrame(rawDt); }
      if (fija) { if (bg.k !== 'accion') fondo.ver(foto); return finFrame(rawDt); }
      const de3D = bg.k === 'taller' || bg.k === 'escena' || bg.k === 'mesa' || cineFail || !cineOn; if (de3D) showroom.crear();
      if (cineOn && !live && !(de3D && showroom.listo)) { fondo.ver(foto || (fondo.activo ? fondo.foto.replace(/^menu-.*/, 'menu') || 'menu' : 'menu'), de3D); if (!de3D) return finFrame(rawDt); } else fondo.quitar();
      if (live) cine.update(rd); else showroom.update(rd, t);
      const u = post.final.uniforms; u.speed.value = 0; u.boost.value = 0; u.flash.value = 0; u.hit.value = 0;
      if (live) post.setScene(cine.scene, cine.camera); else post.setScene(showroom.scene, showroom.camera);
      post.enfoca(!live && bg.k === 'taller' ? showroom.foco : 0, 2.9, 4.5, 1.6); post.render();
    }
  } else if (state.mode === 'race' && race) {
    fondo.quitar();
    if (!state.paused) pausaVertical();
    if ((!state.paused || race.net) && !window.__freeze) raceUpdate(Math.min(dt, .05));
    if (envLab) envLab.update(camera, t);
    if (state.paused || state.screen === 'results') pollMenuPad(dt);
    if (!(state.paused && SOLID.has(state.screen)) && state.screen !== 'results') { post.setScene(scene, camera); post.render(); }
    if (race && !state.paused && state.screen !== 'results') updateDynRes(rawDt);
  }
  finFrame(rawDt);
}
// medidor de rendimiento (medidor.js): tocar el contador de FPS en carrera. Congela la carrera mientras mide y al cerrar queda en pausa
const medidor = { activo: false, cuadros: [] };
async function abrirMedidor() {
  if (medidor.activo || state.mode !== 'race' || !race || race.net || state.paused || state.screen !== 'hud' || race.phase !== 'race' || !post || post.direct) return;
  const r = race; medidor.activo = true; soltarTodo(); audio.silence(); haptics.silence();
  try {
    const { medir } = await import('./medidor.js'); post.setScene(scene, camera);
    window.__medida = await medir({ renderer, post, scene, race: r, cuadros: medidor.cuadros, seguir: () => race === r && !state.paused, datos: [TRACKS[trackIdx]?.nombre || '', settings.quality, `${r.cars.length} autos`, `${renderer.domElement.width}×${renderer.domElement.height}`, `resolución dinámica ${settings.dynRes ? 'sí' : 'no'}`] });
  } catch (e) { console.error('[medidor]', e); } finally { medidor.activo = false; medidor.cuadros.length = 0; clock.getDelta(); if (race === r && !state.paused) togglePause(); }
}
$('#fps').addEventListener('click', abrirMedidor);
function finFrame(rawDt) {
  if (settings.showFps && state.mode === 'race' && !state.paused) { medidor.cuadros.push(rawDt * 1000); if (medidor.cuadros.length > 300) medidor.cuadros.shift(); }
  fpsAcc += rawDt; fpsN++;
  if (fpsAcc > 1) { window.__fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (settings.showFps) {
    fpsShowAcc += rawDt; fpsShowN++; fpsPeor = Math.max(fpsPeor, rawDt); cpuAcc += performance.now() - cpuT0;
    // ms por cuadro (media y peor del último segundo), lo que tarda el código del juego y la escala de imagen que se está usando
    if (fpsShowAcc > 1) { $('#fps').classList.toggle('toca', state.mode === 'race' && !state.paused && race?.phase === 'race' && !race.net); $('#fps').textContent = `${Math.round(fpsShowN / fpsShowAcc)} FPS · ${(fpsShowAcc / fpsShowN * 1000).toFixed(1)} ms · peor ${Math.round(fpsPeor * 1000)} · código ${(cpuAcc / fpsShowN).toFixed(1)} · ${Math.round(renderer.getPixelRatio() * (post && !post.direct ? post.scale : 1) * 100) / 100}x`; fpsShowAcc = fpsShowN = fpsPeor = cpuAcc = 0; }
  }
}

addEventListener('resize', () => {
  applyPixelRatio();
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (state.screen === 'tracks') renderTrackDetail();
  if (race) relayoutInstrument();
});

// ---------------- arranque ----------------
// con la portada ya en pantalla se va bajando, sin apuro, lo que pide la primera carrera
async function adelantar() {
  if (state.mode !== 'menu') return; if (cineOn && !conFotos()) await cinePrepare();
  for (const f of [() => preloadCars(['F1']), () => preloadWorld(settings.quality), preloadPeople]) { await new Promise(r => (window.requestIdleCallback || setTimeout)(r, { timeout: 1500 })); if (state.mode !== 'menu') return; await f().catch?.(() => {}); }
}
(async function boot() {
  setLoad(.2, 'Preparando el paddock…');
  if (params.has('envlab') || store.get('devEnvLab', false)) { try { envLab = (await import('./envLab/index.js')).createEnvLab({ renderer, camera, params }); } catch (e) { console.error('[envLab]', e); envLab = null; } }
  checkOrientation();
  syncSettings();
  applyHudLevel(settings.hudLevel);
  await nextFrame();
  if (params.get('track')) trackIdx = +params.get('track');
  if (params.get('team')) teamIdx = +params.get('team');
  trackIdx = clamp(trackIdx | 0, 0, TRACKS.length - 1);
  teamIdx = clamp(teamIdx | 0, 0, allTeams().length - 1);
  showroom.setMode(params.get('screen') === 'garage' ? 'garage' : 'menu');
  // autos, taller y circuito se cargan cuando hacen falta: la portada no espera a nada de eso
  setLoad(.7, 'Encendiendo el garaje…');
  await nextFrame();
  scene = showroom.scene;
  rebuildComposer(showroom.scene, showroom.camera, 'menu');
  renderer.toneMappingExposure = 1;
  setLoad(1, 'Listo');
  state.mode = 'menu';
  frame();
  await nextFrame();
  window.__game = {
    sim(sec, step = 1 / 30) { if (!race) return null; for (let i = 0; i < sec / step; i++) raceUpdate(step); return race && { phase: race.phase, time: race.time, lap: race.player.phys.lap, pos: race.player.pos, prog: race.player.phys.progress }; },
    get race() { return race; }, get scene() { return scene; }, get post() { return post; },
    startRace, show, shell, cine, online, settings, camera, renderer, showroom, dyn, showPenBanner, applyHudLevel, garageStore, haptics, get envLab() { return envLab; }
  };
  if (params.get('auto') === 'race') { await startRace(); if (params.has('autopilot')) race.player.ai = new AIDriver(race.player.phys, .97, 0); }
  else if (params.get('screen') || params.has('nointro')) show(params.get('screen') || 'menu');
  else { shell.openTitle(); setTimeout(adelantar, 900); }
})();
