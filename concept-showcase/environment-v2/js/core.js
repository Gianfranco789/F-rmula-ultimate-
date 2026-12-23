// Núcleo del Environment Showcase V2: utilidades, texturas, mapas de entorno, parches de sombreado.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ASSETS = '/concept-showcase/assets/';
export const ctx = { renderer: null, pmrem: null, quality: 'high', aniso: 8 };

// ---------------------------------------------------------------- matemáticas / ruido
export function rand(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function hash2(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); n += a; a *= .5; f *= 2.03; } return s / n; }

// ---------------------------------------------------------------- texturas
const texCache = new Map();
export function shared(t) { t.userData.shared = true; return t; }
export function canvasTex(key, w, h, draw, { srgb = true, repeat = null, wrap = true, mips = true } = {}) {
  if (key && texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  draw(g, w, h, c);
  const t = new THREE.CanvasTexture(c);
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ctx.aniso;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  if (key) { shared(t); texCache.set(key, t); }
  return t;
}
const loader = new THREE.TextureLoader();
const clonesOf = new Map(); // clones creados antes de que cargue la imagen → se suben al llegar
export function loadTex(path, srgb = true) {
  if (texCache.has(path)) return texCache.get(path);
  const t = loader.load(ASSETS + path, () => { for (const c of clonesOf.get(t) || []) c.needsUpdate = true; clonesOf.delete(t); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ctx.aniso;
  shared(t); texCache.set(path, t);
  return t;
}
// conjunto PBR CC0 de concept-showcase/assets/pbr
export function pbr(name) {
  return {
    map: loadTex(`pbr/${name}_diff.jpg`, true),
    normalMap: loadTex(`pbr/${name}_nor_gl.jpg`, false),
    roughnessMap: loadTex(`pbr/${name}_rough.jpg`, false)
  };
}
export function withRepeat(set, rx, ry = rx) {
  const out = {};
  for (const k in set) {
    const base = set[k], t = base.clone(); t.repeat.set(rx, ry); shared(t); out[k] = t;
    if (base.image && base.image.width) t.needsUpdate = true;
    else { if (!clonesOf.has(base)) clonesOf.set(base, []); clonesOf.get(base).push(t); }
  }
  return out;
}
const hdrCache = new Map();
export function loadEnv(name) {
  if (hdrCache.has(name)) return hdrCache.get(name);
  const p = new Promise((res, rej) => {
    new RGBELoader().load(ASSETS + 'hdris/' + name, (eq) => {
      eq.mapping = THREE.EquirectangularReflectionMapping;
      const env = ctx.pmrem.fromEquirectangular(eq).texture;
      shared(eq); shared(env);
      res({ env, bg: eq });
    }, undefined, rej);
  });
  hdrCache.set(name, p);
  return p;
}
// entorno nocturno para reflejos: cielo oscuro + fuentes de luz (focos / ciudad) → PMREM
export function nightEnv(key, { sky = '#0b1020', horizon = '#1c1a22', lamps = '#fff0d8', city = 0, lampN = 14, lampI = 30 } = {}) {
  if (texCache.has('env_' + key)) return texCache.get('env_' + key);
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { a: { value: new THREE.Color(sky) }, b: { value: new THREE.Color(horizon) }, c: { value: city } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 a,b; uniform float c; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 col = mix(b, a, smoothstep(-.05,.5,h)); col += vec3(1.,.55,.25)*c*exp(-abs(h)*14.)*.6; if(h<0.) col*=.25; gl_FragColor = vec4(col,1.); }'
  });
  s.add(new THREE.Mesh(geo, mat));
  const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(lamps).multiplyScalar(lampI) });
  for (let i = 0; i < lampN; i++) {
    const a = i / lampN * Math.PI * 2, m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, .3), lm);
    m.position.set(Math.cos(a) * 30, 9 + (i % 3) * 2, Math.sin(a) * 30); m.lookAt(0, 0, 0); s.add(m);
  }
  const t = ctx.pmrem.fromScene(s, 0.02).texture;
  geo.dispose(); mat.dispose(); lm.dispose();
  shared(t); texCache.set('env_' + key, t);
  return t;
}

// ---------------------------------------------------------------- geometría
export function merge(geos) {
  const g = mergeGeometries(geos.map(x => x.index ? x.toNonIndexed() : x), false);
  geos.forEach(x => x.dispose());
  return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
// caja orientada: centro, tamaño, rotación (yaw/pitch/roll), color de vértice opcional
export function box(w, h, d, x, y, z, ry = 0, rx = 0, rz = 0, col = null) {
  const g = new THREE.BoxGeometry(w, h, d);
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  if (col) paint(g, col);
  return g;
}
export function paint(g, col) {
  const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// viga entre dos puntos (perfil cuadrado)
export function beam(a, b, t = .2, col = null) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.BoxGeometry(t, L, t);
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  _m.compose(_p.addVectors(a, b).multiplyScalar(.5), _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  if (col) paint(g, col);
  return g;
}
export function tube(a, b, r0, r1, seg = 6, col = null) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  _m.compose(_p.addVectors(a, b).multiplyScalar(.5), _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  if (col) paint(g, col);
  return g;
}

// ---------------------------------------------------------------- materiales
export function std(color, roughness = .8, metalness = 0, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}
// apila parches onBeforeCompile con clave de caché combinada
export function addPatch(mat, key, fn) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); fn(sh, r); };
  const k = prevKey + '|' + key;
  mat.customProgramCacheKey = () => k;
  mat.needsUpdate = true;
  return mat;
}
// posición de mundo como varying (compatible con instancias)
export function worldPosPatch(mat) {
  if (mat.userData.wp) return mat;
  mat.userData.wp = true;
  return addPatch(mat, 'wp', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLWP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 lwp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        lwp = instanceMatrix * lwp;
      #endif
        vLWP = (modelMatrix * lwp).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLWP;');
  });
}

// ---------------------------------------------------------------- campo de focos (iluminación nocturna)
// Decenas de proyectores sin coste por luz de Three: cada material Standard afectado itera los focos en el
// fragment shader (cono + atenuación + difuso y especular sobre el albedo real) → charcos de luz y zonas oscuras.
export class LampField {
  constructor(max = 48) {
    this.max = max; this.n = 0;
    this.uniforms = {
      uLampP: { value: Array.from({ length: max }, () => new THREE.Vector4()) },  // xyz pos, w intensidad
      uLampD: { value: Array.from({ length: max }, () => new THREE.Vector4()) },  // xyz dirección, w cos(cono exterior)
      uLampC: { value: Array.from({ length: max }, () => new THREE.Color()) },
      uLampN: { value: 0 }, uLampGain: { value: 1 }, uLampSpec: { value: 1 }
    };
  }
  add(pos, dir, color = '#fff0dc', intensity = 1, outerDeg = 48) {
    if (this.n >= this.max) return false;
    const i = this.n++;
    this.uniforms.uLampP.value[i].set(pos.x, pos.y, pos.z, intensity);
    const d = dir.clone().normalize();
    this.uniforms.uLampD.value[i].set(d.x, d.y, d.z, Math.cos(THREE.MathUtils.degToRad(outerDeg)));
    this.uniforms.uLampC.value[i].set(color);
    this.uniforms.uLampN.value = this.n;
    return true;
  }
  patch(mat) {
    if (mat.userData.lamps) return mat;
    mat.userData.lamps = true;
    worldPosPatch(mat);
    const U = this.uniforms, MAX = this.max;
    return addPatch(mat, 'lamps' + MAX, (sh) => {
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        #define LAMP_MAX ${MAX}
        uniform vec4 uLampP[LAMP_MAX]; uniform vec4 uLampD[LAMP_MAX]; uniform vec3 uLampC[LAMP_MAX];
        uniform int uLampN; uniform float uLampGain; uniform float uLampSpec;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 wN = inverseTransformDirection(normal, viewMatrix);
          vec3 wV = normalize(cameraPosition - vLWP);
          float rgh = clamp(material.roughness, .06, 1.);
          float sh = 2. / (rgh * rgh * rgh * rgh) - 2.;
          vec3 accD = vec3(0.), accS = vec3(0.);
          for (int i = 0; i < LAMP_MAX; i++) {
            if (i >= uLampN) break;
            vec3 Lv = uLampP[i].xyz - vLWP; float d2 = dot(Lv, Lv); float d = sqrt(d2); vec3 L = Lv / d;
            float cs = dot(-L, uLampD[i].xyz);
            float spot = smoothstep(uLampD[i].w, mix(uLampD[i].w, 1., .55), cs);
            if (spot <= 0.) continue;
            float att = spot * uLampP[i].w * 900. / (d2 + 60.);
            float ndl = max(dot(wN, L), 0.);
            vec3 H = normalize(L + wV);
            accD += uLampC[i] * att * ndl;
            accS += uLampC[i] * att * ndl * pow(max(dot(wN, H), 0.), sh) * (sh + 8.) / 25.;
          }
          reflectedLight.directDiffuse += accD * BRDF_Lambert(material.diffuseColor) * uLampGain;
          reflectedLight.directSpecular += accS * material.specularColor * .25 * uLampGain * uLampSpec;
        }`);
    });
  }
}

// ---------------------------------------------------------------- fundido de LOD por tramado (sin "popping")
// Atributo por instancia aFade = (umbral, modo): modo 0 conserva píxeles con bayer < umbral, modo 1 los
// complementarios → dos LOD en transición se reparten la pantalla píxel a píxel y nunca se ven a la vez.
export const lodUniforms = { uLodTint: { value: 0 }, uLodCol: { value: new THREE.Color(1, 1, 1) } };
export function ditherPatch(mat, lodColor) {
  const tint = { value: new THREE.Color(lodColor) };
  return addPatch(mat, 'dither', (sh) => {
    sh.uniforms.uLodTint = lodUniforms.uLodTint; sh.uniforms.uLodCol = tint;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aFade; varying vec2 vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vFade; uniform float uLodTint; uniform vec3 uLodCol;
      // ruido de gradiente intercalado (menos patrón visible que Bayer 4×4 en fotogramas fijos)
      float bayer4(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { float b = bayer4(gl_FragCoord.xy); if (vFade.y < .5) { if (b >= vFade.x) discard; } else { if (b < vFade.x) discard; } }`)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uLodCol, uLodTint * .6);');
  });
}

// ---------------------------------------------------------------- cielo nocturno (gradiente, resplandor, estrellas)
export function nightSky({ zenith = '#060a18', horizon = '#1a1d2e', glow = '#3a2a22', glowStr = .6, stars = 1, radius = 4000 } = {}) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zc: { value: new THREE.Color(zenith) }, hc: { value: new THREE.Color(horizon) }, gc: { value: new THREE.Color(glow) }, gs: { value: glowStr }, st: { value: stars } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 zc,hc,gc; uniform float gs,st; varying vec3 vD;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){ vec3 d = normalize(vD); float h = d.y;
        vec3 col = mix(hc, zc, pow(smoothstep(-.02, .6, h), .7));
        col += gc * gs * exp(-max(h, 0.) * 9.) ;
        vec3 q = d * 260.; vec3 c = floor(q); float s = h3(c); vec3 fq = fract(q) - .5;
        float pt = smoothstep(.22, .0, length(fq)) * step(.996, s) * smoothstep(.02, .25, h);
        col += vec3(.8,.85,1.) * pt * st * (.35 + (s - .996) * 160.);
        if (h < 0.) col = mix(hc, hc * .5, smoothstep(0., -.2, h));
        gl_FragColor = vec4(col, 1.); }`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

// ---------------------------------------------------------------- fachadas con ventanas (día y noche)
// Tesela = 16 vanos × 24 plantas (vano 3 m, planta 3.6 m) → 48 × 86.4 m sin repetición visible.
export function facadeTex(seed = 1, { glass = '#2a3440', frame = '#9aa3ad', lit = .45, warm = .6, style = 'grid' } = {}) {
  const key = `fac_${seed}_${glass}_${lit}_${warm}_${style}`;
  if (texCache.has(key)) return texCache.get(key);
  const W = 512, H = 1024, BX = 16, BY = 24, r = rand(seed);
  const map = document.createElement('canvas'); map.width = W; map.height = H;
  const em = document.createElement('canvas'); em.width = W; em.height = H;
  const g = map.getContext('2d'), e = em.getContext('2d');
  g.fillStyle = frame; g.fillRect(0, 0, W, H);
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  const bw = W / BX, bh = H / BY;
  let floorLit = 0;
  for (let y = 0; y < BY; y++) {
    floorLit = r() < .25 ? r() * .6 : lit + (r() - .5) * .3; // plantas enteras apagadas/encendidas (oficinas)
    const tone = r();
    for (let x = 0; x < BX; x++) {
      const px = x * bw, py = y * bh;
      const mx = style === 'band' ? 1 : 3, my = style === 'band' ? 7 : 5;
      const gv = .75 + r() * .4;
      const gc = new THREE.Color(glass).multiplyScalar(gv);
      g.fillStyle = `#${gc.getHexString()}`; g.fillRect(px + mx, py + my, bw - mx * 2, bh - my * 2);
      // reflejo de cielo vertical en el vidrio
      const gr = g.createLinearGradient(0, py, 0, py + bh); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(px + mx, py + my, bw - mx * 2, bh - my * 2);
      if (r() < floorLit) {
        const w = r() < warm, k = .55 + r() * .45;
        const c = w ? [255, 196 + r() * 30, 130 + r() * 40] : [190 + r() * 30, 220 + r() * 20, 255];
        e.fillStyle = `rgb(${c[0] * k | 0},${c[1] * k | 0},${c[2] * k | 0})`;
        e.fillRect(px + mx, py + my, bw - mx * 2, bh - my * 2);
        if (r() < .3) { e.fillStyle = 'rgba(0,0,0,.6)'; e.fillRect(px + mx, py + my, (bw - mx * 2) * (.3 + r() * .5), bh - my * 2); } // persianas
        g.fillStyle = 'rgba(255,230,190,.18)'; g.fillRect(px + mx, py + my, bw - mx * 2, bh - my * 2);
      }
    }
    if (style === 'band') { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y * bh, W, 5); }
  }
  const mk = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = ctx.aniso; return shared(t); };
  const out = { map: mk(map, true), emissiveMap: mk(em, true), tileW: 48, tileH: 86.4 };
  texCache.set(key, out);
  return out;
}
// caja de edificio con UV en metros (fachadas) y techo plano
export function buildingGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ny > .5) uv.setXY(i, 0.01, 0.01);
    else uv.setXY(i, (nx > .5 ? z + d / 2 : x + w / 2) / 48, (y + h / 2) / 86.4);
  }
  g.translate(0, h / 2, 0);
  return g;
}

// ---------------------------------------------------------------- textura de foco radial y degradados
export function radialTex(key = 'radial', stops = [[0, 1], [.35, .8], [.7, .25], [1, 0]]) {
  return canvasTex(key, 256, 256, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    for (const [o, a] of stops) gr.addColorStop(o, `rgba(255,255,255,${a})`);
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }, { wrap: false });
}

// ---------------------------------------------------------------- liberar escena
export function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of ms) {
      for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.userData.shared) v.dispose(); }
      if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v && v.isTexture && !v.userData.shared) v.dispose(); }
      m.dispose();
    }
    if (o.customDepthMaterial) o.customDepthMaterial.dispose();
    if (o.dispose && o.isReflector) o.dispose();
    if (o.userData.disposeRT) o.userData.disposeRT();
  });
}
