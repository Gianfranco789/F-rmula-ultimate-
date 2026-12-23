// Recorre todas las pantallas y pulsa cada control: avisa de los que no cambian nada, de errores y de controles fuera de cuadro.
// Uso: node scripts/audit-ui.mjs [d|m|v] [pantallas,separadas,por,comas]   (ordenador, móvil apaisado, móvil vertical: en vertical solo se ve el aviso de girar)
import { chromium } from 'playwright'; import { readFileSync } from 'node:fs'; import { startServer } from '../server.mjs';
const V = process.argv[2] || 'd', sv = await startServer(0, '127.0.0.1'), OUT = process.env.OUT;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const cx = await b.newContext({ viewport: { d: { width: 1280, height: 720 }, m: { width: 844, height: 390 }, v: { width: 390, height: 844 } }[V], hasTouch: V !== 'd' });
await cx.addInitScript(readFileSync(new URL('./room-simulado.js', import.meta.url), 'utf8'));
const p = await cx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.stack?.slice(0, 260))); p.on('dialog', d => d.dismiss()); p.on('console', m => m.type() === 'error' && errs.push('console: ' + m.text().slice(0, 200)));
await p.goto(`http://127.0.0.1:${sv.address().port}/index.html?q=baja&dynres=0&nointro=1${V !== 'd' ? '&touch=1' : ''}`); await p.waitForSelector('#menu.show', { timeout: 60000 });
await p.evaluate(() => { let n = 0; window.__raf = requestAnimationFrame; });
const go = { menu: '', race: '#raceBtn', online: '#onlineBtn', sala: '#onlineBtn', story: '#storyBtn', champ: '#champBtn', quali: '#qualiBtn', garage: '[data-go=garage]', settings: '[data-go=settings]', controls: '[data-go=controls]' };
if (process.argv[3]) { const k = process.argv[3].split(','); for (const n in go) if (!k.includes(n)) delete go[n]; }
let tot = 0; const dead = [], out = [];
for (const [name, sel] of Object.entries(go)) {
  const open = async () => { await p.evaluate(([name, sel]) => { __game.show('menu'); if (sel) document.querySelector(sel).click(); }, [name, sel]); if (name === 'sala') { await p.waitForTimeout(80); if (await p.evaluate(() => !!document.querySelector('[data-on=create]'))) { await p.evaluate(() => document.querySelector('[data-on=create]').click()); await p.waitForSelector('.on-code'); } } await p.waitForTimeout(name === 'online' ? 250 : 60); };
  await open(); await p.waitForTimeout(500); if (OUT) await p.screenshot({ path: `${OUT}/${V}-${name}.png`, timeout: 60000 });
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.screen.show .mode-tabs button, .screen.show .gtab, .screen.show [role=tab]')].filter(e => e.offsetParent).map(e => e.textContent.trim()));
  for (const tab of tabs.length ? tabs : [null]) {
    const openT = async () => { await open(); if (tab) await p.evaluate(t => [...document.querySelectorAll('.screen.show .mode-tabs button, .screen.show .gtab, .screen.show [role=tab]')].find(e => e.textContent.trim() === t)?.click(), tab); };
    let from = 0; for (;;) { await openT();
    const r = await p.evaluate(async ({ name, tab, V, from }) => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), S = () => document.querySelector('.screen.show'), dead = [], out = []; let n = 0;
      const SKIP = /A la parrilla|Largar|A la pista|Salir a pista|Correr|Empezar|Comenzar|Firmar|Salir de la sala|Pantalla completa|Borrar|Reiniciar|Eliminar|Volver|Simular|Disputar|^Entrar$|Sesión/i;
      const list = () => [...S().querySelectorAll('button, select, input, a, [role=button], [data-act]')].filter(e => { const q = e.getBoundingClientRect(); return q.width && q.height && !e.disabled && getComputedStyle(e).visibility !== 'hidden'; });
      const label = e => (e.getAttribute('aria-label') || e.dataset.act && e.dataset.v && `${e.dataset.name || e.dataset.act}=${e.dataset.v}` || e.textContent.trim() || e.id || e.dataset.f || e.type).replace(/\s+/g, ' ').slice(0, 46);
      const hor = e => { for (let q = e; q && q !== document.body; q = q.parentElement) { const s = getComputedStyle(q); if (/auto|scroll/.test(s.overflowX + s.overflowY)) return true; } return false; };
      for (const e of list()) { const q = e.getBoundingClientRect(); if (!hor(e) && (q.left < -2 || q.top < -2 || q.right > innerWidth + 2 || q.bottom > innerHeight + 2)) out.push(`${label(e)} [${[q.left, q.top, q.right, q.bottom].map(Math.round)}]`); else if (!hor(e)) { const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); if (t && !e.contains(t) && !t.contains(e) && !t.closest('label')?.contains(e)) out.push(`${label(e)} tapado por ${t.id || t.className || t.tagName}`); } }
      const sig = () => document.body.className + document.body.dataset.screen + S().innerHTML + [...S().querySelectorAll('input,select')].map(e => e.value + e.checked).join() + JSON.stringify(localStorage) + !!document.querySelector('.fu-layer') + (document.querySelector('#toasts')?.textContent || '') + document.fullscreenElement;
      const cnt = Math.min(list().length, 90), id0 = S().id;
      for (let k = from; k < cnt; k++) {
        const e = list()[k]; if (!e) break; const l = label(e); if (SKIP.test(l) || e.matches('input[type=text], input:not([type])') || e.matches('.on, .sel, [aria-selected=true], [aria-pressed=true]')) continue; n++; const a = sig();
        if (e.tagName === 'SELECT') { if (e.options.length < 2) continue; e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); } else if (e.type === 'range') { e.value = +e.value === +e.max ? e.min : e.max; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } else e.click();
        await wait(45); let same = sig() === a; if (same) { await wait(260); same = sig() === a; } if (same) dead.push(l); document.querySelectorAll('.fu-layer').forEach(x => { x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
        if (__game.race) { dead.push('LARGA CARRERA: ' + l); break; }
        if (S().id !== id0) { return { n, dead, out, left: l, k }; }
      }
      return { n, dead, out };
    }, { name, tab, V, from });
    tot += r.n; for (const d of r.dead) dead.push(`${name}${tab ? '/' + tab : ''}: ${d}`); for (const d of r.out) out.push(`${name}${tab ? '/' + tab : ''}: ${d}`); if (!r.left) break; console.log(`   (${name}: «${r.left}» cambia de pantalla)`); from = r.k + 1; }
  }
}
console.log(`[${V}] ${tot} controles pulsados`); console.log('SIN EFECTO:', dead.length ? '\n  ' + dead.join('\n  ') : 'ninguno'); console.log('FUERA DE CUADRO O TAPADOS:', out.length ? '\n  ' + [...new Set(out)].join('\n  ') : 'ninguno'); console.log('ERRORES:', errs.length ? '\n' + [...new Set(errs)].join('\n') : 'ninguno');
await b.close(); process.exit(errs.length || dead.length || out.length ? 1 : 0);
