// FORMULA ULTIMATE — Recorte espaciado de los lotes del mundo (BatchedMesh).
// El recorte de fábrica rehace la lista y sube la textura de índices en cada pasada (sombra y cámara) de cada fotograma. Aquí la lista
// se arma con margen y se reutiliza mientras la cámara no avance ~8 m ni gire ~9°: una sola subida sirve para las dos pasadas, porque
// lo que da sombra cerca va primero (la pasada de sombra dibuja sólo ese principio de la lista).
import * as THREE from 'three';
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _e = new THREE.Sphere();
const MARGEN = 9, GIRO = .16;
// E: esferas [x, y, z, radio] por instancia (se pueden cambiar y avisar con sucio())
export function recortar(bm, E) {
  let deSonda = false, lejos = null, ok = false, pend = false, edad = 0, omni = false, nPre = 0, nTot = 0, tH = 0; const p0 = new THREE.Vector3(1e9, 0, 0), s0 = new THREE.Vector3(1e9, 0, 0), luz = new THREE.Frustum(), hayLuz = { v: null }, orden = [], D2 = new Float32Array(E.length / 4), d0 = { x: 0, z: 1, y: 0 };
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
    const a = omni ? 0 : Math.min(1.5, Math.atan(tH * 1.08 / base) + GIRO + .03), ca = Math.cos(a), sa = Math.sin(a), n = bm._instanceInfo.length, b = bytes(), conSombra = bm.castShadow && hayLuz.v; let k = 0; orden.length = 0; if (!conSombra) hayLuz.v = null;      // de noche el circuito deja de dar sombra (env.js): con la caja de sombra vieja la lista se rehacía en cada fotograma
    // normales interiores de los dos lados de la cuña de visión (en planta)
    const ax = d0.x * sa - d0.z * ca, az = d0.z * sa + d0.x * ca, bx = d0.x * sa + d0.z * ca, bz = d0.z * sa - d0.x * ca;
    if (conSombra) { luz.setFromProjectionMatrix(_m.multiplyMatrices(hayLuz.v.projectionMatrix, hayLuz.v.matrixWorldInverse)); s0.setFromMatrixPosition(hayLuz.v.matrixWorld); }
    for (let i = 0; i < n; i++) {
      if (!visto(i)) continue; if (conSombra && enLuz(luz, i, MARGEN)) { pon(k++, i, b); continue; }
      const x = E[i * 4] - _p.x, z = E[i * 4 + 2] - _p.z, r = -(E[i * 4 + 3] + MARGEN); if (!omni && (x * ax + z * az < r || x * bx + z * bz < r)) continue; D2[i] = x * x + z * z; orden.push(i);
    }
    nPre = k; orden.sort((x, y) => D2[x] - D2[y]); for (const i of orden) pon(k++, i, b); nTot = k; bm._indirectTexture.needsUpdate = true; bm._visibilityChanged = false; ok = true; pend = false; edad = 0;
  };
  let cerca = null; const pone = (L) => { bm._indirectTexture = L.t; bm._multiDrawStarts = L.s; bm._multiDrawCounts = L.c; };
  bm.onAfterShadow = () => { if (cerca) { pone(cerca); cerca = null; } }; bm.addEventListener?.('dispose', () => lejos?.t.dispose());
  const cubo = (cam) => cam.parent?.type === 'CubeCamera';
  // la primera captura de la sonda de reflejos (en teléfonos, la única) mira en las seis direcciones: lleva todo el circuito, no sólo lo que hay delante
  bm.onBeforeRender = (r, sc, cam) => { if (sc.userData.sondaTodo) { if (!(ok && deSonda)) rehacer(cam, true); } else if (!(cubo(cam) && nTot && ok && !deSonda) && !vale(cam)) rehacer(cam); bm._multiDrawCount = nTot; };
  bm.onBeforeShadow = (r, o, cam, lc) => {
    if (lc.right > 100) { // cascada lejana (se redibuja de vez en cuando): con su propia lista; antes pisaba la de cámara y había que rehacerla en el mismo cuadro
      _f.setFromProjectionMatrix(_m.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse)); const b = bytes(), t0 = bm._indirectTexture; let k = 0;
      if (!lejos || lejos.t.image.data.length !== t0.image.data.length) { lejos?.t.dispose(); lejos = { t: new THREE.DataTexture(t0.image.data.slice(), t0.image.width, t0.image.height, t0.format, t0.type), s: bm._multiDrawStarts.slice(), c: bm._multiDrawCounts.slice() }; } // textura propia: clone() comparte los datos con la original y las dos listas se pisaban
      cerca = { t: t0, s: bm._multiDrawStarts, c: bm._multiDrawCounts }; pone(lejos); for (let i = 0; i < bm._instanceInfo.length; i++) if (visto(i) && enLuz(_f, i, 0)) pon(k++, i, b); lejos.t.needsUpdate = true; bm._multiDrawCount = k; return;
    }
    hayLuz.v = lc; if (!vale(cam)) rehacer(cam); bm._multiDrawCount = nPre;
  };
  // sucio: rehacer ya · cambio: algo cambió de nivel de detalle (basta con que entre en la próxima lista)
  return { sucio() { ok = false; }, cambio() { pend = true; }, poner(i, x, y, z, r) { E[i * 4] = x; E[i * 4 + 1] = y; E[i * 4 + 2] = z; E[i * 4 + 3] = r; } };
}
export function esferaDe(bm, geo, mat, E, i) { bm.getBoundingSphereAt(geo, _e); _e.applyMatrix4(mat); E[i * 4] = _e.center.x; E[i * 4 + 1] = _e.center.y; E[i * 4 + 2] = _e.center.z; E[i * 4 + 3] = Math.max(E[i * 4 + 3], _e.radius); }
