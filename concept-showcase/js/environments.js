// FORMULA ULTIMATE — Photorealistic Environments (Poly Haven CC0 HDRIs + Photogrammetry PBR)
// Three genuinely distinct art-directed scenes:
//  1. ATELIER GARAGE (studio_small_09_1k.hdr + concrete_floor_worn_001 PBR)
//  2. HERO MENU      (industrial_sunset_02_puresky_1k.hdr + golden-hour pit straight)
//  3. GRAND PRIX     (kloofendal_48d_partly_cloudy_puresky_1k.hdr + sweeping S-curve, asphalt_track, gravel_road, aerial_grass_rock)
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const texLoader = new THREE.TextureLoader();
const rgbeLoader = new RGBELoader();

const _pbrCache = new Map();
const _hdriCache = new Map();

function loadTex(url, { srgb = false, repeatX = 1, repeatY = 1, anisotropy = 12 } = {}) {
  const t = texLoader.load(url);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = anisotropy;
  return t;
}

export function loadPBRSet(name, repeatX = 1, repeatY = 1) {
  const key = `${name}:${repeatX}:${repeatY}`;
  if (_pbrCache.has(key)) return _pbrCache.get(key);
  const base = `./assets/pbr/${name}`;
  const set = {
    map: loadTex(`${base}_diff.jpg`, { srgb: true, repeatX, repeatY }),
    normalMap: loadTex(`${base}_nor_gl.jpg`, { srgb: false, repeatX, repeatY }),
    roughnessMap: loadTex(`${base}_rough.jpg`, { srgb: false, repeatX, repeatY })
  };
  _pbrCache.set(key, set);
  return set;
}

export async function loadHDRI(renderer, filename) {
  if (_hdriCache.has(filename)) return _hdriCache.get(filename);
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const equirect = await rgbeLoader.loadAsync(`./assets/hdris/${filename}`);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  const envRT = pmrem.fromEquirectangular(equirect);
  pmrem.dispose();
  const entry = { envMap: envRT.texture, bgTexture: equirect, envRT };
  _hdriCache.set(filename, entry);
  return entry;
}

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// =========================================================================
// CUSTOM MOTORSPORT ASPHALT MATERIAL (Poly Haven asphalt_track + racing groove + track lines)
// =========================================================================
function createMotorsportAsphaltMaterial({ repeatX = 3, repeatY = 48, dampSheen = false } = {}) {
  const pbr = loadPBRSet('asphalt_track', repeatX, repeatY);
  const mat = new THREE.MeshStandardMaterial({
    color: dampSheen ? '#5d5752' : '#7b7f86',
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new THREE.Vector2(dampSheen ? 1.25 : 2.1, dampSheen ? 1.25 : 2.1),
    emissive: dampSheen ? new THREE.Color('#2a1606') : new THREE.Color('#000000'),
    emissiveIntensity: dampSheen ? 0.45 : 0.0,
    roughnessMap: pbr.roughnessMap,
    roughness: dampSheen ? 0.74 : 0.93,
    metalness: 0.02,
    envMapIntensity: dampSheen ? 0.62 : 0.72
  });

  // Inject crisp road-edge white lines, dark rubbered-in racing groove, braking-zone tracks,
  // and roughness polish along the racing line using ribbon UV (vRoadUv.x = 0..1 across width, vRoadUv.y = meters)
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        attribute vec2 aRoadUv;
        varying vec2 vRoadUv;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vRoadUv = aRoadUv;
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        varying vec2 vRoadUv;
      `)
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        // Cross-track position u in [0..1] (0 = left edge, 1 = right edge), s = longitudinal meters
        float u = vRoadUv.x;
        float s = vRoadUv.y;

        // Meandering dark rubbered-in racing groove (follows cornering line smoothly)
        float lineCenter = 0.5 + 0.17 * sin(s * 0.022 + 0.4);
        float dLine = abs(u - lineCenter);
        float mainGroove = exp(-dLine * dLine / 0.018);
        // Twin tire tracks inside the racing line
        float trackL = exp(-pow(u - (lineCenter - 0.068), 2.0) / 0.0014);
        float trackR = exp(-pow(u - (lineCenter + 0.068), 2.0) / 0.0014);
        float rubberMask = clamp(mainGroove * 0.42 + (trackL + trackR) * 0.34, 0.0, 0.72);

        // Darken asphalt where rubber is laid down, slightly lighten dusty off-line marbles near edges
        float edgeDust = smoothstep(0.14, 0.02, u) + smoothstep(0.86, 0.98, u);
        diffuseColor.rgb *= mix(1.0, 0.56, rubberMask);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.14 + vec3(0.012), edgeDust * 0.35);

        // Crisp weathered FIA white track-limit edge lines (with natural rubber scuff breakups)
        float lineL = smoothstep(0.018, 0.024, u) * (1.0 - smoothstep(0.036, 0.042, u));
        float lineR = smoothstep(0.958, 0.964, u) * (1.0 - smoothstep(0.976, 0.982, u));
        float wear = 0.82 + 0.18 * sin(s * 1.7) * cos(s * 0.43);
        float paintLine = clamp(lineL + lineR, 0.0, 1.0) * wear;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.87, 0.85), paintLine * 0.92);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float uR = vRoadUv.x;
        float sR = vRoadUv.y;
        float lC = 0.5 + 0.17 * sin(sR * 0.022 + 0.4);
        float grooveR = exp(-pow(uR - lC, 2.0) / 0.022);
        // Polished compacted rubber racing line catches grazing sky/sun reflections!
        roughnessFactor = clamp(roughnessFactor * mix(1.04, ${dampSheen ? '0.66' : '0.84'}, grooveR), 0.42, 0.96);
      `);
  };
  return mat;
}

// -------------------------------------------------------------------------
// Painted alpha-tested foliage cards (deciduous / pine / cypress) - no primitive cones
// -------------------------------------------------------------------------
function makeFoliageTexture(kind, seedBase) {
  const [c, ctx] = mkCanvas(256, 384);
  let sd = seedBase;
  const rn = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  ctx.clearRect(0, 0, 256, 384);
  const shades = kind === 'deciduous'
    ? ['#2c4a22', '#3b5e2b', '#4a7034', '#223a1b', '#5d7d3a', '#6a7f3a']
    : kind === 'pine'
      ? ['#1b3022', '#233d29', '#2c4a30', '#162619', '#35553a']
      : ['#18291b', '#20361f', '#2a4527', '#12200f', '#34502c'];
  const blob = (x, y, r, col, a, sq = 0.82) => {
    ctx.globalAlpha = a; ctx.fillStyle = col;
    ctx.beginPath();
    const n = 11;
    for (let i = 0; i <= n; i++) {
      const ang = (i / n) * Math.PI * 2, rr = r * (0.7 + rn() * 0.5);
      const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr * sq;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  };
  const needle = (x, y, ang, len, col, w) => {
    ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
  };
  if (kind === 'deciduous') {
    // dense overlapping lobed crown filling its whole silhouette (no gaps), dark core -> sunlit top
    for (let i = 0; i < 70; i++) {
      const a = rn() * Math.PI * 2, d = Math.pow(rn(), 0.7) * 78;
      blob(128 + Math.cos(a) * d * 1.25, 196 + Math.sin(a) * d * 0.95, 34 + rn() * 26, shades[(rn() * 3) | 0], 1);
    }
    for (let i = 0; i < 150; i++) {
      const a = rn() * Math.PI * 2, d = Math.pow(rn(), 0.6) * 100;
      const x = 128 + Math.cos(a) * d * 1.1, y = 190 + Math.sin(a) * d * 0.9;
      const up = 1 - (y - 90) / 200; // lighter toward the top
      blob(x, y, 12 + rn() * 17, shades[Math.min(5, Math.max(0, Math.floor(up * 3 + rn() * 3)))], 1);
    }
    for (let i = 0; i < 40; i++) blob(128 + (rn() - 0.5) * 150, 190 + (rn() - 0.5) * 120, 6 + rn() * 8, '#16240f', 0.55);
  } else if (kind === 'pine') {
    // dense conical crown painted from thousands of overlapping needle sprays (no horizontal tier gaps)
    for (let i = 0; i < 160; i++) {
      const y = 14 + Math.pow(rn(), 0.85) * 340;          // top -> bottom
      const half = 8 + (y / 354) * 112;                   // crown widens toward bottom
      const x = 128 + (rn() * 2 - 1) * half * 0.85;
      blob(x, y, 14 + (y / 354) * 22, shades[(rn() * 3) | 0], 1, 0.7);
    }
    for (let i = 0; i < 1100; i++) {
      const y = 10 + Math.pow(rn(), 0.9) * 346;
      const half = 6 + (y / 356) * 120;
      const x = 128 + (rn() * 2 - 1) * half;
      needle(x, y, Math.PI * (0.05 + rn() * 0.9) + (x < 128 ? Math.PI * 0.0 : 0), 10 + rn() * 15, shades[(rn() * shades.length) | 0], 2 + rn() * 2);
    }
    // thin transparent fringe at the very top for a natural leader
    needle(128, 0, Math.PI / 2, 26, shades[1], 4);
  } else { // cypress: dense narrow flame crown
    for (let i = 0; i < 230; i++) {
      const t = rn(), y = 8 + t * 360;
      const prof = Math.sin(Math.min(1, t * 1.6 + 0.05) * Math.PI * 0.5) * (1 - t * t * 0.45);
      const half = 14 + prof * 64;
      blob(128 + (rn() * 2 - 1) * half * 0.8, y, 14 + rn() * 15, shades[(rn() * shades.length) | 0], 1, 1.4);
    }
    for (let i = 0; i < 160; i++) {
      const t = rn(), y = 20 + t * 340, half = 12 + Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * 50;
      blob(128 + (rn() * 2 - 1) * half, y, 6 + rn() * 8, shades[3 + (rn() > 0.5 ? 1 : 0)], 0.9, 1.5);
    }
  }
  ctx.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Multi-plane crossed canopy geometry (3 vertical cards + optional horizontal cap) with soft radial normals
function makeCrossedCanopyGeometry(w, h, cap) {
  const pos = [], uv = [], idx = [], nor = [];
  let v = 0;
  const addQuad = (pts, rect) => {
    const R = rect || [0, 0, 1, 1];
    const us = [[R[0], R[1]], [R[2], R[1]], [R[2], R[3]], [R[0], R[3]]];
    pts.forEach((p, i) => { pos.push(p[0], p[1], p[2]); uv.push(us[i][0], us[i][1]); });
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
  };
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI, cx = Math.cos(a) * w / 2, cz = Math.sin(a) * w / 2;
    addQuad([[-cx, 0, -cz], [cx, 0, cz], [cx, h, cz], [-cx, h, -cz]]);
  }
  if (cap) {
    // staggered, slightly tilted leafy crown cards mapped to the dense core of the painted crown
    const dense = [0.18, 0.28, 0.82, 0.78];
    [[0.50, 0.40, 0.0], [0.64, 0.33, 0.8], [0.40, 0.30, 1.6]].forEach(([fy, fr, rot]) => {
      const y = h * fy, r = w * fr, cs = Math.cos(rot), sn = Math.sin(rot);
      const rot2 = (x, z) => [x * cs - z * sn, z * cs + x * sn];
      const q = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => { const [a2, b2] = rot2(x, z); return [a2, y + (a2 * 0.12), b2]; });
      addQuad(q, dense);
    });
  }
  for (let i = 0; i < pos.length; i += 3) {
    const n = new THREE.Vector3(pos[i], pos[i + 1] - h * 0.42, pos[i + 2]).normalize();
    n.y = n.y * 0.6 + 0.55; n.normalize();
    nor.push(n.x, n.y, n.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// Kerb: white base with dark rubber scuff streaks along the racing side
function makeKerbScuffTexture() {
  const [c, ctx] = mkCanvas(128, 256);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 128, 256);
  let sd = 77;
  const rn = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  for (let i = 0; i < 70; i++) {
    const x = rn() * 128, y = rn() * 256;
    ctx.fillStyle = `rgba(20,18,18,${0.06 + rn() * 0.16})`;
    ctx.fillRect(x, y, 3 + rn() * 14, 8 + rn() * 38);
  }
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.0)'); g.addColorStop(0.55, 'rgba(0,0,0,0.0)'); g.addColorStop(1, 'rgba(15,12,12,0.34)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(0,0,0,${rn() * 0.08})`; ctx.fillRect(rn() * 128, rn() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function makeBrakeBoardTexture(label) {
  const [c, ctx] = mkCanvas(256, 256);
  ctx.fillStyle = '#f4f5f2'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#c41626'; ctx.fillRect(0, 0, 256, 22); ctx.fillRect(0, 234, 256, 22);
  ctx.fillRect(0, 0, 22, 256); ctx.fillRect(234, 0, 22, 256);
  ctx.fillStyle = '#12151a';
  ctx.font = '900 120px "Barlow Condensed", "Arial Narrow", Impact, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 132);
  // diagonal slashes (distance ticks)
  const n = label === '150' ? 3 : label === '100' ? 2 : 1;
  ctx.strokeStyle = '#c41626'; ctx.lineWidth = 9;
  for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(150 + i * 26, 214); ctx.lineTo(176 + i * 26, 170); ctx.stroke(); }
  ctx.fillStyle = 'rgba(40,36,30,0.18)'; ctx.fillRect(0, 190, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function makeGrandstandSeatTexture() {
  const [c, ctx] = mkCanvas(128, 128);
  ctx.fillStyle = '#1a1e26'; ctx.fillRect(0, 0, 128, 128);
  const cols = ['#2e3a52', '#8a2a30', '#3d4a63', '#cfd5dc', '#26324a', '#6b2229'];
  let sd = 5;
  const rn = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 12) {
    ctx.fillStyle = cols[(rn() * cols.length) | 0];
    ctx.fillRect(x + 1, y + 2, 10, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x + 1, y + 11, 10, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

function makeBarrierBannerTexture() {
  const [c, ctx] = mkCanvas(2048, 256);
  // Dark weathered concrete lower skirt
  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, 2048, 256);
  const panels = [
    { bg: '#111419', fg: '#f0f3f7', accent: '#d6ff2a', text: 'FORMULA ULTIMATE' },
    { bg: '#191e26', fg: '#d6ff2a', accent: '#00e5ff', text: 'APEX CORSA · 18"' },
    { bg: '#10141b', fg: '#eef2f6', accent: '#ff2e43', text: 'VOLT TELEMETRY' },
    { bg: '#181c22', fg: '#00e5ff', accent: '#d6ff2a', text: 'CHRONO GRAND PRIX' }
  ];
  const pw = 512;
  panels.forEach((p, idx) => {
    const x = idx * pw;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x + 2, 14, pw - 4, 198);
    // Top motorsport accent rail
    ctx.fillStyle = p.accent;
    ctx.fillRect(x + 2, 14, pw - 4, 14);
    ctx.fillStyle = p.fg;
    ctx.font = 'italic 800 46px "Barlow Condensed", "Arial Narrow", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, x + pw / 2, 118);
    // Subtle panel vertical seam
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(x, 0, 4, 256);
  });
  // Weathering gradient & tire-scuff dirt along bottom edge
  const wg = ctx.createLinearGradient(0, 150, 0, 256);
  wg.addColorStop(0, 'rgba(0,0,0,0)');
  wg.addColorStop(0.65, 'rgba(18,20,24,0.42)');
  wg.addColorStop(1, 'rgba(10,11,14,0.82)');
  ctx.fillStyle = wg;
  ctx.fillRect(0, 150, 2048, 106);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
}

function makeFenceMeshTexture() {
  const [c, ctx] = mkCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(195,205,218,0.52)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 16) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  // Horizontal steel tension cables
  ctx.strokeStyle = 'rgba(215,222,232,0.82)';
  ctx.lineWidth = 4;
  for (const y of [48, 128, 208]) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeGantryBoardTexture() {
  const [c, ctx] = mkCanvas(1024, 192);
  ctx.fillStyle = '#090c11'; ctx.fillRect(0, 0, 1024, 192);
  ctx.fillStyle = '#d6ff2a'; ctx.fillRect(0, 0, 1024, 10);
  ctx.fillRect(0, 182, 1024, 10);
  // Subtle geometric carbon stripes on flanks
  ctx.fillStyle = '#151a23';
  for (let x = 20; x < 180; x += 28) {
    ctx.beginPath(); ctx.moveTo(x, 182); ctx.lineTo(x + 14, 182); ctx.lineTo(x + 42, 10); ctx.lineTo(x + 28, 10); ctx.fill();
    ctx.beginPath(); ctx.moveTo(1024 - x, 182); ctx.lineTo(1010 - x, 182); ctx.lineTo(982 - x, 10); ctx.lineTo(996 - x, 10); ctx.fill();
  }
  ctx.fillStyle = '#f2f5fa';
  ctx.font = 'italic 800 68px "Barlow Condensed", "Arial Narrow", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FORMULA ULTIMATE', 512, 86);
  ctx.fillStyle = '#00e5ff';
  ctx.font = '700 22px monospace';
  ctx.fillText('AUTODROMO DI MONZA  ·  SECTOR 1  ·  FIA GRADE 1', 512, 146);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeAtelierScreenTexture() {
  const [c, ctx] = mkCanvas(640, 380);
  ctx.fillStyle = '#07090e'; ctx.fillRect(0, 0, 640, 380);
  ctx.strokeStyle = 'rgba(214,255,42,0.45)'; ctx.lineWidth = 2; ctx.strokeRect(12, 12, 616, 356);
  ctx.fillStyle = '#d6ff2a'; ctx.fillRect(12, 12, 616, 6);
  ctx.fillStyle = '#8b95a5'; ctx.font = '600 15px monospace';
  ctx.fillText('AERO TUNNEL // CFD DOWNFORCE TELEMETRY', 32, 48);
  ctx.fillStyle = '#f2f5f9'; ctx.font = 'italic 800 32px "Barlow Condensed", sans-serif';
  ctx.fillText('CHASSIS FU-26 SPEC  ·  3.42 G PEAK', 32, 86);

  // Clean vector aero curves
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
  for (let y = 120; y <= 310; y += 38) { ctx.beginPath(); ctx.moveTo(32, y); ctx.lineTo(608, y); ctx.stroke(); }
  for (let x = 32; x <= 608; x += 64) { ctx.beginPath(); ctx.moveTo(x, 120); ctx.lineTo(x, 310); ctx.stroke(); }

  ctx.strokeStyle = '#d6ff2a'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const x = 32 + i * 12;
    const y = 304 - Math.pow(i / 48, 1.85) * 165 - Math.sin(i * 0.25) * 6;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const x = 32 + i * 12;
    const y = 296 - Math.pow(i / 48, 1.35) * 112 + Math.cos(i * 0.3) * 8;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.fillStyle = '#d6ff2a'; ctx.font = '700 14px monospace';
  ctx.fillText('CL: 4.18   CD: 0.92   AERO BAL: 46.2% F', 32, 346);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// =========================================================================
// SCENE 1: ATELIER STUDIO GARAGE (McLaren MTC / GT7 Scapes Architectural Studio)
// =========================================================================
export async function buildAtelierGarage(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c0f15');
  scene.fog = new THREE.Fog('#0c0f15', 16, 44);

  const hdri = await loadHDRI(renderer, 'studio_small_09_1k.hdr');
  scene.environment = hdri.envMap;
  scene.environmentIntensity = 0.85;

  // Real Poly Haven worn polished architectural dark charcoal concrete floor!
  const conc = loadPBRSet('concrete_floor_worn_001', 10, 10);
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: '#1c2027',
    map: conc.map,
    normalMap: conc.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: conc.roughnessMap,
    roughness: 0.84,
    metalness: 0.02,
    clearcoat: 0.0,
    clearcoatRoughness: 0.6,
    envMapIntensity: 0.30
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(28, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Recessed circular brushed-titanium turntable plinth + Acid-Volt micro LED ring
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#1b1f27', roughness: 0.28, metalness: 0.72, envMapIntensity: 1.05 });
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(3.55, 3.85, 72), plinthMat);
  outerRing.rotation.x = -Math.PI / 2; outerRing.position.y = 0.004;
  outerRing.receiveShadow = true;
  scene.add(outerRing);

  const voltGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d6ff2a').multiplyScalar(1.35) });
  const ledRing = new THREE.Mesh(new THREE.RingGeometry(3.50, 3.545, 96), voltGlowMat);
  ledRing.rotation.x = -Math.PI / 2; ledRing.position.y = 0.007;
  scene.add(ledRing);

  const innerRing = new THREE.Mesh(new THREE.RingGeometry(2.95, 2.97, 72), new THREE.MeshBasicMaterial({ color: '#586272', transparent: true, opacity: 0.45 }));
  innerRing.rotation.x = -Math.PI / 2; innerRing.position.y = 0.005;
  scene.add(innerRing);

  // Architectural curved cyclorama backdrop with ribbed acoustic concrete fins
  const wallMat = new THREE.MeshStandardMaterial({ color: '#10141c', roughness: 0.82, metalness: 0.12 });
  const finMat = new THREE.MeshStandardMaterial({ color: '#181e28', roughness: 0.58, metalness: 0.32 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#39414f', roughness: 0.30, metalness: 0.85 });

  const cyclo = new THREE.Mesh(
    new THREE.CylinderGeometry(16, 16, 9, 48, 1, true, Math.PI * 0.55, Math.PI * 0.9),
    wallMat
  );
  cyclo.scale.set(-1, 1, 1);
  cyclo.position.set(0, 4.5, 0);
  scene.add(cyclo);

  // Architectural vertical titanium pilasters + subtle vertical light slits along back curve
  for (let i = -5; i <= 5; i++) {
    const a = Math.PI + i * 0.19;
    const r = 13.8;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.45, 8.5, 0.9), finMat);
    pil.position.set(Math.sin(a) * r, 4.25, Math.cos(a) * r);
    pil.lookAt(0, 4.25, 0);
    scene.add(pil);

    if (Math.abs(i) === 2 || Math.abs(i) === 4) {
      const slit = new THREE.Mesh(
        new THREE.PlaneGeometry(0.06, 5.2),
        new THREE.MeshBasicMaterial({ color: i === -2 || i === 2 ? new THREE.Color('#d6ff2a').multiplyScalar(1.2) : new THREE.Color('#c8d8f0').multiplyScalar(0.95) })
      );
      slit.position.set(Math.sin(a) * (r - 0.48), 3.1, Math.cos(a) * (r - 0.48));
      slit.lookAt(0, 3.1, 0);
      scene.add(slit);
    }
  }

  // Continuous overhead floating architectural LED softbox canopy
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 4.65, 0);
  const softboxMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f7f9fc').multiplyScalar(1.8), side: THREE.DoubleSide });
  for (const x of [-2.2, -1.1, 0, 1.1, 2.2]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 8.2), steelMat);
    housing.position.set(x, 0.08, 0);
    canopyGroup.add(housing);
    const diffuser = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 7.9), softboxMat);
    diffuser.rotation.x = Math.PI / 2;
    diffuser.position.set(x, 0.01, 0);
    canopyGroup.add(diffuser);
  }
  for (const z of [-3.9, 0, 3.9]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.16), steelMat);
    bar.position.set(0, 0.14, z);
    canopyGroup.add(bar);
  }
  scene.add(canopyGroup);

  // Two sleek floating telemetry engineering monoliths in the midground
  const scrTex = makeAtelierScreenTexture();
  const scrMat = new THREE.MeshStandardMaterial({
    map: scrTex, emissive: '#ffffff', emissiveMap: scrTex, emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.15
  });
  for (const sx of [-1, 1]) {
    const mon = new THREE.Group();
    mon.position.set(sx * 8.0, 0, -5.8);
    mon.rotation.y = sx * -0.42;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 0.12), finMat);
    stand.position.y = 1.1;
    mon.add(stand);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.38), scrMat);
    scr.position.set(0, 1.42, 0.07);
    mon.add(scr);
    scene.add(mon);
  }

  // High-contrast studio lighting rig (dramatic sculpting, zero blown-out white glare!)
  const key = new THREE.DirectionalLight('#f8fbff', 1.9);
  key.position.set(4.8, 7.6, 5.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1; key.shadow.camera.far = 25;
  key.shadow.camera.left = -5; key.shadow.camera.right = 5;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 3;
  scene.add(key);

  const rimL = new THREE.SpotLight('#b8d4ff', 95, 22, 0.65, 0.78, 2);
  rimL.position.set(-5.8, 3.6, -5.4);
  rimL.target.position.set(0, 0.9, 0); scene.add(rimL.target);
  rimL.intensity = 70;
  rimL.castShadow = true;
  rimL.shadow.mapSize.set(1024, 1024); rimL.shadow.bias = -0.0004; rimL.shadow.normalBias = 0.03; rimL.shadow.radius = 4;
  scene.add(rimL);

  const kickR = new THREE.SpotLight('#ffdcb2', 22, 18, 0.62, 0.9, 2);
  kickR.position.set(6.2, 2.4, 3.8);
  kickR.target.position.set(0, 0.7, 0); scene.add(kickR.target);
  kickR.castShadow = true;
  kickR.shadow.mapSize.set(1024, 1024); kickR.shadow.bias = -0.0004; kickR.shadow.normalBias = 0.03; kickR.shadow.radius = 4;
  scene.add(kickR);

  const hemi = new THREE.HemisphereLight('#b0c0d8', '#101319', 0.24);
  scene.add(hemi);

  return { scene, hdri, exposure: 0.90 };
}

// =========================================================================
// SCENE 2: HERO MENU (Golden-Hour Pit Straight — Gran Turismo / WEC Cinema)
// =========================================================================
export async function buildHeroMenuScene(renderer) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#241a18', 0.0042);

  const hdri = await loadHDRI(renderer, 'industrial_sunset_02_puresky_1k.hdr');
  scene.background = hdri.bgTexture;
  scene.backgroundBlurriness = 0.02;
  scene.backgroundRotation = new THREE.Euler(0, 1.4, 0);
  scene.environment = hdri.envMap;
  scene.environmentIntensity = 0.95;

  // Real Poly Haven asphalt_track pit straight with subtle golden evening sheen!
  const roadW = 15, roadL = 220;
  const roadGeo = new THREE.PlaneGeometry(roadW, roadL, 16, 48);
  roadGeo.rotateX(-Math.PI / 2);
  const pos = roadGeo.attributes.position;
  const rUv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    rUv[i * 2] = (pos.getX(i) + roadW / 2) / roadW;
    rUv[i * 2 + 1] = pos.getZ(i) + roadL / 2;
  }
  roadGeo.setAttribute('aRoadUv', new THREE.BufferAttribute(rUv, 2));
  const roadMat = createMotorsportAsphaltMaterial({ repeatX: 3, repeatY: 36, dampSheen: true });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  scene.add(road);

  // Outer circuit terrain with Poly Haven aerial_grass_rock
  const grassPBR = loadPBRSet('aerial_grass_rock', 28, 28);
  const terrainMat = new THREE.MeshStandardMaterial({
    color: '#3c4036', map: grassPBR.map, normalMap: grassPBR.normalMap, roughnessMap: grassPBR.roughnessMap, roughness: 0.95
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), terrainMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05;
  ground.receiveShadow = true;
  scene.add(ground);

  // Sculpted 3D FIA Kerbs along both sides of straight
  const heroScuff = makeKerbScuffTexture();
  const kerbVolt = new THREE.MeshStandardMaterial({ color: '#d8dee6', map: heroScuff, roughness: 0.74, metalness: 0.02 });
  const kerbRed  = new THREE.MeshStandardMaterial({ color: '#b81424', map: heroScuff, roughness: 0.74, metalness: 0.02 });
  const kGeo = new THREE.BoxGeometry(1.15, 0.07, 1.95);
  for (const sx of [-1, 1]) {
    for (let k = -36; k <= 36; k++) {
      const m = new THREE.Mesh(kGeo, Math.abs(k) % 2 === 0 ? kerbRed : kerbVolt);
      m.position.set(sx * (roadW / 2 + 0.52), 0.015, k * 2.0);
      m.rotation.z = sx * -0.045;
      m.receiveShadow = true;
      scene.add(m);
    }
  }

  // Painted starting grid box around hero car
  const paintMat = new THREE.MeshStandardMaterial({ color: '#dde2e8', roughness: 0.80, transparent: true, opacity: 0.78 });
  const gFront = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.16), paintMat);
  gFront.rotation.x = -Math.PI / 2; gFront.position.set(0, 0.008, 3.25);
  scene.add(gFront);
  for (const sx of [-1.24, 1.24]) {
    const gSide = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.35), paintMat);
    gSide.rotation.x = -Math.PI / 2; gSide.position.set(sx, 0.008, 2.65);
    scene.add(gSide);
  }

  // Low FIA perimeter safety wall — leaves the ENTIRE golden-hour sunset sky open above!
  const bannerTex = makeBarrierBannerTexture();
  bannerTex.repeat.set(6, 1);
  const wallMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.65, metalness: 0.10 });
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 160), wallMat);
    wall.position.set(sx * 10.6, 0.50, -8);
    wall.castShadow = true; wall.receiveShadow = true;
    scene.add(wall);
  }

  // (Far paddock stand removed: the photographed sunset HDRI horizon stays fully open behind the hero car)

  // Modern FIA Start Gantry spanning the straight behind the car
  const gantryMat = new THREE.MeshStandardMaterial({ color: '#161a22', roughness: 0.44, metalness: 0.72 });
  
  const gBoardTex = makeGantryBoardTexture();
  const gBoardMat = new THREE.MeshStandardMaterial({ map: gBoardTex, emissive: '#ffffff', emissiveMap: gBoardTex, emissiveIntensity: 0.28, roughness: 0.38 });
  const gz = -26;
  for (const sx of [-10.8, 10.8]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.2, 1.1), gantryMat);
    leg.position.set(sx, 4.1, gz);
    scene.add(leg);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(22.6, 1.85, 1.25), gantryMat);
  beam.position.set(0, 7.5, gz);
  scene.add(beam);
  const gFace = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 1.7), gBoardMat);
  gFace.position.set(0, 7.5, gz + 0.66);
  scene.add(gFace);

  // Golden-hour grazing sunlight + cool twilight rim contrast
  const sun = new THREE.DirectionalLight('#ffa866', 2.45);
  sun.position.set(-24, 10.5, -16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -10; sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 65;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
  scene.add(sun);

  const skyBounce = new THREE.HemisphereLight('#8a8aa8', '#3a2414', 0.30);
  scene.add(skyBounce);

  return { scene, hdri, exposure: 0.94 };
}

// =========================================================================
// SCENE 3: GRAND PRIX CIRCUIT (High-Contrast Daylight Sweeping S-Curve)
// =========================================================================
export async function buildGrandPrixCircuit(renderer) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#9eb2c6', 0.00145);

  const hdri = await loadHDRI(renderer, 'kloofendal_48d_partly_cloudy_puresky_1k.hdr');
  scene.background = hdri.bgTexture;
  scene.backgroundBlurriness = 0.0;
  scene.environment = hdri.envMap;
  scene.environmentIntensity = 1.05;

  // Sweeping high-speed Grand Prix S-curve with natural elevation rise (like Spa / Imola / Ascari)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4,   0.0, -90),
    new THREE.Vector3(0,    0.0, -30),
    new THREE.Vector3(0,    0.0,  22),
    new THREE.Vector3(6,    0.4,  64),
    new THREE.Vector3(24,   1.5, 108),
    new THREE.Vector3(38,   2.8, 152),
    new THREE.Vector3(28,   3.6, 200),
    new THREE.Vector3(2,    4.1, 248),
    new THREE.Vector3(-24,  4.4, 300)
  ], false, 'centripetal');

  const SEGS = 240;
  const roadW = 14.0, halfW = roadW / 2;
  const pts = curve.getSpacedPoints(SEGS);
  const tans = [], rights = [], dists = new Float32Array(SEGS + 1);
  let accDist = 0;
  for (let i = 0; i <= SEGS; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(SEGS, i + 1)];
    const t = new THREE.Vector3().subVectors(p1, p0).normalize();
    const r = new THREE.Vector3(-t.z, 0, t.x).normalize();
    tans.push(t); rights.push(r);
    if (i > 0) accDist += pts[i].distanceTo(pts[i - 1]);
    dists[i] = accDist;
  }

  // Helper to build curved ribbon BufferGeometry cleanly
  function buildRibbon(lat0, lat1, cols, yOffFn, uvScaleX = 1, uvScaleY = 1) {
    const pos = [], uv = [], roadUv = [], idx = [];
    for (let i = 0; i <= SEGS; i++) {
      const p = pts[i], r = rights[i], s = dists[i];
      for (let c = 0; c <= cols; c++) {
        const f = c / cols;
        const lat = lat0 + (lat1 - lat0) * f;
        const y = p.y + yOffFn(f, lat, i);
        pos.push(p.x + r.x * lat, y, p.z + r.z * lat);
        uv.push(f * uvScaleX, s * uvScaleY);
        roadUv.push(f, s);
      }
    }
    const stride = cols + 1;
    for (let i = 0; i < SEGS; i++) {
      for (let c = 0; c < cols; c++) {
        const a = i * stride + c, b = a + stride;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aRoadUv', new THREE.Float32BufferAttribute(roadUv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // 1) Photorealistic Motorsport Asphalt (Poly Haven asphalt_track + racing groove + track lines)
  const roadGeo = buildRibbon(-halfW, halfW, 18, (f) => 0.02 + 0.045 * (1 - Math.pow(f * 2 - 1, 2)), 1, 1 / 5.6);
  const roadMat = createMotorsportAsphaltMaterial({ repeatX: 2.5, repeatY: 1, dampSheen: false });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // 2) Green-painted FIA run-off tarmac verge + Real Poly Haven gravel_road traps!
  const runoffMat = new THREE.MeshStandardMaterial({
    color: '#3b3f45',
    map: loadPBRSet('asphalt_track', 1, 1).map,
    normalMap: loadPBRSet('asphalt_track', 1, 1).normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.94,
    envMapIntensity: 0.6
  });
  const gravelPBR = loadPBRSet('gravel_road', 1, 1);
  const gravelMat = new THREE.MeshStandardMaterial({
    color: '#c2b9a9',
    map: gravelPBR.map,
    normalMap: gravelPBR.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: gravelPBR.roughnessMap,
    roughness: 0.96
  });

  // Left side: narrow asphalt apron + gravel trap + natural grass verge
  const apronL = new THREE.Mesh(buildRibbon(-halfW - 3.0, -halfW, 3, () => -0.01, 0.55, 1 / 5.6), runoffMat);
  apronL.receiveShadow = true; scene.add(apronL);
  const gravelL = new THREE.Mesh(buildRibbon(-halfW - 11.5, -halfW - 2.9, 4, (f) => -0.04 + (1 - f) * 0.08, 2.2, 1 / 4.2), gravelMat);
  gravelL.receiveShadow = true; scene.add(gravelL);

  // Right side: asphalt apron + gravel trap on corner outside
  const apronR = new THREE.Mesh(buildRibbon(halfW, halfW + 3.0, 3, () => -0.01, 0.55, 1 / 5.6), runoffMat);
  apronR.receiveShadow = true; scene.add(apronR);
  const gravelR = new THREE.Mesh(buildRibbon(halfW + 2.9, halfW + 12.0, 4, (f) => -0.04 + f * 0.08, 2.2, 1 / 4.2), gravelMat);
  gravelR.receiveShadow = true; scene.add(gravelR);

  // 3) Natural rolling circuit landscape with Poly Haven aerial_grass_rock PBR (NO neon green!)
  const grassPBR = loadPBRSet('aerial_grass_rock', 26, 26);
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#6b7556',
    map: grassPBR.map,
    normalMap: grassPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: grassPBR.roughnessMap,
    roughness: 0.96
  });
  const terrainGeo = new THREE.PlaneGeometry(760, 760, 72, 72);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i) + 10, z = tPos.getZ(i) + 100;
    tPos.setX(i, x); tPos.setZ(i, z);
    // Keep track corridor flat/slightly recessed under road, gentle rolling foothills outside
    let minD = 999, trackY = 0;
    for (let k = 0; k <= SEGS; k += 4) {
      const d = Math.hypot(x - pts[k].x, z - pts[k].z);
      if (d < minD) { minD = d; trackY = pts[k].y; }
    }
    const hill = Math.max(0, (minD - 28) / 90);
    const wave = (Math.sin(x * 0.014) * Math.cos(z * 0.012) + 0.5 * Math.sin(x * 0.031 + z * 0.021) + 0.6) * 14 * Math.min(1.6, hill * hill);
    tPos.setY(i, trackY - 0.14 + wave);
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, grassMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // 4) True 3D Sculpted Sawtooth FIA Kerbs along both sides (InstancedMesh for crisp geometry + 0 draw bloat!)
  const kerbGeo = new THREE.BoxGeometry(1.35, 0.10, 1.88);
  const kCount = Math.floor(SEGS * 1.1);
  const kScuff = makeKerbScuffTexture();
  const kRedMat = new THREE.MeshStandardMaterial({ color: '#c41626', map: kScuff, roughness: 0.74, metalness: 0.02 });
  const kWhtMat = new THREE.MeshStandardMaterial({ color: '#e6e8e4', map: kScuff, roughness: 0.76, metalness: 0.02 });
  const instRed = new THREE.InstancedMesh(kerbGeo, kRedMat, kCount * 2);
  const instWht = new THREE.InstancedMesh(kerbGeo, kWhtMat, kCount * 2);
  instRed.receiveShadow = true; instWht.receiveShadow = true;
  instRed.castShadow = true; instWht.castShadow = true;
  let rIdx = 0, wIdx = 0;
  const dummy = new THREE.Object3D();
  for (let i = 4; i < SEGS - 4; i++) {
    const p = pts[i], r = rights[i], t = tans[i];
    const yaw = Math.atan2(t.x, t.z);
    for (const sx of [-1, 1]) {
      // Sawtooth staggered kerb blocks hugging track limit
      dummy.position.set(p.x + r.x * sx * (halfW + 0.56), p.y + 0.018, p.z + r.z * sx * (halfW + 0.56));
      dummy.rotation.set(0, yaw, sx * -0.055);
      dummy.updateMatrix();
      if (i % 2 === 0) { if (rIdx < kCount * 2) instRed.setMatrixAt(rIdx++, dummy.matrix); }
      else { if (wIdx < kCount * 2) instWht.setMatrixAt(wIdx++, dummy.matrix); }
    }
  }
  instRed.count = rIdx; instWht.count = wIdx;
  instRed.instanceMatrix.needsUpdate = true; instWht.instanceMatrix.needsUpdate = true;
  scene.add(instRed, instWht);

  // 5) FIA Safety Barriers + Catch Fencing + Steel Stanchions along both track boundaries
  const barrierTex = makeBarrierBannerTexture();
  const barrierMat = new THREE.MeshStandardMaterial({ map: barrierTex, roughness: 0.65, metalness: 0.10 });
  const fenceTex = makeFenceMeshTexture();
  const fenceMat = new THREE.MeshStandardMaterial({ map: fenceTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.7 });
  const postMat = new THREE.MeshStandardMaterial({ color: '#58626e', roughness: 0.38, metalness: 0.82 });

  const postGeo = new THREE.CylinderGeometry(0.06, 0.07, 4.4, 8);
  const posts = new THREE.InstancedMesh(postGeo, postMat, 220);
  let pCount = 0;

  for (const sx of [-1, 1]) {
    const wallDist = sx * (halfW + 12.2);
    // Barrier wall ribbon
    const wPos = [], wUv = [], wIdx2 = [];
    const fPos = [], fUv = [], fIdx = [];
    for (let i = 0; i <= SEGS; i++) {
      const p = pts[i], r = rights[i], s = dists[i];
      const wx = p.x + r.x * wallDist, wz = p.z + r.z * wallDist;
      wPos.push(wx, p.y - 0.2, wz, wx, p.y + 1.15, wz);
      const us = sx > 0 ? -s / 32 : s / 32; // right-side wall is viewed from the opposite direction: reverse U so boards read left-to-right
      wUv.push(us, 0, us, 1);
      fPos.push(wx, p.y + 1.15, wz, wx, p.y + 4.35, wz);
      fUv.push(s / 3.2, 0, s / 3.2, 1.5);
      if (i < SEGS) {
        const b = i * 2;
        if (sx > 0) { wIdx2.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); fIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
        else { wIdx2.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); fIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
      }
      if (i % 6 === 0 && pCount < 220) {
        dummy.position.set(wx + r.x * sx * 0.14, p.y + 2.1, wz + r.z * sx * 0.14);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        posts.setMatrixAt(pCount++, dummy.matrix);
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    wg.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
    wg.setIndex(wIdx2); wg.computeVertexNormals();
    const wm = new THREE.Mesh(wg, barrierMat);
    wm.castShadow = true; wm.receiveShadow = true;
    scene.add(wm);

    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
    fg.setIndex(fIdx); fg.computeVertexNormals();
    scene.add(new THREE.Mesh(fg, fenceMat));
  }
  posts.count = pCount; posts.instanceMatrix.needsUpdate = true;
  scene.add(posts);

  // 6) Modern FIA Overhead Start / Timing Gantry across the straight (at segment 90)
  {
    const gi = 88;
    const p = pts[gi], r = rights[gi], t = tans[gi];
    const yaw = Math.atan2(t.x, t.z);
    const gantry = new THREE.Group();
    gantry.position.copy(p);
    gantry.rotation.y = yaw;
    const gSteel = new THREE.MeshStandardMaterial({ color: '#1b2028', roughness: 0.38, metalness: 0.78 });
    const gBoard = new THREE.MeshStandardMaterial({ map: makeGantryBoardTexture(), roughness: 0.32, metalness: 0.15 });
    for (const sx of [-19.5, 19.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 9.2, 1.3), gSteel);
      leg.position.set(sx, 4.6, 0); leg.castShadow = true;
      gantry.add(leg);
    }
    // Lattice truss: top & bottom chords + zig-zag diagonals + braced legs
    for (const cy of [7.2, 9.2]) {
      const chord = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 40.2, 10), gSteel);
      chord.rotation.z = Math.PI / 2; chord.position.set(0, cy, 0); chord.castShadow = true;
      gantry.add(chord);
    }
    for (let k = 0; k < 40; k++) {
      const x0 = -19.8 + k * 1.0;
      const dg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.35, 0.07), gSteel);
      dg.position.set(x0 + 0.5, 8.2, 0); dg.rotation.z = (k % 2 ? 1 : -1) * 0.42;
      gantry.add(dg);
    }
    const span = new THREE.Mesh(new THREE.BoxGeometry(40.2, 0.16, 1.1), gSteel);
    span.position.set(0, 9.3, 0); gantry.add(span);
    for (const sx of [-19.5, 19.5]) {
      for (const dz of [-0.55, 0.55]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, 9.4, 0.12), gSteel);
        brace.position.set(sx + (sx > 0 ? -0.55 : 0.55), 4.7, dz); gantry.add(brace);
      }
    }
    // Light pods hanging under the truss
    const podMat = new THREE.MeshStandardMaterial({ color: '#0d1015', roughness: 0.4, metalness: 0.6 });
    for (let k = -8; k <= 8; k++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.5), podMat);
      pod.position.set(k * 2.2, 6.9, 0);
      gantry.add(pod);
    }
    const board = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.0), gBoard);
    board.position.set(0, 8.2, -0.74); board.rotation.y = Math.PI;
    gantry.add(board);
    const board2 = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.0), gBoard);
    board2.position.set(0, 8.2, 0.74);
    gantry.add(board2);
    // Illuminated green FIA race start lights under gantry
    const lBox = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.1, 0.55), gSteel);
    lBox.position.set(0, 6.45, -0.5);
    gantry.add(lBox);
    const greenLed = new THREE.MeshBasicMaterial({ color: new THREE.Color('#22ff68').multiplyScalar(2.4) });
    for (let k = -2; k <= 2; k++) {
      const led = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), greenLed);
      led.position.set(k * 1.05, 6.45, -0.8); led.rotation.y = Math.PI;
      gantry.add(led);
    }
    scene.add(gantry);
  }

  // 7) Modern Architectural Cantilevered Grandstand + Glass Race Control Tower (right side, mid-distance)
  {
    const gi = 72;
    const p = pts[gi], r = rights[gi], t = tans[gi];
    const yaw = Math.atan2(t.x, t.z);
    const complex = new THREE.Group();
    complex.position.set(p.x + r.x * 31, p.y, p.z + r.z * 31);
    complex.rotation.y = yaw + Math.PI; // local +x = away from circuit: seating rises away from track, facing the racing line

    const archDark = new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.62, metalness: 0.35 });
    const archWhite = new THREE.MeshStandardMaterial({ color: '#d8dee6', roughness: 0.45, metalness: 0.15 });
    const seatDark = new THREE.MeshStandardMaterial({ color: '#262d38', roughness: 0.84 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#22354c', roughness: 0.08, metalness: 0.85, clearcoat: 1.0, envMapIntensity: 1.7 });

    // Tiered seating deck
    for (let row = 0; row < 6; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 68), row % 2 === 0 ? seatDark : archDark);
      step.position.set(row * 2.0, 1.4 + row * 1.15, 0);
      step.castShadow = true; step.receiveShadow = true;
      complex.add(step);
    }
    // Swept architectural cantilevered roof with crisp structural ribs
    const roof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.45, 72), archWhite);
    roof.position.set(5.5, 11.8, 0); roof.rotation.z = 0.08;
    roof.castShadow = true;
    complex.add(roof);
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.65, 72), new THREE.MeshStandardMaterial({ color: '#d6ff2a', roughness: 0.45 }));
    roofTrim.position.set(-2.4, 11.1, 0);
    complex.add(roofTrim);
    for (let z = -32; z <= 32; z += 16) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 12.2, 0.55), archDark);
      pillar.position.set(11.8, 6.1, z);
      complex.add(pillar);
    }
    // Seat surfaces with painted seat-row texture, aisle stairs, front rail
    const seatTex = makeGrandstandSeatTexture();
    seatTex.repeat.set(1, 34);
    const seatMat = new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.8, metalness: 0.05 });
    for (let row = 0; row < 6; row++) {
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 68), seatMat);
      sp.rotation.x = -Math.PI / 2;
      sp.position.set(row * 2.0 + 0.1, 1.4 + row * 1.15 + 0.71, 0);
      sp.receiveShadow = true;
      complex.add(sp);
    }
    for (let z = -33; z <= 33; z += 11) {
      const aisle = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.06, 0.9), archWhite);
      aisle.position.set(6.0, 4.4, z); aisle.rotation.z = Math.atan2(5 * 1.15, 10);
      complex.add(aisle);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 68), archWhite);
    rail.position.set(-1.05, 2.55, 0); complex.add(rail);
    // Roof structural ribs & raked cantilever struts
    for (let z = -34; z <= 34; z += 4) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(16, 0.5, 0.18), archDark);
      rib.position.set(5.5, 11.45, z); rib.rotation.z = 0.08;
      complex.add(rib);
      if (Math.abs(z) % 8 === 0) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, 9.5, 0.16), archWhite);
        strut.position.set(1.2, 11.2 - 4.2, z); strut.rotation.z = -0.52;
        complex.add(strut);
      }
    }
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 72), archDark);
    fascia.position.set(-2.4, 11.9, 0); complex.add(fascia);

    // VIP Glass Hospitality Box on top-back
    const vipGlass = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 42), glassMat);
    vipGlass.position.set(12.2, 9.6, 0);
    complex.add(vipGlass);
    scene.add(complex);
  }

  // 8) Natural European circuit woodland: crossed painted alpha-tested foliage cards (deciduous / pine / cypress) + trunks
  {
    const kinds = {
      deciduous: { w: 13, h: 11, cap: true, trunkH: 4.6, tex: makeFoliageTexture('deciduous', 11), base: 1.0 },
      pine:      { w: 8.5, h: 15, cap: false, trunkH: 2.6, tex: makeFoliageTexture('pine', 23), base: 1.1 },
      cypress:   { w: 4.8, h: 15, cap: false, trunkH: 1.0, tex: makeFoliageTexture('cypress', 37), base: 0.15 }
    };
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 0.96 });
    const trunkGeo = new THREE.CylinderGeometry(0.20, 0.42, 1, 7);
    trunkGeo.translate(0, 0.5, 0);
    let seed = 4201;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const lists = { deciduous: [], pine: [], cypress: [] };
    const trunks = [];
    for (let i = 6; i < SEGS - 4; i += 2) {
      for (const sx of [-1, 1]) {
        if (sx > 0 && i > 52 && i < 100) continue; // leave grandstand side open
        const clusters = rnd() < 0.55 ? 2 : 1;
        const distBase = 26 + rnd() * 52;
        for (let c = 0; c < clusters; c++) {
          const p = pts[i], r = rights[i], t = tans[i];
          const off = distBase + c * (3 + rnd() * 6);
          const x = p.x + r.x * sx * off + t.x * (rnd() - 0.5) * 9;
          const z = p.z + r.z * sx * off + t.z * (rnd() - 0.5) * 9;
          const q = rnd();
          const kind = q < 0.42 ? 'deciduous' : q < 0.74 ? 'pine' : 'cypress';
          const sc = (kind === 'cypress' ? 0.85 : 0.75) + rnd() * 0.7;
          lists[kind].push({ x, y: p.y - 0.1, z, sc, rot: rnd() * Math.PI, tint: rnd() });
          trunks.push({ x, y: p.y - 0.2, z, h: kinds[kind].trunkH * sc, sc });
        }
      }
    }
    const tInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, trunks.length));
    trunks.forEach((tr, k) => {
      dummy.position.set(tr.x, tr.y, tr.z); dummy.rotation.set(0, 0, 0);
      dummy.scale.set(tr.sc, tr.h + 1.2 * tr.sc, tr.sc); dummy.updateMatrix();
      tInst.setMatrixAt(k, dummy.matrix);
    });
    tInst.castShadow = true;
    scene.add(tInst);
    const tint = new THREE.Color();
    for (const [kind, arr] of Object.entries(lists)) {
      if (!arr.length) continue;
      const K = kinds[kind];
      const mat = new THREE.MeshStandardMaterial({
        map: K.tex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.55
      });
      const inst = new THREE.InstancedMesh(makeCrossedCanopyGeometry(K.w, K.h, K.cap), mat, arr.length);
      arr.forEach((a, k) => {
        dummy.position.set(a.x, a.y + K.base * a.sc, a.z);
        dummy.rotation.set(0, a.rot, 0);
        dummy.scale.set(a.sc, a.sc * (0.9 + a.tint * 0.3), a.sc);
        dummy.updateMatrix();
        inst.setMatrixAt(k, dummy.matrix);
        // organic shade variation (warmer olive <-> cooler blue-green)
        tint.setHSL(0.24 + (a.tint - 0.5) * (kind === 'deciduous' ? 0.09 : 0.05), 0.2 + a.tint * 0.2, 0.62 + (1 - a.tint) * 0.5);
        inst.setColorAt(k, tint);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = true;
      scene.add(inst);
    }
  }

  // 8b) Trackside realism: braking-distance boards, tyre/TecPro barriers on corner outsides, marshal posts
  {
    const boardPost = new THREE.MeshStandardMaterial({ color: '#4a525c', roughness: 0.5, metalness: 0.8 });
    const boardIdx = { '150': 70, '100': 100, '50': 130 };
    for (const [label, bi] of Object.entries(boardIdx)) {
      const p = pts[bi], r = rights[bi], t = tans[bi];
      const yaw = Math.atan2(t.x, t.z);
      const g = new THREE.Group();
      const lat = -(halfW + 3.6);
      g.position.set(p.x + r.x * lat, p.y, p.z + r.z * lat);
      g.rotation.y = yaw + Math.PI; // face oncoming cars
      const bd = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7),
        new THREE.MeshStandardMaterial({ map: makeBrakeBoardTexture(label), roughness: 0.6, side: THREE.DoubleSide }));
      bd.position.y = 2.25; bd.castShadow = true; g.add(bd);
      for (const px of [-0.7, 0.7]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 8), boardPost);
        post.position.set(px, 1.15, -0.04); g.add(post);
      }
      scene.add(g);
    }

    // Corner outsides from curvature sign
    const tireMat = new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.92, metalness: 0.0 });
    const bandMat = new THREE.MeshStandardMaterial({ color: '#e8ebe8', roughness: 0.8 });
    const tecMat = new THREE.MeshStandardMaterial({ color: '#c7ced8', roughness: 0.55, metalness: 0.05 });
    const tecStrap = new THREE.MeshStandardMaterial({ color: '#1b3f8a', roughness: 0.6 });
    const tireGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.42, 20);
    const bandGeo = new THREE.CylinderGeometry(0.525, 0.525, 0.06, 20);
    const tecGeo = new THREE.BoxGeometry(2.6, 1.1, 0.95);
    const strapGeo = new THREE.BoxGeometry(0.16, 1.14, 0.99);
    const tPl = [], tecPl = [];
    for (let i = 6; i < SEGS - 8; i += 2) {
      const ti = tans[i], tj = tans[Math.min(SEGS, i + 8)];
      const turn = ti.x * tj.z - ti.z * tj.x;
      if (Math.abs(turn) < 0.12) continue;
      const outside = turn < 0 ? 1 : -1;
      const p = pts[i], r = rights[i];
      const lat = outside * (halfW + 10.4);
      const entry = { x: p.x + r.x * lat, y: p.y, z: p.z + r.z * lat, yaw: Math.atan2(tans[i].x, tans[i].z) };
      (Math.floor(i / 28) % 2 === 0 ? tPl : tecPl).push(entry);
    }
    const nT = tPl.length * 6, nB = tPl.length * 6;
    if (tPl.length) {
      const tI = new THREE.InstancedMesh(tireGeo, tireMat, nT);
      const bI = new THREE.InstancedMesh(bandGeo, bandMat, nB);
      let k = 0;
      for (const e of tPl) {
        const cs = Math.cos(e.yaw), sn = Math.sin(e.yaw);
        for (let col = 0; col < 2; col++) for (let tier = 0; tier < 3; tier++) {
          const off = col * 0.95 - 0.47, dy = 0.22 + tier * 0.43;
          dummy.position.set(e.x + cs * off, e.y + dy, e.z - sn * off);
          dummy.rotation.set(0, e.yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
          tI.setMatrixAt(k, dummy.matrix);
          dummy.position.y += 0.18; dummy.updateMatrix();
          bI.setMatrixAt(k, dummy.matrix); k++;
        }
      }
      tI.castShadow = true; bI.castShadow = false; tI.receiveShadow = true;
      scene.add(tI, bI);
    }
    if (tecPl.length) {
      const bl = new THREE.InstancedMesh(tecGeo, tecMat, tecPl.length);
      const sI = new THREE.InstancedMesh(strapGeo, tecStrap, tecPl.length * 2);
      let k = 0;
      tecPl.forEach((e, n) => {
        dummy.position.set(e.x, e.y + 0.55, e.z); dummy.rotation.set(0, e.yaw + Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1); dummy.updateMatrix(); bl.setMatrixAt(n, dummy.matrix);
        const cs = Math.cos(e.yaw), sn = Math.sin(e.yaw);
        for (const o of [-0.8, 0.8]) {
          dummy.position.set(e.x + (-sn) * 0 + cs * 0, e.y + 0.55, e.z);
          dummy.position.x += Math.sin(e.yaw) * o; dummy.position.z += Math.cos(e.yaw) * o;
          dummy.rotation.set(0, e.yaw + Math.PI / 2, 0); dummy.updateMatrix();
          sI.setMatrixAt(k++, dummy.matrix);
        }
      });
      bl.castShadow = true; bl.receiveShadow = true;
      scene.add(bl, sI);
    }

    // Marshal posts behind the barrier
    const postWall = new THREE.MeshStandardMaterial({ color: '#e9ebe6', roughness: 0.7 });
    const postRoof = new THREE.MeshStandardMaterial({ color: '#e56a12', roughness: 0.6 });
    const postGlass = new THREE.MeshPhysicalMaterial({ color: '#1a2a3a', roughness: 0.1, metalness: 0.6, clearcoat: 1.0 });
    const flagMat = new THREE.MeshStandardMaterial({ color: '#f1c40f', roughness: 0.7, side: THREE.DoubleSide });
    for (const [mi, sx] of [[34, -1], [86, -1], [150, 1], [196, -1], [222, 1]]) {
      const p = pts[mi], r = rights[mi], t = tans[mi];
      const g = new THREE.Group();
      const lat = sx * (halfW + 14.6);
      g.position.set(p.x + r.x * lat, p.y, p.z + r.z * lat);
      g.rotation.y = Math.atan2(t.x, t.z);
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.3, 2.6), postWall);
      body.position.y = 1.15; body.castShadow = true; g.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.2, 3.3), postRoof);
      roof.position.y = 2.42; roof.castShadow = true; g.add(roof);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.85), postGlass);
      win.position.set(sx * 1.21, 1.55, 0); win.rotation.y = sx * Math.PI / 2; g.add(win);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.4, 8), boardPost);
      pole.position.set(sx * 1.55, 3.0, 1.2); g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), flagMat);
      flag.position.set(sx * 1.55, 4.4, 1.65); flag.rotation.y = Math.PI / 2; g.add(flag);
      scene.add(g);
    }
  }

  // 9) High-contrast crisp European afternoon sunlight (5.5:1 sun-to-sky contrast -> zero washed-out surfaces!)
  const sun = new THREE.DirectionalLight('#fff2db', 3.35);
  sun.position.set(-48, 38, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -36; sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 36; sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 5; sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight('#9ec0ea', '#4a473c', 0.52);
  scene.add(hemi);

  // Utility to place any car precisely on the sweeping circuit curve at parameter t in [0..1] + lateral offset!
  function sampleTrack(u, lat = 0) {
    const fi = THREE.MathUtils.clamp(u, 0, 0.999) * SEGS;
    const i0 = Math.floor(fi), i1 = Math.min(SEGS, i0 + 1), a = fi - i0;
    const pos = new THREE.Vector3().lerpVectors(pts[i0], pts[i1], a);
    const tan = new THREE.Vector3().lerpVectors(tans[i0], tans[i1], a).normalize();
    const right = new THREE.Vector3().lerpVectors(rights[i0], rights[i1], a).normalize();
    const yRoad = pos.y + 0.02 + 0.045 * (1 - Math.pow(Math.min(1, Math.abs(lat) / halfW), 2));
    pos.x += right.x * lat;
    pos.z += right.z * lat;
    pos.y = yRoad;
    const yaw = Math.atan2(tan.x, tan.z);
    return { pos, tan, right, yaw };
  }

  return { scene, hdri, sun, sampleTrack, exposure: 0.96 };
}
