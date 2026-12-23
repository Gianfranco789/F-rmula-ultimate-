// [envLab] Landmarks y geometría del terreno.
//  · Terreno (todos los circuitos): parche del sombreado del suelo (sin geometría nueva): micro-relieve por
//    perturbación de normales cerca de la cámara y tierra/roca expuesta en taludes según la pendiente real.
//  · Spa (y circuitos con colina ≥ 1.2): relieve regional que sigue la cota REAL del trazado (valles y lomas de
//    las Ardenas) en lugar de fundirse con la cota media; solo fuera del pasillo de la pista y lejos de edificios,
//    gradas y boxes. Los árboles (tarjetas, sombras de contacto y árboles 3D) se recolocan sobre el nuevo suelo.
//  · Monza: el peralte histórico (Curva Sopraelevata) como estructura de hormigón con pilares, vigas, murete y
//    guardarraíl, colocado automáticamente en una zona libre del parque FUERA del trazado real (comprobado contra
//    muros, ocupación y agua); los árboles dentro de su huella se ocultan mientras está activo.
// El trazado del juego no se modifica en ningún caso.
import * as THREE from 'three';
import { addPatch, rand, sstep, clamp, vnoise, canvasTex, LabGeo, CAM_DECL, labU } from './common.js';

export async function create(ctx) {
  const { track, lab, root, def } = ctx;
  const group = new THREE.Group(); group.name = 'envLab_land'; group.visible = false; root.add(group);
  const notes = [];
  const undo = [];

  // ------------------------------------------------------------------ terreno: sombreado
  const U = { uLabTerr: { value: 0 }, uLabCam: labU.uLabCam };
  const soil = lab.suelo === 'desierto' || lab.suelo === 'dunas' ? 'vec3(.62,.52,.38)' : 'vec3(.36,.29,.21)';
  const terrMats = ['pista_ground', 'pista_grass'].map(n => track.group.getObjectByName(n)?.material).filter(Boolean);
  for (const m of terrMats) addPatch(m, 'terr', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uLabTerr;${CAM_DECL}
      float labH(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(fract(sin(dot(i,vec2(127.1,311.7)))*43758.5),fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5),f.x),mix(fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5),fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5),f.x),f.y); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uLabTerr > 0.) {
          // pendiente real de la malla (normal de mundo) → taludes de tierra / roca
          vec3 nW = inverseTransformDirection(normal, viewMatrix);
          float slope = 1. - nW.y;
          float br = labH(vWP.xz * .11) * .6 + labH(vWP.xz * .37) * .4;
          float expo = smoothstep(.13, .3, slope + (br - .5) * .14) * uLabTerr;
          diffuseColor.rgb = mix(diffuseColor.rgb, ${soil} * (.75 + br * .5), expo * .85);
          // micro-relieve (solo cerca: se desvanece con la distancia → sin aliasing lejano)
          float dc = length(vWP - uLabCam);
          float k = uLabTerr * (1. - smoothstep(60., 220., dc));
          if (k > 0.) {
            vec2 p = vWP.xz; float e = .35;
            float h0 = labH(p * .55) + labH(p * 1.9) * .35;
            float hx = labH((p + vec2(e, 0.)) * .55) + labH((p + vec2(e, 0.)) * 1.9) * .35;
            float hz = labH((p + vec2(0., e)) * .55) + labH((p + vec2(0., e)) * 1.9) * .35;
            vec3 dW = vec3(h0 - hx, 0., h0 - hz) * 1.6 * k;
            normal = normalize(normal + (viewMatrix * vec4(dW, 0.)).xyz);
            diffuseColor.rgb *= 1. - (h0 - .6) * .16 * k;
          }
        }`);
  });
  undo.push(() => { U.uLabTerr.value = 0; });

  // ------------------------------------------------------------------ utilidades compartidas con vegetación
  const cards = []; track.group.traverse(o => { if (o.isInstancedMesh && o.name === 'pista_arboles') cards.push(o); });
  const blobs = track.group.getObjectByName('pista_sombras_arboles');
  const m4 = new THREE.Matrix4(), p3 = new THREE.Vector3(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3();
  // guarda el original una vez por malla instanciada (para restaurar al desactivar)
  const orig = (im) => im.userData.labOrig ||= im.instanceMatrix.array.slice();
  const restoreInst = (im) => { if (im.userData.labOrig) { im.instanceMatrix.array.set(im.userData.labOrig); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); } };
  // recoloca/oculta instancias: fn(x, y, z) → null (ocultar) | nueva y
  const editInst = (im, fn) => {
    const o = orig(im), a = im.instanceMatrix.array;
    for (let k = 0; k < im.count; k++) {
      m4.fromArray(o, k * 16); m4.decompose(p3, q4, s3);
      const ny = fn(p3.x, p3.y, p3.z);
      if (ny === null) s3.set(0, 0, 0); else p3.y = ny;
      m4.compose(p3, q4, s3); m4.toArray(a, k * 16);
    }
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
  };

  // ------------------------------------------------------------------ relieve regional (Spa y similares)
  let relief = null;
  const colina = lab.colina ?? .6;
  if (!track.urbano && colina >= 1.2) relief = buildRelief(ctx);
  if (relief) notes.push(`relieve regional ±${relief.amp.toFixed(0)} m`);

  // ------------------------------------------------------------------ Monza: peralte histórico
  let banking = null;
  if (def.id === 'monza') {
    banking = buildBanking(ctx, group, relief);
    notes.push(banking ? `peralte ${banking.len.toFixed(0)} m a ${banking.minD.toFixed(0)} m del muro` : 'peralte: sin zona libre');
  }

  // ------------------------------------------------------------------ aplicar / deshacer sobre árboles
  const applyTrees = (active) => {
    if (!active || (!relief && !banking)) { for (const im of cards) restoreInst(im); if (blobs) restoreInst(blobs); }
    else {
      const fn = (x, y, z) => {
        if (banking && banking.inside(x, z)) return null;
        return relief ? y + relief.delta(x, z) : y;
      };
      for (const im of cards) editInst(im, fn);
      if (blobs) editInst(blobs, fn);
    }
    ctx.groundDelta = active && relief ? relief.delta : null;
    ctx.handles?.veg?.refresh?.();
  };

  const groundMesh = track.group.getObjectByName('pista_ground');
  return {
    note: notes.join(' · ') || 'detalle de terreno',
    enable() {
      U.uLabTerr.value = 1; group.visible = true;
      if (relief) relief.apply(groundMesh, true);
      applyTrees(true);
    },
    disable() {
      U.uLabTerr.value = 0; group.visible = false;
      if (relief) relief.apply(groundMesh, false);
      applyTrees(false);
    },
    dispose() { for (const f of undo) f(); group.removeFromParent(); },
    info: () => ({ relief: relief ? { amp: +relief.amp.toFixed(1), moved: relief.moved } : null, banking: banking ? { focus: banking.focus, len: Math.round(banking.len), minWallGap: +banking.minD.toFixed(1), tris: banking.tris, calls: banking.calls } : null })
  };
}

// ====================================================================================== relieve regional
function buildRelief(ctx) {
  const { track, lab } = ctx;
  const mesh = track.group.getObjectByName('pista_ground');
  if (!mesh) return null;
  const pos = mesh.geometry.attributes.position;
  const base = pos.array.slice();
  const N = track.N, pts = track.pts;
  const wallMax = (i) => Math.max(track.wallL[i], track.wallR[i]);
  // cota de tendencia: media ponderada (1/d²) de la cota real de la pista en 900 m (rejilla gruesa de 60 m)
  const step = 6;
  const trend = (x, z) => {
    let sw = 0, sy = 0;
    for (let i = 0; i < N; i += step) { const dx = pts[i].x - x, dz = pts[i].z - z, d2 = dx * dx + dz * dz; if (d2 > 810000) continue; const w = 1 / (d2 + 3600); sw += w; sy += w * pts[i].y; }
    return sw ? sy / sw : lab.ymean;
  };
  const occ = lab.occ;
  const occW = (x, z) => { let w = 1; for (const o of occ) { const d = Math.hypot(o.x - x, o.z - z) - o.r; if (d < 60) w = Math.min(w, sstep(15, 60, d)); } return w; };
  const amp = 16 * (lab.colina ?? 1);
  const ridge = (x, z) => {
    const a = vnoise(x * .0035 + 11, z * .0035 - 4), b = vnoise(x * .009 - 3, z * .009 + 7);
    return ((1 - Math.abs(a * 2 - 1)) * .7 + b * .3 - .5) * 2;
  };
  const dArr = new Float32Array(pos.count);
  let moved = 0;
  for (let v = 0; v < pos.count; v++) {
    const x = base[v * 3], y = base[v * 3 + 1], z = base[v * 3 + 2];
    const nn = track.nearest(x, z, 8);
    const d = nn.i >= 0 ? nn.d : 400;
    if (d > 900) continue;
    const j = nn.i >= 0 ? nn.i : 0;
    const wm = wallMax(j);
    const w = sstep(wm + 35, wm + 140, d) * (1 - sstep(650, 900, d)) * occW(x, z);
    if (w <= 0) continue;
    const yb = pts[j].y + (lab.ymean - pts[j].y) * sstep(80, 500, d);
    const dy = w * ((trend(x, z) - yb) * .85 + ridge(x, z) * amp);
    // nunca por debajo del agua definida ni por encima de la pista vista desde ella (la loma crece con la distancia)
    const lim = (d - wm) * .45;
    dArr[v] = clamp(dy, -lim, lim);
    if (Math.abs(dArr[v]) > .05) moved++;
  }
  // función de desplazamiento interpolada sobre la rejilla del terreno (misma topología que heightAt)
  const geoXs = [], geoZs = [];
  // la rejilla es (GR+1)² con x variando primero: deducir GR
  const GR = Math.round(Math.sqrt(pos.count)) - 1;
  for (let k = 0; k <= GR; k++) { geoXs.push(base[k * 3]); geoZs.push(base[k * (GR + 1) * 3 + 2]); }
  const findK = (arr, v) => { let lo = 0, hi = GR; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; };
  const delta = (x, z) => {
    if (x <= geoXs[0] || x >= geoXs[GR] || z <= geoZs[0] || z >= geoZs[GR]) return 0;
    const kx = findK(geoXs, x), kz = findK(geoZs, z);
    const fx = (x - geoXs[kx]) / (geoXs[kx + 1] - geoXs[kx]), fz = (z - geoZs[kz]) / (geoZs[kz + 1] - geoZs[kz]);
    const v = kz * (GR + 1) + kx;
    return (dArr[v] * (1 - fx) + dArr[v + 1] * fx) * (1 - fz) + (dArr[v + GR + 1] * (1 - fx) + dArr[v + GR + 2] * fx) * fz;
  };
  return {
    amp, moved, delta,
    apply(m, on) {
      const a = m.geometry.attributes.position;
      for (let v = 0; v < a.count; v++) a.array[v * 3 + 1] = base[v * 3 + 1] + (on ? dArr[v] : 0);
      a.needsUpdate = true;
      m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
    }
  };
}

// ====================================================================================== peralte de Monza
function slabTex() {
  return canvasTex('lab_bankslab', 512, 512, (g, w) => {
    const r = rand(8);
    g.fillStyle = '#9b988f'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 2600; i++) { const v = 120 + r() * 60; g.fillStyle = `rgba(${v},${v * .98},${v * .93},.18)`; g.fillRect(r() * w, r() * w, 2 + r() * 6, 2 + r() * 6); }
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(40,38,30,${.05 + r() * .08})`; const x = r() * w; g.fillRect(x, 0, 3 + r() * 14, w); }
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(70,84,44,${.08 + r() * .12})`; g.beginPath(); g.ellipse(r() * w, r() * w, 20 + r() * 50, 10 + r() * 30, r() * 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(30,28,24,.55)'; g.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) { let x = r() * w, y = r() * w; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - .5) * 50; y += (r() - .5) * 50; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(52,58,36,.9)'; g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, w);
    g.fillStyle = 'rgba(25,24,20,.6)'; g.fillRect(0, 7, w, 2); g.fillRect(7, 0, 2, w);
  });
}
function concreteTex() {
  return canvasTex('lab_concrete', 256, 256, (g, w) => {
    const r = rand(21);
    g.fillStyle = '#a3a098'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 1800; i++) { const v = 130 + r() * 50; g.fillStyle = `rgba(${v},${v * .98},${v * .94},.2)`; g.fillRect(r() * w, r() * w, 1 + r() * 4, 1 + r() * 4); }
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(45,42,36,${.04 + r() * .06})`; g.fillRect(r() * w, 0, 2 + r() * 8, w); }
  });
}

function buildBanking(ctx, group, relief) {
  const { track, lab } = ctx;
  const Wb = 15, H = 8.5;
  const wallMax = (i) => Math.max(track.wallL[i], track.wallR[i]);
  const hAt = (x, z) => track.heightAt(x, z) + (relief ? relief.delta(x, z) : 0);
  const cards = []; track.group.traverse(o => { if (o.isInstancedMesh && o.name === 'pista_arboles') cards.push(o); });
  // árboles existentes (para puntuar zonas con menos tala)
  const trees = []; const m4 = new THREE.Matrix4();
  for (const im of cards) { const a = im.userData.labOrig || im.instanceMatrix.array; for (let k = 0; k < im.count; k++) { m4.fromArray(a, k * 16); trees.push([m4.elements[12], m4.elements[14]]); } }
  const treeGrid = new Map(); const TG = 40;
  for (const [x, z] of trees) { const k = Math.floor(x / TG) + ',' + Math.floor(z / TG); treeGrid.set(k, (treeGrid.get(k) || 0) + 1); }
  // trazado del peralte: recta → arco → recta (centro c, radio R, orientación a0)
  const make = (cx, cz, R, a0) => {
    const arc = 150 * Math.PI / 180, straight = 110, out = [];
    const ta = a0 - arc / 2, tb = a0 + arc / 2;
    const P = (t) => [cx + Math.cos(t) * R, cz + Math.sin(t) * R];
    const T = (t) => [-Math.sin(t), Math.cos(t)];
    const [ax, az] = P(ta), [tax, taz] = T(ta), [bx, bz] = P(tb), [tbx, tbz] = T(tb);
    const step = 5;
    for (let s = straight; s > 0; s -= step) out.push({ x: ax - tax * s, z: az - taz * s, tx: tax, tz: taz, b: 0 });
    const nA = Math.ceil(arc * R / step);
    for (let k = 0; k <= nA; k++) { const t = ta + arc * k / nA; const [x, z] = P(t), [tx, tz] = T(t); out.push({ x, z, tx, tz, b: 1 }); }
    for (let s = step; s <= straight; s += step) out.push({ x: bx + tbx * s, z: bz + tbz * s, tx: tbx, tz: tbz, b: 0 });
    // peralte suavizado en las transiciones
    let acc = 0; out.forEach((f, i) => { if (i) acc += Math.hypot(f.x - out[i - 1].x, f.z - out[i - 1].z); f.s = acc; });
    const L = acc, s0 = straight, s1 = L - straight;
    for (const f of out) { f.b = sstep(s0 - 40, s0 + 80, f.s) * (1 - sstep(s1 - 80, s1 + 40, f.s)); f.lx = -f.tz; f.lz = f.tx; } // lat > 0: hacia el centro del arco (borde bajo); lat < 0: exterior (borde alto)
    return { frames: out, L };
  };
  // ¿el peralte (con márgenes) está libre? devuelve la distancia mínima al muro o -1
  const test = (frames) => {
    let minD = 1e9, nTrees = 0, near = 0, dIn = 0, dOut = 0;
    for (let k = 0; k < frames.length; k += 3) {
      const f = frames[k];
      for (const lat of [Wb / 2 + 5, 0, -Wb / 2 - 3]) {
        const x = f.x + f.lx * lat, z = f.z + f.lz * lat;
        const lr = track.landRect; if (x < lr.x0 + 50 || x > lr.x1 - 50 || z < lr.z0 + 50 || z > lr.z1 - 50) return null;
        if (lab.inWater(x, z, 15) || !lab.freeAt(x, z, 10)) return null;
        const nn = track.nearest(x, z, 4);
        if (nn.i >= 0) { const g = nn.d - wallMax(nn.i); if (g < 28) return null; minD = Math.min(minD, g); if (g < 120) near++; if (lat > 0) dIn += Math.min(g, 300); else if (lat < 0) dOut += Math.min(g, 300); } else if (lat > 0) dIn += 300; else if (lat < 0) dOut += 300;
      }
      nTrees += treeGrid.get(Math.floor(f.x / TG) + ',' + Math.floor(f.z / TG)) || 0;
    }
    return { minD, nTrees, near, inner: dIn < dOut };
  };
  const bx = track.box, r = rand(77);
  let best = null;
  for (const R of [300, 240, 190]) {
    for (let gx = bx.min.x - 250; gx <= bx.max.x + 250; gx += 70) for (let gz = bx.min.z - 250; gz <= bx.max.z + 250; gz += 70) {
      for (let a = 0; a < 8; a++) {
        const a0 = a / 8 * Math.PI * 2 + r() * .2;
        const c = make(gx, gz, R, a0);
        const t = test(c.frames);
        if (!t) continue;
        // preferencia: la cara cóncava (losa inclinada visible) mirando a la pista
        const score = t.near * 3 - t.minD * .6 - t.nTrees * .05 + R * .02 + (t.inner ? 40 : 0);
        if (!best || score > best.score) best = { score, ...c, ...t, R };
      }
    }
    if (best && best.near > 10) break;
  }
  if (!best) return null;
  const F = best.frames;
  // base de cada sección: el terreno nunca asoma por encima de la losa
  for (const f of F) {
    let y = -1e9;
    for (let lat = -Wb / 2 - 1; lat <= Wb / 2 + 5; lat += 2) y = Math.max(y, hAt(f.x + f.lx * lat, f.z + f.lz * lat));
    f.y = y + .12;
  }
  for (let it = 0; it < 4; it++) for (let k = 1; k < F.length - 1; k++) F[k].y = Math.max(F[k].y, (F[k - 1].y + F[k].y * 2 + F[k + 1].y) / 4);
  const prof = (f) => { const o = []; for (let k = 0; k <= 12; k++) { const u = k / 12; o.push([Wb / 2 - u * Wb, H * f.b * Math.pow(u, 2.05)]); } return o; };
  const at = (f, lat, dy) => [f.x + f.lx * lat, f.y + dy, f.z + f.lz * lat];

  // superficie (losas): UV métricas a lo largo y a través
  const slab = new LabGeo(), conc = new LabGeo(), rail = new LabGeo();
  const sweep = (G, profFn, { su = 5, sv = 5, col } = {}) => {
    let prev = null;
    for (const f of F) {
      const pr = profFn(f); let acc = 0, pp = null; const row = [];
      pr.forEach(([lat, dy], k) => {
        const p = at(f, lat, dy); if (pp) acc += Math.hypot(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]); pp = p;
        const c = col ? col(f, k, pr.length, p) : [1, 1, 1];
        row.push(G.v(p[0], p[1], p[2], 0, 1, 0, acc / su, f.s / sv, c[0], c[1], c[2]));
      });
      if (prev) for (let k = 0; k < row.length - 1; k++) G.quad(prev[k], row[k], row[k + 1], prev[k + 1]);
      prev = row;
    }
  };
  sweep(slab, prof, {
    col: (f, k, n, p) => {
      const u = k / (n - 1), nn = vnoise(p[0] * .02, p[2] * .02);
      const moss = sstep(.55, 1, u) * .4 + sstep(.6, .75, nn) * .3;
      let c = [1 - moss * .38, 1 - moss * .3, 1 - moss * .52].map(v => v * (.85 + nn * .25));
      if (u > .15 && u < .35) c = c.map(v => v * .82);
      return c;
    }
  });
  // losa vista por debajo (canto de 0.55 m) en la mitad alta
  sweep(conc, (f) => prof(f).map(([l, y]) => [l, y - .55]).filter((p, i) => i >= 4).reverse(), { su: 3, sv: 3 });
  // murete superior
  sweep(conc, (f) => { const y = H * f.b; return [[-Wb / 2, y], [-Wb / 2 - .05, y + .85], [-Wb / 2 - .45, y + .85], [-Wb / 2 - .5, Math.min(y - .6, -.2)]]; }, { su: 2, sv: 2 });
  // arcén interior de asfalto viejo que baja al terreno (sin escalón flotante)
  {
    let prev = null;
    for (const f of F) {
      const a = at(f, Wb / 2, 0), [bx2, , bz2] = at(f, Wb / 2 + 5, 0), by = hAt(bx2, bz2) + .03;
      const row = [conc.v(a[0], a[1] - .02, a[2], 0, 1, 0, 0, f.s / 3, .55, .55, .55), conc.v(bx2, Math.min(by, a[1] - .02), bz2, 0, 1, 0, 1.6, f.s / 3, .5, .5, .5)];
      if (prev) conc.quad(prev[0], row[0], row[1], prev[1]);
      prev = row;
    }
  }
  // pilares y vigas hasta el terreno real
  for (const f of F) {
    if (f.b < .2 || Math.round(f.s / 5) % 2) continue;
    const yaw = Math.atan2(f.tx, f.tz);
    for (const u of [.55, .78, 1]) {
      const lat = Wb / 2 - u * Wb, top = H * f.b * Math.pow(u, 2.05) - .55;
      if (top < 1.2) continue;
      const [x, , z] = at(f, lat, 0), g = hAt(x, z) - .3, yTop = f.y + top;
      if (yTop - g < .5) continue;
      conc.box(x, g, z, .55, yTop - g, .55, yaw, [.92, .92, .9], 2);
    }
    for (let k = 0; k < 5; k++) {
      const u0 = .55 + k * .09, u1 = u0 + .09;
      const [x0, , z0] = at(f, Wb / 2 - u0 * Wb, 0), [x1, , z1] = at(f, Wb / 2 - u1 * Wb, 0);
      const y0 = f.y + H * f.b * Math.pow(u0, 2.05) - .85, y1 = f.y + H * f.b * Math.pow(u1, 2.05) - .85;
      const len = Math.hypot(x1 - x0, z1 - z0, y1 - y0);
      // viga corta horizontal centrada (aprox. del perfil por tramos)
      conc.box((x0 + x1) / 2, (y0 + y1) / 2 - .2, (z0 + z1) / 2, .45, .45, len, Math.atan2(x1 - x0, z1 - z0), [.85, .85, .83], 2);
    }
  }
  // cierres en los extremos (hasta el suelo)
  for (const f of [F[0], F[F.length - 1]]) {
    const [x, , z] = at(f, 0, 0), g = hAt(x, z) - .5;
    if (f.y - g > .2) conc.box(x, g, z, Wb + 1, f.y - g, .4, Math.atan2(f.tx, f.tz) + Math.PI / 2, [.8, .8, .78], 2);
  }
  // guardarraíl de doble onda (postes + banda)
  for (const f of F) {
    if (Math.round(f.s / 5) % 3 === 0) { const [x, y, z] = at(f, -Wb / 2 - .25, H * f.b + .85); rail.box(x, y, z, .12, .95, .12, Math.atan2(f.tx, f.tz), [.8, .74, .68]); }
  }
  {
    let prev = null;
    for (const f of F) { const y = H * f.b + .85; const a = at(f, -Wb / 2 - .1, y + .55), b = at(f, -Wb / 2 - .1, y + .95); const row = [rail.v(...a, -f.lx, 0, -f.lz, 0, 0), rail.v(...b, -f.lx, 0, -f.lz, 0, 1)]; if (prev) { rail.quad(prev[0], row[0], row[1], prev[1]); } prev = row; }
  }
  const sm = new THREE.MeshLambertMaterial({ map: slabTex(), color: new THREE.Color(.92, .92, .9), vertexColors: true, side: THREE.DoubleSide });
  // la losa vista y los pilares quedan casi siempre a la sombra del propio peralte: ligera emisión de rebote
  const cm = new THREE.MeshLambertMaterial({ map: concreteTex(), color: new THREE.Color(.95, .95, .93), vertexColors: true, side: THREE.DoubleSide, emissive: new THREE.Color(.16, .16, .15), emissiveMap: concreteTex() });
  const rm = new THREE.MeshLambertMaterial({ color: '#7d6a5a', vertexColors: true, side: THREE.DoubleSide });
  const meshes = [];
  for (const [G, m] of [[slab, sm], [conc, cm], [rail, rm]]) {
    const g = G.build(); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'labBanking'; meshes.push(mesh); group.add(mesh);
  }
  // huella para ocultar árboles (franja de Wb + márgenes a lo largo del trazado)
  const fp = F.map(f => [f.x, f.z, f.lx, f.lz]);
  const inside = (x, z) => {
    for (let k = 0; k < fp.length; k += 2) {
      const [fx, fz, lx, lz] = fp[k]; const dx = x - fx, dz = z - fz;
      if (dx * dx + dz * dz > 1600) continue;
      const lat = dx * lx + dz * lz; if (lat > -Wb / 2 - 14 && lat < Wb / 2 + 22) return true;
    }
    return false;
  };
  const tris = meshes.reduce((a, m) => a + m.geometry.index.count / 3, 0);
  const fm = F[Math.floor(F.length / 2)];
  return { len: best.L, minD: best.minD, inside, tris, calls: meshes.length, focus: [fm.x, fm.y + H * .6, fm.z] };
}
