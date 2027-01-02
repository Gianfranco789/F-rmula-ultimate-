// FORMULA ULTIMATE — Colocación del mundo 3D (piezas de Blender) en cada circuito.
//  planPit(track)      → boxes: elige lado y tramo, abre el muro y publica track.pit
//  buildWorld(ctx)     → barreras, vallas, gradas, boxes, señalización, edificios, focos, hitos, árboles y detalle cercano
// trackBuilder.js aporta el trazado, el terreno y las cintas de suelo; si el kit no está cargado se usa su versión procedural.
import { utileria } from './utileria.js';
import * as THREE from 'three';
import { KitGeo, KitBatch, kitMaterial, kitGeo, fin, signAtlas, SIGN, WU } from './worldKit.js';
import { fenceMaterial } from './roadSurface.js';
import { buildForest, buildNearDetail } from './worldFlora.js';
import { prepGeo, buildGeo } from './geoWorld.js';
import { TEAMS } from './tracks.js';
import { buildHitos } from './hitos.js';
import { buildHorizonte } from './horizonte.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = (h) => new THREE.Color(h);

// ---------------------------------------------------------------- identidad de cada circuito
// boxes: [lado, desde, hasta] (m respecto a meta; lado +1 = derecha del piloto) · sp: especies (0 pino mediterráneo, 1 plátano,
// 2 ciprés, 3 palmera, 4 abeto, 5 arbusto, 6 eucalipto, 7 abedul, 8 haya, 9 pino silvestre, 10 árbol de la lluvia) · gr: tipos de grada (c cubierta, a abierta, t temporal)
const W = {
  monza: { boxes: [1, -300, 160], sp: [8, 1, 8, 1, 9, 5], gr: 'cat', bar: 'armco', casas: 10, casa: ['#d9b48a', '#cf9d78', '#e6d3b0'] },
  montecarlo: { boxes: [1, -360, 20], sp: [0, 1, 2, 3, 5], gr: 'ttt', bar: 'armco', med: 1, barcos: 34 },
  silverstone: { boxes: [1, -280, 150], sp: [8, 1, 7, 5, 5], gr: 'aca', bar: 'armco', naves: 9, casas: 4, casa: ['#a86a4c', '#b98a6a'], molinos: 4 },
  spa: { boxes: [1, -240, 150], sp: [4, 4, 4, 4, 8, 7, 9, 8, 5], gr: 'cta', bar: 'armco', casas: 16, casa: ['#d8d4cc', '#b7a894', '#c9b9a0'] },
  suzuka: { boxes: [1, -240, 160], sp: [8, 4, 1, 9, 8, 7, 5], gr: 'cca', bar: 'armco', noria: 1, casas: 10, casa: ['#dcdcd8', '#bfc4c8'], naves: 3 },
  interlagos: { boxes: [-1, -230, 130], sp: [3, 10, 1, 6, 8, 5], gr: 'aat', bar: 'muro', torres: 46, casas: 22, casa: ['#e0b48c', '#d9926a', '#e8dcc4', '#9fc0c8'] },
  marinabay: { boxes: [-1, -360, 90], sp: [3, 10, 10, 1, 3, 5], gr: 'cta', bar: 'muro', torres: 90, noria: 1, barcos: 6 },
  sakhir: { boxes: [1, -240, 160], sp: [3, 3, 5], gr: 'cca', bar: 'armco', naves: 6, gruas: 2 },
  albertpark: { boxes: [1, -420, 300], sp: [6, 8, 6, 3, 1, 5], gr: 'tta', bar: 'muro', torres: 40, velas: 14, casas: 8, casa: ['#b8765a', '#d8d2c6'] },
  montreal: { boxes: [-1, -200, 300], sp: [1, 8, 7, 4, 1, 5], gr: 'tat', bar: 'muro', torres: 22, velas: 5 },
  zandvoort: { boxes: [1, -280, 360], sp: [5, 5, 5, 9, 7], gr: 'tca', bar: 'armco', molinos: 9, casas: 16, casa: ['#a4553a', '#b86b4a', '#e2ddd2'] },
  yasmarina: { boxes: [1, -230, 210], sp: [3, 3, 5], gr: 'cac', bar: 'muro', hotel: 1, barcos: 26, torres: 12, naves: 2 },
  imola: { boxes: [1, -560, 0], sp: [1, 8, 1, 5, 8], gr: 'tat', bar: 'armco', casas: 26, casa: ['#d9a878', '#e3c79c', '#c98d68', '#e8dcc4'] }
};
export const worldDef = (id) => W[id] || { boxes: null, sp: [1, 5], gr: 'cat', bar: 'armco' };

// ---------------------------------------------------------------- BOXES
const MOD = 14.4, NG = 11;
export function planPit(track, urbano) {
  const cfg = worldDef(track.def.id).boxes, { N, ds, half } = track; if (!cfg) return null;
  let [side, a, b] = cfg; const FIX = 30 + 36 + 18 + NG * MOD + 14 + 36 + 46;
  const nx = Math.max(0, Math.min(6, Math.floor((b - a - FIX) / MOD))), rest = Math.max(0, (b - a - FIX - nx * MOD) / 2); a += rest;
  const at = (m) => ((Math.round(m / ds) % N) + N) % N;
  const inM = a + 30, noseM = a + 66, bodyA = noseM + 18, bodyB = bodyA + (NG + nx) * MOD, innerB = bodyB + 14, outM = innerB + 36, endM = outM + 46;
  const wallIn = half + 2.6, lat = half + 5.4, width = 4.8, box = half + 8.75, face = half + 11.9, x0 = nx >> 1;      // carril rápido · plazas de parada pegadas a los garajes
  const Wp = side > 0 ? track.wallR : track.wallL, orig = Wp.slice(), kA = Math.floor(a / ds), kB = Math.ceil(endM / ds);
  // vis: línea exterior del suelo asfaltado (cara de los garajes); Wp: pared física (muro de boxes entre las dos bocas)
  const vis = Wp.slice(), zone = new Uint8Array(N), inner = [];
  for (let k = kA; k <= kB; k++) {
    const i = ((k % N) + N) % N, m = k * ds, o = orig[i], t = Math.min(sstep(a, a + 52, m), 1 - sstep(outM + 2, endM, m));
    vis[i] = o + (face - o) * t; zone[i] = 1;
    const w = Math.min(sstep(noseM - 12, noseM, m), 1 - sstep(innerB, innerB + 12, m));
    Wp[i] = vis[i] + (wallIn - vis[i]) * w; if (m >= noseM && m <= innerB) inner.push(i);
  }
  const boxI = []; for (let g = 0; g < NG; g++) for (let q = 0; q < 2; q++) boxI.push(at(bodyA + (x0 + g + .5) * MOD));      // una plaza por escudería (los dos coches paran en la misma)
  track.pit = { side, inI: at(inM), outI: at(outM), boxI, lat: side * lat, width, limit: 22.2, boxLat: side * box, wallI0: at(noseM), wallI1: at(innerB), wallLat: side * wallIn, garageLat: side * face };
  return { side, a, inM, noseM, bodyA, bodyB, innerB, outM, endM, nx, x0, wallIn, lat, box, face, width, vis, zone, inner, at };
}

// ---------------------------------------------------------------- mundo
export function buildWorld(c) {
  const { track, tema, quality, night, dusk, suelo, R, G, P, occ, waterD, waterLevel, underpass, aguas, urbano, pz, ID, M, surf } = c;
  const { N, ds, pts, tan, side, half, def } = track, D = worldDef(def.id), baja = quality === 'baja', hq = quality === 'alta' || quality === 'ultra';
  const K = new KitBatch(quality), S = new KitGeo(), group = track.group, dark = c.dark;
  const wrap = (i) => ((i % N) + N) % N, m2i = (m) => wrap(Math.round(m / ds));
  const vw = (s) => pz && pz.side === s ? pz.vis : s > 0 ? track.wallR : track.wallL;
  // entorno real (OpenStreetMap): si el archivo del circuito no ha cargado, geo es null y queda el entorno genérico
  const geo = prepGeo(c);
  const freeAt = geo ? (x, z, r) => c.freeAt(x, z, r) && !geo.ocupado(x, z, Math.max(0, r * .8)) : c.freeAt, inWater = geo ? (x, z, m = 0) => geo.orilla(x, z) < Math.min(m, 14) : c.inWater;
  const pitZone = (i, s) => !!pz && pz.side === s && !!pz.zone[i];
  const tunel = (i, m = .012) => tema.tunel && i / N > tema.tunel[0] - m && i / N < tema.tunel[1] + m;
  const F = (i, s) => [-side[i].x * s, -side[i].z * s];                    // dirección hacia la pista
  const put = (name, i, lat, o = {}) => { // pieza mirando a la pista
    i = wrap(i); const s = Math.sign(lat) || 1, [x, y, z] = P(i, lat, o.dy || 0), f = o.back ? F(i, -s) : F(i, s); return K.put(name, x, y, z, f[0], f[1], o);
  };
  const along = (name, i, lat, dir, o = {}) => { i = wrap(i); const [x, y, z] = P(i, lat, o.dy || 0); return K.put(name, x, y, z, tan[i].x * dir, tan[i].z * dir, o); }; // frente en el sentido ±marcha
  const free2 = (x, z, r) => freeAt(x, z, r) && !inWater(x, z, r * .7 + 3);

  c.filas = K.filas; const HT = buildHitos(c);   // hitos reales del circuito (hitos.js): reservan sitio en occ antes que las piezas genéricas
  // rótulos: cuadriláteros del atlas, fusionados
  const SG = { p: [], n: [], u: [], c: [], i: [] };
  const sign = (x, y0, z, nx, nz, w, h, reg, em = 0) => {
    const rx = nz, rz = -nx, b = SG.p.length / 3; void em;
    for (const [a, q, u, v] of [[-1, 0, reg[0], reg[1]], [1, 0, reg[2], reg[1]], [1, 1, reg[2], reg[3]], [-1, 1, reg[0], reg[3]]]) { SG.p.push(x + rx * a * w / 2, y0 + q * h, z + rz * a * w / 2); SG.n.push(nx, 0, nz); SG.u.push(u, v); SG.c.push(1, 1, 1); }
    SG.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const quad = (A, B, y0, y1, reg, nx, nz) => { const b = SG.p.length / 3; for (const [Q, y, u, v] of [[A, y0, 0, 1], [B, y0, 2, 1], [B, y1, 2, 3], [A, y1, 0, 3]]) { SG.p.push(Q[0], Q[1] + y, Q[2]); SG.n.push(nx, 0, nz); SG.u.push(reg[u], reg[v]); const k = y === y0 && y0 < .6 ? .66 : 1; SG.c.push(k, k * .98, k * .95); } SG.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };

  // ================================================= BARRERAS
  const F_ = { conc: fin(urbano || night ? '#b4b5b3' : '#a9a8a3', .85), concD: fin('#8d8c88', .9), steel: fin('#9aa1a7', .42, .55), steelB: fin('#6d747a', .5, .5), red: fin('#b3131f', .55), white: fin('#dcdcd6', .6), green: fin('#0f5a3c', .6) };
  // perfiles [separación hacia fuera, altura, normal hacia la pista, normal arriba, material]
  const PROF = {
    muro: [[0, -.3, 1, 0], [0, .1, 1, 0], [.05, .28, .9, .3], [.12, 1.0, 1, .05], [.12, 1.05, .1, 1], [.42, 1.05, 0, 1], [.44, 1.0, -1, 0], [.5, -.3, -1, 0]],
    armco: (() => { const o = []; for (const y of [.12, .47, .82]) o.push([.09, y, .3, -.9], [.0, y + .055, 1, 0], [.0, y + .1, 1, 0], [.075, y + .155, .8, 0], [.0, y + .21, 1, 0], [.0, y + .255, 1, 0], [.09, y + .31, .3, .9]); return o; })()
  };
  const band = { '-1': new Uint8Array(N), '1': new Uint8Array(N) }, kindAt = (i, s) => D.bar === 'muro' || (urbano && D.bar !== 'armco') || tunel(i) ? 'muro' : 'armco';
  // protecciones: exterior de las frenadas fuertes, TecPro (rápidas) o neumáticos (lentas)
  const vAp = []; for (let i = 0; i < N; i++) { const v = track.speed[i]; if (v > track.speed[wrap(i + 1)] || v > track.speed[wrap(i - 1)]) continue; let vm = v; for (let k = 1; k < 200; k++) vm = Math.max(vm, track.speed[wrap(i - k)]); if (vm - v > 13) vAp.push([i, vm - v, v]); }
  vAp.sort((x, y) => y[1] - x[1]);
  for (const [i, dv, v] of vAp) {
    const s = track.curv[i] > 0 ? -1 : 1, tp = v > 38 || dv > 45 ? 1 : 2, L = Math.round((22 + dv * .55) / ds);
    for (let k = -Math.round(L * .45); k <= L; k++) { const j = wrap(i + k); if (!pitZone(j, s) && !band[s][j] && !tunel(j)) band[s][j] = tp; }
  }
  track.barrierR = band[1]; track.barrierL = band[-1];
  const recta = (i) => i * ds < 330 || (N - i) * ds < 560;   // recta de meta: encierro completo a los dos lados
  const fenceOn = (i, s) => { if (pitZone(i, s) || underpass[i] || tunel(i, 0)) return false; if (urbano) return true; const k = track.curv[i]; return recta(i) || vw(s)[i] - track.halfAt[i] < 7.5 || standMask[s][i] || band[s][i] || (Math.abs(k) > .004 && k * s < 0) || (i * ds < 200 || (N - i) * ds < 420); };
  const standMask = { '-1': new Uint8Array(N), '1': new Uint8Array(N) };
  const chunkM = 120, stepI = Math.max(1, Math.round((baja ? 6 : 4) / ds));
  const sweep = (KG, prof, i, j, latF, mat, yOff = 0, kk = 1) => { // tramo i→j
    for (let q = 0; q < prof.length - 1; q++) {
      const A = prof[q], B = prof[q + 1]; if (prof === PROF.armco && q % 7 === 6) continue;
      const ids = [[i, A], [j, A], [j, B], [i, B]].map(([ii, p]) => { const w = latF(ii), s = Math.sign(w), [x, y, z] = P(wrap(ii), w + s * p[0], 0), f = F(wrap(ii), s), nl = Math.hypot(p[2], p[3]), sh = p[1] < .15 ? .54 : 1; return KG.v(x, y + p[1] + yOff, z, f[0] * p[2] / nl, p[3] / nl, f[1] * p[2] / nl, mat, sh * kk * dark[wrap(ii)], p[1] + yOff); });
      if (Math.sign(latF(i)) < 0) KG.q(ids[0], ids[1], ids[2], ids[3]); else KG.q(ids[1], ids[0], ids[3], ids[2]);
    }
  };
  const flat = [[.02, -.3, 1, 0], [.02, 1.1, 1, 0], [.4, 1.1, 0, 1]], flatA = [[.03, .12, 1, 0], [.03, 1.13, 1, 0]];
  const nCh = Math.ceil(N * ds / chunkM);
  const barrierRun = (s, latF, i0, i1, kindF) => {
    for (let c0 = i0; c0 < i1; c0 += Math.round(chunkM / ds)) {
      const c1 = Math.min(i1, c0 + Math.round(chunkM / ds)), g0 = new KitGeo(), g1 = new KitGeo();
      for (let i = c0; i < c1; i += stepI) {
        const j = Math.min(i1, i + stepI), k = kindF(wrap(i)); if (!k) continue; const mat = k === 'muro' ? F_.conc : F_.steel;
        sweep(g0, PROF[k], i, j, latF, mat); sweep(g1, k === 'muro' ? flat : flatA, i, j, latF, mat);
      }
      if (!g0.count) continue; const mid = wrap(Math.round((c0 + c1) / 2)), [x, , z] = P(mid, latF(mid)); K.addGeo(g0.build(), g1.build(), x, z, 130, baja ? 700 : 1300);
    }
  };
  void nCh; // delante de los garajes no hay barrera
  const garaje = (i, s) => { if (!pz || pz.side !== s) return false; let m = i * ds; if (m > N * ds / 2) m -= N * ds; return m > pz.bodyA - 5 && m < pz.bodyB + 5; };
  for (const s of [-1, 1]) {
    const V = vw(s); barrierRun(s, (i) => s * V[wrap(i)], 0, N, (i) => garaje(i, s) ? null : kindAt(i, s));
    if (!baja) for (let i = 0; i < N; i += Math.round(4 / ds)) if (kindAt(i, s) === 'armco' && !garaje(i, s)) put('poste_armco', i, s * (V[i] + .1), { lod: 60, cull: 160 });
    // TecPro / neumáticos delante
    for (const [tp, name, L] of [[1, 'tecpro', 3.02], [2, 'neumaticos', 2.12]]) {
      let run = 0; for (let i = 0; i < N; i++) { if (band[s][i] !== tp) { run = 0; continue; } if (run <= 0) { put(name, i, s * (V[i] - (tp === 1 ? .55 : .45)), { lod: 55, cull: baja ? 260 : 600 }); run += L; } run -= ds; }
    }
  }
  if (pz) { // muro interior de boxes (dos caras) con amortiguador en la nariz
    const i0 = Math.round(pz.noseM / ds), i1 = Math.round(pz.innerB / ds);
    barrierRun(pz.side, () => pz.side * pz.wallIn, i0, i1, () => 'muro');
    for (let k = 0; k < 3; k++) { const j = i0 - 1, [x, y, z] = P(wrap(j), pz.side * (pz.wallIn + .25 + (k - 1) * .1)); K.put('tecpro', x - tan[wrap(j)].x * k * 1.2, y, z - tan[wrap(j)].z * k * 1.2, -tan[wrap(j)].x, -tan[wrap(j)].z, { sx: .55 }); }
  }

  // ================================================= GRADAS
  const seats = ID.seats || ['#8c1c22', '#2c4a7a', '#3a3d44'];
  const stand = (type, i0, s, n, seat) => {
    const name = 'grada_' + type, depth = { c: 17, a: 11.3, t: 9 }[type]; let ok = 0;
    for (let k = 0; k < n; k++) {
      const i = wrap(i0 + Math.round((k + .5) * 24.1 / ds)); if (pitZone(i, s) || tunel(i, .02) || underpass[i]) continue;
      const lat = s * (vw(s)[i] + (type === 'c' ? 5.2 : 3.2)), [mx, , mz] = P(i, lat + s * depth / 2); if (!freeAt(mx, mz, depth / 2 - 5) || inWater(mx, mz, 6)) continue;
      put(name, i, lat, { color: seat, lod: 110, cull: baja ? 1100 : 3500, dy: -.1 }); occ.push({ x: mx, z: mz, r: 14.5 }); ok++;
      { const f = F(i, s), [gx, gy, gz] = P(i, lat - s * (type === 'c' ? .02 : .12)); if (k % 2 === 0 && type !== 't') sign(gx + f[0] * .06, gy + 1.28, gz + f[1] * .06, f[0], f[1], 11.6, 1.35, k % 6 === 0 ? SIGN.gp : SIGN.marca(i0 + k)); }
      for (let q = -Math.round(13 / ds); q <= 13 / ds; q++) standMask[s][wrap(i + q)] = 1;
    }
    return ok;
  };
  if (geo) { // tribunas en su sitio y con su tamaño reales (las desmontables, aproximadas); con zócalo si el terreno cae
    const ZG = new KitGeo(), za = fin('#8f8d88', .9); let zx = 0, zz = 0;
    geo.D.tribunas.forEach((t, k) => {
      const F0 = { c: 17, a: 11.3, t: 9 }[t.ty], nx = -t.dz, nz = t.dx, bx = t.x - t.dx * t.F / 2, bz = t.z - t.dz * t.F / 2, nn = track.nearest(t.x, t.z, 4); let lo = 1e9, hi = -1e9;
      for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1], [0, .5]]) { const h = track.heightAt(t.x + nx * t.L / 2 * u - t.dx * t.F * v, t.z + nz * t.L / 2 * u - t.dz * t.F * v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      let y = lo + (hi - lo) * .5; if (nn.i >= 0) { const s = (t.x - pts[nn.i].x) * side[nn.i].x + (t.z - pts[nn.i].z) * side[nn.i].z > 0 ? 1 : -1, sep = nn.d - vw(s)[nn.i]; if (pitZone(nn.i, s) && sep < 8 && sep > -6) return; if (sep < 14) y = Math.max(y, pts[nn.i].y - .1 - Math.max(0, sep - 7) * .1); for (let q = -Math.round(13 / ds); sep < 30 && q <= 13 / ds; q++) standMask[s][wrap(nn.i + q)] = 1; }
      const col = seats[(t.L > 20 ? Math.floor(k / 4) : k) % seats.length]; if (baja && nn.i < 0) return;
      K.put('grada_' + t.ty, t.x, y, t.z, t.dx, t.dz, { color: col, lod: 110, cull: baja ? 1100 : 3000, sx: t.L / 24.1, sy: t.ty === 't' ? 1 : Math.min(1.35, Math.max(.8, (t.F / F0) ** .6)), sz: t.F / F0, dy: 0 }); occ.push({ x: bx, z: bz, r: Math.max(6, t.L * .55) });
      if (y - lo > .5) { const q = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, v]) => [t.x + nx * (t.L / 2 - .2) * u - t.dx * (t.F - .4) * v - t.dx * .2, t.z + nz * (t.L / 2 - .2) * u - t.dz * (t.F - .4) * v - t.dz * .2]); for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], mx = (a[0] + b[0]) / 2 - bx, mz = (a[1] + b[1]) / 2 - bz, l = Math.hypot(mx, mz) || 1, v = [[a, lo - .6], [b, lo - .6], [b, y + .1], [a, y + .1]].map(([p, h]) => ZG.v(p[0], h, p[1], mx / l, 0, mz / l, za)), fr = (b[0] - a[0]) * mz - (b[1] - a[1]) * mx > 0; fr ? ZG.q(v[0], v[1], v[2], v[3]) : ZG.q(v[1], v[0], v[3], v[2]); } zx = bx; zz = bz; }
      if (t.ty !== 't' && k % 2 === 0 && nn.i >= 0 && nn.d < 70) sign(t.x + t.dx * .2, y + 1.28, t.z + t.dz * .2, t.dx, t.dz, Math.min(11.6, t.L * .8), 1.35, k % 6 === 0 ? SIGN.gp : SIGN.marca(k));
    });
    if (ZG.count) { const g = ZG.build(); K.addGeo(g, null, zx, zz, 1e5, 1e5); }
  }
  const gr = D.gr, main = pz ? -pz.side : 1, Qs = { baja: .55, media: .8, alta: 1, ultra: 1 }[quality];
  if (!geo) stand(gr[0], m2i(baja ? -190 : -430), main, Math.round((baja ? (urbano ? 9 : 12) : 27) * Qs), seats[0]);
  if (!geo && pz && !baja) { stand(gr[1], m2i(pz.endM + 14), pz.side, 4, seats[1 % seats.length]); stand(gr[1], m2i(pz.a - 150), pz.side, 5, seats[2 % seats.length]); }
  if (!geo) { // gradas en las frenadas y curvas más marcadas (exterior), repartidas
    const used = []; const nS = Math.round(((tema.gradas ?? 3) + 2) * Qs);
    for (const [i] of vAp) {
      if (used.length >= nS) break; if (used.some(j => c.circ(i, j) * ds < 380) || c.circ(i, 0) * ds < 260) continue;
      const s = track.curv[i] > 0 ? -1 : 1, ty = gr[1 + used.length % (gr.length - 1)], col = seats[(used.length + 1) % seats.length];
      let q = stand(ty, i - Math.round(62 / ds), s, 5, col); if (!q) q = stand(ty, i - Math.round(130 / ds), -s, 3, col); if (q) used.push(i);
    }
  }
  // ================================================= LADERAS CON PÚBLICO (entrada general): taludes de hierba con gente sentada, detrás de la valla
  if (!baja && (suelo === 'prado' || suelo === 'dunas')) {
    const paso = Math.round(12 / ds), tope = { media: 26, alta: 46, ultra: 60 }[quality], pasto = fin(suelo === 'dunas' ? '#70724a' : '#646e40', .97), sitio = new Map(), FIL = 5, FON = 9; let nL = 0;
    const cabe = (i, s) => { // hueco libre detrás de la valla, sin tribuna, árbol cartografiado encima ni desnivel
      if (pitZone(i, s) || standMask[s][i] || underpass[i] || tunel(i, .02)) return false; const V = vw(s)[i], y = pts[i].y; for (const d of [6, 9.5, 13]) { const [x, , z] = P(i, s * (V + d)); if (!freeAt(x, z, 1.6) || inWater(x, z, 5) || track.heightAt(x, z) < y - 2.6 || track.heightAt(x, z) > y + 5) return false; } return true; };
    for (const [ia] of vAp) for (const s of [track.curv[ia] > 0 ? -1 : 1, track.curv[ia] > 0 ? 1 : -1]) for (let k = -7; k <= 9 && nL < tope; k++) { const q = Math.floor(wrap(ia + k * paso) / paso), key = s * (q + 1); if (sitio.has(key) || Math.sin(q * .9 + s) < -.55) continue; const i = q * paso; if (i + paso >= N || !cabe(i, s) || !cabe(wrap(i + (paso >> 1)), s) || !cabe(wrap(i + paso), s)) continue; sitio.set(key, 2.9); nL++; }
    if (suelo === 'dunas') for (const s of [-1, 1]) for (let q = 0; (q + 1) * paso < N; q++) { const i = q * paso, key = s * (q + 1); if (!sitio.has(key) && cabe(i, s) && cabe(wrap(i + (paso >> 1)), s) && cabe(wrap(i + paso), s)) sitio.set(key, 0); }      // cordón de dunas sin público
    for (const key of sitio.keys()) {
      const s = Math.sign(key), i0 = (Math.abs(key) - 1) * paso, KG = new KitGeo(), G2 = []; const punto = (i, d, h) => { const [x, y, z] = P(wrap(i), s * (vw(s)[wrap(i)] + 3.6 + d)); return [x, Math.max(track.heightAt(x, z), y - .3 - Math.max(0, 1 - d) * 1.2) + h, z]; }, alt = (e) => { const A = sitio.get(key), q = Math.abs(key) + e / 2; return A || 2.6 + 2.2 * Math.sin(q * .83 + s) * Math.sin(q * .31) + .5 * Math.sin(q * 2.9); }, izq = sitio.has(s * (Math.abs(key) - 1)), der = sitio.has(s * (Math.abs(key) + 1));
      for (let e = 0; e <= 2; e++) { const i = i0 + Math.round(e * paso / 2), bord = e === 0 && !izq || e === 2 && !der ? .12 : 1, fl = [0, FON, FON + 3].map((d, k) => punto(i, d, k === 1 ? alt(e) * bord : -.4)), f = F(wrap(i), s); G2.push(fl.map((p, k) => KG.v(p[0], p[1], p[2], f[0] * (k ? .1 : .3), .95, f[1] * (k ? .1 : .3), pasto, (k ? 1 : .8) * dark[wrap(i)]))); }
      for (let e = 0; e < 2; e++) for (let k = 0; k < 2; k++) s < 0 ? KG.q(G2[e][k], G2[e + 1][k], G2[e + 1][k + 1], G2[e][k + 1]) : KG.q(G2[e + 1][k], G2[e][k], G2[e][k + 1], G2[e + 1][k + 1]);
      const [mx, , mz] = P(wrap(i0 + (paso >> 1)), s * (vw(s)[wrap(i0)] + 8)); K.addGeo(KG.build(), null, mx, mz, 500, 1100); occ.push({ x: mx, z: mz, r: 7 });
      if (sitio.get(key)) for (let r = 0; r < FIL; r++) for (let e = 0; e < 2; e++) { if (R() < .2) continue; const d = 1.6 + r * 1.55, m = e ? .7 : .3, a = punto(i0 + Math.round((e * .5 + .04) * paso), d, 0), b = punto(i0 + Math.round((e * .5 + .46) * paso), d, 0), alz = (q, ii) => { const u = d / FON, lim = (e + (ii ? .46 * 2 : .04 * 2)) / 2, w = Math.min(izq ? 1 : Math.min(1, .12 + lim * 1.76), der ? 1 : Math.min(1, .12 + (1 - lim) * 1.76)); q[1] += u * 2.9 * w - .12; return q; }; void m; K.filas.push([alz(a, 0), alz(b, 1), F(wrap(i0), s), R()]); }
    }
  }
  // ================================================= VALLA ANTIESCOMBROS (la malla se funde a cobertura media en la distancia)
  if (!baja || urbano) {
    const FG = { p: [], n: [], u: [], c: [], i: [] }, PF = [[0, .35], [0, 3.3], [.15, 3.85], [.45, 4.3], [.85, 4.55]], st = Math.max(1, Math.round(6 / ds));
    for (const s of [-1, 1]) {
      const V = vw(s); let prev = -1, u = 0;
      for (let i = 0; i <= N; i += st) {
        const j = wrap(i); if (!fenceOn(j, s) || (i === 0 && false)) { prev = -1; continue; }
        const w = V[j] + .55, f = F(j, s), b = FG.p.length / 3, dk = dark[j];
        for (const [o, h] of PF) { const A = P(j, s * (w - o)); FG.p.push(A[0], A[1] + h, A[2]); FG.n.push(f[0], 0, f[1]); FG.c.push(dk, dk, dk); FG.u.push(u, h + o * .6); }
        if (prev >= 0) for (let q = 0; q < 4; q++) FG.i.push(prev + q, b + q, b + q + 1, prev + q, b + q + 1, prev + q + 1);
        prev = b; u += st * ds;
      }
      if (!baja) for (let i = 0; i < N; i += Math.max(1, Math.round(4 / ds))) if (fenceOn(i, s)) put('poste_valla', i, s * (V[i] + .58), { lod: 60, cull: 320 });
    }
    if (pz) { // valla sobre el muro de boxes
      const i0 = Math.round((pz.noseM + 6) / ds), i1 = Math.round((pz.innerB - 4) / ds), s = pz.side, w = pz.wallIn + .3; let prev = -1, u = 0;
      for (let i = i0; i <= i1; i += st) { const j = wrap(i), f = F(j, s), b = FG.p.length / 3, dk = dark[j]; for (const [o, h] of PF) { const A = P(j, s * (w - o * .8)); FG.p.push(A[0], A[1] + Math.max(1.02, h), A[2]); FG.n.push(f[0], 0, f[1]); FG.c.push(dk, dk, dk); FG.u.push(u, h + o * .6); } if (prev >= 0) for (let q = 0; q < 4; q++) FG.i.push(prev + q, b + q, b + q + 1, prev + q, b + q + 1, prev + q + 1); prev = b; u += st * ds; }
      if (!baja) for (let i = i0; i <= i1; i += Math.max(1, Math.round(4 / ds))) put('poste_valla', i, s * w, { lod: 60, cull: 320, sz: .8 });
    }
    if (FG.i.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(FG.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(FG.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(FG.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(FG.c, 3)); g.setIndex(FG.i);
      const m = new THREE.Mesh(g, fenceMaterial()); m.name = 'mundo_valla'; m.renderOrder = 4; m.receiveShadow = false; m.matrixAutoUpdate = false; group.add(m);
    }
  }

  // ================================================= BOXES
  if (pz) {
    if (!baja) utileria();
    const s = pz.side, bt = C(ID.body || '#d5d8dc'), teams = TEAMS.slice(0, 11), nM = NG + pz.nx, boxRow = [];
    for (let k = 0; k < nM; k++) {
      const m = pz.bodyA + (k + .5) * MOD, i = m2i(m), g = k - pz.x0, tm = g >= 0 && g < NG ? teams[g] : null, lat = s * (pz.face + 1.2);
      put('garaje', i, lat, { color: tm ? tm.c1 : '#8b9097', lod: 52, cull: 2500 }); if (!HT.sinPaddock) put('paddock', i, lat, { color: ID.canopy || '#e6e8ea', lod: 90, cull: 3500 });
      if (k % 2 && !HT.sinPaddock) put('bandera', i, lat - s * 2.6, { dy: 9.6, color: ['#c1121f', '#1c4f9c', '#e0a800', '#1f7a3d', '#e8590c', '#5a2a8a'][(k >> 1) % 6], lod: 80, cull: 900 });
      const [x, , z] = P(i, lat + s * 5.5); occ.push({ x, z, r: 9 }); void bt;
      const f = F(i, s), [sx, sy, sz] = P(i, s * (pz.face - .06)); sign(sx, sy + 3.98, sz, f[0], f[1], 7.2, .92, tm ? SIGN.equipo(g) : SIGN.fu);
      if (tm) {
        put('muro_equipo', i, s * (pz.wallIn + .75), { back: 1, sz: .8, color: tm.c1, lod: 60, cull: 900 });
        for (const q of [-.25, .25]) if (!baja || q < 0) put('pit_equipo', m2i(m + q * MOD), s * (pz.face + .4), { color: tm.c1, lod: 40, cull: 420 });
        boxRow.push(g);
      }
      if (k % 2 === 0) { const [cx, , cz] = P(i, s * (pz.face + 22)); if (free2(cx, cz, 4)) { put(k % 4 ? 'camion' : 'motorhome', i, s * (pz.face + 23), { back: 1, color: tm ? tm.c1 : '#d9dbde' }); occ.push({ x: cx, z: cz, r: 8 }); } }
    }
    if (!HT.sinPaddock) for (const [m, e] of [[pz.bodyA - 3, 0], [pz.bodyB + 3, 1]]) put('paddock_fin', m2i(m), s * (pz.face + 1.2), { color: ID.canopy || '#e6e8ea', sx: e ? 1 : 1 });
    { const [x, , z] = P(m2i(pz.bodyB + 16), s * (pz.face + 9)); if (freeAt(x, z, 1) && !HT.sinTorre) { put('torre', m2i(pz.bodyB + 16), s * (pz.face + 9), { color: ID.body || '#d5d8dc', cull: 6000 }); occ.push({ x, z, r: 8 }); } }
    // señalización de entrada y salida
    { const i = m2i(pz.inM), n = [-tan[i].x, -tan[i].z]; for (const q of [-1, 1]) { const [x, y, z] = P(i, q < 0 ? s * (half + 1) : s * (pz.vis[i] - .5)); if (q > 0) { along('cartel', i, s * (pz.vis[i] - .6), -1); const [a, b, d] = P(i, s * (pz.vis[i] - .6)); sign(a + n[0] * .03, b + 1.02, d + n[1] * .03, n[0], n[1], 1.3, 1.3, SIGN.lim); } void x; void y; void z; }
      const j = m2i(pz.a - 45), nn = [-tan[j].x, -tan[j].z], lat = s * (vw(s)[j] - .9); along('cartel', j, lat, -1); const [a, b, d] = P(j, lat); sign(a + nn[0] * .03, b + 1.02, d + nn[1] * .03, nn[0], nn[1], 1.3, 1.3, SIGN.box);
      const k = m2i(pz.innerB + 4), n3 = [-tan[k].x, -tan[k].z], l3 = s * (pz.vis[k] - .8); along('cartel', k, l3, -1); const [a3, b3, d3] = P(k, l3); sign(a3 + n3[0] * .03, b3 + 1.02, d3 + n3[1] * .03, n3[0], n3[1], 1.3, 1.3, SIGN.sal); }
    along('coche_seg', m2i(pz.bodyA - 9), s * (pz.face - 1.4), 1, {}); // coche de seguridad preparado
    // pintura del carril
    const PG = G.kpaint, ln = (m0, m1, l0, l1, col) => { const a = Math.round(m0 / ds), b = Math.round(m1 / ds); let pr = null; for (let k = a; k <= b; k += 2) { const i = wrap(k), f = typeof l0 === 'function' ? l0(k * ds) : [l0, l1], A = P(i, s * f[0], .075), B = P(i, s * f[1], .075), r = [PG.v(...A, 0, 0, col.r, col.g, col.b), PG.v(...B, 0, 0, col.r, col.g, col.b)]; if (pr) PG.quadF(pr[0], pr[1], r[1], r[0], 0, 1, 0); pr = r; } };
    if (!urbano) ln(pz.noseM + 4, pz.innerB - 6, half + .95, half + 2.45, C(suelo === 'desierto' ? '#8a7148' : '#3d5420'));   // franja de césped artificial
    const wh = C('#d8d8d2'), am = C('#d6b100'), rd = C('#a8121c'); ln(pz.noseM - 4, pz.innerB + 6, half + 3.75, half + 3.87, wh); ln(pz.bodyA - 6, pz.bodyB + 6, pz.lat + 1.55, pz.lat + 1.67, am);
    ln(pz.a + 4, pz.noseM - 2, (m) => { const u = (m - pz.a) / (pz.noseM - pz.a); return [half + .5 + 3.1 * u * u, half + .64 + 3.1 * u * u]; }, 0, wh); ln(pz.innerB + 2, pz.outM + 30, (m) => { const u = 1 - (m - pz.innerB) / (pz.outM + 30 - pz.innerB); return [half + .4 + 3.2 * u * u, half + .54 + 3.2 * u * u]; }, 0, wh);
    for (const m of [pz.inM, pz.outM]) ln(m, m + 2 * ds, half + 3.9, half + 8, m === pz.inM ? rd : wh);
    // plazas de parada
    const bl = pz.box, bx = (m, a0, a1, l0, l1, col) => { const i = m2i(m), t = tan[i], q = [[a0, l0], [a0, l1], [a1, l1], [a1, l0]].map(([a, l]) => { const [x, y, z] = P(i, s * l, .08); return PG.v(x + t.x * a, y, z + t.z * a, 0, 0, col.r, col.g, col.b); }); PG.quadF(q[0], q[1], q[2], q[3], 0, 1, 0); };
    for (let g = 0; g < NG; g++) { const col = C(teams[g]?.c1 || '#ffffff'); for (const q of [.25, .75]) { const m = pz.bodyA + (pz.x0 + g + q) * MOD; bx(m, -3.1, 3.1, bl - 1.35, bl - 1.25, wh); bx(m, -3.1, 3.1, bl + 1.25, bl + 1.35, wh); bx(m, 2.75, 2.95, bl - 1.25, bl + 1.25, wh); for (const a of [-1.9, 1.5]) for (const l of [-.95, .95]) bx(m, a - .28, a + .28, bl + l - .2, bl + l + .2, col); } }
  }

  // ================================================= PÓRTICO DE SALIDA
  {
    const i = 3, t = tan[i], lL = -vw(-1)[i] - 1.6, lR = (pz && pz.side > 0 ? pz.wallIn + .3 : vw(1)[i] + 1.6), lL2 = pz && pz.side < 0 ? -(pz.wallIn + .3) : lL, span = lR - lL2, mid = (lR + lL2) / 2, base = 7;
    for (const l of [lL2, lR]) along('portico_pie', i, l, -1, { cull: 4000 });
    const n = Math.ceil(span / 4), sc = span / (n * 4); for (let k = 0; k < n; k++) along('portico_viga', i, lL2 + (k + .5) * span / n, -1, { dy: base, sx: sc, cull: 4000 });
    along('pancarta', i, mid, -1, { dy: base + 2.3 }); { const [x, y, z] = P(i, mid); sign(x - t.x * .2, y + base + 2.42, z - t.z * .2, -t.x, -t.z, 11.6, 2.4, SIGN.gp); sign(x + t.x * .5, y + base + .25, z + t.z * .5, t.x, t.z, 9, 1.7, SIGN.fu); }
    along('semaforo', i, 0, -1, { dy: base - 2.85, cull: 1500 });
    const yaw = Math.atan2(-t.x, -t.z), [lx, ly, lz] = P(i, 0);
    for (let col = 0; col < 5; col++) {
      const m = new THREE.MeshStandardMaterial({ color: '#160304', emissive: '#ff1408', emissiveIntensity: 0, roughness: .35 }), P0 = [], I = [], Nn = [];
      for (let r = 0; r < 4; r++) { const cx = -2.4 + col * 1.2, cy = .42 + r * .62, b = P0.length / 3; P0.push(cx, cy, .36); Nn.push(0, 0, 1); for (let q = 0; q < 14; q++) { const a = q / 14 * Math.PI * 2; P0.push(cx + Math.cos(a) * .22, cy + Math.sin(a) * .22, .36); Nn.push(0, 0, 1); I.push(b, b + 1 + q, b + 1 + (q + 1) % 14); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P0, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setIndex(I);
      const me = new THREE.Mesh(g, m); me.position.set(lx, ly + base - 2.85, lz); me.rotation.y = yaw; me.name = 'mundo_semaforo'; group.add(me); track.startLights.push([m]);
      me.onBeforeRender = () => {}; me.frustumCulled = true;
    }
  }

  // ================================================= SEÑALIZACIÓN DE PISTA
  { // carteles de distancia
    const used = []; for (const [ia, dv] of vAp) {
      if (used.length >= 8 || dv < 22) break; if (used.some(j => c.circ(j, ia) * ds < 260)) continue; used.push(ia);
      let e = ia; for (let k = 0; k < 120 && Math.abs(track.curv[wrap(e - 1)]) > .0035; k++) e = wrap(e - 1); const s = track.curv[ia] > 0 ? -1 : 1;
      [300, 200, 100, 50].forEach((d, q) => { if (d === 300 && dv < 40) return; const i = wrap(e - Math.round(d / ds)); if (pitZone(i, s) || underpass[i] || tunel(i)) return; const w = vw(s)[i], out = w - track.halfAt[i] < 5, lat = s * (out ? w + .75 : Math.min(w - 1, track.halfAt[i] + 5)), nx = -tan[i].x, nz = -tan[i].z, dy = out ? .75 : 0; along('cartel', i, lat, -1, { dy }); const [x, y, z] = P(i, lat, dy); sign(x + nx * .03, y + 1.02, z + nz * .03, nx, nz, 1.3, 1.3, SIGN.dist(q)); });
    }
  }
  { // puestos de comisarios con panel luminoso, cámaras y grúas
    const step = Math.round((urbano ? 210 : 260) / ds); let k = 0; track.marshal = [];
    for (let i = Math.round(150 / ds); i < N; i += step, k++) {
      if (underpass[i] || tunel(i, .015)) continue; let s = k % 2 ? 1 : -1; if (pitZone(i, s)) s = -s; if (pitZone(i, s)) continue; const V = vw(s)[i], [x, , z] = P(i, s * (V + 2.9));
      if (freeAt(x, z, -3.5) && !inWater(x, z, 2)) { put('comisario', i, s * (V + 2.5), { cull: 700 }); occ.push({ x, z, r: 3 }); }
      along('panel_luz', i, s * (V + .75), -1, { dy: .55, cull: 900 }); track.marshal.push({ i, s });
      if (k % 3 === 0) { const j = wrap(i + Math.round(40 / ds)), [tx, , tz] = P(j, s * (V + 4.5)); if (!pitZone(j, s) && free2(tx, tz, -1.5)) { put('torre_tv', j, s * (vw(s)[j] + 4), {}); occ.push({ x: tx, z: tz, r: 3 }); } }
      if (k % 4 === 1 && !urbano) { const j = wrap(i + Math.round(22 / ds)), [tx, , tz] = P(j, s * (V + 6)); if (free2(tx, tz, 1)) { along(k % 8 === 1 ? 'grua' : 'coche', j, s * (vw(s)[j] + 6), 1, { color: '#e8a413' }); occ.push({ x: tx, z: tz, r: 5 }); } }
    }
  }
  { // publicidad: lonas en la barrera (tramos) y vallas elevadas
    let br = def.id.length;
    for (const s of [-1, 1]) {
      const V = vw(s); let i = s > 0 ? 3 : 0;
      while (i < N - 4) {
        const L = 6 * (1 + (br * 7 % 3 === 0 ? 1 : 0)), n = Math.round(L / ds), run = 5 + (br * 5) % 5; br++;
        for (let q = 0; q < run && i < N - n; q++, i += n) {
          let bad = false; for (let k = 0; k <= n; k++) if (band[s][wrap(i + k)] || (pitZone(wrap(i + k), s)) || tunel(wrap(i + k))) bad = true; if (bad) continue;
          const R = SIGN.marca(br), y0 = .06, y1 = 1.16, du = (R[2] - R[0]) / n;      // por tramos: la placa sigue la curva del muro
          for (let k = 0; k < n; k++) { const j = wrap(i + k), j2 = wrap(i + k + 1), f = F(j, s), A = P(j, s * (V[j] - .015)), B = P(j2, s * (V[j2] - .015)); if (s < 0) quad(A, B, y0, y1, [R[0] + du * k, R[1], R[0] + du * (k + 1), R[3]], f[0], f[1]); else quad(B, A, y0, y1, [R[2] - du * (k + 1), R[1], R[2] - du * k, R[3]], f[0], f[1]); }
        }
        if (!recta(wrap(i))) i += Math.round(((br * 13) % 7 < 4 ? 12 : 54) / ds);
      }
    }
    if (pz) { // cara de pista del muro de boxes
      for (let m = pz.noseM + 2, k = 0; m < pz.innerB - 8; m += 8, k++) { const i = m2i(m), j = m2i(m + 7.9), s = pz.side, f = F(i, s), A = P(i, s * (pz.wallIn - .015)), B = P(j, s * (pz.wallIn - .015)), r = k % 5 === 4 ? SIGN.fu : SIGN.marca((k / 5 | 0) * 2 + 1); s < 0 ? quad(A, B, .12, .98, r, f[0], f[1]) : quad(B, A, .12, .98, r, f[0], f[1]); }
    }
    const step = Math.round(300 / ds); for (let i = Math.round(220 / ds), k = 0; i < N; i += step, k++) {
      const s = Math.abs(track.curv[i]) > .002 ? (track.curv[i] > 0 ? -1 : 1) : k % 2 ? 1 : -1; if (pitZone(i, s) || underpass[i] || tunel(i, .02)) continue; const [x, y, z] = P(i, s * (vw(s)[i] + 6)); if (!free2(x, z, 1.5)) continue;
      let nx = -side[i].x * s * .85 - tan[i].x * .6, nz = -side[i].z * s * .85 - tan[i].z * .6; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl; const gy = Math.min(y, track.heightAt(x, z)) - .1; K.put('valla_publi', x, gy, z, nx, nz, { cull: 1500 }); sign(x + nx * .2, gy + 3.42, z + nz * .2, nx, nz, 11.9, 2.96, SIGN.marca(k * 5 + 2)); occ.push({ x, z, r: 7 });
    }
  }
  if (!geo) { // puentes publicitarios
    const cand = [], nB = baja ? 1 : 3, ch = []; for (let i = 0; i < N; i += 3) { let ok = true; for (let k = -16; k <= 16 && ok; k += 2) { const j = wrap(i + k); if (Math.abs(track.curv[j]) > .003 || underpass[j] || pitZone(j, 1) || pitZone(j, -1) || tunel(j, .02)) ok = false; } if (ok && c.circ(i, 0) * ds > 330) cand.push(i); }
    for (let t = 0; t < 40 && ch.length < nB && cand.length; t++) {
      const i = cand[Math.floor((t * .6180339 + .13) % 1 * cand.length)]; if (ch.some(j => c.circ(i, j) * ds < 700)) continue; ch.push(i); const lL = -vw(-1)[i] - 1.5, lR = vw(1)[i] + 1.5, sp = lR - lL, n = Math.ceil(sp / 4), base = 7.05, ti = tan[i];
      for (const l of [lL, lR]) along('portico_pie', i, l, -1); for (let k = 0; k < n; k++) along('portico_viga', i, lL + (k + .5) * sp / n, -1, { dy: base, sx: sp / n / 4 });
      const nb = Math.max(1, Math.round(sp / 9.2)), bw = sp / nb; for (const f of [-1, 1]) for (let b = 0; b < nb; b++) { const [x, y, z] = P(i, lL + bw * (b + .5)); sign(x + ti.x * f * .74, y + base - .05, z + ti.z * f * .74, ti.x * f, ti.z * f, bw - .1, 2.35, SIGN.marca(ch.length * 3)); }
    }
  }
  { // detalle humano: carpas, coches aparcados, banderas junto a las gradas y el paddock
    const n = { baja: 14, media: 34, alta: 60, ultra: 80 }[quality] * (geo ? .6 : 1); const cols = ['#e8e8e6', '#1d1f23', '#7c828a', '#8e1720', '#1f3f7a', '#c7c9cc', '#3b4b3f'];
    for (let k = 0, t = 0; k < n && t < n * 8; t++) {
      const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1; if (pitZone(i, s) || tunel(i, .02) || underpass[i]) continue; const d = vw(s)[i] + 12 + R() * 34, [x, , z] = P(i, s * d); if (!free2(x, z, 7)) continue; k++; const gy = track.heightAt(x, z), ty = R();
      if (ty < (geo ? 0 : .35)) { const nc = 3 + Math.floor(R() * 5); for (let q = 0; q < nc; q++) { const px = x + tan[i].x * (q - nc / 2) * 2.9, pz2 = z + tan[i].z * (q - nc / 2) * 2.9; K.put('coche', px, track.heightAt(px, pz2), pz2, tan[i].x, tan[i].z, { color: cols[Math.floor(R() * 7)], cull: 420, lod: 40 }); } }
      else if (ty < .75) { for (let q = 0; q < 3; q++) { const px = x + tan[i].x * (q - 1) * 5.8, pz2 = z + tan[i].z * (q - 1) * 5.8; K.put('carpa', px, track.heightAt(px, pz2), pz2, ...F(i, s), { color: ['#f0f0ee', seats[0], '#f0f0ee'][q], cull: 700 }); } }
      else K.put('banderas', x, gy, z, ...F(i, s), { cull: 900 }); occ.push({ x, z, r: 9 });
    }
  }

  // ================================================= FOCOS (antes que los edificios, para reservar sitio)
  track.lamps = [];
  if (night || dusk) {
    const gap = Math.round((urbano ? 30 : baja ? 58 : 48) * (dusk ? 1.6 : 1) / ds);
    for (let i = Math.round(gap / 2), k = 0; i < N; i += gap, k++) {
      if (tunel(i, 0)) continue; let s = k % 2 ? 1 : -1; const f0 = F(i, s); void f0; const pzHere = pitZone(i, s), w = pzHere ? pz.face + 13.5 : vw(s)[i], big = !urbano, f = F(i, s), off = big ? 3.4 : 1.1; const [x, y, z] = P(i, s * (w + off));
      put(big ? 'mastil' : 'mastil_urbano', i, s * (w + off), { cull: baja ? 1200 : 4000, lod: 90, dy: -.2 }); const h = big ? 24 : 10.8, r = big ? .9 : 3.4; track.lamps.push({ i, s, x: x + f[0] * r, y: y + h, z: z + f[1] * r, fx: f[0], fz: f[1], big }); occ.push({ x, z, r: 1.2 });
    }
  }

  // ================================================= HITOS Y EDIFICIOS
  const bb = (n) => kitGeo(n).boundingBox, cx = c.cx, cz = c.cz;
  const place = (name, x, z, dx, dz, o = {}) => { const b = bb(name), r = Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z) / 2 * (o.s || 1); if (!freeAt(x, z, r * (o.tight || .8)) || (!o.water && inWater(x, z, r * .7 + 4))) return false; const gy = (o.water ? waterLevel : Math.min(track.heightAt(x, z), track.heightAt(x + r * .5, z), track.heightAt(x - r * .5, z), track.heightAt(x, z + r * .5), track.heightAt(x, z - r * .5))) - (o.sink ?? .3); K.put(name, x, gy, z, dx, dz, o); occ.push({ x, z, r: r * .85 }); return true; };
  if (geo) buildGeo({ ...c, vw, pitZone }, K, geo);
  if (!geo && D.noria && !HT.noria) { const i0 = def.id === 'suzuka' ? Math.round(N * .03) : Math.round(N * .5); fuera: for (const s of [pz ? -pz.side : 1, pz ? pz.side : -1]) for (let di = 0; di < 5; di++) for (let d = 95; d < 520; d += 30) { const i = wrap(i0 + di * Math.round(120 / ds)), [x, , z] = P(i, s * d); if (place('noria', x, z, ...F(i, s), { cull: 9000, tight: .7 })) break fuera; } }
  if (!geo && D.hotel && !HT.hotel) { const i0 = Math.round(N * .8); h2: for (let di = 0; di < 9; di++) for (const s of [1, -1]) for (const e of [22, 34, 50]) { const i = wrap(i0 + di * Math.round(60 / ds)), [x, , z] = P(i, s * (vw(s)[i] + e)); if (place('hotel', x, z, ...F(i, s), { cull: 9000, tight: .45 })) break h2; } }
  const Qb = c.Q.build;
  if (!geo && D.med) { // fachadas alineadas a la calle, en dos filas, y laderas
    const cols = ['#f0e2c4', '#e6c48e', '#e3b19a', '#efe3b0', '#f2eee4', '#e7c2b4', '#d8c8a8'];
    for (const s of [-1, 1]) for (let i = 0; i < N;) { const nm = 'edif_med' + Math.floor(R() * 4), b = bb(nm), w = b.max.x * 2, j = wrap(i + Math.round(w / 2 / ds)), e = vw(s)[j] + 7 + b.max.z + (R() < .25 ? 6 : 0), [x, , z] = P(j, s * e); if (!pitZone(j, s) && place(nm, x, z, ...F(j, s), { color: cols[Math.floor(R() * 7)], cull: 2600, lod: 100, tight: .52, sink: 2 })) i += Math.round((w + 1 + (R() < .2 ? 10 : 0)) / ds); else i += Math.round(8 / ds); }
    const n = 170 * Qb; for (let k = 0, t = 0; k < n && t < n * 7; t++) { const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1, [x, , z] = P(i, s * (vw(s)[i] + 40 + R() * R() * 420)); if (place('edif_med' + Math.floor(R() * 4), x, z, ...F(i, s), { color: cols[Math.floor(R() * 7)], cull: 5000, lod: 60, sink: 6 })) k++; }
  }
  if (!geo && D.torres && !HT.torres) { // centro urbano: cerca de la pista en los urbanos y perfil lejano en los demás
    const near = def.id === 'marinabay', n = D.torres * (.5 + .5 * Qb), a0 = R() * 6.28, cols = ['#cfd8e2', '#b9c6d2', '#e0e0e2', '#a9b8c6'];
    for (let k = 0, t = 0; k < n && t < n * 9; t++) {
      let x, z, dx, dz; if (near && t % 5 < 3) { const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1; [x, , z] = P(i, s * (vw(s)[i] + 26 + R() * R() * 330)); [dx, dz] = F(i, s); } else { const a = a0 + (R() - .5) * (near ? 5 : 1.5), rd = c.inner * (near ? .8 : .9) + R() * 900; x = cx + Math.cos(a) * rd; z = cz + Math.sin(a) * rd; dx = Math.cos(a + 3); dz = Math.sin(a + 3); }
      const nn = track.nearest(x, z, 6), dist = nn.i >= 0 ? nn.d : 200, nm = 'edif_torre' + (dist < 60 ? (R() < .5 ? 1 : 3) : Math.floor(R() * 4)); if (place(nm, x, z, dx, dz, { color: cols[Math.floor(R() * 4)], cull: 9000, lod: 170, s: dist < 60 ? .55 + R() * .2 : .7 + R() * .6, sink: 3, tight: .85 })) k++;
    }
  }
  const scatter = (name, n, d0, d1, o = {}) => { if (geo && name !== 'grua') return; n = Math.round(n * (.4 + .6 * Qb)); for (let k = 0, t = 0; k < n && t < n * 14; t++) { const i = Math.floor(R() * N), s = R() < .5 ? -1 : 1, d = vw(s)[i] + d0 + R() * (d1 - d0), [x, , z] = P(i, s * d); if (place(name, x, z, ...F(i, s), { ...o, color: o.cols ? o.cols[Math.floor(R() * o.cols.length)] : o.color })) k++; } };
  if (D.casas) scatter('casa', D.casas, 45, 260, { cols: D.casa, cull: 1800, sink: .5 });
  if (D.naves) scatter('nave', D.naves, 40, 320, { cols: ['#c9cdd1', '#9aa3ab', '#b7bdb2'], cull: 2500, sink: .5 });
  if (D.molinos) scatter('aerogenerador', D.molinos, 260, 900, { cull: 9000, tight: .3, sink: 1 });
  if (D.gruas) scatter('grua', D.gruas, 14, 30, { color: '#e8a413' });
  if (D.med || urbano && suelo === 'prado') scatter('casa', 6, 60, 260, { cols: D.casa || ['#e2d5bd'], cull: 1500 });
  if (!geo && aguas.length && (D.barcos || D.velas)) { // amarres junto a la orilla
    const n = ((D.barcos || 0) + (D.velas || 0)) * (.4 + .6 * Qb); for (let k = 0, t = 0; k < n && t < n * 60; t++) { const a = aguas[t % aguas.length], x = Math.max(a.x0, cx - c.inner) + R() * (Math.min(a.x1, cx + c.inner) - Math.max(a.x0, cx - c.inner)), z = Math.max(a.z0, cz - c.inner) + R() * (Math.min(a.z1, cz + c.inner) - Math.max(a.z0, cz - c.inner)), wd = waterD(x, z); if (wd > -9 || wd < -230 && R() < .8 || track.heightAt(x, z) > waterLevel - .4) continue; const yaw = R() < .75 ? .3 : R() * 6; if (place(R() * n < (D.velas || 0) || R() < .3 ? 'velero' : 'barco', x, z, Math.sin(yaw), Math.cos(yaw), { water: 1, sink: 0, s: .8 + R() * 1.1, cull: 2500, tight: .7 })) k++; }
  }

  // ================================================= VEGETACIÓN Y DETALLE CERCANO
  const flora = buildForest({ ...c, freeAt, inWater, geo, D, seed: def.id.charCodeAt(1) * .37, vw, pitZone });
  const near = baja ? null : buildNearDetail({ ...c, vw, pitZone, band });

  // ================================================= MALLAS
  if (night) K.lit = (x, z) => { const n = track.nearest(x, z, 5), d = n.i >= 0 ? n.d : 300; return .1 + .9 * Math.exp(-Math.max(0, d - 26) / 38); };
  const km = kitMaterial(quality), bm = K.build(km); if (bm) group.add(bm);
  const ge = K.buildGente(quality); if (ge) { if (night) ge.material.color.multiplyScalar(.72); ge.material.emissiveIntensity = night ? .05 : dusk ? .12 : .2; group.add(ge); }
  { // banderas del país anfitrión y de los equipos con más hinchada
    const E = [['#C8102E', '#F2C400'], ['#FF8000', '#111418'], ['#00A19B', '#0B0D10'], ['#0B1D51', '#E10A1E'], ['#00594F', '#C8E000']], PAIS = { imola: [['#008C45', '#F4F5F0', '#CD212A'], ['#C8102E', '#C8102E'], ['#C8102E', '#F2C400']], monza: [['#008C45', '#F4F5F0', '#CD212A'], ['#C8102E', '#C8102E'], ['#C8102E', '#F2C400']], montecarlo: [['#CE1126', '#FFFFFF']], silverstone: [['#0A2A6B', '#C8102E'], ['#FFFFFF', '#C8102E']], spa: [['#111111', '#F3D02F', '#D21034'], ['#FF7A00', '#FF7A00']], suzuka: [['#FFFFFF', '#C8102E'], ['#FFFFFF', '#FFFFFF']], interlagos: [['#009739', '#FEDD00'], ['#FEDD00', '#012169']], marinabay: [['#EF3340', '#FFFFFF']], sakhir: [['#FFFFFF', '#CE1126']], albertpark: [['#012169', '#FFCD00'], ['#00843D', '#FFCD00']], montreal: [['#D80621', '#FFFFFF', '#D80621']], zandvoort: [['#FF7A00', '#FF7A00'], ['#AE1C28', '#21468B'], ['#FF7A00', '#111418']], yasmarina: [['#00732F', '#FFFFFF'], ['#EF3340', '#111111']] }[def.id] || [];
    const bz = K.buildBanderas(quality, [...PAIS, ...PAIS, ...PAIS, ...E], R); if (bz) { bz.material.userData.luz.value = night ? .3 : dusk ? .5 : .68; group.add(bz); }
  }
  if (SG.i.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(SG.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(SG.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(SG.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(SG.c, 3)); g.setIndex(SG.i); g.computeBoundingSphere();
    const at = signAtlas(TEAMS), m = new THREE.MeshStandardMaterial({ map: at, vertexColors: true, roughness: .55, metalness: 0, emissive: '#ffffff', emissiveMap: at, emissiveIntensity: night ? .32 : dusk ? .14 : .02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    m.userData.ownEnv = .7; const me = new THREE.Mesh(g, m); me.name = 'mundo_rotulos'; me.receiveShadow = true; me.matrixAutoUpdate = false; group.add(me);
  }
  WU.uNight.value = night ? 1 : dusk ? .75 : 0; WU.uGlow.value = night ? 1 : 1.2;
  let first = true;
  track.updateWorld = (cam, dt) => { if (first) buildHorizonte(c); K.update(cam.position, first); geo?.update(cam.position, first); flora.update(cam, first); near?.update(cam, first); first = false; WU.uTime.value += dt; };
  if (geo) geo.D = geo.ocupa = null;   // sólo hacían falta para construir
  track.kit = K; void M; void S; void surf;
}
