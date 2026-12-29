// FORMULA ULTIMATE — Escenas de la historia en 3D: personas de js/people.js dentro del box, con planos y contraplanos.
// showroom.js le cede la cámara mientras hay escena. La interfaz (js/modes/ui.js) manda: poner(escena) → linea(quién, gesto, ánimo) → quitar().
import * as THREE from 'three';
import { preloadPeople, preloadCara, liberarCaras, createPerson } from './people.js';
import { logoOf } from './crest.js';
const PI = Math.PI, cl = (v, a, b) => Math.min(b, Math.max(a, v));
// lugar: a = tú, b = quien te habla · plano general (p, l, f) · coche a la vista · quién del taller se queda
export const LUGARES = {
  despacho: { a: [4.35, -3.15], b: [5.55, -3.75], g: { p: [6.5, 1.55, -.9], l: [4.75, 1.2, -3.9], f: 42 } },
  muro: { a: [-5.15, .55], b: [-5.95, 1.75], c: [-5.75, -.15], g: { p: [-2.7, 1.62, 1.9], l: [-6.4, 1.3, .95], f: 44 } },
  box: { a: [3.05, .95], b: [2.0, 1.75], coche: 1, taller: ['cockpit', 'rueda'], g: { p: [4.9, 1.5, 3.6], l: [1.7, 1.05, .5], f: 40 } },
  prensa: { a: [0, -.6], panel: 1, g: { p: [.75, 1.5, 2.5], l: [0, 1.42, -.7], f: 34 } },
  telefono: { a: [-3.7, 4.9], g: { p: [-1.5, 1.6, 2.6], l: [-4.1, 1.42, 5.6], f: 38 } },
  estreno: { a: [1.75, 2.3], b: [1.95, .95], coche: 1, taller: ['cockpit', 'rueda', 'tableta'], g: { p: [-.6, .85, 6.3], l: [.95, .95, .9], f: 42 } }
};
const ROPA = { tu: ['pelo', 'piloto'], rival: ['pelo', 'piloto'], ing: ['auricular', 'mecanico'], jefe: ['pelo', 'jefe'], director: ['pelo', 'jefe'], mate: ['pelo', 'piloto'] };
const NEUTRO = { id: 'neutro', nombre: '', c1: '#23272f', c2: '#e9eaec', c3: '#23272f' };      // dirección de carrera: sin colores de ningún equipo

export function createEscenario({ parent }) {
  const root = new THREE.Group(); root.name = 'escenario'; root.visible = false; parent.add(root);
  const PUNTUAL = new Set(['saludar', 'pulgar', 'festejo', 'aplaudir', 'victoria']), Hs = new THREE.Vector3(), Os = new THREE.Vector3(); let asiente = -1, corte = true;   // Hs, Os: cabezas suavizadas para la cámara
  let on = null, gente = {}, t = 0, tl = 0, plano = null, quien = 'tu', panel = null, seq = 0, n = 0, habla = 0;
  const luz = new THREE.SpotLight('#fff0df', 0, 9, .75, .9, 2), contra = new THREE.PointLight('#cfe0ff', 0, 5, 2);
  const V = new THREE.Vector3(), H = new THREE.Vector3(), O = new THREE.Vector3(), D = new THREE.Vector3();
  const cam = { p: new THREE.Vector3(), l: new THREE.Vector3(), f: 40 };
  const sg = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(.5, 'rgba(0,0,0,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }); })(), sq = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-PI / 2);
  function quitar() {
    seq++; for (const k in gente) { gente[k].root.removeFromParent(); gente[k].dispose(); } gente = {}; liberarCaras(); root.clear(); root.visible = false; on = null; parent.remove(luz, luz.target, contra);
    if (panel) { panel.material.map.dispose(); panel.material.dispose(); panel.geometry.dispose(); panel = null; }
  }
  // e: { lugar, equipo, rivalEquipo, quienes: ['tu','ing'…], cabezas: {tu:0…} }
  async function poner(e) {
    quitar(); const id = seq, L = LUGARES[e.lugar] || LUGARES.box; if (!await preloadPeople() || id !== seq) return false;
    await Promise.all(e.quienes.map(k => preloadCara(e.cabezas[k] ?? 0, true))); if (id !== seq) return false;
    on = L; root.visible = true; parent.add(luz, luz.target, contra); t = 0; n = 0;
    const otro = e.quienes.find(k => k !== 'tu'), tercero = L.c && e.quienes[2];
    for (const [k, q, w] of [['tu', L.a, L.b], [otro, L.b, L.a], [tercero, L.c, L.b]]) {
      if (!k || !q) continue; const [ropa, uniforme] = ROPA[k] || ROPA.ing, p = createPerson({ team: k === 'rival' ? e.rivalEquipo : k === 'director' ? NEUTRO : e.equipo, cabeza: e.cabezas[k] ?? 0, ropa, uniforme, detalle: k === tercero ? 'media' : 'alta', altura: k === 'jefe' ? 1.02 : k === 'rival' ? 1.01 : 1 }); if (!p) continue; p.vivo = true;
      p.root.position.set(q[0], 0, q[1]); p.yaw = w ? Math.atan2(w[0] - q[0], w[1] - q[1]) : Math.atan2(L.g.p[0] - q[0], L.g.p[2] - q[1]) + (L.panel ? 0 : .25); p.root.rotation.y = p.yaw; root.add(p.root); gente[k] = p;
      if (e.lugar === 'telefono') p.setProp('tableta');
      p.base = e.lugar === 'telefono' ? 'tableta' : k === 'ing' ? 'tableta' : 'reposo'; if (k === 'ing') p.setProp('tableta'); p.play(p.base, { fade: 0, t: k === 'tu' ? .4 : 1.3 }); p.update(0);
      const s = new THREE.Mesh(sq, sg); s.position.set(q[0], .014, q[1]); root.add(s);
    }
    if (L.panel) { panel = await hacerPanel(e.equipo); if (id !== seq) return false; panel.position.set(0, 1.42, -1.35); root.add(panel); }
    plano = null; cortar(true); return true;
  }
  async function hacerPanel(team) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#0e1116'; x.fillRect(0, 0, 1024, 512);
    const lg = logoOf(team), im = lg ? await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = lg.src; }) : null;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) { const X = i * 160 + (j % 2 ? 80 : 0), Y = j * 108 + 40; if ((i + j) % 2 && im) { const k = Math.min(110 / im.width, 58 / im.height); x.fillStyle = lg.bg || '#f4f4f2'; x.fillRect(X - 66, Y - 36, 132, 72); x.drawImage(im, X - im.width * k / 2, Y - im.height * k / 2, im.width * k, im.height * k); } else { x.fillStyle = '#f2f3f5'; x.font = 'italic 800 23px "Barlow Condensed","Arial Narrow",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('FORMULA', X, Y - 11); x.fillStyle = '#e10a1e'; x.fillText('ULTIMATE', X, Y + 11); } }
    const m = new THREE.CanvasTexture(c); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 4; return new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.6), new THREE.MeshStandardMaterial({ map: m, roughness: .7 }));
  }
  const cabeza = (p, o) => { p.bones.head.updateWorldMatrix(true, false); return p.bones.head.getWorldPosition(o); };
  // plano: general (con los dos) o contraplano por encima del hombro de quien escucha
  function cortar(general) { plano = general ? 'g' : 's'; tl = 0; n++; corte = true; }
  // quien habla mueve la boca y se dirige al otro; el que escucha lo mira
  function linea(k, gesto, animo = 0, seg = 2.5) {
    if (!on) return; const p = gente[k]; habla = p ? seg : 0; const antes = quien; quien = p ? k : 'tu';
    if (p) { const fin = p.base === 'tableta' && (!gesto || gesto === 'reposo'); if (gesto !== 'tableta' && k === 'ing' && gesto) p.setProp(null); if (gesto === 'tableta' && k === 'ing') p.setProp('tableta'); if (p.base === 'tableta' && k === 'tu') p.setProp(fin ? 'tableta' : null); const g = fin && k !== 'ing' ? 'tableta' : gesto || p.base; p.play(g, { fade: .8 }); p.manos = g === 'reposo' ? 1 : 0; p.puntual = PUNTUAL.has(g); p.mood = animo; }
    asiente = seg * (.45 + Math.random() * .4);
    if (Object.keys(gente).length > 2) return cortar(n % 2 === 1);      // reunión de tres: alterna el plano general, para que se vean todos
    if (n > 1 || antes !== quien) cortar(n === 1 ? false : !!Object.keys(gente)[1] && quien === antes && n % 3 === 2); else n++;
  }
  function update(dt) {
    if (!on) return null; t += dt; tl += dt; if (habla > -9) habla -= dt;
    const S = gente[quien] || gente.tu, otroK = Object.keys(gente).find(k => gente[k] !== S), Q = gente[otroK];
    if (S) cabeza(S, H); if (Q) cabeza(Q, O);
    if (asiente > 0 && (asiente -= dt) <= 0 && Q) Q.asentir(); if (S?.puntual && habla < -.6) { S.puntual = false; S.manos = 0; S.play(S.base, { fade: 1 }); }
    for (const k in gente) { const p = gente[k], yo = p === S, sil = Math.max(0, Math.sin(t * 13.1 + Math.sin(t * 3.7) * 1.6)), fr = cl(.62 + .55 * Math.sin(t * 2.3) + .3 * Math.sin(t * 5.9 + 2), 0, 1); p.boca = yo && habla > 0 ? cl(.05 + .5 * sil * fr, 0, .6) : 0; p.habla = yo && habla > 0 ? 1 : 0; p.gaze = Q ? (yo ? O : H) : on.panel ? on.g : null; if (p.gaze === on.g) p.gaze = V.set(...on.g.p); p.update(dt); }
    const G = on.g, ap = cam.p, al = cam.l; if (S) cabeza(S, V), corte ? Hs.copy(V) : Hs.lerp(V, 1 - Math.exp(-dt * 2.2)); if (Q) cabeza(Q, V), corte ? Os.copy(V) : Os.lerp(V, 1 - Math.exp(-dt * 2.2)); corte = false; H.copy(Hs); O.copy(Os);      // la cámara no copia cada movimiento de la cabeza
    if (plano === 'g' || !S) { const e = tl * .035; ap.set(...G.p); al.set(...G.l); D.subVectors(al, ap).normalize(); ap.addScaledVector(D, Math.min(.5, e)); cam.f = G.f; }
    else if (Q) { D.subVectors(H, O).setY(0).normalize(); const sx = -D.z, sz = D.x, lado = lado_(sx, sz); ap.set(O.x - D.x * .5 + sx * lado * .42, 1.66, O.z - D.z * .5 + sz * lado * .42); al.set(H.x + sx * lado * -.06, H.y - .06, H.z); cam.f = 27 - Math.min(2.2, tl * .25); }
    else { ap.set(...G.p); D.subVectors(ap, H).setY(0).normalize(); const d = on.panel ? 1.75 : 1.7; ap.set(H.x + D.x * d + D.z * .12, H.y + .02, H.z + D.z * d); al.set(H.x + D.z * -.0, H.y - .08, H.z); cam.f = 32 - Math.min(2.5, tl * .22); }
    // operador de cámara: respira, no está clavada
    ap.x += (Math.sin(t * .63) + .5 * Math.sin(t * 1.21 + 1)) * .009; ap.y += (Math.sin(t * .51 + 2) + .5 * Math.sin(t * 1.37)) * .007; al.x += Math.sin(t * .47 + 4) * .008; al.y += Math.sin(t * .39 + 1) * .006;
    // luz de cara al que habla, desde el lado de la cámara
    if (S) { luz.position.set(ap.x + (H.z - ap.z) * .35, 2.55, ap.z - (H.x - ap.x) * .35); luz.target.position.set(H.x, 1.35, H.z); luz.intensity = 8.5; contra.position.set(H.x * 2 - ap.x, 2.2, H.z * 2 - ap.z); contra.intensity = 2.2; }
    return cam;
  }
  // siempre del mismo lado del eje (el del plano general), para que no se crucen las miradas
  function lado_(sx, sz) { const m = [(on.a[0] + on.b[0]) / 2, (on.a[1] + on.b[1]) / 2]; return sx * (on.g.p[0] - m[0]) + sz * (on.g.p[2] - m[1]) > 0 ? 1 : -1; }
  return { poner, linea, quitar, update, get on() { return on; }, get gente() { return gente; } };
}
