// FORMULA ULTIMATE — Recorte espaciado de los lotes del mundo (BatchedMesh).
// El recorte de fábrica rehace la lista y sube la textura de índices en cada pasada (sombra y cámara) de cada fotograma. Aquí la lista
// se arma con margen y se reutiliza mientras la cámara no avance ~8 m ni gire ~9°: una sola subida sirve para las dos pasadas, porque
// lo que da sombra cerca va primero (la pasada de sombra dibuja sólo ese principio de la lista).
// En teléfonos, además, las piezas iguales se dibujan juntas: iOS no tiene multi-draw y cada pieza de la lista le cuesta una orden entera.
// La lista va ordenada por forma; cada forma repetida sale en una sola orden con instancias, y los tramos de mundo que quedaron seguidos en
// el índice (barreras, celdas de edificios), en un solo rango. Mismos triángulos y misma memoria.
import * as THREE from 'three';
import { getLight } from './textures.js';
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _e = new THREE.Sphere();
const MARGEN = 9, GIRO = .16;
// La textura de índices de un lote agrupado tiene el doble de alto: arriba, las piezas; abajo, en qué lugar de la lista empieza cada grupo.
// Por esa forma lo reconoce el sombreador (también el de sombras); los lotes comunes son cuadrados y siguen igual.
let parche = false;
function parchea() {
  if (parche) return; parche = true; const k = 'batching_pars_vertex', s = THREE.ShaderChunk[k], a = s.indexOf('float getIndirectIndex('), z = a < 0 ? -1 : s.indexOf('}', a);
  if (z > 0) THREE.ShaderChunk[k] = s.slice(0, a) + `float getIndirectIndex( const in int i ) {
    ivec2 s = textureSize( batchingIdTexture, 0 ); int k = i;
    if ( s.y > s.x ) k = int( texelFetch( batchingIdTexture, ivec2( i % s.x, s.x + i / s.x ), 0 ).r ) + gl_InstanceID;
    return float( texelFetch( batchingIdTexture, ivec2( k % s.x, k / s.x ), 0 ).r );
  ` + s.slice(z);
}
// la extensión se vuelve a pedir si el navegador pierde y recupera el contexto: por eso se mira en cada pasada
const sabeAgrupar = (r) => { const e = r.extensions.get('WEBGL_multi_draw'); if (!e || typeof e.multiDrawElementsInstancedWEBGL !== 'function') return false; if (e.fuGrupos) return true; const f = e.multiDrawElementsWEBGL; e.fuGrupos = true;
  e.multiDrawElementsWEBGL = function (modo, C, co, tipo, S, so, n) { const g = C.grupos; if (!g) return f.call(this, modo, C, co, tipo, S, so, n); let k = 0; while (k < g.n && g.fin[k] <= n) k++; if (k) this.multiDrawElementsInstancedWEBGL(modo, g.c, 0, tipo, g.s, 0, g.i, 0, k); }; return true; };
// E: esferas [x, y, z, radio] por instancia (se pueden cambiar y avisar con sucio()) · fija(i): clase de las piezas que ya están en coordenadas
// de mundo (0 = no); dos seguidas en el índice y de la misma clase se pueden dibujar como una
export function recortar(bm, E, fija = null) {
  let agr = getLight() ? null : false; if (agr === null) parchea(); const nuevo = (n) => ({ n: 0, s: new Int32Array(n), c: new Int32Array(n), i: new Int32Array(n), fin: new Int32Array(n) });
  const prepara = (r) => { if (agr === false) return; const si = sabeAgrupar(r); if (agr === null) { agr = si; if (!si) return; const t = bm._indirectTexture, w = t.image.width, h = w * 2; bm._indirectTexture = new THREE.DataTexture(new Uint32Array(w * h), w, h, t.format, t.type); t.dispose(); bm._multiDrawCounts.grupos = nuevo(bm._instanceInfo.length); ok = false; } };
  const porForma = (x, y) => bm._instanceInfo[x].geometryIndex - bm._instanceInfo[y].geometryIndex || x - y;
  // pasa una lista ordenada por forma a tandas que salen en una orden, las tandas de cerca a lejos (y adentro también): lo de adelante sigue tapando a lo de atrás
  const enTandas = (L) => {
    L.sort(porForma); const T = []; let q = null, g0 = null, j0 = -1, cl = 0;
    for (const i of L) { const j = bm._instanceInfo[i].geometryIndex, g = bm._geometryInfo[j], f = fija ? fija(i) : 0; if (!q || j !== j0 && !(f && f === cl && g0.start + g0.count === g.start)) T.push(q = { d: Infinity, v: [], igual: true }); if (q.v.length && j !== j0) q.igual = false; q.v.push(i); if (D2[i] < q.d) q.d = D2[i]; g0 = g; j0 = j; cl = f; }
    T.sort((a, b) => a.d - b.d); let k = 0; for (const t of T) { if (t.igual) t.v.sort((a, b) => D2[a] - D2[b]); for (const i of t.v) L[k++] = i; } return L;
  };
  // arma los grupos de las piezas [0, n) de la lista actual; en `corte` termina la parte que da sombra y ahí siempre empieza otro
  const agrupa = (n, corte) => {
    const S = bm._multiDrawStarts, C = bm._multiDrawCounts, G = C.grupos, D = bm._indirectTexture.image.data, base = bm._indirectTexture.image.width ** 2, b = bytes(); let g = -1, cl = 0;
    for (let k = 0; k < n; k++) {
      const f = fija ? fija(D[k]) : 0;
      if (g >= 0 && k !== corte) { if (G.s[g] === S[k]) { G.i[g]++; G.fin[g] = k + 1; continue; } if (f && f === cl && G.i[g] === 1 && G.s[g] + G.c[g] * b === S[k]) { G.c[g] += C[k]; G.fin[g] = k + 1; continue; } }
      G.s[++g] = S[k]; G.c[g] = C[k]; G.i[g] = 1; G.fin[g] = k + 1; D[base + g] = k; cl = f;
    }
    G.n = g + 1;
  };
  let deSonda = false, lejos = null, ok = false, pend = false, edad = 0, omni = false, nPre = 0, nTot = 0, tH = 0; const p0 = new THREE.Vector3(1e9, 0, 0), s0 = new THREE.Vector3(1e9, 0, 0), luz = new THREE.Frustum(), hayLuz = { v: null }, orden = [], sombra = [], D2 = new Float32Array(E.length / 4), d0 = { x: 0, z: 1, y: 0 };
  const bytes = () => bm.geometry.index.array.BYTES_PER_ELEMENT;
  const pon = (k, i, b) => { const g = bm._geometryInfo[bm._instanceInfo[i].geometryIndex]; bm._multiDrawStarts[k] = g.start * b; bm._multiDrawCounts[k] = g.count; bm._indirectTexture.image.data[k] = i; };
  const visto = (i) => { const q = bm._instanceInfo[i]; return q && q.visible && q.active; };
  const enLuz = (F, i, m) => { const x = E[i * 4], y = E[i * 4 + 1], z = E[i * 4 + 2], r = E[i * 4 + 3] + m, P = F.planes; for (let k = 0; k < 6; k++) { const n = P[k].normal; if (n.x * x + n.y * y + n.z * z + P[k].constant < -r) return false; } return true; };
  const mira = (cam) => { const e = cam.matrixWorld.elements; _p.set(e[12], e[13], e[14]); _d.set(-e[8], -e[9], -e[10]).normalize(); };
  const vale = (cam) => {
    if (!ok || deSonda || pend && ++edad > 24) return false; mira(cam); const dx = _p.x - p0.x, dz = _p.z - p0.z; if (dx * dx + dz * dz > MARGEN * MARGEN * .8) return false; if (hayLuz.v && _s.setFromMatrixPosition(hayLuz.v.matrixWorld).distanceToSquared(s0) > MARGEN * MARGEN) return false; if (omni) return true;
    const l = Math.hypot(_d.x, _d.z) || 1e-6; return (_d.x * d0.x + _d.z * d0.z) / l > Math.cos(GIRO) && Math.abs(Math.abs(_d.y) - d0.y) < .12 && 1 / cam.projectionMatrix.elements[0] <= tH * 1.06;
  };
  const rehacer = (cam, todo = false) => {
    deSonda = todo;
    mira(cam); p0.copy(_p); const h = Math.hypot(_d.x, _d.z) || 1e-6; d0.x = _d.x / h; d0.z = _d.z / h; d0.y = Math.abs(_d.y); const pm = cam.projectionMatrix.elements; tH = 1 / pm[0]; const base = h - (Math.abs(_d.y) + .1) / pm[5]; omni = todo || base < .2;
    const a = omni ? 0 : Math.min(1.5, Math.atan(tH * 1.08 / base) + GIRO + .03), ca = Math.cos(a), sa = Math.sin(a), n = bm._instanceInfo.length, b = bytes(), conSombra = bm.castShadow && hayLuz.v; let k = 0; orden.length = sombra.length = 0; if (!conSombra) hayLuz.v = null;      // de noche el circuito deja de dar sombra (env.js): con la caja de sombra vieja la lista se rehacía en cada fotograma
    // normales interiores de los dos lados de la cuña de visión (en planta)
    const ax = d0.x * sa - d0.z * ca, az = d0.z * sa + d0.x * ca, bx = d0.x * sa + d0.z * ca, bz = d0.z * sa - d0.x * ca;
    if (conSombra) { luz.setFromProjectionMatrix(_m.multiplyMatrices(hayLuz.v.projectionMatrix, hayLuz.v.matrixWorldInverse)); s0.setFromMatrixPosition(hayLuz.v.matrixWorld); }
    for (let i = 0; i < n; i++) {
      if (!visto(i)) continue; const x = E[i * 4] - _p.x, z = E[i * 4 + 2] - _p.z; D2[i] = x * x + z * z; if (conSombra && enLuz(luz, i, MARGEN)) { agr ? sombra.push(i) : pon(k++, i, b); continue; }
      const r = -(E[i * 4 + 3] + MARGEN); if (!omni && (x * ax + z * az < r || x * bx + z * bz < r)) continue; orden.push(i);
    }
    if (agr) for (const i of enTandas(sombra)) pon(k++, i, b);
    nPre = k; agr ? enTandas(orden) : orden.sort((x, y) => D2[x] - D2[y]); for (const i of orden) pon(k++, i, b); nTot = k; if (agr) agrupa(k, nPre); bm._indirectTexture.needsUpdate = true; bm._visibilityChanged = false; ok = true; pend = false; edad = 0;
  };
  let cerca = null; const pone = (L) => { bm._indirectTexture = L.t; bm._multiDrawStarts = L.s; bm._multiDrawCounts = L.c; };
  bm.onAfterShadow = () => { if (cerca) { pone(cerca); cerca = null; } }; bm.addEventListener?.('dispose', () => lejos?.t.dispose());
  const cubo = (cam) => cam.parent?.type === 'CubeCamera';
  // la primera captura de la sonda de reflejos (en teléfonos, la única) mira en las seis direcciones: lleva todo el circuito, no sólo lo que hay delante
  bm.onBeforeRender = (r, sc, cam) => { prepara(r); if (sc.userData.sondaTodo) { if (!(ok && deSonda)) rehacer(cam, true); } else if (!(cubo(cam) && nTot && ok && !deSonda) && !vale(cam)) rehacer(cam); bm._multiDrawCount = nTot; };
  bm.onBeforeShadow = (r, o, cam, lc) => {
    prepara(r);
    if (lc.right > 100) { // cascada lejana (se redibuja de vez en cuando): con su propia lista; antes pisaba la de cámara y había que rehacerla en el mismo cuadro
      _f.setFromProjectionMatrix(_m.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse)); const b = bytes(), t0 = bm._indirectTexture; let k = 0;
      if (!lejos || lejos.t.image.data.length !== t0.image.data.length) { lejos?.t.dispose(); lejos = { t: new THREE.DataTexture(t0.image.data.slice(), t0.image.width, t0.image.height, t0.format, t0.type), s: bm._multiDrawStarts.slice(), c: bm._multiDrawCounts.slice() }; if (agr) lejos.c.grupos = nuevo(lejos.c.length); } // textura propia: clone() comparte los datos con la original y las dos listas se pisaban
      cerca = { t: t0, s: bm._multiDrawStarts, c: bm._multiDrawCounts }; pone(lejos); sombra.length = 0; for (let i = 0; i < bm._instanceInfo.length; i++) if (visto(i) && enLuz(_f, i, 0)) agr ? sombra.push(i) : pon(k++, i, b);
      if (agr) { sombra.sort(porForma); for (const i of sombra) pon(k++, i, b); agrupa(k, -1); } lejos.t.needsUpdate = true; bm._multiDrawCount = k; return;
    }
    hayLuz.v = lc; if (!vale(cam)) rehacer(cam); bm._multiDrawCount = nPre;
  };
  // sucio: rehacer ya · cambio: algo cambió de nivel de detalle (basta con que entre en la próxima lista)
  return { sucio() { ok = false; }, cambio() { pend = true; }, poner(i, x, y, z, r) { E[i * 4] = x; E[i * 4 + 1] = y; E[i * 4 + 2] = z; E[i * 4 + 3] = r; } };
}
export function esferaDe(bm, geo, mat, E, i) { bm.getBoundingSphereAt(geo, _e); _e.applyMatrix4(mat); E[i * 4] = _e.center.x; E[i * 4 + 1] = _e.center.y; E[i * 4 + 2] = _e.center.z; E[i * 4 + 3] = Math.max(E[i * 4 + 3], _e.radius); }
// posición de un punto sobre una curva de Hilbert: ordenar así las celdas deja seguidas en el índice a las vecinas en el plano
export function enFila(x, z) { let d = 0, a = Math.max(0, Math.min(1023, Math.floor(x / 20 + 512))), b = Math.max(0, Math.min(1023, Math.floor(z / 20 + 512))); for (let s = 512; s > 0; s >>= 1) { const p = a & s ? 1 : 0, q = b & s ? 1 : 0; d += s * s * ((3 * p) ^ q); if (!q) { if (p) { a = 1023 - a; b = 1023 - b; } const t = a; a = b; b = t; } } return d; }
