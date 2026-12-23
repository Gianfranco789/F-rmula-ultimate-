// [envLab] Generador procedural de árboles 3D (tronco, ramas jerárquicas, racimos de hojas con normales
// esféricas; LOD0 y LOD1). Adaptado del Environment Showcase V2 (concept-showcase/environment-v2/js/trees.js):
// se conservan solo el esqueleto, la geometría por nivel y las texturas; los impostores, la dispersión y los
// materiales PBR del showcase NO se traen (en el juego el nivel lejano son las tarjetas originales del circuito
// y los materiales son Lambert, como el resto de la escenografía).
import * as THREE from 'three';
import { rand, clamp, sstep, dataTex as labDataTex } from './common.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
// ---------------------------------------------------------------- especies
// h: altura canónica (m) · gen: generador · leaf: textura de racimo · card: tamaño de racimo (m)
export const SPECIES = {
  oak:        { name: 'Roble',            h: 17, gen: 'broad', trunk: .34, girth: .024, crownW: .78, crownY: .6, n1: 8, n2: 4, n3: 3, spread: [62, 38], leaf: 'broad', card: 2.0, leafCol: '#58733a', bark: 'rough', barkCol: '#5f5245', lod1: 3 },
  plane:      { name: 'Plátano de sombra', h: 20, gen: 'broad', trunk: .38, girth: .022, crownW: .72, crownY: .62, n1: 7, n2: 4, n3: 3, spread: [55, 32], leaf: 'broad', card: 2.3, leafCol: '#65823f', bark: 'mottled', barkCol: '#9c967f', lod1: 3 },
  hornbeam:   { name: 'Carpe',            h: 14, gen: 'broad', trunk: .25, girth: .02, crownW: .6, crownY: .55, n1: 9, n2: 4, n3: 3, spread: [48, 30], leaf: 'small', card: 1.6, leafCol: '#5f7e36', bark: 'smooth', barkCol: '#7d7a72', lod1: 3 },
  stonepine:  { name: 'Pino piñonero',    h: 16, gen: 'umbrella', trunk: .62, girth: .024, crownW: .62, crownY: .82, n1: 5, n2: 5, n3: 3, spread: [52, 30], leaf: 'pine', card: 2.1, leafCol: '#4f6834', bark: 'plates', barkCol: '#7b5a44', lod1: 3 },
  spruce:     { name: 'Pícea',            h: 24, gen: 'conifer', trunk: .1, girth: .016, crownW: .23, whorl: .55, droop: -.32, leaf: 'needle', card: 1.7, leafCol: '#2f4b33', bark: 'rough', barkCol: '#54453a', lod1: 2 },
  fir:        { name: 'Abeto',            h: 21, gen: 'conifer', trunk: .12, girth: .017, crownW: .2, whorl: .6, droop: -.08, leaf: 'needle', card: 1.5, leafCol: '#36533a', bark: 'smooth', barkCol: '#6a6259', lod1: 2 },
  birch:      { name: 'Abedul',           h: 15, gen: 'broad', trunk: .4, girth: .013, crownW: .38, crownY: .62, n1: 8, n2: 3, n3: 3, spread: [34, 26], leaf: 'small', card: 1.25, leafCol: '#7d9443', bark: 'birch', barkCol: '#e4e1d8', lod1: 3, sparse: .7, hang: .5 },
  eucalyptus: { name: 'Eucalipto',        h: 22, gen: 'broad', trunk: .45, girth: .017, crownW: .45, crownY: .66, n1: 6, n2: 3, n3: 3, spread: [40, 26], leaf: 'euc', card: 2.0, leafCol: '#7f8f73', bark: 'smooth', barkCol: '#c8c0ad', lod1: 3, sparse: .62, hang: .8 },
  poplar:     { name: 'Chopo',            h: 22, gen: 'broad', trunk: .18, girth: .016, crownW: .2, crownY: .55, n1: 12, n2: 3, n3: 2, spread: [20, 14], leaf: 'small', card: 1.5, leafCol: '#5f8237', bark: 'rough', barkCol: '#827a6c', lod1: 3 },
  palm:       { name: 'Palmera',          h: 13, gen: 'palm', girth: .028, leaf: 'palm', leafCol: '#6b8a3a', bark: 'palm', barkCol: '#8a7a62', lod1: 1 },
  shrub:      { name: 'Arbusto',          h: 2.6, gen: 'broad', trunk: .04, girth: .02, crownW: 1.1, crownY: .5, n1: 7, n2: 3, n3: 2, spread: [70, 40], leaf: 'small', card: .9, leafCol: '#55703a', bark: 'smooth', barkCol: '#5a5048', lod1: 3 }
};

// ---------------------------------------------------------------- texturas (corteza y racimos)
const tcache = new Map();
function dataTex(rgba, w, h, srgb, wrap = true) { return labDataTex(null, rgba, w, h, srgb, wrap); }
function hexRGB(h) { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; }

export function barkTex(type, col) {
  const key = 'bark_' + type + col;
  if (tcache.has(key)) return tcache.get(key);
  const W = 128, H = 256, r = rand(type.length * 31 + 7);
  const hgt = new Float32Array(W * H), rgb = new Float32Array(W * H * 3);
  const base = hexRGB(col);
  const n2 = (x, y, f) => { // ruido periódico en x
    const s = Math.sin, c = Math.cos;
    return (s(x * f * 6.283 / W + s(y * .05) * 2) + s(y * f * .07 + c(x * f * 6.283 / W) * 1.7)) * .25 + .5;
  };
  const rough = [];
  for (let k = 0; k < 26; k++) rough.push([r() * W, r() * 6 + 2, r() * .5 + .5]);
  const blobs = []; for (let k = 0; k < 70; k++) blobs.push([r() * W, r() * H, 6 + r() * 22, r()]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    let h = .5, tone = 1, tint = [1, 1, 1];
    if (type === 'rough' || type === 'plates') {
      let f = 0;
      for (const [cx, w, a] of rough) { let dx = Math.abs(((x - cx - Math.sin(y * .045 + cx) * 4) % W + W) % W); dx = Math.min(dx, W - dx); f = Math.max(f, a * (1 - clamp(dx / w))); }
      h = 1 - f * .9 + (n2(x, y, 3) - .5) * .25;
      if (type === 'plates') { const py = Math.floor((y + Math.floor(x / 22) * 13) / 26); h *= (y + Math.floor(x / 22) * 13) % 26 < 2 ? .4 : 1; tone = .85 + ((py * 7919 + Math.floor(x / 22) * 31) % 10) / 30; }
      tone *= .55 + h * .6;
    } else if (type === 'smooth' || type === 'mottled') {
      h = .7 + (n2(x, y, 2) - .5) * .2;
      tone = .85 + (n2(x * 1.7, y * 1.3, 4) - .5) * .25;
      if (type === 'mottled') for (const [bx, by, br, bc] of blobs) {
        const dx = Math.min(Math.abs(x - bx), W - Math.abs(x - bx)), dy = y - by;
        if (dx * dx + dy * dy * .6 < br * br) { tint = bc < .33 ? [.78, .8, .7] : bc < .66 ? [1.12, 1.1, .95] : [.9, .95, .85]; h += .05; }
      }
    } else if (type === 'birch') {
      h = .8; tone = .95 + (n2(x, y, 2) - .5) * .12;
      const ly = (y * 7) % 23; if (ly < 2 && n2(x, y * 3, 5) > .45) { tone = .25; h = .5; }
      for (const [bx, by, br, bc] of blobs) { const dx = Math.min(Math.abs(x - bx), W - Math.abs(x - bx)), dy = (y - by) * 1.8; if (bc < .25 && dx * dx + dy * dy < br * br * .25) { tone = .18; h = .55; } }
    } else if (type === 'palm') {
      const ry = y % 16; h = ry < 3 ? .3 : .75 + (n2(x, y, 3) - .5) * .3; tone = ry < 3 ? .55 : .9 + (n2(x, y, 6) - .5) * .25;
    }
    hgt[i] = h;
    rgb[i * 3] = base[0] * tone * tint[0]; rgb[i * 3 + 1] = base[1] * tone * tint[1]; rgb[i * 3 + 2] = base[2] * tone * tint[2];
  }
  const map = new Uint8Array(W * H * 4), nrm = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const hx = hgt[y * W + (x + 1) % W] - hgt[y * W + (x + W - 1) % W], hy = hgt[((y + 1) % H) * W + x] - hgt[((y + H - 1) % H) * W + x];
    const n = new V3(-hx * 3, -hy * 3, 1).normalize();
    map[i * 4] = clamp(rgb[i * 3], 0, 255); map[i * 4 + 1] = clamp(rgb[i * 3 + 1], 0, 255); map[i * 4 + 2] = clamp(rgb[i * 3 + 2], 0, 255); map[i * 4 + 3] = 255;
    nrm[i * 4] = (n.x * .5 + .5) * 255; nrm[i * 4 + 1] = (n.y * .5 + .5) * 255; nrm[i * 4 + 2] = (n.z * .5 + .5) * 255; nrm[i * 4 + 3] = 255;
  }
  const out = { map: dataTex(map, W, H, true), normalMap: dataTex(nrm, W, H, false) };
  tcache.set(key, out);
  return out;
}

// racimo de hojas con alfa recortado y color dilatado (sin halos oscuros en los mipmaps)
export function leafTex(type, col) {
  const key = 'leaf_' + type + col;
  if (tcache.has(key)) return tcache.get(key);
  const S = 512, r = rand(type.length * 97 + 3);
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  const base = new THREE.Color(col), hsl = {}; base.getHSL(hsl);
  const shade = (dl, dh = 0, ds = 0) => { const k = new THREE.Color().setHSL(hsl.h + dh, clamp(hsl.s + ds), clamp(hsl.l + dl)); return '#' + k.getHexString(); };
  const leaf = (x, y, L, Wd, rot, fill, rib = true) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(Wd, -L * .25, Wd * .9, -L * .75, 0, -L);
    g.bezierCurveTo(-Wd * .9, -L * .75, -Wd, -L * .25, 0, 0);
    g.fillStyle = fill; g.fill();
    if (rib) { g.strokeStyle = 'rgba(255,255,230,.16)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -1); g.lineTo(0, -L * .9); g.stroke(); }
    g.restore();
  };
  const twig = (x0, y0, x1, y1, w) => { g.strokeStyle = '#4a3a2c'; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (r() - .5) * 40, (y0 + y1) / 2, x1, y1); g.stroke(); };
  g.clearRect(0, 0, S, S);
  if (type === 'broad' || type === 'small') {
    const n = type === 'broad' ? 165 : 340, L0 = type === 'broad' ? 50 : 26;
    const tips = [];
    for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (r() - .5) * 2.6, d = 150 + r() * 80; tips.push([S / 2 + Math.cos(a) * d, S * .62 + Math.sin(a) * d]); twig(S / 2, S * .62, tips[k][0], tips[k][1], 4 - k * .3); }
    for (let i = 0; i < n; i++) {
      const tp = tips[i % tips.length], t = Math.sqrt(r());
      const x = S / 2 + (tp[0] - S / 2) * t + (r() - .5) * 70, y = S * .62 + (tp[1] - S * .62) * t + (r() - .5) * 70;
      const d = Math.hypot(x - S / 2, y - S / 2) / (S / 2); if (d > .95) continue;
      const lit = (y < S / 2 ? .05 : -.04) + (r() - .5) * .12;
      leaf(x, y, L0 * (.7 + r() * .6), L0 * (type === 'broad' ? .42 : .38), r() * 6.283, shade(lit, (r() - .5) * .03, (r() - .5) * .1));
    }
  } else if (type === 'euc') {
    for (let k = 0; k < 6; k++) twig(S * (.15 + k * .14), S * .06, S * (.1 + k * .16) + (r() - .5) * 60, S * .45, 3);
    for (let i = 0; i < 70; i++) {
      const x = S * .08 + r() * S * .84, y = S * .1 + r() * S * .45;
      leaf(x, y, 110 + r() * 70, 15 + r() * 6, Math.PI + (r() - .5) * .7, shade((r() - .5) * .14, (r() - .5) * .02, -.05 + r() * .08), false);
    }
  } else if (type === 'needle') {
    // ramilla de pícea vista desde arriba: eje + brotes laterales cubiertos de acículas
    const axis = (x0, y0, x1, y1, L, depth) => {
      const n = Math.max(6, L / 4);
      for (let i = 0; i < n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, ang = Math.atan2(y1 - y0, x1 - x0);
        for (const sgn of [-1, 1]) {
          const a = ang + sgn * (.9 + r() * .5), l = (10 + r() * 7) * (1 - t * .35);
          g.strokeStyle = shade((t > .8 ? .1 : 0) + (r() - .5) * .14 - (depth ? .03 : 0)); g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
        }
      }
      if (depth < 2) for (let k = 0; k < 6; k++) {
        const t = .15 + k * .13, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, ang = Math.atan2(y1 - y0, x1 - x0) + (k % 2 ? 1 : -1) * (.7 + r() * .3);
        const l = L * (.42 - t * .25);
        axis(x, y, x + Math.cos(ang) * l, y + Math.sin(ang) * l, l, depth + 1);
      }
    };
    axis(S * .04, S * .5, S * .97, S * .5, S * .93, 0);
  } else if (type === 'pine') {
    for (let k = 0; k < 9; k++) {
      const cx = S * (.2 + r() * .6), cy = S * (.25 + r() * .5);
      twig(S / 2, S * .9, cx, cy, 3);
      for (let i = 0; i < 120; i++) {
        const a = r() * 6.283, l = 45 + r() * 70;
        g.strokeStyle = shade((Math.sin(a) < 0 ? .06 : -.05) + (r() - .5) * .12); g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * .8); g.stroke();
      }
    }
  } else if (type === 'palm') {
    // hoja pinnada: raquis vertical (v), foliolos a ambos lados
    g.strokeStyle = shade(.08, 0, -.15); g.lineWidth = 6; g.beginPath(); g.moveTo(S / 2, S); g.lineTo(S / 2, 0); g.stroke();
    for (let y = S - 20; y > 6; y -= 7) {
      const t = 1 - y / S, L = (60 + 170 * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** .8) * (.85 + r() * .3);
      for (const sgn of [-1, 1]) {
        g.strokeStyle = shade((r() - .5) * .12 + (sgn > 0 ? .03 : -.03)); g.lineWidth = 5;
        g.beginPath(); g.moveTo(S / 2, y); g.quadraticCurveTo(S / 2 + sgn * L * .5, y - 12, S / 2 + sgn * L, y + 22 + r() * 8); g.stroke();
      }
    }
  }
  // dilatación del color en zonas transparentes
  const id = g.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  const avg = hexRGB(col);
  for (let y = 0; y < S; y++) {
    const sy = S - 1 - y; // DataTexture: filas desde abajo
    for (let x = 0; x < S; x++) {
      const i = (sy * S + x) * 4, o = (y * S + x) * 4, a = id[i + 3];
      if (a > 8) { out[o] = id[i]; out[o + 1] = id[i + 1]; out[o + 2] = id[i + 2]; }
      else { out[o] = avg[0] * .8; out[o + 1] = avg[1] * .8; out[o + 2] = avg[2] * .8; }
      out[o + 3] = a;
    }
  }
  const t = dataTex(out, S, S, true, false);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  tcache.set(key, t);
  return t;
}

// ---------------------------------------------------------------- esqueleto
function skeleton(sp, seed) {
  const r = rand(seed), H = sp.h;
  const tubes = [], clusters = [];
  const crownC = new V3(0, H * (sp.crownY || .6), 0);
  let crownR = new V3(H * (sp.crownW || .5) * .5, H * (1 - (sp.crownY || .6)) * .95, H * (sp.crownW || .5) * .5);
  const rBase = H * sp.girth;
  const jitter = (v, a) => v.add(new V3((r() - .5) * a, (r() - .5) * a, (r() - .5) * a)).normalize();
  const rotTo = (dir, angDeg, az) => { // dirección a 'ang' de dir con azimut az
    const a = THREE.MathUtils.degToRad(angDeg);
    const t1 = Math.abs(dir.y) < .95 ? new V3().crossVectors(dir, UP).normalize() : new V3(1, 0, 0);
    const t2 = new V3().crossVectors(dir, t1);
    return dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(t1, Math.sin(a) * Math.cos(az)).addScaledVector(t2, Math.sin(a) * Math.sin(az)).normalize();
  };
  // polilínea curvada con radios que se estrechan
  const limb = (p0, dir, len, r0, r1, level, segs, bendUp) => {
    const pts = [p0.clone()]; let p = p0.clone(), d = dir.clone();
    for (let s = 0; s < segs; s++) {
      d.y += bendUp / segs; jitter(d, .25);
      p = p.clone().addScaledVector(d, len / segs); pts.push(p);
    }
    for (let s = 0; s < segs; s++) tubes.push({ a: pts[s], b: pts[s + 1], r0: r0 + (r1 - r0) * s / segs, r1: r0 + (r1 - r0) * (s + 1) / segs, level });
    return pts;
  };
  if (sp.gen === 'broad' || sp.gen === 'umbrella') {
    const trunkH = H * sp.trunk;
    const umb = sp.gen === 'umbrella';
    // tronco con ligera inclinación (líder hasta la copa en especies redondas)
    const lean = new V3((r() - .5) * .12, 1, (r() - .5) * .12).normalize();
    const leadH = umb ? trunkH * 1.02 : H * .82;
    const trunkPts = limb(new V3(0, -.4, 0), lean, leadH + .4, rBase, umb ? rBase * .7 : rBase * .18, 0, umb ? 5 : 7, 0);
    if (umb) crownR = new V3(H * sp.crownW * .5, H * .12, H * sp.crownW * .5), crownC.set(trunkPts.at(-1).x, H * .86, trunkPts.at(-1).z);
    const along = (t) => { const f = t * (trunkPts.length - 1), i = Math.min(trunkPts.length - 2, Math.floor(f)); return trunkPts[i].clone().lerp(trunkPts[i + 1], f - i); };
    for (let i = 0; i < sp.n1; i++) {
      const tH = umb ? 1 - r() * .08 : (sp.trunk * H + (leadH - sp.trunk * H) * (i / sp.n1) ** .9) / leadH;
      const p = umb ? trunkPts.at(-1).clone() : along(clamp(tH, .02, .98));
      const az = i * 2.39996 + r() * .5;
      const hf = clamp((p.y - sp.trunk * H) / (H - sp.trunk * H));
      const ang = umb ? 55 + r() * 15 : THREE.MathUtils.lerp(sp.spread[0], sp.spread[1], hf) + (r() - .5) * 12;
      const dir = rotTo(UP, ang, az);
      // longitud según la envolvente elíptica de la copa a esa altura
      const ey = clamp((p.y - crownC.y) / crownR.y, -1, 1);
      const env = umb ? 1 : Math.sqrt(Math.max(.08, 1 - ey * ey));
      const len = (umb ? crownR.x * 1.0 : crownR.x * env * 1.05) * (.85 + r() * .3);
      const r0 = rBase * (umb ? .55 : .45) * (1 - hf * .5);
      const pts = limb(p, dir, len, r0, r0 * .25, 1, 3, umb ? -.15 : .25 - (sp.hang || 0) * .25);
      // secundarias
      for (let j = 0; j < sp.n2; j++) {
        const t = .35 + .6 * (j / Math.max(1, sp.n2 - 1)) + (r() - .5) * .1;
        const f = t * 3, k = Math.min(2, Math.floor(f)), q = pts[k].clone().lerp(pts[k + 1], f - k);
        const pd = pts[k + 1].clone().sub(pts[k]).normalize();
        const d2 = rotTo(pd, 30 + r() * 25, r() * 6.283);
        if (umb) d2.y = Math.abs(d2.y) * .5 + .15;
        const l2 = len * (.5 - t * .18) * (.8 + r() * .4);
        const p2 = limb(q, d2.normalize(), l2, r0 * .3, r0 * .08, 2, 2, .15 - (sp.hang || 0) * .5);
        // ramillas → racimos
        for (let m = 0; m < sp.n3; m++) {
          if (sp.sparse && r() > sp.sparse + .25) continue;
          const tt = .4 + .6 * m / Math.max(1, sp.n3 - 1);
          const qq = p2[1].clone().lerp(p2[2], tt * .5 + .5).addScaledVector(rotTo(d2, 50, r() * 6.283), l2 * .25);
          clusters.push({ p: qq, dir: d2.clone(), s: sp.card * (.8 + r() * .45), level: 3 });
        }
      }
      clusters.push({ p: pts[3].clone(), dir: dir.clone(), s: sp.card * 1.1, level: 2 });
    }
    // relleno interior de la copa (densidad, evita copas huecas) — racimos más oscuros
    const nFill = Math.round(sp.n1 * (umb ? 9 : 10) * (sp.sparse || 1) ** 1.5);
    for (let i = 0; i < nFill; i++) {
      const a = r() * 6.283, u = r() * 2 - 1, rr = .5 + Math.sqrt(r()) * .48;
      const dir = new V3(Math.cos(a) * Math.sqrt(1 - u * u), u * (umb ? .4 : 1), Math.sin(a) * Math.sqrt(1 - u * u));
      const p = crownC.clone().add(new V3(dir.x * crownR.x * rr, dir.y * crownR.y * rr, dir.z * crownR.z * rr));
      clusters.push({ p, dir, s: sp.card * (.9 + r() * .4), level: rr > .8 ? 3 : 4 });
    }
  } else if (sp.gen === 'conifer') {
    const trunkTop = H, base = H * sp.trunk;
    limb(new V3(0, -.4, 0), new V3(0, 1, 0), trunkTop + .4, rBase, .02, 0, 9, 0);
    crownC.set(0, (base + H) / 2, 0); crownR = new V3(H * sp.crownW, (H - base) / 2, H * sp.crownW);
    let y = base, k = 0;
    while (y < H - .3) {
      const hf = (y - base) / (H - base), R = H * sp.crownW * Math.pow(1 - hf, .92) + .25;
      const nb = 5 + (k % 2);
      for (let i = 0; i < nb; i++) {
        const az = i / nb * 6.283 + k * .7 + r() * .4;
        const dir = new V3(Math.cos(az), sp.droop * (1 - hf * .7) + (r() - .5) * .1, Math.sin(az)).normalize();
        const len = R * (.85 + r() * .3);
        const pts = limb(new V3(0, y, 0), dir, len, rBase * .22 * (1 - hf * .7), .015, 1, 2, sp.droop < -.2 ? .18 : .05);
        // ramillas planas a lo largo de la rama (pisos colgantes)
        const nc = Math.max(1, Math.round(len / (sp.card * .4)));
        for (let c = 0; c < nc; c++) {
          const t = (c + .7) / (nc + .2), f = t * 2, kk = Math.min(1, Math.floor(f));
          const q = pts[kk].clone().lerp(pts[kk + 1], f - kk);
          clusters.push({ p: q, dir: dir.clone(), s: sp.card * (1 - t * .3) * (.85 + r() * .3) * (1 - hf * .35), level: 3, flat: true });
        }
      }
      // relleno interior junto al tronco: sin él la pícea se ve como un esqueleto a contraluz
      for (let i = 0; i < 4; i++) { const az = r() * 6.283, rf = .25 + r() * .35; clusters.push({ p: new V3(Math.cos(az) * R * rf, y + .2, Math.sin(az) * R * rf), dir: new V3(Math.cos(az), -.2, Math.sin(az)), s: sp.card * 1.1 * (1 - hf * .4), level: 3, flat: false }); }
      y += sp.whorl * (.8 + r() * .4) * (1 - hf * .4); k++;
    }
    clusters.push({ p: new V3(0, H - .2, 0), dir: UP.clone(), s: sp.card * .6, level: 3, flat: false });
  } else if (sp.gen === 'palm') {
    const bend = new V3(r() - .5, 0, r() - .5).normalize().multiplyScalar(.9 + r() * .6);
    const pts = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new V3(bend.x * t * t * 1.6, t * H - .3, bend.z * t * t * 1.6)); }
    for (let i = 0; i < 8; i++) tubes.push({ a: pts[i], b: pts[i + 1], r0: H * sp.girth * (1.15 - i / 8 * .4), r1: H * sp.girth * (1.15 - (i + 1) / 8 * .4), level: 0 });
    crownC.copy(pts[8]); crownR = new V3(4.5, 2, 4.5);
    for (let i = 0; i < 16; i++) clusters.push({ p: pts[8].clone(), dir: new V3(Math.cos(i * 2.39996), i < 4 ? .9 : i > 12 ? -.7 : .25 - (i - 4) * .08, Math.sin(i * 2.39996)).normalize(), s: 4.6 + r() * 1.2, level: 3, frond: true });
  }
  let R = 0; for (const c of clusters) R = Math.max(R, Math.hypot(c.p.x, c.p.z) + c.s * .5);
  for (const t of tubes) R = Math.max(R, Math.hypot(t.b.x, t.b.z));
  return { tubes, clusters, crownC, crownR, H, R };
}

// ---------------------------------------------------------------- geometría de un nivel de detalle
function buildGeo(sp, sk, lod, seed) {
  const r = rand(seed + lod * 101);
  // corteza
  const P = [], N = [], UV = [], C = [], I = [];
  const radial = lod === 0 ? 7 : 4, maxLevel = lod === 0 ? 3 : 1;
  for (const t of sk.tubes) {
    if (t.level > maxLevel) continue;
    if (lod > 0 && t.r0 < sk.H * .004) continue;
    const d = new V3().subVectors(t.b, t.a), L = d.length(); d.normalize();
    const t1 = Math.abs(d.y) < .95 ? new V3().crossVectors(d, UP).normalize() : new V3(1, 0, 0), t2 = new V3().crossVectors(d, t1);
    const base = P.length / 3;
    const vRep = L / Math.max(.6, t.r0 * 6.283);
    for (let e = 0; e < 2; e++) for (let k = 0; k <= radial; k++) {
      const a = k / radial * 6.283, rr = e ? t.r1 : t.r0, c = e ? t.b : t.a;
      const n = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a));
      P.push(c.x + n.x * rr, c.y + n.y * rr, c.z + n.z * rr); N.push(n.x, n.y, n.z);
      UV.push(k / radial * (t.r0 > .15 ? 2 : 1), e * vRep + (t.a.y * .37 % 1));
      const ao = clamp(.55 + c.y / sk.H * .6, .5, 1) * (t.level === 0 ? 1 : .85);
      C.push(ao, ao, ao);
    }
    for (let k = 0; k < radial; k++) { const a = base + k, b = a + 1, c = a + radial + 1, dd = c + 1; I.push(a, c, b, b, c, dd); }
  }
  const bark = new THREE.BufferGeometry();
  bark.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  bark.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  bark.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  bark.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  bark.setIndex(I);
  // hojas
  const lp = [], ln = [], lu = [], lc = [], li = [];
  const cc = sk.crownC, cr = sk.crownR;
  const addCard = (c, nrm, upH, w, h, dark, offsetY = .5) => {
    let a = new V3().crossVectors(upH, nrm); if (a.lengthSq() < 1e-4) a.set(1, 0, 0); a.normalize();
    const b = new V3().crossVectors(nrm, a).normalize();
    const base = lp.length / 3;
    const corners = [[-.5, -offsetY], [.5, -offsetY], [-.5, 1 - offsetY], [.5, 1 - offsetY]];
    for (const [u, v] of corners) {
      const p = c.clone().addScaledVector(a, u * w).addScaledVector(b, v * h);
      // normal esférica respecto al centro de la copa (o al eje en coníferas)
      const ctr = sp.gen === 'conifer' ? new V3(0, p.y - cr.x * .5, 0) : cc;
      const out = new V3().subVectors(p, ctr); out.y *= sp.gen === 'umbrella' ? 2.2 : 1; out.normalize();
      const n = nrm.clone().multiplyScalar(.3).addScaledVector(out, .7).normalize();
      lp.push(p.x, p.y, p.z); ln.push(n.x, n.y, n.z); lu.push(u + .5, v + offsetY);
      // oclusión: más oscuro hacia el interior y la base de la copa
      const dd = sp.gen === 'conifer'
        ? clamp(Math.hypot(p.x, p.z) / Math.max(.5, cr.x * (1 - clamp((p.y - (cc.y - cr.y)) / (2 * cr.y)) * .9)))
        : clamp(Math.sqrt(((p.x - cc.x) / cr.x) ** 2 + ((p.y - cc.y) / cr.y) ** 2 + ((p.z - cc.z) / cr.z) ** 2));
      const hy = clamp((p.y - (cc.y - cr.y)) / (2 * cr.y));
      const ao = (.38 + .62 * sstep(.15, 1, dd)) * (.72 + .28 * hy) * dark;
      lc.push(ao, ao * (1 + (hy - .5) * .04), ao * .97);
    }
    li.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  };
  // LOD1: racimos fusionados por celdas (conserva silueta y cobertura con ~1/4 de tarjetas)
  let clusters = sk.clusters;
  if (lod > 0) {
    const cell = sp.card * (sp.gen === 'conifer' ? 1.25 : 1.9), map = new Map();
    clusters = sk.clusters.filter(c => c.frond);
    for (const cl of sk.clusters) {
      if (cl.frond) continue;
      const k = Math.floor(cl.p.x / cell) + ',' + Math.floor(cl.p.y / cell) + ',' + Math.floor(cl.p.z / cell);
      let e = map.get(k);
      if (!e) { e = { p: new V3(), dir: new V3(), n: 0, flat: cl.flat, level: cl.level, s: 0 }; map.set(k, e); }
      e.p.add(cl.p); e.dir.add(cl.dir); e.n++; e.s = Math.max(e.s, cl.s);
    }
    for (const e of map.values()) clusters.push({ p: e.p.divideScalar(e.n), dir: e.dir.normalize(), s: Math.max(e.s * 1.35, cell * 1.3), flat: sp.gen === 'conifer' ? false : e.flat, level: e.n > 2 ? 3 : e.level });
  }
  const broadScale = sp.gen === 'conifer' ? 1.3 : 1.45;
  clusters.forEach((cl) => {
    const s = cl.s * (cl.frond ? 1 : (lod === 0 ? broadScale : 1.12));
    if (cl.frond) {
      // hoja de palmera: tira arqueada (5 tramos) con caída hacia la punta
      const segs = lod === 0 ? 6 : 3, w = 1.5;
      const base = lp.length / 3, side = new V3().crossVectors(cl.dir, UP).normalize();
      for (let k = 0; k <= segs; k++) {
        const t = k / segs;
        const p = cl.p.clone().addScaledVector(cl.dir, s * t); p.y -= (t * t) * s * .55;
        const n = new V3().crossVectors(side, cl.dir).normalize(); if (n.y < 0) n.negate();
        for (const u of [-1, 1]) {
          const q = p.clone().addScaledVector(side, u * w * .5 * Math.sin(Math.min(1, t * 1.3 + .15) * Math.PI) * .9 + u * .05);
          q.y -= Math.abs(u) * .15 * t;
          lp.push(q.x, q.y, q.z); ln.push(n.x, n.y * .8 + .2, n.z); lu.push(u * .5 + .5, t);
          const ao = .6 + .4 * t; lc.push(ao, ao, ao);
        }
      }
      for (let k = 0; k < segs; k++) { const a = base + k * 2; li.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
      return;
    }
    const nCards = lod === 0 ? (cl.flat ? 2 : 3) : 2;
    const dark = cl.level === 4 ? .7 : 1;
    for (let k = 0; k < nCards; k++) {
      let nrm, upH;
      if (cl.flat) { // pisos de conífera: ramillas casi horizontales siguiendo la rama
        const side = new V3().crossVectors(cl.dir, UP).normalize();
        nrm = UP.clone().multiplyScalar(.62).addScaledVector(side, (k ? 1 : -1) * (.55 + r() * .25)).normalize();
        upH = cl.dir.clone();
        addCard(cl.p, nrm, upH, s * .75, s, dark, .1);
        continue;
      }
      if (sp.leaf === 'euc' || sp.hang) { nrm = new V3(r() - .5, (r() - .5) * .3, r() - .5).normalize(); upH = UP.clone(); }
      else { nrm = new V3(r() - .5, r() - .3, r() - .5).normalize().addScaledVector(cl.dir, .6).normalize(); upH = new V3(r() - .5, 1, r() - .5).normalize(); }
      addCard(cl.p, nrm, upH, s, s, dark, sp.leaf === 'euc' ? .9 : .5);
    }
  });
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(lu, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  leaves.setIndex(li);
  return { bark, leaves };
}


// ---------------------------------------------------------------- modelo por especie (geometría compartida, en caché)
const modelCache = new Map();
export function speciesModel(key) {
  if (modelCache.has(key)) return modelCache.get(key);
  const sp = SPECIES[key], seed = key.length * 1013 + key.charCodeAt(0) * 7;
  const sk = skeleton(sp, seed);
  const g0 = buildGeo(sp, sk, 0, seed), g1 = buildGeo(sp, sk, 1, seed);
  for (const g of [g0.bark, g0.leaves, g1.bark, g1.leaves]) { g.computeBoundingSphere(); g.userData.shared = true; }
  const tris = (g) => g.index.count / 3;
  const m = { sp, sk, g0, g1, tris: { lod0: tris(g0.bark) + tris(g0.leaves), lod1: tris(g1.bark) + tris(g1.leaves) } };
  modelCache.set(key, m);
  return m;
}
