// FORMULA ULTIMATE — Consola de menús: portada, núcleo de modos, navegación (teclado, mando, ratón y táctil), avisos de
// botones según el dispositivo, controles propios (selector, color, teclado en pantalla) y ritmo de dibujo del escenario.
import { TRACKS } from './tracks.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HUB = {
  story: { t: 'Historia', id: 'storyBtn' }, champ: { t: 'Campeonato', id: 'champBtn' }, quali: { t: 'Clasificación', id: 'qualiBtn' },
  quick: { t: 'Carrera rápida', id: 'raceBtn' }, online: { t: 'En línea', id: 'onlineBtn' }, garage: { t: 'Garaje' }, settings: { t: 'Ajustes' }
};
// zona del garaje que acompaña a cada pantalla y desplazamiento del encuadre [x, y]
const ZONE = { settings: ['settings', .2, 0], controls: ['wide', .12, 0], tracks: ['quick', .16, .02], championship: ['champ', .18, 0], online: ['wide', 0, 0] };
const MODE_ZONE = { story: ['story', .1, 0], champ: ['champ', .16, 0], quali: ['quick', .19, 0], race: ['quick', .19, 0] };

export function createShell(A) {
  // A: { state, show, audio, showroom, settings, setTeamBy, togglePause, isTouch, onAnyKey, getMode }
  let dev = A.isTouch ? 'touch' : 'kb', hub = 'quick', titleDone = false, layer = null;
  const body = document.body;

  // ---------------- avisos de botones ----------------
  const G = { kb: { ok: 'Intro', back: 'Esc', nav: '←→', nav4: '↑↓', side: 'Q E' }, pad: { ok: 'A', back: 'B', nav: '✛', nav4: '✛', side: 'LB RB' } };
  function prompts() {
    const el = $('#prompts'); if (!el) return; const s = A.state.screen, g = G[dev];
    const list = !g || ['hud', 'loading', 'title'].includes(s) ? [] : s === 'menu' ? [[g.nav, 'Elegir'], [g.ok, 'Entrar']] : s === 'garage' ? [[g.nav4, 'Mover'], [g.ok, 'Aplicar'], [g.side, 'Escudería'], [g.back, 'Volver']] : s === 'pause' ? [[g.nav4, 'Elegir'], [g.ok, 'Aceptar'], [g.back, 'Seguir']] : s === 'results' ? [[g.ok, 'Aceptar']] : [[g.nav4, 'Fila'], [g.nav, 'Cambiar'], [g.ok, 'Aceptar'], [g.back, 'Volver']];
    el.innerHTML = list.map(([k, l]) => `<span><kbd>${k}</kbd>${l}</span>`).join(''); el.dataset.dev = dev;
  }
  function setDev(d) { if (d === dev) return; dev = d; body.dataset.dev = d; prompts(); $('#titlePress').textContent = d === 'touch' ? 'Toca para empezar' : d === 'pad' ? 'Pulsa cualquier botón' : 'Pulsa cualquier tecla'; }
  body.dataset.dev = dev; if (dev === 'touch') $('#titlePress').textContent = 'Toca para empezar';

  // ---------------- portada ----------------
  function openTitle() {
    const set = A.showroom.set; A.showroom.snapShot('title'); A.showroom.setShift(A.isTouch ? .1 : .13, .04, true); A.cine?.setShift(.17, 0); set?.lightsOff(); A.show('title');
    setTimeout(() => A.showroom.set?.lightsOn(), 700);
  }
  function leaveTitle() {
    if (titleDone || A.state.screen !== 'title') return false; titleDone = true;
    A.audio.init(); A.audio.uiSfx?.('confirm'); A.showroom.set?.lightsOn(true); $('#title').classList.add('out'); setTimeout(() => A.show('menu'), 260); return true;
  }
  $('#title').addEventListener('click', () => leaveTitle());
  // Un toque vale solo para la pantalla donde empezó: si la pantalla cambió debajo del dedo, el «clic» que llega al levantarlo se
  // descarta (antes, tocar la portada podía pulsar a la vez lo que apareciera en ese sitio). Tras la portada o el podio, un doble toque
  // tampoco cuenta. Los clics de teclado y mando (detail 0) no pasan por aquí.
  let downAt = 0, screenAt = 0, calm = 0;
  addEventListener('pointerdown', () => { downAt = performance.now(); }, true);
  addEventListener('click', e => { if (e.detail && (downAt < screenAt || performance.now() < calm)) { e.stopPropagation(); e.preventDefault(); } }, true);
  function screenChanged(id, prev) { if (id === prev) return; pad.fresco = true; screenAt = performance.now(); if (prev === 'title' || id === 'results') calm = screenAt + 450; }

  // ---------------- núcleo de modos ----------------
  const info = { story: '', champ: '', quali: '', quick: '', online: 'Crea una sala y corre con tus amigos', garage: '', settings: 'Imagen, sonido, conducción y controles' };
  function hubFocus(ctx, quiet) {
    A.cine?.setShift(innerHeight < 520 ? .17 : .16, .05);
    if (!HUB[ctx]) return; const ch = ctx !== hub; hub = ctx;
    $$('#mainNav [data-ctx]').forEach(b => b.classList.toggle('sel', b.dataset.ctx === ctx));
    const T = $('#hubTitle'); if (ch || !T.textContent) { T.innerHTML = `<b>${HUB[ctx].t}</b>`; $('#hubSub').innerHTML = `<span>${esc(info[ctx])}</span>`; }
    const m = innerHeight < 520;
    A.showroom.setShift({ story: .17, champ: .12, quali: .1, quick: .15, settings: .1 }[ctx] ?? (m ? .13 : .12), { garage: .12, story: .03, champ: .03, quick: .05 }[ctx] ?? .02);
    A.showroom.setMenuContext(ctx); if (ch && !quiet) A.audio.uiSfx?.('move');
  }
  const nav = $('#mainNav');
  nav.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { const b = e.target.closest('[data-ctx]'); if (b) hubFocus(b.dataset.ctx, true); } });
  nav.addEventListener('focusin', e => { const b = e.target.closest('[data-ctx]'); if (b) hubFocus(b.dataset.ctx, true); });
  function hubStep(d) { const ks = $$('#mainNav [data-ctx]').filter(b => !b.hidden).map(b => b.dataset.ctx), i = (ks.indexOf(hub) + d + ks.length) % ks.length; const b = $(`#mainNav [data-ctx=${ks[i]}]`); hubFocus(ks[i]); b.focus({ preventScroll: true }); }
  // deslizar en cualquier punto para cambiar de modo; tocar el título entra
  { let x0 = null, y0 = 0; const m = $('#menu'); m.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
    m.addEventListener('pointerup', e => { if (x0 === null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) { m.dataset.swiped = Date.now(); hubStep(dx < 0 ? 1 : -1); } });
    m.addEventListener('click', e => { if (Date.now() - (+m.dataset.swiped || 0) < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
    let wt = 0; m.addEventListener('wheel', e => { const n = performance.now(); if (n - wt > 240 && Math.abs(e.deltaY) + Math.abs(e.deltaX) > 12) { wt = n; hubStep((e.deltaY || e.deltaX) > 0 ? 1 : -1); } }, { passive: true });
    $('#hubTitle').addEventListener('click', () => $(`#mainNav [data-ctx=${hub}]`)?.click()); }
  function setInfo(o) { Object.assign(info, o); if (A.state.screen === 'menu') $('#hubSub').innerHTML = `<span>${esc(info[hub])}</span>`; }

  // ---------------- controles propios ----------------
  function openLayer(html, cls, onKey) { closeLayer(); const el = document.createElement('div'); el.className = 'fu-layer ' + cls; el.innerHTML = html; body.appendChild(el); const prev = document.activeElement; layer = { el, onKey, prev }; el.addEventListener('pointerdown', e => { if (e.target === el) closeLayer(); }); requestAnimationFrame(() => el.classList.add('in')); return el; }
  function closeLayer() { if (!layer) return; const { el, prev, onClose } = layer; layer = null; el.remove(); onClose?.(); if (prev?.isConnected && body.classList.contains('kbnav')) prev.focus({ preventScroll: true }); }
  function pickList(sel) {
    const ops = [...sel.options], el = openLayer(`<div class="pk"><h3>${esc(sel.getAttribute('aria-label') || sel.closest('.m-row,.m-field')?.querySelector('span')?.textContent || 'Elegir')}</h3><div class="pk-l">${ops.map((o, i) => `<button type="button" data-i="${i}" class="${o.selected ? 'on' : ''}">${esc(o.textContent)}</button>`).join('')}</div></div>`, 'pick');
    el.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; A.audio.ui(); sel.selectedIndex = +b.dataset.i; closeLayer(); sel.dispatchEvent(new Event('change', { bubbles: true })); });
    const on = $('.on', el); on?.scrollIntoView({ block: 'center' }); if (body.classList.contains('kbnav')) on?.focus();
  }
  const h2hsv = (h) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b); let H = d ? (M === r ? (g - b) / d % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0; if (H < 0) H += 360; return [H, M ? d / M : 0, M]; };
  const hsv2h = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0'); }; return '#' + f(5) + f(3) + f(1); };
  function pickColor(inp) {
    let [h, s, v] = h2hsv(inp.value); const sw = ['#F3F2EE', '#C9CED4', '#7D848C', '#202327', '#0B0C0E', '#E10A1E', '#8E0612', '#E85B32', '#F0A51E', '#FFD400', '#2FA84F', '#0E7C86', '#2C6FD6', '#152F6B', '#6B3FA0', '#C2447A'];
    const el = openLayer(`<div class="pk col"><h3>${esc(inp.closest('label')?.querySelector('span')?.textContent || 'Color')}<i class="pc-now"></i></h3><div class="pc-sw">${sw.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>${[['Tono', 0, 360, h], ['Saturación', 0, 100, s * 100], ['Brillo', 0, 100, v * 100]].map(([n, a, b, x], i) => `<label class="pc-r"><span>${n}</span><input type="range" data-k="${i}" min="${a}" max="${b}" value="${x}"></label>`).join('')}<button type="button" class="cta pc-ok"><b>Usar color</b></button></div>`, 'pick');
    const sync = (emit = true) => { const c = hsv2h(h, s, v); $('.pc-now', el).style.background = c; const [a, b, d] = $$('.pc-r input', el); a.style.background = 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)'; b.style.background = `linear-gradient(90deg,${hsv2h(h, 0, v)},${hsv2h(h, 1, v)})`; d.style.background = `linear-gradient(90deg,#000,${hsv2h(h, s, 1)})`; if (emit) inp.value = c; };
    el.addEventListener('input', () => { const [a, b, d] = $$('.pc-r input', el).map(i => +i.value); h = a; s = b / 100; v = d / 100; sync(); });
    el.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { [h, s, v] = h2hsv(b.dataset.c); $$('.pc-r input', el).forEach((i, k) => { i.value = [h, s * 100, v * 100][k]; }); sync(); A.audio.ui(); } if (e.target.closest('.pc-ok')) { closeLayer(); } });
    layer.onClose = () => { inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }; sync(false); if (body.classList.contains('kbnav')) $('.pc-sw button', el).focus();
  }
  // teclado en pantalla (mando): letras, espacio, borrar y aceptar
  function osk(inp) {
    const rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNMÁÉÍÓÚ'], el = openLayer(`<div class="pk osk"><h3></h3>${rows.map(r => `<div>${[...r].map(c => `<button type="button" data-k="${c}">${c}</button>`).join('')}</div>`).join('')}<div><button type="button" data-k=" " class="w">Espacio</button><button type="button" data-k="<" class="w">Borrar</button><button type="button" data-k="ok" class="w on">Aceptar</button></div></div>`, 'pick'), h = $('h3', el); let v = inp.value;
    const sy = () => { h.textContent = v || '…'; }; sy(); el.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; A.audio.ui(); const k = b.dataset.k; if (k === 'ok') { inp.value = v; closeLayer(); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); return; } if (k === '<') v = v.slice(0, -1); else if (v.length < (inp.maxLength > 0 ? inp.maxLength : 24)) v += /[\s]$|^$/.test(v) ? k : k.toLowerCase(); sy(); }); $('[data-k=Q]', el).focus();
  }
  // sustituye los controles del sistema por los de la consola
  function enhance(root = document) {
    for (const s of $$('select:not([data-fu])', root)) { s.dataset.fu = 1; const w = document.createElement('div'); w.className = 'stp'; w.innerHTML = '<button type="button" class="st-a" data-d="-1" aria-label="Anterior"></button><button type="button" class="st-v"></button><button type="button" class="st-a r" data-d="1" aria-label="Siguiente"></button>'; s.after(w); w._s = s;
      const sy = () => { const v = $('.st-v', w), t = s.selectedOptions[0]?.textContent || '—'; if (v.textContent !== t) v.textContent = t; }; sy(); s._sync = sy; s.addEventListener('change', sy);
      w.addEventListener('click', e => { const a = e.target.closest('.st-a'); if (a) { stepSel(s, +a.dataset.d); return; } pickList(s); }); }
    for (const s of $$('select[data-fu]', root)) s._sync?.();
    for (const n of $$('input[type=number]:not([data-fu])', root)) { n.dataset.fu = 1; const mk = (d) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'nm-b'; b.textContent = d < 0 ? '−' : '+'; b.setAttribute('aria-label', d < 0 ? 'Menos' : 'Más'); b.onclick = (e) => { e.preventDefault(); d < 0 ? n.stepDown() : n.stepUp(); n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); A.audio.ui(); }; return b; }; const w = document.createElement('div'); w.className = 'nm'; n.before(w); w.append(mk(-1), n, mk(1)); }
    for (const c of $$('input[type=color]:not([data-fu])', root)) { c.dataset.fu = 1; c.addEventListener('click', e => { e.preventDefault(); pickColor(c); }); }
    for (const v of $$('.fu-scroll, .mode-body, .gp-pane, .m-tracks, .pk-l, .res-table-wrap, .settings-body, .ctrl-body, .track-grid', root)) if (!v.dataset.sc) { v.dataset.sc = 1; const f = () => { const h = v.scrollHeight - v.clientHeight, k = v.scrollWidth - v.clientWidth; v.classList.toggle('sc-t', v.scrollTop > 6); v.classList.toggle('sc-b', h - v.scrollTop > 6); v.classList.toggle('sc-l', v.scrollLeft > 6); v.classList.toggle('sc-r', k - v.scrollLeft > 6); }; v.addEventListener('scroll', f, { passive: true }); new ResizeObserver(f).observe(v); new MutationObserver(f).observe(v, { childList: true, subtree: true }); f(); }
  }
  function stepSel(s, d) { const n = s.options.length; s.selectedIndex = (s.selectedIndex + d + n) % n; A.audio.ui(); s.dispatchEvent(new Event('change', { bubbles: true })); }
  new MutationObserver(() => enhance()).observe($('#modeBody'), { childList: true });
  new MutationObserver(() => enhance($('#garage'))).observe($('#garage'), { childList: true, subtree: true });
  // arrastrar con el ratón para desplazar listas (sin barras del navegador)
  { let d = null; addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.target.closest('input')) return; const v = e.target.closest('[data-sc]'); d = v ? { v, x: e.clientX, y: e.clientY, l: v.scrollLeft, t: v.scrollTop, m: false } : null; }); addEventListener('pointermove', e => { if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.m && Math.hypot(dx, dy) < 7) return; d.m = true; d.v.scrollLeft = d.l - dx; d.v.scrollTop = d.t - dy; }); addEventListener('pointerup', () => { if (d?.m) addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true }); const x = d; d = null; if (x?.m) setTimeout(() => { }, 0); });
    addEventListener('wheel', e => { const v = e.target.closest?.('.m-tracks'); if (v && Math.abs(e.deltaY) > Math.abs(e.deltaX)) v.scrollLeft += e.deltaY; }, { passive: true }); }

  // ---------------- pestañas de Ajustes ----------------
  function settingsTab(k) { const bs = $$('#setTabs button'); if (!bs.some(b => b.dataset.t === k)) k = bs[0].dataset.t; bs.forEach(b => b.classList.toggle('on', b.dataset.t === k)); $$('#settingsForm .sgroup').forEach(g => g.classList.toggle('on', g.dataset.t === k)); $('#settingsForm').scrollTop = 0; }
  $('#setTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { A.audio.ui(); settingsTab(b.dataset.t); } });
  settingsTab('juego');

  // ---------------- navegación por foco ----------------
  const charla = () => $('#dialogo.on');   // escena de la historia: va por encima de la pantalla
  const root = () => layer?.el || charla() || document.getElementById(A.state.screen);
  const usable = (el) => el.offsetParent !== null && !el.disabled && getComputedStyle(el).visibility !== 'hidden';
  function focusables() {
    const r = root(); if (!r) return [];
    return $$('button, input, summary, [data-act=msg], [data-act=selOffer]', r).filter(el => usable(el) && !el.matches('.st-a, .nm-b, .back, #modeBack, input[type=color]:not([data-fu])') && !(el.closest('.seg, .chip-row, .cam-views, .sp-tabs') && !el.classList.contains('on') && $('.on', el.closest('.seg, .chip-row, .cam-views, .sp-tabs'))) && !el.closest('[hidden]'));
  }
  function focusEl(el) { if (!el) return; el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function focusFirst() { if (A.state.screen === 'menu' && !layer) { $(`#mainNav [data-ctx=${hub}]`)?.focus({ preventScroll: true }); return; } const l = focusables(); focusEl(l.find(e => e.matches('.on, #resume, #again')) || l.find(e => e.matches('.cta')) || l[0]); }
  const keyOf = (el) => el.dataset.name ? `[data-name="${el.dataset.name}"].on` : el.closest('[data-set]') ? `[data-set="${el.closest('[data-set]').dataset.set}"] .on` : el.closest('[id]') && el.closest('.seg, .chip-row') ? `#${el.closest('[id]').id} .on` : el.id ? '#' + el.id : el.dataset.act ? `[data-act="${el.dataset.act}"]${el.dataset.v != null ? `[data-v="${el.dataset.v}"]` : ''}${el.dataset.id ? `[data-id="${el.dataset.id}"]` : ''}` : el.dataset.tab ? `[data-tab="${el.dataset.tab}"]` : null;
  function adjust(cur, dx) {   // izquierda/derecha cambia el valor de la fila enfocada
    const g = cur.closest('.seg, .chip-row, .cam-views, .sp-tabs'); if (g) { const bs = $$('button', g).filter(usable), i = bs.indexOf(cur), n = bs[i + dx]; if (n) { const p = g.dataset.name || g.dataset.set || g.id; n.click(); requestAnimationFrame(() => { const q = n.isConnected ? n : $(keyOf(n)?.replace('.on', `[data-v="${n.dataset.v}"]`)) || $(keyOf(n) || 'x'); focusEl(q); }); } return true; }
    const s = cur.closest('.stp'); if (s) { const f = s._s.dataset.f, id = s._s.id; stepSel(s._s, dx); requestAnimationFrame(() => focusEl(s.isConnected ? cur : $(`${f ? `[data-f=${f}]` : '#' + id} + .stp .st-v`))); return true; }
    if (cur.type === 'range') { const st = Math.max(+cur.step || 1, (cur.max - cur.min) / 20); cur.value = +cur.value + dx * st; cur.dispatchEvent(new Event('input', { bubbles: true })); return true; }
    if (cur.type === 'number') { dx < 0 ? cur.stepDown() : cur.stepUp(); cur.dispatchEvent(new Event('input', { bubbles: true })); cur.dispatchEvent(new Event('change', { bubbles: true })); return true; }
    return false;
  }
  function move(dx, dy) {
    body.classList.add('kbnav'); if (A.state.screen === 'title') return;
    if (A.state.screen === 'menu' && !layer) { hubStep(dx || dy); return; }
    const list = focusables(); if (!list.length) return; const cur = document.activeElement;
    if (!list.includes(cur)) { focusFirst(); return; } if (dx && adjust(cur, dx)) return;
    const a = cur.getBoundingClientRect(), ax = a.left + (dy ? Math.min(a.width / 2, 90) : a.width / 2), ay = a.top + a.height / 2; let best = null, bs = Infinity, far = null, fs = -Infinity;
    for (const el of list) { if (el === cur) continue; const r = el.getBoundingClientRect(), x = r.left + (dy ? Math.min(r.width / 2, 90) : r.width / 2), y = r.top + r.height / 2, al = (x - ax) * dx + (y - ay) * dy, pe = Math.abs((x - ax) * dy) + Math.abs((y - ay) * dx);
      if (al > 4) { const sc = al + pe * (dy ? .55 : 2.4); if (sc < bs) { bs = sc; best = el; } } else { const sc = -al - pe * 3; if (sc > fs) { fs = sc; far = el; } } }
    if (best || (far && dy)) { focusEl(best || far); A.audio.uiSfx?.('move'); }      // vuelta completa al llegar al final
  }
  function back() {
    if (layer) { closeLayer(); return; } if (charla()) { $('.dg-skip', charla())?.click(); return; } const s = A.state.screen; if (s === 'title' || s === 'menu') return; if (s === 'pause') { A.togglePause(); return; }
    if (s === 'results') return; const b = $(`#${s} .back`); if (b) b.click();
  }
  function accept() { const el = document.activeElement, d = !layer && charla(); if (d && !$('[data-o]', d)) { d.click(); return; } if (d && !el?.matches('[data-o]')) { focusEl($('[data-o]', d)); return; } if (!el || el === body || !root()?.contains(el)) { focusFirst(); return; } if (el.matches('input[type=text], input:not([type]), input[data-f]:not([type=number]):not([type=range])') && dev === 'pad') { osk(el); return; } el.click(); }
  const inMenu = () => A.state.mode === 'menu' || A.state.paused || A.state.screen === 'results';
  const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false; if (!inMenu()) return false; setDev('kb'); if (A.state.screen === 'title') { if (!e.repeat) leaveTitle(); return true; }
    if (e.code === 'F11') return false; const ae = document.activeElement, typing = ae && ae.tagName === 'INPUT' && !['range', 'button', 'submit', 'color'].includes(ae.type);
    if (typing) { if (e.code === 'Escape' || e.code === 'Enter') { if (e.code === 'Enter' && ae.form) return true; ae.blur(); body.classList.add('kbnav'); } else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { e.preventDefault(); move(...dirs[e.code]); } return true; }
    if (dirs[e.code]) { e.preventDefault(); move(...dirs[e.code]); return true; }
    if (e.code === 'Escape' || e.code === 'Backspace') { if (A.state.screen === 'pause' && e.repeat) return true; if (A.state.screen !== 'pause' || layer) { back(); return true; } return false; }
    if (e.code === 'KeyQ' || e.code === 'KeyE') { shoulder(e.code === 'KeyQ' ? -1 : 1); return true; }
    if (e.code === 'Tab') { e.preventDefault(); shoulder(e.shiftKey ? -1 : 1); return true; }
    if (e.code === 'Enter' || e.code === 'Space') { body.classList.add('kbnav'); const el = document.activeElement; if (!el || el === body || !root()?.contains(el)) { e.preventDefault(); if (A.state.screen === 'menu') $(`#mainNav [data-ctx=${hub}]`)?.click(); else focusFirst(); return true; } if (el.tagName !== 'BUTTON' && el.tagName !== 'SUMMARY' && el.tagName !== 'INPUT') { e.preventDefault(); el.click(); return true; } }
    return false;
  }
  function shoulder(d) { if (charla()) return; const s = A.state.screen; if (s === 'garage') { A.setTeamBy(d); return; } const bar = s === 'settings' ? $$('#setTabs button') : s === 'modes' ? $$('#modeTabs button') : []; if (!bar.length || $('#modeTabs')?.hidden && s === 'modes') return; const i = bar.findIndex(b => b.classList.contains('on')); bar[(i + d + bar.length) % bar.length].click(); }
  const pad = { t: 0, n: 0, prev: {} };
  function pollPad(dt) {
    for (const p of navigator.getGamepads?.() || []) {
      if (!p) continue; const bt = (i) => !!p.buttons[i]?.pressed, ax = p.axes[0] || 0, ay = p.axes[1] || 0, dx = (bt(15) || ax > .55 ? 1 : 0) - (bt(14) || ax < -.55 ? 1 : 0), dy = (bt(13) || ay > .55 ? 1 : 0) - (bt(12) || ay < -.55 ? 1 : 0), any = p.buttons.some(b => b.pressed);
      if (any || dx || dy) setDev('pad'); pad.t -= dt;
      if (A.state.screen === 'title') { if (any && !pad.any) leaveTitle(); } else {
        if ((dx || dy) && pad.t <= 0) { move(dx, dx ? 0 : dy); pad.t = pad.n++ ? .11 : .36; } if (!dx && !dy) { pad.t = 0; pad.n = 0; }
        const now = { a: bt(0), b: bt(1), lb: bt(4), rb: bt(5), st: bt(9) }, v = pad.fresco ? now : pad.prev, hit = (k) => now[k] && !v[k];
        if (hit('a')) { body.classList.add('kbnav'); A.state.screen === 'menu' && !layer ? $(`#mainNav [data-ctx=${hub}]`)?.click() : accept(); } if (hit('b')) back(); if (hit('lb')) shoulder(-1); if (hit('rb')) shoulder(1); if (hit('st') && A.state.screen === 'pause') A.togglePause(); pad.prev = now; pad.fresco = false; }
      pad.any = any; break;
    }
  }
  let mv = 0; addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY) && (!A.isTouch || ++mv > 6)) { setDev('kb'); body.classList.remove('kbnav'); } }); addEventListener('pointerdown', e => { setDev(e.pointerType === 'touch' ? 'touch' : 'kb'); body.classList.remove('kbnav'); }, true);
  addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); }); addEventListener('dragstart', e => e.preventDefault());

  // ---------------- pantalla completa ----------------
  const fs = $('#fsBtn'); const doc = document, canFs = doc.documentElement.requestFullscreen || doc.documentElement.webkitRequestFullscreen; if (!canFs) fs.hidden = true;
  fs.onclick = () => { A.audio.ui(); const on = doc.fullscreenElement || doc.webkitFullscreenElement; try { const r = on ? (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc) : canFs.call(doc.documentElement, { navigationUI: 'hide' }); r?.catch?.(() => { }); } catch { /* el navegador puede negarlo */ } };
  doc.addEventListener('fullscreenchange', () => fs.classList.toggle('on', !!doc.fullscreenElement));

  // ---------------- carga: foto fija del circuito (main.js), datos y progreso ----------------
  function loading(def, facts) { $('#loadFacts').innerHTML = facts.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join(''); }
  function progress() { }

  // ---------------- ciclo de pantallas ----------------
  function onShow(id, prev) {
    closeLayer(); body.dataset.screen = id; prompts(); const sr = A.showroom; enhance(document.getElementById(id) || document); if (A.state.mode !== 'menu') return;
    if (id === 'menu') { titleDone = true; sr.set?.lightsOn(true); hubFocus(hub, true); if (body.classList.contains('kbnav')) setTimeout(focusFirst, 30); }
    else if (id === 'modes') zoneFor(A.getMode?.()); else if (ZONE[id]) { const [z, x, y] = ZONE[id]; sr.setMenuContext(z); sr.setShift(x, y); }
  }
  function zoneFor(mode, sub) { const z = MODE_ZONE[mode] || MODE_ZONE.race; let [k, x, y] = z; if (innerHeight < 520) { x *= .9; if (k === 'quick') y = -.07; } A.showroom.setMenuContext(k); A.showroom.setShift(x, y); }
  // el escenario se dibuja a ritmo pleno en portada, núcleo y garaje; detrás de listas y formularios basta una fracción
  let acc = 0; function shouldRender(dt) { const s = A.state.screen, q = A.settings.quality; if (s === 'loading') return false; acc += dt; const full = s === 'title' || s === 'menu' || s === 'garage' || A.showroom.enEscena, step = full ? (q === 'baja' ? 1 / 32 : 0) : q === 'baja' ? .5 : q === 'media' ? 1 / 22 : 1 / 32; if (acc < step) return 0; const r = acc; acc = 0; return Math.min(.1, r); }
  return { openTitle, leaveTitle, screenChanged, onShow, zoneFor, prompts, setInfo, hubFocus, key, pollPad, focusFirst, enhance, shouldRender, loading, progress, settingsTab, get hub() { return hub; }, get device() { return dev; } };
}
