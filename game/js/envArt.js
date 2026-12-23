// Dirección de arte de entornos (ola de entornos): texturas y parches de sombreado compartidos por los 12 circuitos.
//  - terreno sin teselado visible: doble muestreo a escalas/rotaciones distintas + variación macro en espacio mundo
//    y franjas de siega solo cerca de la pista (atributo aExtra = cercanía a la pista);
//  - atlas de transiciones con alfa (grava derramada, tierra pisada, polvo/goma) para fundir materiales;
//  - sombra de contacto (blob) para árboles fuera de la caja de sombras dinámica;
//  - atlas del edificio de boxes (garajes abiertos/cerrados, cristal de hospitality, remate) y su mapa emisivo nocturno.
// Todo se genera una vez y se comparte (caché), sin recursos externos.
import * as THREE from 'three';
import { makeCanvas, tex, alphaTex, rng } from './textures.js';

const cache = new Map();
function cached(key, fn) {
  if (!cache.has(key)) {
    const v = fn();
    const mark = (t) => { if (t && t.isTexture) (t.userData ||= {}).shared = true; };
    if (v && v.isTexture) mark(v); else if (v) Object.values(v).forEach(mark);
    cache.set(key, v);
  }
  return cache.get(key);
}

// ruido de valor 2D en JS (para texturas): tileable en el periodo indicado
function vnoise(w, h, cell, r) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / cell, y0 = Math.floor(fy) % gh, y1 = (y0 + 1) % gh; let ty = fy - Math.floor(fy); ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / cell, x0 = Math.floor(fx) % gw, x1 = (x0 + 1) % gw; let tx = fx - Math.floor(fx); tx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * gw + x0], b = g[y0 * gw + x1], c = g[y1 * gw + x0], d = g[y1 * gw + x1];
      out[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return out;
}

// =====================================================================================
// GLSL: ruido de valor barato (sin texturas extra)
const GLSL_NOISE = `
float fuH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fuN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(fuH(i), fuH(i+vec2(1,0)), f.x), mix(fuH(i+vec2(0,1)), fuH(i+vec2(1,1)), f.x), f.y); }
`;

// Terreno / hierba: rompe la repetición y añade variación a gran escala.
// opts: macroA/macroB (multiplicadores de color en zonas secas / frescas), mowDir (vec2), stripe (0..1), detailScale
export function patchTerrain(mat, opts = {}) {
  const u = {
    uMacroA: { value: new THREE.Color(...(opts.macroA || [1.08, 1.02, .86])) },
    uMacroB: { value: new THREE.Color(...(opts.macroB || [.82, .9, .8])) },
    uMowDir: { value: new THREE.Vector2(...(opts.mowDir || [1, 0])).normalize() },
    uStripe: { value: opts.stripe ?? 0 },
    uFar: { value: new THREE.Color(...(opts.far || [1, 1, 1])) }
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aExtra;\nvarying float vExtra;\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvExtra = aExtra; vWP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uMacroA, uMacroB, uFar; uniform vec2 uMowDir; uniform float uStripe;\nvarying float vExtra;\nvarying vec3 vWP;' + GLSL_NOISE)
      .replace('#include <map_fragment>', `
        vec2 wp = vWP.xz;
        vec4 t1 = texture2D(map, vMapUv);
        vec4 t2 = texture2D(map, mat2(.8, -.6, .6, .8) * wp * .0231 + .37);
        vec4 t3 = texture2D(map, mat2(-.28, .96, -.96, -.28) * wp * .0093 + .71);
        float bl = smoothstep(.28, .72, fuN(wp * .019));
        vec4 tc = mix(t1, t2, bl);
        tc = mix(tc, t3, .35 * smoothstep(.45, .8, fuN(wp * .007 + 3.1)));
        float mac = fuN(wp * .0041) * .55 + fuN(wp * .013 + 7.3) * .3 + fuN(wp * .047) * .15;
        tc.rgb *= mix(uMacroB, uMacroA, smoothstep(.25, .78, mac));
        // franjas de siega (solo en las zonas mantenidas junto a la pista)
        float mw = dot(wp, uMowDir) / 7.5;
        float stp = smoothstep(.42, .58, abs(fract(mw) - .5) * 2.);
        tc.rgb *= 1. + vExtra * uStripe * (stp - .5) * .16;
        // lejos de la pista: algo más seco/agreste
        tc.rgb *= mix(uFar, vec3(1.), clamp(vExtra * 1.6, 0., 1.));
        diffuseColor *= tc;
      `);
  };
  mat.customProgramCacheKey = () => 'fuTerrain';
  mat.userData.terrain = u;
  return mat;
}

// =====================================================================================
// Atlas de transiciones (con alfa). En cada fila: u = a lo largo de la pista (se repite, 1 tesela = 8 m),
// t = través de la franja: 0 = lado "duro" (material pleno) → 1 = se desvanece. v = (fila + .02 + t * .96) / 4.
// Filas: 0 grava derramada · 1 tierra pisada / hierba gastada · 2 polvo y goma (marbles) · 3 sombra de contacto
export function edgeAtlas() {
  return cached('edgeAtlas', () => {
    const W = 512, RH = 128, H = RH * 4, r = rng(303);
    const [c, ctx] = makeCanvas(W, H);
    ctx.clearRect(0, 0, W, H);
    const n1 = vnoise(W, RH, 32, r), n2 = vnoise(W, RH, 8, r);
    const put = (k, fn) => {
      const img = ctx.createImageData(W, RH), d = img.data;
      for (let yy = 0; yy < RH; yy++) for (let x = 0; x < W; x++) {
        const t = 1 - (yy + .5) / RH; // fila de canvas de arriba (t = 1) a abajo (t = 0)
        const i = yy * W + x, o = fn(t, i, x);
        d[i * 4] = o[0]; d[i * 4 + 1] = o[1]; d[i * 4 + 2] = o[2]; d[i * 4 + 3] = o[3];
      }
      ctx.putImageData(img, 0, H - (k + 1) * RH);
    };
    put(1, (t, i) => { // tierra
      const edge = .5 + (n1[i] - .5) * .7 + (n2[i] - .5) * .3;
      const a = Math.max(0, Math.min(1, (edge - t) * 3.4)), v = .76 + n2[i] * .36;
      return [104 * v, 88 * v, 62 * v, a * 215 * (.7 + n2[i] * .3)];
    });
    put(2, (t, i) => { // polvo y goma
      const a = Math.max(0, Math.pow(1 - t, 1.5) * (.5 + n1[i] * .65) - r() * .18), v = 38 + n2[i] * 30;
      return [v, v, v + 3, Math.min(255, a * 190)];
    });
    put(3, (t) => { const a = Math.pow(1 - t, 2.2) * .66; return [10, 12, 10, a * 255]; });
    put(0, () => [0, 0, 0, 0]);
    // grava: piedrecillas cuya densidad cae a través de la franja
    const y0 = H - RH;
    for (let i = 0; i < 16000; i++) {
      const t = Math.pow(r(), 1.6), x = r() * W, y = y0 + (1 - t) * (RH - 3);
      const keep = 1.05 - t + (n1[(Math.floor((1 - t) * (RH - 1)) * W + Math.floor(x)) % n1.length] - .5) * .6;
      if (r() > keep) continue;
      const v = 118 + r() * 95;
      ctx.fillStyle = `rgba(${v | 0},${(v * .94) | 0},${(v * .82) | 0},${.8 + r() * .2})`;
      const sz = 1 + r() * 2.4; ctx.fillRect(x, y, sz, sz * (.7 + r() * .6));
    }
    const t = alphaTex(c, { wrapS: true });
    t.wrapS = THREE.RepeatWrapping;
    return t;
  });
}
export const edgeV = (row, t) => (row + .02 + t * .96) / 4;
export const EDGE_ROW = { grava: 0, tierra: 1, polvo: 2, sombra: 3 };

// sombra de contacto redonda y suave (árboles, estructuras sueltas)
export function blobTexture() {
  return cached('blob', () => {
    const W = 128, [c, ctx] = makeCanvas(W, W);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,.78)'); g.addColorStop(.45, 'rgba(0,0,0,.5)'); g.addColorStop(.8, 'rgba(0,0,0,.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, W);
    const t = tex(c, { wrap: false }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

// =====================================================================================
// Atlas del complejo de boxes (2048 x 1024). Regiones en UV (u0, v0, u1, v1):
export const PIT_UV = {
  garageOpen: [0, .5, .25, 1], garageOpen2: [.25, .5, .5, 1], garageShut: [.5, .5, .75, 1], garageHalf: [.75, .5, 1, 1],
  glass: [0, .25, 1, .5],        // muro cortina de la planta de hospitality (se repite en u)
  fascia: [0, .125, 1, .25],     // remate blanco con juntas y banda de marca
  panel: [0, 0, .5, .125],       // panel composite gris (laterales, trasera)
  screen: [.5, 0, .75, .125],    // pantallas del muro de boxes
  louver: [.75, 0, 1, .125]      // lamas / rejilla técnica
};
const TEAM = ['#1739c9', '#b3001b', '#0d5c3a', '#ff6a00', '#3b1a78', '#e8e8ea', '#111316', '#00b8d9', '#d9c7a1', '#7fd3ff'];

export function pitAtlas(night = false) {
  return cached('pit' + night, () => {
    const W = 2048, H = 1024, r = rng(night ? 811 : 810);
    const [c, ctx] = makeCanvas(W, H);
    const [ec, ectx] = makeCanvas(W, H);
    ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
    // y canvas = (1 - v) * H
    const Y = (v) => (1 - v) * H;
    // ---- garajes (celdas de 512 x 512; 1 celda = bahía de ~6 m x 6 m)
    const garage = (x0, mode, k) => {
      const y0 = 0, S = 512, team = TEAM[k % TEAM.length];
      // marco y dintel
      ctx.fillStyle = '#e9eaec'; ctx.fillRect(x0, y0, S, S);
      ctx.fillStyle = '#d2d4d8'; for (let x = x0; x < x0 + S; x += 128) ctx.fillRect(x, y0, 2, 70);
      ctx.fillStyle = '#2a2d33'; ctx.fillRect(x0, y0 + 64, S, 10);
      // rótulo del equipo sobre el dintel
      ctx.fillStyle = team; ctx.fillRect(x0 + 40, y0 + 16, S - 80, 38);
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(x0 + 52, y0 + 30, 90, 10);
      const ox = x0 + 26, oy = y0 + 84, ow = S - 52, oh = S - 84;
      if (mode === 'shut' || mode === 'half') {
        // persiana metálica con lamas
        const sh = mode === 'half' ? oh * .48 : oh;
        const g = ctx.createLinearGradient(0, oy, 0, oy + sh);
        g.addColorStop(0, '#9da3ab'); g.addColorStop(1, '#7c838c');
        ctx.fillStyle = g; ctx.fillRect(ox, oy, ow, sh);
        ctx.fillStyle = 'rgba(0,0,0,.22)'; for (let y = oy + 6; y < oy + sh; y += 11) ctx.fillRect(ox, y, ow, 2);
        ctx.fillStyle = 'rgba(255,255,255,.18)'; for (let y = oy + 8; y < oy + sh; y += 11) ctx.fillRect(ox, y, ow, 1);
        ctx.fillStyle = team; ctx.fillRect(ox, oy + sh * .55, ow, Math.min(28, sh * .12));
        if (mode === 'shut') return;
      }
      // interior iluminado: pared del fondo con los colores del equipo, techo claro, suelo pulido
      const iy = mode === 'half' ? oy + oh * .48 : oy, ih = oy + oh - iy;
      const back = ctx.createLinearGradient(0, iy, 0, iy + ih);
      back.addColorStop(0, '#d8d9d6'); back.addColorStop(.62, '#b9bcbf'); back.addColorStop(1, '#6d7176');
      ctx.fillStyle = back; ctx.fillRect(ox, iy, ow, ih);
      ctx.fillStyle = team; ctx.fillRect(ox + ow * .12, iy + ih * .18, ow * .76, ih * .26);
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(ox + ow * .2, iy + ih * .25, ow * .3, ih * .05);
      // luminarias del techo
      ctx.fillStyle = '#fffdf4'; for (let k2 = 0; k2 < 3; k2++) ctx.fillRect(ox + 30 + k2 * (ow - 60) / 2 - 30, iy + 6, 60, 6);
      // carros de herramientas, ruedas, mono-pantallas
      for (let k2 = 0; k2 < 5; k2++) { ctx.fillStyle = ['#d7263d', '#2b2f36', '#e8e8ea'][k2 % 3]; ctx.fillRect(ox + 14 + k2 * 92, iy + ih * .58, 46, ih * .2); }
      ctx.fillStyle = '#16181c';
      for (let k2 = 0; k2 < 4; k2++) { ctx.beginPath(); ctx.arc(ox + 60 + k2 * 40, iy + ih - 34, 26, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#3c4047'; ctx.fillRect(ox, iy + ih - 12, ow, 12);
      // reflejo de suelo
      const fl = ctx.createLinearGradient(0, iy + ih * .82, 0, iy + ih); fl.addColorStop(0, 'rgba(255,255,255,0)'); fl.addColorStop(1, 'rgba(255,255,255,.12)');
      ctx.fillStyle = fl; ctx.fillRect(ox, iy + ih * .82, ow, ih * .18);
      // emisivo: interior encendido
      ectx.fillStyle = night ? 'rgb(235,228,210)' : 'rgb(70,68,62)'; ectx.fillRect(ox, iy, ow, ih);
      ectx.fillStyle = 'rgb(255,250,235)'; for (let k2 = 0; k2 < 3; k2++) ectx.fillRect(ox + 30 + k2 * (ow - 60) / 2 - 30, iy + 6, 60, 6);
      ectx.fillStyle = 'rgba(0,0,0,.55)'; ectx.fillRect(ox, iy + ih * .55, ow, ih * .45);
    };
    garage(0, 'open', 0); garage(512, 'open', 3); garage(1024, 'shut', 5); garage(1536, 'half', 1);
    // ---- cristal de hospitality (y 512..768): montantes, forjado intermedio, reflejo del cielo
    {
      const y0 = Y(.5), y1 = Y(.25), h = y1 - y0;
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, '#9fb3c4'); g.addColorStop(.45, '#5d7387'); g.addColorStop(1, '#27333f');
      ctx.fillStyle = g; ctx.fillRect(0, y0, W, h);
      // interiores tenues y estores
      for (let x = 0; x < W; x += 64) {
        if (r() < .35) { ctx.fillStyle = 'rgba(230,232,228,.35)'; ctx.fillRect(x + 4, y0 + 6, 56, h * (.25 + r() * .35)); }
        if (r() < .3) { ctx.fillStyle = 'rgba(20,24,30,.35)'; ctx.fillRect(x + 4, y0 + h * .5, 56, h * .45); }
      }
      // reflejo diagonal
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      for (let x = -200; x < W; x += 340) { ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x + 90, y0); ctx.lineTo(x + 150, y0); ctx.lineTo(x + 60, y1); ctx.fill(); }
      ctx.fillStyle = '#c9cdd2'; for (let x = 0; x < W; x += 64) ctx.fillRect(x, y0, 4, h);
      ctx.fillStyle = '#d8dbdf'; ctx.fillRect(0, y0 + h * .46, W, 8); ctx.fillRect(0, y0, W, 6); ctx.fillRect(0, y1 - 6, W, 6);
      // emisivo de noche: oficinas con luz
      for (let x = 0; x < W; x += 64) {
        const on = night ? r() < .75 : r() < .1;
        if (!on) continue;
        const v = 140 + r() * 90; ectx.fillStyle = `rgb(${v | 0},${(v * .95) | 0},${(v * .82) | 0})`;
        ectx.fillRect(x + 5, y0 + 8, 54, h * .44 - 10); if (r() < .7) ectx.fillRect(x + 5, y0 + h * .5 + 4, 54, h * .44 - 8);
      }
    }
    // ---- remate (y 768..896): panel blanco con juntas y banda de marca
    {
      const y0 = Y(.25), y1 = Y(.125), h = y1 - y0;
      ctx.fillStyle = '#eceef0'; ctx.fillRect(0, y0, W, h);
      ctx.fillStyle = 'rgba(0,0,0,.12)'; for (let x = 0; x < W; x += 256) ctx.fillRect(x, y0, 2, h);
      ctx.fillStyle = '#202327'; ctx.fillRect(0, y0 + h * .62, W, h * .3);
      ctx.fillStyle = '#E85B32'; ctx.fillRect(0, y0 + h * .58, W, 5);
      ctx.fillStyle = '#F3F2EE'; ctx.font = '800 64px "Barlow Condensed", "Titillium Web", Arial, sans-serif'; ctx.textBaseline = 'middle';
      for (let x = 60; x < W; x += 1024) ctx.fillText('FORMULA ULTIMATE · PADDOCK', x, y0 + h * .78);
      if (night) { ectx.fillStyle = 'rgb(120,118,112)'; ectx.fillRect(0, y0 + h * .62, W, h * .3); }
    }
    // ---- panel gris (y 896..1024, u 0..0.5)
    {
      const y0 = Y(.125);
      ctx.fillStyle = '#b8bcc1'; ctx.fillRect(0, y0, 1024, 128);
      ctx.fillStyle = 'rgba(0,0,0,.14)'; for (let x = 0; x < 1024; x += 128) ctx.fillRect(x, y0, 2, 128); ctx.fillRect(0, y0 + 63, 1024, 2);
      // pantallas del muro de boxes
      ctx.fillStyle = '#1b1e23'; ctx.fillRect(1024, y0, 512, 128);
      for (let k = 0; k < 4; k++) { ctx.fillStyle = '#0d2a46'; ctx.fillRect(1032 + k * 126, y0 + 12, 116, 70); ctx.fillStyle = '#E85B32'; ctx.fillRect(1032 + k * 126, y0 + 86, 116, 6); }
      ectx.fillStyle = 'rgb(60,110,160)'; for (let k = 0; k < 4; k++) ectx.fillRect(1032 + k * 126, y0 + 12, 116, 70);
      // lamas
      ctx.fillStyle = '#7d838b'; ctx.fillRect(1536, y0, 512, 128);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; for (let y = y0 + 4; y < y0 + 128; y += 9) ctx.fillRect(1536, y, 512, 3);
    }
    const map = tex(c, { wrap: true });
    const emissive = tex(ec, { wrap: true });
    return { map, emissive };
  });
}

// Hilera de bosque (borde de masa forestal lejana) con alfa: copas irregulares, base oscura.
export function forestBandTexture(kind = 'caduco') {
  return cached('band' + kind, () => {
    const W = 1024, H = 256, r = rng(kind.length * 13 + 401);
    const [c, ctx] = makeCanvas(W, H);
    ctx.clearRect(0, 0, W, H);
    const conifer = kind === 'conifera';
    const palm = kind === 'palmera';
    const tint = kind === 'eucalipto' ? [96, 108, 78] : kind === 'tropical' ? [44, 78, 40] : conifer ? [36, 60, 42] : kind === 'mixto' ? [46, 70, 42] : [56, 80, 42];
    for (let pass = 0; pass < 3; pass++) {
      const shade = [.62, .82, 1][pass];
      for (let x = -30; x < W + 30; x += conifer ? 7 + r() * 5 : 12 + r() * 10) {
        const hh = H * (.42 + r() * .45) * (1 - pass * .12);
        const v = shade * (.78 + r() * .35);
        if (palm) {
          if (r() < .7) continue;
          ctx.strokeStyle = `rgb(${110 * v | 0},${94 * v | 0},${74 * v | 0})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + 4, H - hh); ctx.stroke();
          ctx.fillStyle = `rgb(${74 * v | 0},${104 * v | 0},${48 * v | 0})`;
          for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28; ctx.beginPath(); ctx.ellipse(x + 4 + Math.cos(a) * 14, H - hh + Math.sin(a) * 5 + 4, 16, 4, a, 0, 7); ctx.fill(); }
          continue;
        }
        if (conifer) {
          for (let k = 0; k < 4; k++) {
            const y = H - hh + k * hh * .22, w = 6 + k * 5 + r() * 4;
            ctx.fillStyle = `rgb(${tint[0] * v * (1 - k * .06) | 0},${tint[1] * v * (1 - k * .06) | 0},${tint[2] * v | 0})`;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + hh * .34); ctx.lineTo(x - w, y + hh * .34); ctx.fill();
          }
          ctx.fillRect(x - 3, H - hh * .3, 6, hh * .3);
        } else {
          for (let k = 0; k < 9; k++) {
            const lit = .8 + (k < 4 ? .25 : 0) + (r() - .5) * .2;
            ctx.fillStyle = `rgb(${tint[0] * v * lit | 0},${tint[1] * v * lit | 0},${tint[2] * v * lit | 0})`;
            ctx.beginPath(); ctx.arc(x + (r() - .5) * 28, H - hh + 14 + k * hh * .1 + r() * 10, 9 + r() * 13, 0, 7); ctx.fill();
          }
          ctx.fillRect(x - 12, H - hh + 30, 24, hh);
        }
      }
    }
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.55, 'rgba(0,0,0,.12)'); g.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    const t = alphaTex(c, { wrapS: true });
    t.wrapS = THREE.RepeatWrapping;
    return t;
  });
}
