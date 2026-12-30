// FORMULA ULTIMATE — Fotos de fondo de los menús (assets/fondos/*.webp), sacadas del propio juego en calidad Alta (scripts/fotos-fondo.mjs).
// La del menú (menu-noche) es aparte: el auto modelo azul, dibujado en Blender a 2560×1440 con el mismo modelo 3D del juego (tools/blender/foto_menu.py).
// Los menús usan una foto fija en todas las calidades: aparecen al instante y no gastan placa ni batería. Cambia al volver a entrar, no sola.
// También cubren la espera mientras se arma el taller 3D.
const BASE = new URL('../assets/fondos/', import.meta.url).href, MENU = 'menu-noche';
export const EQUIPOS = new Set(['redbull', 'mclaren', 'ferrari', 'mercedes', 'astonmartin', 'alpine', 'williams', 'racingbulls', 'audi', 'haas', 'cadillac', 'f2-invicta', 'f2-hitech', 'f2-campos', 'f2-dams', 'f2-mp', 'f2-prema', 'f2-rodin', 'f2-art', 'f2-aix', 'f2-var', 'f2-trident']);
export function createFondo(el) {
  let cur = '', k = 0, on = false; const L = [...el.querySelectorAll('i')];
  function poner(key) {
    if (key === cur) return; cur = key; const im = new Image(); im.src = BASE + key + '.webp';
    im.decode().then(() => { if (cur !== key) return; k ^= 1; const a = L[k]; a.style.backgroundImage = `url("${im.src}")`; a.dataset.k = key; a.classList.add('ver'); L[k ^ 1].classList.remove('ver'); }, () => { if (cur === key) cur = ''; });
  }
  return {
    url: key => BASE + key + '.webp',
    // key: nombre de la foto; 'menu' es la general
    ver(key, espera = false) { el.classList.toggle('espera', espera); if (key === 'menu') key = MENU; poner(key); if (!on) { on = true; el.classList.add('show'); } },
    quitar() { if (on) { on = false; el.classList.remove('show'); } },
    get activo() { return on; }, get foto() { return cur; }
  };
}
