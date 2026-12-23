// FORMULA ULTIMATE — AAA Physical Material Lab (Standalone Visual Concept)
// All textures generated cleanly at high resolution or loaded from verified CC0 Poly Haven PBR sets.
import * as THREE from 'three';

export const LIVERIES = {
  obsidianVolt: {
    id: 'obsidianVolt',
    name: 'OBSIDIAN VOLT',
    team: 'APEX FACTORY RACING',
    driver: 'L. NAVARRO',
    number: '07',
    primary: '#05070b',     // deep liquid midnight obsidian (ink-deep clearcoat under studio & daylight HDRIs)
    secondary: '#d6ff2a',   // signature Acid Volt motorsport lime-yellow
    tertiary: '#c8d2de',    // brushed titanium silver spine accent
    caliper: '#d6ff2a',
    compound: '#d6ff2a',
    compoundName: 'SOFT · C4',
    baseMetal: 0.06,
    baseRough: 0.075,
    envIntensity: 0.34
  },
  rossoCorsa: {
    id: 'rossoCorsa',
    name: 'ROSSO CORSA',
    team: 'SCUDERIA VALLELUNGA',
    driver: 'M. FERRETTI',
    number: '16',
    primary: '#9e030d',     // rich deep dielectric motorsport crimson (zero pinkish sky washout)
    secondary: '#f2c14e',   // champagne gold accent
    tertiary: '#0c0f15',    // raw carbon spine
    caliper: '#f2c14e',
    compound: '#ff2e43',
    compoundName: 'SUPERSOFT · C5',
    baseMetal: 0.05,
    baseRough: 0.085,
    envIntensity: 0.44
  },
  argentoPetron: {
    id: 'argentoPetron',
    name: 'ARGENTO ZERO',
    team: 'SILBERWERK GP',
    driver: 'K. LINDQVIST',
    number: '44',
    primary: '#8e9bab',     // liquid brushed titanium silver
    secondary: '#00e5ff',   // electric cyan aero flash
    tertiary: '#0e131b',    // dark anodized spine
    caliper: '#00e5ff',
    compound: '#00e5ff',
    compoundName: 'MEDIUM · C3',
    baseMetal: 0.78,
    baseRough: 0.13,
    envIntensity: 0.82
  },
  nocturneBlue: {
    id: 'nocturneBlue',
    name: 'NOCTURNE AERO',
    team: 'ÉCURIE BLEUE',
    driver: 'T. MOREAU',
    number: '10',
    primary: '#061b44',     // deep midnight sapphire metallic
    secondary: '#ff2e43',   // signal crimson aero flash
    tertiary: '#d8e0ea',    // crisp pearl white stripe
    caliper: '#ff2e43',
    compound: '#ff2e43',
    compoundName: 'SOFT · C4',
    baseMetal: 0.26,
    baseRough: 0.095,
    envIntensity: 0.46
  }
};

export const FINISHES = {
  gloss:  { label: 'METALLIC GLOSS', clearcoat: 0.56, clearcoatRoughness: 0.022, roughMul: 0.88, metalAdd: 0.02, envMul: 1.00, specInt: 0.58 },
  satin:  { label: 'SATIN STEALTH',  clearcoat: 0.12, clearcoatRoughness: 0.34,  roughMul: 2.65, metalAdd: 0.00, envMul: 0.68, specInt: 0.48 },
  liquid: { label: 'LIQUID CHROME',  clearcoat: 0.92, clearcoatRoughness: 0.016, roughMul: 0.56, metalAdd: 0.44, envMul: 1.24, specInt: 0.92 }
};

export const COMPOUNDS = {
  volt:    { label: 'VOLT C4',    color: '#d6ff2a', tag: 'SOFT' },
  crimson: { label: 'CRIMSON C5', color: '#ff2e43', tag: 'HYPERSOFT' },
  cyan:    { label: 'CYAN C3',    color: '#00e5ff', tag: 'MEDIUM' },
  silver:  { label: 'TITAN C2',   color: '#e5e9f0', tag: 'HARD' }
};

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// =========================================================================
// 1. 2x2 TWILL AUTOCLAVE CARBON FIBER PBR (512px paired Albedo + Normal + Roughness)
// =========================================================================
let _carbonPack = null;
export function getCarbonPBR() {
  if (_carbonPack) return _carbonPack;
  const S = 512, cells = 32, step = S / cells;
  const [ac, actx] = mkCanvas(S, S);
  const [nc, nctx] = mkCanvas(S, S);
  const [rc, rctx] = mkCanvas(S, S);

  actx.fillStyle = '#05070a'; actx.fillRect(0, 0, S, S);
  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(138,138,138)'; rctx.fillRect(0, 0, S, S);

  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const hor = (((i - j) % 4) + 4) % 4 < 2;
      const x = i * step, y = j * step;

      // Crisp 2x2 twill graphite tow with resin-dark border trough
      const g = hor
        ? actx.createLinearGradient(x, y, x, y + step)
        : actx.createLinearGradient(x, y, x + step, y);
      g.addColorStop(0.00, '#040608');
      g.addColorStop(0.18, hor ? '#1b2029' : '#0f1218');
      g.addColorStop(0.50, hor ? '#2f3744' : '#181d26');
      g.addColorStop(0.82, hor ? '#1a1f28' : '#0e1117');
      g.addColorStop(1.00, '#040608');
      actx.fillStyle = g;
      actx.fillRect(x, y, step, step);

      // Subtle micro-filament striations along each fiber bundle
      actx.fillStyle = hor ? 'rgba(255,255,255,0.055)' : 'rgba(255,255,255,0.032)';
      if (hor) {
        actx.fillRect(x, y + step * 0.34, step, 1);
        actx.fillRect(x, y + step * 0.56, step, 1);
      } else {
        actx.fillRect(x + step * 0.34, y, 1, step);
        actx.fillRect(x + step * 0.56, y, 1, step);
      }

      // Pronounced curved-tow normal relief for authentic anisotropic light catch
      const ng = hor
        ? nctx.createLinearGradient(x, y, x, y + step)
        : nctx.createLinearGradient(x, y, x + step, y);
      if (hor) {
        ng.addColorStop(0.0, 'rgb(128,44,210)');
        ng.addColorStop(0.5, 'rgb(128,128,255)');
        ng.addColorStop(1.0, 'rgb(128,212,210)');
      } else {
        ng.addColorStop(0.0, 'rgb(44,128,210)');
        ng.addColorStop(0.5, 'rgb(128,128,255)');
        ng.addColorStop(1.0, 'rgb(212,128,210)');
      }
      nctx.fillStyle = ng;
      nctx.fillRect(x, y, step, step);

      // Anisotropic-feel roughness alternation between warp & weft tows
      rctx.fillStyle = hor ? 'rgb(76,76,76)' : 'rgb(162,162,162)';
      rctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }

  const wrap = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 12;
    return t;
  };
  _carbonPack = { map: wrap(ac, true), normalMap: wrap(nc, false), roughnessMap: wrap(rc, false) };
  return _carbonPack;
}

export function createCarbonMaterial(variant = 'structural') {
  const p = getCarbonPBR();
  const isMatte = variant === 'matte';
  return new THREE.MeshPhysicalMaterial({
    color: isMatte ? '#9098a5' : '#b2bac8',
    map: p.map,
    normalMap: p.normalMap,
    normalScale: new THREE.Vector2(isMatte ? 0.72 : 0.98, isMatte ? 0.72 : 0.98),
    roughnessMap: p.roughnessMap,
    roughness: isMatte ? 0.86 : 0.48,
    metalness: isMatte ? 0.06 : 0.16,
    clearcoat: isMatte ? 0.04 : 0.52,
    clearcoatRoughness: isMatte ? 0.42 : 0.16,
    ior: 1.48,
    envMapIntensity: isMatte ? 0.55 : 0.80
  });
}

// =========================================================================
// 2. VULCANIZED SLICK TIRE PBR (2048x1024 cylindrical polar mapping)
//    Non-mirrored curved sidewall branding on BOTH left & right wheels
// =========================================================================
const _tyreCache = new Map();
let _tyreSharedMaps = null;

function getTyreSharedMaps() {
  if (_tyreSharedMaps) return _tyreSharedMaps;
  const W = 2048, H = 1024;
  const [nc, nctx] = mkCanvas(W, H);
  const [rc, rctx] = mkCanvas(W, H);
  const rnd = seeded(7712);

  // Roughness: satin-matte sidewall (0.58-0.66) -> vulcanized matte scrubbed tread (0.84-0.94)
  const rg = rctx.createLinearGradient(0, 0, 0, H);
  rg.addColorStop(0.00, 'rgb(152,152,152)');
  rg.addColorStop(0.22, 'rgb(166,166,166)');
  rg.addColorStop(0.29, 'rgb(218,218,218)');
  rg.addColorStop(0.50, 'rgb(236,236,236)');
  rg.addColorStop(0.71, 'rgb(218,218,218)');
  rg.addColorStop(0.78, 'rgb(166,166,166)');
  rg.addColorStop(1.00, 'rgb(152,152,152)');
  rctx.fillStyle = rg; rctx.fillRect(0, 0, W, H);

  // Fine longitudinal rubber graining across tread contact patch
  for (let i = 0; i < 9000; i++) {
    const v = 196 + Math.floor(rnd() * 54);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(rnd() * W, H * (0.28 + rnd() * 0.44), 8 + rnd() * 34, 2);
  }
  // Subtle micro-pebble vulcanized grain on sidewalls
  for (let i = 0; i < 6500; i++) {
    const v = 144 + Math.floor(rnd() * 30);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    const isBottom = rnd() > 0.5;
    const y = isBottom ? H * (0.74 + rnd() * 0.24) : H * (0.02 + rnd() * 0.24);
    rctx.fillRect(rnd() * W, y, 4 + rnd() * 10, 2);
  }

  // Normal map: subtle tread scuffing + molded sidewall concentric ribs + radial micro-vents
  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 7200; i++) {
    const ny = 114 + Math.floor(rnd() * 28);
    nctx.fillStyle = `rgb(128,${ny},248)`;
    nctx.fillRect(rnd() * W, H * (0.28 + rnd() * 0.44), 10 + rnd() * 36, 2);
  }
  // Concentric molded sidewall shoulder & bead ribs
  for (const frac of [0.06, 0.14, 0.235, 0.275, 0.725, 0.765, 0.86, 0.94]) {
    nctx.fillStyle = 'rgb(128,166,238)'; nctx.fillRect(0, H * frac, W, 3);
    nctx.fillStyle = 'rgb(128,90,238)';  nctx.fillRect(0, H * frac + 3, W, 3);
  }
  // Subtle radial sidewall mold vents
  for (let i = 0; i < 96; i++) {
    const x = (i / 96) * W;
    nctx.fillStyle = 'rgb(142,128,248)';
    nctx.fillRect(x, H * 0.03, 2, H * 0.21);
    nctx.fillRect(x, H * 0.76, 2, H * 0.21);
  }

  const mk = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 12;
    return t;
  };
  _tyreSharedMaps = { normalMap: mk(nc), roughnessMap: mk(rc) };
  return _tyreSharedMaps;
}

export function createTyreMaterial(compoundHex = '#d6ff2a') {
  if (_tyreCache.has(compoundHex)) return _tyreCache.get(compoundHex);
  const W = 2048, H = 1024;
  const [c, ctx] = mkCanvas(W, H);
  const rnd = seeded(2026);

  // Rich vulcanized rubber tonal transition: darker bead/sidewall -> softly scrubbed matte-grey tread
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, '#090b0e');
  g.addColorStop(0.22, '#0f1217');
  g.addColorStop(0.28, '#15181e');
  g.addColorStop(0.36, '#1a1d23');
  g.addColorStop(0.50, '#1e2228');
  g.addColorStop(0.64, '#1a1d23');
  g.addColorStop(0.72, '#15181e');
  g.addColorStop(0.78, '#0f1217');
  g.addColorStop(1.00, '#090b0e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // Fine vulcanized rubber scrubbing across the slick tread surface
  for (let i = 0; i < 11000; i++) {
    const v = 16 + Math.floor(rnd() * 24);
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 3},0.34)`;
    ctx.fillRect(rnd() * W, H * (0.28 + rnd() * 0.44), 6 + rnd() * 28, 2);
  }
  // Subtle shoulder heat-transition band
  ctx.fillStyle = 'rgba(10,12,15,0.42)';
  ctx.fillRect(0, H * 0.275, W, H * 0.018);
  ctx.fillRect(0, H * 0.707, W, H * 0.018);
  // Subtle center mold parting seam
  ctx.fillStyle = 'rgba(5,6,8,0.55)';
  ctx.fillRect(0, H * 0.498, W, 3);

  // Note: CanvasTexture has flipY=true, so:
  //   v in [0.02..0.28] (outer sidewall, rim -> shoulder) maps to canvas y in [0.72*H..0.98*H]
  //   v in [0.72..0.98] (inner sidewall, shoulder -> rim) maps to canvas y in [0.02*H..0.28*H]
  // And vehicle.js orients u left-to-right across the top of BOTH left and right wheels,
  // so normal upright text in the outer band (y ~ 0.85*H) reads cleanly non-mirrored on BOTH sides!
  const drawSidewall = (yBandOuter, yText, ySpec, isOuter) => {
    // Segmented F1 compound arc stripes (clean crisp edges with racing hash ticks)
    ctx.fillStyle = compoundHex;
    for (let s = 0; s < 2; s++) {
      const base = s * 0.5;
      ctx.fillRect((base + 0.045) * W, yBandOuter, 0.165 * W, H * 0.016);
      ctx.fillRect((base + 0.295) * W, yBandOuter, 0.165 * W, H * 0.016);
      // Precision 3-bar motorsport hash marks between segments
      for (let h = 0; h < 3; h++) {
        ctx.fillRect((base + 0.232 + h * 0.012) * W, yBandOuter - H * 0.004, 0.006 * W, H * 0.024);
        ctx.fillRect((base + 0.482 + h * 0.012) * W, yBandOuter - H * 0.004, 0.006 * W, H * 0.024);
      }
    }

    // Main curved-mapped tire sidewall typography
    ctx.font = 'italic 900 44px "Barlow Condensed", "Arial Narrow", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labels = ['APEX CORSA', 'F-ULTIMATE · 18"', 'APEX CORSA', 'F-ULTIMATE · 18"'];
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate((i + 0.5) * (W / 4), yText);
      if (!isOuter) ctx.scale(-1, -1);
      ctx.fillStyle = i % 2 === 0 ? compoundHex : '#e6ecf4';
      ctx.fillText(labels[i], 0, 0);
      ctx.restore();
    }

    // Subtle molded technical sidewall spec text (low-contrast satin rubber emboss look)
    ctx.font = '700 18px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillStyle = 'rgba(130, 140, 156, 0.34)';
    const specs = ['305/720-18 · RADIAL SLICK', 'APEX MOTORSPORT COMPOUND', '305/720-18 · RADIAL SLICK', 'APEX MOTORSPORT COMPOUND'];
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate((i + 0.5) * (W / 4), ySpec);
      if (!isOuter) ctx.scale(-1, -1);
      ctx.fillText(specs[i], 0, 0);
      ctx.restore();
    }
  };

  // Outer sidewall (bottom of canvas: y=0.72H shoulder -> y=0.98H rim bead)
  drawSidewall(H * 0.778, H * 0.858, H * 0.922, true);
  // Inner sidewall (top of canvas: y=0.02H rim bead -> y=0.28H shoulder)
  drawSidewall(H * 0.206, H * 0.142, H * 0.078, false);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 12;

  const shared = getTyreSharedMaps();
  const mat = new THREE.MeshPhysicalMaterial({
    map,
    normalMap: shared.normalMap,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: shared.roughnessMap,
    roughness: 0.94,
    metalness: 0.015,
    clearcoat: 0.03,
    clearcoatRoughness: 0.68,
    envMapIntensity: 0.52,
    side: THREE.DoubleSide
  });
  _tyreCache.set(compoundHex, mat);
  return mat;
}

// =========================================================================
// 3. OBJECT-SPACE FORMULA ULTIMATE CLEARCOAT LIVERY SHADER
//    Deep liquid automotive paint, zero UV seams, crisp panel seams,
//    Dzus micro-fasteners, cooling louvres & realistic 2x2 twill carbon weave
// =========================================================================
export function createBodyPaintMaterial(livery, finishKey = 'gloss', zone = 'body') {
  const fin = FINISHES[finishKey] || FINISHES.gloss;
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: THREE.MathUtils.clamp(livery.baseRough * fin.roughMul, 0.07, 0.65),
    metalness: THREE.MathUtils.clamp(livery.baseMetal + fin.metalAdd, 0.05, 0.90),
    clearcoat: fin.clearcoat,
    clearcoatRoughness: fin.clearcoatRoughness,
    ior: 1.50,
    specularIntensity: fin.specInt ?? 0.72,
    envMapIntensity: (livery.envIntensity ?? 0.52) * fin.envMul
  });

  const uniforms = {
    uPrimary:   { value: new THREE.Color(livery.primary) },
    uSecondary: { value: new THREE.Color(livery.secondary) },
    uTertiary:  { value: new THREE.Color(livery.tertiary) },
    uCarbon:    { value: new THREE.Color('#0c0f15') },
    uZone:      { value: zone === 'frontWing' ? 1 : zone === 'rearWing' ? 2 : zone === 'endplate' ? 3 : zone === 'aero' ? 4 : 0 }
  };
  mat.userData.liveryUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        attribute vec3 aCarPos;
        varying vec3 vCarPos;
        varying vec3 vCarNorm;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vCarPos = aCarPos;
        vCarNorm = normalize(objectNormal);
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        uniform vec3 uPrimary;
        uniform vec3 uSecondary;
        uniform vec3 uTertiary;
        uniform vec3 uCarbon;
        uniform float uZone;
        varying vec3 vCarPos;
        varying vec3 vCarNorm;

        float fuHash3(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yzx + 19.19);
          return fract((p.x + p.y) * p.z);
        }

        float fuCarbonWeave2D(vec2 uv) {
          vec2 c = floor(uv);
          vec2 f = fract(uv);
          float hor = step(mod(c.x - c.y + 400.0, 4.0), 1.9);
          float shade = hor > 0.5 ? sin(f.y * 3.14159) : sin(f.x * 3.14159);
          // Crisp dark resin borders between fiber bundles
          float edge = smoothstep(0.0, 0.14, f.x) * smoothstep(0.0, 0.14, 1.0 - f.x)
                     * smoothstep(0.0, 0.14, f.y) * smoothstep(0.0, 0.14, 1.0 - f.y);
          return mix(0.32, 1.48, shade * edge * (hor > 0.5 ? 1.0 : 0.68));
        }

        float fuCarbonWeave(vec3 p, vec3 n) {
          vec3 w = pow(abs(n), vec3(4.0));
          w /= max(w.x + w.y + w.z, 0.0001);
          float sc = 112.0;
          return fuCarbonWeave2D(p.zy * sc) * w.x
               + fuCarbonWeave2D(p.xz * sc) * w.y
               + fuCarbonWeave2D(p.xy * sc) * w.z;
        }
      `)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        // Normalized Formula F226 car-local coordinates (nose = +Z, up = +Y, width = X):
        // z in [-2.55 .. +2.90], y in [0.0 .. 1.05], x in [-1.0 .. +1.0]
        float cz = vCarPos.z;
        float cy = vCarPos.y;
        float ax = abs(vCarPos.x);

        vec3 paint = uPrimary;
        float isCarbon = 0.0;

        if (uZone < 0.5) {
          // --- MAIN BODYWORK (nose, monocoque, sidepods, engine cover, halo) ---
          // 1) Exposed autoclave carbon fiber lower undercut & floor-skirt transition
          float carbCut = mix(0.22, 0.31, smoothstep(1.3, -1.5, cz));
          float underMask = 1.0 - smoothstep(carbCut - 0.010, carbCut + 0.010, cy);
          isCarbon = max(isCarbon, underMask);

          // 2) Swept aerodynamic Acid-Volt / secondary diagonal flash along sidepod shoulder & nose
          float diag = cy - (0.36 + (1.4 - cz) * 0.125) - ax * 0.14;
          float mainStripe = smoothstep(-0.007, 0.003, diag) * (1.0 - smoothstep(0.048, 0.058, diag));
          float finePin    = smoothstep(0.068, 0.075, diag) * (1.0 - smoothstep(0.084, 0.091, diag));
          // Razor-sharp nosecone spear accent
          float noseSpear  = smoothstep(1.38, 1.44, cz) * (1.0 - smoothstep(0.062, 0.078, ax + (2.85 - cz) * 0.038));
          // Sleek narrow dorsal fin spine accent (keeps engine cover flanks deep primary!)
          float spineMask  = smoothstep(-0.18, -0.32, cz) * (1.0 - smoothstep(0.042, 0.058, ax)) * smoothstep(0.76, 0.84, cy);
          // Halo racing flash on front hoop
          float haloFlash  = smoothstep(0.82, 0.87, cy) * smoothstep(0.05, 0.55, cz) * (1.0 - smoothstep(0.75, 0.88, cz));

          paint = mix(paint, uTertiary, clamp(spineMask * 0.88 + finePin * 0.82, 0.0, 1.0));
          paint = mix(paint, uSecondary, clamp(mainStripe + noseSpear * 0.94 + haloFlash * 0.90, 0.0, 1.0));

          // 3) Precision motorsport engineering details: razor-sharp panel seams, Dzus fasteners & cooling louvres
          float noseSeam = 1.0 - smoothstep(0.0015, 0.0055, abs(cz - 1.38));
          float bulkSeam = (1.0 - smoothstep(0.0015, 0.005, abs(cz - 0.62))) * smoothstep(0.18, 0.26, cy);
          float podSeam  = (1.0 - smoothstep(0.0015, 0.005, abs(cz - 0.38))) * smoothstep(0.24, 0.32, ax);
          float covSeam  = (1.0 - smoothstep(0.0015, 0.005, abs(cy - (0.56 - cz * 0.055)))) * smoothstep(-0.18, -0.35, cz) * smoothstep(-2.1, -1.8, cz);

          // Dzus quarter-turn micro-fasteners spaced cleanly along engine cover seam
          float dzusSpacing = fract(cz * 5.5);
          float dzusDist = length(vec2((dzusSpacing - 0.5) / 5.5, cy - (0.56 - cz * 0.055) + 0.018));
          float dzusMask = (1.0 - smoothstep(0.004, 0.0065, dzusDist)) * smoothstep(-0.25, -0.45, cz) * smoothstep(-1.95, -1.75, cz);
          paint = mix(paint, vec3(0.42, 0.46, 0.52), dzusMask * 0.65);

          // Sculpted F1 cooling louvres (gills) on sidepod upper shoulder & engine cover flank
          float gillZone = smoothstep(-0.28, -0.35, cz) * (1.0 - smoothstep(-1.18, -1.26, cz))
                         * smoothstep(0.22, 0.27, ax) * (1.0 - smoothstep(0.45, 0.50, ax))
                         * smoothstep(0.48, 0.54, cy);
          float gillWave = sin((cz + ax * 0.18) * 92.0);
          float gills = gillZone * smoothstep(0.45, 0.72, gillWave);
          float gillLip = gillZone * smoothstep(0.25, 0.45, gillWave) * (1.0 - smoothstep(0.45, 0.65, gillWave));
          paint += vec3(0.012) * gillLip;

          float seamAO = clamp((noseSeam + bulkSeam * 0.75 + podSeam + covSeam) * 0.62 + gills * 0.88, 0.0, 0.92);
          paint *= (1.0 - seamAO);
        } else if (uZone < 1.5) {
          // --- FRONT WING ELEMENTS: autoclave carbon base + crisp leading-edge & upper-flap team accent ---
          isCarbon = 0.82;
          float tipFlash = smoothstep(0.36, 0.42, ax) * smoothstep(2.40, 2.48, cz);
          float leadEdge = smoothstep(2.74, 2.82, cz);
          paint = mix(uPrimary, uSecondary, clamp(tipFlash + leadEdge * 0.88, 0.0, 1.0));
          isCarbon *= (1.0 - clamp(tipFlash + leadEdge, 0.0, 1.0));
        } else if (uZone < 2.5) {
          // --- REAR WING MAINPLANE & UPPER FLAP ---
          float upperFlap = smoothstep(0.84, 0.88, cy);
          paint = mix(uPrimary, uSecondary, upperFlap * 0.94);
          isCarbon = 1.0 - upperFlap * 0.88;
        } else if (uZone < 3.5) {
          // --- WING ENDPLATES ---
          float edgeBand = smoothstep(0.24, 0.27, cy) * (1.0 - smoothstep(0.31, 0.34, cy))
                         + smoothstep(0.88, 0.91, cy) * (1.0 - smoothstep(0.95, 0.98, cy));
          paint = mix(uPrimary, uSecondary, clamp(edgeBand, 0.0, 1.0));
        } else {
          // --- FLOOR AERO EDGE ---
          float edgeTrim = smoothstep(0.82, 0.86, ax);
          paint = mix(uCarbon, uSecondary, edgeTrim);
          isCarbon = 1.0 - edgeTrim;
        }

        // Exposed woven 2x2 twill carbon fiber blend
        vec3 carbCol = uCarbon * fuCarbonWeave(vCarPos, vCarNorm);
        vec3 finalCol = mix(paint, carbCol, isCarbon);

        // True 3D metallic micro-flake (luminance-scaled so deep obsidian NEVER turns grey!)
        float flake = (fuHash3(floor(vCarPos * 680.0)) - 0.5) * (1.0 - isCarbon);
        finalCol = max(vec3(0.0018), finalCol * (1.0 + flake * 0.14) + vec3(flake * 0.0016));

        // Subtle height-based grounding crevice AO (deepens bottom sills & undercuts)
        float heightAO = mix(0.56, 1.0, smoothstep(0.05, 0.44, cy));
        diffuseColor.rgb *= finalCol * heightAO;
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        // Exposed lower carbon & panel seams/louvres are slightly satin-rougher than clearcoat paint
        float carbRough = smoothstep(0.30, 0.20, vCarPos.y) * 0.22;
        float zoneCarbRough = (uZone > 0.5 && uZone < 2.5) ? 0.14 : (uZone > 3.5 ? 0.18 : 0.0);
        roughnessFactor = clamp(roughnessFactor + carbRough + zoneCarbRough, 0.07, 0.86);
      `);
  };

  return mat;
}

export function updateBodyPaintLivery(mat, livery, finishKey = 'gloss') {
  const fin = FINISHES[finishKey] || FINISHES.gloss;
  const u = mat.userData.liveryUniforms;
  if (u) {
    u.uPrimary.value.set(livery.primary);
    u.uSecondary.value.set(livery.secondary);
    u.uTertiary.value.set(livery.tertiary);
  }
  mat.roughness = THREE.MathUtils.clamp(livery.baseRough * fin.roughMul, 0.07, 0.65);
  mat.metalness = THREE.MathUtils.clamp(livery.baseMetal + fin.metalAdd, 0.05, 0.90);
  mat.clearcoat = fin.clearcoat;
  mat.clearcoatRoughness = fin.clearcoatRoughness;
  mat.specularIntensity = fin.specInt ?? 0.72;
  mat.envMapIntensity = (livery.envIntensity ?? 0.52) * fin.envMul;
  mat.needsUpdate = false;
}

// =========================================================================
// 4. FORGED TITANIUM RIM, CARBON-CERAMIC BRAKE ROTOR, HEAT-BLUED EXHAUST,
//    OLED STEERING SCREEN & FIA RAIN LIGHT
// =========================================================================
export function createForgedRimMaterial(accentHex = '#d6ff2a') {
  const S = 512, cx = S / 2, cy = S / 2, R = S * 0.48;
  const [ac, actx] = mkCanvas(S, S);
  const [nc, nctx] = mkCanvas(S, S);
  const [rc, rctx] = mkCanvas(S, S);

  actx.fillStyle = '#0c0f15'; actx.fillRect(0, 0, S, S);
  const bg = actx.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
  bg.addColorStop(0.0, '#1e2430');
  bg.addColorStop(0.32, '#131720');
  bg.addColorStop(0.78, '#1a202c');
  bg.addColorStop(0.90, '#444e5e');
  bg.addColorStop(0.96, '#768296');
  bg.addColorStop(1.0, '#181c24');
  actx.fillStyle = bg; actx.beginPath(); actx.arc(cx, cy, R, 0, Math.PI * 2); actx.fill();

  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(88,88,88)'; rctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 10; i++) {
    const a0 = (i / 10) * Math.PI * 2;
    const a1 = a0 + 0.16;
    const a2 = a0 + 0.34;
    actx.fillStyle = '#05070a';
    actx.beginPath();
    actx.moveTo(cx + Math.cos(a0) * R * 0.28, cy + Math.sin(a0) * R * 0.28);
    actx.lineTo(cx + Math.cos(a1) * R * 0.82, cy + Math.sin(a1) * R * 0.82);
    actx.lineTo(cx + Math.cos(a2) * R * 0.82, cy + Math.sin(a2) * R * 0.82);
    actx.lineTo(cx + Math.cos(a0 + 0.22) * R * 0.28, cy + Math.sin(a0 + 0.22) * R * 0.28);
    actx.closePath(); actx.fill();

    actx.strokeStyle = '#626d7f'; actx.lineWidth = R * 0.062;
    actx.beginPath();
    actx.moveTo(cx + Math.cos(a0 - 0.05) * R * 0.22, cy + Math.sin(a0 - 0.05) * R * 0.22);
    actx.lineTo(cx + Math.cos(a0 + 0.07) * R * 0.86, cy + Math.sin(a0 + 0.07) * R * 0.86);
    actx.stroke();

    nctx.strokeStyle = 'rgb(185,165,235)'; nctx.lineWidth = R * 0.055;
    nctx.beginPath();
    nctx.moveTo(cx + Math.cos(a0 - 0.05) * R * 0.22, cy + Math.sin(a0 - 0.05) * R * 0.22);
    nctx.lineTo(cx + Math.cos(a0 + 0.07) * R * 0.86, cy + Math.sin(a0 + 0.07) * R * 0.86);
    nctx.stroke();

    rctx.strokeStyle = 'rgb(44,44,44)'; rctx.lineWidth = R * 0.05;
    rctx.beginPath();
    rctx.moveTo(cx + Math.cos(a0 - 0.05) * R * 0.22, cy + Math.sin(a0 - 0.05) * R * 0.22);
    rctx.lineTo(cx + Math.cos(a0 + 0.07) * R * 0.86, cy + Math.sin(a0 + 0.07) * R * 0.86);
    rctx.stroke();
  }

  actx.strokeStyle = accentHex; actx.lineWidth = R * 0.024;
  actx.beginPath(); actx.arc(cx, cy, R * 0.85, 0, Math.PI * 2); actx.stroke();
  actx.strokeStyle = '#8490a4'; actx.lineWidth = R * 0.03;
  actx.beginPath(); actx.arc(cx, cy, R * 0.26, 0, Math.PI * 2); actx.stroke();

  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return new THREE.MeshPhysicalMaterial({
    map: mk(ac, true),
    normalMap: mk(nc, false),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: mk(rc, false),
    metalness: 0.84,
    roughness: 0.30,
    clearcoat: 0.32,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.95
  });
}

let _brakeRotorMat = null;
export function createBrakeRotorMaterial() {
  if (_brakeRotorMat) return _brakeRotorMat;
  const S = 512, cx = S / 2, cy = S / 2, R = S * 0.48;
  const [ac, actx] = mkCanvas(S, S);
  const [nc, nctx] = mkCanvas(S, S);
  const [rc, rctx] = mkCanvas(S, S);

  actx.fillStyle = '#181c22'; actx.fillRect(0, 0, S, S);
  nctx.fillStyle = 'rgb(128,128,255)'; nctx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(132,132,132)'; rctx.fillRect(0, 0, S, S);

  // Brushed carbon-ceramic / iron-grey rotor friction face with concentric pad wear rings
  const bg = actx.createRadialGradient(cx, cy, R * 0.42, cx, cy, R);
  bg.addColorStop(0.00, '#14171d');
  bg.addColorStop(0.14, '#242933');
  bg.addColorStop(0.18, '#545c68');
  bg.addColorStop(0.55, '#68717e');
  bg.addColorStop(0.92, '#4c5460');
  bg.addColorStop(1.00, '#22262e');
  actx.fillStyle = bg; actx.beginPath(); actx.arc(cx, cy, R, 0, Math.PI * 2); actx.fill();

  // Concentric swept brake-pad micro-grooves
  for (let r = R * 0.50; r < R * 0.96; r += 2.5) {
    const shade = (Math.sin(r * 1.7) * 0.5 + 0.5) * 26;
    actx.strokeStyle = `rgba(${80 + shade},${86 + shade},${96 + shade},0.22)`;
    actx.lineWidth = 1.2;
    actx.beginPath(); actx.arc(cx, cy, r, 0, Math.PI * 2); actx.stroke();
  }

  // Cross-drilled cooling holes + J-hook degassing slots (authentic F1 / GT3 carbon-ceramic rotor)
  for (let i = 0; i < 24; i++) {
    const baseA = (i / 24) * Math.PI * 2;
    for (let k = 0; k < 4; k++) {
      const a = baseA + k * 0.055;
      const rr = R * (0.56 + k * 0.102);
      const hx = cx + Math.cos(a) * rr;
      const hy = cy + Math.sin(a) * rr;
      actx.fillStyle = '#07090d';
      actx.beginPath(); actx.arc(hx, hy, 3.2, 0, Math.PI * 2); actx.fill();
      nctx.fillStyle = 'rgb(128,128,170)';
      nctx.beginPath(); nctx.arc(hx, hy, 3.8, 0, Math.PI * 2); nctx.fill();
      rctx.fillStyle = 'rgb(220,220,220)';
      rctx.beginPath(); rctx.arc(hx, hy, 3.4, 0, Math.PI * 2); rctx.fill();
    }
    // Swept degassing slot every 4th spoke
    if (i % 3 === 0) {
      actx.strokeStyle = '#12161d';
      actx.lineWidth = 3.2;
      actx.beginPath();
      actx.moveTo(cx + Math.cos(baseA + 0.14) * R * 0.54, cy + Math.sin(baseA + 0.14) * R * 0.54);
      actx.lineTo(cx + Math.cos(baseA + 0.25) * R * 0.93, cy + Math.sin(baseA + 0.25) * R * 0.93);
      actx.stroke();
    }
  }

  // Dark anodized aluminum rotor bell (hat) + 10 titanium floating bobbins
  actx.fillStyle = '#161a22';
  actx.beginPath(); actx.arc(cx, cy, R * 0.48, 0, Math.PI * 2); actx.fill();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const bx = cx + Math.cos(a) * R * 0.47;
    const by = cy + Math.sin(a) * R * 0.47;
    actx.fillStyle = '#9aa5b6';
    actx.beginPath(); actx.arc(bx, by, 5.5, 0, Math.PI * 2); actx.fill();
  }

  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  _brakeRotorMat = new THREE.MeshStandardMaterial({
    map: mk(ac, true),
    normalMap: mk(nc, false),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: mk(rc, false),
    metalness: 0.78,
    roughness: 0.42,
    envMapIntensity: 0.95
  });
  return _brakeRotorMat;
}

export function createHeatBluedExhaustMaterial() {
  const [c, ctx] = mkCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0.00, '#5a6270');  // raw brushed Inconel / titanium
  g.addColorStop(0.32, '#8b7a5a');  // golden straw heat temper
  g.addColorStop(0.62, '#6c5286');  // violet-purple thermal oxide
  g.addColorStop(0.84, '#2d5594');  // heat-blued titanium tip
  g.addColorStop(1.00, '#1a202c');  // carbon soot rim
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshPhysicalMaterial({
    map: t,
    metalness: 0.94,
    roughness: 0.24,
    iridescence: 0.65,
    iridescenceIOR: 1.45,
    envMapIntensity: 1.35
  });
}

export function createMetalHardwareMaterial() {
  return new THREE.MeshStandardMaterial({
    color: '#7c8694',
    metalness: 0.86,
    roughness: 0.30,
    envMapIntensity: 0.82
  });
}

export function createSteeringScreenMaterial() {
  const [c, ctx] = mkCanvas(512, 256);
  ctx.fillStyle = '#040609'; ctx.fillRect(0, 0, 512, 256);
  // Outer OLED bezel border
  ctx.strokeStyle = '#1e2634'; ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 244);

  // 15 FIA RPM Shift LEDs across top
  const cols = [
    '#22e568','#22e568','#22e568','#22e568','#22e568',
    '#d6ff2a','#d6ff2a','#d6ff2a','#d6ff2a','#d6ff2a',
    '#ff2e43','#ff2e43','#ff2e43','#00e5ff','#00e5ff'
  ];
  cols.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(38 + i * 31, 26, 8, 0, Math.PI * 2); ctx.fill();
  });

  // Top telemetry header strip
  ctx.fillStyle = '#10151f'; ctx.fillRect(18, 48, 476, 28);
  ctx.fillStyle = '#00e5ff'; ctx.font = '700 18px monospace'; ctx.textAlign = 'left';
  ctx.fillText('STRAT 4 · OVERTAKE', 28, 67);
  ctx.fillStyle = '#22e568'; ctx.textAlign = 'right';
  ctx.fillText('DELTA -0.142', 484, 67);

  // Center giant gear indicator
  ctx.fillStyle = '#d6ff2a';
  ctx.font = 'italic 900 108px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('7', 256, 174);

  // Left: Speed & Brake Bias
  ctx.fillStyle = '#f0f4f8'; ctx.font = '700 34px monospace'; ctx.textAlign = 'left';
  ctx.fillText('314', 32, 134);
  ctx.fillStyle = '#7e8a9c'; ctx.font = '700 16px monospace';
  ctx.fillText('KM/H', 34, 156);
  ctx.fillStyle = '#ff2e43'; ctx.font = '700 20px monospace';
  ctx.fillText('BBAL 56.5%', 32, 190);

  // Right: Overtake energy & Tire Temps
  ctx.fillStyle = '#00e5ff'; ctx.font = '700 28px monospace'; ctx.textAlign = 'right';
  ctx.fillText('OT 88%', 480, 134);
  ctx.fillStyle = '#d6ff2a'; ctx.font = '700 18px monospace';
  ctx.fillText('FL 98° FR 96°', 480, 166);
  ctx.fillText('RL 94° RR 95°', 480, 190);

  // Bottom Overtake energy bar
  ctx.fillStyle = '#151b26'; ctx.fillRect(28, 212, 456, 18);
  ctx.fillStyle = '#00e5ff'; ctx.fillRect(28, 212, 402, 18);
  ctx.fillStyle = '#d6ff2a'; ctx.fillRect(430, 212, 24, 18);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: t,
    emissive: '#ffffff',
    emissiveMap: t,
    emissiveIntensity: 1.55,
    roughness: 0.14,
    metalness: 0.08
  });
}

export function createRainLightMaterial() {
  const [c, ctx] = mkCanvas(64, 128);
  ctx.fillStyle = '#1a0204'; ctx.fillRect(0, 0, 64, 128);
  // Crisp FIA 5-row vertical LED rain-light array
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillStyle = '#ff2034';
      ctx.beginPath();
      ctx.arc(16 + col * 16, 18 + row * 23, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    color: '#2a0206',
    map: t,
    emissive: '#ff1226',
    emissiveMap: t,
    emissiveIntensity: 4.4,
    roughness: 0.18,
    metalness: 0.1
  });
}

export function createContactShadowTexture() {
  const [c, ctx] = mkCanvas(1024, 2048);
  ctx.clearRect(0, 0, 1024, 2048);

  // Layer 1: Wide soft ambient chassis occlusion penumbra
  const gPen = ctx.createRadialGradient(512, 1024, 60, 512, 1024, 680);
  gPen.addColorStop(0.0, 'rgba(0,0,0,0.68)');
  gPen.addColorStop(0.42, 'rgba(0,0,0,0.38)');
  gPen.addColorStop(0.75, 'rgba(0,0,0,0.12)');
  gPen.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.save();
  ctx.translate(512, 1024);
  ctx.scale(0.68, 1.38);
  ctx.translate(-512, -1024);
  ctx.fillStyle = gPen;
  ctx.fillRect(0, 0, 1024, 2048);
  ctx.restore();

  // Layer 2: Tight dark floor-plank & Venturi tunnel core shadow directly beneath floor
  const gFloor = ctx.createRadialGradient(512, 1060, 40, 512, 1060, 460);
  gFloor.addColorStop(0.0, 'rgba(0,0,0,0.92)');
  gFloor.addColorStop(0.58, 'rgba(0,0,0,0.72)');
  gFloor.addColorStop(0.86, 'rgba(0,0,0,0.18)');
  gFloor.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.save();
  ctx.translate(512, 1060);
  ctx.scale(0.56, 1.18);
  ctx.translate(-512, -1060);
  ctx.fillStyle = gFloor;
  ctx.fillRect(0, 0, 1024, 2048);
  ctx.restore();

  // Layer 3: Front wing soft ground-effect shadow near nose
  const gWing = ctx.createRadialGradient(512, 240, 20, 512, 240, 320);
  gWing.addColorStop(0.0, 'rgba(0,0,0,0.65)');
  gWing.addColorStop(0.65, 'rgba(0,0,0,0.28)');
  gWing.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.save();
  ctx.translate(512, 240);
  ctx.scale(1.15, 0.36);
  ctx.translate(-512, -240);
  ctx.fillStyle = gWing;
  ctx.fillRect(0, 0, 1024, 600);
  ctx.restore();

  // Layer 4: Ultra-tight dark rubber contact-patch AO directly under all 4 wheels
  // Plane is 2.85m wide x 6.25m long centered at z=0.12 (front axle z=+1.70, rear axle z=-1.70)
  // Front wheels: x=±0.77 -> u = 0.5 ± 0.77/2.85 = 0.23, 0.77; z=+1.70 -> v = 0.5 - (1.70-0.12)/6.25 = 0.247
  // Rear wheels:  x=±0.734 -> u = 0.5 ± 0.734/2.85 = 0.242, 0.758; z=-1.70 -> v = 0.5 - (-1.70-0.12)/6.25 = 0.791
  const wheels = [
    [235, 506, 98, 172], [789, 506, 98, 172],
    [248, 1620, 118, 184], [776, 1620, 118, 184]
  ];
  for (const [wx, wy, rx, ry] of wheels) {
    const gw = ctx.createRadialGradient(wx, wy, 12, wx, wy, ry);
    gw.addColorStop(0.0, 'rgba(0,0,0,0.98)');
    gw.addColorStop(0.45, 'rgba(0,0,0,0.82)');
    gw.addColorStop(0.78, 'rgba(0,0,0,0.30)');
    gw.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.save();
    ctx.translate(wx, wy);
    ctx.scale(rx / ry, 1);
    ctx.translate(-wx, -wy);
    ctx.fillStyle = gw;
    ctx.beginPath(); ctx.arc(wx, wy, ry, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
