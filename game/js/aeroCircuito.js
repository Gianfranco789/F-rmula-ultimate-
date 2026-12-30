// FORMULA ULTIMATE — Aerodinámica y reglaje por circuito, y rasgos propios de cada escudería de F1.
//
//  · REGLAJES: nivel de carga (−1 Monza … +1 Montecarlo), altura, rigidez, refrigeración y bacheado de cada trazado. Lo lee la
//    física (perfilCircuito) y lo ve la cámara: los flaps se aplanan o se levantan según `carga` (GLSL_AERO, uAero.x).
//  · FORMAS: deformación ligera del mismo GLB en el sombreador de vértices (trompa, alerón delantero, pontones, toma de aire,
//    capó, aleta y placas traseras). Sin geometría ni llamadas de dibujo nuevas. Son interpretaciones propias inspiradas en
//    rasgos publicados, no copias de los coches reales.
//  · La F2 es monomarca: no hay FORMAS para ella; sólo cambian pintura y reglaje.
import * as THREE from 'three';
import { F2_CARGA_MAX } from './reglajeF2.js';

// ======================================================================================
// REGLAJE POR CIRCUITO
// ======================================================================================
// carga: −1 mínima … +1 máxima · refri: −1 cerrada … +1 abierta · altura: 1 = nominal · rigidez: 1 = nominal (menos en pistas
// bacheadas y de pianos) · ondula: bacheado del asfalto (1 = nominal) · hum: humedad típica (0–1, sólo para la condensación)
// activa: false = sin modo recta (Mónaco 2026: la FIA no fijó ninguna zona y los coches rodaron siempre en modo curva).
// Los extremos (Monza, Montecarlo, Zandvoort, Marina Bay) siguen lo publicado; los valores intermedios son estimación propia.
export const REGLAJES = {
  monza: { carga: -1, refri: -.2, altura: .97, rigidez: 1.05, ondula: .9, hum: .3 },
  montecarlo: { carga: 1, refri: .6, altura: 1.12, rigidez: .8, ondula: 1.5, hum: .45, activa: false },
  silverstone: { carga: -.1, refri: -.4, altura: .97, rigidez: 1.12, ondula: .8, hum: .6 },
  spa: { carga: -.4, refri: -.4, altura: 1.03, rigidez: 1.05, ondula: .95, hum: .8 },
  suzuka: { carga: .15, refri: -.2, altura: 1, rigidez: 1.1, ondula: 1, hum: .6 },
  interlagos: { carga: .3, refri: .3, altura: 1.05, rigidez: .92, ondula: 1.4, hum: .65 },
  marinabay: { carga: .85, refri: 1, altura: 1.07, rigidez: .86, ondula: 1.45, hum: .75 },
  sakhir: { carga: 0, refri: .7, altura: .98, rigidez: 1.02, ondula: .9, hum: .1 },
  albertpark: { carga: .05, refri: 0, altura: 1.02, rigidez: .97, ondula: 1.15, hum: .4 },
  montreal: { carga: -.45, refri: .1, altura: 1.05, rigidez: .9, ondula: 1.25, hum: .5 },
  zandvoort: { carga: .85, refri: -.2, altura: 1.02, rigidez: 1.02, ondula: 1.2, hum: .7 },
  yasmarina: { carga: .2, refri: .5, altura: .98, rigidez: 1, ondula: .85, hum: .4 },
  imola: { carga: .35, refri: 0, altura: 1.05, rigidez: .92, ondula: 1.15, hum: .55 }
};
const NEUTRO = { carga: 0, refri: 0, altura: 1, rigidez: 1, ondula: 1, hum: .3 };
export const reglajeDe = id => REGLAJES[id] || NEUTRO;

const PERFILES = new Map();
/** Carga de ala que lleva la categoría en ese circuito. En F2 el alerón de máxima carga (HDF) solo se puede usar en Mónaco (técnico 3.3.2 d). */
export function cargaDe(cat, id, ala = 0) { const c = reglajeDe(id).carga; return cat !== 'F2' ? c : Math.max(-1.2, Math.min(id === 'montecarlo' ? 1 : F2_CARGA_MAX, c + ala * .3)); }
/** Perfil de física (F1/F2) con las alas y la refrigeración de ese circuito. ala: −2…+2, solo F2 (reglaje del jugador). */
export function perfilCircuito(P, id, ala = 0) {
  const k = P.id + '|' + (REGLAJES[id] ? id : '') + '|' + ala; if (PERFILES.has(k)) return PERFILES.get(k);
  const c = cargaDe(P.id, id, ala), R = { ...reglajeDe(id), carga: c }, F1 = P.activeAero, rr = R.refri;
  // más ala = más carga y bastante más resistencia; con las alas planas (modo recta) la diferencia se reduce
  const q = { ...P, reglaje: R,
    kDown: P.kDown * (1 + .055 * c), drag: P.drag * (1 + (F1 ? .085 : .07) * c + .004 * rr), dragOpen: P.dragOpen * (1 + (F1 ? .05 : .07) * c + .004 * rr),
    brakeCool: P.brakeCool * (1 + .05 * rr), activeAero: P.activeAero && R.activa !== false };
  PERFILES.set(k, q); return q;
}

const CURV = new WeakMap();
/** Curvatura vertical de la pista (1/m, + = hondonada), suavizada ±12 m: comprime el coche en un cambio de rasante o lo aligera en una cresta. */
export function curvaturaVertical(t) {
  if (CURV.has(t)) return CURV.get(t);
  const N = t.N, k = new Float32Array(N), s = t.slope, w = Math.max(2, Math.round(12 / t.ds)); if (s && s.length === N) for (let i = 0; i < N; i++) k[i] = (s[(i + w) % N] - s[(i - w + N) % N]) / (2 * w * t.ds);
  const o = new Float32Array(N); for (let i = 0; i < N; i++) { let a = 0; for (let j = -w; j <= w; j++) a += k[(i + j + N) % N]; o[i] = a / (2 * w + 1); }
  CURV.set(t, o); return o;
}

// ======================================================================================
// RASGOS POR ESCUDERÍA (metros o fracción; 0 = pieza base)
// ======================================================================================
// nA ancho de trompa · nH altura de punta · nL retraso de la punta · arco: bóveda del alerón delantero · pH alto de la placa
// delantera · out: salida hacia fuera · dw: caída del techo del pontón · gully: canal «tobogán» · sub: socavado · cint: cintura
// temprana · an: ancho del pontón · labio: labio inferior más bajo (boca mayor) · bite: labio inferior adelantado · vol: labio superior
// adelantado · tA/tH/tri: ancho, alto y forma triangular de la toma · bulto: capó voluminoso · aleta/escal: aleta y su escalón ·
// rS/rI/rC: barrido, entrante y esquina de la placa trasera
const CAMPOS = ['nA', 'nH', 'nL', 'arco', 'pH', 'out', 'dw', 'gully', 'sub', 'cint', 'an', 'labio', 'bite', 'vol', 'tA', 'tH', 'tri', 'bulto', 'aleta', 'escal', 'rS', 'rI', 'rC', 'libre'];
export const FORMAS = {
  // trompa alta y corta, apoyada en el segundo plano; techo ancho, socavado de punta a punta, labio inferior adelantado; toma redonda
  mercedes: { nA: -.04, nH: .030, nL: .10, arco: .008, pH: .01, sub: .10, an: .02, bite: .12, vol: -.05, tA: .10, aleta: .02, rS: .05, rC: .02 },
  // trompa baja y fina, bocas generosas, caída marcada, toma pequeña triangular, aleta escalonada alta
  ferrari: { nA: -.20, nH: -.018, nL: -.02, arco: -.006, pH: -.01, dw: .054, sub: .085, an: -.01, labio: .045, vol: .03, tA: -.12, tH: -.008, tri: .42, aleta: .085, escal: 1, rS: -.03, rC: .05 },
  // trompa muy ancha; bocas mínimas, pontón pequeño que cae pronto; toma grande; capó fino con aleta alta sin escalón
  redbull: { nA: .55, nH: -.006, nL: .02, pH: .02, out: .01, dw: .068, sub: .08, cint: .085, an: -.055, labio: -.055, vol: .05, tA: .20, tH: .012, bulto: -.20, aleta: .095, rI: .03, rC: 0 },
  // alerón con bóveda central marcada, placas altas; pontón bajo inclinado; toma grande; aleta escalonada
  mclaren: { nA: .05, nH: .016, nL: -.03, arco: .032, pH: .035, out: .02, dw: .043, sub: .075, cint: .035, an: .02, labio: -.02, tA: .22, tH: .015, aleta: .06, escal: 1, rS: .03, rC: .03 },
  // la toma más grande de la parrilla, bocas estrechas en lágrima, media rampa
  racingbulls: { nA: .30, nH: .004, pH: .015, dw: .025, gully: .012, sub: .06, cint: .06, an: -.05, labio: .02, vol: .02, tA: .32, tH: .022, bulto: .10, aleta: .05, rS: -.04, rC: .02 },
  // pontones muy anchos con tobogán, boca adelantada
  alpine: { nA: .08, nH: .008, arco: .012, pH: 0, dw: .022, gully: .05, sub: .03, an: .035, labio: .01, vol: .08, bite: .04, tA: .06, aleta: .03, rS: .02, rI: .015 },
  // boca rectangular grande y alta, flanco largo, canal superior, capó corpulento y aleta central grande
  haas: { nA: .14, nH: -.004, arco: .006, pH: .008, dw: .011, gully: .035, sub: .055, cint: -.03, an: .02, labio: .055, tA: .04, tri: .15, bulto: .32, aleta: .11, rS: -.05, rC: .035 },
  // boca vertical estrecha, vientre de pelícano, trasera en rampa
  audi: { nA: -.08, nH: .012, nL: .04, arco: .018, pH: .02, out: .015, dw: .061, sub: .05, cint: .06, an: -.095, labio: .085, bite: -.05, tA: -.04, tri: .25, aleta: .045, rI: .02 },
  // trompa caída de vientre curvo, boca grande con mordida leve, flanco alto y techo casi plano
  williams: { nA: .16, nH: -.022, nL: -.02, arco: .01, pH: .028, out: .022, dw: -.012, sub: .045, an: .015, labio: .05, bite: .06, tA: .10, bulto: .08, aleta: .015, rS: .04, rC: .045 },
  // trompa ancha que se afina, pontón muy estrecho y suspendido, toma triangular, capó mínimo
  astonmartin: { nA: .42, nH: .012, nL: .07, arco: -.008, pH: -.012, dw: .050, sub: .115, cint: .04, an: -.045, labio: -.03, bite: .10, vol: .04, tA: .02, tri: .5, bulto: -.24, aleta: .04, escal: .6, rS: -.06, rI: .025, rC: .015 },
  // boca ancha y poco alta, hombro redondo, techo de curva suave hasta el suelo
  cadillac: { nA: .22, nH: .002, nL: -.01, arco: .002, pH: .006, dw: .036, gully: .01, sub: .05, an: .03, labio: -.04, tA: -.02, tri: .1, bulto: .02, aleta: .025, escal: .5, rS: .015, rC: .03 }
};
const cero = () => Array.from({ length: 6 }, () => new THREE.Vector4()), UF = new Map();
/** Uniforme (6 vec4) con la forma de esa escudería; la escudería propia y cualquier otra usan la pieza base. */
export function formaDe(cat, id) {
  const f = cat === 'F1' && FORMAS[id] ? id : '', v = UF.get(f); if (v) return v;
  const a = cero(); if (f) CAMPOS.forEach((c, i) => a[i >> 2].setComponent(i & 3, FORMAS[f][c] || 0));
  const u = { value: a }; UF.set(f, u); return u;
}

// x = nivel de carga, y = refrigeración. Uno para la pista (lo fija animateCar) y otro para el garaje.
export const AERO_PISTA = { value: new THREE.Vector2(0, 0) }, AERO_GARAJE = { value: new THREE.Vector2(.35, 0) };
export function mostrarReglaje(phys) { const R = phys.P?.reglaje, v = AERO_PISTA.value; if (R && (v.x !== R.carga || v.y !== R.refri)) v.set(R.carga, R.refri); }

// ---- flaps móviles: cada vértice guarda en el color (g, b) su brazo hasta el eje de giro; g = 255 → pieza fija
export const PALANCA = { z: .28, y0: -.1, y1: .15 };
const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const punta = x => suave(.45, .9, Math.abs(x));
const EJE = {
  F1: { rw: () => [.858, -2.452], fw: x => [.16 + .055 * punta(x), 2.495 - .04 * Math.abs(x) - .11 * x * x] },
  F2: { rw: x => [.898 - .034 * suave(.1, .5, Math.abs(x)), -2.375], fw: x => [.178 - .035 * suave(.40, .16, Math.abs(x)) + .008 * suave(.45, .75, Math.abs(x)), 2.172 - .2 * Math.abs(x)] }      // FLAP_LE en car_f2_partes.py
};
/** Marca en la geometría de un alerón los elementos que giran (últimos flaps y su Gurney). */
export function marcarFlaps(g, cat, parte) {
  const p = g.attributes.position, n = p.count, ix = g.index.array, fa = Int32Array.from({ length: n }, (_, i) => i), rz = i => { while (fa[i] !== i) i = fa[i] = fa[fa[i]]; return i; }, un = (a, b) => { a = rz(a); b = rz(b); if (a !== b) fa[b] = a; };
  const sol = new Map(); for (let i = 0; i < n; i++) { const k = Math.round(p.getX(i) * 4000) + ',' + Math.round(p.getY(i) * 4000) + ',' + Math.round(p.getZ(i) * 4000), j = sol.get(k); if (j === undefined) sol.set(k, i); else un(j, i); }
  for (let i = 0; i < ix.length; i += 3) { un(ix[i], ix[i + 1]); un(ix[i], ix[i + 2]); }
  const caja = new Map(); for (let i = 0; i < n; i++) { const r = rz(i), x = p.getX(i), y = p.getY(i), z = p.getZ(i); let c = caja.get(r); if (!c) caja.set(r, c = [x, x, y, y, z, z]); c[0] = Math.min(c[0], x); c[1] = Math.max(c[1], x); c[2] = Math.min(c[2], y); c[3] = Math.max(c[3], y); c[4] = Math.min(c[4], z); c[5] = Math.max(c[5], z); }
  const rw = parte === 'rw', mueve = cat === 'F2' ? c => c[1] - c[0] > .4 && (rw ? c[3] > 1 && c[2] > .8 && c[5] < -2.3 : c[5] < 2.2 && c[2] > .1 && c[4] < 1.95) : c => c[1] - c[0] > .4 && (rw ? c[3] > .9 && c[2] > .8 && c[5] < -2.4 : c[5] < 2.51 && c[2] > .12), col = g.attributes.color, b8 = v => Math.max(0, Math.min(255, Math.round(v))); let m = 0;
  for (let i = 0; i < n; i++) { if (!mueve(caja.get(rz(i)))) continue; const e = EJE[cat][rw ? 'rw' : 'fw'](p.getX(i)); m++; col.array[i * 4 + 1] = Math.min(254, b8(-(p.getZ(i) - e[1]) / PALANCA.z * 254)); col.array[i * 4 + 2] = b8((p.getY(i) - e[0] - PALANCA.y0) / (PALANCA.y1 - PALANCA.y0) * 255); }
  return m;
}

// ======================================================================================
// SOMBREADOR DE VÉRTICES
// ======================================================================================
// F[0]: nA nH nL arco · F[1]: pH out dw gully · F[2]: sub cint an labio · F[3]: bite vol tA tH · F[4]: tri bulto aleta escal · F[5]: rS rI rC
const FORMA_GLSL = `
uniform vec4 uForma[6];
vec3 fuForma(vec3 p){
 float ax = abs(p.x), sg = p.x < 0. ? -1. : 1., x = p.x, y = p.y, z = p.z; vec4 A = uForma[0], B = uForma[1], C = uForma[2], D = uForma[3], E = uForma[4], G = uForma[5];
 if (z > 1.5) {
  float n = fuS(1.6, 2.4, z) * fuS(.27, .16, ax) * fuS(.085, .15, y);
  p.x += x * n * A.x; p.y += A.y * n * fuS(1.9, 2.75, z); p.z -= A.z * n * fuS(2.35, 2.86, z);
  float f = fuS(2.15, 2.3, z), q = f * fuS(.80, .88, ax);
  p.y += A.w * f * fuS(.12, .34, ax) * fuS(.80, .52, ax) + B.x * q * fuS(.06, .30, y); p.x += sg * B.y * q * fuS(2.7, 2.3, z);
 } else if (z > -2.0 && y > .1) {
  float w = fuS(.70, .655, y), s;
  if (ax > .24 && w > 0.) {
   p.y -= w * (B.z * fuS(.33, .56, ax) * fuS(.36, .56, y) * fuS(.4, -.35, z) * fuS(-1.55, -.8, z) + B.w * exp(-pow((ax - .5) / .1, 2.)) * fuS(.33, .5, y) * fuS(.3, -.2, z) * fuS(-1.4, -.7, z));
   s = C.x * fuS(.36, .55, ax) * fuS(.40, .25, y) * fuS(.1, .17, y) * fuS(.5, .3, z) * fuS(-1.1, -.5, z) + C.y * fuS(.25, .45, ax) * fuS(.1, .2, y) * fuS(-.05, -.7, z) * fuS(-1.85, -1.2, z) - C.z * fuS(.38, .66, ax) * fuS(.3, .5, y) * fuS(.85, .7, z) * fuS(-.95, -.4, z);
   p.x -= sg * s * w;
   float b = w * fuS(.355, .42, ax) * fuS(.22, .42, z) * fuS(.95, .74, z), l = fuS(.585, .50, y) * fuS(.3, .43, y);
   p.y -= C.w * b * l; p.z += b * (D.x * l + D.y * fuS(.55, .605, y));
  }
  if (z < -.15 && ax < .36) {
   float t = fuS(-.16, -.25, z) * fuS(-1.05, -.6, z) * fuS(.19, .13, ax) * fuS(.72, .82, y);
   p.x += x * t * (D.z - E.x * fuS(.80, .94, y)); p.y += D.w * t * fuS(.76, .93, y);
   p.x += x * E.y * fuS(-.4, -.8, z) * fuS(-1.95, -1.3, z) * fuS(.34, .24, ax) * fuS(.46, .6, y) * fuS(.82, .7, y);
   p.x += x * uAero.y * .22 * fuS(-1.2, -1.8, z) * fuS(.27, .18, ax) * fuS(.18, .28, y) * fuS(.55, .45, y);
  }
 }
 if (z < -.85 && z > -2.21 && ax < .03 && y > .45) p.y += E.z * (1. - E.w * .75 * fuS(-1.5, -1.38, z)) * fuS(.012, .040, y - (.868 + (z + .95) * .2855)) * fuS(.03, .013, ax) * fuS(-.95, -1.3, z) * fuS(-2.21, -2.12, z);
 if (z < -2.05 && ax > .42 && y > .3) {
  float r = fuS(-2.05, -2.14, z) * fuS(.42, .455, ax), l = fuS(.67, .42, y) * r;
  p.z += G.x * l; p.x -= sg * G.y * l; p.y -= G.z * r * fuS(-2.46, -2.24, z) * fuS(.84, .97, y);
 }
 return p;
}`;
/** Cabecera GLSL del vértice. forma: la F1 deforma; la F2 sólo mueve los flaps. */
export const glslAero = forma => `
uniform vec2 uAero;
float fuS(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
vec3 fuPos;
${forma ? FORMA_GLSL : ''}
// giro de los flaps: menos carga → más planos y cortos; k = apertura (F1: modo recta, delante y detrás · F2: DRS, sólo el flap
// trasero, que bascula sobre su borde de salida: sube el borde de ataque y se abre la ranura)
void fuFlap(vec2 gb, float k, inout vec3 p, inout vec3 n){
 float g = floor(gb.x * 255. + .5); if (g > 254.5) return;
 vec2 L = vec2(${PALANCA.y0.toFixed(2)} + gb.y * ${(PALANCA.y1 - PALANCA.y0).toFixed(2)}, -g / 254. * ${PALANCA.z.toFixed(2)}); bool r = p.z < 0.; float c = uAero.x;
 float a = r ? .04 - .19 * (1. - c) - ${forma ? '.42' : '.50'} * k : -.10 * (1. - c)${forma ? ' - .34 * k' : ''}, s = 1. - (r ? .10 : .06) * (1. - c), C = cos(a), S = sin(a);
 vec2 q = vec2(L.x * C - L.y * S, L.y * C + L.x * S) * s - L;${forma ? '' : `
 if (r) { vec2 T = vec2(.142 - .122 * smoothstep(.1, .5, abs(p.x)), -.205); float a0 = a + .50 * k, c0 = cos(a0), s0 = sin(a0); q += (vec2(T.x * c0 - T.y * s0, T.y * c0 + T.x * s0) - vec2(T.x * C - T.y * S, T.y * C + T.x * S)) * s; }`} p.yz += q; n.yz = vec2(n.y * C - n.z * S, n.z * C + n.y * S);
}`;
export const GLSL_NORMAL = forma => `
fuPos = position;${forma ? `
fuPos = fuForma(position);
if (dot(fuPos - position, fuPos - position) > 1e-9) {   // normal de la superficie deformada
 vec3 t = normalize(abs(objectNormal.y) < .9 ? cross(objectNormal, vec3(0., 1., 0.)) : cross(objectNormal, vec3(1., 0., 0.))), b = cross(objectNormal, t);
 objectNormal = normalize(cross(fuForma(position + t * .006) - fuPos, fuForma(position + b * .006) - fuPos));
}` : ''}`;

// ======================================================================================
// CONDENSACIÓN EN LAS PUNTAS DEL ALERÓN — reutiliza las partículas de humo del juego
// ======================================================================================
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), COL = { color: [.93, .95, .98], alpha: 0, size: .15, grow: 1.3, life: .12, drag: .6, grav: 0 };
/** Hilo de vapor en las dos puntas del alerón trasero con mucha carga y aire húmedo. Devuelve cuántas partículas emitió. */
export function condensacion(fx, phys, camPos, dt, wx) {
  const P = phys.P, R = P?.reglaje; if (!R || phys.v < 52 || phys.damage?.rw > .3) return 0;
  const hum = Math.min(1, R.hum + (wx ? Math.max(wx.wet || 0, wx.rain || 0) * .6 : 0)); if (hum < .4) return 0;
  // carga del ala: velocidad al cuadrado, nivel de ala y flaps cerrados; aparece en apoyo o al frenar fuerte desde alta velocidad
  const q = (phys.v / 80) ** 2 * (1 + .25 * R.carga) * (1 - .8 * (phys.aeroMode || 0)) * (1 + .5 * Math.min(1, Math.abs(phys.ayF) / 30)), k = Math.min(1, (q * (.55 + .6 * hum) - .92) * 1.6);
  if (k <= .03 || camPos.distanceToSquared(phys.pos) > 2500) return 0;
  const f = phys.renderHeading ?? phys.heading, fx_ = Math.sin(f), fz = Math.cos(f), o = phys.renderPos || phys.pos, m = phys.isPlayer ? 3 : 1, xs = P.id === 'F2' ? .57 : .51, ys = P.id === 'F2' ? .86 : .93;
  COL.alpha = .5 * k;
  for (const s of [-1, 1]) for (let i = 0; i < m; i++) {
    const back = 2.66 + phys.v * dt * (i + Math.random() * .6) / m; _p.set(o.x + fz * xs * s - fx_ * back, o.y + ys, o.z - fx_ * xs * s - fz * back);
    fx.smoke.emit(_p, _v.set(fx_ * phys.v * .12, .1, fz * phys.v * .12), COL);
  }
  return 2 * m;
}
