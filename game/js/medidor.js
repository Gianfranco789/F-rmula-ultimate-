// FORMULA ULTIMATE — Medidor de rendimiento: se abre tocando el contador de FPS en carrera.
// Con la imagen quieta dibuja varias veces el mismo cuadro, apaga una parte por vez y mide cuánto baja. Cada medida espera a que la placa
// termine (readPixels), así cuenta su trabajo y no sólo el del código. No guarda ni envía nada: el resultado queda en pantalla para capturarlo.
const PARTES = [
  ['Gradas, vallas y edificios', n => /^mundo_(kit|edificios|hitos)/.test(n)],
  ['Público y carteles', n => /^mundo_(gente|rotulos)/.test(n)],
  ['Árboles', n => /arbol/.test(n)],
  ['Pasto y suelo', n => /^pista_(ground|grass|gravel|runoff|suelo|horizonte)/.test(n)],
  ['Asfalto y pianos', n => /^pista_(road|edge|kerb|paint|kpaint)/.test(n)]
];
const css = 'position:fixed;inset:0;z-index:9999;background:rgba(8,10,14,.94);color:#f2f1ec;font:500 12.5px/1.3 system-ui,sans-serif;padding:8px max(22px,env(safe-area-inset-right)) 8px max(22px,env(safe-area-inset-left));overflow:auto;-webkit-user-select:none;user-select:none';

export async function medir({ renderer, post, scene, race, datos, cuadros, seguir }) {
  const gl = renderer.getContext(), px = new Uint8Array(4), caja = document.createElement('div'); caja.id = 'medidor'; caja.style.cssText = css.replace('rgba(8,10,14,.94)', 'rgba(8,10,14,.55)'); document.body.appendChild(caja);
  const espera = () => new Promise(r => requestAnimationFrame(r)), vivo = () => seguir() && !document.hidden;
  // órdenes de dibujo de verdad: en iOS cada pieza de un lote se procesa por separado y renderer.info cuenta el lote como una sola
  const cuenta = () => { let n = 0; const ext = gl.getExtension('WEBGL_multi_draw'), t = []; const pon = (o, k, f) => { if (!o || typeof o[k] !== 'function') return; const propia = Object.prototype.hasOwnProperty.call(o, k), v = o[k]; o[k] = function (...a) { n += f(a); return v.apply(this, a); }; t.push(() => { if (propia) o[k] = v; else delete o[k]; }); };
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) pon(gl, k, () => 1); for (const k of ['multiDrawElementsWEBGL', 'multiDrawArraysWEBGL', 'multiDrawElementsInstancedWEBGL']) pon(ext, k, a => a[1].grupos ? 0 : a[a.length - 1]);      // un lote agrupado (recorte.js) se cuenta cuando sale como instancias
    try { post.render(); } finally { t.forEach(f => f()); } return n; };
  const mide = async (seg, antes) => { const A = [], dib = () => { antes?.(); post.render(); }; for (let i = 0; i < 2; i++) { dib(); await espera(); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (const t0 = performance.now(); performance.now() - t0 < seg * 1000 || A.length < 3;) { if (!vivo()) throw new Error('cortado'); const t = performance.now(); for (let i = 0; i < 3; i++) dib(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); A.push((performance.now() - t) / 3); await espera(); }
    A.sort((a, b) => a - b); const c = A.slice(Math.floor(A.length * .2), Math.max(1, Math.ceil(A.length * .8))); return c.reduce((a, b) => a + b, 0) / c.length; };
  // piezas de cada parte
  const deAuto = new Map(); for (const c of race.cars) c.model?.root?.traverse(o => deAuto.set(o, c.isPlayer ? 'Tu auto' : 'Rivales')); const G = new Map([...PARTES.map(p => [p[0], []]), ['Rivales', []], ['Tu auto', []]]);
  let lejana = null; scene.traverse(o => { if (o.isDirectionalLight && o.castShadow && o.shadow.autoUpdate === false) lejana = o; if (!(o.isMesh || o.isPoints || o.isLine)) return; const k = deAuto.get(o) || PARTES.find(p => p[1](o.name || ''))?.[0]; if (k) G.get(k).push(o); });
  const u = post.final.uniforms, vb = u.bloomK.value, va = u.aa.value, esc = post.scale, au = renderer.shadowMap.autoUpdate, casos = [];
  for (const [k, L] of G) if (L.length) casos.push([k, () => { const m = L.map(o => o.layers.mask); for (const o of L) o.layers.mask = 0; return () => L.forEach((o, i) => { o.layers.mask = m[i]; }); }]);
  casos.push(['Sombras', () => { renderer.shadowMap.autoUpdate = false; return () => { renderer.shadowMap.autoUpdate = au; }; }]);
  casos.push(['Brillo y suavizado final', () => { u.bloomK.value = 0; u.aa.value = 0; return () => { u.bloomK.value = vb; u.aa.value = va; }; }]);
  casos.push(['Mitad de resolución', () => { post.setScale(esc * .5); return () => post.setScale(esc); }]);
  const total = casos.length + 5, R = []; let paso = 0, volver = null, corte = false; const di = t => { caja.innerHTML = `<div style="position:absolute;left:0;right:0;top:42%;text-align:center"><b style="font-size:22px">Midiendo ${++paso} de ${total}</b><br>${t} · no toques la pantalla</div>`; };
  let b0, b1, b2, extra = 0, fondo = 0, ord = 0;
  try {
    ord = cuenta(); di('Todo'); b0 = await mide(1.6); let mitad = Math.ceil(casos.length / 2);
    for (const [k, apaga] of casos) { if (!mitad--) { di('Todo'); b1 = await mide(1.2); } di(k); volver = apaga(); const ms = await mide(1.1); volver(); volver = null; R.push([k, ms]); }
    di('Resolución mínima'); volver = (() => { post.setScale(.08); return () => post.setScale(esc); })(); fondo = await mide(1.1); volver(); volver = null;
    if (lejana) { di('Sombra lejana'); extra = await mide(1.1, () => { lejana.shadow.needsUpdate = true; }); } else paso++;
    di('Todo'); b2 = await mide(1.2);
  } catch (e) { corte = true; if (e.message !== 'cortado') console.error('[medidor]', e); } finally { volver?.(); }
  if (corte) { caja.remove(); return null; }
  const base = (b0 + b1 + b2) / 3, f = v => v.toFixed(1), dbg = gl.getExtension('WEBGL_debug_renderer_info'), gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), Q = [...cuadros].sort((a, b) => a - b), prom = Q.reduce((a, b) => a + b, 0) / (Q.length || 1);
  const filas = R.map(([k, ms]) => [k, base - ms]).sort((a, b) => b[1] - a[1]), linea = ([k, v]) => `<tr><td style="padding:1px 14px 1px 0">${k}</td><td style="text-align:right">${f(v)} ms</td><td style="text-align:right;padding-left:12px">${Math.round(v / base * 100)} %</td></tr>`;
  const res = { base, bases: [b0, b1, b2], filas, fondo, lejana: extra ? extra - base : 0, ordenes: ord, promedio: prom, peor: Q[Q.length - 1] || 0 };
  caja.style.cssText = css; caja.innerHTML = `<div style="display:flex;justify-content:space-between;gap:16px;align-items:center"><b style="font-size:18px">Medidor · captura esta pantalla</b><button id="medCerrar" type="button" style="font:700 15px system-ui;padding:9px 20px;border:0;background:#e10600;color:#fff">Cerrar</button></div>
    <div style="display:flex;gap:34px;margin-top:6px;"><div style="flex:none"><b>Cuánto baja el cuadro al sacar cada parte</b><table style="border-collapse:collapse;font-variant-numeric:tabular-nums">${filas.map(linea).join('')}</table></div>
    <div style="flex:1;min-width:0;font-variant-numeric:tabular-nums"><b>Cuadro completo: ${f(base)} ms</b> (${f(b0)} / ${f(b1)} / ${f(b2)})<br>Antes de medir: ${f(prom)} ms de promedio, peor ${Math.round(res.peor)}<br>Con resolución mínima: ${f(fondo)} ms<br>Rehacer la sombra lejana: +${f(res.lejana)} ms<br>Órdenes de dibujo: ${ord}<br><br><span id="medDatos" style="opacity:.75"></span></div></div>`;
  caja.querySelector('#medDatos').textContent = [...datos, gpu].join(' · '); await new Promise(r => { caja.querySelector('#medCerrar').onclick = r; }); caja.remove(); return res;
}
