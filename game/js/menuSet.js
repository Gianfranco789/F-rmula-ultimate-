// FORMULA ULTIMATE — Escenario 3D de los menús: garaje nocturno modelado y horneado en Blender (tools/blender/menu_garage.py).
// La luz del local viene horneada (mapas de luz y luz por vértice); el coche, el casco, el trofeo y el relieve reciben
// luz en tiempo real y reflejan el propio garaje (entorno capturado de la escena).
import * as THREE from 'three';
import { getLight } from './textures.js';
import { loadModel, loadTexture } from './assets.js';
import { createRelief, reliefPoints } from './menuRelief.js';
import { TRACKS } from './tracks.js';

export const SPOTS = { desk: [-5.35, .79, -4.15], trophy: [6.1, 1.08, -5.7], table: [5.9, .925, 3.0] };
// encuadres por zona: posición, punto de mira, fov; `m` = versión para móvil apaisado (más abierta)
export const SHOTS = {
  title:    { p: [2.7, .62, 5.4], l: [-.25, .52, .7], f: 34 },
  continue: { p: [4.4, 1.12, 5.6], l: [-.5, .72, .1], f: 34 },
  story:    { p: [-6.05, 1.18, -5.75], l: [-4.25, .94, -3.2], f: 40 },
  champ:    { p: [4.05, 1.42, -3.1], l: [5.75, 1.62, -5.95], f: 42 },
  quali:    { p: [-4.9, 1.72, 3.9], l: [-8.6, 2.0, 1.35], f: 46 },
  quick:    { p: [4.55, 2.2, 4.95], l: [5.8, .9, 2.85], f: 40 },
  garage:   { p: [6.3, .98, -.5], l: [0, .62, .25], f: 34 },
  settings: { p: [5.35, 1.62, .55], l: [8.25, 1.08, -1.65], f: 42 },
  desk:     { p: [-4.0, 1.75, -2.7], l: [-5.5, .8, -4.2], f: 44 },
  wide:     { p: [-6.6, 2.1, 6.6], l: [1.4, 1.1, -2.6], f: 46 }
};

const PATCH_V = `#include <common>
#ifdef FU_VC
attribute vec3 color; varying vec3 vBk;
#endif
varying float vWz, vWy;`;
function bakeMaterial(src, { lm = null, U, k = 1 }) {
  const m = new THREE.MeshStandardMaterial({ color: src.color, roughness: src.roughness, metalness: src.metalness });
  m.userData.shared = true; m.name = src.name;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U.shared); sh.uniforms.uBk = { value: k }; if (lm) sh.uniforms.tLM = { value: lm };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', PATCH_V + (lm ? '\nattribute vec2 uv1; varying vec2 vLm;' : ''))
      .replace('#include <project_vertex>', `#include <project_vertex>\nvWz = (modelMatrix * vec4(transformed, 1.)).z; vWy = (modelMatrix * vec4(transformed, 1.)).y;${lm ? ' vLm = uv1;' : ' vBk = color;'}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uPow; uniform float uAmb, uBk; varying float vWz, vWy; ${lm ? 'uniform sampler2D tLM; varying vec2 vLm;' : 'varying vec3 vBk;'}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 bk = ${lm ? 'texture2D(tLM, vLm).rgb' : 'vBk'}; bk = bk * bk * 4.0 * uBk;${lm ? ' if (vWy > .004) bk *= mix(.5, 1., smoothstep(.0, .2, vWy)) * mix(.86, 1., smoothstep(.1, .8, vWy));      // paredes: junta con el piso sin luz y roce de la parte baja' : ''}
        vec3 w = exp(-pow((vWz - vec3(-5.2, 0., 5.2)) / 3.4, vec3(2.))) + 1e-3; float pw = uAmb + (1. - uAmb) * dot(w, uPow) / (w.x + w.y + w.z);
        bk *= vWz > 9.2 ? 1. : pw;
        reflectedLight.directDiffuse = vec3(0.); reflectedLight.directSpecular = vec3(0.);
        reflectedLight.indirectDiffuse = bk * material.diffuseColor;
        reflectedLight.indirectSpecular *= clamp(dot(bk, vec3(.333)) * 1.15 + .06, 0., 1.);`);
    U.extra?.(sh, m);
  };
  m.defines = { ...(m.defines || {}), ...(lm ? {} : { FU_VC: 1 }) };
  m.customProgramCacheKey = () => 'fu-set-' + (lm ? 'lm' : 'vc') + (m.userData.floor ? '-f' : '');
  return m;
}

// ---------------- monitores (canvas propios) ----------------
const INK = '#ECEAE4', DIM = '#7F868F', BG = '#0c0e11', RED = '#E10A1E', COOL = '#7FA6C4', COND = '"Barlow Condensed","Arial Narrow",sans-serif';
function screens(mat) {
  const S = {};
  const mk = (n, w, h, k) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; (t.userData ||= {}).shared = true; const m = mat[n]; if (!m) return; m.map = t; m.color.setScalar(k); m.needsUpdate = true; S[n] = { cv, c: cv.getContext('2d'), t, w, h, m, k }; };
  mk('screen_main', 1024, 366, 1.15); mk('screen_cal', 640, 380, 1.15);
  for (let i = 0; i < 3; i++) mk('screen_eng' + i, 512, 292, 1.25);
  for (let i = 0; i < 6; i++) mk('screen_t' + i, 512, 295, 1.15);
  return S;
}
const T = (c, s, x, y, px, col = INK, al = 'left', w = 700, it = '') => { c.font = `${it} ${w} ${px}px ${COND}`; c.fillStyle = col; c.textAlign = al; c.fillText(s, x, y); };
const lapF = (t) => `${t / 60 | 0}:${(t % 60).toFixed(3).padStart(6, '0').replace('.', ',')}`;
function plan(c, def, x, y, w, h, t, { col = INK, lw = 4, dots = 0 } = {}) {
  const P = reliefPoints(def); let a = 9, b = -9, d = 9, e = -9; for (const p of P) { a = Math.min(a, p.x); b = Math.max(b, p.x); d = Math.min(d, p.z); e = Math.max(e, p.z); }
  const s = Math.min(w / (b - a), h / (e - d)), X = (p) => x + w / 2 - (p.x - (a + b) / 2) * s, Y = (p) => y + h / 2 - (p.z - (d + e) / 2) * s;
  c.lineJoin = 'round'; c.beginPath(); P.forEach((p, i) => i ? c.lineTo(X(p), Y(p)) : c.moveTo(X(p), Y(p))); c.closePath(); c.strokeStyle = 'rgba(236,234,228,.16)'; c.lineWidth = lw * 3; c.stroke(); c.strokeStyle = col; c.lineWidth = lw; c.stroke();
  for (let i = 0; i < dots; i++) { const p = P[(((t * 9 - i * 9) % P.length) + P.length) % P.length | 0]; c.fillStyle = i ? COOL : RED; c.beginPath(); c.arc(X(p), Y(p), lw * (i ? 1.3 : 2), 0, 7); c.fill(); }
}
const wave = (c, x, y, w, h, t, seed, col, lw = 2.5) => { c.beginPath(); for (let i = 0; i <= 90; i++) { const u = i / 90 * 9 + t * .55 + seed * 7; const v = .5 + .28 * Math.sin(u * 1.7) + .16 * Math.sin(u * 4.1 + seed) + .06 * Math.sin(u * 11); i ? c.lineTo(x + w * i / 90, y + h * (1 - v)) : c.moveTo(x, y + h * (1 - v)); } c.strokeStyle = col; c.lineWidth = lw; c.stroke(); };
function paint(S, n, t, info) {
  const s = S[n]; if (!s) return; const { c, w, h } = s, def = info.def || TRACKS[0]; c.fillStyle = BG; c.fillRect(0, 0, w, h);
  // con una pantalla de interfaz delante, los monitores grandes quedan en reposo: sin textos que se mezclen con los del menú
  const scr = document.body.dataset.screen; if ((n === 'screen_main' && scr !== 'title') || (n === 'screen_cal' && scr !== 'menu')) { c.fillStyle = info.accent || RED; c.fillRect(0, 0, w, h); const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(.6, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,.42)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.1)'; for (const k of [.52, .66]) { c.beginPath(); c.moveTo(w * k, h); c.lineTo(w * (k + .16), 0); c.lineTo(w * (k + .22), 0); c.lineTo(w * (k + .06), h); c.fill(); } s.t.needsUpdate = true; return; }
  if (n === 'screen_main') {
    plan(c, def, 560, 40, 420, 286, t, { lw: 5, dots: 5 }); c.fillStyle = info.accent || RED; c.fillRect(0, 0, 12, h);
    T(c, info.team || '', 44, 78, 34, DIM, 'left', 600); let px = 96; c.font = `italic 800 ${px}px ${COND}`; while (px > 50 && c.measureText(info.track || def.nombre).width > 500) c.font = `italic 800 ${px -= 4}px ${COND}`; T(c, info.track || def.nombre, 42, 172, px, INK, 'left', 800, 'italic');
    T(c, info.sub || def.pais || '', 44, 216, 32, INK, 'left', 500); T(c, info.driver || '', 44, 320, 40, INK, 'left', 700); T(c, info.num ? String(info.num) : '', 500, 320, 40, DIM, 'right', 700);
  } else if (n === 'screen_cal') {
    const cal = info.calendar || TRACKS.slice(0, 7).map((d, i) => ({ n: d.nombre, r: i + 1, next: i === 0 })), at = Math.max(0, cal.findIndex(x => x.next)), v0 = Math.max(0, Math.min(at - 1, cal.length - 6));
    T(c, info.champTitle || 'Calendario', 34, 56, 40, INK, 'left', 800, 'italic');
    cal.slice(v0, v0 + 6).forEach((x, i) => { const y = 106 + i * 47; if (x.next) { c.fillStyle = RED; c.fillRect(0, y - 31, w, 44); } T(c, String(x.r), 62, y, 30, x.next ? INK : DIM, 'right', 600); T(c, x.n, 86, y, 34, x.done ? DIM : INK, 'left', x.next ? 700 : 500); if (x.res) T(c, x.res, w - 34, y, 30, x.next ? INK : DIM, 'right', 600); });
  } else if (n.startsWith('screen_t')) {
    const i = +n.at(-1); 
    if (i === 0 || i === 3) { const L = info.board || []; const o = i ? 8 : 0; for (let k = 0; k < 8; k++) { const e = L[k + o]; if (!e) break; const y = 34 + k * 33.5; T(c, String(k + 1 + o), 46, y, 27, k + o === 0 ? INK : DIM, 'right'); c.fillStyle = e.col; c.fillRect(58, y - 20, 6, 24); T(c, e.a, 76, y, 28); const g = e.g + Math.sin(t * .7 + k * 2) * .02; T(c, k + o ? '+' + g.toFixed(3).replace('.', ',') : lapF(info.ref || 81.2), w - 26, y, 27, k + o ? INK : COOL, 'right', 600); } }
    else if (i === 1) { const cyc = (info.ref || 81.2), tt = (t * 1) % cyc; T(c, lapF(tt), w / 2, 138, 106, INK, 'center', 800); const sc = tt / cyc * 3; for (let k = 0; k < 3; k++) { c.fillStyle = sc > k + 1 ? (k === 1 ? '#8E6CC4' : '#4F9C63') : '#23272d'; c.fillRect(40 + k * 146, 190, 138, 14); if (sc > k && sc < k + 1) { c.fillStyle = INK; c.fillRect(40 + k * 146, 190, 138 * (sc - k), 14); } T(c, 'S' + (k + 1), 40 + k * 146, 240, 26, DIM); } }
    else if (i === 2) plan(c, def, 40, 28, w - 80, h - 56, t, { lw: 5, dots: 9 });
    else if (i === 4) { [INK, RED, COOL].forEach((q, k) => wave(c, 20, 14 + k * 92, w - 40, 84, t, k, q, 3)); }
    else { wave(c, 20, 20, w - 40, 120, t, 4, COOL, 3); for (let k = 0; k < 24; k++) { const v = .35 + .5 * Math.abs(Math.sin(k * .7 + t * .9)); c.fillStyle = k % 6 ? '#3a4149' : RED; c.fillRect(24 + k * 19.6, h - 20 - 100 * v, 12, 100 * v); } }
  } else {
    const i = +n.at(-1);
    if (i === 1) { T(c, 'Reglaje', 26, 46, 36, INK, 'left', 800, 'italic'); (info.setup || [['Calidad', .7], ['Dirección', .55], ['Volumen', .8], ['Asistencias', .6]]).forEach(([a, v], k) => { const y = 96 + k * 50; T(c, a, 26, y, 27, DIM, 'left', 600); c.fillStyle = '#262a30'; c.fillRect(210, y - 14, 270, 8); c.fillStyle = INK; c.fillRect(210, y - 14, 270 * v, 8); c.fillStyle = RED; c.fillRect(206 + 270 * v, y - 22, 6, 24); }); }
    else if (i === 0) { c.strokeStyle = '#2a2f36'; c.lineWidth = 1; for (let k = 1; k < 6; k++) { c.beginPath(); c.moveTo(0, k * 49); c.lineTo(w, k * 49); c.stroke(); } wave(c, 0, 20, w, 120, t, 1, INK, 3); wave(c, 0, 140, w, 120, t, 2, RED, 3); }
    else { [['DI', 96], ['DD', 98], ['TI', 104], ['TD', 102]].forEach(([a, b], k) => { const x = 60 + (k % 2) * 230, y = 34 + (k / 2 | 0) * 128; c.fillStyle = k > 1 ? '#6d2a2c' : '#2f4a3a'; c.fillRect(x, y, 60, 104); T(c, `${b + Math.round(Math.sin(t + k) * 2)}°`, x + 78, y + 66, 46, INK, 'left', 700); T(c, a, x + 78, y + 100, 24, DIM, 'left', 600); }); }
  }
  s.t.needsUpdate = true;
}

// ---------------- casco del piloto: decoración pintada con los colores del equipo sobre UV (azimut, elevación) ----------------
function helmetTexture(c1, c2, c3, num) {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), im = c.createImageData(W, H), rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const A = rgb('#ecebe7'), B = rgb(c2), D = rgb('#15171b'), E = rgb(c1), E0 = -.98, ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  for (let j = 0; j < H; j++) { const e = E0 + (Math.PI / 2 - E0) * (j + .5) / H; for (let i = 0; i < W; i++) {
    const a = -Math.PI + 2 * Math.PI * (i + .5) / W, x = Math.abs(Math.sin(a)) * Math.cos(e), up = ss(.40, .43, e); let q = A; const mix = (p, k) => { q = q.map((v, n) => v + (p[n] - v) * k); };
    const sw = e - .34 * Math.cos(a) + .10 * Math.sin(Math.abs(a) * 2); mix(E, ss(-.52, -.50, sw) * (1 - ss(-.24, -.22, sw)) * ss(1.0, 1.05, Math.abs(a))); mix(B, ss(-.22, -.20, sw) * (1 - ss(-.13, -.11, sw)) * ss(1.0, 1.05, Math.abs(a)));
    mix(D, up * (1 - ss(.395, .41, x))); mix(B, up * (1 - ss(.325, .34, x))); mix(D, 1 - ss(-.62, -.60, e + .22 * Math.cos(a)));
    const o = ((H - 1 - j) * W + i) * 4; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255; } }
  c.putImageData(im, 0, 0);
  for (const x of [W * .5 - W * .27, W * .5 + W * .27]) { c.font = `italic 800 88px ${COND}`; c.textAlign = 'center'; c.fillStyle = '#15171b'; c.fillText(String(num), x, H * .44); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t;
}

export async function loadMenuSet({ renderer, refl }) {
  const [set, lm, flm, props] = await Promise.all([loadModel('menu_garage'), loadTexture('menu_garage_lm.webp', { srgb: false }), loadTexture('menu_garage_floor_lm.webp', { srgb: false }), loadModel('menu_trophy')]);
  if (!set || !lm || !flm) return null;
  for (const t of [lm, flm]) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; }
  const root = new THREE.Group(); root.name = 'menuSet'; root.visible = false; root.add(set.scene);
  const U = { shared: { uPow: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: .02 } } };
  const mats = {}, lamps = [], scr = {}; let accentMats = [], floor = null;
  set.scene.traverse(o => {
    if (!o.isMesh) return; const grp = o.name.split('_')[0], mn = o.name.slice(grp.length + 1); /* por nombre de malla: el optimizador fusiona materiales iguales */ o.frustumCulled = true; o.matrixAutoUpdate = false; o.updateMatrix();
    const emis = { soft: ['#fffaf2', 2.6], led: ['#fff3e4', 3.2], ledstrip: ['#fff0dc', 2.2], flood: ['#dbe7ff', 7], lampw: ['#ffcf96', 5], dots: ['#ffe2b8', 1.1] }[mn];
    if (emis || mn.startsWith('screen_') || mn === 'paper') {
      const m = mats['e_' + mn] ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(emis ? emis[0] : '#ffffff').multiplyScalar(emis ? emis[1] : mn === 'paper' ? .8 : 1) }); m.userData.shared = true;
      if (mn === 'led' || mn === 'ledstrip' || mn === 'soft') { m.onBeforeCompile = (sh) => { sh.uniforms.uPow = U.shared.uPow; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWz;').replace('#include <project_vertex>', '#include <project_vertex>\nvWz = (modelMatrix * vec4(transformed, 1.)).z;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPow; varying float vWz;').replace('#include <opaque_fragment>', 'float pr = vWz < -2.6 ? uPow.x : vWz < 2.6 ? uPow.y : uPow.z; outgoingLight *= .012 + pr;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'fu-led'; }
      if (mn.startsWith('screen_') || mn === 'paper') scr[mn] = m; o.material = m; return;
    }
    const isF = grp === 'floor' && mn === 'floor', useLm = isF || (grp === 'arch' && o.geometry.attributes.uv1), key = (isF ? 'F' : useLm ? 'L' : grp === 'ext' ? 'X' : 'V') + mn;
    if (!mats[key]) { const m = mats[key] = bakeMaterial(o.material, { lm: isF ? flm : useLm ? lm : null, U, k: grp === 'ext' ? 3.2 : isF ? .74 : 1.2 }); if (isF) { floor = m; m.userData.floor = true; } if (mn === 'accent') accentMats.push(m); }
    o.material = mats[key]; if (isF) root.userData.floor = o; if (grp === 'ext') o.userData.ext = true;
  });
  floor.roughness = .3; floor.envMapIntensity = .5;
  { const base = floor.onBeforeCompile; floor.onBeforeCompile = (sh) => { base(sh); sh.uniforms.tRefl = refl.tex; sh.uniforms.uReflVP = refl.vp; sh.uniforms.uReflK = refl.k;
    // apoyo de los objetos: la sombra horneada es muy fina y la luz del piso se la comía; se ensancha comparando el mapa con su propia versión borrosa
    sh.fragmentShader = sh.fragmentShader.replace('bk = bk * bk * 4.0 * uBk;', 'float aoC = dot(textureLod(tLM, vLm, 4.).rgb, vec3(.333)) / max(.02, dot(textureLod(tLM, vLm, 6.2).rgb, vec3(.333))); bk = bk * bk * 4.0 * uBk * clamp(pow(aoC, 2.6), .2, 1.);');
    sh.vertexShader = sh.vertexShader.replace('varying float vWz, vWy;', 'varying float vWz, vWy; varying vec3 vWp;').replace('vWz = (', 'vWp = (modelMatrix * vec4(transformed, 1.)).xyz; vWz = (');
    // pulido desigual, reflejo plano con desenfoque creciente y Fresnel
    sh.fragmentShader = sh.fragmentShader.replace('varying float vWz, vWy;', `varying float vWz, vWy; varying vec3 vWp; uniform sampler2D tRefl; uniform mat4 uReflVP; uniform float uReflK;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nfloat pol = vn(vWp.xz * .9) * .6 + vn(vWp.xz * 3.7) * .3 + vn(vWp.xz * 17.) * .1; roughnessFactor = mix(.2, .44, pol);
        vec2 jt = abs(fract(vWp.xz / 3.4 + .5) - .5) * 3.4; float jl = 1. - smoothstep(.004, .012, min(jt.x, jt.y)); diffuseColor.rgb *= (.86 + .24 * pol) * (1. - .55 * jl); roughnessFactor += jl * .4;
        // uso: huellas de goma por donde entra el auto, manchas secas que apagan el brillo
        float hu = vn(vec2(vWp.x * 9., vWp.z * .8)), ro = (smoothstep(.2, .1, abs(abs(vWp.x) - .78)) * .7 + .12) * smoothstep(.35, .8, hu), ma = smoothstep(.62, .8, vn(vWp.xz * 1.7 + 11.));
        diffuseColor.rgb *= (1. - .2 * ro) * (1. - .09 * ma); roughnessFactor += .12 * ro + .14 * ma;`)
      .replace('#include <opaque_fragment>', `if (uReflK > 0.) { vec4 rc = uReflVP * vec4(vWp, 1.); vec2 ruv = rc.xy / rc.w * .5 + .5; float lod = .6 + roughnessFactor * 7.; vec2 d = vec2(.0016 + roughnessFactor * .006, 0.);
          vec3 rf = (textureLod(tRefl, ruv, lod).rgb * 2. + textureLod(tRefl, ruv + d.xy, lod).rgb + textureLod(tRefl, ruv - d.xy, lod).rgb + textureLod(tRefl, ruv + d.yx * 2., lod).rgb + textureLod(tRefl, ruv - d.yx * 2., lod).rgb) / 6.;
          float fr = .045 + .95 * pow(1. - clamp(normalize(cameraPosition - vWp).y, 0., 1.), 4.6); float ed = smoothstep(0., .03, ruv.x) * smoothstep(1., .97, ruv.x) * smoothstep(0., .03, ruv.y) * smoothstep(1., .97, ruv.y);
          outgoingLight = outgoingLight - totalSpecular * ed * .85 + rf * uReflK * fr * ed * (1. - roughnessFactor * .5) * clamp(aoC * aoC, .25, 1.); }\n#include <opaque_fragment>`); }; }
  // --- atrezo dinámico
  const dyn = new THREE.Group(); root.add(dyn); let helmet = null, trophy = null, hShell = null, hTex = null;
  if (props) {
    props.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.name === 'h_shell') hShell = o.material; if (o.material.name === 'h_visor') { o.material.envMapIntensity = 1.3; } } });
    helmet = props.nodes.helmet; trophy = props.nodes.trophy;
    if (trophy) { dyn.add(trophy); trophy.position.set(...SPOTS.trophy); trophy.scale.setScalar(1.12); }
    if (helmet) { dyn.add(helmet); helmet.position.set(SPOTS.desk[0] + .52, SPOTS.desk[1] + .235, SPOTS.desk[2] - .05); helmet.rotation.y = Math.PI + .28; }
  }
  const relief = createRelief(); relief.group.position.set(...SPOTS.table); dyn.add(relief.group);
  // --- luz en tiempo real (solo coche y atrezo: el escenario ignora las luces directas)
  const L = new THREE.Group(); root.add(L);
  const key = new THREE.SpotLight('#fff1e2', 210, 14, .72, .9, 2); key.position.set(1.9, 5.2, 3.0); key.target.position.set(0, .2, .2); key.shadow.bias = -.0003; key.shadow.normalBias = .012; key.shadow.radius = 4; key.shadow.camera.near = 2; key.shadow.camera.far = 10;
  const rim = new THREE.DirectionalLight('#cfe0ff', 1.15); rim.position.set(-3, 3.2, 9); const back = new THREE.DirectionalLight('#ffe9d2', .7); back.position.set(4, 3, -8);
  const hemi = new THREE.HemisphereLight('#cfd6de', '#2a2724', .3); const lampL = new THREE.PointLight('#ffc48a', 1.6, 4, 2); lampL.position.set(SPOTS.desk[0] - .62, 1.2, SPOTS.desk[2] - .2);
  L.add(key, key.target, rim, back, hemi, lampL);
  // --- entorno capturado del propio garaje
  const pm = new THREE.PMREMGenerator(renderer); let envRT = null;
  // refuerzo lateral que solo existe para el mapa de entorno: las cajas de luz del techo son geometría del garaje y se
  // capturan con su intensidad real (HDR); estas tiras dan el filo de luz de los flancos y la zaga.
  const soft = new THREE.Group(), sg = new THREE.PlaneGeometry(1, 1);
  const box = (w, h, x, y, z, k, col, at = [0, .5, z]) => { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false })); m.scale.set(w, h, 1); m.position.set(x, y, z); m.up.set(0, 0, 1); m.lookAt(...at); soft.add(m); return m; };
  box(.55, 6.4, 5.6, 1.75, .4, 6, '#ffeeda'); box(.2, 6.8, -5.8, 1.45, 0, 7.5, '#cfe0ff'); box(.26, 5.2, 0, 2.7, -6.2, 9, '#dbe8ff', [0, .6, 0]).rotateZ(Math.PI / 2);
  function captureEnv(scene, hide = []) {
    const cubeRT = new THREE.WebGLCubeRenderTarget(getLight() ? 256 : 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(.05, 80, cubeRT); cc.position.set(0, 1.25, .3);
    const vis = hide.map(o => o.visible), dv = dyn.visible, rk = refl.k.value, tm = renderer.toneMapping; hide.forEach(o => { o.visible = false; }); dyn.visible = false; refl.k.value = 0; renderer.toneMapping = THREE.NoToneMapping; const pv = root.visible; root.visible = true; const pe = scene.environment; scene.environment = null; scene.add(soft); const sm = mats.e_soft; sm?.color.multiplyScalar(4.2);
    cc.update(renderer, scene); scene.remove(soft); sm?.color.multiplyScalar(1 / 4.2); const old = envRT; envRT = pm.fromCubemap(cubeRT.texture); old?.dispose(); cubeRT.dispose(); pm.dispose(); scene.environment = pe; root.visible = pv; refl.k.value = rk; dyn.visible = dv; hide.forEach((o, i) => { o.visible = vis[i]; }); renderer.toneMapping = tm; return envRT.texture;
  }
  // --- monitores
  const S = screens(scr); let info = { def: TRACKS[0] }, t = 0, tick = 0, slow = 0, pow = 1, powT = 1;
  const zoneScreens = { quali: ['screen_t0', 'screen_t1', 'screen_t2', 'screen_t3', 'screen_t4', 'screen_t5'], settings: ['screen_eng0', 'screen_eng1', 'screen_eng2'], champ: ['screen_cal'], continue: ['screen_main'], title: ['screen_main'], garage: ['screen_main'], quick: ['screen_main'], story: ['screen_main'], wide: ['screen_main', 'screen_t2'] };
  function paper(c0) { const m = scr.paper; if (!m) return; const cv = document.createElement('canvas'); cv.width = 432; cv.height = 612; const c = cv.getContext('2d'); c.fillStyle = '#f0ede5'; c.fillRect(0, 0, 432, 612); c.fillStyle = c0 || RED; c.fillRect(0, 0, 432, 14); T(c, 'Contrato de piloto', 36, 82, 44, '#16181b', 'left', 800, 'italic'); T(c, info.team || '', 36, 124, 28, '#555a60', 'left', 600); T(c, info.driver || '', 36, 172, 32, '#16181b'); c.fillStyle = '#b9b6ae'; for (let i = 0; i < 17; i++) c.fillRect(36, 210 + i * 18, i % 5 === 4 ? 190 : 330 + (i * 37 % 34), 5); c.fillStyle = '#16181b'; c.fillRect(36, 566, 150, 2); c.strokeStyle = '#1c3f77'; c.lineWidth = 3; c.beginPath(); c.moveTo(44, 556); c.bezierCurveTo(70, 500, 84, 590, 104, 540); c.bezierCurveTo(120, 510, 130, 580, 178, 536); c.stroke(); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.flipY = false; tx.anisotropy = 8; tx.center.set(.5, .5); tx.rotation = Math.PI; m.map?.dispose(); m.map = tx; m.needsUpdate = true; }
  const all = Object.keys(S); let idx = 0, lastScr = '';
  return {
    root, dyn, key, relief, captureEnv, floor: root.userData.floor,
    get env() { return envRT?.texture || null; },
    setInfo(n) { info = { ...info, ...n }; if (n.def) relief.build(n.def); for (const k of all) paint(S, k, t, info); if (n.driver || n.team) paper(info.accent); },
    setTeam({ c1, c2, c3, num }) { for (const m of accentMats) m.color.set(c2).multiplyScalar(.8); if (hShell) { hTex?.dispose(); hTex = helmetTexture(c1, c2, c3, num); hShell.color.set('#fff'); hShell.map = hTex; hShell.needsUpdate = true; } },
    lightsOff() { pow = powT = 0; U.shared.uPow.value.set(0, 0, 0); }, lightsOn(fast) { powT = 1; if (fast) pow = 1; }, get power() { return pow; },
    update(dt, zone, q) {
      const sn = document.body.dataset.screen; if (sn !== lastScr) { lastScr = sn; paint(S, 'screen_main', t, info); paint(S, 'screen_cal', t, info); }
      t += dt; if (pow < powT) pow = Math.min(powT, pow + dt / 2.6);
      // encendido por filas, del fondo hacia la puerta, con parpadeo de arranque
      const row = (k) => { const x = Math.min(1, Math.max(0, pow * 3.1 - k)); return x <= 0 ? 0 : x < .35 ? (Math.sin(x * 61 + k * 9) > .1 ? .65 : .08) : Math.min(1, .55 + (x - .35) * .8); }, u = U.shared.uPow.value; u.set(row(0), row(1), row(2)); const av = (u.x + u.y * 1.5 + u.z) / 3.5;
      key.intensity = 210 * u.y; back.intensity = .2 + 1.5 * u.x; hemi.intensity = .03 + .13 * av; rim.intensity = 1.5 + (1 - av) * .6; this.envK = .16 + .84 * av;
      relief.update(dt, zone === 'quick'); if (trophy) trophy.rotation.y += dt * (zone === 'champ' ? .32 : .1);
      tick += dt; if (tick > (q === 'baja' ? .5 : .08)) { tick = 0; const z = zoneScreens[zone] || ['screen_main']; paint(S, z[idx++ % z.length], t, info); }
      slow += dt; if (slow > 1.5 && q !== 'baja') { slow = 0; paint(S, all[(idx * 7) % all.length], t, info); }
    }
  };
}
