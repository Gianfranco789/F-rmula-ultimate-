// [envLab] FORMULA ULTIMATE — modo de pruebas de entorno dentro del juego (SOLO DESARROLLO).
// Se carga únicamente con ?envlab=1. Desactivado por defecto; sin el indicador este módulo ni se descarga.
//
// Cinco categorías independientes, cada una reversible al instante (sin reiniciar la carrera):
//   night  · iluminación nocturna por focos (campo de luces por fragmento, oscuridad real entre focos)
//   veg    · vegetación 3D con LOD (árboles 3D cerca, tarjetas originales lejos, fundido por tramado)
//   land   · landmarks y terreno (peralte histórico de Monza, detalle macro del terreno)
//   arch   · arquitectura y gradas (gradas con asientos instanciados y cubierta de acero)
//   water  · agua y grava (material de agua con orilla/profundidad, trampas de grava con relieve)
// El entorno original sigue siendo la referencia: "Original" apaga todo y devuelve la escena tal cual.
//
// URL: ?envlab=1[&lab=all|night,veg,land,arch,water][&labui=0]   ·   tecla F9: mostrar/ocultar el panel
// API de consola / capturas: window.__envlab.set('veg', true) · .all(false) · .state() · .stats()
import * as THREE from 'three';
import { labU, disposeGroup } from './common.js';

const CATS = [
  { id: 'night', label: 'Iluminación nocturna', mod: () => import('./night.js') },
  { id: 'veg', label: 'Vegetación 3D + LOD', mod: () => import('./vegetation.js') },
  { id: 'land', label: 'Landmarks y terreno', mod: () => import('./landmarks.js') },
  { id: 'arch', label: 'Arquitectura y gradas', mod: () => import('./architecture.js') },
  { id: 'water', label: 'Agua y grava', mod: () => import('./watergravel.js') }
];

export function createEnvLab({ renderer, camera, params }) {
  const wanted = new Set();
  const lp = params.get('lab');
  if (lp) for (const k of lp.split(',')) { if (k === 'all') CATS.forEach(c => wanted.add(c.id)); else if (CATS.some(c => c.id === k)) wanted.add(k); }
  let ctx = null;            // contexto de la carrera activa
  const handles = {};        // id → handle construido (perezoso)
  const on = {};             // id → activo
  const notes = {};          // id → nota de aplicabilidad / tiempo de construcción
  let panel = null, busy = Promise.resolve();

  // ---------------------------------------------------------------- panel (solo con ?envlab=1)
  function makePanel() {
    if (panel) return panel;
    const css = document.createElement('style');
    css.textContent = `#envLab{position:fixed;left:12px;top:50%;transform:translateY(-50%);z-index:9999;font:12px/1.35 system-ui,sans-serif;color:#e8ecef;
      background:rgba(12,14,18,.86);border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:10px 12px;min-width:236px;backdrop-filter:blur(6px);pointer-events:auto}
      #envLab h4{margin:0 0 6px;font-size:11px;letter-spacing:.12em;color:#ffb13b}#envLab label{display:flex;gap:8px;align-items:center;margin:3px 0;cursor:pointer}
      #envLab small{display:block;color:#9aa4ad;margin:0 0 4px 24px;font-size:10.5px}#envLab .row{display:flex;gap:6px;margin-top:8px}
      #envLab button{flex:1;background:#262b33;color:#e8ecef;border:1px solid #3a414b;border-radius:5px;padding:5px 6px;cursor:pointer;font:inherit}
      #envLab button:hover{background:#323844}#envLab .st{margin-top:6px;color:#9aa4ad;font-size:10.5px;white-space:pre-line}`;
    document.head.appendChild(css);
    panel = document.createElement('div'); panel.id = 'envLab';
    panel.innerHTML = `<h4>ENV LAB · DEV ONLY</h4>` + CATS.map(c => `<label><input type="checkbox" data-c="${c.id}"> ${c.label}</label><small data-n="${c.id}"></small>`).join('') +
      `<div class="row"><button data-a="orig">Original</button><button data-a="all">Todo</button></div><div class="st"></div>`;
    panel.addEventListener('change', e => { const c = e.target.dataset.c; if (c) api.set(c, e.target.checked); });
    panel.addEventListener('click', e => { const a = e.target.dataset?.a; if (a) api.all(a === 'all'); });
    // el panel no debe robar teclas de conducción
    panel.addEventListener('keydown', e => e.stopPropagation());
    if (params.get('labui') === '0') panel.style.display = 'none';
    document.body.appendChild(panel);
    addEventListener('keydown', e => { if (e.code === 'F9') { panel.style.display = panel.style.display === 'none' ? '' : 'none'; e.preventDefault(); } });
    return panel;
  }
  function syncPanel(status = '') {
    if (!panel) return;
    for (const c of CATS) {
      const cb = panel.querySelector(`[data-c="${c.id}"]`), n = panel.querySelector(`[data-n="${c.id}"]`);
      cb.checked = !!on[c.id]; cb.disabled = !ctx;
      n.textContent = notes[c.id] || '';
    }
    panel.querySelector('.st').textContent = status || (ctx ? `${ctx.def.nombre} · calidad ${ctx.quality}` : 'Inicia una carrera');
  }

  async function ensure(id) {
    if (handles[id] || !ctx) return handles[id];
    const cat = CATS.find(c => c.id === id);
    const m = await cat.mod();
    const t0 = performance.now();
    const h = await m.create(ctx);
    const ms = performance.now() - t0;
    if (!ctx) { h.dispose(); return null; }
    handles[id] = h;
    notes[id] = (h.note ? h.note + ' · ' : '') + `construido en ${ms.toFixed(0)} ms`;
    h.buildMs = ms;
    return h;
  }
  async function setNow(id, v) {
    if (!ctx) return;
    if (v) {
      const h = await ensure(id);
      if (!h) return;
      h.enable(); on[id] = true;
    } else {
      handles[id]?.disable(); on[id] = false;
    }
    syncPanel();
  }

  const api = {
    // encadena las peticiones (evita carreras al pulsar rápido)
    set(id, v) { busy = busy.then(() => setNow(id, v)).catch(e => console.error('[envLab]', id, e)); return busy; },
    all(v) { for (const c of CATS) api.set(c.id, v); return busy; },
    state() { const o = {}; for (const c of CATS) o[c.id] = !!on[c.id]; return o; },
    notes() { return { ...notes }; },
    ready() { return busy; },
    info() { const o = {}; for (const c of CATS) if (handles[c.id]) o[c.id] = { on: !!on[c.id], buildMs: +handles[c.id].buildMs.toFixed(1), ...(handles[c.id].info?.() || {}) }; return o; },
    get ctx() { return ctx; }
  };
  window.__envlab = api;

  return {
    api,
    async attach({ scene, track, env, def, quality }) {
      makePanel();
      const root = new THREE.Group(); root.name = 'envLab'; scene.add(root);
      ctx = { scene, track, env, def, quality, lab: track.lab, renderer, camera, root, handles };
      for (const c of CATS) { on[c.id] = false; notes[c.id] = ''; }
      syncPanel('Preparando…');
      for (const id of wanted) await setNow(id, true).catch(e => console.error('[envLab]', id, e));
      syncPanel();
    },
    detach() {
      for (const id of Object.keys(handles)) { try { handles[id].disable(); handles[id].dispose(); } catch (e) { console.error('[envLab]', e); } delete handles[id]; }
      if (ctx) disposeGroup(ctx.root);
      // al salir de la carrera se recuerdan las categorías activas para la siguiente
      wanted.clear(); for (const c of CATS) if (on[c.id]) wanted.add(c.id);
      ctx = null; syncPanel();
    },
    update(cam, t) {
      if (!ctx) return;
      labU.uLabCam.value.copy(cam.position);
      for (const id in handles) if (on[id] && handles[id].update) handles[id].update(cam, t);
    }
  };
}
