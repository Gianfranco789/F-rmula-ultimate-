// Arquitectura de circuito: gradas (escalonado de hormigón, asientos instanciados, pasillos, cubierta con cerchas),
// edificio de boxes (garajes con interior, muro cortina, forjados, marquesina), torres de iluminación y conos de luz.
import * as THREE from 'three';
import { rand, clamp, canvasTex, merge, beam, box, paint, ctx, shared, pbr, withRepeat } from './core.js';

const V3 = THREE.Vector3;

// ---------------------------------------------------------------- materiales de superficie
// UV métricas en cajas: cada cara toma las dos coordenadas de su plano (m / escala)
export function metricUV(g, scale = 2) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ay >= ax && ay >= az) uv.setXY(i, x / scale, z / scale);
    else if (ax >= az) uv.setXY(i, z / scale, y / scale);
    else uv.setXY(i, x / scale, y / scale);
  }
  return g;
}
const matCache = new Map();
function cached(key, fn) { if (!matCache.has(key)) { const m = fn(); m.userData.cachedMat = true; matCache.set(key, m); } return matCache.get(key); }
export function concrete(tone = 1, key = '') {
  const s = withRepeat(pbr('concrete_floor_worn_001'), 1, 1);
  // la foto CC0 es oscura (albedo lineal medio ≈ 0.09); hormigón de obra real ≈ 0.3
  const k = tone * 3.2;
  return new THREE.MeshStandardMaterial({ ...s, color: new THREE.Color(k, k * .99, k * .97), roughness: 1, metalness: 0 });
}
// chapa grecada (cubiertas): normal procedural
export function corrugatedNormal() {
  return canvasTex('corrug', 128, 16, (g, w, h) => {
    const id = g.createImageData(w, h);
    for (let x = 0; x < w; x++) {
      const a = x / w * Math.PI * 2 * 4, nx = Math.cos(a) * .55;
      const v = new V3(nx, 0, 1).normalize();
      for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; id.data[i] = (v.x * .5 + .5) * 255; id.data[i + 1] = 128; id.data[i + 2] = (v.z * .5 + .5) * 255; id.data[i + 3] = 255; }
    }
    g.putImageData(id, 0, 0);
  }, { srgb: false });
}
// panel metálico con juntas (fachadas): rugosidad y normal
export function panelTex() {
  const rough = canvasTex('panelR', 256, 256, (g, w) => {
    const r = rand(4); g.fillStyle = '#6e6e6e'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${r() < .5 ? 255 : 0},${r() < .5 ? 255 : 0},${r() < .5 ? 255 : 0},.05)`; g.fillRect(r() * w, r() * w, 1, 6 + r() * 30); }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, w);
  }, { srgb: false });
  const nrm = canvasTex('panelN', 256, 256, (g, w) => {
    g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, w, w);
    g.fillStyle = 'rgb(128,90,230)'; g.fillRect(0, 0, w, 3); g.fillStyle = 'rgb(90,128,230)'; g.fillRect(0, 0, 3, w);
  }, { srgb: false });
  return { rough, nrm };
}
export function steel(col = '#5d636b', rough = .5) { return new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: .75 }); }
export function paintedSteel(col = '#d9dcdf') { return new THREE.MeshStandardMaterial({ color: col, roughness: .42, metalness: .2 }); }
export function cladding(col = '#9aa1a8') {
  const t = panelTex(); const r = t.rough.clone(), n = t.nrm.clone(); shared(r); shared(n);
  r.repeat.set(1 / 3, 1 / 1.2); n.repeat.set(1 / 3, 1 / 1.2);
  return new THREE.MeshStandardMaterial({ color: col, roughness: 1, roughnessMap: r, normalMap: n, metalness: .85 });
}
export function glass(tint = '#2d3b46', em = null) {
  return new THREE.MeshPhysicalMaterial({
    color: tint, metalness: .05, roughness: .04, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: .03,
    emissive: em ? '#ffffff' : '#000000', emissiveMap: em || null, emissiveIntensity: em ? 1 : 0
  });
}

// ---------------------------------------------------------------- interiores iluminados (texturas)
export function officeInterior(seed = 1, warm = true) {
  return canvasTex('office' + seed + warm, 512, 256, (g, w, h) => {
    const r = rand(seed);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, warm ? '#fff1d6' : '#e9f2ff'); gr.addColorStop(.18, warm ? '#c9b89a' : '#b7c3d2'); gr.addColorStop(1, '#3d3a36');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // luminarias, tabiques, siluetas de mobiliario y personas
    for (let x = 10; x < w; x += 46) { g.fillStyle = warm ? '#fffaf0' : '#f6fbff'; g.fillRect(x, 6, 30, 5); }
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(40,36,32,.55)'; g.fillRect(r() * w, h * .2, 4 + r() * 6, h * .8); }
    for (let i = 0; i < 14; i++) { const x = r() * w; g.fillStyle = `rgba(30,30,34,${.4 + r() * .4})`; g.fillRect(x, h * .62, 24 + r() * 40, h * .38); }
    for (let i = 0; i < 9; i++) { const x = r() * w, y = h * (.45 + r() * .15); g.fillStyle = 'rgba(20,20,24,.75)'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.fillRect(x - 7, y + 6, 14, h - y); }
    g.fillStyle = 'rgba(0,0,0,.35)'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 3, h); // montantes interiores
  });
}
const TEAM = ['#20336b', '#8d1c24', '#1d5a45', '#c35a1c', '#3b2a62', '#c9ccd0', '#1a1c20', '#1b7c95', '#b9a682', '#6aa9cf'];
export function garageInterior(k) {
  return canvasTex('garage' + k, 512, 256, (g, w, h) => {
    const r = rand(k * 13 + 1), team = TEAM[k % TEAM.length];
    g.fillStyle = '#2e3136'; g.fillRect(0, 0, w, h);
    g.fillStyle = team; g.fillRect(0, h * .12, w, h * .5);
    const gr = g.createLinearGradient(0, h * .12, 0, h * .62); gr.addColorStop(0, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = gr; g.fillRect(0, h * .12, w, h * .5);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold 34px sans-serif'; g.fillText(['ORION', 'VELOCE', 'NORDIC', 'KAIZEN', 'AURUM'][k % 5], 30, h * .42);
    for (let x = 12; x < w; x += 64) { g.fillStyle = '#ffffff'; g.fillRect(x, 0, 44, 8); } // luminarias del techo
    for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(20,22,26,${.7 + r() * .3})`; g.fillRect(r() * w, h * .62, 30 + r() * 60, h * .38); } // carros de herramientas
    g.fillStyle = '#7c8086'; g.fillRect(0, h * .9, w, h * .1);
  });
}

// ---------------------------------------------------------------- grada
// Origen: borde frontal del podio en z = 0, centro en x; los asientos miran hacia −z (la pista).
export function grandstand({ length = 90, rows = 16, rowD = .85, rise = .42, podium = 2.6, roof = 'cantilever', palette = ['#5b6470', '#6b7480', '#4e5661'],
  pattern = 'mixed', seed = 1, roofCol = '#c9cdd2', steelCol = '#7d848c', quality = 'high', sign = 'FORMULA ULTIMATE', night = false } = {}) {
  const G = new THREE.Group(); G.name = 'grandstand';
  const r = rand(seed);
  const conc = concrete(.95);
  const depth = rows * rowD, topY = podium + rows * rise;
  // escalonado de hormigón
  const steps = [];
  for (let i = 0; i < rows; i++) {
    const y = podium + (i + 1) * rise, z = i * rowD + rowD / 2;
    steps.push(metricUV(box(length, rise + .35, rowD, 0, y - (rise + .35) / 2, z + .02), 2.5));
  }
  steps.push(metricUV(box(length, podium, 1.2, 0, podium / 2, -.4), 2.5));          // podio
  steps.push(metricUV(box(length, topY + .6, .35, 0, (topY + .6) / 2, depth + .2), 2.5)); // muro trasero
  for (const s of [-1, 1]) steps.push(metricUV(box(.35, topY + .6, depth + 1.6, s * (length / 2 + .17), (topY + .6) / 2, depth / 2 - .2), 2.5));
  const tiers = new THREE.Mesh(merge(steps), conc); tiers.castShadow = true; tiers.receiveShadow = true; G.add(tiers);
  // pintura de escalones de pasillo (borde amarillo) y barandillas
  const aisleEvery = 14, aisles = [];
  for (let x = -length / 2 + aisleEvery; x < length / 2 - 2; x += aisleEvery) aisles.push(x);
  const nos = [], rails = [];
  for (const ax of aisles) for (let i = 0; i < rows; i++) {
    const y = podium + (i + 1) * rise, z = i * rowD;
    nos.push(box(1.2, .03, .06, ax, y + .016, z + .04));
    if (i % 1 === 0) nos.push(box(1.2, .02, .38, ax, y - rise / 2 + .02, z + rowD * .5)); // contrahuella intermedia
    rails.push(beam(new V3(ax - .62, y + .9, z), new V3(ax - .62, y + .9 + rise, z + rowD), .045));
  }
  rails.push(beam(new V3(-length / 2, podium + 1.05, -.95), new V3(length / 2, podium + 1.05, -.95), .06));
  for (let x = -length / 2; x <= length / 2; x += 2.5) rails.push(beam(new V3(x, podium, -.95), new V3(x, podium + 1.05, -.95), .04));
  G.add(new THREE.Mesh(merge(nos), new THREE.MeshStandardMaterial({ color: '#c9a640', roughness: .7 })));
  const railM = new THREE.Mesh(merge(rails), steel('#a9b0b7', .35)); railM.castShadow = true; G.add(railM);
  // vidrio frontal del podio
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(length, 1), new THREE.MeshPhysicalMaterial({ color: '#9fb4c0', transparent: true, opacity: .22, roughness: .05, metalness: 0, envMapIntensity: 1.5 }));
  fg.position.set(0, podium + .5, -.97); fg.rotation.y = Math.PI; G.add(fg);
  // asientos instanciados (carcasa moldeada: asiento + respaldo inclinado)
  const seatGeo = (() => {
    const pan = box(.44, .05, .38, 0, .42, 0, 0, -.06), back = box(.44, .42, .05, 0, .66, .2, 0, -.18);
    const leg = box(.05, .4, .25, 0, .2, .05);
    return merge([pan, back, leg]);
  })();
  const pitch = .5, perRow = Math.floor((length - aisles.length * 1.3) / pitch);
  const total = perRow * rows;
  const seatMat = new THREE.MeshStandardMaterial({ roughness: .55, metalness: 0 });
  const seats = new THREE.InstancedMesh(seatGeo, seatMat, total);
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), hsl = {};
  const pal = palette.map(p => { const c = new THREE.Color(p); c.getHSL(hsl); return new THREE.Color().setHSL(hsl.h, hsl.s * .82, hsl.l); });
  let k = 0;
  for (let i = 0; i < rows; i++) {
    const y = podium + (i + 1) * rise, z = i * rowD + .3;
    let x = -length / 2 + .5;
    while (k < total && x < length / 2 - .4) {
      if (aisles.some(a => Math.abs(x - a) < .85)) { x += pitch; continue; }
      m4.makeTranslation(x, y, z); seats.setMatrixAt(k, m4);
      let c;
      if (pattern === 'mixed') c = pal[(r() < .62 ? 0 : r() < .6 ? 1 : 2) % pal.length];
      else if (pattern === 'blocks') c = pal[Math.floor((x + length / 2) / (aisleEvery * 2)) % pal.length];
      else if (pattern === 'rows') c = pal[Math.floor(i / 4) % pal.length];
      else c = pal[0];
      // decoloración por sol (filas delanteras) + variación de lote de fabricación
      const fade = (1 - i / rows) * .07, v = .95 + r() * .08;
      col.copy(c).multiplyScalar(v).lerp(new THREE.Color('#d8d4cc'), fade);
      seats.setColorAt(k, col);
      x += pitch; k++;
    }
  }
  seats.count = k; seats.castShadow = true; seats.receiveShadow = true;
  G.add(seats);
  G.userData.seatCount = k;
  // cubierta
  if (roof !== 'none') {
    const parts = [], roofY0 = topY + 4.6, frontZ = -1.2, backZ = depth + .3, span = backZ - frontZ;
    const roofAt = (z, x) => {
      const t = (z - frontZ) / span;
      let y = roofY0 + 1.1 - t * .0 + (1 - t) * .9;  // ligera subida hacia el borde (vierte hacia atrás)
      if (roof === 'wave') y += Math.sin((x / length + .5) * Math.PI * Math.round(length / 22)) ** 2 * 2.2 * (1 - t * .3);
      return y;
    };
    const trussEvery = roof === 'wave' ? length / Math.round(length / 22) / 2 : 9;
    const nT = Math.round(length / trussEvery);
    for (let k = 0; k <= nT; k++) {
      const x = -length / 2 + k * length / nT;
      // pilar trasero + cercha triangular en voladizo
      parts.push(beam(new V3(x, 0, backZ + .6), new V3(x, roofAt(backZ, x) + .2, backZ + .6), .42));
      const top = [], bot = [];
      for (let s = 0; s <= 6; s++) {
        const z = backZ + .6 - (backZ + .6 - frontZ) * s / 6;
        top.push(new V3(x, roofAt(z, x) - .05, z));
        bot.push(new V3(x, roofAt(z, x) - .05 - (1 - s / 6) * 2.3 - .25, z));
      }
      for (let s = 0; s < 6; s++) { parts.push(beam(top[s], top[s + 1], .18), beam(bot[s], bot[s + 1], .2), beam(s % 2 ? top[s] : bot[s], s % 2 ? bot[s + 1] : top[s + 1], .1)); }
      parts.push(beam(bot[0], new V3(x, topY + .3, backZ + .2), .3));
    }
    // correas longitudinales
    for (let s = 0; s <= 5; s++) { const z = frontZ + span * s / 5 + .2; parts.push(beam(new V3(-length / 2, roofAt(z, 0) - .2, z), new V3(length / 2, roofAt(z, 0) - .2, z), .12)); }
    const frame = new THREE.Mesh(merge(parts), paintedSteel(steelCol)); frame.castShadow = true; frame.receiveShadow = true; G.add(frame);
    // chapa (rejilla curvable para 'wave')
    const nx = roof === 'wave' ? 96 : 8, nz = 6;
    const pg = new THREE.PlaneGeometry(length + 1.2, span + 1, nx, nz); pg.rotateX(-Math.PI / 2);
    const pp = pg.attributes.position, uv = pg.attributes.uv;
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), z = pp.getZ(i) + (frontZ + backZ) / 2; pp.setXYZ(i, x, roofAt(z, x) + .1, z); uv.setXY(i, x / 1.2, z / 1.2); }
    pg.computeVertexNormals();
    const cn = corrugatedNormal().clone(); shared(cn); cn.repeat.set(1, 1);
    const sheet = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: roofCol, roughness: .38, metalness: .55, normalMap: cn, normalScale: new THREE.Vector2(.9, .9), side: THREE.DoubleSide }));
    sheet.castShadow = true; sheet.receiveShadow = true; G.add(sheet);
    // canto frontal (alero) con banda de rótulo
    const fasc = [];
    const nF = roof === 'wave' ? 48 : 1;
    for (let k = 0; k < nF; k++) {
      const x0 = -length / 2 + k * length / nF, x1 = x0 + length / nF, xm = (x0 + x1) / 2;
      const y = roofAt(frontZ, xm);
      fasc.push(box(x1 - x0 + .02, 1.1, .3, xm, y - .35, frontZ - .5, 0, 0, Math.atan2(roofAt(frontZ, x1) - roofAt(frontZ, x0), x1 - x0)));
    }
    const fm = new THREE.Mesh(merge(fasc), cladding('#e4e6e8')); fm.castShadow = true; G.add(fm);
    if (sign && roof !== 'wave') {
      const st = canvasTex('sign' + sign + night, 1024, 64, (g, w, h) => { g.fillStyle = '#16181c'; g.fillRect(0, 0, w, h); g.fillStyle = night ? '#ffffff' : '#e8e8e8'; g.font = 'bold 40px sans-serif'; g.textBaseline = 'middle'; const tw = g.measureText(sign).width + 90; for (let x = 20; x < w; x += tw) g.fillText(sign, x, h / 2 + 2); g.fillStyle = '#e85b32'; g.fillRect(0, h - 6, w, 6); }, { repeat: [Math.max(1, Math.round(length / 40)), 1] });
      st.wrapT = THREE.ClampToEdgeWrapping;
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(length, .62), new THREE.MeshStandardMaterial({ map: st, emissive: '#ffffff', emissiveMap: st, emissiveIntensity: night ? .9 : 0, roughness: .5 }));
      sm.position.set(0, roofAt(frontZ, 0) - .35, frontZ - .67); sm.rotation.y = Math.PI; G.add(sm);
    }
    // luminarias bajo cubierta (noche)
    const lampPos = [];
    for (let x = -length / 2 + 6; x < length / 2; x += 12) lampPos.push(new V3(x, roofAt(depth * .35, x) - 1.2, depth * .35));
    G.userData.roofLamps = lampPos;
    G.userData.roofY = roofY0;
  }
  G.userData.depth = depth; G.userData.topY = topY;
  return G;
}

// ---------------------------------------------------------------- edificio de boxes
// Frente hacia −z en z = 0 (pit lane), garajes a lo largo de x.
export function pitBuilding({ garages = 10, garageW = 10, depth = 18, floors = 2, seed = 3, night = false, accent = '#e85b32', quality = 'high', title = 'FORMULA ULTIMATE · PADDOCK' } = {}) {
  const G = new THREE.Group(); G.name = 'pits';
  const L = garages * garageW, gh = 5.2, fh = 4.2, H = gh + floors * fh;
  const conc = concrete(.92);
  const shell = [], steelParts = [], slabs = [];
  // losa de cubierta, forjados y pórticos entre garajes
  for (let f = 0; f <= floors; f++) slabs.push(metricUV(box(L + .6, .55, depth, 0, gh + f * fh - .27, depth / 2), 3));
  for (let k = 0; k <= garages; k++) shell.push(metricUV(box(.7, gh, depth, -L / 2 + k * garageW, gh / 2, depth / 2), 2.5));
  shell.push(metricUV(box(L, H, .4, 0, H / 2, depth), 2.5)); // muro trasero
  for (const s of [-1, 1]) shell.push(metricUV(box(.5, H + .9, depth + .3, s * (L / 2 + .25), (H + .9) / 2, depth / 2), 2.5));
  shell.push(metricUV(box(L + 1, .9, .35, 0, H + .45, -.1), 2.5)); // peto de cubierta
  const shellM = new THREE.Mesh(merge(shell.concat(slabs)), conc); shellM.castShadow = true; shellM.receiveShadow = true; G.add(shellM);
  // garajes: interior iluminado + persiana parcialmente abierta
  for (let k = 0; k < garages; k++) {
    const x = -L / 2 + (k + .5) * garageW, open = [1, .35, 1, .7, 0, 1, .5, 1, .2, 1][k % 10];
    const it = garageInterior(k);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(garageW - .7, gh - .1), new THREE.MeshStandardMaterial({ map: it, emissive: '#ffffff', emissiveMap: it, emissiveIntensity: night ? 1.25 : .55, roughness: .8 }));
    back.position.set(x, gh / 2, depth - 6); back.rotation.y = Math.PI; G.add(back);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(garageW - .7, depth - 6), new THREE.MeshStandardMaterial({ color: '#8a8f96', roughness: .25, metalness: 0 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(x, .02, (depth - 6) / 2); floor.receiveShadow = true; G.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(garageW - .7, depth - 6), new THREE.MeshStandardMaterial({ color: '#d9dadc', emissive: '#fff8ee', emissiveIntensity: night ? .35 : .15 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(x, gh - .05, (depth - 6) / 2); G.add(ceil);
    const shutH = (gh - .2) * (1 - open);
    if (shutH > .05) {
      const cn = corrugatedNormal().clone(); shared(cn); cn.repeat.set(1, 1); cn.rotation = Math.PI / 2;
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(garageW - .7, shutH), new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: .4, metalness: .7, normalMap: cn }));
      sh.position.set(x, gh - .1 - shutH / 2, .25); sh.rotation.y = Math.PI; sh.castShadow = true; G.add(sh);
    }
    // número de box
    const nt = canvasTex('pitno' + k, 128, 64, (g, w, h) => { g.fillStyle = '#121418'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(k + 1).padStart(2, '0'), w / 2, h / 2 + 2); }, { wrap: false });
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .6), new THREE.MeshStandardMaterial({ map: nt, emissive: '#ffffff', emissiveMap: nt, emissiveIntensity: night ? .8 : .1 }));
    nm.position.set(x, gh - .55, -.02); nm.rotation.y = Math.PI; G.add(nm);
  }
  // muro cortina de las plantas superiores: vidrio reflectante + interiores + montantes
  const glassW = .12;
  for (let f = 0; f < floors; f++) {
    const y0 = gh + f * fh + .28, y1 = y0 + fh - .56;
    const it = officeInterior(seed + f, true);
    it.repeat.set(L / 24, 1);
    const gm = glass('#26343e', it); gm.emissiveIntensity = night ? .6 : .28;
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(L, y1 - y0), gm);
    gp.position.set(0, (y0 + y1) / 2, -1.6 - f * .0); gp.rotation.y = Math.PI; G.add(gp);
    for (let x = -L / 2; x <= L / 2 + .01; x += 1.5) steelParts.push(box(glassW, y1 - y0, .22, x, (y0 + y1) / 2, -1.62));
    steelParts.push(box(L, .14, .24, 0, y0 + (y1 - y0) * .5, -1.62));
    // balcón / voladizo con barandilla de vidrio
    slabs.length = 0;
    const bal = metricUV(box(L, .32, 2.1, 0, y0 - .43, -1.05), 3);
    const bm = new THREE.Mesh(bal, conc); bm.castShadow = true; G.add(bm);
    const rail = new THREE.Mesh(new THREE.PlaneGeometry(L, 1), new THREE.MeshPhysicalMaterial({ color: '#a8bcc6', transparent: true, opacity: .25, roughness: .05, envMapIntensity: 1.4 }));
    rail.position.set(0, y0 + .2, -2.05); rail.rotation.y = Math.PI; G.add(rail);
    steelParts.push(box(L, .06, .08, 0, y0 + .72, -2.05));
  }
  // marquesina superior con canto metálico fino y rótulo
  const canopy = metricUV(box(L + 2, .35, 5.5, 0, H + .1, -1.6), 3);
  const cm = new THREE.Mesh(canopy, paintedSteel('#e6e8ea')); cm.castShadow = true; G.add(cm);
  const edge = box(L + 2.1, .55, .12, 0, H + .05, -4.38);
  steelParts.push(edge);
  for (let x = -L / 2; x <= L / 2; x += garageW * 2) steelParts.push(beam(new V3(x, H - .1, -4.1), new V3(x, gh + fh * floors - fh + .2, -1.7), .14));
  const sm = new THREE.Mesh(merge(steelParts), steel('#2a2e33', .35)); sm.castShadow = true; G.add(sm);
  const tt = canvasTex('pittitle' + title + night, 2048, 96, (g, w, h) => { g.fillStyle = '#0f1114'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2f2f2'; g.font = 'bold 54px sans-serif'; g.textBaseline = 'middle'; g.fillText(title, 40, h / 2 + 2); g.fillStyle = accent; g.fillRect(0, h - 8, w, 8); }, { wrap: false });
  const tm = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(L * .6, 60), 1.4), new THREE.MeshStandardMaterial({ map: tt, emissive: '#ffffff', emissiveMap: tt, emissiveIntensity: night ? .9 : .05 }));
  tm.position.set(-L * .18, gh - .1 + .02, -.25); tm.rotation.y = Math.PI; tm.position.y = gh + .02 - .6 + .9; tm.position.z = -.3;
  // rótulo en el peto de cubierta
  tm.position.set(0, H + .47, -.3); G.add(tm);
  // equipos de cubierta
  const plant = [];
  for (let x = -L / 2 + 6; x < L / 2 - 4; x += 13) { plant.push(metricUV(box(4, 1.6, 3, x, H + .8, depth * .6), 1.5)); plant.push(box(.15, 3, .15, x + 1.5, H + 1.5, depth * .75)); }
  const pm = new THREE.Mesh(merge(plant), cladding('#9aa0a6')); pm.castShadow = true; G.add(pm);
  G.userData = { length: L, height: H, gh };
  return G;
}

// ---------------------------------------------------------------- torres de iluminación
// 'lattice': torre de celosía (Sakhir) · 'pole': báculo con brazo y batería de proyectores (calle, Marina Bay)
export function mastGeo(type, h = 26) {
  const parts = [];
  if (type === 'lattice') {
    const b0 = 1.3, b1 = .55, ring = 2.2;
    const leg = (sx, sz, t) => new V3(sx * (b0 + (b1 - b0) * t), t * h, sz * (b0 + (b1 - b0) * t));
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sz] of corners) parts.push(beam(leg(sx, sz, 0), leg(sx, sz, 1), .13));
    const n = Math.round(h / ring);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      for (let c = 0; c < 4; c++) {
        const a = corners[c], b = corners[(c + 1) % 4];
        parts.push(beam(leg(a[0], a[1], t), leg(b[0], b[1], t), .06));
        if (i < n) parts.push(beam(leg(a[0], a[1], t), leg(b[0], b[1], (i + 1) / n), .045));
      }
    }
    // plataforma y bastidor de proyectores
    parts.push(box(3.2, .15, 1.6, 0, h + .1, 0));
    parts.push(box(5.6, .14, .14, 0, h + .6, -.2), box(5.6, .14, .14, 0, h + 3.1, -.2), box(.14, 2.6, .14, -2.8, h + 1.85, -.2), box(.14, 2.6, .14, 2.8, h + 1.85, -.2));
  } else {
    parts.push(new THREE.CylinderGeometry(.16, .28, h, 10).translate(0, h / 2, 0));
    parts.push(beam(new V3(0, h - .3, 0), new V3(0, h - .3, -3.4), .2));
    parts.push(beam(new V3(0, h - 2.2, 0), new V3(0, h - .4, -2.4), .1));
    parts.push(box(3.6, .12, .12, 0, h - .25, -3.4));
    parts.push(box(.8, .6, .8, 0, .3, 0));
  }
  return merge(parts);
}
// cabezas de proyector (emisivas) orientadas hacia 'aim' — devuelve geometría en coordenadas de mundo
export function lampHeads(base, type, h, aim, n = 6) {
  const parts = [], o = new THREE.Object3D();
  const heads = type === 'lattice' ? [] : [];
  if (type === 'lattice') { for (let r = 0; r < 2; r++) for (let c = 0; c < n; c++) heads.push(new V3(-2.3 + c * 4.6 / (n - 1), h + 1.2 + r * 1.3, -.45)); }
  else for (let c = 0; c < n; c++) heads.push(new V3(-1.5 + c * 3 / (n - 1), h - .45, -3.4));
  for (const hp of heads) {
    const w = base.clone().add(hp);
    o.position.copy(w); o.lookAt(aim); o.updateMatrix();
    const g = new THREE.BoxGeometry(.62, .46, .28); g.translate(0, 0, .14); g.applyMatrix4(o.matrix); parts.push(g);
  }
  return merge(parts);
}
export function lensGeo(base, type, h, aim, n = 6) {
  const parts = [], o = new THREE.Object3D();
  const heads = [];
  if (type === 'lattice') { for (let r = 0; r < 2; r++) for (let c = 0; c < n; c++) heads.push(new V3(-2.3 + c * 4.6 / (n - 1), h + 1.2 + r * 1.3, -.45)); }
  else for (let c = 0; c < n; c++) heads.push(new V3(-1.5 + c * 3 / (n - 1), h - .45, -3.4));
  for (const hp of heads) {
    const w = base.clone().add(hp);
    o.position.copy(w); o.lookAt(aim); o.updateMatrix();
    const g = new THREE.PlaneGeometry(.52, .36); g.translate(0, 0, .3); g.applyMatrix4(o.matrix); parts.push(g);
  }
  return merge(parts);
}
// cono de luz volumétrico aditivo (polvo / humedad en suspensión)
export function lightCone(from, to, radius, color = '#fff2dd', strength = .05) {
  const d = new V3().subVectors(to, from), L = d.length();
  const g = new THREE.CylinderGeometry(.6, radius, L, 24, 1, true);
  g.translate(0, -L / 2, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uCol: { value: new THREE.Color(color) }, uS: { value: strength }, uL: { value: L } },
    vertexShader: 'varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT = -position.y; vec4 wp = modelMatrix*vec4(position,1.); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }',
    fragmentShader: 'uniform vec3 uCol; uniform float uS, uL; varying float vT; varying vec3 vN; varying vec3 vV; void main(){ float t = vT/uL; float edge = pow(abs(dot(vN, vV)), 1.6); float a = edge * (1.-t) * smoothstep(0., .05, t) * uS; gl_FragColor = vec4(uCol * a, 1.); }'
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.copy(from);
  mesh.quaternion.setFromUnitVectors(new V3(0, -1, 0), d.normalize());
  mesh.renderOrder = 5;
  return mesh;
}
