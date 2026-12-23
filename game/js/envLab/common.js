// [envLab] Utilidades comunes del modo de pruebas de entorno (solo desarrollo, ?envlab=1).
// Nada de este directorio se carga en el juego normal.
import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function rand(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// texturas y geometrías compartidas: disposeObject() del juego respeta userData.shared
export function shared(o) { (o.userData ||= {}).shared = true; return o; }

// cámara de LOD (posición del jugador/cámara de juego; en la pasada de sombras cameraPosition es la de la luz)
export const labU = {
  uLabCam: { value: new THREE.Vector3() }
};

// encadena un parche onBeforeCompile manteniendo los anteriores y una clave de programa única
export function addPatch(mat, key, fn) {
  mat.userData.labPatches ||= [];
  if (mat.userData.labPatches.includes(key)) return mat;
  mat.userData.labPatches.push(key);
  const prev = mat.onBeforeCompile, prevKeyFn = mat.customProgramCacheKey;
  const prevKey = prevKeyFn && prevKeyFn !== THREE.Material.prototype.customProgramCacheKey ? prevKeyFn.call(mat) : '';
  mat.onBeforeCompile = (sh, r) => { if (prev) prev.call(mat, sh, r); fn(sh, r); };
  const k = prevKey + '|lab:' + key;
  mat.customProgramCacheKey = () => k;
  mat.needsUpdate = true;
  return mat;
}

// posición de mundo como varying (compatible con instancias)
export function worldPosPatch(mat) {
  return addPatch(mat, 'wp', (sh) => {
    if (sh.vertexShader.includes('vLabWP')) return;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLabWP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 lwp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        lwp = instanceMatrix * lwp;
      #endif
        vLabWP = (modelMatrix * lwp).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLabWP;');
  });
}

// ruido intercalado para fundidos por tramado (sin patrón Bayer visible en fotogramas fijos)
export const CAM_DECL = '\n#ifndef LAB_CAM_DECL\n#define LAB_CAM_DECL\nuniform vec3 uLabCam;\n#endif\n';
export const IGN = 'float labIGN(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';

// recorre materiales de una escena (una vez por material)
export function eachMaterial(root, fn) {
  const seen = new Set();
  root.traverse(o => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) { if (m && !seen.has(m)) { seen.add(m); fn(m, o); } }
  });
}

// geometría por cubos (como Geo del trackBuilder, autónoma)
export class LabGeo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx = 0, ny = 1, nz = 0, u = 0, w = 0, r = 1, g = 1, b = 1) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w); this.c.push(r, g, b); return this.count - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // caja orientada: centro de la base (x, y, z), tamaño (w a lo largo de "ax", h, d a lo largo de "az"), yaw
  box(x, y, z, w, h, d, yaw, col = [1, 1, 1], uvScale = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const N = (nx, nz) => [nx * c + nz * s, -nx * s + nz * c];
    const hw = w / 2, hd = d / 2;
    const faces = [
      [[-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd], [0, 0, 1], w, h],
      [[hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd], [0, 0, -1], w, h],
      [[hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd], [1, 0, 0], d, h],
      [[-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd], [-1, 0, 0], d, h],
      [[-hw, h, hd], [hw, h, hd], [hw, h, -hd], [-hw, h, -hd], [0, 1, 0], w, d],
      [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [0, -1, 0], w, d]
    ];
    for (const [a, b, cc, dd, nn, fu, fv] of faces) {
      let nx, ny = nn[1], nz;
      [nx, nz] = N(nn[0], nn[2]);
      const us = uvScale ? fu / uvScale : 1, vs = uvScale ? fv / uvScale : 1;
      const ids = [a, b, cc, dd].map((q, k) => { const p = P(...q); return this.v(p[0], p[1], p[2], nx, ny, nz, (k === 1 || k === 2) ? us : 0, k >= 2 ? vs : 0, col[0], col[1], col[2]); });
      this.quad(ids[0], ids[1], ids[2], ids[3]);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// textura de lienzo (con mipmaps), en caché de módulo
const texCache = new Map();
export function canvasTex(key, w, h, draw, { srgb = true, wrap = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  shared(t); texCache.set(key, t);
  return t;
}
export function dataTex(key, rgba, w, h, srgb, wrap = true) {
  if (key && texCache.has(key)) return texCache.get(key);
  const t = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  shared(t); if (key) texCache.set(key, t);
  return t;
}

// libera lo propio de un grupo experimental (no toca lo compartido)
export function disposeGroup(root) {
  root.traverse(o => {
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) {
      if (!m || m.userData?.shared) continue;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap']) if (m[k] && !m[k].userData?.shared) m[k].dispose();
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
  });
  root.removeFromParent();
}
