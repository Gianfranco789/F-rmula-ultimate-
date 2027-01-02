// FORMULA ULTIMATE — Luz horneada en Blender (tools/blender/luz_*): un mapa en planta por circuito con cuánto cielo ve cada punto del
// suelo (tribunas, muros, puentes y árboles lo tapan) y cuánta luz de los focos le llega. Los materiales del mundo y de los coches lo leen
// por su posición: una muestra de textura, sin luces nuevas. Sin mapa (Baja, menús, garaje) vale 1 y no cambia nada.
import * as THREE from 'three';
import { LUZ_MAPAS } from './luzMapas.js';

const blanco = new THREE.DataTexture(new Uint8Array([255, Math.round(255 * Math.sqrt(1 / 2.2))]), 1, 1, THREE.RGFormat); blanco.needsUpdate = true;
// uDirecta: cuánto manda el canal de luz directa (focos de noche, sombra de nubes de día) · uFoco: 0 sol … 1 pista iluminada con focos (env.js)
export const LZ = { tLuz: { value: blanco }, uLuz: { value: new THREE.Vector4(0, 0, 0, 0) }, uFoco: { value: 0 }, uDirecta: { value: 0 } };
const cache = new Map();      // sólo guarda el circuito en uso
// la imagen se suelta en cuanto se copian sus dos canales (abierta ocupa unos 10 MB, y son trece circuitos)
const imagen = (id) => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => { console.warn('[luz]', id); r(null); }; im.src = new URL(`../assets/luz/${id}.webp`, import.meta.url).href; });
let pedido = 0;
const vacia = () => { for (const v of cache.values()) v.tex.dispose(); cache.clear(); };
// Es un adorno: si el archivo falta o la red se cuelga, la carrera arranca igual sin él. `listo` se cumple cuando ya está el resto del
// circuito; desde ahí se lo espera un momento más y, si llega tarde, se descarta (no puede pisar el mapa del circuito que se está corriendo).
const GRACIA = 2500;
export async function cargaLuz(id, quality, listo = null) {
  const turno = ++pedido, q = LUZ_MAPAS[id]; if (!q || quality === 'baja') { vacia(); return; } if (cache.has(id)) return; for (const k of cache.keys()) if (k !== id) { vacia(); break; }
  const im = await Promise.race([imagen(id), Promise.resolve(listo).then(() => new Promise(r => setTimeout(r, GRACIA)))]); if (!im || turno !== pedido) return;
  const [x0, z0, sx, sz, w, h, focos] = q, cv = document.createElement('canvas'); cv.width = w; cv.height = h * (focos ? 2 : 1); const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
  const D = c.getImageData(0, 0, w, cv.height).data, n = w * h, U = new Uint8Array(n * 2), uno = Math.round(255 * Math.sqrt(1 / 2.2)); for (let i = 0; i < n; i++) { U[i * 2] = D[i * 4]; U[i * 2 + 1] = focos ? D[(n + i) * 4] : uno; }
  if (!focos && NUBES[id]) nubes(U, w, h, x0, z0, sx, sz, NUBES[id]);
  cv.width = cv.height = 0; const tex = new THREE.DataTexture(U, w, h, THREE.RGFormat); tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true; tex.userData.shared = true;
  cache.set(id, { tex, v: new THREE.Vector4(x0, z0, 1 / sx, 1 / sz), focos: !!focos });
}
// de día el canal de los focos queda libre: ahí van las sombras de las nubes sobre el paisaje (cantidad de cielo cubierto por circuito, como VENUE en env.js)
const NUBES = { silverstone: .52, spa: .5, interlagos: .46, zandvoort: .48, montreal: .4, imola: .42, monza: .36, suzuka: .34, albertpark: .32, montecarlo: .2 };
function nubes(U, w, h, x0, z0, sx, sz, q) {
  const H = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, N = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return (H(i, j) * (1 - f) + H(i + 1, j) * f) * (1 - g) + (H(i, j + 1) * (1 - f) + H(i + 1, j + 1) * f) * g; };
  const P = 16, gw = Math.ceil(w / P) + 2, gh = Math.ceil(h / P) + 2, G = new Float32Array(gw * gh);      // se calcula cada ~16 m y se interpola: el borde de una nube es ancho
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = x0 + i * P / w * sx, z = z0 + j * P / h * sz, n = N(x / 420 + 7, z / 300) * .6 + N(x / 170, z / 130 + 3) * .28 + N(x / 70 + 1, z / 60) * .12; const t = Math.min(1, Math.max(0, (n - (.84 - q * .62)) / .13)); G[j * gw + i] = 1 - .58 * t * t * (3 - 2 * t); }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = i / P, b = j / P, k = a | 0, l = b | 0, f = a - k, g = b - l, o = l * gw + k, v = (G[o] * (1 - f) + G[o + 1] * f) * (1 - g) + (G[o + gw] * (1 - f) + G[o + gw + 1] * f) * g; U[(j * w + i) * 2 + 1] = 255 * Math.sqrt(v / 2.2) + .5; }
}
export const luzDe = (id) => cache.get(id) || null;
// antes de dibujar cada escena: la de carrera usa su mapa; menús, garaje y podio, ninguno
export function usaLuz(scene) { const l = scene.userData.luz; LZ.tLuz.value = l ? l.tex : blanco; if (l) LZ.uLuz.value.copy(l.v); else LZ.uLuz.value.set(0, 0, 0, 0); LZ.uFoco.value = scene.userData.foco || 0; LZ.uDirecta.value = l ? l.focos ? LZ.uFoco.value : scene.userData.nubes ?? 1 : 0; }

export const LUZ_FS = 'uniform sampler2D tLuz; uniform vec4 uLuz; uniform float uFoco, uDirecta;\n';
// a: fuerza del cielo tapado · f: fuerza de los focos
// extra: GLSL que también usa la luz de ese punto (lf)
export const luzAplica = (pos, a = 1, f = 1, extra = '') => `{ vec2 lz = texture2D(tLuz, (${pos} - uLuz.xy) * uLuz.zw).rg; float lf = mix(1., lz.g * lz.g * 2.2, uDirecta * ${f.toFixed(2)}), la = mix(1., lz.r, ${a.toFixed(2)});
 reflectedLight.directDiffuse *= lf; reflectedLight.directSpecular *= lf; float li = la * mix(1., .4 + .6 * lf, uFoco); reflectedLight.indirectDiffuse *= li; reflectedLight.indirectSpecular *= mix(la, li, .5);
 #ifdef USE_CLEARCOAT
 clearcoatSpecularDirect *= lf; clearcoatSpecularIndirect *= mix(1., la, .7);
 #endif
 ${extra}
}`;
// añade el mapa a un material cualquiera; fuera: metros que se aparta el punto de lectura en el sentido de la normal (paredes)
export function conLuz(sh, { a = 1, f = 1, fuera = 0 } = {}) {
  Object.assign(sh.uniforms, LZ);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLz;').replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 lzP = vec4(transformed, 1.); vec3 lzN = ${fuera ? 'objectNormal' : 'vec3(0.)'};
#ifdef USE_BATCHING
 lzP = batchingMatrix * lzP; lzN = mat3(batchingMatrix) * lzN;
#endif
#ifdef USE_INSTANCING
 lzP = instanceMatrix * lzP; lzN = mat3(instanceMatrix) * lzN;
#endif
 vLz = (modelMatrix * lzP).xz${fuera ? ` + normalize(mat3(modelMatrix) * lzN + 1e-5).xz * ${fuera.toFixed(2)}` : ''}; }`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLz;\n' + LUZ_FS).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + luzAplica('vLz', a, f));
}
