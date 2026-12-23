// Construye los circuitos REALES del juego en Node (sin navegador) para las pruebas de simulación.
// Solo se simula la capa de dibujo (canvas 2D, imágenes): la geometría, los muros, las superficies y la parrilla
// son exactamente los de trackBuilder.js.
const noop = () => {};
const grad = { addColorStop: noop };
const makeCtx = (cv) => new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'canvas') return cv;
    if (k === 'getImageData' || k === 'createImageData') return (x, y, w, h) => { if (h === undefined) { w = x; h = y; } w = Math.max(1, w | 0); h = Math.max(1, h | 0); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
    if (k === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
    if (/^create.*Gradient$/.test(k) || k === 'createPattern') return () => grad;
    return noop;
  },
  set(t, k, v) { t[k] = v; return true; }
});
const el = () => { const e = { width: 1, height: 1, style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop }, addEventListener: noop, removeEventListener: noop, setAttribute: noop, appendChild: noop, toDataURL: () => '' }; e.getContext = () => (e._c || (e._c = makeCtx(e))); return e; };
globalThis.document ??= { createElement: el, createElementNS: el, addEventListener: noop, getElementById: () => null, querySelector: () => null, documentElement: el(), body: el() };
globalThis.window ??= globalThis;
globalThis.self ??= globalThis;
globalThis.location ??= { search: '', href: 'http://localhost/' };
globalThis.Image ??= class { set src(v) {} };
if (!globalThis.addEventListener) globalThis.addEventListener = noop;

export async function headlessTrack(idx) {
  const { TRACKS } = await import('../game/js/tracks.js');
  const { buildTrack } = await import('../game/js/trackBuilder.js');
  const def = Object.assign({}, TRACKS[idx]);
  const t = buildTrack(def, 'baja', { headless: true });
  t.group = null; t.animated = [];
  // sin los modelos 3D en Node el constructor no planifica los boxes: se hace aquí con la misma función del juego
  if (!t.pit) try { (await import('../game/js/worldBuilder.js')).planPit?.(t, !!t.urbano); } catch { /* sin mundo nuevo */ }
  return t;
}
