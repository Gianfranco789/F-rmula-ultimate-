// FORMULA ULTIMATE — Entorno real de cada circuito (game/assets/geo/<id>.json, sacado de OpenStreetMap con tools/trazados/entorno.py).
//  · loadGeo(def)   → carga sólo el circuito elegido. Si falla, el circuito se queda con el entorno genérico de worldBuilder.js.
//  · prepGeo(c)     → decodifica, calcula la orilla exacta y el mapa de ocupación (para que nada se plante encima de una casa o del agua)
//  · buildGeo(c, K) → edificios (planta y altura reales, fachada procedural sin texturas), agua, muelles, calles, puentes, muros, barcos y coches
// Todo se apoya en la altura real del terreno (track.heightAt) y baja un zócalo en las laderas.
// Datos: © colaboradores de OpenStreetMap, licencia ODbL 1.0 (ver LICENSES/OPENSTREETMAP.md).
import { conLuz } from './luzHorneada.js';
import * as THREE from 'three';
import { WU, KitGeo, fin, regKitGeo, DESK } from './worldKit.js';
import { recortar, esferaDe, enFila } from './recorte.js';
import { groundMaterial } from './roadSurface.js';
import { waterNormalTexture } from './textures.js';
import { OMITIR } from './geoOmitir.js';

// ---------------------------------------------------------------- carga
const BASE = new URL('../assets/geo/', import.meta.url).href;
let ultimo = null;
// circuitos junto a mar, lago o río grande: trackBuilder no deja el terreno por debajo de la lámina de agua (tema.cotaAgua)
const AGUA_ABIERTA = new Set(['montecarlo', 'marinabay', 'albertpark', 'montreal', 'yasmarina', 'zandvoort']);
export async function loadGeo(def) {
  if (!def?.id) return null;
  try {
    if (ultimo?.id !== def.id) {
      const ac = typeof AbortController === 'function' ? new AbortController() : null, tm = ac && setTimeout(() => ac.abort(), 15000);
      const r = await fetch(BASE + def.id + '.json', ac ? { signal: ac.signal } : undefined); if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); clearTimeout(tm); if (j.v !== 1 || !j.ed) throw new Error('formato'); ultimo = j;
    }
    def.geo = ultimo; def.tema = { ...def.tema, agua: null, cotaAgua: AGUA_ABIERTA.has(def.id) };      // el agua real sustituye a la aproximada
    return ultimo;
  } catch (e) { console.warn('[geo]', def.id, e?.message || e); return null; }
}

// ---------------------------------------------------------------- lectura de las tiras (enteros de longitud variable, 64 letras)
const COD = new Uint8Array(128); 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.split('').forEach((c, i) => { COD[c.charCodeAt(0)] = i; });
class Tira {
  constructor(t, u) { this.t = t || ''; this.k = 0; this.x = 0; this.z = 0; this.u = 1 / u; }
  get mas() { return this.k < this.t.length; }
  n() { let v = 0, m = 1; for (;;) { const c = COD[this.t.charCodeAt(this.k++)]; if (c < 32) return v + c * m; v += (c - 32) * m; m *= 32; } }
  i() { const v = this.n(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  p() { this.x += this.i(); this.z += this.i(); return [this.x * this.u, this.z * this.u]; }
  l() { const n = this.n(), o = []; for (let k = 0; k < n; k++) o.push(this.p()); return o; }
}
function leer(J, omit) {
  const U = J.u, D = { edificios: [], tribunas: [], agua: [], suelos: [], puentes: [], muros: [], arboles: [], coches: [], barcos: [], pantalanes: [] };
  { const t = new Tira(J.ed, U); let id = 0; while (t.mas) { const b = { st: t.n(), h: t.n() / 2, b: t.n() / 2 }, f = t.n(); b.tj = f & 3; b.f = f >> 2; b.th = t.n() / 2; const c = t.n(); b.col = c ? J.col[c - 1] : ''; id += t.i(); b.q = t.l(); b.id = id ? (id % 2 ? 'relation/' : 'way/') + Math.floor(id / 2) : ''; if (!omit.has(b.id) && b.q.length > 2) D.edificios.push(b); } }
  { const t = new Tira(J.tr, U); while (t.mas) { const ty = 'cat'[t.n()], ap = t.n(), [x, z] = t.p(), a = t.i() * Math.PI / 180; D.tribunas.push({ ty, ap, x, z, dx: Math.sin(a), dz: Math.cos(a), L: t.n() / U, F: t.n() / U }); } }
  const anillos = (s, k0) => { const t = new Tira(s, U), o = []; while (t.mas) { const k = t.n() - k0, n = t.n(), rs = []; for (let q = 0; q < n; q++) rs.push(t.l()); o.push({ k, rs }); } return o; };
  D.agua = anillos(J.ag, 0); D.suelos = anillos(J.su, 1);
  { const t = new Tira(J.pu, U); while (t.mas) D.puentes.push({ pie: t.n(), w: t.n(), cruza: t.n(), capa: t.n(), q: t.l() }); }
  { const t = new Tira(J.mu, U); while (t.mas) D.muros.push({ k: t.n(), h: t.n() / 4, q: t.l() }); }
  J.ar.forEach((s, n) => { const t = new Tira(s, U); while (t.mas) { const [x, z] = t.p(), v = t.n(); D.arboles.push([x, z, v % 8, .3 + (v >> 3) / 10, n]); } });
  { const t = new Tira(J.co, U); while (t.mas) { const [x, z] = t.p(), a = t.n() * Math.PI / 180; D.coches.push([x, z, Math.sin(a), Math.cos(a)]); } }
  { const t = new Tira(J.ba, U); while (t.mas) { const [x, z] = t.p(), a = t.i() * Math.PI / 180; D.barcos.push([x, z, Math.sin(a), Math.cos(a), t.n() / U]); } }
  { const t = new Tira(J.pi, U); while (t.mas) D.pantalanes.push(t.l()); }
  return D;
}

const area2 = (q) => { let a = 0; for (let i = 0, j = q.length - 1; i < q.length; j = i++) a += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return a / 2; };
const mezcla = (a, b, t) => a + (b - a) * t, H01 = (n) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- preparación: orilla con signo y ocupación
export function prepGeo(c) {
  const { track, quality } = c, J = track.def.geo; if (!J) return null;
  const D = leer(J, new Set(OMITIR[track.def.id] || [])), bx = track.box, M = 1100;
  const S = Math.max(bx.max.x - bx.min.x, bx.max.z - bx.min.z) + M * 2, ox = (bx.min.x + bx.max.x - S) / 2, oz = (bx.min.z + bx.max.z - S) / 2;
  const geo = { D, J, S, ox, oz, nombres: (J.nom || []).map(([id, nombre, x, z, ang, largo, ancho, alto, planta]) => ({ id, nombre, x, z, ang, largo, ancho, alto, planta: planta || null })), omitidos: OMITIR[track.def.id] || [] };
  // orilla: distancia con signo (negativa en el agua), recortada a ±16 m
  if (D.agua.length) {
    const n = quality === 'baja' ? 512 : 1024, px = S / n, T = new Uint8Array(n * n).fill(255), dm = new Float32Array(n * n).fill(16), den = new Uint8Array(n * n);
    const rs = D.agua.flatMap(a => a.rs);
    for (let j = 0; j < n; j++) { // relleno par-impar por filas
      const z = oz + (j + .5) * px, X = []; for (const r of rs) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const [xa, za] = r[k], [xb, zb] = r[i]; if ((za > z) !== (zb > z)) X.push(xa + (xb - xa) * (z - za) / (zb - za)); }
      X.sort((a, b) => a - b); for (let q = 0; q + 1 < X.length; q += 2) { const a = Math.max(0, Math.ceil((X[q] - ox) / px - .5)), b = Math.min(n - 1, Math.floor((X[q + 1] - ox) / px - .5)); for (let i = a; i <= b; i++) den[j * n + i] = 1; }
    }
    for (const r of rs) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
      const [xa, za] = r[k], [xb, zb] = r[i], ex = xb - xa, ez = zb - za, l2 = ex * ex + ez * ez || 1, L = Math.sqrt(l2), pasos = Math.max(1, Math.ceil(L / (px * 8)));
      for (let s = 0; s < pasos; s++) { // la arista por trozos: la caja de cada trozo es pequeña
        const x0 = Math.min(xa + ex * s / pasos, xa + ex * (s + 1) / pasos), x1 = Math.max(xa + ex * s / pasos, xa + ex * (s + 1) / pasos), z0 = Math.min(za + ez * s / pasos, za + ez * (s + 1) / pasos), z1 = Math.max(za + ez * s / pasos, za + ez * (s + 1) / pasos);
        const i0 = Math.max(0, Math.floor((x0 - 16 - ox) / px)), i1 = Math.min(n - 1, Math.ceil((x1 + 16 - ox) / px)), j0 = Math.max(0, Math.floor((z0 - 16 - oz) / px)), j1 = Math.min(n - 1, Math.ceil((z1 + 16 - oz) / px));
        for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) { const x = ox + (ii + .5) * px - xa, z = oz + (jj + .5) * px - za, t = Math.max(0, Math.min(1, (x * ex + z * ez) / l2)), d = Math.hypot(x - ex * t, z - ez * t), v = jj * n + ii; if (d < dm[v]) dm[v] = d; }
      }
    }
    for (let v = 0; v < n * n; v++) T[v] = Math.max(0, Math.min(255, Math.round(127.5 + (den[v] ? -1 : 1) * dm[v] * 7.9)));
    geo.sd = T; geo.sn = n;
  }
  geo.orilla = (x, z) => { if (!geo.sd) return 16; const n = geo.sn, a = Math.max(0, Math.min(n - 1, Math.floor((x - ox) / S * n))), b = Math.max(0, Math.min(n - 1, Math.floor((z - oz) / S * n))); return (geo.sd[b * n + a] - 127.5) / 7.9; };
  // ocupación en celdas de 3 m: edificios, tribunas y calzadas
  const oc = 3, on = Math.ceil(S / oc), O = new Uint8Array(on * on); geo.ocupa = O;
  const pinta = (q, v) => {
    let z0 = 1e9, z1 = -1e9; for (const p of q) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const j0 = Math.max(0, Math.floor((z0 - oz) / oc)), j1 = Math.min(on - 1, Math.floor((z1 - oz) / oc));
    for (let j = j0; j <= j1; j++) { const z = Math.min(z1 - .01, Math.max(z0 + .01, oz + (j + .5) * oc)), X = []; for (let i = 0, k = q.length - 1; i < q.length; k = i++) { const a = q[k], b = q[i]; if ((a[1] > z) !== (b[1] > z)) X.push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])); } X.sort((a, b) => a - b); for (let e = 0; e + 1 < X.length; e += 2) for (let i = Math.max(0, Math.floor((X[e] - ox) / oc)); i <= Math.min(on - 1, Math.floor((X[e + 1] - ox) / oc)); i++) O[j * on + i] |= v; }
  };
  for (const b of D.edificios) if (!b.f) pinta(b.q, 1);
  for (const t of D.tribunas) { const nx = -t.dz, nz = t.dx, h = t.L / 2; pinta([[t.x + nx * h, t.z + nz * h], [t.x - nx * h, t.z - nz * h], [t.x - nx * h - t.dx * t.F, t.z - nz * h - t.dz * t.F], [t.x + nx * h - t.dx * t.F, t.z + nz * h - t.dz * t.F]], 2); }
  for (const s of D.suelos) if (s.k === 0 || s.k === 1 || s.k === 6) pinta(s.rs[0].length && s.rs.length === 1 ? s.rs[0] : s.rs.flatMap((r, k) => [...r, r[0], ...(k ? [s.rs[0][0]] : [])]), 4);
  geo.ocupado = (x, z, r, mask = 7) => { r = Math.max(0, r); const i0 = Math.floor((x - r - ox) / oc), i1 = Math.floor((x + r - ox) / oc), j0 = Math.floor((z - r - oz) / oc), j1 = Math.floor((z + r - oz) / oc); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (i >= 0 && j >= 0 && i < on && j < on && O[j * on + i] & mask) return true; return false; };
  geo.tapa = pinta;
  return geo;
}

// el terreno no se dibuja donde hay agua: la orilla queda exacta aunque la malla del suelo sea gruesa
function recorteAgua(m, tex, geo) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    prev?.call(m, sh, r); if (!/vec3 vWP/.test(sh.fragmentShader)) return;
    sh.uniforms.tMar = { value: tex }; sh.uniforms.uMar = { value: new THREE.Vector3(geo.ox, geo.oz, 1 / geo.S) };
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D tMar; uniform vec3 uMar;\nvoid main() {\n if (texture2D(tMar, (vWP.xz - uMar.xy) * uMar.z).r < .5) discard;');
  };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + 'Mar';
}

// ---------------------------------------------------------------- material: fachadas calculadas en el sombreador (cero memoria de texturas)
// aS: [estilo, semilla, altura de planta × 25, probabilidad extra de luz] · aC: color (raíz) + luz de noche · uv: [módulos de ventana × 16, altura × 20]
const E_ = { med: 0, cristal: 1, bloque: 2, casa: 3, nave: 4, moderno: 5, lona: 6, ladrillo: 7, clasico: 8, liso: 9, plano: 10, teja: 11, tierra: 12, metal: 13 };
function materialGeo(quality) {
  const baja = quality === 'baja', m = baja ? new THREE.MeshLambertMaterial({ emissive: '#000000' }) : new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, emissive: '#000000' }); m.userData.ownEnv = .85;
  m.onBeforeCompile = (sh) => {
    if (!baja) conLuz(sh, { a: 0, f: .7, fuera: 2 });
    sh.uniforms.uNight = WU.uNight; sh.uniforms.uWet = WU.uWet;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC, aS; varying vec2 vU; varying vec4 vC; flat varying vec4 vS; varying vec3 vGP, vGN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = uv * vec2(.0625, .05); vC = vec4(aC.rgb * aC.rgb, aC.a); vS = aS; vGP = (modelMatrix * vec4(position, 1.)).xyz; vGN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vU; varying vec4 vC; flat varying vec4 vS; varying vec3 vGP, vGN; uniform float uNight, uWet; float gR = .85; vec3 gE = vec3(0.);
      float gH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float gN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gH(i), gH(i+vec2(1,0)), f.x), mix(gH(i+vec2(0,1)), gH(i+vec2(1,1)), f.x), f.y); }
      float gB(float a, float b, float x, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
      // lo que devuelve un vidrio: cielo arriba, ciudad de enfrente (recortada e irregular) abajo
      vec3 reflejo(vec3 n, float s, out float fr){
        vec3 v = normalize(vGP - cameraPosition); fr = .06 + .94 * pow(1. - clamp(abs(dot(v, n)), 0., 1.), 4.); vec3 r = reflect(v, n); r.xz += (gH(vec2(s, s * 1.3)) - .5) * .05; float az = atan(r.x, r.z), skyl = .07 + .2 * gH(vec2(floor(az * 17.), 4.)) * gH(vec2(floor(az * 5.), 9.));
        vec3 cielo = mix(vec3(.62, .7, .78), vec3(.2, .36, .62), smoothstep(.0, .75, r.y)), ciudad = mix(vec3(.2, .19, .18), vec3(.36, .33, .29), gH(vec2(floor(az * 17.), 2.))) * (.7 + .3 * step(.5, fract(r.y * 40.)));
        return mix(ciudad, cielo, smoothstep(skyl - .012, skyl + .012, r.y)) * mix(1., .035, uNight);
      }
      vec3 fachada(){
        float st = floor(vS.x + .5), sd = vS.y * .37, fh = max(vS.z * .04, 1.); vec3 c = vC.rgb; vec2 u = vU;
        if (st < 8.5 && st != 6.) {
          vec2 q = vec2(u.x, u.y / fh), id = floor(q), f = fract(q); vec2 a = fwidth(q) * .75 + 1e-4; float lej = clamp(max(a.x, a.y) * 2.2 - .5, 0., 1.);
          vec4 w = vec4(.35, .65, .16, .8); float p = .3, bajo = step(id.y, .5) * step(0., u.y);   // hueco de la ventana y probabilidad de luz
          if (st == 1.) { w = vec4(.05, .95, .2, .97); p = .3; } else if (st == 2.) { w = vec4(.16, .84, .3, .86); p = .34; } else if (st == 5.) { w = vec4(.04, .96, .34, .84); p = .34; }
          else if (st == 8.) { w = vec4(.33, .67, .16, .84); p = .22; } else if (st == 4.) { w = vec4(.1, .9, .74, .9); p = .15; }
          float r = gH(id + sd), r2 = gH(id.yx * 1.7 + sd + 9.1), hay = 1.;
          if (st == 3. || st == 7.) hay = step(.34, r2); if (st == 4.) hay = step(.7, gH(vec2(sd, 3.1)));
          if (bajo > .5 && (st < 2.5 || st == 5.) && fh > 2.6) { w = vec4(.09, .91, .04, .74); p = .6; hay = step(.2, r2); }   // planta calle: escaparates y portales
          float v = gB(w.x, w.y, f.x, a.x) * gB(w.z, w.w, f.y, a.y) * hay, cub = (w.y - w.x) * (w.w - w.z) * (st == 3. || st == 7. ? .66 : st == 4. ? .3 : 1.); v = mix(v, cub, lej) * step(0., u.y);
          float marco = (1. - lej) * hay * step(0., u.y);
          if (st == 0.) { // persianas y cornisa de cada planta
            vec3 pc = sd < 20. ? vec3(.2, .33, .28) : sd < 44. ? vec3(.62, .63, .6) : sd < 60. ? vec3(.3, .18, .1) : sd < 78. ? vec3(.33, .44, .52) : vec3(.5, .46, .36); pc *= .86 + .14 * step(.5, fract(f.y * 9.)); float s = (gB(w.x - .17, w.x - .015, f.x, a.x) + gB(w.y + .015, w.y + .17, f.x, a.x)) * gB(w.z, w.w, f.y, a.y) * step(.5, id.y) * marco;
            c = mix(c, vec3(.72, .69, .62), gB(w.x - .04, w.y + .04, f.x, a.x) * gB(w.z - .05, w.w + .04, f.y, a.y) * step(.5, id.y) * marco * .8); c = mix(c, pc, s * .9); c *= 1. - .2 * gB(.93, .99, f.y, a.y) * marco; c = mix(c, c * 1.12, gB(.0, .06, f.y, a.y) * marco);
          } else if (st == 2.) { c = mix(c, c * 1.18, gB(-.1, .13, f.y, a.y) * (1. - lej)); c *= 1. - .16 * step(.5, fract(id.x * .5)) * (1. - lej); }
          else if (st == 8.) { c *= 1. + .1 * gB(-.1, .1, f.x, a.x) * (1. - lej); c *= 1. - .22 * gB(.9, .97, f.y, a.y) * marco; }
          else if (st == 7.) { c *= .9 + .16 * gH(floor(vec2(u.x * 14. + floor(u.y * 13.) * .5, u.y * 13.))) * (1. - lej) + .08 * lej; }
          else if (st == 4.) { float k = fract(u.x * 9.); c *= 1. - .12 * smoothstep(.55, .9, k) * (1. - clamp(fwidth(u.x) * 14., 0., 1.)); }
          else if (st == 1.) { c = mix(c, c * .62, v * .35); }
          vec3 vid = st == 1. ? mix(vec3(.02, .035, .05), vC.rgb * .32, .6) : vec3(.022, .03, .038); vid *= .75 + .7 * r2;
          vid = mix(vid, vid * .8 + .01, lej); float cort = step(.62, r) * (1. - step(8.5, st)) * (st == 1. ? .12 : .4); vid = mix(vid, vec3(.3, .28, .24), cort * (1. - lej * .5));
          // hueco con fondo: dintel y jamba en sombra, carpintería, y el vidrio refleja el cielo y la calle
          vec2 g = vec2((f.x - w.x) / (w.y - w.x), (f.y - w.z) / (w.w - w.z)); float cerca = 1. - lej, somb = (1. - .62 * smoothstep(st == 1. ? .97 : .86, 1., g.y)) * (1. - .45 * smoothstep(.12, .0, g.x));
          float hojas = st == 1. ? 1. : bajo > .5 ? 3. : st == 5. || st == 2. ? 2. : 2., mx = abs(fract(g.x * hojas) - .5), bx = a.x / (w.y - w.x) * hojas, marcoV = smoothstep(.455 - bx, .455 + bx, mx), marcoH = st == 0. || st == 8. || st == 3. || st == 7. ? 1. - smoothstep(.02, .035 + a.y * 2., abs(g.y - .62)) : 0.;
          float fr; vec3 rf = reflejo(normalize(vGN), r * 37. + id.y, fr); vid = mix(vid, rf, clamp(fr * 1.15 + (st == 1. ? .3 : .10), 0., .85) * (1. - cort * .75));
          vec3 carp = st == 1. ? vC.rgb * .5 : st == 0. || st == 8. ? vec3(.6, .57, .5) : vec3(.12, .13, .14); if (st == 0. && sd > 60.) carp = vec3(.3, .2, .12); vid = mix(vid, carp, max(marcoV, marcoH) * cerca * (bajo > .5 ? .55 : .85)); vid *= mix(1., somb, cerca);
          // locales a la calle: cartel sobre la vidriera y toldo de color
          if (bajo > .5 && fh > 2.6 && (st < 2.5 || st == 5.)) { float loc = floor(id.x / 2.), rl = gH(vec2(loc, sd)), ban = gB(.77, .94, f.y, a.y) * step(.25, rl) * cerca; float rc = fract(rl * 7.3) * 6.; vec3 cl = rc < 1. ? vec3(.02, .07, .045) : rc < 2. ? vec3(.12, .018, .02) : rc < 3. ? vec3(.02, .035, .09) : rc < 4. ? vec3(.55, .5, .4) : rc < 5. ? vec3(.02) : vec3(.3, .14, .05); c = mix(c, cl, ban); float let = step(.45, gH(vec2(floor(u.x * 9.), loc))) * gB(.815, .895, f.y, a.y) * step(.12, fract(id.x * .5 + f.x * .5)) * step(fract(id.x * .5 + f.x * .5), .85); c = mix(c, rc >= 3. && rc < 4. ? vec3(.06, .05, .04) : vec3(.72, .66, .52), let * ban); gE += (cl * .5 + vec3(.5, .42, .3) * let) * ban * uNight * .8;
            vid = mix(vid, vec3(.5, .38, .24) * (.35 + .65 * gH(floor(vec2(u.x * 5., f.y * 7.)) + sd)), .35 * cerca * (1. - fr)); }
          c = mix(c, vid, v); gR = mix(.86, st == 1. ? .08 : .16, v * (1. - cort * .8));
          c = mix(c, c * .72, cerca * hay * step(0., u.y) * gB(w.x, w.y, f.x, a.x) * gB(w.z - .07, w.z - .005, f.y, a.y) * step(st, 8.5) * (st == 1. ? 0. : 1.) * step(.5, id.y));   // sombra bajo el alféizar
          float lj2 = clamp(max(a.x, a.y) * .7 - .5, 0., 1.), luz = mix(step(1. - p, r), mix(step(1. - p * .5, gH(floor(q / vec2(3., 1.)) + sd)) * .55, p * .16, lj2), lej); vec3 tono = mix(vec3(1., .66, .32), vec3(.82, .9, 1.), step(st == 1. ? .45 : .82, r2)); gE += tono * v * luz * (.35 + .85 * r2) * uNight * (st == 1. ? .75 : .95);
          if (u.y < 0.) { c = mix(vC.rgb, vec3(.34, .33, .3), .6) * (.85 + .2 * gN(u * vec2(5., 1.7))); }
          c *= .9 + .16 * gN(vec2(u.x * .7 + sd, u.y * .21)); c *= mix(.74, 1., smoothstep(-.5, 4.5, u.y));
        } else if (st == 11.) { float k = fract(u.y * 2.9), af = clamp(fwidth(u.y) * 5., 0., 1.); c *= 1. - .26 * smoothstep(.6, 1., k) * (1. - af); c *= .84 + .3 * gN(u * vec2(2., 3.)); gR = .8; }
        else if (st == 12.) { c *= .72 + .5 * gN(u * vec2(3.1, .9)) ; gR = .97; }
        else if (st == 13.) { gR = .35; }
        else { c *= .86 + .22 * gN(u * vec2(1.3, .35)); gR = st == 6. ? .55 : .9; }
        c *= vC.a * (1. - .2 * uWet); gE *= .35 + .65 * vC.a; gE += c * vec3(1., .74, .46) * .5 * exp(-max(u.y, 0.) / 7.) * uNight * step(st, 9.5) + vC.rgb * .012 * uNight;   // resplandor de las farolas al pie
        gR = mix(gR, gR * .55, uWet); return c; }`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = fachada();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;');
  };
  m.customProgramCacheKey = () => 'fuGeo' + (baja ? 0 : 1);
  return m;
}

// ---------------------------------------------------------------- acumulador por celdas
const CEL = 170;
class Celda {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.s = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, w, k) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.u.push(Math.max(-32700, Math.min(32700, Math.round(u * 16))), Math.max(-32700, Math.min(32700, Math.round(w * 20)))); this.c.push(k.c[0], k.c[1], k.c[2], k.l); this.s.push(k.st, k.sd, k.fh, 0); return this.p.length / 3 - 1; }
  // cuadrilátero a-b-c-d con la normal dada (se corrige el sentido)
  q(A, B, C, D, n, uv, k) {
    const a = this.v(...A, ...n, ...uv[0], k), b = this.v(...B, ...n, ...uv[1], k), c = this.v(...C, ...n, ...uv[2], k), d = this.v(...D, ...n, ...uv[3], k); this.t(a, b, c, n); this.t(a, c, d, n);
  }
  t(a, b, c, n) { const P = this.p, ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0) this.i.push(a, b, c); else this.i.push(a, c, b); }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Int16Array(this.u), 2));
    g.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true)); g.setAttribute('aS', new THREE.BufferAttribute(new Uint8Array(this.s), 4)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1)); return g;
  }
}
const _k = new THREE.Color(), _k2 = new THREE.Color(), _hsl = {};
const tinta = (hex, k = 1) => { _k.set(hex); return [_k.r, _k.g, _k.b].map(v => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v * k)) * 255)))); };

// ---------------------------------------------------------------- carácter de cada ciudad (paletas aproximadas, tomadas de la arquitectura local)
const CREMA = ['#ead9b4', '#e6c896', '#dfb088', '#efe2c0', '#f0e8d8', '#e2bba2', '#d9c39a', '#e8d2a4', '#f2ead6'], CLARO = ['#dcdcd8', '#cfd2d3', '#e4e2dc', '#c4c8ca', '#d6d0c4'], TEJA = ['#a8583a', '#b5654a', '#96503a', '#bb7450'], PIZ = ['#5b5f66', '#6a6d72', '#4e5258'];
const PAL = {
  montecarlo: { 0: CREMA, 5: ['#e4ddcf', '#d8d4c8', '#cfd0cc'], 8: ['#efe2c4', '#ead7b0'], tejado: TEJA, azotea: ['#b9b0a2', '#a9a094', '#c4a78c'] },
  marinabay: { 1: ['#5f7d92', '#6e8796', '#8aa0ac', '#55707f', '#93a7a3', '#7b8791'], 2: ['#c9ccce', '#b5babd', '#d5d0c6', '#a9afb3'], 5: ['#c4c8ca', '#b2b9be', '#d8d8d4'], 8: ['#e6e2d6', '#dcd2bc', '#efece2'], tejado: ['#9c5238', '#7d4a3a'], azotea: ['#8e9194', '#a2a5a6'] },
  interlagos: { 2: ['#d9d2c2', '#c9b79c', '#c8c9c6', '#d4a883'], 3: ['#d8b08a', '#c98d68', '#ddd3bf', '#a9bcc0', '#d6c08c', '#b5654a', '#c9c9c4'], 4: ['#b9bcbc', '#a7abab'], tejado: ['#a4583c', '#8d8780', '#9a5a42'], azotea: ['#9d978d', '#8b8780'] },
  albertpark: { 1: ['#7f9299', '#6b8089', '#97a3a4'], 2: ['#d4cfc3', '#b9a48c', '#c6c8c6', '#a57f66'], 3: ['#c9b49a', '#b5795c', '#ded6c6', '#a8a39a'], 7: ['#a35f46', '#b0705a', '#c2a68a'], tejado: ['#7d4c3c', '#6f7072', '#8c8f90', '#a05a42'], azotea: ['#a5a5a0', '#b7b4ac'] },
  montreal: { 2: ['#b48a70', '#c9c4b8', '#9c8272'], 3: ['#a8684e', '#c4b8a4', '#d8d4ca'], 5: ['#cfd2d2', '#b9bfc2', '#dad6cc'], tejado: ['#5c5a58', '#6e6259'], azotea: ['#9b9c9a', '#b2b2ae'] },
  imola: { 2: ['#e0b98a', '#d39a6c', '#e8d6b0', '#c9805a', '#e6dcc8'], 3: ['#e0b98a', '#d9a878', '#ddd0b4'], 4: ['#b9bcbc', '#a7abab'], tejado: ['#a8583a', '#96503a', '#b56a48'], azotea: ['#a9a297', '#8f8b84'] },
  zandvoort: { 2: ['#c9bfae', '#a9785c', '#d9d6cd'], 7: ['#9a5a42', '#a9684c', '#8a5240', '#b98a6c', '#dcd8ce'], 5: ['#d2d4d4', '#c4bca8'], tejado: ['#a4553a', '#6b4a40', '#8a4a34', '#55585c'], azotea: ['#8f8f8c', '#a4a4a0'] },
  suzuka: { 3: ['#d6d4cc', '#c4b8a4', '#e0ddd4'], 4: ['#c3c9cc', '#aab6bd', '#d6d8d6', '#9fb0a8'], 5: ['#dcdedc', '#c9d0d3', '#e4dccc'], tejado: ['#5a6068', '#4f6a7c', '#7d5548'], azotea: ['#a6a8a6', '#95a59c'] },
  sakhir: { 4: ['#d8cba8', '#c9bd9e'], 5: ['#e4d8b8', '#dccba0', '#ece4cc'], 8: ['#ead9b0'], tejado: ['#d8c9a0'], azotea: ['#d2c5a2', '#c4b792'] },
  yasmarina: { 1: ['#7a96a4', '#8fa6ae'], 2: ['#dcd2bc', '#cfc2a6'], 5: ['#dfd9cb', '#cfd3d4', '#e6dfce'], tejado: ['#c9bb98'], azotea: ['#c9c2b0', '#b8b4a8'] },
  monza: { 3: ['#dcb98e', '#d2a282', '#e4d6ba'], 5: ['#d8d0c0', '#c9c4b8'], 2: ['#d8c4a4', '#cdb49a'], tejado: TEJA, azotea: ['#a8a196'] },
  silverstone: { 7: ['#a86a4c', '#b98a6a', '#b0a08c'], 4: ['#a9b2b8', '#8e979c', '#c4c8ca', '#6d7f8c'], 5: ['#d0d4d6', '#b4bcc2', '#e2e2de'], tejado: PIZ, azotea: ['#a5a8a8'] },
  spa: { 3: ['#d8d4cc', '#b7a894', '#c9b9a0', '#8f8878'], 5: ['#c9cbca', '#b0b3b3'], tejado: PIZ, azotea: ['#9a9c9a'] }
};
const DEF = { 0: CREMA, 1: ['#7f9299', '#6b8089'], 2: CLARO, 3: ['#d8cdb8', '#c9b49a', '#dcd8ce'], 4: ['#b9bec1', '#a4abaf', '#c9cbc8'], 5: CLARO, 6: ['#e8e9e8', '#d4d8da'], 7: ['#a35f46'], 8: ['#e2d9c4', '#d6cdb8'], tejado: TEJA, azotea: ['#a4a49e', '#94958f'] };
const PLANTA = [3.2, 3.9, 3.05, 2.9, 5.2, 3.7, 4, 2.9, 4.6], MODULO = [3.1, 1.7, 3.4, 3.2, 5, 3, 4, 3, 3.4];

// ---------------------------------------------------------------- yate a motor (casco, cubiertas y franja de cristal), 30 m
function yate() {
  const K = new KitGeo(), W = fin('#f2f2ee', .3), G = fin('#0d141b', .1), A = fin('#8a6a48', .7), S = [-15, -10, -3, 4, 10, 13.5, 15.6], B = [3, 3.3, 3.4, 3.2, 2.2, 1.0, .05];
  const cas = (y0, y1, k0, k1, m) => { for (const s of [-1, 1]) for (let i = 0; i < S.length - 1; i++) { const a = [S[i], y0, s * B[i] * k0], b = [S[i + 1], y0, s * B[i + 1] * k0], c = [S[i + 1] * 1.02, y1 + (i > 2 ? .35 : 0), s * B[i + 1] * k1], d = [S[i] * (i ? 1.02 : 1), y1 + (i > 3 ? .35 : 0), s * B[i] * k1], v = [a, b, c, d].map(p => K.v(...p, .25, .1, s, m)); s > 0 ? K.q(v[0], v[1], v[2], v[3]) : K.q(v[1], v[0], v[3], v[2]); } };
  cas(-.6, 2.1, .8, 1, W); { const L = S.map((x, i) => [x * (i ? 1.02 : 1), B[i]]); for (let i = 0; i < L.length - 1; i++) { const y = i > 2 ? 2.35 : 2.08, v = [[L[i][0], y, -L[i][1]], [L[i][0], y, L[i][1]], [L[i + 1][0], y, L[i + 1][1]], [L[i + 1][0], y, -L[i + 1][1]]].map(p => K.v(...p, 0, 1, 0, i < 2 ? A : W)); K.q(v[0], v[1], v[2], v[3]); } const v = [[-15, -.6, -2.4], [-15, -.6, 2.4], [-15, 2.1, 3], [-15, 2.1, -3]].map(p => K.v(...p, -1, 0, 0, W)); K.q(v[0], v[1], v[2], v[3]); }
  const caja = (x0, x1, y0, y1, z, inc, m) => { const P = [[x0, y0, -z], [x1, y0, -z], [x1, y0, z], [x0, y0, z], [x0 + inc * .3, y1, -z * .9], [x1 - inc, y1, -z * .9], [x1 - inc, y1, z * .9], [x0 + inc * .3, y1, z * .9]]; for (const [f, n] of [[[0, 1, 5, 4], [0, 0, -1]], [[2, 3, 7, 6], [0, 0, 1]], [[1, 2, 6, 5], [.9, .3, 0]], [[3, 0, 4, 7], [-1, 0, 0]], [[4, 5, 6, 7], [0, 1, 0]]]) { const v = f.map(i => K.v(...P[i], ...n, m)); K.q(v[3], v[2], v[1], v[0]); } };
  caja(-9, 7, 2.1, 2.7, 2.7, .3, W); caja(-8.6, 6.6, 2.7, 3.7, 2.65, 1.4, G); caja(-10.5, 5.6, 3.7, 4.3, 2.75, .8, W); caja(-6, 3.4, 4.3, 5.2, 2.2, 1.5, G); caja(-8, 2.6, 5.2, 5.6, 2.35, .7, W); caja(-3.4, -.6, 5.6, 7.2, .35, .9, W);
  return K.build();
}

// ---------------------------------------------------------------- construcción
export function buildGeo(c, K, geo) {
  const { track, quality, night, dusk, waterLevel, P, cx, cz, outer, M, G } = c, { pts, N, ds, half } = track, id = track.def.id, baja = quality === 'baja', hq = quality === 'alta' || quality === 'ultra', group = track.group;
  const D = geo.D, H = track.heightAt, pal = PAL[id] || {}, pick = (k, r) => { const a = pal[k] || DEF[k] || DEF[5]; return a[Math.floor(r * a.length) % a.length]; };
  const celdas = new Map(), detalle = new Map(), cel = (x, z, m = celdas) => { const k = Math.floor(x / CEL) + ',' + Math.floor(z / CEL); let v = m.get(k); if (!v) { v = new Celda(); v.x = (Math.floor(x / CEL) + .5) * CEL; v.z = (Math.floor(z / CEL) + .5) * CEL; m.set(k, v); } return v; };
  const muroEn = (i, x, z) => { const s = track.side[i], l = (x - pts[i].x) * s.x + (z - pts[i].z) * s.z; return c.vw(l > 0 ? 1 : -1)[i]; };
  const cercaD = (x, z, r = 16) => { const n = track.nearest(x, z, r); return n.i < 0 ? { d: 420, i: -1 } : n; }, luzD = (d) => night ? .06 + .94 * Math.exp(-Math.max(0, d - 18) / 48) : 1, L255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const tun = c.tema.tunel, enTunel = (i) => tun && i / N > tun[0] - .004 && i / N < tun[1] + .004;
  const esCerca = [];     // fachadas junto a la pista, para balcones y cornisas

  // ================================================= EDIFICIOS
  let nEd = 0; const lejos = baja ? 480 : 1e9;
  D.edificios.forEach((b, nb) => {
    let q = b.q; const n = q.length; let mx = 0, mz = 0; for (const p of q) { mx += p[0] / n; mz += p[1] / n; }
    const nn = cercaD(mx, mz), dT = nn.d; if (dT > lejos && b.h < 25) return;
    if (!b.f && dT < 90) { // el pasillo del juego manda: si el muro se movió, la fachada se retranquea
      let mov = 0; q = q.map(([x, z]) => { const k = track.nearest(x, z, 3); if (k.i < 0) return [x, z]; const w = muroEn(k.i, x, z) + .9; if (k.d >= w) return [x, z]; mov++; const f = w / Math.max(.5, k.d); return [pts[k.i].x + (x - pts[k.i].x) * f, pts[k.i].z + (z - pts[k.i].z) * f]; }); if (mov > n * .6 || Math.abs(area2(q)) < 12) return;
    }
    let g0 = 0, gm = 1e9; for (const [x, z] of q) { const h = H(x, z); g0 += h / n; gm = Math.min(gm, h); } gm = Math.min(gm, H(mx, mz));
    const r = H01(nb + 1), r2 = H01(nb * 3.1 + 7), sd = Math.floor(H01(nb * 7.7) * 255); let yb = g0 + b.b, y0 = b.b ? yb : gm - 1.2, top = g0 + b.h, v0 = g0;
    if (b.f && nn.i >= 0) { y0 = yb = pts[nn.i].y + (enTunel(nn.i) ? 6.9 : 7.6); top = Math.max(top, y0 + 3.4); v0 = y0; }
    const st = b.st, C = cel(mx, mz), lz = L255(luzD(dT)); let hex = /^#([\da-f]{3}|[\da-f]{6})$/.test(b.col) || b.col in THREE.Color.NAMES ? b.col : '';
    if (hex) { _k.set(hex).getHSL(_hsl); hex = '#' + _k.setHSL(_hsl.h, Math.min(_hsl.s, .42), Math.min(.86, Math.max(.22, _hsl.l))).lerp(_k2.set(pick(st, r)), .35).getHexString(); }   // color etiquetado en OSM, sin estridencias
    const col = tinta(hex || pick(st, r), .9 + r2 * .16), alto = top - v0, nf = Math.max(1, Math.round(alto / PLANTA[st])), fh = Math.min(10, alto / nf), k = { st, c: col, l: lz, sd, fh: Math.round(fh * 25) }, kr = { st: E_.plano, c: tinta(b.st === 4 || b.st === 6 ? (hex || pick(b.st, r)) : pick('azotea', r2), .62), l: lz, sd, fh: 0 };
    nEd++;
    if (st === E_.lona) { // cubierta abierta: lámina y pilares
      const y = Math.max(top, g0 + 3), e = .45, kl = { ...kr, st: E_.lona }; tapa(C, q, y, 1, kl); tapa(C, q, y - e, -1, { ...kl, c: tinta('#8c9094') }); faldon(C, q, y - e, y, kl);
      if (dT < 260 && !b.f) { let s = 0; for (let i = 0; i < n; i++) { const a = q[i], d = q[(i + 1) % n], l = Math.hypot(d[0] - a[0], d[1] - a[1]); for (let t = 0; t < l; t += 9) { if (++s > 40) break; poste(C, mezcla(a[0], d[0], t / l) * .97 + mx * .03, mezcla(a[1], d[1], t / l) * .97 + mz * .03, y - e, .16, { ...kl, st: E_.liso, c: tinta('#9aa0a4') }); } } }
      return;
    }
    let alero = top; const rh = b.tj && !b.f ? Math.min(b.th || 99, b.tj === 3 ? 12 : 4.2, alto * .45) : 0;
    const R = rh ? caja(q) : null, th = rh ? Math.max(1.1, Math.min(rh, b.th || R.w * .3)) : 0; if (rh) alero = top - th;
    for (let i = 0; i < n; i++) {
      const a = q[i], d = q[(i + 1) % n], ex = d[0] - a[0], ez = d[1] - a[1], l = Math.hypot(ex, ez); if (l < .3) continue; const nx = ez / l, nz = -ex / l, m = l < 1.6 ? 0 : Math.max(1, Math.round(l / MODULO[st])), u0 = 40 * (i % 3), kk = m ? k : { ...k, st: E_.liso };
      C.q([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], alero, d[1]], [a[0], alero, a[1]], [nx, 0, nz], [[u0, y0 - v0], [u0 + m, y0 - v0], [u0 + m, alero - v0], [u0, alero - v0]], kk);
      if (!baja && dT < 150 && l > 4 && !b.f) { const xm = (a[0] + d[0]) / 2, zm = (a[1] + d[1]) / 2, w = track.nearest(xm, zm, 3); if (w.i >= 0 && w.d < 62 && (pts[w.i].x - xm) * nx + (pts[w.i].z - zm) * nz > 0) esCerca.push({ a, d, nx, nz, l, m, v0, fh, nf, top: alero, st, k, r, r2 }); }
    }
    if (b.b || b.f) tapa(C, q, y0, -1, { ...kr, c: tinta('#7c7d7c') });
    if (!rh) { tapa(C, q, top, 1, kr); if (dT < 190 && !baja && Math.abs(area2(q)) > 130 && top - g0 > 6) for (let t = 0; t < 2; t++) { const x = mx + (H01(nb + t * 5) - .5) * 5, z = mz + (H01(nb * 2 + t) - .5) * 5; if (dentro(q, x, z)) cajon(C, x, z, 1.4 + r * 1.6, 1.3 + r2 * 1.4, top - .1, top + 1.5 + r * 1.4, r * 3, { ...kr, st: E_.liso, c: tinta('#b4b4ae') }); } }
    else tejado(C, R, alero, th, b.tj, { st: b.st === 4 ? E_.metal : E_.teja, c: tinta(b.st === 4 ? pick(4, r2) : pick('tejado', r2), .82), l: lz, sd, fh: 0 }, k, v0);
  });
  function tapa(C, q, y, s, k) { const ct = q.map(p => new THREE.Vector2(p[0], p[1])), tr = THREE.ShapeUtils.triangulateShape(ct, []), n = [0, s, 0], v = q.map(p => C.v(p[0], y, p[1], 0, s, 0, p[0] * .25 % 900, p[1] * .4 % 900, k)); for (const t of tr) C.t(v[t[0]], v[t[1]], v[t[2]], n); }
  function faldon(C, q, y0, y1, k) { for (let i = 0; i < q.length; i++) { const a = q[i], d = q[(i + 1) % q.length], l = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1; C.q([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]], [(d[1] - a[1]) / l, 0, -(d[0] - a[0]) / l], [[0, 0], [1, 0], [1, 1], [0, 1]], k); } }
  function cajon(C, x, z, a, b, y0, y1, yaw, k, tapaK = k) { // semiejes a (a lo largo de yaw) y b
    const s = Math.sin(yaw), o = Math.cos(yaw), q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [x + s * a * u + o * b * v, z + o * a * u - s * b * v]); if (area2(q) < 0) q.reverse();
    for (let i = 0; i < 4; i++) { const p = q[i], d = q[(i + 1) % 4], l = Math.hypot(d[0] - p[0], d[1] - p[1]); C.q([p[0], y0, p[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [p[0], y1, p[1]], [(d[1] - p[1]) / l, 0, -(d[0] - p[0]) / l], [[0, 0], [l / 3, 0], [l / 3, y1 - y0], [0, y1 - y0]], k); }
    C.q([q[0][0], y1, q[0][1]], [q[1][0], y1, q[1][1]], [q[2][0], y1, q[2][1]], [q[3][0], y1, q[3][1]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], tapaK);
  }
  function poste(C, x, z, y1, r, k) { const g = H(x, z) - .4; for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) C.q([x + nx * r - nz * r, g, z + nz * r + nx * r], [x + nx * r + nz * r, g, z + nz * r - nx * r], [x + nx * r + nz * r, y1, z + nz * r - nx * r], [x + nx * r - nz * r, y1, z + nz * r + nx * r], [nx, 0, nz], [[0, 0], [1, 0], [1, 3], [0, 3]], k); }
  function dentro(q, x, z) { let s = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > z) !== (q[j][1] > z) && x < (q[j][0] - q[i][0]) * (z - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) s = !s; return s; }
  function caja(q) { // rectángulo orientado según el lado más largo
    let m = 0, ux = 1, uz = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > m) { m = l; ux = (b[0] - a[0]) / l; uz = (b[1] - a[1]) / l; } }
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const [x, z] of q) { const a = x * ux + z * uz, b = -x * uz + z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    if (a1 - a0 < b1 - b0) return { ux: -uz, uz: ux, a0: b0, a1: b1, b0: -a1, b1: -a0, w: a1 - a0 }; return { ux, uz, a0, a1, b0, b1, w: b1 - b0 };
  }
  function tejado(C, R, y, h, tipo, k, kw, v0) {
    const e = .35, W = (a, b, yy) => [a * R.ux - b * R.uz, yy, a * R.uz + b * R.ux], bm = (R.b0 + R.b1) / 2, hw = R.w / 2 + e, nl = Math.hypot(h, hw), a0 = R.a0 - e, a1 = R.a1 + e, b0 = R.b0 - e, b1 = R.b1 + e;
    if (tipo === 3) { const rx = (R.a1 - R.a0) / 2, rz = R.w / 2, am = (R.a0 + R.a1) / 2; for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) { const f = (i, j) => { const t = i / 12 * 6.2832, p = j / 4 * 1.5708; return W(am + Math.cos(t) * Math.cos(p) * rx, bm + Math.sin(t) * Math.cos(p) * rz, y + Math.sin(p) * h); }, m = f(i + .5, j + .5), cc = W(am, bm, y); let n = [m[0] - cc[0], (m[1] - y) * (rx / h), m[2] - cc[2]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); C.q(f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1), n, [[0, 0], [1, 0], [1, 1], [0, 1]], { ...k, st: E_.metal }); } return; }
    const inset = tipo === 2 ? Math.min((a1 - a0) / 2 - .2, hw) : 0, r0 = a0 + inset, r1 = a1 - inset, L = a1 - a0;
    for (const s of [-1, 1]) { const b = s > 0 ? b1 : b0, n = [-R.uz * s * h / nl, hw / nl, R.ux * s * h / nl]; C.q(W(a0, b, y), W(a1, b, y), W(r1, bm, y + h), W(r0, bm, y + h), n, [[0, 0], [L / 2, 0], [L / 2 - inset / 2, nl], [inset / 2, nl]], k); }
    for (const [a, r, s] of [[a0, r0, -1], [a1, r1, 1]]) {
      if (tipo === 2) { const n = [R.ux * s * h / nl, hw / nl, R.uz * s * h / nl], v = [W(a, b0, y), W(a, b1, y), W(r, bm, y + h)].map((p, i) => C.v(...p, ...n, i, i === 2 ? nl : 0, k)); C.t(v[0], v[1], v[2], n); }
      else { const n = [R.ux * s, 0, R.uz * s], aa = a - s * e, v = [W(aa, R.b0, y - .05), W(aa, R.b1, y - .05), W(aa, bm, y + h - .05)].map(p => C.v(...p, ...n, 0, 6, { ...kw, st: E_.liso })); C.t(v[0], v[1], v[2], n); }
    }
  }

  // ================================================= BALCONES, CORNISAS Y TOLDOS (sólo junto a la pista y sólo de cerca)
  const tpB = { 0: .85, 2: .8, 5: .25, 1: 0, 8: .12, 3: .1, 7: .1 }; let nBal = 0;
  for (const e of esCerca) {
    const C = cel((e.a[0] + e.d[0]) / 2, (e.a[1] + e.d[1]) / 2, detalle), ux = (e.d[0] - e.a[0]) / e.l, uz = (e.d[1] - e.a[1]) / e.l, W = (t, o, y) => [e.a[0] + ux * t + e.nx * o, y, e.a[1] + uz * t + e.nz * o], n = [e.nx, 0, e.nz], kc = { ...e.k, st: E_.liso, c: tinta(e.st === 0 ? '#efe6d2' : '#d8d8d4', .95) }, kb = { ...e.k, st: E_.metal, c: tinta(e.st === 0 ? (e.r2 < .5 ? '#23282b' : '#e8e6de') : '#aeb8bd') }, uv4 = [[0, 2], [3, 2], [3, 3], [0, 3]];
    const losa = (t0, t1, o, y, g, kk) => { C.q(W(t0, o, y - g), W(t1, o, y - g), W(t1, o, y), W(t0, o, y), n, uv4, kk); C.q(W(t0, 0, y), W(t1, 0, y), W(t1, o, y), W(t0, o, y), [0, 1, 0], uv4, kk); C.q(W(t0, 0, y - g), W(t1, 0, y - g), W(t1, o, y - g), W(t0, o, y - g), [0, -1, 0], uv4, kk); };
    if (e.st !== 4 && e.st !== 6 && e.st !== 1) losa(-.15, e.l + .15, e.st === 0 || e.st === 8 ? .5 : .22, e.top + .12, .38, kc);
    if (e.m && e.r < tpB[e.st] && e.nf > 2 && nBal < (hq ? 4200 : 2200)) {
      const mw = e.l / e.m, corr = e.r2 < .42 || e.st === 2, o = e.st === 2 ? 1.35 : 1; // corrido o de una ventana
      for (let f = 1; f < e.nf; f++) { const y = e.v0 + f * e.fh + .06; if (y > e.top - 1.6) break; const tr = corr ? [[.25, e.l - .25]] : Array.from({ length: Math.min(e.m, 14) }, (_, i) => [i * mw + mw * .14, (i + 1) * mw - mw * .14]).filter((_, i) => (i + (e.r2 * 9 | 0)) % (e.r < .4 ? 2 : 1) === 0);
        for (const [t0, t1] of tr) { losa(t0, t1, o, y, .16, kc); const y1 = y + .98; if (e.st === 2 && e.r2 > .5) { C.q(W(t0, o, y), W(t1, o, y), W(t1, o, y1), W(t0, o, y1), n, uv4, kb); C.q(W(t0, o - .06, y), W(t1, o - .06, y), W(t1, o - .06, y1), W(t0, o - .06, y1), n.map(v => -v), uv4, kb); } else { C.q(W(t0, o, y1 - .08), W(t1, o, y1 - .08), W(t1, o, y1), W(t0, o, y1), n, uv4, kb); const nb = Math.min(40, Math.floor((t1 - t0) / (hq ? .32 : .5))); for (let i = 0; i <= nb; i++) { const t = t0 + (t1 - t0) * i / nb; C.q(W(t - .025, o, y), W(t + .025, o, y), W(t + .025, o, y1), W(t - .025, o, y1), n, uv4, kb); } } nBal++; if (e.st === 0 && H01(nBal * 1.7) < .16) losa(t0, t1, 1.35, y + 2.35, .28, { ...kc, c: tinta(['#c8553a', '#e8e2d0', '#3f6b57', '#d8a23a'][nBal % 4]) }); } }
    }
    if (e.m && (e.st === 0 || e.st === 5) && e.r2 > .35) losa(.4, e.l - .4, 1.5, e.v0 + Math.min(3.1, e.fh * .92), .32, { ...kc, c: tinta(['#9c2f2a', '#e6dfcd', '#2f5b4c', '#33506f', '#d9b04a'][Math.floor(e.r * 5)], .9) });
  }

  // ================================================= AGUA, MUELLES Y ORILLAS
  let tex = null; const lamina = [];
  if (D.agua.length) {
    tex = new THREE.DataTexture(geo.sd, geo.sn, geo.sn, THREE.RedFormat, THREE.UnsignedByteType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; tex.onUpdate = () => {};
    for (const m of [M.ground, M.runoff]) if (m) recorteAgua(m, tex, geo);
    const X0 = track.box.min.x - 1490, X1 = track.box.max.x + 1490, Z0 = track.box.min.z - 1490, Z1 = track.box.max.z + 1490, W = { p: [], u: [], i: [] }; let plano = false;
    const ORI = [{ a: 2.4, hex: '#b9b3a6', st: E_.liso }, { a: 3.6, hex: '#6d7a45', st: E_.tierra }, { a: 5, hex: '#8b8880', st: E_.tierra }, { a: 16, hex: '#d2bd8c', st: E_.tierra }];
    for (const a of D.agua) {
      const ext = a.rs[0]; let bajoH = 1e9, fuera = false; for (const [x, z] of ext) { bajoH = Math.min(bajoH, H(x, z)); if (x < X0 || x > X1 || z < Z0 || z > Z1) fuera = true; }
      const grande = fuera || Math.abs(area2(ext)) > 120000, y = grande ? waterLevel : Math.max(waterLevel, bajoH - .75); a.y = y; if (grande) plano = true;
      if (!grande) { const v2 = a.rs.map(r => r.map(p => new THREE.Vector2(p[0], p[1]))), tr = THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1)), b = W.p.length / 3; for (const r of v2) for (const p of r) { W.p.push(p.x, y, p.y); W.u.push(p.x / (outer * 2), -p.y / (outer * 2)); } for (const t of tr) { const [p, q, r] = t.map(i => [W.p[(b + i) * 3], W.p[(b + i) * 3 + 2]]), s = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); s < 0 ? W.i.push(b + t[0], b + t[1], b + t[2]) : W.i.push(b + t[0], b + t[2], b + t[1]); } }
      const o = ORI[a.k] || ORI[1];
      a.rs.forEach((r, ir) => { // borde: muro vertical y coronación, o talud
        const s0 = Math.sign(area2(r)) * (ir ? -1 : 1), Q = []; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(l / 12)); for (let k = 0; k < n; k++) Q.push([mezcla(p[0], q[0], k / n), mezcla(p[1], q[1], k / n)]); }
        const nor = Q.map((p, i) => { const a = Q[(i + Q.length - 1) % Q.length], b = Q[(i + 1) % Q.length], x = b[1] - a[1], z = -(b[0] - a[0]), l = Math.hypot(x, z) || 1; return [x / l * s0, z / l * s0]; });   // hacia tierra
        for (let i = 0; i < Q.length; i++) {
          const j = (i + 1) % Q.length, p = Q[i], q = Q[j]; if (p[0] < X0 || p[0] > X1 || p[1] < Z0 || p[1] > Z1) continue; const nd = track.nearest(p[0], p[1], 14), d = nd.i < 0 ? 380 : nd.d; if (baja && d > 370) continue;
          const C = cel(p[0], p[1]), n1 = nor[i], n2 = nor[j], k = { st: o.st, c: tinta(o.hex, night ? .8 : 1), l: L255(luzD(d)), sd: 0, fh: 0 }, lz = [-n1[0], 0, -n1[1]];
          if (a.k === 0) { const y1 = Math.max(y + .9, H(p[0], p[1]) + .12), y2 = Math.max(y + .9, H(q[0], q[1]) + .12), A = [p[0] + n1[0] * o.a, 0, p[1] + n1[1] * o.a], B = [q[0] + n2[0] * o.a, 0, q[1] + n2[1] * o.a]; A[1] = Math.max(y1 - 1.5, H(A[0], A[2]) + .1); B[1] = Math.max(y2 - 1.5, H(B[0], B[2]) + .1);
            C.q([p[0], y - 1, p[1]], [q[0], y - 1, q[1]], [q[0], y2, q[1]], [p[0], y1, p[1]], lz, [[0, -1], [4, -1], [4, y2 - y], [0, y1 - y]], { ...k, c: tinta('#8f8a7e', night ? .8 : 1) }); C.q([p[0], y1, p[1]], [q[0], y2, q[1]], B, A, [0, 1, 0], [[0, 0], [4, 0], [4, 2], [0, 2]], k);
          } else { const A = [p[0] + n1[0] * o.a, 0, p[1] + n1[1] * o.a], B = [q[0] + n2[0] * o.a, 0, q[1] + n2[1] * o.a]; A[1] = H(A[0], A[2]) + .1; B[1] = H(B[0], B[2]) + .1; const m1 = [p[0], mezcla(y, H(p[0], p[1]) + .15, a.k === 3 ? .25 : .7) + .1, p[1]], m2 = [q[0], mezcla(y, H(q[0], q[1]) + .15, a.k === 3 ? .25 : .7) + .1, q[1]], w = a.k === 3 ? 5 : 1.4, e1 = [p[0] - n1[0] * w, y - .5, p[1] - n1[1] * w], e2 = [q[0] - n2[0] * w, y - .5, q[1] - n2[1] * w]; C.q(m1, m2, B, A, [-n1[0] * .3, .95, -n1[1] * .3], [[0, 2], [4, 2], [4, 5], [0, 5]], k); C.q(e1, e2, m2, m1, [-n1[0] * .55, .8, -n1[1] * .55], [[0, 0], [4, 0], [4, 2], [0, 2]], { ...k, c: tinta(a.k === 1 ? '#5b5a44' : a.k === 3 ? '#b59f72' : '#6f6d68', night ? .8 : 1) }); }
        }
      });
    }
    if (plano) { const b = W.p.length / 3, R = outer; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { W.p.push(cx + x * R, waterLevel, cz + z * R); W.u.push((cx + x * R) / (R * 2), -(cz + z * R) / (R * 2)); } W.i.push(b, b + 2, b + 1, b, b + 3, b + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(W.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(W.p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(W.u, 2)); g.setIndex(W.i); g.computeBoundingSphere();
    if (!_ondas) { _ondas = waterNormalTexture(7); (_ondas.userData ||= {}).shared = true; } _ondas.repeat.set(240, 240);
    const claro = id === 'yasmarina' || id === 'montecarlo', wm = new THREE.MeshStandardMaterial({ color: night ? '#0b1720' : claro ? '#12404f' : id === 'interlagos' || id === 'montreal' ? '#1d3230' : '#16323a', roughness: .2, metalness: .02, normalMap: _ondas, normalScale: new THREE.Vector2(.22, .22), envMapIntensity: .55 });
    wm.tMar = tex; const w = new THREE.Mesh(g, wm); w.name = 'pista_agua'; w.renderOrder = 2; w.matrixAutoUpdate = false; group.add(w); lamina.push(w); track.animated.push((t) => { _ondas.offset.set(t * .004, t * .0025); });
  }
  const nivel = (x, z) => { for (const a of D.agua) if (dentro(a.rs[0], x, z)) return a.y; return waterLevel; };
  // pantalanes
  for (const q of D.pantalanes) { const m = q[0], y = nivel(m[0], m[1]) + .85, C = cel(m[0], m[1]), k = { st: E_.liso, c: tinta('#a39c8c'), l: L255(luzD(cercaD(m[0], m[1]).d)), sd: 0, fh: 0 }, r = area2(q) < 0 ? [...q].reverse() : q; tapa(C, r, y, 1, k); faldon(C, r, y - 1.2, y, k); }

  // ================================================= CALLES, ESTACIONAMIENTOS, CÉSPED, CANCHAS
  suelo(c, geo, group, night, baja, hq, luzD, tex);

  // ================================================= PUENTES Y PASARELAS
  geo.cruces = [];
  for (const b of D.puentes) {
    const Q = [b.q[0]]; for (let i = 1; i < b.q.length; i++) { const p = b.q[i - 1], q = b.q[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(l / 9)); for (let k = 1; k <= n; k++) Q.push([mezcla(p[0], q[0], k / n), mezcla(p[1], q[1], k / n)]); }
    const n = Q.length, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); const Lb = S[n - 1], ya = H(...Q[0]), yz = H(...Q[n - 1]), y = Q.map((_, i) => mezcla(ya, yz, S[i] / Lb) + .25);
    if (b.capa > 1 && !b.pie || b.cruza) { let c0 = -1, c1 = -1, yc = -1e9; for (let i = 0; i < n; i++) { const w = track.nearest(Q[i][0], Q[i][1], 2); if (w.i >= 0 && w.d < muroEn(w.i, ...Q[i]) + 2.5) { if (c0 < 0) c0 = i; c1 = i; yc = Math.max(yc, pts[w.i].y); } }
      const pen = b.pie ? .5 : .055, gal = b.pie ? 6.7 : 7.8; if (c0 >= 0) { geo.cruces.push({ i: track.nearest(...Q[(c0 + c1) >> 1], 3).i, pie: b.pie }); for (let i = 0; i < n; i++) y[i] = Math.max(y[i], yc + gal - Math.max(0, S[c0] - S[i], S[i] - S[c1]) * pen); if (b.pie) for (let i = 0; i < n; i++) y[i] = Math.max(y[i], yc + gal); } else if (!b.pie && Lb > 90) for (let i = 0; i < n; i++) y[i] = Math.max(y[i], mezcla(ya, yz, S[i] / Lb) + Math.min(6.5, Math.min(S[i], Lb - S[i]) * .06)); }
    for (let i = 0; i < n; i++) y[i] = Math.max(y[i], Math.min(H(...Q[i]) + .2, y[i] + 3));
    const w = b.pie ? Math.max(1.6, b.w / 2) : b.w / 2, gr = b.pie ? .45 : 1.1, off = Q.map((p, i) => { const a = Q[Math.max(0, i - 1)], d = Q[Math.min(n - 1, i + 1)], l = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1; return [-(d[1] - a[1]) / l, (d[0] - a[0]) / l]; });
    for (let i = 0; i < n - 1; i++) {
      const p = Q[i], q = Q[i + 1], C = cel(p[0], p[1]), dd = cercaD(p[0], p[1], 14).d, l = L255(luzD(dd)), kt = { st: E_.liso, c: tinta(b.pie ? '#b9bab6' : '#4a4c4e'), l, sd: 0, fh: 0 }, kc = { ...kt, c: tinta(b.pie ? '#c9ccce' : '#b5b3ab') }, uv = [[0, 0], [3, 0], [3, 1.5], [0, 1.5]], E = (j, s, h) => [Q[j][0] + off[j][0] * w * s, y[j] + h, Q[j][1] + off[j][1] * w * s];
      C.q(E(i, -1, 0), E(i + 1, -1, 0), E(i + 1, 1, 0), E(i, 1, 0), [0, 1, 0], uv, kt); C.q(E(i, -1, -gr), E(i + 1, -1, -gr), E(i + 1, 1, -gr), E(i, 1, -gr), [0, -1, 0], uv, kc);
      for (const s of [-1, 1]) { const nn = [off[i][0] * s, 0, off[i][1] * s], a = b.pie ? 1.15 : .85; C.q(E(i, s, -gr), E(i + 1, s, -gr), E(i + 1, s, a), E(i, s, a), nn, uv, kc); C.q(E(i, s * .96, 0), E(i + 1, s * .96, 0), E(i + 1, s * .96, a), E(i, s * .96, a), nn.map(v => -v), uv, kc); }
      if (!b.pie && i % 3 === 1 && y[i] - H(...p) > 3.2) { const wn = track.nearest(p[0], p[1], 3); if (wn.i < 0 || wn.d > muroEn(wn.i, ...p) + 1.6) for (const s of w > 5 ? [-.6, .6] : [0]) cajon(C, p[0] + off[i][0] * w * s, p[1] + off[i][1] * w * s, .55, .8, Math.min(H(...p), geo.orilla(...p) < 0 ? waterLevel : 1e9) - 1, y[i] - gr + .02, Math.atan2(off[i][0], off[i][1]), kc); }
    }
    if (b.pie && b.cruza) for (const e of [0, n - 1]) { const g = H(...Q[e]); if (y[e] - g > 2) cajon(cel(...Q[e]), Q[e][0], Q[e][1], w + .9, 2.4, g - .5, y[e] + 2.9, Math.atan2(off[e][0], off[e][1]), { st: E_.moderno, c: tinta('#cfd3d5'), l: 255, sd: 9, fh: 82 }, { st: E_.plano, c: tinta('#8f9396'), l: 255, sd: 0, fh: 0 }); }
  }

  // ================================================= MUROS Y SETOS
  for (const m of D.muros) for (let i = 1; i < m.q.length; i++) {
    const p = m.q[i - 1], q = m.q[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < .5) continue; const e = m.k === 1 ? .55 : .15, nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l, k = { st: m.k === 1 ? E_.tierra : E_.liso, c: tinta(m.k === 1 ? '#33421f' : id === 'montecarlo' ? '#b9a98c' : '#b1b0aa'), l: L255(luzD(cercaD(...p, 8).d)), sd: 0, fh: 0 }, ns = Math.ceil(l / 14);
    for (let s = 0; s < ns; s++) { const A = [mezcla(p[0], q[0], s / ns), mezcla(p[1], q[1], s / ns)], B = [mezcla(p[0], q[0], (s + 1) / ns), mezcla(p[1], q[1], (s + 1) / ns)], ha = H(...A), hb = H(...B), C = cel(...A), Lx = l / ns; for (const o of [-1, 1]) C.q([A[0] + nx * e * o, ha - .5, A[1] + nz * e * o], [B[0] + nx * e * o, hb - .5, B[1] + nz * e * o], [B[0] + nx * e * o, hb + m.h, B[1] + nz * e * o], [A[0] + nx * e * o, ha + m.h, A[1] + nz * e * o], [nx * o, 0, nz * o], [[0, 0], [Lx, 0], [Lx, m.h], [0, m.h]], k); C.q([A[0] - nx * e, ha + m.h, A[1] - nz * e], [B[0] - nx * e, hb + m.h, B[1] - nz * e], [B[0] + nx * e, hb + m.h, B[1] + nz * e], [A[0] + nx * e, ha + m.h, A[1] + nz * e], [0, 1, 0], [[0, 0], [Lx, 0], [Lx, 1], [0, 1]], k); }
  }
  if (id === 'marinabay') anderson(c, cel, luzD, geo);

  // ================================================= BARCOS Y COCHES (piezas instanciadas)
  if (D.barcos.length) { regKitGeo('yate', yate); D.barcos.forEach(([x, z, nx, nz, l], j) => { if (baja && j % 3) return; const y = nivel(x, z), vela = id === 'albertpark' || l < 13 && H01(j) < .55, nm = vela ? 'velero' : l > 15 || H01(j + 9) < .5 ? 'yate' : 'barco', s = l / { velero: 10.4, yate: 30, barco: 24.5 }[nm]; K.put(nm, x, y, z, -nz, nx, { s, cull: 1700, lod: 200 }); }); }
  { const cc = ['#e8e8e6', '#1d1f23', '#7c828a', '#8e1720', '#1f3f7a', '#c7c9cc', '#3b4b3f', '#b9bcc0'], pa = { baja: 5, media: 3, alta: 1, ultra: 1 }[quality]; D.coches.forEach(([x, z, dx, dz], j) => { if (j % pa) return; const f = H01(j * 1.3) < .5 ? 1 : -1; K.put('coche', x, H(x, z) + .04, z, dz * f, -dx * f, { color: cc[Math.floor(H01(j) * 8)], cull: 135, lod: 20 }); }); }

  // ================================================= LOTE
  const L = []; for (const [m, tipo] of [[celdas, 0], [detalle, 1]]) for (const C of m.values()) if (C.i.length) L.push([C.build(), C.x, C.z, tipo]);
  L.sort((a, b) => a[3] - b[3] || enFila(a[1], a[2]) - enFila(b[1], b[2]));      // celdas vecinas seguidas en el índice
  let bm = null, rec = null; const ids = [];
  if (L.length) {
    bm = new THREE.BatchedMesh(L.length, L.reduce((a, l) => a + l[0].attributes.position.count, 0), L.reduce((a, l) => a + l[0].index.count, 0), materialGeo(quality)); const I = new THREE.Matrix4(), E = new Float32Array(L.length * 4);
    for (const [g, x, z, t] of L) { const q = bm.addGeometry(g), k = bm.addInstance(q); esferaDe(bm, q, I, E, k); bm.setMatrixAt(k, I); ids.push({ k, x, z, t, on: true }); g.dispose(); }
    bm.frustumCulled = false; bm.sortObjects = false; bm.castShadow = !baja; bm.receiveShadow = !baja; bm.name = 'mundo_edificios'; rec = recortar(bm, E, () => 1); bm.matrixAutoUpdate = false; group.add(bm);
  }
  const vd = (hq ? 230 : 150) * (DESK && !baja ? 1.6 : 1) + CEL * .5; let t = 0;
  geo.info = { edificios: nEd, celdas: L.length, tri: L.reduce((a, l) => a + l[0].index?.count / 3 || a, 0), balcones: nBal };
  geo.update = (cam, all) => { if (!bm || !all && ++t % 8) return; for (const o of ids) if (o.t) { const v = Math.hypot(o.x - cam.x, o.z - cam.z) < vd; if (v !== o.on) { o.on = v; bm.setVisibleAt(o.k, v); all ? rec.sucio() : rec.cambio(); } } };
  track.geo = geo; return geo;
}
let _ondas = null;

// ---------------------------------------------------------------- suelos: cada polígono se corta con la malla del terreno para quedar pegado a ella
function suelo(c, geo, group, night, baja, hq, luzD, tex) {
  const { track, Q } = c, T = c.G.ground.p, H = track.heightAt, GR = Q.terrain, lr = track.landRect;
  let gx = null, gz = null; if (T.length >= (GR + 1) * (GR + 1) * 3 && Math.abs(T[0] - lr.x0) < .5 && Math.abs(T[2] - lr.z0) < .5) { gx = new Float32Array(GR + 1); gz = new Float32Array(GR + 1); for (let k = 0; k <= GR; k++) { gx[k] = T[k * 3]; gz[k] = T[k * (GR + 1) * 3 + 2]; } }
  if (!gx) { const n = 160, a = geo.ox, b = geo.oz, s = geo.S / n; gx = Float32Array.from({ length: n + 1 }, (_, k) => a + k * s); gz = Float32Array.from({ length: n + 1 }, (_, k) => b + k * s); }
  const n = gx.length - 1, busca = (A, v) => { let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= v) lo = m; else hi = m; } return lo; };
  // clase → [malla, color, altura sobre el terreno]
  const CL = [['a', '#8f9092', .1], ['a', '#a9a9a8', .085], ['h', '#ffffff', .03], ['s', '#ffffff', .05], ['a', '#c9c3b6', .02], ['h', '#d5f0c0', .06], ['a', '#4fc3e6', .12], ['a', '#e6d9c0', .07]];
  const B = { a: { p: [], c: [], i: [] }, h: { p: [], c: [], i: [] }, s: { p: [], c: [], i: [] } }, col = new THREE.Color(), corta = (P, ax, v, s) => { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[ax] - v) * s, db = (b[ax] - v) * s; if (da >= 0) o.push(a); if (da * db < 0) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; };
  const cache = new Map(), luz = (x, z) => { if (!night) return 1; const k = Math.round(x / 12) * 4096 + Math.round(z / 12); if (!cache.has(k)) { const nn = track.nearest(x, z, 8); cache.set(k, .1 + .9 * Math.exp(-Math.max(0, (nn.i < 0 ? 220 : nn.d) - 16) / 30)); } return cache.get(k); };
  // lejos de la pista el suelo pintado no se distingue desde el coche: se recorta por celdas según la calidad
  const lim = baja ? 190 : hq ? 1e9 : 300, lejC = new Map(), lejos = (a, b) => { if (lim > 1e8) return false; const k = a * 4096 + b; let v = lejC.get(k); if (v === undefined) { const nn = track.nearest((gx[a] + gx[a + 1]) / 2, (gz[b] + gz[b + 1]) / 2, Math.ceil((lim + 60) / 25)); lejC.set(k, v = nn.i < 0 || nn.d > lim); } return v; };
  const orden = [4, 2, 3, 5, 7, 1, 0, 6];
  for (const cl of orden) for (const s of geo.D.suelos) {
    if (s.k !== cl) continue; if (baja && (cl === 7 || cl === 5)) continue; const [mm, hex, dy] = CL[cl], m = B[mm]; col.set(hex); const v2 = s.rs.map(r => r.map(p => new THREE.Vector2(p[0], p[1]))), pl = v2.flat(), tr = THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1));
    const vk = new Map(), vert = (x, z, y) => { const k = Math.round(x * 20) + '|' + Math.round(z * 20); let v = vk.get(k); if (v === undefined) { v = m.p.length / 3; m.p.push(x, y + dy, z); const l = luz(x, z); m.c.push(Math.min(255, col.r * l * 255), Math.min(255, col.g * l * 255), Math.min(255, col.b * l * 255)); vk.set(k, v); } return v; };
    for (const t of tr) {
      const P = t.map(i => [pl[i].x, pl[i].y]); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      const a0 = busca(gx, x0), a1 = busca(gx, x1), b0 = busca(gz, z0), b1 = busca(gz, z1);
      for (let a = a0; a <= a1; a++) { let F = a0 === a1 ? P : corta(corta(P, 0, gx[a], 1), 0, gx[a + 1], -1); if (F.length < 3) continue;
        for (let b = b0; b <= b1; b++) { if (lejos(a, b)) continue; const E = b0 === b1 ? F : corta(corta(F, 1, gz[b], 1), 1, gz[b + 1], -1); if (E.length < 3) continue;
          // los dos triángulos de la celda comparten la diagonal (a,b)-(a+1,b+1)
          const X = gx[a], Z = gz[b], wx = gx[a + 1] - X, wz = gz[b + 1] - Z, h00 = H(X + .001, Z + .001), h10 = H(X + wx - .001, Z + .001), h11 = H(X + wx - .001, Z + wz - .001), h01 = H(X + .001, Z + wz - .001);
          for (const sg of [1, -1]) { const R = []; for (let i = 0; i < E.length; i++) { const p = E[i], q = E[(i + 1) % E.length], dp = ((p[0] - X) / wx - (p[1] - Z) / wz) * sg, dq = ((q[0] - X) / wx - (q[1] - Z) / wz) * sg; if (dp >= 0) R.push(p); if (dp * dq < 0) { const t2 = dp / (dp - dq); R.push([p[0] + (q[0] - p[0]) * t2, p[1] + (q[1] - p[1]) * t2]); } } if (R.length < 3) continue;
            const id = R.map(([x, z]) => { const u = (x - X) / wx, v = (z - Z) / wz; return vert(x, z, sg > 0 ? h00 + (h10 - h00) * u + (h11 - h10) * v : h00 + (h01 - h00) * v + (h11 - h01) * u); });
            for (let i = 1; i < id.length - 1; i++) { const [p, q, r] = [R[0], R[i], R[i + 1]], ar = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); if (Math.abs(ar) < .02) continue; ar < 0 ? m.i.push(id[0], id[i], id[i + 1]) : m.i.push(id[0], id[i + 1], id[i]); } }
        } }
    }
  }
  const mat = { a: () => groundMaterial('asfalto', { hq: hq, tint: [1.75, 1.74, 1.7], macroA: [1.08, 1.07, 1.05], macroB: [.84, .85, .86], key: 'V' }), h: () => groundMaterial('hierba', { hq, tint: [1, 1, 1], macroA: [1.06, 1.04, .86], macroB: [.82, .93, .8], key: 'V' }), s: () => groundMaterial('arena', { hq, tint: [1.15, 1.08, .92], key: 'V' }) };
  // una malla por material, por celdas con descarte por visibilidad
  const LG = 420, lote = (m) => { const C = new Map(); for (let t = 0; t < m.i.length; t += 3) { const v = m.i[t], k = Math.floor(m.p[v * 3] / LG) + ',' + Math.floor(m.p[v * 3 + 2] / LG); let q = C.get(k); if (!q) C.set(k, q = { p: [], c: [], i: [], v: new Map() }); for (let e = 0; e < 3; e++) { const w = m.i[t + e]; let z = q.v.get(w); if (z === undefined) { z = q.p.length / 3; q.v.set(w, z); q.p.push(m.p[w * 3], m.p[w * 3 + 1], m.p[w * 3 + 2]); q.c.push(m.c[w * 3], m.c[w * 3 + 1], m.c[w * 3 + 2]); } q.i.push(z); } } return [...C.values()]; };
  let tri = 0; for (const k of ['h', 's', 'a']) { if (!B[k].i.length) continue; const gs = []; let sv = 0, si = 0;
   for (const m of lote(B[k]).sort((a, b) => enFila(a.p[0], a.p[2]) - enFila(b.p[0], b.p[2]))) { const nv = m.p.length / 3, g = new THREE.BufferGeometry(), nr = new Int8Array(nv * 4), F = new Float32Array(m.p); g.setAttribute('position', new THREE.BufferAttribute(F, 3)); const ix = new Uint32Array(m.i); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeVertexNormals(); const q = g.attributes.normal; for (let i = 0; i < nv; i++) { nr[i * 4] = q.getX(i) * 127; nr[i * 4 + 1] = q.getY(i) * 127; nr[i * 4 + 2] = q.getZ(i) * 127; } g.setAttribute('normal', new THREE.BufferAttribute(nr, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(m.c), 3, true)); g.setAttribute('aExtra', new THREE.BufferAttribute(new Uint8Array(nv), 1, true)); gs.push(g); sv += nv; si += m.i.length; }
    const M = mat[k](), I = new THREE.Matrix4(); M.polygonOffset = true; M.polygonOffsetFactor = -1; M.polygonOffsetUnits = -4; const me = new THREE.BatchedMesh(gs.length, sv, si, M); const E = new Float32Array(gs.length * 4); for (const g of gs) { const q = me.addGeometry(g), n = me.addInstance(q); me.setMatrixAt(n, I); esferaDe(me, q, I, E, n); g.dispose(); } recortar(me, E, () => 1); me.frustumCulled = false; me.sortObjects = false; me.name = 'pista_suelo_' + k; me.receiveShadow = true; me.matrixAutoUpdate = false; group.add(me); tri += si / 3; }
  geo.triSuelo = tri;
}

// ---------------------------------------------------------------- puente Anderson (Singapur, 1910): tres cerchas de acero en arco a los lados de la calzada y pórticos de piedra
function anderson(c, cel, luzD, geo) {
  const { track, P } = c, { N, ds, tan } = track, vw = c.vw; let a = -1, b = -1; // tramo de pista con agua a los dos lados entre los metros 2450 y 2700
  for (let i = Math.round(2450 / ds); i < 2720 / ds; i++) { const l = P(i, -(vw(-1)[i] + 9)), r = P(i, vw(1)[i] + 9); if (geo.orilla(l[0], l[2]) < 2 && geo.orilla(r[0], r[2]) < 2) { if (a < 0) a = i; b = i; } }
  if (a < 0 || (b - a) * ds < 25) return; const k = { st: E_.metal, c: tinta('#dfe3e4'), l: 255, sd: 0, fh: 0 }, kp = { st: E_.liso, c: tinta('#cfc6b2'), l: 255, sd: 0, fh: 0 }, uv = [[0, 1], [1, 1], [1, 2], [0, 2]], C = cel(...[P(a, 0)].map(p => [p[0], p[2]])[0]);
  const barra = (A, B, e, n) => { const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], h = Math.hypot(dx, dz) || .01, l = Math.hypot(h, dy), ux = -dx / h * dy / l * e, uy = h / l * e, uz = -dz / h * dy / l * e; for (const s of [-1, 1]) { const o = [n[0] * .22 * s, 0, n[2] * .22 * s]; C.q([A[0] - ux + o[0], A[1] - uy, A[2] - uz + o[2]], [B[0] - ux + o[0], B[1] - uy, B[2] - uz + o[2]], [B[0] + ux + o[0], B[1] + uy, B[2] + uz + o[2]], [A[0] + ux + o[0], A[1] + uy, A[2] + uz + o[2]], [n[0] * s, 0, n[2] * s], uv, k); } };
  for (const s of [-1, 1]) { const nP = 14, at = (t) => { const i = Math.round(a + (b - a) * t); return P(i, s * (vw(s)[i] + 2.1)); }, n = [track.side[a].x, 0, track.side[a].z], y = (t) => 1.4 + 7.2 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), .75); let pr = null;
    for (let q = 0; q <= nP; q++) { const t = q / nP, p = at(t), T = [p[0], p[1] + y(t), p[2]], Bj = [p[0], p[1] + 1.1, p[2]]; if (pr) { barra(pr[0], T, .32, n); barra(pr[1], Bj, .22, n); barra(q % 2 ? pr[1] : pr[0], q % 2 ? T : Bj, .1, n); } if (q && q < nP) barra(Bj, T.map((v, j) => j === 1 ? v : v + .01), .12, n); pr = [T, Bj]; }
    for (const i of [a - 2, b + 2]) { const p = P(i, s * (vw(s)[i] + 2.1)); for (const [w, y0, y1] of [[1.5, -2, 5.6], [1.8, 5.6, 6.2], [1.1, 6.2, 7.4]]) { const t = tan[i], q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [p[0] + t.x * w * u - t.z * w * v, p[2] + t.z * w * u + t.x * w * v]), r = area2(q) < 0 ? q.reverse() : q; for (let j = 0; j < 4; j++) { const e = r[j], d = r[(j + 1) % 4], l = Math.hypot(d[0] - e[0], d[1] - e[1]); C.q([e[0], p[1] + y0, e[1]], [d[0], p[1] + y0, d[1]], [d[0], p[1] + y1, d[1]], [e[0], p[1] + y1, e[1]], [(d[1] - e[1]) / l, 0, -(d[0] - e[0]) / l], uv, kp); } C.q(...r.map(v => [v[0], p[1] + y1, v[1]]), [0, 1, 0], uv, kp); } }
  }
}
