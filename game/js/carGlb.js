// FORMULA ULTIMATE — Monoplazas modelados en Blender (assets/car_f1.glb y car_f2.glb; fuentes en tools/blender/car_*.py).
//
// · "Kit" por categoría: el GLB trae los nodos <lod>__<parte>__<material>. Aquí se funden por material (mismas llamadas de
//   dibujo que el coche procedural) dejando cada parte (carrocería, medio alerón izq./der., alerón trasero) en un tramo
//   contiguo de índices: con daños se separan en mallas que comparten los mismos buffers, sin copiar geometría.
// · Librea: atlas V2 con una región por zona (costado izq., costado der., planta, alas, placas, casco, muestras). Cada región
//   tiene su propia transformación metros→píxel vista de frente, así que el texto siempre sale derecho y sin espejo.
// · Ruedas: neumático + llanta en una instancia que gira y freno/pinza en otra que no gira. El desgaste (graining, ampollas)
//   viaja por instancia en instanceColor y sólo tiñe la banda de rodadura.
import { conLuz } from './luzHorneada.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel, getModel } from './assets.js';
import * as T from './textures.js';
import { LOGOS } from './logos.js';
import { LAMINAS, EMBLEMAS } from './sponsors.js';
import { formaDe, glslAero, GLSL_NORMAL, marcarFlaps, AERO_PISTA, AERO_GARAJE } from './aeroCircuito.js';

const FILE = { F1: 'car_f1', F2: 'car_f2' };
export const R_WHEEL = .36;
// vías, anchos de neumático y ejes (car_parts.py: xf, xr, wf, wr, zf, zr). F1: z = ±1,8 · F2: batalla real de 3,135 m, con el largo centrado en 0
const AXLES = { F1: { xf: .81, xr: .7625, wf: .28, wr: .375, zf: 1.8, zr: -1.8 }, F2: { xf: .7975, xr: .755, wf: .305, wr: .39, zf: 1.26, zr: -1.875 } };
// orden de fusión: piloto y volante delante, alerones detrás → cualquier combinación visible es un único tramo del índice
const PARTS = ['drv', 'stw', 'body', 'susp', 'fwl', 'fwr', 'rw'];
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const share = o => { (o.userData ||= {}).shared = true; return o; };

// el nivel 'hero' (Garaje) viene en un archivo aparte: las carreras no lo bajan
export const preloadGlb = (cats = ['F1', 'F2'], hero = false) => Promise.all(cats.flatMap(c => hero ? [loadModel(FILE[c]), loadModel(FILE[c] + '_hero')] : [loadModel(FILE[c])]));
export const glbReady = (cat, hero = false) => !!getModel(FILE[cat]) && (!hero || !!getModel(FILE[cat] + '_hero'));

// ======================================================================================
// KIT DE GEOMETRÍA
// ======================================================================================
const KITS = {};
function bakeGeo(mesh, rueda = false) {   // descuantiza a un formato común para poder fundir
  const src = mesh.geometry, g = new THREE.BufferGeometry(), p = src.attributes.position, n = src.attributes.normal, u = src.attributes.uv, c = src.attributes.color, N = p.count;
  const pos = new Float32Array(N * 3), nor = new Int16Array(N * 4), uv = new Float32Array(N * 2), col = new Uint8Array(N * 4);
  const v = V(0, 0, 0), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < N; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor[i * 4] = v.x * 32767; nor[i * 4 + 1] = v.y * 32767; nor[i * 4 + 2] = v.z * 32767;
    if (u) { uv[i * 2] = u.getX(i); uv[i * 2 + 1] = u.getY(i); }
    const a = c ? c.getX(i) : 1; col[i * 4] = a * 255; col[i * 4 + 1] = col[i * 4 + 2] = rueda === true ? a * 255 : 255; col[i * 4 + 3] = 255;     // r = AO; g y b = brazo de los flaps (255 = pieza fija)
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array), 1));
  return g;
}
// menos de 65 536 vértices: índice de 16 bits (la mitad de memoria)
const indice16 = g => { if (g.attributes.position.count < 65536) g.setIndex(new THREE.BufferAttribute(Uint16Array.from(g.index.array), 1)); return g; };
function meshesOf(node) { const l = []; node?.traverse(o => { if (o.isMesh) l.push(o); }); return l; }

export function glbKit(category) {
  const cat = category === 'F2' ? 'F2' : 'F1';
  if (cat in KITS) return KITS[cat];
  const m = getModel(FILE[cat]);
  if (!m) return null;             // aún no cargado: no se memoriza
  try { KITS[cat] = makeKit(m, cat); } catch (e) { console.warn('[coche]', cat, e); KITS[cat] = null; }
  return KITS[cat];
}
function makeKit(m, cat) {
  const kit = { cat, axles: AXLES[cat], lods: {}, wheels: {}, tris: {} };
  const base = m; let names;
  const de = lod => { m = lod === 'hero' ? getModel(FILE[cat] + '_hero') || base : base; names = Object.keys(m.nodes); };
  const level = lod => {
    de(lod);
    const out = {}; let tris = 0;
    for (const mat of ['paint', 'carbon', 'trim', 'light', 'exhaust']) {
      const list = [], ranges = {}; let at = 0;
      for (const part of PARTS) {
        const gs = names.filter(n => n === `${lod}__${part}__${mat}`).flatMap(n => meshesOf(m.nodes[n])).map(g => bakeGeo(g));
        if (!gs.length) continue;
        if (lod !== 'far' && (part === 'rw' || part[0] === 'f') && (mat === 'paint' || mat === 'carbon')) for (const g of gs) marcarFlaps(g, cat, part);
        const n = gs.reduce((a, g) => a + g.index.count, 0); ranges[part] = [at, n]; at += n; list.push(...gs);
      }
      if (!list.length) continue;
      const g = indice16(mergeGeometries(list)); g.computeBoundingSphere(); share(g);
      out[mat] = { geo: g, ranges, views: {} }; tris += at / 3;
    }
    kit.tris[lod] = tris;
    // brazos de suspensión: el alfa del color guarda cuánto acompaña cada vértice a su rueda (255 = nada, 0 = todo)
    for (const k of ['carbon', 'trim']) { const e = out[k], q = e?.ranges.susp; if (!q) continue; const A = e.geo.attributes, ix = e.geo.index.array; for (let i = q[0]; i < q[0] + q[1]; i++) { const v = ix[i], z = A.position.getZ(v), hub = (z > 0 ? kit.axles.xf - kit.axles.wf / 2 : kit.axles.xr - kit.axles.wr / 2) - .012; A.color.array[v * 4 + 3] = 255 * (1 - cl((Math.abs(A.position.getX(v)) - .13) / (hub - .13))); } }
    return out;
  };
  for (const lod of ['hi', 'mid', 'far']) kit.lods[lod] = level(lod);
  if (!kit.lods.hi.paint || !kit.lods.far.paint) throw new Error('GLB incompleto');
  kit.level = lod => kit.lods[lod] || (kit.lods[lod] = level(lod));   // 'hero' sólo se funde si el menú lo pide
  kit.wheel = lod => {
    if (kit.wheels[lod]) return kit.wheels[lod];
    const r = {}; de(lod);
    for (const k of ['spin', 'fix']) { const gs = names.filter(n => n === `wheel_${lod}__${k}`).flatMap(n => meshesOf(m.nodes[n])).map(g => bakeGeo(g, true)); if (gs.length) { r[k] = share(indice16(mergeGeometries(gs))); r[k].computeBoundingSphere(); } }
    return (kit.wheels[lod] = r);
  };
  kit.height = heightMap(kit.lods.mid.paint);
  return kit;
}
// malla que dibuja sólo una parte compartiendo buffers con la fundida
const partView = (entry, part) => rangeView(entry, part, ...entry.ranges[part]);
function rangeView(entry, key, s, n) {
  if (entry.views[key]) return entry.views[key];
  const g = new THREE.BufferGeometry(); g.setIndex(entry.geo.index);
  for (const k in entry.geo.attributes) g.setAttribute(k, entry.geo.attributes[k]);
  g.setDrawRange(s, n);
  g.boundingSphere = entry.geo.boundingSphere.clone(); g.boundingBox = new THREE.Box3(V(-1.1, 0, -3), V(1.1, 1.2, 3));
  return (entry.views[key] = share(g));
}

// ======================================================================================
// LIBREA — atlas V2 (constantes gemelas de tools/blender/car_parts.py)
// ======================================================================================
const ZF = 2.95, ZR = -2.75, ZL = 5.7;
const HX = 76, HZ = 286;                       // mapa de alturas (2 cm) visto desde arriba
function heightMap(entry) {
  const h = new Float32Array(HX * HZ).fill(-1), g = entry.geo, p = g.attributes.position, uv = g.attributes.uv, ix = g.index.array, [s, n] = entry.ranges.body;
  for (let i = s; i < s + n; i += 3) {
    const a = ix[i], b = ix[i + 1], c = ix[i + 2]; if (uv.getY(a) > .7) continue;       // muestras, halo, casco…
    const ax = (p.getX(a) + .75) / 1.5 * HX, az = (ZF - p.getZ(a)) / ZL * HZ, bx = (p.getX(b) + .75) / 1.5 * HX, bz = (ZF - p.getZ(b)) / ZL * HZ, cx = (p.getX(c) + .75) / 1.5 * HX, cz = (ZF - p.getZ(c)) / ZL * HZ;
    const D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(D) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(HX - 1, Math.ceil(Math.max(ax, bx, cx))), z0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), z1 = Math.min(HZ - 1, Math.ceil(Math.max(az, bz, cz)));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / D, w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / D, w2 = 1 - w0 - w1;
      if (w0 < -.06 || w1 < -.06 || w2 < -.06) continue;
      const y = w0 * p.getY(a) + w1 * p.getY(b) + w2 * p.getY(c); if (y > h[z * HX + x]) h[z * HX + x] = y;
    }
  }
  // huecos: se prolonga hacia fuera la última altura válida y se suaviza, para que el dibujo no forme escalones
  for (let z = 0; z < HZ; z++) { const o = z * HX; let c = HX >> 1; if (h[o + c] < 0) { let d = 1; while (d < c && h[o + c - d] < 0 && h[o + c + d] < 0) d++; h[o + c] = d < c ? Math.max(h[o + c - d], h[o + c + d]) : .25; } for (let x = c + 1; x < HX; x++) if (h[o + x] < 0) h[o + x] = h[o + x - 1]; for (let x = c - 1; x >= 0; x--) if (h[o + x] < 0) h[o + x] = h[o + x + 1]; }
  for (let it = 0; it < 3; it++) { const c = h.slice(); for (let z = 1; z < HZ - 1; z++) for (let x = 1; x < HX - 1; x++) { const i = z * HX + x; h[i] = (c[i] * 2 + c[i - 1] + c[i + 1] + c[i - HX] + c[i + HX]) / 6; } }
  // cresta del lomo por z (para franjas que siguen la espina)
  const ridge = new Float32Array(HZ);
  for (let z = 0; z < HZ; z++) { let m = -1; for (let x = 0; x < HX; x++) m = Math.max(m, h[z * HX + x]); ridge[z] = m < 0 ? .2 : m; }
  for (let it = 0; it < 4; it++) { const c = ridge.slice(); for (let z = 2; z < HZ - 2; z++) ridge[z] = (c[z - 2] + c[z - 1] + c[z] + c[z + 1] + c[z + 2]) / 5; }
  return { h, ridge };
}
const hAt = (H, z, x) => {
  const a = Math.min(HZ - 1.01, Math.max(0, (ZF - z) / ZL * HZ - .5)), b = Math.min(HX - 1.01, Math.max(0, (x + .75) / 1.5 * HX - .5)), i = a | 0, j = b | 0, f = a - i, g = b - j, o = i * HX + j, h = H.h;
  return (h[o] * (1 - g) + h[o + 1] * g) * (1 - f) + (h[o + HX] * (1 - g) + h[o + HX + 1] * g) * f;
};
const rAt = (H, z) => { const a = Math.min(HZ - 1.01, Math.max(0, (ZF - z) / ZL * HZ - .5)), i = a | 0; return H.ridge[i] + (H.ridge[i + 1] - H.ridge[i]) * (a - i); };

const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lum = c => (c[0] * .299 + c[1] * .587 + c[2] * .114) / 255;
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const CARBON = [21, 22, 25], INK = [16, 17, 20], PAPER = [244, 243, 239];
const INK_CSS = css(INK), PAPER_CSS = css(PAPER);

/* Diseños. Cada uno recibe el punto 3D (z adelante, y altura, ax = |x|, dr = profundidad bajo la cresta, top = vista en planta)
   y pinta capas con bordes suavizados; el mismo punto da el mismo color en costado y planta, así que las formas cruzan la
   arista sin saltos. style: 0 clásico/diagonal · 1 bloque · 2 franja · 3 chevrón · 4 bicolor */
function designer(st, H, aa) {
  const { A, B, C, style, off } = st, o = [0, 0, 0], q = { z: 0, y: 0, ax: 0, top: false, sd: 1 };
  const P = off && { A, B, C, K: CARBON, D: off.D ? [1, 3, 5].map(i => parseInt(off.D.slice(i, i + 2), 16)) : C };
  const lay = (c, d) => { const m = cl(.5 + d / aa); if (m > 0) { o[0] += (c[0] - o[0]) * m; o[1] += (c[1] - o[1]) * m; o[2] += (c[2] - o[2]) * m; } };
  const dots = (c, z, y, d, range, cell) => {        // trama de puntos que deshace el borde del color
    if (d > 0 || d < -range || aa > cell * .4) return;
    const gx = z / cell, gy = y / cell + (Math.floor(gx) & 1) * .5, r = cell * .62 * (1 + d / range);
    lay(c, r - Math.hypot(gx - Math.floor(gx) - .5, gy - Math.floor(gy) - .5) * cell);
  };
  return (z, y, x, top) => {
    const ax = Math.abs(x), dr = rAt(H, z) - y;
    o[0] = A[0]; o[1] = A[1]; o[2] = A[2];
    if (off) { q.z = z; q.y = y; q.ax = ax; q.top = top; q.sd = top ? Math.sign(x) || 1 : st.sd || 1; off.d(q, lay, P); }
    else if (style === 0) {
      // ola que nace tras la boca del pontón y se abre hasta cubrir la trasera
      const yb = .04 + .21 * ss(1.15, .1, z) + .64 * ss(.05, -2.0, z) ** 1.2, d = yb - y;
      dots(B, z, y, d - .034, .15, .026); lay(B, d); lay(C, .0085 - Math.abs(d + .012)); lay(B, .0035 - Math.abs(d + .031));
      const n = z - (2.06 + (y - .3) * 1.9 + ax * 1.3); lay(B, n); lay(C, .012 - Math.abs(n + .012)); lay(B, .005 - Math.abs(n + .05));
    } else if (style === 1) {
      // bloque inclinado con lamas que se van afinando hacia delante
      const e = -.88 + (y - .45) * 1.35, d = e - z; lay(B, d);
      for (const [q, w, c] of [[.045, .015, C], [.095, .017, B], [.145, .011, B], [.185, .006, B]]) lay(c, w - Math.abs(d + q));
      if (top) lay(B, Math.min(.05 + .03 * ss(1.0, 2.6, z) - ax, (z - .85) * .4));
      const n = z - 2.36 - ax * .8 + (y - .25) * .8; lay(B, n); lay(C, .010 - Math.abs(n + .03));
    } else if (style === 2) {
      // franja central por morro y espina + cinta lateral que asoma bajo el patrocinador y sube hacia la cola
      const w = .042 + .03 * ss(2.4, 1.0, z), g = (-.42 - z) * .3, s = top ? (z > .45 ? w - ax : Math.min(w - ax, g)) : Math.min(.024 - dr, g);
      lay(B, s); lay(C, Math.min(.006 - Math.abs(s + .013), top && z > .45 ? 1 : g + .02));
      const yc = .345 + .13 * ss(-.45, -1.9, z), t = .034 * ss(.75, -1.2, z) + .03 * ss(-1.1, -2.1, z), d = t - Math.abs(y - yc);
      lay(B, Math.min(d, (.75 - z) * .2)); lay(C, Math.min(.0055 - Math.abs(y - yc + t + .012), (.7 - z) * .1));
    } else if (style === 3) {
      // flechas: abrazan la boca del pontón y el morro, en planta y de costado
      const sw = top ? ax * .9 : .05 + Math.abs(y - .45) * 1.1;
      for (const [zc, w, c] of [[.92, .085, B], [.76, .042, B], [.67, .016, C], [2.16, .075, B], [1.99, .022, C]]) lay(c, w - Math.abs(z - (zc - (zc > 1.5 ? ax * 1.3 + Math.max(0, .4 - y) * .5 : sw * .8))));
      const d = (-.88 - sw * .7) - z; lay(B, d); lay(C, .010 - Math.abs(d + .03)); lay(B, .005 - Math.abs(d + .06));
    } else {
      // bicolor: línea de cintura ondulada por debajo del patrocinador
      const yb = .385 + .025 * Math.sin((z + .1) * 1.6) + .27 * ss(-.75, -2.1, z) - .10 * ss(1.1, 2.6, z), d = yb - y;
      lay(B, d); lay(C, .009 - Math.abs(d + .004)); lay(C, .0035 - Math.abs(d + .030));
    }
    // bajos en carbono visto: asciende hacia la cola siguiendo el socavado
    const yk = .10 + .10 * ss(1.0, .35, z) + .045 * ss(.2, -1.4, z) + .20 * ss(-1.75, -2.35, z);
    const k = yk - y; lay(st.kc, k); if (!off) lay(C, Math.min(.0045 - Math.abs(k + .013), (.7 - z) * .1));
    // sombra de color muy leve hacia abajo: da volumen a tonos planos
    const f = .9 + .1 * ss(.12, .6, y); o[0] *= f; o[1] *= f; o[2] *= f;
    return o;
  };
}

const SPF = '"Barlow Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif';
const nameHash = s => [...s].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7);
// isotipo geométrico inventado para cada patrocinador (dibujado, sin marcas reales). Caja de 1×1 centrada
function mark(ctx, name) {
  const k = nameHash(name) % 6; ctx.beginPath();
  if (k === 0) { ctx.moveTo(-.5, .42); ctx.lineTo(-.05, -.42); ctx.lineTo(.14, -.42); ctx.lineTo(-.24, .42); ctx.moveTo(.0, .42); ctx.lineTo(.3, -.2); ctx.lineTo(.5, .42); }
  else if (k === 1) { ctx.arc(0, 0, .44, .5, 5.2); ctx.arc(0, 0, .24, 5.2, .5, true); ctx.closePath(); }
  else if (k === 2) for (let i = 0; i < 3; i++) { ctx.moveTo(-.5 + i * .33, .4); ctx.lineTo(-.28 + i * .33, -.4); ctx.lineTo(-.06 + i * .33, -.4); ctx.lineTo(-.28 + i * .33, .4); }
  else if (k === 3) { ctx.moveTo(0, -.46); ctx.lineTo(.44, 0); ctx.lineTo(0, .46); ctx.lineTo(-.44, 0); ctx.closePath(); ctx.moveTo(0, -.18); ctx.lineTo(-.18, 0); ctx.lineTo(0, .18); ctx.lineTo(.18, 0); ctx.closePath(); }
  else if (k === 4) { ctx.rect(-.45, -.4, .9, .2); ctx.rect(-.45, -.08, .62, .2); ctx.rect(-.45, .24, .34, .2); }
  else { ctx.moveTo(-.46, -.36); ctx.lineTo(.46, 0); ctx.lineTo(-.46, .36); ctx.lineTo(-.22, 0); ctx.closePath(); }
  ctx.fill();
}

// logotipos oficiales para el coche: se rasterizan una vez a 512 px y se recorta su caja útil
const LOGO_IMG = new Map();
const tintLogo = (cv, color) => { const [c, x] = T.makeCanvas(512, 512); x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, 512, 512); return c; };
async function rasterLogo(src) {
  const im = new Image(); im.src = src; await im.decode(); const [c, x] = T.makeCanvas(512, 512); x.drawImage(im, 0, 0, 512, 512);
  const d = x.getImageData(0, 0, 512, 512).data; let a = 512, b = 512, e = 0, f = 0;
  for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) if (d[(j * 512 + i) * 4 + 3] > 20) { if (i < a) a = i; if (i > e) e = i; if (j < b) b = j; if (j > f) f = j; }
  return { c, box: [a / 512, b / 512, (e - a + 1) / 512, (f - b + 1) / 512] };
}
// patrocinadores: una lámina por equipo y los flancos Pirelli; sin archivo queda el rótulo de texto
const SHEET = new Map();
const loadSheet = async id => { try { const im = new Image(); im.src = `assets/sponsors/${id}.webp`; await im.decode(); SHEET.set(id, im); } catch { /* sin lámina */ } };
let LOGOS_P = null;
export const preloadLogos = () => LOGOS_P || (LOGOS_P = Promise.all([...Object.keys(LAMINAS), 'pirelli-pzero', 'pirelli-cinturato'].map(loadSheet).concat(Object.entries(LOGOS).map(async ([id, l]) => {
  try { const r = await rasterLogo(l.white || l.src), full = l.car ? await rasterLogo(l.src) : null; LOGO_IMG.set(id, { white: r.c, full: full?.c, shield: l.car === 'escudo', box: (full || r).box }); } catch { /* sin logotipo: queda el nombre */ }
}))));

const LIV = new Map();
// Los dos autos de una escudería comparten la librea; lo único que cambia es el dorsal, y cada uno guarda sólo esos recortes en una lámina de 128 × 128.
const NREC = 7, LAM = 128;
function recortes(cv, S, marcas) {
  const [c, x] = T.makeCanvas(LAM, LAM), R = [], O = []; let X = 0, Y = 0, alto = 0; const k = Math.min(1, 1024 / S);
  for (const [cx, cy, a, b] of marcas.slice(0, NREC)) {
    const x0 = Math.max(0, Math.floor(cx - a)), y0 = Math.max(0, Math.floor(cy - b)), w = Math.min(S, Math.ceil(cx + a)) - x0, h = Math.min(S, Math.ceil(cy + b)) - y0, W = Math.ceil(w * k), H = Math.ceil(h * k);
    if (X + W > LAM) { X = 0; Y += alto; alto = 0; } if (Y + H > LAM) break; x.drawImage(cv, x0, y0, w, h, X, Y, W, H);
    R.push(new THREE.Vector4(x0 / S, y0 / S, (x0 + w) / S, (y0 + h) / S)); O.push(new THREE.Vector4(X / LAM, Y / LAM, W / LAM / (w / S), H / LAM / (h / S))); X += W; alto = Math.max(alto, H);
  }
  while (R.length < NREC) { R.push(new THREE.Vector4(2, 2, 2, 2)); O.push(new THREE.Vector4()); }
  const t = T.tex(c, { wrap: false }); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; T.soltar(t); return { tNum: { value: share(t) }, uNumR: { value: R }, uNumO: { value: O }, uNumS: { value: S } };
}
const GLSL_NUM = `vec4 fuMap = texture2D(map, vMapUv);
{ vec2 fuG = fwidth(vMapUv); if (max(fuG.x, fuG.y) * uNumS < 6.) for (int i = 0; i < ${NREC}; i++) { vec4 r = uNumR[i]; if (vMapUv.x > r.x && vMapUv.y > r.y && vMapUv.x < r.z && vMapUv.y < r.w) { fuMap = textureLod(tNum, uNumO[i].xy + (vMapUv - r.xy) * uNumO[i].zw, 0.); break; } } }
diffuseColor *= fuMap;`;
export function liveryV2(kit, team, S, { st, livery = null, numFont, player = false }) {
  const par = !livery && !player, key = [kit.cat, team.id, par ? 'par' : team.num, S, player ? 1 : 0].join('|'), kn = key + '|' + team.num;
  if (!livery && LIV.has(key) && (!par || LIV.has(kn))) { const t = LIV.get(key); return par ? { tex: t, num: LIV.get(kn) } : { tex: t }; }
  const marcas = [];
  const [cv, ctx] = T.makeCanvas(S, S), { A, B, C } = st, H = kit.height, px = ZL / S;
  st.kc = CARBON;
  const off = st.off, pal = off && { A, B, C, K: CARBON }, oc = k => off ? pal[off[k]] : null;   // colores por pieza del diseño de escudería
  const fn = designer(st, H, px * 1.25);
  // ---- fondo por píxel: costado izquierdo (y su reflejo al derecho) y planta
  const hS = Math.round(.2 * S), img = ctx.createImageData(S, hS), d = img.data, imr = ctx.createImageData(S, hS), e = imr.data;
  const weave = S >= 1024;
  const put = (a, i, c, u, v) => {
    let q = 0; if (weave && c[0] + c[1] + c[2] < 80) q = (((u >> 1) + (v >> 1)) & 3) < 2 ? 5 : -4;     // sarga insinuada en las zonas de carbono
    a[i] = c[0] + q; a[i + 1] = c[1] + q; a[i + 2] = c[2] + q; a[i + 3] = 255;
  };
  for (let v = 0; v < hS; v++) for (let u = 0; u < S; u++) { st.sd = 1; let c = fn(ZF - (u + .5) * px, 1.03 - (v + .5) / hS, 0, false); put(d, (v * S + u) * 4, c, u, v); if (off?.asym) { st.sd = -1; c = fn(ZF - (u + .5) * px, 1.03 - (v + .5) / hS, 0, false); } put(e, (v * S + S - 1 - u) * 4, c, u, v); }
  // el costado derecho va de atrás a delante: u = (z - ZR)/ZL, que es exactamente el reflejo del izquierdo
  ctx.putImageData(img, 0, 0); ctx.putImageData(imr, 0, hS);
  const tH = Math.round(.3 * S), imt = ctx.createImageData(S, tH), t = imt.data;
  for (let v = 0; v < tH; v++) for (let u = 0; u < S; u++) { const z = ZF - (u + .5) * px, x = (v + .5) / tH * 1.5 - .75; put(t, (v * S + u) * 4, fn(z, hAt(H, z, x), x, true), u, v); }
  ctx.putImageData(imt, 0, Math.round(.4 * S));

  // ---- regiones: transformación (u derecha, v abajo, en metros) → píxel
  const reg = (ox, oy, kx, ky) => ({ ox: ox * S, oy: oy * S, kx: kx * S, ky: ky * S });
  const plate = (z0, y0, w, h, base, left) => left ? reg(base + z0 / w * .125, .8 + y0 / h * .12, .125 / w, .12 / h) : reg(base + .125 - z0 / w * .125, .8 + y0 / h * .12, .125 / w, .12 / h);
  const F2 = kit.cat === 'F2', FP = F2 ? [2.46, .46, .72, .42] : [2.9, .37, .7, .36], RW = F2 ? [1.16, .86] : [1.04, .62];      // REG_F2: gemelas de car_f2_partes.py
  const R = {
    L: reg(ZF / ZL, .206, 1 / ZL, .2), R: reg(-ZR / ZL, .406, 1 / ZL, .2), top: reg(ZF / ZL, .55, 1 / ZL, .2),
    fw: reg(.25, .70, .5 / 1.9, .1 / (F2 ? .9 : .65)), rwF: reg(.625, .80, .25 / RW[0], .1 / RW[1]), rwB: reg(.875, .80, .25 / RW[0], .1 / RW[1]),
    rpL: plate(-2.06, .98, .68, .66, 0, true), rpR: plate(-2.06, .98, .68, .66, .125, false), rpIL: plate(-2.06, .98, .68, .66, .5, true), rpIR: plate(-2.06, .98, .68, .66, .5, false),
    fpL: plate(...FP, .25, true), fpR: plate(...FP, .375, false)
  };
  const within = (r, clip, f) => { ctx.save(); if (clip) { ctx.beginPath(); ctx.rect(...clip.map(k => k * S)); ctx.clip(); } ctx.transform(r.kx, 0, 0, r.ky, r.ox, r.oy); f(); ctx.restore(); };
  const inkFor = c => lum(c) > .52 ? INK_CSS : PAPER_CSS;
  // texto en metros: alto de mayúsculas h, ancho máximo w
  const text = (r, str, u, v, h, w, { rot = 0, color = PAPER_CSS, font = SPF, weight = 800, italic = true, icon = false, track = .02, outline = null } = {}) => {
    if (!str || str === 'NINGUNO') return;
    if (par && str === num) { const g = Math.abs(rot) > .1, a = (w / 2 + .012) * r.kx, b = (h * .75 + .012) * r.ky; marcas.push([r.ox + u * r.kx, r.oy + v * r.ky, g ? (h * .75 + .012) * r.kx : a, g ? (w / 2 + .012) * r.ky : b]); }
    within(r, null, () => {
      ctx.translate(u, v); ctx.rotate(rot);
      const F = 100; ctx.font = `${italic ? 'italic ' : ''}${weight} ${F}px ${font}`; try { ctx.letterSpacing = F * track + 'px'; } catch { /* sin espaciado */ }
      const cap = .7 * F, tw = ctx.measureText(str).width, iw = icon ? cap * 1.25 : 0; let k = h / cap; if ((tw + iw) * k > w) k = w / (tw + iw);
      ctx.scale(k, k); ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      const x0 = -(tw + iw) / 2;
      if (icon) { ctx.save(); ctx.translate(x0 + cap * .5, 0); ctx.scale(cap, cap); mark(ctx, str); ctx.restore(); }
      if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = F * .09; ctx.lineJoin = 'round'; ctx.strokeText(str, x0 + iw, cap / 2); }
      ctx.fillText(str, x0 + iw, cap / 2);
    });
  };
  const poly = (r, clip, pts, color) => within(r, clip, () => { ctx.fillStyle = color; ctx.beginPath(); pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.closePath(); ctx.fill(); });
  const logo = (r, u, v, h, w, bg, rot = 0, id = team.id) => {
    const l = LOGO_IMG.get(id); if (!l) return false;
    const src = l.full && !(bg[0] > 150 && bg[1] < 60 && !l.shield) ? l.full : tintLogo(l.white, lum(bg) > .52 ? INK_CSS : PAPER_CSS), k = Math.min(w / l.box[2], h / l.box[3]);
    within(r, null, () => { ctx.translate(u, v); ctx.rotate(rot); ctx.imageSmoothingQuality = 'high'; const bw = l.box[2] * k, bh = l.box[3] * k; ctx.drawImage(src, l.box[0] * 512, l.box[1] * 512, l.box[2] * 512, l.box[3] * 512, -bw / 2, -bh / 2, bw, bh); });
    return true;
  };
  const fill = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x * S, y * S, w * S, h * S); };

  // ---- patrocinadores
  const rnd = T.rng((team.num || 7) * 131 + 7), real = SHEET.get(team.id), AT = real ? LAMINAS[team.id] : [], sp = Array(12).fill(''), ls = livery?.sponsors || {};
  const side = { name: '', z: -.3, y: .45, scale: 1, ...ls.side }, rear = { name: '', z: -2.42, y: .8, scale: 1, ...ls.rear }, nose = { name: '', z: 1.45, scale: 1, ...ls.nose };
  // «OFICIAL»: los patrocinadores que lleva ese coche; elegir otro en el garaje sustituye sólo al principal de esa zona
  for (const q of [side, rear, nose]) if (q.name === 'OFICIAL') q.name = '';
  const big = w => AT.filter(a => a[1] === w).sort((a, b) => b[4] * b[5] - a[4] * a[5])[0], main = big('lado'), wing0 = big('rp') || main, front = big('fp') || main;
  // estampa el logotipo original (sin deformar) centrado en u,v; si es de un solo tono y no contrasta con el fondo, usa la tinta opuesta
  const stamp = (r, a, u, v, h, w, { rot = 0, bg = null, sheet = real } = {}) => {
    if (!a || !sheet) return false; const [, , , , , , tone, sx, sy, sw, sh] = a, k = Math.min(w / sw, h / sh); let src = sheet, ox = sx, oy = sy;
    if (tone && bg && (tone === 'c' ? lum(bg) > .6 : lum(bg) < .34)) { const [c, x] = T.makeCanvas(sw, sh); x.drawImage(sheet, sx, sy, sw, sh, 0, 0, sw, sh); x.globalCompositeOperation = 'source-in'; x.fillStyle = tone === 'c' ? INK_CSS : PAPER_CSS; x.fillRect(0, 0, sw, sh); src = c; ox = oy = 0; }
    within(r, null, () => { ctx.translate(u, v); ctx.rotate(rot); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, ox, oy, sw, sh, -sw * k / 2, -sh * k / 2, sw * k, sh * k); });
    return true;
  };
  // logotipo elegido en el garaje («equipo:marca»)
  const chosen = (r, name, u, v, h, w, o) => { const [t, n] = String(name).split(':'), a = LAMINAS[t]?.find(q => q[0] === n); return a ? stamp(r, a, u, v, h, w, { ...o, sheet: SHEET.get(t) }) : false; };
  const num = String(livery?.num ?? team.num), nf = numFont || SPF;
  const col = (z, y, x = 0, top = false) => fn(z, y, x, top).slice(), ink = (z, y, x, top) => inkFor(col(z, y, x, top));
  // contraste seguro para el dorsal: terciario si destaca; si no, tinta
  const numCol = (z, y, x, top) => { if (off) return ink(z, y, x, top); const b = col(z, y, x, top), dC = Math.abs(lum(C) - lum(b)); return dC > .33 ? css(C) : inkFor(b); };

  for (const k of ['L', 'R']) {
    st.sd = k === 'L' ? 1 : -1;
    const r = R[k], s = k === 'L' ? -1 : 1, on = (str, z, y, h, w, o = {}) => text(r, str, s * z, -y, h, w, { color: ink(z, y), ...o });
    if (real) {
      // cada logotipo en el sitio que ocupa en el coche real (acomodado a esta carrocería por tools/logos/ajustar.py)
      for (const a of AT) if (a[1] === 'lado' && !(a === main && side.name)) { stamp(r, a, s * a[2], -a[3], a[5], a[4], { bg: col(a[2], a[3]) }); }
      for (const [z, y, h, w, id] of EMBLEMAS[team.id] || []) logo(r, s * z, -y, h, w, col(z, y), 0, id);
    }
    if (!real || side.name) if (!chosen(r, side.name, s * side.z, -side.y, .16 * side.scale, .78 * side.scale, { bg: col(side.z, side.y) })) {  // el principal: tinta elegida por el peor contraste a lo largo del rótulo; si el fondo es bicolor, lleva filo
      const z = side.z + (F2 ? .02 : .07), y = side.y + (F2 ? -.02 : .022), L = [-.3, -.15, 0, .15, .3].map(q => lum(col(z + q * side.scale, y))), lo = Math.min(...L), hi = Math.max(...L), dark = lo + hi > 1.04, bad = dark ? lo < .4 : hi > .62;
      on(side.name, z, y, (F2 ? .105 : .088) * side.scale, (F2 ? .86 : .74) * side.scale, { weight: 900, icon: true, color: dark ? INK_CSS : PAPER_CSS, outline: bad ? (dark ? css(PAPER, .9) : css(INK, .8)) : null });
    }
    if (real) on(num, F2 ? -1.24 : -1.20, F2 ? .735 : .765, .11, .19, { weight: 900, font: nf, color: numCol(F2 ? -1.24 : -1.20, F2 ? .735 : .765), italic: false }); else on(num, -.62, F2 ? .865 : .835, F2 ? .10 : .088, .2, { weight: 900, font: nf, color: numCol(-.62, .82), italic: !livery || !livery.numFont || livery.numFont === 'barlow' });
    on(sp[5], -1.42, .475, .036, .26, { icon: true });
    on(sp[3], 1.52, .415, .05, .40, { icon: true }); on(sp[6], 2.12, .325, .032, .26, { icon: false });
    // logotipo original del equipo: tapa del motor y costado del morro; sin archivo, el código
    if (!real && !logo(r, s * -1.02, -(F2 ? .765 : .735), .12, .36, col(-1.02, .735))) on(team.nombre.toUpperCase(), -1.08, F2 ? .765 : .735, .034, .36, { weight: 700, italic: false, track: .06 });
    if (!real && !logo(r, s * .86, -.555, .085, .27, col(.86, .555))) on(team.abrev || team.codigo || '', .80, .55, .05, .22, { weight: 900 }); on(sp[7], .86, .47, .024, .2, { weight: 700 }); on(sp[8], 1.02, .37, .034, .26, { icon: true });
    // calcas menudas: capó, toma de aire, morro y borde del fondo
    const w9 = { weight: 700, track: .04 }, sm = (i, z, y, h, w, o) => on(sp[i], z, y, h, w, { ...w9, ...o });
    sm(4, -.92, F2 ? .70 : .672, .022, .2); sm(9, -1.22, F2 ? .665 : .632, .022, .2); sm(11, -1.5, .585, .02, .18); sm(8, -1.72, .52, .018, .16); sm(10, .30, .335, .022, .2, { icon: true }); sm(11, -.02, .33, .022, .2); sm(4, -.72, .335, .022, .2, { icon: true }); sm(1, 1.24, .53, .02, .18); sm(0, 1.86, .43, .02, .18); sm(9, 2.44, .30, .02, .16); sm(2, 1.86, .30, .022, .2);
    // rótulos técnicos: extintor y corte de corriente
    within(r, null, () => { const q = s * -.38, v = -.70; ctx.fillStyle = '#d3121f'; ctx.beginPath(); ctx.arc(q, v, .011, 0, 7); ctx.fill(); ctx.fillStyle = '#2a63d8'; ctx.beginPath(); ctx.moveTo(q + .03, v + .011); ctx.lineTo(q + .043, v - .011); ctx.lineTo(q + .056, v + .011); ctx.fill(); });
  }
  // ---- planta: los del pontón se leen desde su lado (derechos desde cada costado); el dorsal del morro, de frente
  {
    const FRONT = Math.PI / 2;
    text(R.top, num, -(F2 ? 2.02 : 1.98), 0, .10, .17, { rot: FRONT, weight: 900, font: nf, color: numCol(1.98, .43, 0, true), italic: !livery || !livery.numFont || livery.numFont === 'barlow' });
    if (nose.name ? !chosen(R.top, nose.name, -nose.z, 0, .09 * nose.scale, .30 * nose.scale, { rot: FRONT, bg: col(nose.z, .56, 0, true) }) : !stamp(R.top, front, -nose.z, 0, .10, .17, { rot: FRONT, bg: col(nose.z, .56, 0, true) })) text(R.top, nose.name, -nose.z, 0, .042 * nose.scale, .27 * nose.scale, { rot: FRONT, color: ink(nose.z, .56, 0, true), icon: true });
    text(R.top, sp[2], -1.12, 0, .03, .28, { rot: FRONT, color: ink(1.12, .6, 0, true) });
    for (const x of [1, -1]) if (F2 ? !real : !stamp(R.top, main, .02, x * .50, .085, .40, { rot: x > 0 ? 0 : Math.PI, bg: col(-.02, .6, .5, true) })) text(R.top, sp[9], .02, x * .50, .045, .38, { rot: x > 0 ? 0 : Math.PI, color: ink(-.02, .6, .5, true), icon: true });
  }
  // ---- líneas de panel, tornillería
  if (S >= 1024) panelLines(ctx, R, within, kit.cat, S, 'rgba(0,0,0,.5)', 'rgba(255,255,255,.10)');

  // ---- alerón delantero (visto de frente: arriba = atrás)
  {
    const c = [0, .7, .5, .1], base = oc('fw') || ((lum(B) < .12 && lum(A) > .2) || (lum(B) > .72 && lum(A) < .72) ? A : B), tip = oc('tip') || (base === B ? A : B);
    fill(...c, css(base));
    if (F2) for (const s of [-1, 1]) {      // sólo el plano principal va pintado; los flaps son de carbono
      poly(R.fw, c, [[s * .80, 0], [s * .74, .9], [s, .9], [s, 0]], css(oc('fp') || (lum(B) < .08 ? A : B)));      // la punta sigue en la deriva poly(R.fw, c, [[s * .785, 0], [s * .725, .9], [s * .738, .9], [s * .798, 0]], css(C));
      if (!stamp(R.fw, front, s * .46, .625, .075, .34, { bg: base })) text(R.fw, team.nombre.split(' ')[0].toUpperCase(), s * .46, .625, .05, .34, { color: inkFor(base), weight: 900 });
    } else for (const s of [-1, 1]) { poly(R.fw, c, [[s * .70, 0], [s * .78, .65], [s, .65], [s, 0]], css(tip)); poly(R.fw, c, [[s * .682, 0], [s * .762, .65], [s * .775, .65], [s * .695, 0]], css(C)); if (!stamp(R.fw, front, s * (F2 ? .53 : .43), F2 ? .135 : .143, F2 ? .085 : .10, F2 ? .34 : .42, { bg: base })) text(R.fw, sp[10], s * (F2 ? .53 : .43), F2 ? .135 : .143, F2 ? .054 : .062, F2 ? .34 : .42, { color: inkFor(base), icon: true }); text(R.fw, team.nombre.split(' ')[0].toUpperCase(), s * (F2 ? .53 : .43), F2 ? .262 : .292, F2 ? .044 : .05, F2 ? .30 : .38, { color: inkFor(base), weight: 900 }); }
  }
  // ---- alerón trasero: caras superior (vista de frente) y posterior (vista desde atrás), cada una con su región
  {
    const wing = oc('rw') || (lum(A) > .8 && lum(B) < .8 ? B : A), w2 = F2 ? oc('rp') || (lum(A) < .1 && lum(B) < .1 ? C : A) : oc('tip2') || (wing === A ? B : A), c1 = [.5, .7, .25, .1], c2 = [.75, .7, .25, .1];
    fill(...c1, css(wing)); fill(...c2, css(wing));
    const rs = rear.scale, yF = F2 ? .66 : .155, yB = F2 ? .66 : .40, dy = cl((rear.y - .8) * .8, -.05, .05), dx = cl((rear.z + 2.42) * 1.2, -.12, .12);
    for (const [r, c] of [[R.rwF, c1], [R.rwB, c2]]) {
      for (const s of [-1, 1]) { const a = F2 ? .06 : 0, b = F2 ? .02 : 0; poly(r, c, [[s * .58, -RW[1]], [s * (.40 + b), -RW[1]], [s * (.46 + a), 0], [s * .58, 0]], css(w2)); poly(r, c, [[s * (.392 + b), -RW[1]], [s * (.382 + b), -RW[1]], [s * (.444 + a), 0], [s * (.454 + a), 0]], css(C)); }
    }
    if (rear.name ? !chosen(R.rwF, rear.name, dx, -yF - dy, .13 * rs, .66 * rs, { bg: wing }) : !stamp(R.rwF, wing0, dx, -yF - dy, .13, .66, { bg: wing })) text(R.rwF, rear.name, dx, -yF - dy, .09 * rs, .66 * rs, { color: inkFor(wing), weight: 900, icon: true });
    if (rear.name ? !chosen(R.rwB, rear.name, dx, -yB - dy, .17 * rs, .76 * rs, { bg: wing }) : !stamp(R.rwB, wing0, dx, -yB - dy, .17, .76, { bg: wing })) text(R.rwB, rear.name, dx, -yB - dy, (F2 ? .13 : .115) * rs, .76 * rs, { color: inkFor(wing), weight: 900, icon: true });
    text(R.rwF, team.nombre.toUpperCase(), 0, F2 ? -.24 : -.44, .06, .6, { color: inkFor(wing), italic: false, track: .1 });
  }
  // ---- placas
  for (const [k, base] of [['rpL', 0], ['rpR', .125], ['rpIL', .5]]) {
    const r = R[k], s = k === 'rpR' ? 1 : -1, c = [base, .8, .125, .12], m = (z, y) => [s * z, -y], outer = k !== 'rpIL', bg = oc('rp') || (lum(A) < .1 && lum(B) < .1 ? C : A), b2 = oc('rp2') || B;
    fill(...c, css(outer ? bg : CARBON));
    if (!outer) continue;
    poly(r, c, [m(-2.0, .62), m(-2.8, .84), m(-2.8, .3), m(-2.0, .3)], css(b2)); if (!off) poly(r, c, [m(-2.0, .632), m(-2.8, .852), m(-2.8, .872), m(-2.0, .652)], css(C));
    poly(r, c, [m(-2.0, .43), m(-2.8, .47), m(-2.8, .3), m(-2.0, .3)], css(CARBON));
    if (rear.name ? !chosen(r, rear.name, s * -2.42, -.86, .11 * rear.scale, .46, { bg }) : !AT.filter(a => a[1] === 'rp').map(a => stamp(r, a, s * a[2], -a[3], a[5], a[4], { bg: a[3] > .7 ? bg : b2 })).length) text(r, rear.name, s * -2.44, -.905, .05 * rear.scale, .40, { color: inkFor(bg), weight: 900, icon: true });
    if (!real || F2) text(r, num, s * (F2 ? -2.37 : -2.44), -.61, .10, .2, { color: inkFor(b2), weight: 900, font: nf });
  }
  for (const [k, base] of [['fpL', .25], ['fpR', .375]]) {
    const r = R[k], s = k === 'fpR' ? 1 : -1, c = [base, .8, .125, .12], m = (z, y) => [s * z, -y], bg = oc('fp') || (lum(B) < .08 ? A : B);
    fill(...c, css(bg)); if (!F2) poly(r, c, [m(2.95, .06), m(2.2, .16), m(2.2, 0), m(2.95, 0)], css(CARBON)); if (!F2) poly(r, c, [m(2.95, .066), m(2.2, .166), m(2.2, .178), m(2.95, .078)], css(C));
    for (const a of AT) if (a[1] === 'fp') stamp(r, a, s * a[2], -a[3], a[5], a[4], { bg });
    if (F2) { if (!real) text(r, sp[2], s * 1.98, -.17, .05, .26, { color: inkFor(bg), weight: 900 }); continue; }
    text(r, sp[2], s * 2.48, -.232, .05, .30, { color: inkFor(bg), weight: 900 }); text(r, sp[7], s * 2.40, -.165, .022, .16, { color: inkFor(bg) }); text(r, sp[3], s * 2.60, -.165, .022, .16, { color: inkFor(bg) });
  }
  fill(.625, .8, .125, .12, css(CARBON)); fill(.75, .8, .25, .12, css(CARBON));
  helmetArt(ctx, S, st, num, nf, inkFor); if (par) for (const u of [0, .5]) marcas.push([u * S, (.92 + .08 * .46) * S, .046 * S, .08 * .17 * S]);
  // ---- muestras: 0 carbono 1 negro 2 halo/espejos 3 principal 4 terciario 5 T-cam 6 metal 7 luz
  const halo = oc('halo') || (lum(B) < .06 || lum(B) > .72 ? CARBON : B);
  [CARBON, [10, 10, 12], halo, A, C, player ? [226, 14, 32] : [20, 21, 24], [120, 126, 134], [120, 8, 8]].forEach((c, i) => fill(.5 + i / 16, .92, 1 / 16 + .001, .08, css(c)));

  let lam = null; if (par) { lam = recortes(cv, S, marcas); LIV.set(kn, lam); if (LIV.has(key)) { cv.width = cv.height = 1; return { tex: LIV.get(key), num: lam }; } }
  const tex = T.tex(cv, { wrap: false }); tex.flipY = false; tex.anisotropy = S >= 2048 ? T.getMaxAniso() : player ? 8 : 4; T.soltar(tex);
  if (!livery) { share(tex); LIV.set(key, tex); }
  return { tex, num: lam };
}
// juntas entre paneles: capó, tapas laterales, morro desmontable, cubierta de toma, registro del pontón
function panelLines(ctx, R, within, cat, S, dark, light) {
  const lw = Math.max(1.1 / S * ZL, .0035), F2 = cat === 'F2';
  const sidePts = F2
    ? [[[1.38, .22], [1.38, .60]], [[-.36, .70], [-.75, .70], [-1.1, .655], [-1.43, .60]], [[-.58, .95], [-.62, .70]], [[.12, .24], [.12, .56]], [[-1.02, .10], [-.98, .46]]]
    : [[[1.32, .22], [1.36, .60]], [[-.30, .655], [-.60, .64], [-1.05, .56], [-1.6, .45], [-2.25, .395]], [[-.50, .92], [-.60, .64]], [[.30, .12], [.40, .60]], [[-1.02, .14], [-.98, .41]], [[2.42, .17], [2.44, .32]]];
  const topPts = F2 ? [[[1.38, -.18], [1.38, .18]], [[.12, .33], [.12, .74]], [[.12, -.33], [.12, -.74]]] : [[[1.36, -.19], [1.36, .19]], [[2.44, -.09], [2.44, .09]], [[.40, .34], [.40, .72]], [[.40, -.34], [.40, -.72]]];
  const draw = (r, list, s, swap) => within(r, null, () => {
    const p = ([a, b]) => swap ? [-a, b] : [s * a, -b];
    for (const [c, off, w] of [[light, lw * .9, lw * .8], [dark, 0, lw]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineJoin = 'round'; for (const l of list) { ctx.beginPath(); l.forEach((q, i) => { const [a, b] = p(q); i ? ctx.lineTo(a, b + off) : ctx.moveTo(a, b + off); }); ctx.stroke(); } }
    // tornillos cuarto de vuelta a 10 cm, separados de la junta
    for (const l of list) for (let i = 0; i < l.length - 1; i++) { const [a0, b0] = p(l[i]), [a1, b1] = p(l[i + 1]), L = Math.hypot(a1 - a0, b1 - b0), n = Math.max(1, Math.round(L / .11)); for (let j = 0; j < n; j++) { const f = (j + .5) / n, nx = -(b1 - b0) / L * .016, ny = (a1 - a0) / L * .016; ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(a0 + (a1 - a0) * f + nx, b0 + (b1 - b0) * f + ny, .0052, 0, 7); ctx.fill(); } }
  });
  draw(R.L, sidePts, -1); draw(R.R, sidePts, 1); draw(R.top, topPts, 1, true);
}
// casco: u 0–.5 (ángulo; .25 = frente), v .925–.995 (coronilla → mentón)
function helmetArt(ctx, S, st, num, nf, inkFor) {
  const { A, B, C } = st, base = lum(A) > .82 ? B : A, sec = base === A ? B : A, x0 = 0, y0 = .92 * S, w = .5 * S, h = .08 * S;
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  ctx.fillStyle = css(base); ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = css(sec); ctx.fillRect(x0, y0, w, h * .26);
  // llamas laterales simétricas que nacen en la visera
  for (const s of [-1, 1]) {
    const f = a => .25 * S + s * a * S;
    ctx.fillStyle = css(sec); ctx.beginPath(); ctx.moveTo(f(.06), y0 + h * .70); ctx.lineTo(f(.14), y0 + h * .44); ctx.lineTo(f(.25), y0 + h * .30); ctx.lineTo(f(.25), y0 + h * .56); ctx.lineTo(f(.15), y0 + h * .66); ctx.closePath(); ctx.fill();
    ctx.fillStyle = css(C); ctx.beginPath(); ctx.moveTo(f(.06), y0 + h * .73); ctx.lineTo(f(.15), y0 + h * .69); ctx.lineTo(f(.25), y0 + h * .60); ctx.lineTo(f(.25), y0 + h * .64); ctx.lineTo(f(.15), y0 + h * .73); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = css(C); ctx.fillRect(x0, y0 + h * .26, w, h * .03);
  ctx.fillStyle = '#121317'; ctx.fillRect(x0, y0 + h * .84, w, h * .2);
  // dorsal en la nuca (u = 0 y .5) — se ve desde fuera: u crece hacia +X (izquierda del coche), que desde atrás queda a la izquierda → reflejado
  ctx.font = `900 ${h * .24}px ${nf}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = inkFor(sec);
  for (const u of [0, .5]) { ctx.save(); ctx.translate(u * S, y0 + h * .46); ctx.scale(2.9, 1); ctx.fillText(num, 0, 0); ctx.restore(); }
  ctx.restore();
}

// ---- detalles compartidos del coche protagonista: relieve de juntas en la laca y escamas metálicas en la base
let SEAMS = {}, FLAKE = null;
function seamNormal(cat) {
  if (SEAMS[cat]) return SEAMS[cat];
  const S = T.getLight() ? 1024 : 2048, [c, x] = T.makeCanvas(S, S); x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
  const reg = (ox, oy, kx, ky) => ({ ox: ox * S, oy: oy * S, kx: kx * S, ky: ky * S });
  const within = (r, _c, f) => { x.save(); x.transform(r.kx, 0, 0, r.ky, r.ox, r.oy); f(); x.restore(); };
  panelLines(x, { L: reg(ZF / ZL, .206, 1 / ZL, .2), R: reg(-ZR / ZL, .406, 1 / ZL, .2), top: reg(ZF / ZL, .55, 1 / ZL, .2) }, within, cat, S, 'rgba(0,0,0,.85)', 'rgba(255,255,255,0)');
  const HH = Math.ceil(.7 * S), src = x.getImageData(0, 0, S, HH).data, out = x.createImageData(S, HH), o = out.data, at = (u, v) => src[(cl(v, 0, HH - 1) * S + cl(u, 0, S - 1)) * 4];
  for (let v = 0; v < HH; v++) for (let u = 0; u < S; u++) { const i = (v * S + u) * 4; o[i + 2] = 255; o[i + 3] = 255; const a = src[i]; if (a === 255 && at(u + 1, v) === 255 && at(u - 1, v) === 255 && at(u, v + 1) === 255 && at(u, v - 1) === 255) { o[i] = o[i + 1] = 128; continue; } o[i] = 128 + (at(u - 1, v) - at(u + 1, v)) * .3; o[i + 1] = 128 + (at(u, v + 1) - at(u, v - 1)) * .3; }
  x.fillStyle = 'rgb(128,128,255)'; x.fillRect(0, 0, S, S); x.putImageData(out, 0, 0);
  const t = share(T.tex(c, { wrap: false, srgb: false })); t.flipY = false; return (SEAMS[cat] = T.soltar(t));
}
function flakeNormal() {
  if (FLAKE) return FLAKE;
  const S = 256, [c, x] = T.makeCanvas(S, S), im = x.createImageData(S, S), r = T.rng(77);
  for (let i = 0; i < S * S; i++) { const a = r() * 6.283, k = r() ** 2 * 120; im.data[i * 4] = 128 + Math.cos(a) * k; im.data[i * 4 + 1] = 128 + Math.sin(a) * k; im.data[i * 4 + 2] = 235; im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0); FLAKE = share(T.tex(c, { wrap: true, srgb: false })); FLAKE.repeat.set(26, 26); return FLAKE;
}

// ======================================================================================
// RESPUESTA A LA LUZ — común a pintura, carbono y piezas
// · AO horneada también sobre el reflejo (juntas, bocas, bajos de los alerones no reflejan el cielo)
// · línea de horizonte: lo que mira al suelo refleja asfalto, no cielo; es lo que dibuja el volumen en los costados
// · metalizado: el tono cae hacia el borde · suciedad: goma y polvo que se acumulan con los kilómetros
// · uTravel (en instanceColor): los brazos de suspensión siguen a su rueda
// ======================================================================================
const NOISE = `float fuH(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fuN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(fuH(i), fuH(i+vec3(1,0,0)), f.x), mix(fuH(i+vec3(0,1,0)), fuH(i+vec3(1,1,0)), f.x), f.y), mix(mix(fuH(i+vec3(0,0,1)), fuH(i+vec3(1,0,1)), f.x), mix(fuH(i+vec3(0,1,1)), fuH(i+vec3(1,1,1)), f.x), f.y), f.z); }`;
const HORIZON = `
{ float ao = clamp(vColor.r, 0., 1.); vec3 wr = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
  float so = mix(FU_SUELO, 1., smoothstep(-.14, .04, wr.y)) * mix(.25, 1., smoothstep(.18, .85, ao));
  { float up = inverseTransformDirection(normal, viewMatrix).y; reflectedLight.indirectDiffuse *= mix(.72, 1.42, smoothstep(-.7, .95, up)); }   // el cielo ilumina lo que mira arriba; los costados caen y dibujan el volumen
  reflectedLight.indirectSpecular *= so; reflectedLight.directSpecular *= mix(.35, 1., smoothstep(.15, .6, ao));
  #ifdef USE_CLEARCOAT
   clearcoatSpecularIndirect *= so; clearcoatSpecularDirect *= mix(.35, 1., smoothstep(.15, .6, ao));
  #endif
}`;
// instanceColor.z = apertura de los flaps de ese coche (F1: modo recta, los dos alerones · F2: DRS, sólo el trasero)
const FLAPS = `
#ifdef USE_COLOR_ALPHA
 { float k = 0.;
 #ifdef USE_INSTANCING_COLOR
  k = instanceColor.z;
 #endif
 fuFlap(color.gb, k, fuPos, objectNormal); }
#endif`;
function dress(m, { dirt = null, flop = 0, travel = false, ground = .30, key, wipe = null, lam = null, cat = 'F1', id = '', garaje = false, rugA = false }) {
  const forma = cat === 'F1', uF = formaDe(cat, id), uA = garaje ? AERO_GARAJE : AERO_PISTA;
  m.onBeforeCompile = s => {
    if (lam) { Object.assign(s.uniforms, lam); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', GLSL_NUM).replace('#include <common>', `#include <common>\nuniform sampler2D tNum; uniform vec4 uNumR[${NREC}], uNumO[${NREC}]; uniform float uNumS;`); }
    if (dirt) s.uniforms.uDirt = dirt; if (wipe) Object.assign(s.uniforms, wipe); s.uniforms.uAero = uA; if (forma) s.uniforms.uForma = uF;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;' + glslAero(forma)).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + GLSL_NORMAL(forma) + FLAPS).replace('#include <begin_vertex>', `#include <begin_vertex>
vObj = position; transformed = fuPos;
${travel ? `#if defined(USE_INSTANCING_COLOR) && defined(USE_COLOR_ALPHA)
 { vec2 q = position.z > 0. ? vec2(mod(instanceColor.x, 256.), floor(instanceColor.x / 256.)) : vec2(mod(instanceColor.y, 256.), floor(instanceColor.y / 256.));
   transformed.y += ((position.x > 0. ? q.x : q.y) - 128.) * .0005 * (1. - color.a); }
#endif` : ''}`);
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#if defined(USE_COLOR_ALPHA)\n vColor = vec4(vec3(color.r), 1.);\n#elif defined(USE_COLOR)\n vColor = vec4(vec3(color.r), 1.);\n#elif defined(USE_INSTANCING_COLOR)\n vColor = vec4(1.);\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObj;\n${dirt ? 'uniform float uDirt;\nfloat fuD = 0.;\n' + NOISE : ''}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>' + HORIZON.replace('FU_SUELO', ground.toFixed(2)));
    if (rugA) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D(normalMap, vNormalMapUv).a;');      // rugosidad empaquetada con la normal
    conLuz(s, { a: .9, f: .85 });
    if (flop) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n{ float nv = clamp(dot(normal, normalize(vViewPosition)), 0., 1.); diffuseColor.rgb *= mix(${(1 - flop).toFixed(2)}, ${(1 + flop * .35).toFixed(2)}, smoothstep(.1, .95, nv)); }`);
    // cambio de pintura: el color nuevo avanza del morro a la cola; por delante queda la librea anterior y en el frente, pintura fresca
    if (wipe) s.fragmentShader = s.fragmentShader.replace('varying vec3 vObj;', 'varying vec3 vObj; uniform float uWipe; uniform sampler2D uPrev; uniform vec3 uPrevM; float fuOld = 0., fuWet = 0.;')
      .replace('#include <map_fragment>', `#include <map_fragment>
if (uWipe < 1.) {
 float e = vObj.z - mix(3.15, -3.05, uWipe) + (fuN(vObj * vec3(16., 22., 7.)) - .5) * .16 + (fuN(vObj * 95.) - .5) * .05;
 fuOld = 1. - smoothstep(-.012, .012, e); fuWet = smoothstep(.75, 0., e) * (1. - fuOld); diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uPrev, vMapUv).rgb, fuOld);
}`);
    if (dirt) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `${wipe ? 'roughnessFactor = mix(mix(roughnessFactor, uPrevM.x, fuOld), .12, fuWet * .7); metalnessFactor = mix(metalnessFactor, uPrevM.y, fuOld);' : ''}
if (uDirt > .004) {   // bajos de los flancos, tras las ruedas delanteras y bordes de ataque
 float n = fuN(vObj * vec3(38., 60., 9.)), g = fuN(vObj * vec3(210., 240., 90.)), low = smoothstep(.50, .10, vObj.y), wake = smoothstep(1.5, .5, vObj.z) * smoothstep(-1.2, .3, vObj.z) * smoothstep(.62, .25, vObj.y), nose = smoothstep(2.2, 2.9, vObj.z), tail = smoothstep(-1.5, -2.4, vObj.z);
 fuD = clamp(uDirt * ((low * .75 + wake * .55 + nose * .35 + tail * .4) * (.35 + .9 * n) + smoothstep(.80, .92, g) * .5), 0., .78);
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.040, .037, .033), fuD); roughnessFactor = mix(roughnessFactor, .8, fuD); metalnessFactor *= 1. - fuD;
}
#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
 ${wipe ? 'material.clearcoat = mix(mix(material.clearcoat, uPrevM.z, fuOld), 1., fuWet);' : ''}
 material.clearcoat *= 1. - fuD * .85;
#endif`);
  };
  const pid = `fu-aero-${forma ? 1 : 0}-luz-${key}-${flop}-${ground}-${travel ? 1 : 0}-${dirt ? 1 : 0}-${wipe ? 1 : 0}-${lam ? 1 : 0}${rugA ? '-ra' : ''}`; m.customProgramCacheKey = () => pid; return m;
}

// Acabados: cada uno reparte la luz de otra manera (base, laca y escama), no sólo «brilla más o menos»
const FINISH = {
  brillante: { roughness: .38, metalness: 0, cc: 1, ccr: .05, flake: 0, flop: .06, env: 1.2, lo: .2, lom: .05 },
  perlado: { roughness: .36, metalness: .24, cc: 1, ccr: .055, flake: .1, flop: .26, env: 1.25, lo: .22, lom: .26 },
  satinado: { roughness: .36, metalness: .24, cc: .6, ccr: .3, flake: 0, flop: .2, env: 1.05, lo: .42, lom: .12 },
  mate: { roughness: .54, metalness: .06, cc: .22, ccr: .42, flake: 0, flop: .1, env: 1, lo: .64, lom: 0, sheen: .24 },
  metalico: { roughness: .32, metalness: .85, cc: 1, ccr: .055, flake: .26, flop: .34, env: 1.25, lo: .28, lom: .62 },
};
const finishOf = (st, name) => FINISH[name] || (st.matte ? FINISH.mate : FINISH.perlado);
const PAINT = new Map();
export function paintV2(kit, team, st, { livery = null, player = false, hero = false, numFont } = {}) {
  const key = [kit.cat, team.id, team.num, player ? 1 : 0, hero ? 1 : 0, T.getQuality()].join('|');
  if (!livery && PAINT.has(key)) { const q = PAINT.get(key); q.dirt.value = 0; return q; }
  const Q = T.getQuality(), S = hero ? 2048 : player ? (Q === 'baja' ? 1024 : Q === 'ultra' ? 2048 : 1024) : Q === 'ultra' || Q === 'alta' ? 1024 : 512;
  const { tex, num: lam } = liveryV2(kit, team, S, { st, livery, numFont, player }), name = livery?.finish || '', f = finishOf(st, name), dirt = { value: 0 }, wipe = hero ? { uWipe: { value: 1 }, uPrev: { value: tex }, uPrevM: { value: new THREE.Vector3(f.roughness, f.metalness, f.cc) } } : null;
  const lo = dress(new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: f.lo, metalness: f.lom, envMapIntensity: f.env }), { dirt, flop: f.flop, key: 'lo', lam, cat: kit.cat, id: team.id, garaje: hero });
  let hi = lo;
  if (Q !== 'baja' || hero) {
    hi = new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, roughness: f.roughness, metalness: f.metalness, clearcoat: f.cc, clearcoatRoughness: f.ccr, envMapIntensity: f.env });
    if (f.flake) { hi.normalMap = flakeNormal(); hi.normalScale = new THREE.Vector2(f.flake, f.flake); }
    if (f.sheen) { hi.sheen = f.sheen; hi.sheenRoughness = .42; hi.sheenColor = new THREE.Color(.55, .56, .60); }
    if (f.cc && (hero || player)) { hi.clearcoatNormalMap = seamNormal(kit.cat); hi.clearcoatNormalScale = new THREE.Vector2(.55, .55); }
    dress(hi, { dirt, flop: f.flop, key: 'hi', wipe, lam, cat: kit.cat, id: team.id, garaje: hero });
  }
  const r = { hi, lo, st, dirt, wipe };
  if (!livery) { share(hi); share(lo); PAINT.set(key, r); }
  return r;
}

// ======================================================================================
// FIBRA DE CARBONO — sarga 2×2 (mecha de 4 mm): una sola pareja de texturas repetibles para todos los autos, en carrera y en el garaje.
// Color: gris oscuro, nunca negro (centro de la mecha ≈ #16181c…#23262b). Técnica: normal en RGB y rugosidad en A (.25–.5): una lectura en vez de dos.
// Celular 256×256 · computadora 512×512, con la misma definición por mecha (32 px) que tenía la de 1024 del garaje.
// ======================================================================================
// un material por escudería (comparten texturas y programa): cada uno lleva la forma de sus piezas. laca: barniz, sólo de cerca y en el garaje
const CARB = {}; let CARB_TEX = null;
export function carbonV2(hero = false, cat = 'F1', id = '', laca = hero) {
  const kk = [hero ? 1 : 0, laca ? 1 : 0, cat, cat === 'F1' ? id : ''].join('|'); if (CARB[kk]) return CARB[kk];
  const t = CARB_TEX ||= carbonTex(), k = { map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(.75, .75), vertexColors: true, roughness: 1, metalness: .12, envMapIntensity: 1.2 };
  return (CARB[kk] = share(dress(laca ? new THREE.MeshPhysicalMaterial({ ...k, clearcoat: .55, clearcoatRoughness: .12 }) : new THREE.MeshStandardMaterial(k), { travel: true, ground: .25, key: 'carb', cat, id, garaje: hero, rugA: true })));
}
function carbonTex() {
  const S = T.getLight() ? 256 : 512, P = 32, n = S / P, C = new Uint8Array(S * S * 4), N = new Uint8Array(S * S * 4), r = T.rng(611);
  // cada mecha tiene su tono y su brillo; las hebras (1 px) corren a lo largo y rompen el reflejo
  const tono = Array.from({ length: 2 }, () => Array.from({ length: n }, () => r() - .5)), hebra = Array.from({ length: 2 }, () => Float32Array.from({ length: S }, () => r() - .5));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = x / P | 0, j = y / P | 0, hor = ((i - j) % 4 + 4) % 4 < 2, a = (hor ? y : x) % P, l = (hor ? x : y), c = (a + .5) / P * 2 - 1, lomo = 1 - c * c, h = hebra[hor ? 0 : 1][hor ? y : x], tt = tono[hor ? 0 : 1][hor ? j : i], o = (y * S + x) * 4;
    // la mecha se hunde donde pasa por debajo de la otra: dos celdas arriba, dos abajo
    const fase = (((hor ? i - j : i - j - 2) % 4 + 4) % 4) + (l % P + .5) / P, baja = Math.abs(fase - 1) ** 4, v = (hor ? 37 : 22) * (.58 + .42 * lomo) * (1 - .22 * baja) * (1 + .12 * tt + .16 * h);
    C[o] = Math.max(15, v * .93); C[o + 1] = Math.max(16, v * .99); C[o + 2] = Math.max(19, v * 1.14); C[o + 3] = 255;
    const nx = c * .42 + h * .10, nl = (fase - 1) * .16; let X = hor ? nl : nx, Y = hor ? -nx : -nl; const L = Math.hypot(X, Y, 1);
    N[o] = 128 + 127 * X / L; N[o + 1] = 128 + 127 * Y / L; N[o + 2] = 128 + 127 / L; N[o + 3] = 255 * cl(.36 + (1 - lomo) * .09 + h * .08 + tt * .07 - (hor ? .07 : 0), .25, .5);
  }
  const mk = (d, srgb) => { const t = T.datos(S, S, d, T.getMaxAniso()); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.repeat.set(1024 / S, 1024 / S); return share(t); };
  return { map: mk(C, true), normalMap: mk(N, false) };
}

// ======================================================================================
// PALETA "TRIM" (16 celdas, mismo orden que CELLS en car_parts.py)
// ======================================================================================
const TRIM16 = [['#0d0d0f', .9, 0], ['#0b0c0e', .22, .15], ['#a8a49c', .3, 1], ['#aab4bd', .04, 1], ['#241a30', .05, .85], ['#1d2027', .82, 0], ['#1c6a43', .25, 0], ['#c39a45', .32, 1],
  ['#8d9299', .38, 1], ['#a51220', .62, 0], ['#d9a514', .5, 0], ['#b5121f', .4, .25], ['#3a3a3c', .6, .3], ['#7d7a7c', .3, 1], ['#dcdbd6', .55, 0], ['#17181a', .78, 0]];
const TRIM = {}; let TRIM_TEX = null;
export function trimV2(hero = false, cat = 'F1', id = '') {
  const kk = [hero ? 1 : 0, cat, cat === 'F1' ? id : ''].join('|'); if (TRIM[kk]) return TRIM[kk];
  const mk = (f, srgb) => { const [c, x] = T.makeCanvas(16, 1); TRIM16.forEach((q, i) => { x.fillStyle = f(q); x.fillRect(i, 0, 1, 1); }); const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return share(t); };
  const t = TRIM_TEX || (TRIM_TEX = { map: mk(q => q[0], true), rm: mk(q => `rgb(0,${q[1] * 255 | 0},${q[2] * 255 | 0})`, false) });
  return (TRIM[kk] = share(dress(new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.rm, metalnessMap: t.rm, roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 1.1 }), { travel: true, key: 'trim', cat, id, garaje: hero })));
}

// ======================================================================================
// RUEDAS — atlas: v∈[0,.34] goma (0 talón exterior → 1 talón interior), [.34,.40] muestras, abajo cara de llanta y disco
// ======================================================================================
export const COMPOUNDS = { blando: '#E10A1E', medio: '#FFD400', duro: '#F3F2EE', intermedio: '#2FA84F', lluvia: '#2C6FD6' };
export function compoundName(c) {
  if (!c) return 'medio'; const k = String(c).toLowerCase(); if (COMPOUNDS[k]) return k;
  const h = { '#e10600': 'blando' }[k] || Object.keys(COMPOUNDS).find(n => COMPOUNDS[n].toLowerCase() === k); return h || 'medio';
}
const RIM = [['#c9ccd1', .2, 1], ['#111215', .5, .1], ['#33363b', .36, 1], ['#2b2e33', .3, 1], ['#8a8f97', .26, 1], ['#c8321f', .3, .9], ['#4a4c50', .42, 1], ['#b5121f', .38, .25],
  ['#c3c7cb', .40, .55], ['#121316', .45, .3], ['#2b2a28', .5, .5], ['#8a7a58', .34, .9]];      // 8–11: llanta plateada, tuerca, pinza y punta del F2
const TB = .34;
function wheelAtlas(comp, S, mode) {      // mode: map | rm | n
  const [c, x] = T.makeCanvas(S, S), A = mode === 'map', M = mode === 'rm', N = mode === 'n', H = S * TB, y = f => H * f, rnd = T.rng(4242), hex = COMPOUNDS[comp], wet = comp === 'intermedio' || comp === 'lluvia';
  const pal = (col, r, m) => A ? col : M ? `rgb(0,${r * 255 | 0},${m * 255 | 0})` : 'rgb(128,128,255)';
  x.fillStyle = pal('#101114', .6, .1); x.fillRect(0, 0, S, S);
  // goma: flanco mate (≈.82) y banda pulida por el uso (≈.60)
  if (!N) {
    const g = x.createLinearGradient(0, 0, 0, H), st = A ? [['#131416', 0], ['#1a1b1d', .1], ['#1b1c1e', .24], ['#28282a', .29], ['#2d2d2e', .5], ['#28282a', .71], ['#1b1c1e', .76], ['#1a1b1d', .9], ['#131416', 1]] : [['rgb(0,204,0)', 0], ['rgb(0,212,0)', .22], ['rgb(0,150,0)', .3], ['rgb(0,153,0)', .5], ['rgb(0,150,0)', .7], ['rgb(0,212,0)', .78], ['rgb(0,204,0)', 1]];
    st.forEach(([k, f]) => g.addColorStop(f, k)); x.fillStyle = g; x.fillRect(0, 0, S, H + 1);
  }
  const k1 = S / 1024;
  for (let i = 0; i < 9000 * k1; i++) { const f = .28 + rnd() * .44, w = (6 + rnd() * 34) * k1, l = rnd(), q = 34 + l * 30 | 0; x.fillStyle = A ? `rgba(${q},${q},${q},${.12 + l * .18})` : M ? `rgba(0,${128 + l * 62 | 0},0,.5)` : `rgba(128,${116 + l * 24 | 0},252,.6)`; x.fillRect(rnd() * S, y(f), w, 1); }
  if (wet) {   // dibujo de lluvia: canales longitudinales y cortes en V
    x.strokeStyle = A ? '#0b0b0c' : M ? 'rgb(0,235,0)' : 'rgb(128,96,235)'; const n = comp === 'lluvia' ? 64 : 84;
    x.lineWidth = (comp === 'lluvia' ? .012 : .008) * H * 1.6; for (const f of comp === 'lluvia' ? [.37, .46, .54, .63] : [.43, .57]) { x.beginPath(); x.moveTo(0, y(f)); x.lineTo(S, y(f)); x.stroke(); }
    x.lineWidth = (comp === 'lluvia' ? 7 : 5) * k1; for (let i = -1; i <= n; i++) for (const s of [0, 1]) { const u = i / n * S; x.beginPath(); x.moveTo(u, y(s ? .72 : .28)); x.lineTo(u + S / n * 1.3, y(s ? .57 : .43)); x.stroke(); }
  }
  for (const f of [.02, .05, .235, .765, .95, .98]) { x.fillStyle = A ? 'rgba(255,255,255,.05)' : M ? 'rgba(0,170,0,.6)' : 'rgb(128,164,240)'; x.fillRect(0, y(f), S, 1.6 * k1); x.fillStyle = A ? 'rgba(0,0,0,.45)' : M ? 'rgba(0,225,0,.4)' : 'rgb(128,92,240)'; x.fillRect(0, y(f) + 1.6 * k1, S, 1.4 * k1); }
  // aro de color del compuesto en el hombro: es lo que identifica el neumático de lejos
  if (!N) for (const f of [.2, .776]) { x.fillStyle = A ? hex : 'rgb(0,165,0)'; x.fillRect(0, y(f), S, H * .024); }
  // rotulación del flanco. Exterior: la v crece hacia fuera → reflejo vertical; interior: reflejo horizontal
  // flanco original Pirelli (P Zero en seco, Cinturato en lluvia), en el color del compuesto
  const side = SHEET.get(wet ? 'pirelli-cinturato' : 'pirelli-pzero');
  if (side) {
    const [sc, q] = T.makeCanvas(S, Math.max(8, Math.round(H * .135))), h = sc.height, inks = (col) => { q.globalCompositeOperation = 'copy'; q.drawImage(side, 0, 0, S, h); q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, S, h); };
    for (const [f, sx, sy] of [[.122, 1, -1], [.878, -1, 1]]) {
      const put = (col, dy) => { inks(col); x.save(); x.translate(S / 2, y(f)); x.scale(sx, sy); x.drawImage(sc, -S / 2, -h / 2 + dy); x.restore(); };
      if (A) { put('rgba(0,0,0,.6)', 1.6 * k1); put(hex, 0); } else if (M) put('rgb(0,165,0)', 0); else { put('rgb(128,170,240)', -1.2 * k1); put('rgb(128,86,240)', 1.2 * k1); put('rgb(128,128,255)', 0); }
    }
  }
  // marcas de goma recogida en los hombros
  for (let i = 0; i < 700; i++) { const f = rnd() < .5 ? .265 + rnd() * .04 : .695 + rnd() * .04, r = (1 + rnd() * 2.4) * k1; x.fillStyle = A ? `rgba(${rnd() < .5 ? '12,12,13' : '56,54,52'},.6)` : M ? 'rgba(0,245,0,.6)' : `rgb(${108 + rnd() * 40 | 0},${108 + rnd() * 40 | 0},238)`; x.beginPath(); x.ellipse(rnd() * S, y(f), r * 1.7, r, 0, 0, 7); x.fill(); }
  // muestras
  for (let i = 0; i < 16; i++) { const q = RIM[i] || RIM[1]; x.fillStyle = pal(...q); x.fillRect(i / 16 * S, TB * S, S / 16 + 1, .06 * S); }
  // cara de llanta (izq.): anillo de carbono del F1 y rueda completa del LOD medio
  const disc = (cx, cy, R, f) => { x.save(); x.translate(cx * S, cy * S); x.scale(-R * S, R * S); f(); x.restore(); }, circ = (r, col) => { x.fillStyle = col; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); };
  disc(.25, .70, .235, () => {
    circ(1.02, pal('#15171a', .34, .15)); circ(.64, pal('#0d0e10', .6, .2));
    x.strokeStyle = pal('#3a3e45', .32, 1); x.lineWidth = .075; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; x.beginPath(); x.moveTo(Math.cos(a) * .2, Math.sin(a) * .2); x.lineTo(Math.cos(a) * .66, Math.sin(a) * .66); x.stroke(); }
    circ(.24, pal('#44484f', .3, 1)); circ(.13, pal('#c8321f', .3, .9));
    x.lineWidth = .03; x.strokeStyle = pal(hex, .4, 0); x.beginPath(); x.arc(0, 0, .945, 0, 7); x.stroke();
    if (A) { x.lineWidth = .006; for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2; x.strokeStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.25)'; x.beginPath(); x.moveTo(Math.cos(a) * .67, Math.sin(a) * .67); x.lineTo(Math.cos(a + .14) * .92, Math.sin(a + .14) * .92); x.stroke(); } }
  });
  disc(.75, .70, .235, () => {
    circ(1.02, pal('#2f3032', .62, .3)); circ(1, pal('#4a4b4d', .55, .35));
    for (let i = 0; i < 60; i++) { x.strokeStyle = A ? `rgba(${rnd() < .5 ? '100,100,104' : '22,22,24'},.25)` : 'rgba(0,140,80,.15)'; x.lineWidth = .004; x.beginPath(); x.arc(0, 0, .52 + rnd() * .46, 0, 7); x.stroke(); }
    x.fillStyle = pal('#08080a', .95, 0); for (let r = 0; r < 5; r++) for (let i = 0, m = 48 + r * 8; i < m; i++) { const a = (i + r * .37) / m * Math.PI * 2, q = .58 + r * .085; x.beginPath(); x.arc(Math.cos(a) * q, Math.sin(a) * q, .0095, 0, 7); x.fill(); }
    circ(.5, pal('#3b3d41', .4, .9));
  });
  // micro-relieve: grano del caucho en toda la goma y costillas finas del molde en el flanco
  if (!A) { const h = Math.ceil(H), im = x.getImageData(0, 0, S, h), d = im.data; for (let j = 0; j < h; j++) { const f = j / H, e = Math.min(f, 1 - f), fl = e < .25, cost = fl && e > .03 ? Math.sin(j * 2.1) * 5 : 0; for (let i = 0; i < S; i++) { const o = (j * S + i) * 4, a = rnd() - .5; if (N) { d[o] = d[o] + a * (fl ? 16 : 26); d[o + 1] = d[o + 1] + (rnd() - .5) * (fl ? 16 : 26) + cost; } else d[o + 1] = d[o + 1] + a * (fl ? 18 : 34); } } x.putImageData(im, 0, 0); }
  const t = T.tex(c, { wrap: false, srgb: A }); t.flipY = false; t.wrapS = THREE.RepeatWrapping; return share(T.soltar(t));
}
// huella: la goma por debajo del plano de contacto se aplana y el flanco se abomba encima (mm de aplastamiento en instanceColor.z)
const SQUASH = `#ifdef USE_INSTANCING_COLOR
 if (uv.y < .34) { float df = floor(instanceColor.z * .5) * .001; if (df > 0.) {
  vec3 dn = -vec3(instanceMatrix[0][1], instanceMatrix[1][1], instanceMatrix[2][1]); vec2 dd = normalize(dn.yz + 1e-6);
  float h = dot(transformed.yz, dd), lim = ${R_WHEEL.toFixed(3)} - df; if (h > lim) transformed.yz -= dd * (h - lim);
  transformed.x *= 1. + df * 5.5 * smoothstep(${(R_WHEEL * .55).toFixed(3)}, ${(R_WHEEL * .93).toFixed(3)}, h) * smoothstep(.2, .45, abs(transformed.x));
 } }
#endif`;
// disco de giro: los radios se funden en un velo metálico; así no «giran hacia atrás» por muestreo
let SPIN_MAT = null; const SPIN_GEO = {};
function spinDisc(cat) {
  if (SPIN_GEO[cat]) return SPIN_GEO[cat];
  const P = []; for (let i = 0; i <= 8; i++) { const t = i / 8, r = cat === 'F1' ? .045 + (.2135 - .045) * t : .034 + .150 * t; P.push(new THREE.Vector2(r, cat === 'F1' ? .248 + .15 * t ** 1.5 : .219 + .035 * (r / .18) ** 2)); }
  const g = new THREE.LatheGeometry(P, 36).rotateZ(-Math.PI / 2), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, Math.hypot(p.getY(i), p.getZ(i)) / (cat === 'F1' ? .2135 : .184), cat === 'F1' ? 0 : 1);
  return (SPIN_GEO[cat] = share(g));
}
function spinMat() {
  if (SPIN_MAT) return SPIN_MAT;
  const m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .38, metalness: .75, transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp;').replace('#include <color_vertex>', 'vSp = vec3(uv, floor(instanceColor.x * .5) / 8.);\n#ifdef USE_INSTANCING_COLOR\n vColor = vec4(1.);\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSp;').replace('#include <map_fragment>', `float rr = vSp.x; vec3 c0 = mix(vec3(.030, .032, .036), vec3(.30, .31, .325), vSp.y);
diffuseColor.rgb = c0 * (.75 + .35 * sin(rr * 34.) * .3 + .5 * smoothstep(.75, 1., rr)); diffuseColor.a = smoothstep(.12, .85, vSp.z) * mix(.96, .78, smoothstep(.35, .95, rr));`);
  };
  m.customProgramCacheKey = () => 'fu-giro'; return (SPIN_MAT = share(m));
}
const WMAT = {}, WAUX = {};
export function wheelMat(comp, hero) {
  const Q = T.getQuality(), S = hero && !T.getLight() ? 2048 : Q === 'baja' ? 512 : 1024, k = comp + S; if (WMAT[k]) return WMAT[k];
  const wet = comp === 'intermedio' || comp === 'lluvia' ? comp : 'medio', ak = wet + S, St = T.getLight() ? S / 2 : S, aux = WAUX[ak] || (WAUX[ak] = { rm: wheelAtlas(wet, St, 'rm'), n: Q === 'baja' && !hero ? null : wheelAtlas(wet, St, 'n') });      // celular: técnicos a la mitad del color
  const m = new THREE.MeshStandardMaterial({ map: wheelAtlas(comp, S, 'map'), roughnessMap: aux.rm, metalnessMap: aux.rm, normalMap: aux.n, normalScale: new THREE.Vector2(.6, .6), roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 1.0 });
  // instanceColor = (desgaste + 2·giro[0..8], ampollas, graining + 2·aplastamiento en mm) por rueda
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTyre; varying float vBlur;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${SQUASH}`).replace('#include <color_vertex>', `vTyre = vec3(0.); vBlur = 0.;
#ifdef USE_INSTANCING_COLOR
 { float b = floor(instanceColor.x * .5), d = floor(instanceColor.z * .5); vTyre = vec3(instanceColor.x - 2. * b, instanceColor.y, instanceColor.z - 2. * d); vBlur = b / 8.; }
#endif
#if defined(USE_COLOR_ALPHA)
 vColor = vec4(color.rgb, 1.);
#elif defined(USE_COLOR)
 vColor = vec4(color.rgb, 1.);
#elif defined(USE_INSTANCING_COLOR)
 vColor = vec4(1.);
#endif`);
    conLuz(s, { a: .9, f: .85 });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vTyre; varying float vBlur;
float tyH(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float tyN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(tyH(i), tyH(i+vec2(1,0)), f.x), mix(tyH(i+vec2(0,1)), tyH(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
if (vBlur > .01) {   // giro rápido: flanco y cara de llanta se promedian a lo largo del arco recorrido
 vec3 acc = vec3(0.);
 if (vMapUv.y < .34) { for (int i = 0; i < 12; i++) acc += texture2D(map, vec2(vMapUv.x + (float(i) - 5.5) / 12. * .5 * vBlur, vMapUv.y), 1.2 * vBlur).rgb; float ff = vMapUv.y / .34, txt = step(.03, min(ff, 1. - ff)) * step(min(ff, 1. - ff), .195); diffuseColor.rgb = mix(acc / 12., vec3(.012), txt * .82 * vBlur); }
 else if (distance(vMapUv, vec2(.25, .70)) < .236) { vec2 c = vMapUv - vec2(.25, .70); for (int i = 0; i < 10; i++) { float a = (float(i) - 4.5) / 10. * 2.0944 * vBlur; acc += texture2D(map, vec2(.25, .70) + mat2(cos(a), sin(a), -sin(a), cos(a)) * c, vBlur).rgb; } diffuseColor.rgb = acc / 10.; }
}
if (vMapUv.y < .34 && vTyre.x + vTyre.y + vTyre.z > .003) {
 float f = vMapUv.y / .34, tr = smoothstep(.25, .30, f) * (1. - smoothstep(.70, .75, f)), sh = smoothstep(.12, .19, abs(f - .5));
 float a = tyN(vec2(vMapUv.x * 90., f * 220.)), b = tyN(vec2(vMapUv.x * 260., f * 46.)), c = tyN(vec2(vMapUv.x * 210., f * 60.) + 7.);
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.052, .049, .046) * (.55 + .9 * a), tr * vTyre.x * .85);
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10, .095, .09), tr * vTyre.z * (.35 + .65 * sh) * smoothstep(.55, .8, b) * .8);
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.004), tr * smoothstep(.93 - vTyre.y * .16, .97 - vTyre.y * .12, c) * step(.01, vTyre.y) * .8);
}`);
  };
  m.customProgramCacheKey = () => 'fu-rueda-v3';
  return (WMAT[k] = share(m));
}

// ======================================================================================
// MONTAJE
// ======================================================================================
let CONTACT_GEO = null; const CONTACT = {};
const contactGeo = () => CONTACT_GEO || (CONTACT_GEO = share(new THREE.PlaneGeometry(3.6, 7.6).rotateX(-Math.PI / 2).rotateY(Math.PI)));
function contactMat(kit) {
  if (CONTACT[kit.cat]) return CONTACT[kit.cat];
  const W = 256, H = 540, [c, x] = T.makeCanvas(W, H), k = W / 3.6, X = v => W / 2 - v * k, Y = v => H / 2 - v * k, ax = kit.axles;    // arriba del lienzo = morro; el coche es simétrico
  const soft = (w, z0, z1, a, blur) => { x.save(); x.shadowColor = `rgba(0,0,0,${a})`; x.shadowBlur = blur * k; x.shadowOffsetX = 2000; x.fillStyle = '#000'; x.fillRect(X(w / 2) - 2000, Y(z0), w * k, (z0 - z1) * k); x.restore(); };
  soft(1.75, 2.35, -2.45, .50, .85); soft(1.70, -1.35, -2.55, .42, .50);     // penumbra ancha: lo que tapa el coche entero, más cargada detrás
  soft(1.45, .95, -2.25, .62, .34); soft(1.15, .75, -2.0, .55, .16); soft(.34, 2.6, .9, .40, .22); soft(1.7, 2.85, 2.45, .30, .20); soft(1.0, -2.0, -2.6, .30, .25);
  for (const [wx, z, w] of [[ax.xf, ax.zf, ax.wf], [-ax.xf, ax.zf, ax.wf], [ax.xr, ax.zr, ax.wr], [-ax.xr, ax.zr, ax.wr]]) for (const [rw, rz, a] of [[w * 1.5, .62, .38], [w * .95, .36, .50], [w * .62, .17, .75], [w * .54, .085, .95]]) {
    x.save(); x.translate(X(wx), Y(z)); x.scale(rw * k, rz * k); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(.55, `rgba(0,0,0,${a * .72})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore();
  }
  return (CONTACT[kit.cat] = share(new THREE.MeshBasicMaterial({ map: share(T.tex(c, { wrap: false, srgb: true })), color: '#000', transparent: true, opacity: .92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
}
const IDENT = new THREE.Matrix4(), STW = { pos: V(0, .640, .392), rx: .30 };
const PIVOTS = { F1: { fwl: V(.10, .13, 2.66), fwr: V(-.10, .13, 2.66), rw: V(0, .42, -2.32) }, F2: { fwl: V(.10, .13, 2.32), fwr: V(-.10, .13, 2.32), rw: V(0, .42, -2.20) } };
// Malla de sombra: en la imagen no dibuja nada (rango vacío) y sólo abre su rango mientras se rellena el mapa de sombras
const SHADOW_GEO = new WeakMap(); let SHADOW_MAT = null;
function shadowProxy(geo, n = 0) {
  let g = SHADOW_GEO.get(geo);
  if (!g) { g = new THREE.BufferGeometry(); g.setIndex(geo.index); g.setAttribute('position', geo.attributes.position); g.setDrawRange(0, 0); if (!geo.boundingSphere) geo.computeBoundingSphere(); g.boundingSphere = geo.boundingSphere.clone(); SHADOW_GEO.set(geo, share(g)); }
  SHADOW_MAT ||= share(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  const m = n ? new THREE.InstancedMesh(g, SHADOW_MAT, n) : new THREE.Mesh(g, SHADOW_MAT); m.castShadow = true; m.userData.shadowProxy = true;
  m.onBeforeShadow = () => g.setDrawRange(0, Infinity); m.onAfterShadow = () => g.setDrawRange(0, 0); return m;
}
// Nivel de detalle por tamaño en pantalla, con histéresis; sólo los rivales más cercanos pueden usar 'hi'.
// Las cámaras auxiliares (reflejo del asfalto mojado) dibujan medio o lejano y no alteran el nivel de la imagen principal
const HI_MAX = { baja: 0, media: 1, alta: 2, ultra: 3 }, NEAR = [];
const _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3();
function carLod(lod, wl, MID, FAR, rival) {
  const me = { d: 1e9, t: 0 }, max = HI_MAX[T.getQuality()] ?? 2, show = l => { for (const o of [lod, wl]) o.levels.forEach((q, i) => { q.object.visible = i === l; }); };
  lod.layers.enableAll(); wl.layers.enableAll(); wl.autoUpdate = false;
  lod.update = cam => {
    const d = _p1.setFromMatrixPosition(cam.matrixWorld).distanceTo(_p2.setFromMatrixPosition(lod.matrixWorld)) * (cam.fov ? Math.tan(cam.fov * Math.PI / 360) / .466 : 1) / (cam.zoom || 1);
    if (cam.layers.mask !== 1) { show(d < 20 ? 1 : 2); return; }
    const c = lod._currentLevel, now = performance.now(); let l = d < MID * (c === 0 ? 1.12 : 1) ? 0 : d < FAR * (c <= 1 ? 1.12 : 1) ? 1 : 2;
    if (rival) {
      if (!me.t) NEAR.push(me); me.d = d * (c === 0 ? .88 : 1); me.t = now;
      if (l === 0) { let k = 0; for (let i = NEAR.length - 1; i >= 0; i--) { const q = NEAR[i]; if (now - q.t > 6000) { q.t = 0; NEAR.splice(i, 1); } else if (q !== me && q.d < me.d) k++; } if (k >= max) l = 1; }
    }
    lod._currentLevel = wl._currentLevel = l; show(l);
  };
}
// luz de lluvia y luces de las placas: matriz de LED redondos sobre fondo negro; de lejos se funden en su promedio
const ledDots = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec2 g = abs(vObj.x) > .3 ? vec2(.5, (vObj.y - .69) / .0147) : vec2((vObj.x + .043) / .0172, (vObj.y - .297) / .0165);
  float d = length(fract(g) - .5), w = max(fwidth(g.x), fwidth(g.y)), m = mix(smoothstep(.40, .26, d) * 1.7, .72, smoothstep(.35, .9, w));
  totalEmissiveRadiance *= m; diffuseColor.rgb *= .25 + .75 * m; }`);
};
export function buildGlbCar(kit, team, opts, dep) {
  const HERO = !!opts.hero && glbReady(kit.cat, true), S = dep.shared, st = dep.st, ax = kit.axles;
  const TM = paintV2(kit, team, st, { livery: opts.livery || null, player: !!opts.isPlayer, hero: HERO, numFont: dep.numFont });
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const rainMat = new THREE.MeshStandardMaterial({ color: '#2a0404', emissive: '#ff0501', emissiveIntensity: 1, roughness: .35 });
  const exhaustMat = new THREE.MeshBasicMaterial({ color: '#1a0a04', side: THREE.DoubleSide });
  rainMat.customProgramCacheKey = () => 'fu-led'; rainMat.onBeforeCompile = ledDots;
  const mats = { carbon: carbonV2(HERO, kit.cat, team.id, HERO || T.getQuality() !== 'baja' && (!!opts.isPlayer || !T.getLight())), carbonLejos: carbonV2(HERO, kit.cat, team.id, HERO), trim: trimV2(HERO, kit.cat, team.id), light: rainMat, exhaust: exhaustMat };
  const travel = new THREE.InstancedBufferAttribute(new Float32Array([32896, 32896, 0]), 3);
  const level = (lod, paint) => {
    const g = new THREE.Group(), L = kit.level(lod); g.userData.lod = lod;
    for (const k in L) {
      const m = k === 'carbon' || k === 'trim' || k === 'paint' ? new THREE.InstancedMesh(L[k].geo, k === 'paint' ? paint : k === 'carbon' && lod === 'mid' ? mats.carbonLejos : mats[k], 1) : new THREE.Mesh(L[k].geo, mats[k]);
      if (m.isInstancedMesh) { m.setMatrixAt(0, IDENT); m.instanceColor = travel; m.boundingSphere = L[k].geo.boundingSphere; }     // instanceColor = recorrido de las 4 ruedas y apertura de los flaps (dress)
      m.castShadow = HERO && (k === 'paint' || k === 'carbon'); m.receiveShadow = k !== 'light' && k !== 'exhaust'; m.userData.role = k; m.userData.entry = L[k]; g.add(m);
    }
    return g;
  };
  const [MID, FAR] = dep.lodDist, top = HERO ? 'hero' : 'hi';
  // Baja: el nivel cercano usa la malla media (12 000 triángulos en vez de 46 000)
  const lod = new THREE.LOD(); lod.addLevel(level(!HERO && T.getQuality() === 'baja' ? 'mid' : top, TM.hi), 0, .08); lod.addLevel(level('mid', TM.lo), MID, .08);
  const far = new THREE.InstancedMesh(kit.lods.far.paint.geo, TM.lo, 1); far.setMatrixAt(0, IDENT); far.instanceColor = travel; far.boundingSphere = kit.lods.far.paint.geo.boundingSphere; far.castShadow = HERO; lod.addLevel(far, FAR, .08); body.add(lod);
  if (!HERO) for (const e of opts.isPlayer ? [kit.level('mid').paint, kit.level('mid').carbon] : [kit.lods.far.paint]) body.add(shadowProxy(e.geo));     // la sombra la proyecta una malla ligera

  const compound = compoundName(opts.compound), wm = wheelMat(compound, HERO);
  const brakeGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, .45, .06), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const wheels = [];
  for (const [x, z, w, front] of [[ax.xf, ax.zf, ax.wf, true], [-ax.xf, ax.zf, ax.wf, true], [ax.xr, ax.zr, ax.wr, false], [-ax.xr, ax.zr, ax.wr, false]]) {
    const steer = new THREE.Group(); steer.position.set(x, R_WHEEL - .006, z); const spin = new THREE.Group(); steer.add(spin);
    const glow = new THREE.Mesh(S.brakeDiscGeo, brakeGlowMat); glow.position.x = Math.sign(x) * w * .122; glow.visible = false; steer.add(glow); root.add(steer);
    wheels.push({ steer, spin, glow, front, baseY: R_WHEEL, squash: .006, blur: 0, tw: [0, 0, 0], radius: R_WHEEL, width: w, camber: 0, toe: 0, off: false });
  }
  const g0 = kit.wheel(top), g1 = kit.wheel('mid'), sph = new THREE.Sphere(V(0, R_WHEEL, 0), 2.4);
  const inst = g => { const m = new THREE.InstancedMesh(g, wm, 4); m.castShadow = HERO; m.receiveShadow = true; m.boundingSphere = sph; return m; };
  const a = inst(g0.spin), b = inst(g1.spin), f = inst(g0.fix), wear = new THREE.InstancedBufferAttribute(new Float32Array(12), 3);
  a.instanceColor = b.instanceColor = f.instanceColor = wear; b.instanceMatrix = a.instanceMatrix; f.castShadow = false; a.add(f);
  const disc = new THREE.InstancedMesh(spinDisc(kit.cat), spinMat(), 4); disc.instanceMatrix = a.instanceMatrix; disc.instanceColor = wear; disc.boundingSphere = sph; disc.visible = false; a.add(disc);
  const model = { root, body, wheels, wheelInst: a, fixInst: f, wheelMeshes: [a, b, f], wearAttr: wear, spinDisc: disc, travel, brakeGlowMat, driverOn: true, kit, category: kit.cat, compound, hero: HERO, glb: true };
  dep.syncWheels(model); a.onBeforeRender = () => dep.syncWheels(model);
  const wl = new THREE.LOD(); wl.addLevel(a, 0, .08); wl.addLevel(b, MID, .08); wl.addLevel(new THREE.Object3D(), FAR, .08); root.add(wl);
  if (!HERO) { carLod(lod, wl, MID, FAR, !opts.isPlayer); if (opts.isPlayer) { const q = shadowProxy(g1.spin, 4); q.instanceMatrix = a.instanceMatrix; q.boundingSphere = sph; root.add(q); } }

  // sombra de contacto: bajo el fondo y en cada huella. animateCar la posa sobre el suelo y la abre o cierra según la altura
  const blob = new THREE.Mesh(contactGeo(), contactMat(kit).clone()); blob.material.customProgramCacheKey = () => 'fu-contacto';
  // la carrera mezcla en lineal (HDR): se corrige el alfa para que la penumbra oscurezca lo mismo que se ve al pintarla
  blob.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = 1. - pow(1. - min(diffuseColor.a, .985), 2.4);\n#include <opaque_fragment>'); };
  blob.position.y = .012; blob.renderOrder = 1; blob.userData.blob = true; root.add(blob); model.contact = blob;
  // volante con pivote propio (gira en animateCar); la malla real sólo se separa en el coche del jugador y en el del menú
  const sw = new THREE.Group(); sw.position.copy(STW.pos); sw.rotation.x = STW.rx; body.add(sw); model.steerWheel = sw; model.lod = lod;
  if (HERO || opts.isPlayer) {
    const L = kit.level(top), inv = new THREE.Matrix4().compose(STW.pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(STW.rx, 0, 0)), V(1, 1, 1)).invert();
    for (const k of ['carbon', 'trim']) if (L[k]?.ranges.stw) { const m = new THREE.Mesh(partView(L[k], 'stw'), mats[k]); m.matrixAutoUpdate = false; m.matrix.copy(inv); m.castShadow = false; m.receiveShadow = true; sw.add(m); model.stwOut = true; }
    if (model.stwOut) refresh(model);
  }
  const n = l => Object.keys(kit.level(l)).length, wt = g => (g.spin.index.count + (g.fix ? g.fix.index.count : 0)) / 3 * 4;
  const stats = { hi: { tris: Math.round(kit.tris[top] + wt(g0)), calls: n(top) + 3 }, mid: { tris: Math.round(kit.tris.mid + g1.spin.index.count / 3 * 4), calls: n('mid') + 2 }, far: { tris: Math.round(kit.tris.far), calls: 2 } };
  root.userData.lodStats = stats; model.dirt = TM.dirt; model.wipe = TM.wipe;
  return Object.assign(model, { rainLight: rainMat, exhaust: exhaustMat, lod, stats, materials: { paint: TM.hi, paintLo: TM.lo, carbon: mats.carbon, trim: mats.trim, wheels: wm } });
}

// Cambio de librea en el garaje: se construye el coche nuevo, beginPaintWipe(nuevo, anterior) y setPaintWipe(nuevo, 0→1)
const freePrev = m => { const w = m?.wipe, t = w?.uPrev.value; if (t && t !== m.materials.paint.map && !t.userData?.shared) t.dispose(); if (w) w.uPrev.value = m.materials.paint.map; };
export function beginPaintWipe(model, prev) {
  if (!model?.wipe || !prev?.materials?.paint?.map || prev.category !== model.category) return false;
  const q = prev.materials.paint, w = model.wipe; if (prev !== model) freePrev(prev);
  w.uPrev.value = q.map; w.uPrevM.value.set(q.roughness, q.metalness, q.clearcoat || 0); w.uWipe.value = 0; return true;
}
export function setPaintWipe(model, k) { const w = model?.wipe; if (!w) return; w.uWipe.value = cl(k); if (k >= 1) freePrev(model); }

export function setCompoundV2(model, compound) {
  const c = compoundName(compound); if (!model?.glb || model.compound === c) return;
  model.compound = c; const m = wheelMat(c, model.hero); for (const w of model.wheelMeshes) w.material = m; model.materials.wheels = m;
}

// malla suelta con el mismo programa que la fundida (instancia única): separar una pieza en carrera no compila nada nuevo
function suelta(model, m, geo) { if (!m.isInstancedMesh) return new THREE.Mesh(geo, m.material); const q = new THREE.InstancedMesh(geo, m.material, 1); q.setMatrixAt(0, IDENT); q.instanceColor = model.travel; q.boundingSphere = geo.boundingSphere; return q; }
// ---- qué tramo del índice dibuja cada malla: [piloto][volante][carrocería+suspensión][alerones]
function refresh(model) {
  for (const lv of model.lod.levels) {
    const g = lv.object; if (!g.userData.lod) continue;
    const near = g.userData.lod === 'hi' || g.userData.lod === 'hero';
    for (const m of g.children) {
      const e = m.userData.entry; if (!e || m.userData.extra) continue;
      const R = e.ranges, end = R.rw || R.fwr || R.fwl || R.susp || R.body, total = end ? end[0] + end[1] : e.geo.index.count, has = q => R[q] ? R[q][1] : 0;
      let s = 0, t = total;
      const outWheel = model.stwOut && near;
      if (!model.driverOn || (outWheel && has('stw'))) s = has('drv');
      if (outWheel) s += s === has('drv') ? has('stw') : 0;
      if (model.split) t -= has('fwl') + has('fwr') + has('rw');
      m.visible = t > s; m.geometry = s === 0 && t === total ? e.geo : t > s ? rangeView(e, s + '-' + t, s, t - s) : m.geometry;
      // volante fuera pero piloto de serie visible: el piloto va en su propia malla
      const need = model.driverOn && outWheel && has('stw') && has('drv');
      if (need && !m.userData.drv) { const d = suelta(model, m, partView(e, 'drv')); d.castShadow = m.castShadow; d.receiveShadow = true; d.userData.extra = true; m.userData.drv = d; }
      if (m.userData.drv) m.userData.drv.visible = need;
    }
    for (const m of g.children.slice()) { const d = m.userData.drv; if (d && d.parent !== g) g.add(d); }
  }
}
/** Muestra u oculta el piloto de serie (casco, visor, mono, guantes, HANS y arneses). El volante y la cabina quedan. */
export function setStockDriverV2(model, visible) { if (!model?.glb || model.driverOn === !!visible) return; model.driverOn = !!visible; refresh(model); }

// ---- daños: separa alerones en mallas propias (mismos buffers) sólo cuando hacen falta
function split(model) {
  if (model.split) return; model.split = { fwl: [], fwr: [], rw: [] };
  for (const lv of model.lod.levels) {
    const g = lv.object; if (!g.userData.lod) continue;
    const piv = {}, src = g.children.slice(), PIVOT = PIVOTS[model.category];
    for (const part of ['fwl', 'fwr', 'rw']) { const p = new THREE.Group(); p.userData.wing = true; p.position.copy(PIVOT[part]); piv[part] = p; g.add(p); model.split[part].push(p); }
    for (const m of src) {
      const e = m.userData.entry; if (!e) continue;
      for (const part of ['fwl', 'fwr', 'rw']) if (e.ranges[part]) { const q = suelta(model, m, partView(e, part)); q.position.copy(PIVOT[part]).negate(); q.castShadow = m.castShadow; q.receiveShadow = true; piv[part].add(q); }
    }
  }
  refresh(model);
}
function unsplit(model) {
  if (!model.split) return; model.split = null;
  for (const lv of model.lod.levels) for (const m of lv.object.children.slice()) if (m.userData.wing) lv.object.remove(m);
  refresh(model);
}
const pose = (list, vis, rx, ry, rz, dy = 0, dz = 0) => { for (const p of list) { p.visible = vis; p.rotation.set(rx, ry, rz); const b = p.userData.base || (p.userData.base = p.position.clone()); p.position.set(b.x, b.y + dy, b.z + dz); } };
export function applyDamageV2(model, d) {
  if (!model?.glb) return;
  const fw = cl(d?.fw || 0), rw = cl(d?.rw || 0), sus = d?.susp || [], off = d?.wheelOff || [];
  // se compara con el último estado sin crear basura en cada fotograma
  let sig = Math.round(fw * 50) + Math.round(rw * 50) * 64; for (let i = 0; i < 4; i++) sig = sig * 11 + Math.round(cl(sus[i] || 0) * 9) + (off[i] ? 1 : 0) * 5e8 * (i + 1);
  if (d?.fwSide) sig += d.fwSide > 0 ? .25 : .5;
  if (sig === model.dmgSig) return; model.dmgSig = sig;
  if (fw > .04 || rw > .04) {
    split(model);
    // el golpe se carga en un lado: lo dice la física (fwSide) o, si no, queda fijo por coche
    const s = d.fwSide ? Math.sign(d.fwSide) : (model.root.id & 1 ? 1 : -1), bad = s > 0 ? 'fwl' : 'fwr', ok = s > 0 ? 'fwr' : 'fwl';
    pose(model.split[bad], fw < .55, .10 * fw, -s * .16 * fw, -s * .24 * fw, -.02 * fw);
    pose(model.split[ok], fw < .88, .05 * fw, s * .06 * fw, s * (fw > .55 ? .13 : .05) * fw, -.01 * fw);
    pose(model.split.rw, rw < .82, -.34 * rw, 0, .16 * rw * s, -.05 * rw, -.03 * rw);
  } else unsplit(model);
  model.wheels.forEach((w, i) => { const k = cl(sus[i] || 0), sg = Math.sign(w.steer.position.x); w.camber = sg * k * .34; w.toe = sg * k * (w.front ? .22 : -.12); w.off = !!off[i]; });
}

// pieza suelta para restos: malla centrada en su propio origen (la animan física/partículas)
const DEB = {};
export function debrisMesh(part, model) {
  const kit = model?.kit || KITS.F1 || KITS.F2, name = { fw: 'fwl', wing: 'fwl', alaDelantera: 'fwl', alaTrasera: 'rw' }[part] || part;
  if (kit && ['fwl', 'fwr', 'rw'].includes(name)) {
    const k = kit.cat + name, e = kit.lods.mid.paint;
    if (!DEB[k] && e.ranges[name]) { const src = partView(e, name), [s, n] = e.ranges[name], g = new THREE.BufferGeometry(), ix = src.index.array.slice(s, s + n), map = new Map(), p = [], q = [], u = [], c = [], o = [];
      for (const i of ix) { if (!map.has(i)) { map.set(i, p.length / 3); const A = src.attributes; p.push(A.position.getX(i), A.position.getY(i), A.position.getZ(i)); q.push(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i)); u.push(A.uv.getX(i), A.uv.getY(i)); c.push(1, 1, 1, 1); } o.push(map.get(i)); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); g.setIndex(o); g.center(); g.computeBoundingSphere(); DEB[k] = share(g); }
    if (DEB[k]) { const pl = model?.materials?.paintLo, m = pl ? new THREE.InstancedMesh(DEB[k], pl, 1) : new THREE.Mesh(DEB[k], new THREE.MeshStandardMaterial({ color: '#1b1d21', roughness: .4 })); if (pl) { m.setMatrixAt(0, IDENT); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([32896, 32896, 0]), 3); } m.castShadow = true; return m; }
  }
  if (kit && (name === 'wheel' || name === 'rueda')) { const g = kit.wheel('mid').spin, m = new THREE.InstancedMesh(g, wheelMat(model?.compound || 'medio', false), 1); m.setMatrixAt(0, new THREE.Matrix4().makeScale(kit.axles.wf, 1, 1)); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); m.castShadow = true; return m; }
  return null;
}
