// Texturas procedurales (canvas) — asfalto, pianos, césped, gradas, publicidad, fachadas, agua, vegetación,
// fibra de carbono, neumáticos y partículas. Todo se genera en código (sin assets externos).
import { setTexNivel, setTexCelular } from './assets.js';
import { pintarSocio } from './socios.js';
import * as THREE from 'three';

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

let MAX_ANISO = 8;
export function setMaxAniso(a) { MAX_ANISO = a; }
export function getMaxAniso() { return MAX_ANISO; }
// nivel de calidad global ('baja' | 'media' | 'alta' | 'ultra'): lo fija main.js; lo leen car.js (distancias de LOD)
let QUALITY_LEVEL = 'alta';
export function setQuality(q) { QUALITY_LEVEL = ['baja', 'media', 'alta', 'ultra'].includes(q) ? q : 'media'; setTexNivel(QUALITY_LEVEL); }
export function getQuality() { return QUALITY_LEVEL; }
// Teléfonos: la memoria del navegador es escasa y, si se pasa, el sistema cierra la página. Una textura dibujada en un lienzo vive
// dos veces (lienzo y placa); soltar() vacía el lienzo en cuanto la placa la recibe. Solo para texturas que no se redibujan ni se clonan.
let LIGHT = false;
// suavizado por muestras (MSAA) sólo en computadora: en el teléfono el búfer ×4 ocupaba 64 MB y el borde lo resuelve el pase final
export const conMuestras = () => !LIGHT && (getQuality() === 'alta' || getQuality() === 'ultra');
export function setLight(v) { LIGHT = !!v; setTexCelular(LIGHT); }
export function getLight() { return LIGHT; }
export function soltar(t) {
  if (!LIGHT || !t) return t;
  t.onUpdate = () => { t.onUpdate = null; const c = t.image; if (c?.getContext) { c.width = c.height = 0; t.userData.suelto = true; } }; return t;
}

export function tex(canvas, { repeat = [1, 1], srgb = true, wrap = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = MAX_ANISO;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// Textura con alfa recortado sin halo oscuro: extiende el color de los píxeles opacos a los transparentes
// (el lienzo 2D guarda alfa premultiplicado y pierde el color donde alfa=0 → bordes negros con mipmaps).
export function alphaTex(canvas, { wrapS = false, wrapT = false, srgb = true } = {}) {
  const w = canvas.width, h = canvas.height;
  const nPix = w * h;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  // DataTexture: el origen de filas es abajo; voltear en una sola copia inicial
  // (la dilatación de 4 vecinos es simétrica respecto al reflejo vertical).
  const flip = new Uint8Array(nPix * 4);
  const rowBytes = w * 4;
  for (let y = 0; y < h; y++) {
    flip.set(d.subarray(y * rowBytes, (y + 1) * rowBytes), (h - 1 - y) * rowBytes);
  }
  if (nPix > 0) {
    // state: 0 = sin rellenar, 1 = relleno confirmado, 2 = frontera en curso (pendiente de confirmar)
    const state = new Uint8Array(nPix);
    for (let i = 0; i < nPix; i++) {
      if (flip[(i << 2) + 3] > 8) state[i] = 1;
    }
    const initCap = Math.min(nPix, Math.max(1024, (w + h) * 4));
    let cur = new Int32Array(initCap);
    let nxt = new Int32Array(initCap);
    let curLen = 0;

    // Pasada 0: detectar exactamente L1 (vecinos vacíos de alfa > 8) y promediar sincrónicamente
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const hasUp = y > 0, hasDn = y + 1 < h;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        if (state[i] !== 0) continue;
        let r = 0, g = 0, b = 0, n = 0;
        if (x + 1 < w && state[i + 1] === 1) { const p = (i + 1) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        if (x > 0 && state[i - 1] === 1) { const p = (i - 1) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        if (hasDn && state[i + w] === 1) { const p = (i + w) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        if (hasUp && state[i - w] === 1) { const p = (i - w) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        if (n) {
          const p = i << 2;
          flip[p] = (r / n) | 0;
          flip[p + 1] = (g / n) | 0;
          flip[p + 2] = (b / n) | 0;
          state[i] = 2;
          if (curLen === cur.length) {
            const grown = new Int32Array(Math.min(nPix, cur.length * 2));
            grown.set(cur);
            cur = grown;
          }
          cur[curLen++] = i;
        }
      }
    }
    for (let k = 0; k < curLen; k++) state[cur[k]] = 1;

    // Pasadas 1..11: propagación síncrona por frontera exacta
    for (let pass = 1; pass < 12 && curLen > 0; pass++) {
      let nxtLen = 0;
      for (let k = 0; k < curLen; k++) {
        const i = cur[k];
        const y = (i / w) | 0, x = i - y * w;
        if (nxtLen + 4 > nxt.length && nxt.length < nPix) {
          const grown = new Int32Array(Math.min(nPix, Math.max(nxt.length * 2, nxtLen + 4)));
          grown.set(nxt);
          nxt = grown;
        }
        if (x + 1 < w && state[i + 1] === 0) { state[i + 1] = 2; nxt[nxtLen++] = i + 1; }
        if (x > 0 && state[i - 1] === 0) { state[i - 1] = 2; nxt[nxtLen++] = i - 1; }
        if (y + 1 < h && state[i + w] === 0) { state[i + w] = 2; nxt[nxtLen++] = i + w; }
        if (y > 0 && state[i - w] === 0) { state[i - w] = 2; nxt[nxtLen++] = i - w; }
      }
      if (nxtLen === 0) break;
      for (let k = 0; k < nxtLen; k++) {
        const i = nxt[k];
        const y = (i / w) | 0, x = i - y * w;
        let r = 0, g = 0, b = 0, n = 0;
        if (x + 1 < w && state[i + 1] === 1) { const p = (i + 1) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        if (x > 0 && state[i - 1] === 1) { const p = (i - 1) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        if (y + 1 < h && state[i + w] === 1) { const p = (i + w) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        if (y > 0 && state[i - w] === 1) { const p = (i - w) << 2; r += flip[p]; g += flip[p + 1]; b += flip[p + 2]; n++; }
        const p = i << 2;
        flip[p] = (r / n) | 0;
        flip[p + 1] = (g / n) | 0;
        flip[p + 2] = (b / n) | 0;
      }
      for (let k = 0; k < nxtLen; k++) state[nxt[k]] = 1;
      const tmp = cur; cur = nxt; nxt = tmp;
      curLen = nxtLen;
    }
  }
  const t = new THREE.DataTexture(flip, w, h, THREE.RGBAFormat);
  t.wrapS = wrapS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = wrapT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = MAX_ANISO; t.needsUpdate = true;
  return t;
}

// Ruido de valor tileable para detalles
function valueNoise(w, h, cell, r) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / cell, y0 = Math.floor(fy) % gh, y1 = (y0 + 1) % gh;
    let ty = fy - Math.floor(fy); ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / cell;
      const x0 = Math.floor(fx) % gw, x1 = (x0 + 1) % gw;
      let tx = fx - Math.floor(fx);
      tx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * gw + x0], b = g[y0 * gw + x1], c = g[y1 * gw + x0], d = g[y1 * gw + x1];
      out[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return out;
}
function fbm(w, h, r, octaves = [[64, .5], [32, .25], [16, .15], [8, .1]]) {
  const out = new Float32Array(w * h);
  for (const [cell, amp] of octaves) {
    const n = valueNoise(w, h, cell, r);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
  }
  return out;
}

function normalFromHeight(height, w, h, strength = 2) {
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = height[y * w + ((x - 1 + w) % w)], rr = height[y * w + ((x + 1) % w)];
      const u = height[((y - 1 + h) % h) * w + x], d = height[((y + 1) % h) * w + x];
      const nx = (l - rr) * strength, ny = (u - d) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      img.data[i] = (nx / len * .5 + .5) * 255;
      img.data[i + 1] = (ny / len * .5 + .5) * 255;
      img.data[i + 2] = (nz / len * .5 + .5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ---------- ASFALTO DE PISTA (líneas blancas laterales; la goma de la trazada va en colores de vértice) ----------
export function roadTextures(opts = {}) {
  const W = 512, H = 1024; // ancho de pista x 28 m de largo
  const r = rng(opts.seed || 7);
  // sólo variaciones de tono a escala de metros/decímetros: el árido (mm) lo pone la textura de detalle en el shader
  const base = fbm(W, H, r, [[256, .38], [64, .3], [16, .2], [8, .12]]);
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const height = new Float32Array(W * H);
  const rough = new Uint8ClampedArray(W * H);
  const tone = opts.tone ?? 58;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = base[i];
      const g = tone + (v - .5) * 22 + (r() - .5) * 3;
      height[i] = v * .35;
      rough[i] = Math.max(0, Math.min(255, 205 + (v - .5) * 50));
      const k = i * 4;
      img.data[k] = g * 1.03; img.data[k + 1] = g; img.data[k + 2] = g * .95; img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // parches de reasfaltado y sellado de grietas (serpientes de alquitrán)
  for (let i = 0; i < 5; i++) {
    ctx.globalAlpha = .14 + r() * .1;
    ctx.fillStyle = r() > .4 ? '#141416' : '#4a4a4e';
    const px = r() * W, py = r() * H, pw = 40 + r() * 140, ph = 60 + r() * 260;
    ctx.fillRect(px, py, pw, ph);
  }
  ctx.globalAlpha = .28; ctx.strokeStyle = '#141416'; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.lineWidth = 1 + r() * 1.5;
    ctx.beginPath(); let x = W * (.1 + r() * .8), y = r() * H; ctx.moveTo(x, y);
    const horiz = r() < .6;
    for (let j = 0; j < 7; j++) {
      if (horiz) { x += (r() - .3) * 22; y += (r() - .5) * 10; } else { x += (r() - .5) * 12; y += r() * 22; }
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // líneas laterales blancas
  ctx.globalAlpha = 1;
  const lw = W * (0.25 / 14);
  const edge = W * (0.3 / 14);
  for (const lx of [edge, W - edge - lw]) {
    ctx.fillStyle = '#d8d8d2';
    ctx.fillRect(lx, 0, lw, H);
    ctx.fillStyle = 'rgba(60,60,60,.45)';
    for (let i = 0; i < 260; i++) ctx.fillRect(lx + r() * lw, r() * H, 1 + r() * 3, 1 + r() * 4);
  }
  // bordes exteriores algo más sucios
  const eg = ctx.createLinearGradient(0, 0, W, 0);
  eg.addColorStop(0, 'rgba(70,62,50,.25)'); eg.addColorStop(.06, 'rgba(0,0,0,0)'); eg.addColorStop(.94, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(70,62,50,.25)');
  ctx.fillStyle = eg; ctx.fillRect(0, 0, W, H);

  const [rc, rctx] = makeCanvas(W, H);
  const rimg = rctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const k = i * 4;
    rimg.data[k] = 255; rimg.data[k + 1] = rough[i]; rimg.data[k + 2] = 0; rimg.data[k + 3] = 255;
  }
  rctx.putImageData(rimg, 0, 0);
  rctx.fillStyle = 'rgb(255,140,0)';
  for (const lx of [edge, W - edge - lw]) rctx.fillRect(lx, 0, lw, H);

  const n = normalFromHeight(height, W, H, .45);
  return {
    map: tex(c),
    roughnessMap: tex(rc, { srgb: false }),
    normalMap: tex(n, { srgb: false })
  };
}

// detalle de árido a escala real (1 m por tesela, ~4 mm/píxel): gravilla de 6-14 mm en ligante oscuro.
// Se mezcla en el shader del asfalto; los mipmaps lo funden a gris neutro con la distancia (sin "nieve").
export function asphaltDetail() {
  const W = 256, r = rng(77);
  const lum = new Float32Array(W * W).fill(.42), height = new Float32Array(W * W);
  const fine = fbm(W, W, r, [[32, .5], [8, .3], [2, .2]]);
  for (let i = 0; i < W * W; i++) { lum[i] = .4 + (fine[i] - .5) * .16; height[i] = fine[i] * .15; }
  // piedras: discos irregulares (tileables), cada una con tono propio y cara superior pulida
  for (let k = 0; k < 2600; k++) {
    const cx = r() * W, cy = r() * W, rad = 1.1 + r() * r() * 2.6;
    const tone = .45 + r() * .32, ar = .7 + r() * .6, rot = r() * 3.14;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const R = Math.ceil(rad * 1.4) + 1;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const ux = (dx * ca + dy * sa) / (rad * ar), uy = (-dx * sa + dy * ca) / (rad / ar);
      const d = ux * ux + uy * uy;
      if (d > 1) continue;
      const x = ((Math.floor(cx) + dx) % W + W) % W, y = ((Math.floor(cy) + dy) % W + W) % W, i = y * W + x;
      const hgt = Math.sqrt(1 - d);
      lum[i] = tone * (.82 + hgt * .22);
      height[i] = Math.max(height[i], .25 + hgt * .55);
    }
  }
  const [c, ctx] = makeCanvas(W, W);
  const img = ctx.createImageData(W, W);
  // normalizar a media .5 (neutro al multiplicar ×2 en el shader)
  let mean = 0; for (let i = 0; i < W * W; i++) mean += lum[i]; mean /= W * W;
  for (let i = 0; i < W * W; i++) {
    const v = Math.max(0, Math.min(255, (lum[i] - mean) * 255 * .9 + 128));
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { map: tex(c, { srgb: false }), normalMap: tex(normalFromHeight(height, W, W, 1.6), { srgb: false }) };
}

// asfalto genérico (escapatorias, calles, pit lane)
export function plainAsphalt(seed = 3, tone = 70) {
  const W = 512, H = 512, r = rng(seed);
  const base = fbm(W, H, r, [[128, .4], [32, .3], [8, .2], [2, .1]]);
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const height = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const s = r();
    const agg = s > .93 ? 7 : s < .05 ? -5 : 0;
    const g = tone + (base[i] - .5) * 34 + agg;
    height[i] = base[i] * .5 + (agg > 0 ? .08 : 0) + r() * .03;
    img.data[i * 4] = g; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = g + 2; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { map: tex(c), normalMap: tex(normalFromHeight(height, W, H, 2.5), { srgb: false }) };
}

// ---------- PIANOS ----------
export function kerbTexture(c1 = '#d41c1c', c2 = '#f2f2ee') {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = c1; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = c2; ctx.fillRect(0, 128, 128, 128);
  const r = rng(11);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(20,20,20,${r() * .2})`;
    ctx.fillRect(r() * 128, r() * 256, 1 + r() * 3, 1 + r() * 3);
  }
  // goma acumulada en el lado de la pista
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(0,0,0,.05)'); g.addColorStop(.6, 'rgba(0,0,0,0)'); g.addColorStop(.85, 'rgba(0,0,0,.18)'); g.addColorStop(1, 'rgba(0,0,0,.45)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 256);
  return tex(c);
}
// relieve de estrías transversales del piano
export function kerbNormalTexture() {
  const W = 64, H = 256;
  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = (y % 32) / 32;
    h[y * W + x] = Math.sin(v * Math.PI) ** .5 * .9;
  }
  return tex(normalFromHeight(h, W, H, 6), { srgb: false });
}

// ---------- CÉSPED con franjas de corte ----------
export function grassTexture(seed = 5, hue = [62, 98, 38], stripes = true) {
  const W = 512, H = 512, r = rng(seed);
  const base = fbm(W, H, r, [[128, .45], [32, .3], [4, .25]]);
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const stripe = stripes ? ((Math.floor(y / 128) % 2) ? 1.08 : .93) : 1;
    const v = (.72 + base[i] * .55) * stripe * (.85 + r() * .3);
    img.data[i * 4] = hue[0] * v; img.data[i * 4 + 1] = hue[1] * v; img.data[i * 4 + 2] = hue[2] * v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c);
}

export function gravelTexture(seed = 9, tint = [1, .9, .72]) {
  const W = 256, H = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = `rgb(${150 * tint[0]},${150 * tint[1]},${150 * tint[2]})`; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    const v = 90 + r() * 110;
    ctx.fillStyle = `rgb(${v * tint[0]},${v * tint[1]},${v * tint[2]})`;
    ctx.fillRect(r() * W, r() * H, 1 + r() * 2.5, 1 + r() * 2.5);
  }
  return tex(c);
}

// arena de desierto: ondulaciones de viento
export function sandTexture(seed = 4) {
  const W = 512, H = 512, r = rng(seed);
  const base = fbm(W, H, r, [[128, .5], [32, .3], [4, .2]]);
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const ripple = Math.sin((y + base[i] * 60) / 512 * Math.PI * 2 * 24) * .06;
    const v = .82 + (base[i] - .5) * .3 + ripple + (r() - .5) * .08;
    img.data[i * 4] = 236 * v; img.data[i * 4 + 1] = 190 * v; img.data[i * 4 + 2] = 128 * v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c);
}

export function concreteTexture(seed = 4, tone = 168) {
  const W = 256, H = 256, r = rng(seed);
  const base = fbm(W, H, r, [[64, .5], [16, .3], [2, .2]]);
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const g = tone + (base[i] - .5) * 46;
    img.data[i * 4] = g; img.data[i * 4 + 1] = g * .99; img.data[i * 4 + 2] = g * .96; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, H); ctx.stroke();
  return tex(c);
}

// ---------- PUBLICIDAD (socios oficiales, socios.js) ----------
const BRANDS = Array.from({ length: 12 }, (_, k) => k);
function drawBrand(ctx, k, x, y, w, h) {
  if (pintarSocio(ctx, k, x, y, w, h)) return;
  ctx.fillStyle = '#101218'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#ffffff'; ctx.font = `800 ${h * .4}px "Titillium Web", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('FORMULA ULTIMATE', x + w / 2, y + h * .54, w * .86);
}
function shade(hex, f) {
  const c = new THREE.Color(hex);
  if (f < 0) c.multiplyScalar(1 + f); else c.lerp(new THREE.Color(1, 1, 1), f);
  return '#' + c.getHexString();
}
export function bannerTexture(seed = 1, height = 128) {
  const W = 2048, H = height, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  let x = 0, i = Math.floor(r() * BRANDS.length);
  while (x < W) {
    const w = 512;
    drawBrand(ctx, BRANDS[i++ % BRANDS.length], x, 0, w, H);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + w - 3, 0, 3, H);
    x += w;
  }
  return tex(c);
}

// muro con publicidad (urbano: hormigón abajo; circuito: barrera completa de paneles)
export function wallTexture(seed = 2, style = 'urbano') {
  const W = 2048, H = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  if (style === 'urbano') {
    let x = 0, i = Math.floor(r() * BRANDS.length);
    while (x < W) { drawBrand(ctx, BRANDS[i++ % BRANDS.length], x, 8, 512, 140); x += 512; }
    ctx.fillStyle = '#e8e8e4'; ctx.fillRect(0, 0, W, 8);
    ctx.fillStyle = '#b9b7b0'; ctx.fillRect(0, 148, W, 108);
    for (let k = 0; k < 5000; k++) {
      const g = 140 + r() * 80; ctx.fillStyle = `rgba(${g},${g},${g - 5},.5)`;
      ctx.fillRect(r() * W, 148 + r() * 108, 2, 2);
    }
    for (let k = 0; k < W; k += 256) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(k, 148, 3, 108); }
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 236, W, 20);
  } else {
    // barrera tipo Tecpro: bloques con publicidad
    let x = 0, i = Math.floor(r() * BRANDS.length);
    while (x < W) { drawBrand(ctx, BRANDS[i++ % BRANDS.length], x, 0, 512, 210); x += 512; }
    ctx.fillStyle = '#202226'; ctx.fillRect(0, 210, W, 46);
    for (let k = 0; k < W; k += 128) { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(k, 0, 2, H); }
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(0, 0, W, 4);
  }
  // marcas de roce de neumáticos
  for (let k = 0; k < 18; k++) {
    ctx.fillStyle = `rgba(10,10,10,${.12 + r() * .3})`;
    ctx.fillRect(r() * W, 150 + r() * 70, 30 + r() * 220, 2 + r() * 5);
  }
  return tex(c);
}

export function tyreWallTexture() {
  const W = 512, H = 128;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#121212'; ctx.fillRect(0, 0, W, H);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 12; i++) {
    const cx = i * 44 + (row % 2) * 22 + 10, cy = row * 38 + 30;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 22);
    g.addColorStop(0, '#050505'); g.addColorStop(.5, '#2a2a2a'); g.addColorStop(1, '#0d0d0d');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 21, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#e10600'; ctx.fillRect(0, 0, W, 14);
  ctx.fillStyle = '#ffffff'; for (let i = 0; i < W; i += 64) ctx.fillRect(i, 0, 32, 14);
  return tex(c);
}

export function fenceTexture() {
  const W = 128, H = 128;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(190,196,204,1)'; ctx.lineWidth = 1.6;
  for (let i = -H; i < W + H; i += 16) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + H, 0); ctx.lineTo(i, H); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(150,156,164,1)'; ctx.fillRect(0, 0, W, 3);
  return tex(c);
}

// gradas: filas de público sentado (cada fila = un escalón)
export function crowdTexture(seed = 3, seat = '#2c3340') {
  const W = 1024, H = 512, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#1b1e24'; ctx.fillRect(0, 0, W, H);
  const rows = 16, rh = H / rows;
  const shirt = ['#e10600', '#ffffff', '#1b46d8', '#ffcc00', '#ff6a00', '#151515', '#00a7c7', '#9dff3a', '#7a0010', '#c9a7ff', '#f0f0f0', '#e83e8c', '#2e7d32', '#ff2e63'];
  const skin = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69', '#ffdbac', '#a8693f'];
  for (let row = 0; row < rows; row++) {
    const y0 = row * rh;
    // asiento / escalón
    ctx.fillStyle = seat; ctx.fillRect(0, y0 + rh * .62, W, rh * .38);
    ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(0, y0 + rh * .62, W, 2);
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, y0 + rh - 3, W, 3);
    for (let x = 2; x < W; x += 7 + r() * 2) {
      if (r() < .07) continue;
      const stand = r() < .12;
      const cx = x + r() * 2, top = y0 + rh * (stand ? .02 : .16);
      ctx.fillStyle = shirt[Math.floor(r() * shirt.length)];
      ctx.beginPath(); ctx.ellipse(cx + 3, top + rh * .42, 3.6, rh * .26, 0, 0, 7); ctx.fill();
      ctx.fillStyle = skin[Math.floor(r() * skin.length)];
      ctx.beginPath(); ctx.arc(cx + 3, top + rh * .13, 2.6, 0, 7); ctx.fill();
      if (r() < .3) { ctx.fillStyle = r() < .5 ? '#2a1a10' : '#111'; ctx.fillRect(cx + .5, top + rh * .02, 5, 2); }
      if (stand && r() < .5) { // brazos en alto / bandera
        ctx.fillStyle = shirt[Math.floor(r() * shirt.length)];
        ctx.fillRect(cx - 4, top - rh * .2, 12, 6);
      }
    }
  }
  return tex(c);
}

// fibra de carbono
export function carbonTexture() {
  const W = 256, H = 256;
  const [c, ctx] = makeCanvas(W, H);
  const s = 16;
  for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) {
    const odd = ((x + y) / s) % 2;
    const g = ctx.createLinearGradient(x, y, odd ? x + s : x, odd ? y : y + s);
    g.addColorStop(0, '#0b0b0d'); g.addColorStop(.5, '#26272b'); g.addColorStop(1, '#0b0b0d');
    ctx.fillStyle = g; ctx.fillRect(x, y, s, s);
  }
  return tex(c, { repeat: [6, 6] });
}

// flanco del neumático con texto y franja de compuesto
export function tyreTexture(compound = '#e10600') {
  const W = 1024, H = 128;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#151515'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1d1d1d'); g.addColorStop(.42, '#232323'); g.addColorStop(.46, '#0e0e0e'); g.addColorStop(1, '#141414');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = compound; ctx.fillRect(0, H * .80, W, H * .06);
  ctx.fillStyle = '#f2f2f2';
  ctx.font = 'italic 900 34px "Saira", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 2; i++) {
    ctx.fillText('APEX', i * 512 + 60, H * .64);
    ctx.fillText('P ZERO', i * 512 + 300, H * .64);
  }
  return tex(c);
}

// cielo nocturno: estrellas (se mantiene por compatibilidad)
export function starsTexture() {
  const W = 2048, H = 1024, r = rng(77);
  const [c, ctx] = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#02030a'); g.addColorStop(.45, '#070b1d'); g.addColorStop(.5, '#1b1a35'); g.addColorStop(.53, '#40264a'); g.addColorStop(1, '#0a0a12');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2500; i++) {
    const y = r() * H * .47;
    ctx.fillStyle = `rgba(255,255,255,${r() * .9})`;
    ctx.fillRect(r() * W, y, r() < .05 ? 2 : 1, r() < .05 ? 2 : 1);
  }
  const t = tex(c, { wrap: false });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// ---------- FACHADAS ----------
// style: riviera | hotel | modern | office | tower | desert. El tile cubre bays x floors.
// Devuelve { map, emissiveMap, bays, floors, bayW, floorH } — las UV de la geometría van en metros / (bays*bayW).
// Ventana iluminada con interior: luz de techo, degradado, persianas, mobiliario y siluetas.
// Se pinta en el mapa emisivo (ectx) y, atenuada, en el de color (ctx) para que de cerca no sea un bloque plano.
const ROOM_LIGHTS = ['#ffd08a', '#ffe2b0', '#fff1d6', '#ffc070', '#d8e6ff', '#ffe8c4', '#ffd9a0'];
function roomWindow(ctx, ectx, x, y, w, h, r, k = 1) {
  const col = r() < .08 ? ['#8fb8ff', '#ff9fd0', '#9fffe0'][Math.floor(r() * 3)] : ROOM_LIGHTS[Math.floor(r() * ROOM_LIGHTS.length)];
  const a = (.45 + r() * .55) * k;
  const g = ectx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, col); g.addColorStop(.18, col); g.addColorStop(1, shade(col, -.55));
  ectx.globalAlpha = a; ectx.fillStyle = g; ectx.fillRect(x, y, w, h);
  // tubo de luz en el techo
  ectx.globalAlpha = Math.min(1, a * 1.3); ectx.fillStyle = '#fffaf0';
  if (r() < .6) ectx.fillRect(x + w * (.15 + r() * .2), y + h * .05, w * (.3 + r() * .3), Math.max(1, h * .04));
  // persianas / estores bajados a medias
  if (r() < .45) {
    const f = .15 + r() * .6;
    ectx.globalAlpha = a * .55; ectx.fillStyle = shade(col, -.25); ectx.fillRect(x, y, w, h * f);
    ectx.globalAlpha = a * .5; ectx.fillStyle = '#000';
    for (let yy = y + 2; yy < y + h * f; yy += 2.5) ectx.fillRect(x, yy, w, .7);
  }
  // mobiliario / siluetas a contraluz
  ectx.globalAlpha = .85; ectx.fillStyle = '#000';
  const m = r();
  if (m < .3) { ectx.fillRect(x + w * r() * .5, y + h * .62, w * (.25 + r() * .35), h * .38); }
  else if (m < .45) { const px = x + w * (.2 + r() * .6); ectx.beginPath(); ectx.arc(px, y + h * .5, Math.max(1.2, w * .07), 0, 7); ectx.fill(); ectx.fillRect(px - w * .09, y + h * .58, w * .18, h * .42); }
  else if (m < .6) { const px = x + w * (.1 + r() * .7); ectx.beginPath(); ectx.ellipse(px, y + h * .72, w * .12, h * .16, 0, 0, 7); ectx.fill(); }
  ectx.globalAlpha = 1;
  // versión atenuada en el mapa de color (se ve algo de interior también de día)
  ctx.globalAlpha = .18; ctx.fillStyle = col; ctx.fillRect(x, y + h * .1, w, h * .9); ctx.globalAlpha = 1;
}
// cristal de día: reflejo del cielo en degradado con variación por ventana y cortinas
function dayGlass(ctx, x, y, w, h, r, base = '#33414d') {
  const g = ctx.createLinearGradient(x, y, x + w * .4, y + h);
  const v = (r() - .5) * .16;
  g.addColorStop(0, shade('#a9c4da', v)); g.addColorStop(.45, shade(base, v)); g.addColorStop(1, shade(base, v - .15));
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (r() < .35) { ctx.fillStyle = ['rgba(235,225,205,.75)', 'rgba(210,205,195,.7)', 'rgba(250,245,235,.6)'][Math.floor(r() * 3)]; const cw = w * (.2 + r() * .3); ctx.fillRect(r() < .5 ? x : x + w - cw, y, cw, h); }
  ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, y, w, Math.max(1, h * .04));
}

// style: riviera | hotel | modern | office | tower | desert. El tile cubre bays x floors.
// Devuelve { map, emissiveMap, bays, floors, bayW, floorH } — las UV de la geometría van en metros / (bays*bayW).
export function facadeTexture(style = 'modern', seed = 8, night = false) {
  const r = rng(seed * 31 + style.length);
  const W = 512, H = 512, SC = 2; // lienzo a 1024 px (detalle nítido de cerca), dibujado en coordenadas de 512
  const [c, ctx] = makeCanvas(W * SC, H * SC);
  const [ec, ectx] = makeCanvas(W * SC, H * SC);
  ctx.scale(SC, SC); ectx.scale(SC, SC);
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
  let bays = 4, floors = 6, bayW = 4, floorH = 3.3;
  const bw = () => W / bays, fh = () => H / floors;
  const lit = (x, y, w, h, p = .5) => {
    if (!night || r() > p) return;
    roomWindow(ctx, ectx, x, y, w, h, r, .9);
  };
  if (style === 'riviera' || style === 'hotel') {
    bays = 4; floors = 6; bayW = 3.6; floorH = 3.2;
    ctx.fillStyle = style === 'hotel' ? '#f4f2ec' : '#efe9df'; ctx.fillRect(0, 0, W, H);
    // estuco con manchas de humedad suaves
    for (let i = 0; i < 9000; i++) { const g = 200 + r() * 55; ctx.fillStyle = `rgba(${g},${g * .98},${g * .94},.25)`; ctx.fillRect(r() * W, r() * H, 2, 2); }
    for (let i = 0; i < 10; i++) { const gx = r() * W, gy = r() * H; const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, 30 + r() * 50); gg.addColorStop(0, 'rgba(120,100,80,.08)'); gg.addColorStop(1, 'rgba(120,100,80,0)'); ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H); }
    for (let f = 0; f < floors; f++) {
      const y = f * fh();
      ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(0, y + fh() - 6, W, 6); // cornisa
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(0, y + fh() - 9, W, 3);
      for (let b = 0; b < bays; b++) {
        const x = b * bw();
        const wx = x + bw() * .28, ww = bw() * .44, wy = y + fh() * .18, wh = fh() * .62;
        // marco de piedra
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 5);
        ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(wx - 3, wy + wh, ww + 6, 3);
        dayGlass(ctx, wx, wy, ww, wh, r, '#2a3238');
        // carpintería: dos hojas con travesaño
        ctx.fillStyle = '#e8e4da'; ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh); ctx.fillRect(wx, wy + wh * .32, ww, 1.5);
        lit(wx, wy, ww, wh, .45);
        if (style === 'riviera') {
          // contraventanas (abiertas o cerradas)
          const shut = ['#5f7f62', '#4d6f8a', '#8a6a4a', '#6c7a5a'][Math.floor(r() * 4)];
          ctx.fillStyle = shut;
          if (r() < .3) { ctx.fillRect(wx, wy, ww, wh); ectx.fillStyle = '#000'; ectx.fillRect(wx, wy, ww, wh); }
          else { ctx.fillRect(wx - ww * .45, wy, ww * .42, wh); ctx.fillRect(wx + ww * 1.03, wy, ww * .42, wh); }
          ctx.fillStyle = 'rgba(0,0,0,.25)';
          for (let k = 0; k < 14; k++) ctx.fillRect(wx - ww * .45, wy + k * wh / 14, ww * 1.9, 1);
        }
        // balcón con barandilla y macetas
        if (f > 0 && (style === 'hotel' || r() < .45)) {
          ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fillRect(x + bw() * .12, wy + wh * .62, bw() * .76, 4);
          ctx.fillStyle = 'rgba(30,30,30,.55)';
          for (let k = 0; k < 18; k++) ctx.fillRect(x + bw() * .12 + k * bw() * .76 / 18, wy + wh * .64, 1.2, wh * .36);
          ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x + bw() * .12, wy + wh, bw() * .76, 6);
          if (r() < .5) for (let k = 0; k < 3; k++) { ctx.fillStyle = ['#3f7a3a', '#5a8a3a', '#c0392b', '#e84393'][Math.floor(r() * 4)]; ctx.beginPath(); ctx.arc(x + bw() * (.2 + k * .25 + r() * .08), wy + wh * .6, 4 + r() * 3, 0, 7); ctx.fill(); }
        }
      }
    }
    // planta baja: tiendas con toldos y escaparates
    ctx.fillStyle = '#3a2c22'; ctx.fillRect(0, H - fh() * .9, W, fh() * .9);
    for (let b = 0; b < bays; b++) {
      const aw = ['#b8282b', '#1f4f8a', '#2e6b3a', '#d4a017', '#333'][Math.floor(r() * 5)];
      ctx.fillStyle = aw; ctx.fillRect(b * bw() + 6, H - fh() * .95, bw() - 12, fh() * .22);
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      for (let k = 0; k < 6; k++) ctx.fillRect(b * bw() + 6 + k * (bw() - 12) / 6, H - fh() * .95, (bw() - 12) / 12, fh() * .22);
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(b * bw() + 6, H - fh() * .73, bw() - 12, 3);
      const sx = b * bw() + 14, sy = H - fh() * .7, sw = bw() - 28, sh = fh() * .6;
      const sg = ctx.createLinearGradient(0, sy, 0, sy + sh); sg.addColorStop(0, '#e8dcc4'); sg.addColorStop(1, '#8a7a62');
      ctx.fillStyle = sg; ctx.fillRect(sx, sy, sw, sh);
      ctx.fillStyle = 'rgba(40,30,20,.6)'; for (let k = 0; k < 5; k++) ctx.fillRect(sx + 4 + r() * (sw - 14), sy + sh * (.45 + r() * .3), 6 + r() * 8, sh * .3);
      ctx.fillStyle = '#2a2018'; ctx.fillRect(sx + sw / 2 - 1, sy, 2, sh);
      if (night) { ectx.fillStyle = '#ffcf8a'; ectx.globalAlpha = .8; ectx.fillRect(sx, sy, sw, sh); ectx.globalAlpha = 1; }
    }
  } else if (style === 'desert') {
    bays = 3; floors = 3; bayW = 5; floorH = 4;
    ctx.fillStyle = '#e6cfa6'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 7000; i++) { const g = 190 + r() * 50; ctx.fillStyle = `rgba(${g},${g * .85},${g * .62},.3)`; ctx.fillRect(r() * W, r() * H, 2, 2); }
    for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
      const x = b * bw() + bw() * .3, y = f * fh() + fh() * .22, w = bw() * .4, h = fh() * .6;
      ctx.fillStyle = '#3b2a1c'; ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + w / 2); ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); ctx.lineTo(x + w, y + h); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x - 4, y + h, w + 8, 5);
      // celosía
      ctx.strokeStyle = 'rgba(200,160,110,.55)'; ctx.lineWidth = 1;
      for (let k = 4; k < w; k += 6) { ctx.beginPath(); ctx.moveTo(x + k, y + w / 2); ctx.lineTo(x + k, y + h); ctx.stroke(); }
      if (r() < .6) { ectx.globalAlpha = .9; ectx.fillStyle = '#ffb560'; ectx.fillRect(x + 3, y + w / 2, w - 6, h - w / 2); ectx.globalAlpha = .7; ectx.fillStyle = '#000'; for (let k = 4; k < w; k += 6) ectx.fillRect(x + k, y + w / 2, 1.2, h - w / 2); ectx.globalAlpha = 1; }
    }
    ctx.fillStyle = 'rgba(120,80,40,.3)'; for (let f = 1; f < floors; f++) ctx.fillRect(0, f * fh() - 3, W, 6);
  } else if (style === 'office') {
    bays = 10; floors = 12; bayW = 1.9; floorH = 3.4;
    const conc = ['#c9c4ba', '#d8d6d0', '#a9a49c', '#bfc6cc'][Math.floor(r() * 4)];
    ctx.fillStyle = conc; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 4000; i++) { ctx.fillStyle = `rgba(0,0,0,${r() * .06})`; ctx.fillRect(r() * W, r() * H, 2, 2); }
    for (let f = 0; f < floors; f++) {
      const y = f * fh();
      const rowP = r() < .3 ? .8 : r() < .5 ? .12 : .45;
      for (let b = 0; b < bays; b++) {
        const x = b * bw() + 2, wy = y + fh() * .14, ww = bw() - 4, wh = fh() * .6;
        if (night) { const g = ctx.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, '#0c1018'); g.addColorStop(1, '#141a26'); ctx.fillStyle = g; ctx.fillRect(x, wy, ww, wh); }
        else dayGlass(ctx, x, wy, ww, wh, r, '#2c3d52');
        if (night && r() < rowP) roomWindow(ctx, ectx, x + 1, wy + 1, ww - 2, wh - 2, r, .75);
        ctx.fillStyle = shade(conc, -.25); ctx.fillRect(x + ww / 2 - .5, wy, 1, wh);
        ectx.fillStyle = '#000'; ectx.fillRect(x + ww / 2 - .5, wy, 1, wh);
      }
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(0, y + fh() * .14 - 2, W, 2);
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, y + fh() * .74, W, 3);
    }
  } else { // modern / tower: muro cortina de vidrio
    bays = style === 'tower' ? 12 : 8; floors = style === 'tower' ? 20 : 12; bayW = style === 'tower' ? 1.5 : 1.6; floorH = 3.6;
    const tint = style === 'tower'
      ? (night ? ['#0a0f1c', '#0b1420', '#100d1c'] : ['#2f4f6e', '#3b5f7c', '#1f3a52', '#4a6a7a'])[Math.floor(r() * 3)]
      : (night ? '#0c1220' : ['#6f8ea8', '#5c7d96', '#8aa6b8', '#4d6f88'][Math.floor(r() * 4)]);
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, shade(tint, .12)); g.addColorStop(.5, tint); g.addColorStop(1, shade(tint, -.2));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // reflejos de nubes / cielo
    if (!night) for (let i = 0; i < 24; i++) { ctx.fillStyle = `rgba(255,255,255,${r() * .08})`; ctx.fillRect(r() * W, r() * H, r() * 200, r() * 60); }
    const mull = night ? '#1c2230' : '#c8ccd2';
    // plantas iluminadas por zonas (oficinas encendidas), con interior y forjado
    for (let f = 0; f < floors; f++) {
      const rowLit = r();
      for (let b = 0; b < bays; b++) {
        const x = b * bw() + 1.5, y = f * fh() + 2, w = bw() - 3, h = fh() - 8;
        if (night) {
          const p = rowLit < .25 ? .8 : rowLit < .55 ? .04 : .3;
          if (r() < p) roomWindow(ctx, ectx, x, y, w, h, r, .7);
        } else {
          ctx.fillStyle = `rgba(${r() < .5 ? '10,20,30' : '255,255,255'},${r() * .12})`; ctx.fillRect(x, y, w, h);
          if (r() < .15) { ctx.fillStyle = 'rgba(230,225,215,.35)'; ctx.fillRect(x, y, w, h * (.3 + r() * .5)); }
        }
      }
      // forjado (canto de losa) opaco
      ctx.fillStyle = mull; ctx.fillRect(0, f * fh() + fh() - 6, W, 6);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, f * fh() + fh() - 1, W, 1);
    }
    ctx.fillStyle = mull;
    for (let b = 0; b <= bays; b++) ctx.fillRect(b * bw() - 1.5, 0, 3, H);
    ectx.fillStyle = '#000';
    for (let b = 0; b <= bays; b++) ectx.fillRect(b * bw() - 1.5, 0, 3, H);
    for (let f = 0; f <= floors; f++) ectx.fillRect(0, f * fh() - 6, W, 7);
  }
  const map = tex(c);
  return { map, emissiveMap: night || style === 'desert' ? tex(ec) : null, bays, floors, bayW, floorH, tileW: bays * bayW, tileH: floors * floorH };
}

// compatibilidad con la API anterior
export function buildingTexture(seed = 8, night = false) {
  const f = facadeTexture(night ? 'tower' : 'office', seed, night);
  return { map: f.map, emissiveMap: f.emissiveMap };
}

// tejas de terracota
export function roofTileTexture(seed = 3) {
  const W = 256, H = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#a5502e'; ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) {
    const v = .8 + r() * .35;
    ctx.fillStyle = `rgb(${175 * v | 0},${82 * v | 0},${48 * v | 0})`;
    ctx.beginPath(); ctx.ellipse(x + 8 + ((y / 16) % 2) * 8, y + 10, 8, 9, 0, 0, Math.PI); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x, y + 15, 16, 1);
  }
  return tex(c);
}

// racimo de hojas (alfa) para copas de árbol con tarjetas cruzadas; casi gris para teñirlo por instancia
function drawLeaves(ctx, r, cx, cy, rad, n, sq = .92, lit = 1) {
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = Math.pow(r(), .5) * rad;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * sq;
    const edge = d / rad;
    const top = (cy - y) / rad; // luz cenital: arriba más claro
    const v = (95 + r() * 120 + top * 45 - (1 - edge) * 25) * lit;
    ctx.fillStyle = `rgb(${v * (.9 + r() * .12) | 0},${v | 0},${v * (.74 + r() * .14) | 0})`;
    ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.283);
    const L = 4 + r() * 5;
    ctx.beginPath(); ctx.ellipse(0, 0, L, L * .45, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
}
export function leafClusterTexture(seed = 21) {
  const W = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, W);
  ctx.clearRect(0, 0, W, W);
  // fondo de sombra interior (las UV del núcleo de la copa apuntan aquí) con huecos de luz
  // sombra interior irregular (varias manchas, sin disco perfecto)
  ctx.fillStyle = 'rgb(50,58,44)';
  for (let i = 0; i < 9; i++) { const a = r() * 6.283, d = r() * 34; ctx.beginPath(); ctx.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 22 + r() * 22, 0, 7); ctx.fill(); }
  drawLeaves(ctx, r, 128, 128, 62, 700, .95, .68);
  // lóbulos: sub-racimos alrededor → contorno festoneado con huecos de cielo entre ellos
  const lobes = 7 + Math.floor(r() * 3);
  for (let k = 0; k < lobes; k++) {
    const a = k / lobes * 6.283 + r() * .5, d = 40 + r() * 34, rad = 26 + r() * 20;
    drawLeaves(ctx, r, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d * .92, rad, 240, .9, .78 + r() * .25);
  }
  drawLeaves(ctx, r, 128, 128, 70, 500, .92, 1);
  // hojas sueltas en el borde exterior (silueta rota)
  for (let i = 0; i < 160; i++) { const a = r() * 6.283, d = 92 + r() * 30; drawLeaves(ctx, r, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d * .9, 5, 2, 1, .9 + r() * .2); }
  return alphaTex(c);
}
// mata de hierba (alfa): briznas finas desde la base
export function grassTuftTexture(seed = 29) {
  return cached('tuft' + seed, () => {
    const W = 128, H = 64, r = rng(seed);
    const [c, ctx] = makeCanvas(W, H);
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < 120; i++) {
      const x = 10 + r() * (W - 20), h = H * (.35 + r() * .62), lean = (r() - .5) * 26;
      const v = 120 + r() * 120;
      ctx.strokeStyle = `rgb(${v * .9 | 0},${v | 0},${v * .7 | 0})`; ctx.lineWidth = 1 + r() * 1.5;
      ctx.beginPath(); ctx.moveTo(x, H); ctx.quadraticCurveTo(x + lean * .3, H - h * .6, x + lean, H - h); ctx.stroke();
    }
    return alphaTex(c);
  });
}
// árbol completo en silueta (alfa) para tarjetas cruzadas lejanas: [frondoso | conífera]
export function treeCardTexture(seed = 23) {
  const W = 512, H = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  // frondoso: tronco + copa de varios racimos
  ctx.fillStyle = '#4a3828'; ctx.fillRect(122, 150, 12, 106);
  ctx.strokeStyle = '#4a3828'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(128, 190); ctx.lineTo(96, 150); ctx.moveTo(128, 180); ctx.lineTo(160, 140); ctx.stroke();
  const cl = [[128, 100, 72], [84, 128, 48], [172, 124, 50], [110, 60, 46], [150, 62, 44], [128, 150, 50]];
  for (const [x, y, rr] of cl) { ctx.fillStyle = 'rgb(56,62,50)'; ctx.beginPath(); ctx.arc(x, y, rr * .8, 0, 7); ctx.fill(); }
  for (const [x, y, rr] of cl) drawLeaves(ctx, r, x, y, rr, 520, .9, 1);
  // conífera: tronco + pisos triangulares
  ctx.fillStyle = '#3e2e22'; ctx.fillRect(380, 200, 10, 56);
  for (let k = 0; k < 7; k++) {
    const y0 = 214 - k * 28, w = 92 - k * 12;
    for (let i = 0; i < 260; i++) {
      const t = r(), x = 385 + (r() * 2 - 1) * w * (1 - t * .7), y = y0 - t * 44;
      const v = 80 + r() * 110 + (1 - t) * 10 - (Math.abs(x - 385) / w) * -20;
      ctx.strokeStyle = `rgb(${v * .82 | 0},${v | 0},${v * .78 | 0})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (x - 385) * .1, y + 8 + r() * 8); ctx.stroke();
    }
  }
  return alphaTex(c);
}
// faldón de ramas de conífera (alfa): agujas en vertical con borde inferior dentado (v=0 abajo)
export function needleTexture(seed = 22) {
  const W = 256, H = 128, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgb(110,120,100)'; ctx.fillRect(0, 0, W, H * .45);
  for (let i = 0; i < 1400; i++) {
    const x = r() * W, y0 = r() * H * .7;
    const len = 10 + r() * 26;
    const v = 120 + r() * 110 - (y0 / H) * 40;
    ctx.strokeStyle = `rgb(${v * .9 | 0},${v | 0},${v * .8 | 0})`; ctx.lineWidth = 1 + r() * 1.4;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + (r() - .5) * 8, y0 + len); ctx.stroke();
  }
  // puntas colgantes irregulares
  for (let x = 0; x < W; x += 6 + r() * 6) {
    const len = H * (.75 + r() * .25);
    const v = 150 + r() * 80;
    ctx.fillStyle = `rgb(${v * .9 | 0},${v | 0},${v * .78 | 0})`;
    ctx.beginPath(); ctx.moveTo(x - 4, H * .5); ctx.lineTo(x + 4, H * .5); ctx.lineTo(x + (r() - .5) * 4, len); ctx.fill();
  }
  return alphaTex(c, { wrapS: true });
}

// rótulos de neón (atlas 2x2): dos verticales arriba, dos apaisados abajo — marcas y negocios ficticios
export function neonSignTexture() {
  const W = 512, [c, ctx] = makeCanvas(W, W);
  ctx.clearRect(0, 0, W, W);
  const sign = (x, y, w, h, text, col, vert) => {
    ctx.fillStyle = 'rgba(8,6,16,.92)'; ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
    ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.strokeStyle = col; ctx.lineWidth = 4;
    ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);
    ctx.fillStyle = '#ffffff'; ctx.font = `italic 900 ${vert ? 34 : 44}px "Saira", "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (vert) { const L = text.split(''); L.forEach((ch, i) => { ctx.shadowBlur = 18; ctx.fillStyle = col; ctx.fillText(ch, x + w / 2, y + 36 + i * (h - 60) / Math.max(1, L.length - 1)); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText(ch, x + w / 2, y + 36 + i * (h - 60) / Math.max(1, L.length - 1)); }); }
    else { ctx.shadowBlur = 20; ctx.fillStyle = col; ctx.fillText(text, x + w / 2, y + h / 2, w - 40); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(text, x + w / 2, y + h / 2, w - 40); }
    ctx.shadowBlur = 0;
  };
  // celdas verticales (estrechas, centradas en su cuarto)
  sign(64, 0, 128, 256, 'HOTEL', '#ff2e88', true);
  sign(320, 0, 128, 256, 'SUSHI', '#00e5ff', true);
  sign(0, 256 + 64, 256, 128, 'CASINO', '#ffd400', false);
  sign(256, 256 + 64, 256, 128, 'MARINA', '#c9a7ff', false);
  return tex(c, { wrap: false });
}

// textura suave para partículas
export function softParticle() {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function smokeParticle() {
  const [c, ctx] = makeCanvas(128, 128);
  const r = rng(3);
  for (let i = 0; i < 26; i++) {
    const x = 64 + (r() - .5) * 50, y = 64 + (r() - .5) * 50, rad = 18 + r() * 28;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function flareTexture(color = '255,240,210', size = 256, ring = false) {
  const [c, ctx] = makeCanvas(size, size);
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  if (ring) {
    g.addColorStop(0, `rgba(${color},0)`); g.addColorStop(.7, `rgba(${color},0)`); g.addColorStop(.85, `rgba(${color},.35)`); g.addColorStop(1, `rgba(${color},0)`);
  } else {
    g.addColorStop(0, `rgba(${color},1)`); g.addColorStop(.2, `rgba(${color},.6)`); g.addColorStop(1, `rgba(${color},0)`);
  }
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// textura de la línea de salida/meta con cuadros
export function checkerTexture() {
  const [c, ctx] = makeCanvas(256, 64);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#141414' : '#d9d9d4'; ctx.fillRect(x * 16, y * 16, 16, 16);
  }
  return tex(c, { wrap: false });
}

// copa de árbol (sprite con alfa) — compatibilidad
export function foliageTexture(seed = 12, tint = [52, 92, 38]) {
  const W = 256, H = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  for (let i = 0; i < 600; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 100;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * .9;
    const v = .55 + r() * .7 - (y - 28) / 400;
    ctx.fillStyle = `rgba(${tint[0] * v | 0},${tint[1] * v | 0},${tint[2] * v | 0},1)`;
    ctx.beginPath(); ctx.ellipse(x, y, 5 + r() * 9, 4 + r() * 6, r() * 3, 0, 7); ctx.fill();
  }
  return tex(c, { wrap: false });
}

// hoja de palmera (alfa): raquis en el centro (v) y foliolos a ambos lados
export function palmFrondTexture() {
  const W = 128, H = 512, r = rng(21);
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  for (let y = 6; y < H - 4; y += 5) {
    const t = y / H;
    const len = (W * .5 - 4) * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** .7;
    for (const s of [-1, 1]) {
      const v = .7 + r() * .4;
      ctx.strokeStyle = `rgb(${92 * v | 0},${150 * v | 0},${58 * v | 0})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(W / 2, y); ctx.lineTo(W / 2 + s * len, y + len * .55); ctx.stroke();
    }
  }
  ctx.strokeStyle = '#7a8a4a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
  return alphaTex(c);
}

// línea de árboles lejana (alfa): siluetas de copas
export function treelineTexture(seed = 5, tint = [40, 62, 34], conifer = false) {
  const W = 1024, H = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  for (let pass = 0; pass < 2; pass++) {
    for (let x = -20; x < W + 20; x += conifer ? 9 : 16) {
      const h = H * (.45 + r() * .5) * (pass ? .8 : 1);
      const v = (pass ? .8 : 1) * (.75 + r() * .4);
      ctx.fillStyle = `rgb(${tint[0] * v | 0},${tint[1] * v | 0},${tint[2] * v | 0})`;
      if (conifer) {
        ctx.beginPath(); ctx.moveTo(x, H - h); ctx.lineTo(x + 14, H); ctx.lineTo(x - 14, H); ctx.fill();
      } else {
        for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(x + (r() - .5) * 24, H - h + 20 + k * 22 + r() * 10, 16 + r() * 14, 0, 7); ctx.fill(); }
        ctx.fillRect(x - 14, H - h + 40, 28, h);
      }
    }
  }
  // oscurecer la base
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)');
  ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  const t = tex(c); t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// normal de olas (tileable) para el agua
export function waterNormalTexture(seed = 5) {
  const W = 512, H = 512, r = rng(seed);
  const h = new Float32Array(W * H);
  const waves = [];
  for (let i = 0; i < 22; i++) waves.push([Math.floor(2 + r() * 14) * (r() < .5 ? -1 : 1), Math.floor(1 + r() * 14), r() * 6.28, .2 + r() * .8]);
  const n = fbm(W, H, r, [[64, .45], [32, .3], [16, .15], [8, .1]]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (const [kx, ky, ph, a] of waves) v += Math.sin((kx * x / W + ky * y / H) * Math.PI * 2 + ph + n[y * W + x] * 3) * a / Math.hypot(kx, ky);
    h[y * W + x] = v * .5 + n[y * W + x] * 1.4;
  }
  return tex(normalFromHeight(h, W, H, 7), { srgb: false });
}

// atlas de números para la parrilla (1..12) + rectángulo de la pole
export function gridNumbersTexture() {
  // atlas de 16 celdas (8x2)
  const [c2, ctx2] = makeCanvas(1024, 256);
  ctx2.clearRect(0, 0, 1024, 256);
  ctx2.fillStyle = '#e8e8e2';
  ctx2.font = 'italic 900 96px "Saira", "Arial Black", Arial, sans-serif';
  ctx2.textAlign = 'center'; ctx2.textBaseline = 'middle';
  for (let i = 0; i < 16; i++) {
    const x = (i % 8) * 128 + 64, y = Math.floor(i / 8) * 128 + 66;
    if (i < 12) ctx2.fillText(String(i + 1), x, y);
    else if (i === 12) { ctx2.fillRect(i % 8 * 128 + 8, 128 + 56, 112, 16); } // línea sólida
    else if (i === 13) { ctx2.font = 'italic 900 60px "Saira", Arial, sans-serif'; ctx2.fillText('POLE', x, y); }
  }
  return tex(c2, { wrap: false });
}

// carteles de distancia de frenada (100/200/300)
export function boardTexture() {
  const [c, ctx] = makeCanvas(384, 128);
  ['300', '200', '100'].forEach((t, i) => {
    const x = i * 128;
    ctx.fillStyle = '#f2f2ee'; ctx.fillRect(x, 0, 128, 128);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 10; ctx.strokeRect(x + 6, 6, 116, 116);
    ctx.fillStyle = '#111'; ctx.font = '900 64px "Saira", "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x + 64, 68);
  });
  return tex(c, { wrap: false });
}

// interior de garaje de boxes iluminado con el color del equipo
export function garageTexture(cols) {
  const n = cols.length, gw = 320, W = gw * n, H = 192;
  const [c, ctx] = makeCanvas(W, H);
  const r = rng(77);
  cols.forEach((col, i) => {
    const x = i * gw;
    // pared del fondo y techo con perspectiva (suelo claro de resina)
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f6f8fa'); g.addColorStop(.12, '#dfe4ea'); g.addColorStop(.62, '#c4ccd6'); g.addColorStop(.63, '#9aa3ad'); g.addColorStop(1, '#e8ebee');
    ctx.fillStyle = g; ctx.fillRect(x, 0, gw, H);
    // panel trasero en color del equipo con franja y logo
    ctx.fillStyle = col; ctx.fillRect(x + gw * .08, H * .18, gw * .84, H * .3);
    ctx.fillStyle = shade(col, -.35); ctx.fillRect(x + gw * .08, H * .44, gw * .84, H * .04);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = 'italic 900 22px "Saira", "Arial Black", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(['RACING', 'GP', 'TEAM', 'MOTORSPORT', 'CORSE'][i % 5], x + gw / 2, H * .31);
    // pantallas de telemetría
    for (let k = 0; k < 3; k++) { ctx.fillStyle = '#0b0f16'; ctx.fillRect(x + gw * (.14 + k * .26), H * .06, gw * .16, H * .09); ctx.fillStyle = ['#2bd46a', '#00b8d9', '#ffcc00'][k]; for (let q = 0; q < 5; q++) ctx.fillRect(x + gw * (.15 + k * .26) + q * 8, H * .08 + r() * 8, 6, 2); }
    // luminarias del techo
    ctx.fillStyle = '#ffffff'; for (let k = 0; k < 3; k++) ctx.fillRect(x + gw * (.12 + k * .3), 2, gw * .18, 4);
    // armarios de herramientas
    for (let k = 0; k < 4; k++) {
      const cx = x + gw * (.05 + k * .07), cw = gw * .06;
      ctx.fillStyle = k % 2 ? '#c8102e' : '#2a2f38'; ctx.fillRect(cx, H * .5, cw, H * .16);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; for (let q = 1; q < 5; q++) ctx.fillRect(cx + 1, H * .5 + q * H * .032, cw - 2, 1);
    }
    // pilas de neumáticos con mantas
    for (let k = 0; k < 2; k++) {
      const tx = x + gw * (.78 + k * .1);
      for (let q = 0; q < 4; q++) { ctx.fillStyle = q % 2 ? '#111' : shade(col, -.1); ctx.fillRect(tx - 12, H * .52 + q * 9, 24, 8); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(tx - 12, H * .52 + q * 9, 24, 1); }
    }
    // coche en caballetes (silueta lateral simplificada)
    const cy = H * .74, cx0 = x + gw * .28, cl = gw * .44;
    ctx.fillStyle = shade(col, -.15);
    ctx.beginPath(); ctx.moveTo(cx0, cy); ctx.lineTo(cx0 + cl * .1, cy - 14); ctx.lineTo(cx0 + cl * .45, cy - 16); ctx.lineTo(cx0 + cl * .55, cy - 28); ctx.lineTo(cx0 + cl * .66, cy - 18); ctx.lineTo(cx0 + cl * .95, cy - 14); ctx.lineTo(cx0 + cl, cy - 30); ctx.lineTo(cx0 + cl * 1.04, cy - 30); ctx.lineTo(cx0 + cl * 1.04, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0c0c0e'; for (const f of [.12, .84]) { ctx.beginPath(); ctx.arc(cx0 + cl * f, cy + 2, 12, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd400'; ctx.fillRect(cx0 + cl * f - 7, cy + 1, 14, 2); ctx.fillStyle = '#0c0c0e'; }
    ctx.fillStyle = '#555'; ctx.fillRect(cx0 + cl * .3, cy + 2, 4, 18); ctx.fillRect(cx0 + cl * .7, cy + 2, 4, 18);
    // mecánicos (siluetas con ropa del equipo)
    for (let k = 0; k < 3; k++) {
      const mx = x + gw * (.2 + r() * .65), my = H * .62;
      ctx.fillStyle = col; ctx.fillRect(mx - 5, my, 10, 26); ctx.fillStyle = '#20242c'; ctx.fillRect(mx - 5, my + 26, 4, 18); ctx.fillRect(mx + 1, my + 26, 4, 18);
      ctx.fillStyle = '#e0b48a'; ctx.beginPath(); ctx.arc(mx, my - 5, 5, 0, 7); ctx.fill();
    }
    // persiana enrollada arriba y jambas
    ctx.fillStyle = '#7d858f'; ctx.fillRect(x, 0, gw, 10); ctx.fillStyle = 'rgba(0,0,0,.35)'; for (let q = 0; q < 10; q += 3) ctx.fillRect(x, q, gw, 1);
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x, 0, 6, H); ctx.fillRect(x + gw - 6, 0, 6, H);
  });
  return tex(c, { wrap: false });
}

// pantalla gigante: logotipo del gran premio
export function screenTexture(accent = '#ff1e3c', title = 'APEX GP') {
  const [c, ctx] = makeCanvas(512, 256);
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#05060c'); g.addColorStop(1, '#141a2e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = accent; ctx.fillRect(0, 200, 512, 10);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(120, 0); ctx.lineTo(60, 200); ctx.lineTo(0, 200); ctx.globalAlpha = .35; ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff'; ctx.font = 'italic 900 96px "Saira", "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(title, 256, 110, 470);
  ctx.font = 'italic 700 28px "Saira", Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('GRAN PREMIO', 256, 170);
  // trama de píxeles LED
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  for (let y = 0; y < 256; y += 4) ctx.fillRect(0, y, 512, 1);
  for (let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 1, 256);
  return tex(c, { wrap: false });
}

// suelo urbano: asfalto viejo con parches, losas y alguna marca vial (sin rejilla repetitiva)
export function cityGroundTexture(seed = 6, night = false) {
  const W = 512, H = 512, r = rng(seed);
  const base = fbm(W, H, r, [[256, .35], [64, .3], [16, .2], [4, .15]]);
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const t0 = night ? 44 : 96;
  for (let i = 0; i < W * H; i++) {
    const g = t0 + (base[i] - .5) * 36 + (r() - .5) * 12;
    img.data[i * 4] = g; img.data[i * 4 + 1] = g * .99; img.data[i * 4 + 2] = g * .97; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // parches de reparación
  for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${.03 + r() * .05})`; ctx.fillRect(r() * W, r() * H, 20 + r() * 120, 20 + r() * 120); }
  // losas de una plaza en una esquina
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1;
  for (let k = 0; k < 160; k += 8) { ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, 160); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(160, k); ctx.stroke(); }
  // marcas viales gastadas
  ctx.fillStyle = night ? 'rgba(200,200,190,.25)' : 'rgba(235,235,225,.45)';
  for (let k = 200; k < W; k += 44) ctx.fillRect(k, 330, 22, 3);
  return tex(c);
}

// horizonte urbano lejano (silueta de rascacielos) con ventanas
export function skylineTexture(seed = 9, night = false, col = '#7d8ea3') {
  const W = 2048, H = 256, r = rng(seed);
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  for (let layer = 0; layer < 2; layer++) {
    let x = 0;
    while (x < W) {
      const w = 20 + r() * 60, h = H * (layer ? .2 + r() * .45 : .35 + r() * .6);
      ctx.fillStyle = layer ? shade(col, -.15) : col;
      ctx.fillRect(x, H - h, w, h);
      if (r() < .25) ctx.fillRect(x + w * .4, H - h - 18, 2, 18);
      if (night) {
        for (let y = H - h + 4; y < H - 3; y += 6) for (let xx = x + 3; xx < x + w - 3; xx += 5) {
          if (r() < .35) { ctx.fillStyle = ['#ffd890', '#cfe6ff', '#fff2cc'][Math.floor(r() * 3)]; ctx.fillRect(xx, y, 2, 2); }
        }
        if (r() < .3) { ctx.fillStyle = '#ff2a2a'; ctx.fillRect(x + w / 2 - 1, H - h - 2, 3, 3); }
        ctx.fillStyle = layer ? shade(col, -.15) : col;
      }
      x += w + r() * 6;
    }
  }
  const t = tex(c); t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// =====================================================================================
// TEXTURAS "SIMULACIÓN" (ronda 2): sobrias, realistas y baratas (≤ 1024 px). Se cachean por clave
// para que reconstruir un circuito no las regenere.
// =====================================================================================
const _simCache = new Map();
function cached(key, fn) {
  if (!_simCache.has(key)) {
    const t = fn();
    if (t && t.isTexture) (t.userData ||= {}).shared = true;
    _simCache.set(key, t);
  }
  return _simCache.get(key);
}
const clamp255 = (v) => v < 0 ? 0 : v > 255 ? 255 : v;

// Muros y pancartas: socios oficiales
const SIM_BRANDS = BRANDS, simBrand = drawBrand;

// Asfalto de pista: u = ancho completo (líneas blancas en los bordes), v = 16 m
export function simAsphalt(width = 14, tone = 74) {
  return cached('asf' + width + '_' + tone, () => {
    const W = 512, H = 1024, r = rng(91);
    const base = fbm(W, H, r, [[256, .35], [64, .3], [16, .2], [4, .15]]);
    const [c, ctx] = makeCanvas(W, H);
    const img = ctx.createImageData(W, H), d = img.data;
    for (let i = 0; i < W * H; i++) {
      const s = r();
      const g = tone + (base[i] - .5) * 20 + (s > .96 ? 10 : s < .04 ? -8 : 0) + (r() - .5) * 6;
      d[i * 4] = clamp255(g); d[i * 4 + 1] = clamp255(g); d[i * 4 + 2] = clamp255(g * 1.02 + 1); d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // árido claro (granulado) y manchas de aceite / reparación
    for (let i = 0; i < 9000; i++) { const v = 120 + r() * 70; ctx.fillStyle = `rgba(${v | 0},${v | 0},${(v * 1.02) | 0},${.25 + r() * .35})`; ctx.fillRect(r() * W, r() * H, 1, 1); }
    for (let i = 0; i < 5; i++) {
      const x = W * (.2 + r() * .6), y = r() * H, rw = 20 + r() * 50, rh = 30 + r() * 120;
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rw, rh));
      g.addColorStop(0, 'rgba(18,18,20,.22)'); g.addColorStop(1, 'rgba(18,18,20,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rw * 2, y - rh * 2, rw * 4, rh * 4);
    }
    // juntas de reasfaltado y sellados
    ctx.globalAlpha = .22; ctx.fillStyle = '#1a1a1c';
    for (let i = 0; i < 5; i++) ctx.fillRect(r() * W, r() * H, 1.5, 40 + r() * 200);
    ctx.fillRect(0, r() * H, W, 2);
    ctx.globalAlpha = 1;
    // línea blanca de límite de pista (0,2 m) a cada lado, algo desgastada
    const lw = Math.max(3, Math.round(W * .2 / width));
    for (const lx of [0, W - lw]) {
      ctx.fillStyle = '#e4e4de'; ctx.fillRect(lx, 0, lw, H);
      for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(70,70,70,${.2 + r() * .4})`; ctx.fillRect(lx + r() * lw, r() * H, 1 + r() * 2, 1 + r() * 3); }
    }
    return tex(c);
  });
}

// Piano: u = ancho (interior → exterior), v = 2 m (rojo 1 m + blanco 1 m)
export function simKerb(c1 = '#c8102e', c2 = '#f2f2ee') {
  return cached('kerb' + c1 + c2, () => {
    const [c, ctx] = makeCanvas(64, 256), r = rng(12);
    ctx.fillStyle = c1; ctx.fillRect(0, 0, 64, 128);
    ctx.fillStyle = c2; ctx.fillRect(0, 128, 64, 128);
    for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(20,20,20,${r() * .22})`; ctx.fillRect(r() * 64, r() * 256, 1 + r() * 2, 1 + r() * 2); }
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, 'rgba(0,0,0,.25)'); g.addColorStop(.25, 'rgba(0,0,0,0)'); g.addColorStop(.8, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.3)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 256);
    return tex(c);
  });
}

// Suelos (coordenadas de mundo, 1 tesela = 16 m): prado, dunas, desierto, ciudad
// prado: franjas de siega de 4 m, matas, tréboles y calvas; dunas: arena con hierba rala; desierto: arena con ondas
export function simGround(kind = 'prado') {
  return cached('suelo' + kind, () => {
    const W = 512, r = rng(kind.length * 31 + 5);
    const n = fbm(W, W, r, [[128, .4], [32, .3], [8, .18], [2, .12]]);
    const m = fbm(W, W, r, [[64, .6], [16, .4]]);
    const [c, ctx] = makeCanvas(W, W);
    const img = ctx.createImageData(W, W), d = img.data;
    const col = { prado: [66, 89, 46], dunas: [140, 132, 96], desierto: [184, 156, 116], ciudad: [96, 96, 94] }[kind] || [70, 98, 44];
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = .8 + n[i] * .38 + (r() - .5) * .16;
      let cr = col[0], cg = col[1], cb = col[2];
      if (kind === 'prado') {
        // siega: bandas de 4 m (128 px) con transición suave y briznas verticales
        // (las franjas de siega se dibujan en el sombreador del terreno, solo junto a la pista)
        const band = 1;
        v *= band + (r() < .5 ? .03 : -.03) * Math.sin(x * .9 + y * .05);
        // matas más amarillentas / más oscuras
        const dry = Math.max(0, m[i] - .58) * 2.2;
        cr += dry * 34; cg += dry * 14; cb += dry * 4;
        if (m[i] < .32) { cg *= .9; cr *= .88; }
      } else if (kind === 'dunas') {
        const tuft = m[i] > .55 ? (m[i] - .55) * 2.5 : 0;
        cr = cr * (1 - tuft) + 86 * tuft; cg = cg * (1 - tuft) + 100 * tuft; cb = cb * (1 - tuft) + 60 * tuft;
      } else if (kind === 'desierto') {
        v *= 1 + .05 * Math.sin(x * .09 + Math.sin(y * .05) * 3) + (m[i] - .5) * .2;
        if (r() < .015) v *= .75; // piedrecillas
      }
      d[i * 4] = clamp255(cr * v); d[i * 4 + 1] = clamp255(cg * v); d[i * 4 + 2] = clamp255(cb * v); d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (kind === 'prado') {
      // tréboles y briznas claras
      for (let i = 0; i < 2600; i++) {
        const v = 110 + r() * 70;
        ctx.fillStyle = `rgba(${v * .6 | 0},${v | 0},${v * .45 | 0},${.25 + r() * .3})`;
        ctx.fillRect(r() * W, r() * W, 1, 2 + r() * 3);
      }
    }
    return tex(c);
  });
}

// Franja pintada tras el piano en zonas de escapatoria (u: 0 = borde interior → 1 = 3 m; 1 tesela = 4 m a lo largo)
export function simRunoffPaint() {
  return cached('pintura', () => {
    const W = 128, H = 256, r = rng(51);
    const [c, ctx] = makeCanvas(W, H);
    const n = fbm(W, H, r, [[32, .5], [8, .3], [2, .2]]);
    const img = ctx.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, k = .86 + n[i] * .28;
      const alt = y < H / 2 ? 1 : .86; // franjas de 2 m en dos verdes
      d[i * 4] = clamp255(52 * k * alt); d[i * 4 + 1] = clamp255(112 * k * alt); d[i * 4 + 2] = clamp255(66 * k * alt); d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // desgaste por roderas y suciedad
    for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(40,40,40,${r() * .25})`; ctx.fillRect(r() * W, r() * H, 1 + r() * 4, 2 + r() * 8); }
    return tex(c);
  });
}

// Grava (1 tesela = 4 m)
export function simGravel() {
  return cached('grava', () => {
    const W = 256, r = rng(19);
    const [c, ctx] = makeCanvas(W, W);
    ctx.fillStyle = '#a49a86'; ctx.fillRect(0, 0, W, W);
    for (let i = 0; i < 7000; i++) {
      const v = 110 + r() * 100;
      ctx.fillStyle = `rgb(${v | 0},${(v * .95) | 0},${(v * .85) | 0})`;
      ctx.fillRect(r() * W, r() * W, 1 + r() * 2, 1 + r() * 2);
    }
    return tex(c);
  });
}

// Asfalto de escapatoria (1 tesela = 8 m), algo más claro y gastado
export function simRunoff() {
  return cached('escap', () => {
    const W = 256, r = rng(23);
    const n = fbm(W, W, r, [[64, .5], [16, .3], [4, .2]]);
    const [c, ctx] = makeCanvas(W, W);
    const img = ctx.createImageData(W, W), d = img.data;
    for (let i = 0; i < W * W; i++) { const g = 84 + (n[i] - .5) * 26 + (r() - .5) * 10; d[i * 4] = g; d[i * 4 + 1] = g; d[i * 4 + 2] = g + 2; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    return tex(c);
  });
}

// Atlas de barreras (u se repite a lo largo, 1 tesela = 24 m): 4 franjas verticales
// [0,.25) muro de hormigón con publicidad · [.25,.5) barrera de bloques con publicidad
// [.5,.75) neumáticos con cinta · [.75,1] hormigón liso
export function simBarrier() {
  return cached('barrera', () => {
    const W = 1024, H = 1024, r = rng(33);
    const [c, ctx] = makeCanvas(W, H);
    const band = (k) => [0, k * 256];
    // 0: hormigón + paneles
    let [, y] = band(0);
    ctx.fillStyle = '#bdbbb4'; ctx.fillRect(0, y, W, 256);
    for (let k = 0; k < 4; k++) simBrand(ctx, SIM_BRANDS[(k * 3) % SIM_BRANDS.length], k * 256 + 4, y + 20, 248, 150);
    ctx.fillStyle = '#9d9b94'; ctx.fillRect(0, y + 190, W, 66);
    // 1: bloques (tipo Tecpro) con publicidad
    y = 256;
    for (let k = 0; k < 4; k++) simBrand(ctx, SIM_BRANDS[(k * 3 + 1) % SIM_BRANDS.length], k * 256, y, 256, 210);
    ctx.fillStyle = '#2a2c30'; ctx.fillRect(0, y + 210, W, 46);
    for (let k = 0; k < W; k += 128) { ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(k, y, 2, 256); }
    // 2: neumáticos con cinta transportadora
    y = 512;
    ctx.fillStyle = '#16171a'; ctx.fillRect(0, y, W, 256);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 24; i++) {
      const cx = i * 44 + (row % 2) * 22, cy = y + 60 + row * 66;
      ctx.fillStyle = '#26272b'; ctx.beginPath(); ctx.arc(cx, cy, 24, 0, 7); ctx.fill();
      ctx.fillStyle = '#0c0c0d'; ctx.beginPath(); ctx.arc(cx, cy, 11, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#d9d9d4'; ctx.fillRect(0, y + 10, W, 18);
    for (let i = 0; i < W; i += 128) { ctx.fillStyle = '#b0161c'; ctx.fillRect(i, y + 10, 64, 18); }
    // 3: hormigón liso
    y = 768;
    const n = fbm(W, 256, r, [[64, .6], [8, .4]]);
    const img = ctx.getImageData(0, y, W, 256);
    for (let i = 0; i < W * 256; i++) { const g = 160 + (n[i] - .5) * 40; img.data[i * 4] = g; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = g - 4; img.data[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, y);
    for (let k = 0; k < W; k += 170) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(k, y, 3, 256); }
    // roces de neumático en las bandas inferiores
    for (let k = 0; k < 40; k++) { ctx.fillStyle = `rgba(15,15,15,${.1 + r() * .25})`; ctx.fillRect(r() * W, (k % 4) * 256 + 150 + r() * 70, 20 + r() * 160, 2 + r() * 4); }
    const t = tex(c); t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

// Valla de seguridad (alfa recortado). u: 4 m por tesela con poste; v: altura completa
export function simFence() {
  return cached('valla', () => {
    const W = 128, H = 128;
    const [c, ctx] = makeCanvas(W, H);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(170,176,182,1)'; ctx.lineWidth = 1.2;
    for (let i = -H; i < W + H; i += 8) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + H, 0); ctx.lineTo(i, H); ctx.stroke();
    }
    ctx.fillStyle = '#6d7278'; ctx.fillRect(0, 0, 5, H); ctx.fillRect(0, 0, W, 3); ctx.fillRect(0, H * .5, W, 2);
    const t = tex(c); t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

// Atlas de estructuras (sin repetir; regiones):
//  público en grada  u[0,.5] v[.5,1] · puertas de garaje u[.5,1] v[.75,1] · pancarta meta u[.5,1] v[.625,.75]
//  cristal oscuro u[.5,.75] v[.5,.625] · chapa de cubierta u[.75,1] v[.5,.625]
//  línea de salida a cuadros u[0,.25] v[.25,.5] · pintura blanca u[.25,.5] v[.25,.5]
//  pancartas de marcas u[0,1] v[0,.25] (4 pancartas)
export function simAtlas(night = false) {
  return cached('atlas' + night, () => {
    const W = 1024, H = 1024, r = rng(41);
    const [c, ctx] = makeCanvas(W, H);
    // (coordenadas de canvas: y=0 arriba → v=1)
    // público: 12 filas
    ctx.fillStyle = '#3a3d44'; ctx.fillRect(0, 0, 512, 512);
    const shirts = ['#e8e8e8', '#20242c', '#7a1a1a', '#2c3e66', '#c9c2b0', '#5a5f66', '#a33', '#355a3a', '#d0a040', '#8a8f96'];
    const rows = 12, rh = 512 / rows;
    for (let row = 0; row < rows; row++) {
      const y0 = row * rh;
      ctx.fillStyle = '#4a4e56'; ctx.fillRect(0, y0 + rh * .66, 512, rh * .34);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, y0 + rh - 3, 512, 3);
      for (let x = 2; x < 512; x += 6 + r() * 2) {
        if (r() < .12) continue;
        ctx.fillStyle = shirts[(r() * shirts.length) | 0];
        ctx.fillRect(x, y0 + rh * .3, 5, rh * .45);
        ctx.fillStyle = ['#e0b590', '#b98a62', '#8a5a3a', '#f0c8a0'][(r() * 4) | 0];
        ctx.fillRect(x + 1, y0 + rh * .12, 3.5, rh * .2);
      }
    }
    // garajes (4 puertas)
    for (let k = 0; k < 4; k++) {
      const x = 512 + k * 128;
      ctx.fillStyle = '#d6d8dc'; ctx.fillRect(x, 0, 128, 256);
      ctx.fillStyle = night ? '#e8e4d8' : '#5d636c'; ctx.fillRect(x + 10, 40, 108, 216);
      ctx.fillStyle = night ? '#b9b4a8' : '#3a3f46';
      for (let j = 50; j < 256; j += 14) ctx.fillRect(x + 10, j, 108, 2);
    }
    // pancarta de meta
    ctx.fillStyle = '#15151e'; ctx.fillRect(512, 256, 512, 128);
    ctx.fillStyle = '#e10600'; ctx.fillRect(512, 256, 512, 10); ctx.fillRect(512, 374, 512, 10);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 70px "Titillium Web", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('GRAN PREMIO', 768, 322);
    // cristal oscuro y chapa
    const gg = ctx.createLinearGradient(0, 384, 0, 512); gg.addColorStop(0, '#5a6f80'); gg.addColorStop(1, '#1d2731');
    ctx.fillStyle = gg; ctx.fillRect(512, 384, 256, 128);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 512; k < 768; k += 32) ctx.fillRect(k, 384, 3, 128);
    if (night) { ctx.fillStyle = 'rgba(255,230,180,.55)'; for (let k = 0; k < 10; k++) ctx.fillRect(512 + r() * 230, 390 + r() * 100, 24, 14); }
    ctx.fillStyle = '#9a9ea4'; ctx.fillRect(768, 384, 256, 128);
    ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 768; k < 1024; k += 12) ctx.fillRect(k, 384, 2, 128);
    // cuadros de meta (8x2) y blanco
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { ctx.fillStyle = (i + j) % 2 ? '#111' : '#eee'; ctx.fillRect(i * 16, 512 + j * 64, 16, 64); }
    ctx.fillStyle = '#e8e8e2'; ctx.fillRect(256, 512, 256, 256);
    ctx.fillStyle = '#808080'; ctx.fillRect(512, 512, 512, 256);
    // carteles de distancia de frenada (300 / 200 / 100) y puesto de comisarios: celdas de 128 px en y 512..640
    ['300', '200', '100'].forEach((t, k) => {
      const x = 512 + k * 128;
      ctx.fillStyle = '#f4f4f2'; ctx.fillRect(x, 512, 128, 128);
      ctx.fillStyle = '#15151e'; ctx.fillRect(x + 6, 518, 116, 116);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 58px "Titillium Web", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t, x + 64, 578);
    });
    { const x = 896; ctx.fillStyle = '#e8e8e4'; ctx.fillRect(x, 512, 128, 128); ctx.fillStyle = '#f07c00'; ctx.fillRect(x, 512, 128, 40);
      ctx.fillStyle = '#2b3540'; ctx.fillRect(x + 14, 562, 100, 46); ctx.fillStyle = '#15151e'; ctx.font = '700 26px "Titillium Web", Arial'; ctx.textAlign = 'center'; ctx.fillText('PUESTO', x + 64, 534); }
    // estructura de andamio (celosía) en y 640..768
    ctx.fillStyle = '#3a3d42'; ctx.fillRect(512, 640, 512, 128);
    // pancartas
    // 4 vallas apaisadas (4:1) para carteles elevados y puentes publicitarios
    for (let k = 0; k < 4; k++) {
      const x = 2 + (k % 2) * 512, y = 772 + (k >> 1) * 126;
      simBrand(ctx, SIM_BRANDS[(k * 3 + 2) % SIM_BRANDS.length], x, y, 508, 120);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x, y + 114, 508, 6);
    }
    const t = tex(c, { wrap: false });
    return t;
  });
}

// Fachada que se repite (1 tesela = 12 m x 12 m). Estilos: 'moderno' (4x4 ventanas), 'med' (mediterráneo:
// contraventanas, balcones y cornisas, para teñir en tonos cálidos), 'cristal' (muro cortina de rascacielos).
// `night` → mapa emisivo de ventanas encendidas. La esquina inferior izquierda (uv ≈ 0,0) es el color de cubierta.
export function simFacade(night = false, style = 'moderno') {
  return cached('fachada' + night + style, () => {
    const W = 256, r = rng(night ? 61 : 60), rl = rng(77);
    const [c, ctx] = makeCanvas(W, W);
    const noise = (a) => { for (let i = 0; i < 1500; i++) { ctx.fillStyle = `rgba(0,0,0,${r() * a})`; ctx.fillRect(r() * W, r() * W, 1 + r() * 3, 1 + r() * 3); } };
    if (style === 'med') {
      ctx.fillStyle = night ? '#000' : '#ece6da'; ctx.fillRect(0, 0, W, W);
      if (!night) noise(.06);
      for (let y = 0; y < 4; y++) {
        if (!night) { ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(0, y * 64 + 60, W, 4); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(0, y * 64 + 58, W, 2); }
        for (let x = 0; x < 3; x++) {
          const px = x * 85 + 26, py = y * 64 + 12, ww = 32, hh = 40;
          const on = rl() < .4, open = rl();
          if (night) { ctx.fillStyle = on ? ['#ffd9a0', '#ffe8c0', '#ffcf8a'][(rl() * 3) | 0] : '#050505'; ctx.globalAlpha = on ? .55 + rl() * .4 : 1; ctx.fillRect(px, py, ww, hh); ctx.globalAlpha = 1; continue; }
          ctx.fillStyle = '#2a2a2c'; ctx.fillRect(px, py, ww, hh);
          ctx.fillStyle = 'rgba(160,190,210,.35)'; ctx.fillRect(px + 3, py + 3, ww - 6, hh * .45);
          // contraventanas verdes / pardas
          const sh = rl() < .6 ? '#5f7a5a' : '#8a6a4a';
          ctx.fillStyle = sh;
          if (open < .45) { ctx.fillRect(px - 12, py, 11, hh); ctx.fillRect(px + ww + 1, py, 11, hh); }
          else if (open < .8) ctx.fillRect(px, py, ww, hh);
          else { ctx.fillRect(px - 12, py, 11, hh); ctx.fillRect(px + ww / 2, py, ww / 2, hh); }
          ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < hh; k += 4) { if (open >= .45 && open < .8) ctx.fillRect(px, py + k, ww, 1); }
          // balcón en plantas alternas
          if (y % 2 === 0) { ctx.fillStyle = '#d8d2c4'; ctx.fillRect(px - 8, py + hh, ww + 16, 5); ctx.fillStyle = '#3a3a3a'; for (let k = 0; k < ww + 16; k += 4) ctx.fillRect(px - 8 + k, py + hh - 12, 1, 12); ctx.fillRect(px - 8, py + hh - 13, ww + 16, 2); }
        }
      }
    } else if (style === 'cristal') {
      ctx.fillStyle = night ? '#000' : '#5d7286'; ctx.fillRect(0, 0, W, W);
      const floorOn = [0, 1, 2, 3].map(() => rl() < .55), floorCol = [0, 1, 2, 3].map(() => ['#fff1d6', '#e4ecff', '#ffe2b0', '#f4f6ff'][(rl() * 4) | 0]);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
        const px = x * 32, py = y * 64;
        if (night) { const on = floorOn[y] ? rl() < .85 : rl() < .08; ctx.fillStyle = on ? floorCol[y] : '#010102'; ctx.globalAlpha = on ? .3 + rl() * .3 : 1; ctx.fillRect(px + 1, py + 12, 30, 40); ctx.globalAlpha = 1; continue; }
        const g = ctx.createLinearGradient(px, py, px + 32, py + 64);
        const t = .8 + rl() * .4;
        g.addColorStop(0, `rgb(${120 * t | 0},${150 * t | 0},${175 * t | 0})`); g.addColorStop(1, `rgb(${50 * t | 0},${66 * t | 0},${84 * t | 0})`);
        ctx.fillStyle = g; ctx.fillRect(px + 1, py + 6, 30, 52);
      }
      if (!night) { ctx.fillStyle = 'rgba(30,36,44,.9)'; for (let y = 0; y < 4; y++) ctx.fillRect(0, y * 64, W, 6); }
    } else {
      ctx.fillStyle = night ? '#000' : '#d9d5cc'; ctx.fillRect(0, 0, W, W);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const px = x * 64 + 12, py = y * 64 + 14;
        if (night) {
          const on = r() < .45;
          ctx.fillStyle = on ? ['#ffe2b0', '#fff2d8', '#cfe0ff'][(r() * 3) | 0] : '#0a0a0c';
          ctx.globalAlpha = on ? .6 + r() * .4 : 1;
          ctx.fillRect(px, py, 40, 38); ctx.globalAlpha = 1;
        } else {
          const g = ctx.createLinearGradient(0, py, 0, py + 38); g.addColorStop(0, '#6b7c8a'); g.addColorStop(1, '#2b333b');
          ctx.fillStyle = g; ctx.fillRect(px, py, 40, 38);
          ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(px, py, 40, 3);
          ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(px - 2, py + 38, 44, 4);
        }
      }
    }
    // cubierta (uv ≈ 0..0,03): gris oscuro
    ctx.fillStyle = night ? '#000' : (style === 'med' ? '#9a6a52' : '#6c6e70'); ctx.fillRect(0, W - 8, 8, 8);
    return tex(c);
  });
}

// =====================================================================================
// ATLAS DE ÁRBOLES (ronda 2, pulido): 4 x 2 celdas de 512 px con el árbol entero en silueta (alfa),
// luz cenital horneada. Se usa con tarjetas cruzadas instanciadas (trackBuilder).
//  0 frondoso redondo · 1 frondoso ovalado · 2 eucalipto · 3 tropical
//  4 abeto · 5 pino piñonero/silvestre · 6 palmera · 7 chopo / ciprés
// (coordenadas de canvas: fila 0 arriba = v ∈ [.5, 1])
// =====================================================================================
export function simTreeAtlas() {
  return cached('arboles', () => {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S * 4; c.height = S * 2;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const r = rng(77);
    ctx.clearRect(0, 0, S * 4, S * 2);
    const colCache = new Map();
    const col = (rgb, v) => {
      const R = clamp255(rgb[0] * v) | 0;
      const G = clamp255(rgb[1] * v) | 0;
      const B = clamp255(rgb[2] * v) | 0;
      const key = (R << 16) | (G << 8) | B;
      let s = colCache.get(key);
      if (s === undefined) { s = `rgb(${R},${G},${B})`; colCache.set(key, s); }
      return s;
    };
    let curFill = '', curStroke = '';
    const setFill = (s) => { if (s !== curFill) { ctx.fillStyle = s; curFill = s; } };
    const setStroke = (s) => { if (s !== curStroke) { ctx.strokeStyle = s; curStroke = s; } };
    // racimo de hojas: relleno de sombra + hojas iluminadas desde arriba-izquierda
    const clump = (x0, y0, cx, cy, rx, ry, n, rgb, leaf = 7, dark = .45) => {
      setFill(col(rgb, dark));
      const rx62 = rx * .62, ry62 = ry * .62;
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(x0 + cx + (r() - .5) * rx * .5, y0 + cy + (r() - .5) * ry * .5, rx62, ry62, 0, 0, 7); ctx.fill(); }
      for (let i = 0; i < n; i++) {
        const a = r() * 6.283, d = Math.pow(r(), .6);
        const lx = Math.cos(a) * d, ly = Math.sin(a) * d;
        const x = x0 + cx + lx * rx, y = y0 + cy + ly * ry;
        const lit = .55 + .55 * Math.max(0, -ly * .8 - lx * .35) + d * .15 + (r() - .5) * .3;
        setFill(col(rgb, lit * (.85 + r() * .3)));
        const rot = r() * 6.283;
        const L = leaf * (.6 + r() * .8);
        ctx.beginPath(); ctx.ellipse(x, y, L, L * .5, rot, 0, 7); ctx.fill();
      }
    };
    const trunk = (x0, y0, x, yb, yt, w, rgb, branches = 0) => {
      const g = ctx.createLinearGradient(x0 + x - w, 0, x0 + x + w, 0);
      g.addColorStop(0, col(rgb, 1.15)); g.addColorStop(.6, col(rgb, .75)); g.addColorStop(1, col(rgb, .45));
      ctx.fillStyle = g; curFill = '';
      ctx.beginPath(); ctx.moveTo(x0 + x - w, y0 + yb); ctx.lineTo(x0 + x - w * .45, y0 + yt); ctx.lineTo(x0 + x + w * .45, y0 + yt); ctx.lineTo(x0 + x + w, y0 + yb); ctx.fill();
      setStroke(col(rgb, .7));
      for (let k = 0; k < branches; k++) {
        const y = yb - (yb - yt) * (.35 + r() * .6), s = r() < .5 ? -1 : 1, L = 40 + r() * 70;
        ctx.lineWidth = w * (.35 + r() * .3);
        ctx.beginPath(); ctx.moveTo(x0 + x, y0 + y); ctx.quadraticCurveTo(x0 + x + s * L * .5, y0 + y - L * .2, x0 + x + s * L, y0 + y - L * .65); ctx.stroke();
      }
    };
    const cell = (k) => [(k % 4) * S, Math.floor(k / 4) * S];
    const green = [70, 98, 46], green2 = [60, 88, 44], euc = [104, 118, 84], trop = [46, 82, 40], fir = [38, 64, 44], pine = [58, 80, 48];
    // 0 frondoso redondo
    { const [x0, y0] = cell(0); trunk(x0, y0, 256, 512, 250, 16, [92, 74, 58], 5);
      const lobes = [[256, 200, 150, 120], [160, 250, 95, 80], [352, 245, 95, 80], [210, 120, 95, 85], [305, 125, 95, 85], [256, 290, 110, 70], [256, 90, 80, 70]];
      for (const [x, y, rx, ry] of lobes) clump(x0, y0, x, y, rx, ry, 900, green, 8);
    }
    // 1 frondoso ovalado (más alto)
    { const [x0, y0] = cell(1); trunk(x0, y0, 256, 512, 300, 13, [86, 72, 60], 4);
      const lobes = [[256, 230, 120, 140], [190, 300, 80, 80], [322, 290, 80, 85], [230, 120, 85, 90], [290, 140, 80, 95], [256, 60, 60, 50]];
      for (const [x, y, rx, ry] of lobes) clump(x0, y0, x, y, rx, ry, 850, green2, 7);
    }
    // 2 eucalipto: tronco claro alto, copas sueltas con huecos
    { const [x0, y0] = cell(2); trunk(x0, y0, 256, 512, 120, 12, [196, 186, 168], 6);
      const lobes = [[210, 110, 70, 55], [310, 90, 75, 55], [180, 210, 60, 45], [340, 200, 65, 50], [256, 40, 55, 35], [250, 160, 60, 45]];
      for (const [x, y, rx, ry] of lobes) clump(x0, y0, x, y, rx, ry, 520, euc, 6, .55);
    }
    // 3 tropical (copa ancha y densa)
    { const [x0, y0] = cell(3); trunk(x0, y0, 256, 512, 260, 15, [80, 66, 52], 5);
      const lobes = [[256, 190, 175, 100], [140, 240, 100, 70], [372, 235, 100, 70], [256, 110, 120, 80], [256, 270, 120, 60]];
      for (const [x, y, rx, ry] of lobes) clump(x0, y0, x, y, rx, ry, 1000, trop, 9);
    }
    // 4 abeto: pisos de ramas colgantes
    { const [x0, y0] = cell(4); trunk(x0, y0, 256, 512, 30, 10, [70, 54, 42], 0);
      for (let k = 0; k < 14; k++) {
        const t = k / 13, y = 470 - t * 430, w = 190 * (1 - t) ** 1.1 + 12;
        for (let i = 0; i < 220; i++) {
          const u = r() * 2 - 1, x = 256 + u * w, yy = y + Math.abs(u) * 26 + (r() - .5) * 18;
          const lit = .55 + .45 * (1 - Math.abs(u)) * .5 + (u < 0 ? .25 : 0) + (r() - .5) * .35;
          setStroke(col(fir, lit)); ctx.lineWidth = 2 + r() * 2;
          ctx.beginPath(); ctx.moveTo(x0 + 256 + u * w * .2, y0 + y); ctx.lineTo(x0 + x, y0 + yy); ctx.lineTo(x0 + x + (r() - .5) * 6, y0 + yy + 10 + r() * 14); ctx.stroke();
        }
      }
    }
    // 5 pino: tronco largo, copa irregular arriba
    { const [x0, y0] = cell(5); trunk(x0, y0, 256, 512, 110, 11, [120, 82, 60], 5);
      const lobes = [[230, 110, 110, 55], [320, 140, 90, 45], [180, 170, 70, 40], [270, 60, 80, 40], [330, 210, 55, 30]];
      for (const [x, y, rx, ry] of lobes) clump(x0, y0, x, y, rx, ry, 650, pine, 5, .4);
    }
    // 6 palmera: tronco anillado curvo + hojas
    { const [x0, y0] = cell(6);
      ctx.lineCap = 'round';
      for (let y = 512; y > 120; y -= 6) {
        const t = (512 - y) / 392, x = 256 + Math.sin(t * 1.4) * 26;
        setStroke(col([128, 108, 84], .8 + (y % 12 ? .25 : 0))); ctx.lineWidth = 20 - t * 7;
        ctx.beginPath(); ctx.moveTo(x0 + x, y0 + y); ctx.lineTo(x0 + x, y0 + y - 7); ctx.stroke();
      }
      const tx = 256 + Math.sin(1.4) * 26, ty = 120;
      ctx.lineWidth = 2;
      for (let k = 0; k < 15; k++) {
        const a = (k / 15) * Math.PI * 2, spread = Math.cos(a), up = Math.sin(a);
        const L = 150 + r() * 70, ex = tx + spread * L, ey = ty - up * 40 + L * .35 + (up < 0 ? 40 : 0);
        const mx = tx + spread * L * .5, my = ty - 40 - up * 30;
        for (let s = 0; s <= 1; s += .02) {
          const x = (1 - s) * (1 - s) * tx + 2 * (1 - s) * s * mx + s * s * ex, y = (1 - s) * (1 - s) * ty + 2 * (1 - s) * s * my + s * s * ey;
          const lw = 30 * Math.sin(Math.min(1, s * 1.1) * Math.PI) ** .7;
          const lit = .65 + (up > 0 ? .35 : 0) + (r() - .5) * .3;
          setStroke(col([84, 116, 52], lit));
          ctx.beginPath(); ctx.moveTo(x0 + x, y0 + y); ctx.lineTo(x0 + x - lw * .5, y0 + y + lw * .7); ctx.moveTo(x0 + x, y0 + y); ctx.lineTo(x0 + x + lw * .5, y0 + y + lw * .7); ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';
    }
    // 7 chopo / ciprés columnar
    { const [x0, y0] = cell(7); trunk(x0, y0, 256, 512, 380, 10, [90, 76, 62], 0);
      for (let k = 0; k < 9; k++) { const t = k / 8; clump(x0, y0, 256 + (r() - .5) * 20, 440 - t * 400, 70 * Math.sin((t * .9 + .08) * Math.PI) + 14, 56, 420, [52, 78, 44], 6); }
    }
    return alphaTex(c);
  });
}

// charco de luz de un foco sobre el asfalto (gradiente suave, elíptico por las UV)
export function simLightPool() {
  return cached('charco', () => {
    const W = 128, [c, ctx] = makeCanvas(W, W);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(200,200,200,1)'); g.addColorStop(.65, 'rgba(70,70,70,1)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, W);
    const t = tex(c, { wrap: false }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

// Asfalto PBR de competición (calibrado sobre referencias CC0 Poly Haven/ambientCG):
// carbón profundo con árido mineral, surcos de goma compactada (menor rugosidad), juntas y líneas desgastadas.
export function simAsphaltPBR(width = 14) {
  const key = 'asfPBR_' + width;
  if (_simCache.has(key)) return _simCache.get(key);
  const W = 512, H = 512, r = rng(191);
  const base = fbm(W, H, r, [[128, .34], [32, .28], [8, .22], [2, .16]]);
  const [c, ctx] = makeCanvas(W, H);
  const [rc, rctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H), d = img.data;
  const rimg = rctx.createImageData(W, H), rd = rimg.data;
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const u = x / W;
      // dos carriles sutiles de goma compactada (más oscuros y ligeramente más satinados)
      const g1 = Math.exp(-Math.pow((u - 0.34) / 0.14, 2));
      const g2 = Math.exp(-Math.pow((u - 0.66) / 0.14, 2));
      const rubber = Math.min(1, g1 + g2);
      // bordes polvorientos cerca de las líneas blancas (canicas de goma / polvo)
      const edgeDust = Math.max(0, 1 - u / 0.1) + Math.max(0, (u - 0.9) / 0.1);
      const grain = (r() - 0.5) * 14 + (r() > 0.94 ? 12 : r() < 0.06 ? -9 : 0);
      const v = base[i];
      const tone = 56 - rubber * 10 + edgeDust * 8 + (v - 0.5) * 20 + grain * 0.65;
      const k = i * 4;
      d[k] = clamp255(tone * 1.0);
      d[k + 1] = clamp255(tone * 1.01);
      d[k + 2] = clamp255(tone * 1.05 + 1);
      d[k + 3] = 255;

      // relieve de árido + micro-textura para normalMap
      height[i] = v * 0.6 + (grain * 0.015) * (1 - rubber * 0.25);

      // rugosidad PBR: goma compactada ~0.68 (173), asfalto seco ~0.86 (220), polvo borde ~0.94 (240)
      const rough = clamp255(222 - rubber * 48 + edgeDust * 18 + (v - 0.5) * 28 - grain * 0.8);
      rd[k] = 255; rd[k + 1] = rough; rd[k + 2] = 0; rd[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  // árido mineral fino y sellados de alquitrán (negros brillantes)
  for (let i = 0; i < 6500; i++) {
    const v = 96 + r() * 68;
    ctx.fillStyle = `rgba(${v | 0},${v | 0},${(v * 1.04) | 0},${0.22 + r() * 0.3})`;
    ctx.fillRect(r() * W, r() * H, 1, 1);
  }
  ctx.globalAlpha = 0.28; ctx.fillStyle = '#141518';
  rctx.globalAlpha = 0.55; rctx.fillStyle = 'rgb(255,118,0)';
  for (let i = 0; i < 4; i++) {
    const sx = r() * W, sy = r() * H, sh = 50 + r() * 180;
    ctx.fillRect(sx, sy, 2, sh);
    rctx.fillRect(sx, sy, 2, sh);
  }
  ctx.globalAlpha = 1; rctx.globalAlpha = 1;

  // líneas blancas de límite de pista con desgaste real
  const lw = Math.max(4, Math.round(W * 0.22 / width));
  for (const lx of [0, W - lw]) {
    ctx.fillStyle = '#ecece6'; ctx.fillRect(lx, 0, lw, H);
    rctx.fillStyle = 'rgb(255,162,0)'; rctx.fillRect(lx, 0, lw, H);
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = `rgba(48,50,54,${0.2 + r() * 0.38})`;
      ctx.fillRect(lx + r() * lw, r() * H, 1 + r() * 2, 1 + r() * 3);
    }
  }

  const map = tex(c, { srgb: true });
  const roughnessMap = tex(rc, { srgb: false });
  const normalMap = tex(normalFromHeight(height, W, H, 1.35), { srgb: false });
  for (const t of [map, roughnessMap, normalMap]) (t.userData ||= {}).shared = true;
  const pack = { map, roughnessMap, normalMap };
  _simCache.set(key, pack);
  return pack;
}

// Relieve normal de piano (dientes de sierra / estrías transversales para iluminación rasante)
export function simKerbNormal() {
  return cached('kerbNormal', () => {
    const W = 64, H = 256;
    const h = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const cyc = (y % 32) / 32; // 8 estrías por cada 2 m
      const tooth = cyc < 0.7 ? cyc / 0.7 : (1 - cyc) / 0.3;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const bevel = Math.min(1, u * 5) * Math.min(1, (1 - u) * 5);
        h[y * W + x] = tooth * bevel * 0.9;
      }
    }
    return tex(normalFromHeight(h, W, H, 2.2), { srgb: false });
  });
}


// ================================================= RUIDO Y MARCAS DEL SUELO (datos, no color)
// Ruido de valor teselable, 64 celdas en 256 px y cuatro canales independientes. Los sombreadores del suelo lo leen en vez de calcularlo por
// píxel: cuesta una fracción y, al tener mips, la variación se apaga con la distancia en lugar de hervir.
export const datos = (W, H, d, aniso) => {
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; (t.userData ||= {}).shared = true;
  return t;
};
let _ruidoS = null, _marcas = null;
export function ruidoSuelo() {
  if (_ruidoS) return _ruidoS;
  const W = 256, M = 64, r = rng(4177), g = Float32Array.from({ length: M * M * 4 }, () => r()), d = new Uint8Array(W * W * 4), s = [0, 1, 2, 3].map(k => { const f = k / 4; return f * f * (3 - 2 * f); });
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const i = x >> 2, j = y >> 2, i1 = (i + 1) % M, j1 = (j + 1) % M, fx = s[x & 3], fy = s[y & 3];
    for (let c = 0; c < 4; c++) d[(y * W + x) * 4 + c] = 255 * ((g[(j * M + i) * 4 + c] * (1 - fx) + g[(j * M + i1) * 4 + c] * fx) * (1 - fy) + (g[(j1 * M + i) * 4 + c] * (1 - fx) + g[(j1 * M + i1) * 4 + c] * fx) * fy);
  }
  return _ruidoS = datos(W, W, d, 1);
}
// Marcas de rodadura, teselables: u = 8 m a lo ancho, v = 64 m a lo largo.
// R pasadas de goma (vetas de un ancho de neumático) · G frenadas y derrapes (parejas de ruedas) · B árido estirado en el sentido de la marcha · A grietas selladas
export function marcasPista() {
  if (_marcas) return _marcas;
  const W = 256, H = 512, r = rng(9043), a = new Float32Array(W * H * 4);
  const pon = (x, y, c, v) => { const k = ((((y | 0) % H) + H) % H * W + (((x | 0) % W) + W) % W) * 4 + c; a[k] = 1 - (1 - a[k]) * (1 - v); };
  // trazo a lo largo: x0 centro, ancho w (px), desde y0 durante n px, con deriva, bordes suaves y dibujo interior
  const trazo = (c, x0, w, y0, n, amp, der, ini, fin, dib) => { const ph = r() * 9; for (let k = 0; k < n; k++) { const e = Math.min(1, k / (n * ini + 1), (n - k) / (n * fin + 1)), x = x0 + der * (k / n) ** 2, h = w / 2; for (let q = Math.floor(x - h - 1); q <= x + h + 1; q++) { const b = Math.min(1, Math.max(0, h + .7 - Math.abs(q - x))); if (b) pon(q, y0 + k, c, amp * e * b * (1 - dib * (.5 + .5 * Math.sin((q - x) * 2.1 + ph)))); } } };
  for (let k = 0; k < 150; k++) trazo(0, r() * W, 5 + r() * 10, r() * H, 70 + r() * 330, .12 + r() * .3, (r() - .5) * 16, .3, .3, .25);
  for (let k = 0; k < 13; k++) { const x = r() * W, y = r() * H, n = 50 + r() * 190, am = .35 + r() * .5, de = (r() - .5) * 26; for (const q of k % 4 ? [0, 51] : [0]) trazo(1, x + q, 9, y, n * (q ? .7 + r() * .3 : 1), am, de, .55, .06, .45); }
  const f1 = fbm(W, H, r, [[64, .5], [32, .5]]); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[(y * W + x) * 4 + 2] = r();
  for (let k = 0; k < 7; k++) { let x = r() * W, y = r() * H; const tr = k % 3 === 0; for (let n = tr ? 60 + r() * 110 : 90 + r() * 200; n > 0; n--) { x += tr ? 1 : (r() - .5) * 2.4; y += tr ? (r() - .5) * 1.2 : 1; pon(x, y, 3, .85); pon(x + (tr ? 0 : 1), y + (tr ? 1 : 0), 3, .5); } }
  const d = new Uint8Array(W * H * 4), B = (x, y) => a[((y + H) % H * W + (x + W) % W) * 4 + 2];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4; let v = 0; for (let q = -2; q <= 2; q++) v += B(x, y + q); d[k] = 255 * a[k]; d[k + 1] = 255 * a[k + 1]; d[k + 2] = clamp255(255 * (.5 + (v / 5 - .5) * 1.5 + (f1[y * W + x] - .5) * .6)); d[k + 3] = 255 * a[k + 3]; }
  return _marcas = datos(W, H, d, Math.min(8, MAX_ANISO));
}
