// FORMULA ULTIMATE — Cargador de modelos y texturas creados en Blender (game/assets/).
// Los .glb salen de tools/blender/*.py (Blender 5.3) y se comprimen con meshopt + WebP (tools/blender/build.sh).
// Si un modelo no se puede cargar, get() devuelve null y quien lo usa mantiene su versión procedural:
// el juego nunca se queda sin coche ni sin circuito.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = new URL('../assets/', import.meta.url).href;
const cache = new Map();      // nombre → { promise, value }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
// las texturas de dentro del .glb se cargan como <img> (blob:) y no con fetch(blob:), que algunos visores con CSP bloquean
loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'FU_texturas_img' }; });

// los recursos de aquí se comparten entre carreras: disposeObject() los respeta
export function markShared(root) {
  root.traverse(o => {
    if (o.geometry) o.geometry.userData.shared = true;
    for (const m of [].concat(o.material || [])) {
      m.userData.shared = true;
      for (const k in m) if (m[k]?.isTexture) (m[k].userData ||= {}).shared = true;
    }
  });
  return root;
}

function once(key, start) {
  if (!cache.has(key)) {
    const e = { value: null };
    e.promise = start().then(v => (e.value = v), err => { console.warn('[assets]', key, err?.message || err); cache.delete(key); return null; });
    cache.set(key, e);
  }
  return cache.get(key).promise;
}

// 'car_f1' → carga assets/car_f1.glb una sola vez. Devuelve { scene, nodes, animations } o null.
export const loadModel = (name) => once(name, async () => {
  const gltf = await loader.loadAsync(BASE + name + '.glb');
  const nodes = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.name) nodes[o.name] = o; });
  markShared(gltf.scene);
  return { scene: gltf.scene, nodes, animations: gltf.animations };
});

// textura suelta (WebP/PNG/JPG), p. ej. un mapa de luz horneado
// 'baja' | 'media' usan las versiones livianas de assets/m/ (tools/texturas-ligeras.py): menos descarga y mucha menos memoria al abrirlas.
// Las del suelo solo en Baja: en Media se ven de cerca y van completas.
const LIG = /^(people_(cara_\d+|mask|n)|world_(arboles|gente))\.webp$/, SUELO = /^(world_\w+_[cn]|people_frente_\d+)\.webp$/;
// En el celular, la tela, las máscaras de la ropa, los árboles y el público van siempre livianos (67 MB menos): en esa pantalla no se distinguen. Las caras no se tocan.
const ROPA = /^(people_(mask|n|orm)|world_(arboles|gente|(grava|hierba|arena)_n))\.webp$/;      // relieve del suelo (mapa técnico): a la mitad del color
let nivel = 'alta', celular = false; export const setTexNivel = q => { nivel = q; }, setTexCelular = v => { celular = v; };
const cual = f => (nivel === 'baja' || nivel === 'media') && LIG.test(f) || nivel === 'baja' && SUELO.test(f) || celular && ROPA.test(f) ? 'm/' + f : f;
export const loadTexture = (file, { srgb = true, flipY = false } = {}) => once(file = cual(file), async () => {
  const t = await texLoader.loadAsync(BASE + file);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flipY;
  (t.userData ||= {}).shared = true;
  return t;
});

export const getModel = (name) => cache.get(name)?.value || null;

// carga varios a la vez; onProgress(0..1)
export async function preload(names, onProgress) {
  let done = 0;
  return Promise.all(names.map(n => loadModel(n).then(v => { onProgress?.(++done / names.length); return v; })));
}
