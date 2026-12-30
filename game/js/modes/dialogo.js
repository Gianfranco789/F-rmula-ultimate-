// FORMULA ULTIMATE — Diálogos de la historia: subtítulos de cine sobre la escena 3D, decisiones y su efecto.
// La lógica vive en historia.js; aquí solo se muestra. Si el escenario 3D no carga, la escena se juega igual con fondo oscuro.
import { CAST } from './historia.js';
import { LUGARES } from '../escenario.js';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createDialogo({ api, sfx }) {
  let el = null, st = null, tm = 0;
  const self = { get abierto() { return !!st; }, adelantar: (g) => { if (g) api.escena.adelantar?.(quienesDe(g).map(k => (g.reparto?.[k] || CAST[k]).cabeza)); }, get fondo() { return st ? { k: 'escena', eq: st.eq.equipo?.id, coche: !!LUGARES[st.g.lugar]?.coche } : null; }, abrir, cerrar };
  function montar() {
    el = document.createElement('div'); el.id = 'dialogo'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="dg-t"></div><button type="button" class="dg-skip">Saltar</button><div class="dg-box"><div class="dg-n"></div><p class="dg-l" aria-live="polite"></p><div class="dg-o"></div><span class="dg-sig" aria-hidden="true"></span></div>';
    document.body.append(el);
    el.addEventListener('click', (e) => { if (!st) return; const o = e.target.closest('[data-o]'); if (o) return elegir(+o.dataset.o); if (e.target.closest('.dg-skip')) return saltar(); avanzar(); });
    addEventListener('keydown', (e) => { if (!st) return; const n = '123'.indexOf(e.key); if (st.fase === 'o' && n >= 0 && st.g.o[n]) { e.preventDefault(); e.stopImmediatePropagation(); elegir(n); } else if (['Enter', ' ', 'ArrowRight'].includes(e.key) && !e.target.closest?.('[data-o]')) { e.preventDefault(); e.stopImmediatePropagation(); avanzar(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); saltar(); } }, true);
  }
  const q = (s) => el.querySelector(s);
  const quienesDe = (g) => ['tu', ...new Set(g.l.map(l => l[0]).filter(k => k !== 'tu' && !CAST[k].voz)), ...(g.presentes || [])];
  async function abrir(g, eq, resolver, fin) {
    if (!el) montar(); const yo = st = { g, resolver, fin, i: -1, fase: 'carga', eq };
    q('.dg-t').innerHTML = `<b>${esc(g.t)}</b>`; q('.dg-n').innerHTML = ''; q('.dg-l').textContent = ''; q('.dg-o').innerHTML = ''; el.className = 'on carga'; document.body.classList.add('en-escena'); el.style.setProperty('--eq', eq.equipo.c1);
    // la charla empieza ya, sobre una foto del box; el 3D entra fundido cuando está listo
    const quienes = quienesDe(g); yo.fase = 'l'; avanzar();
    let ok = false; try { ok = await api.escena.poner({ lugar: g.lugar, equipo: eq.equipo, rivalEquipo: eq.rival, quienes, cabezas: Object.fromEntries(quienes.map(k => [k, (g.reparto?.[k] || CAST[k]).cabeza])) }, !!LUGARES[g.lugar]?.coche); } catch (e) { console.warn('[historia] escena 3D', e); }
    if (st !== yo) return; el.classList.remove('carga'); if (!ok) return el.classList.add('plano');
    if (yo.lin) api.escena.linea(...yo.lin);
  }
  function decir(k, texto, gesto, animo) {
    const c = { ...CAST[k], ...st.g.reparto?.[k] }; q('.dg-n').innerHTML = `<b>${esc(k === 'tu' ? st.g.tu : c.nombre)}</b>${k === 'tu' ? '' : `<small>${esc(c.rol)}</small>`}`;
    const p = q('.dg-l'); p.textContent = ''; el.classList.remove('lista'); st.txt = texto; let n = 0; clearInterval(tm);
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches; tm = setInterval(() => { n = quieto ? texto.length : n + 2; p.textContent = texto.slice(0, n); if (n >= texto.length) completo(); }, 32);
    api.escena.linea(...(st.lin = [k, gesto, animo || 0, Math.min(6, texto.length / 17)]));
  }
  function completo() { clearInterval(tm); tm = 0; q('.dg-l').textContent = st.txt; el.classList.add('lista'); if (st.fase === 'l' && st.i === st.g.l.length - 1) opciones(); }
  function opciones() { st.fase = 'o'; q('.dg-o').innerHTML = st.g.o.map((o, i) => `<button type="button" data-o="${i}">${esc(o[0])}</button>`).join(''); el.classList.add('elige'); if (document.body.classList.contains('kbnav')) q('[data-o]').focus(); }
  function avanzar() {
    if (tm) return completo(); if (st.fase === 'l' && st.i < st.g.l.length - 1) { st.i++; decir(...st.g.l[st.i]); } else if (st.fase === 'r') cerrar();
  }
  function saltar() { if (st.fase === 'r') return cerrar(); if (st.fase !== 'l') return; st.i = st.g.l.length - 1; decir(...st.g.l[st.i]); completo(); }
  function elegir(i) {
    if (st.fase !== 'o') return; st.fase = 'r'; sfx('confirm'); const r = st.resolver(i); q('.dg-o').innerHTML = ''; el.classList.remove('elige'); if (!r) return cerrar();
    const k = [...st.g.l].reverse().find(l => l[0] !== 'tu')?.[0] || 'tu'; decir(k, r.replica, 'reposo', r.efectos.filter(e => e[2]).length >= r.efectos.length / 2 ? .5 : 0);
    q('.dg-o').innerHTML = `<div class="dg-fx">${r.efectos.filter(e => Math.abs(e[1]) >= .2).map(([n, v, b]) => `<i class="${b ? 'si' : 'no'}">${esc(n)} ${v > 0 ? '▲' : '▼'}</i>`).join('')}</div>`;
  }
  function cerrar() { if (!st) return; clearInterval(tm); tm = 0; const f = st.fin; st = null; el.className = ''; document.body.classList.remove('en-escena'); api.escena.quitar(); f?.(); }
  return self;
}
