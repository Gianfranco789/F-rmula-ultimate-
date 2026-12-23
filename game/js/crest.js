// FORMULA ULTIMATE — Logotipo de equipo.
// Se muestra SIEMPRE el archivo original, sin redibujar ni recolorear (assets/logos, procedencia y licencia de cada
// uno en LICENSES/LOGOS.md). Si un equipo no tiene original disponible se escribe su nombre, sin escudo inventado.
// Los logotipos son marcas de sus titulares: ver LICENSES/LOGOS.md antes de distribuir el juego.
// API estable: crestSVG(team, { size, cls }) → cadena HTML (torre de tiempos, Modo historia, menús).
import { LOGOS } from './logos.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// código corto del equipo (codigo) o, en su defecto, iniciales del nombre
export function teamCode(t) {
  if (!t) return '';
  if (t.codigo) return String(t.codigo).slice(0, 3).toUpperCase();
  const words = String(t.nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[\s-]+/).filter(Boolean);
  const ini = words.length >= 2 ? words.slice(0, 3).map(w => w[0]).join('') : (words[0] || t.abrev || '').slice(0, 3);
  return ini.toUpperCase();
}

export const logoOf = (t) => t ? (t.logoUrl ? { src: t.logoUrl } : LOGOS[t.id] || null) : null;

// `bg`: fondo liso sobre el que el original se lee (los hay solo en negro o solo en blanco)
export function crestSVG(t, { size = 28, cls = 'crest' } = {}) {
  if (!t) return '';
  const n = esc(t.nombre || ''), l = logoOf(t);
  if (l) return `<span class="${cls} crest-logo" style="--cs:${size}px;background:${esc(l.bg || '#f4f4f2')}"><img class="crest-img" src="${esc(l.src)}" alt="${n}" title="${n}" decoding="async"${l.zoom ? ` style="scale:${l.zoom}"` : ''}></span>`;
  return `<span class="${cls} crest-name${size < 34 ? ' is-short' : ''}" style="--cs:${size}px" title="${n}">${size < 34 ? esc(teamCode(t)) : n}</span>`;
}

// nivel 1–5 como barras (sin símbolos de marca)
export const tierStars = (n = 0) => '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - n));
