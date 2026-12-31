// Pruebas de audio en el navegador (motor real, interfaz real):
// música de menús tras un gesto, parada al empezar carrera, reanudación al volver, sin instancias dobles,
// render diferido del tema original, ajustes de sonido persistentes, sonidos de interfaz sin excepciones,
// narrador sin speechSynthesis (solo subtítulos), atenuación del narrador y cadena maestra sin saturación.
// Uso: node scripts/test-audio-browser.mjs
import { chromium } from 'playwright';
import { startServer } from '../server.mjs';

const server = await startServer(0, '127.0.0.1');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await ctx.route('**/*', r => ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
let pass = 0, fail = 0;
const ok = (n, c, info = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${typeof info === 'string' ? info : JSON.stringify(info)}`); };
const BASE = `http://127.0.0.1:${server.address().port}/index.html?q=baja&screen=menu`;   // sin portada: el primer gesto se prueba aquí

// cuenta las fuentes de música realmente sonando (AudioBufferSourceNode conectadas al reproductor) y los motores en vivo
const INSTR = () => {
  window.__musicStarts = 0;
  const orig = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer && this.buffer.duration > 10) window.__musicStarts++; return orig.apply(this, a); };
};

const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.addInitScript(INSTR);
await page.goto(BASE);
await page.waitForFunction(() => window.__game && window.__fuAudio && document.querySelector('#menu.show'), null, { timeout: 120000 });
const info = () => page.evaluate(() => ({ ...window.__fuAudio.music.info, ctx: window.__fuAudio.audio.ctx?.state || null, screen: document.querySelector('.screen.show')?.id }));

// 1) antes del gesto no hay contexto; el render diferido ya empieza (OfflineAudioContext no requiere gesto)
let i0 = await info();
ok('Sin gesto: no hay AudioContext ni música sonando', !i0.ctx && !i0.on, i0);
// gesto del usuario
await page.mouse.click(5, 700);
await page.waitForFunction(() => window.__fuAudio.music.on, null, { timeout: 10000 }).catch(() => {});
let i1 = await info();
ok('Música arranca tras un gesto en el menú', i1.on && i1.ctx === 'running', i1);
// espera al primer bloque renderizado y comprueba que se reproduce el tema renderizado
await page.waitForFunction(() => window.__fuAudio.music.info.mode === 'stream', null, { timeout: 90000 }).catch(() => {});
i1 = await info();
ok('Tema original renderizado (OfflineAudioContext) en reproducción', i1.mode === 'stream' && i1.rendered >= 1, { mode: i1.mode, rendered: i1.rendered, renderMs: i1.renderMs, sr: i1.sr, loop: i1.loopSeconds });
ok('Duración del tema entre 2 y 3 minutos', i1.loopSeconds >= 120 && i1.loopSeconds <= 180, i1.loopSeconds + ' s');
// muchos gestos y llamadas repetidas no apilan instancias
await page.evaluate(() => { const m = window.__fuAudio.music; for (let k = 0; k < 6; k++) { m.setEnabled(true); m.start(); } });
for (let k = 0; k < 5; k++) await page.mouse.click(5, 700);
await page.waitForTimeout(800);
const dup = await page.evaluate(() => ({ sources: window.__fuAudio.music.sources.length, mode: window.__fuAudio.music.info.mode }));
ok('Sin instancias dobles (≤ 2 bloques programados a la vez)', dup.sources >= 1 && dup.sources <= 2, dup);

// 2) carrera: la música se para; al volver al menú se reanuda
await page.evaluate(() => window.__game.startRace());
await page.waitForFunction(() => window.__game.race && document.querySelector('#hud.show'), null, { timeout: 120000 });
await page.waitForTimeout(1800);
const ir = await info();
ok('La música se detiene al empezar la carrera', !ir.on && ir.sources === 0 && ir.mode === null, ir);
const renderPaused = await page.evaluate(async () => { const t = window.__fuAudio.music.track; const a = t.chunks.filter(Boolean).length; await new Promise(r => setTimeout(r, 4000)); return { before: a, after: t.chunks.filter(Boolean).length, wanted: t.wanted, done: t.done }; });
ok('El render diferido se pausa durante la carrera', renderPaused.done || renderPaused.after - renderPaused.before <= 1, renderPaused);
// uiSfx en carrera y narrador con atenuación
const duck = await page.evaluate(async () => { const { audio, narr } = window.__fuAudio; narr.onDuck(true); await new Promise(r => setTimeout(r, 900)); const d = audio.duckG.gain.value; narr.onDuck(false); await new Promise(r => setTimeout(r, 1800)); return { ducked: d, back: audio.duckG.gain.value }; });
ok('Atenuación del sonido de carrera mientras habla el narrador', duck.ducked < .75 && duck.back > .95, duck);
// golpes fuertes repetidos: la cadena maestra limita (el limitador está activo)
const lim = await page.evaluate(async () => { const a = window.__fuAudio.audio; for (let k = 0; k < 8; k++) a.impact(40, { isWall: true, side: 1, barrier: 'metal' }); await new Promise(r => setTimeout(r, 120)); return { red: a.limiter.reduction, master: a.mainOut.gain.value }; });
ok('Limitador maestro activo ante golpes fuertes (sin saturación digital)', typeof lim.red === 'number' && lim.red <= 0, lim);
await page.evaluate(() => window.__game.sim(10, 1 / 30));
// cambiar de pestaña o de app: el juego se congela y no puede quedar el motor sonando; tampoco lo que ya estaba programado (fanfarria)
const oculto = await page.evaluate(async () => {
  const a = window.__fuAudio.audio, an = a.ctx.createAnalyser(), D = new Float32Array(an.fftSize = 8192), zz = ms => new Promise(r => setTimeout(r, ms)); a.master.connect(an);
  const pico = async ms => { let m = 0; for (const t = performance.now(); performance.now() - t < ms;) { an.getFloatTimeDomainData(D); for (const v of D) m = Math.max(m, Math.abs(v)); await zz(60); } return +m.toFixed(4); };
  await a.ctx.resume(); let antes = 0; for (let k = 0; k < 20 && antes < .005; k++) antes = await pico(700); window.__freeze = true; a.fanfare(); await zz(150);
  Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await zz(1500); const callado = await pico(1500);
  delete document.hidden; await a.ctx.suspend(); document.dispatchEvent(new Event('visibilitychange')); await zz(300); const estado = a.ctx.state;
  // un cuadro lento puede tapar un sonido tan corto: se repite
  let interfaz = 0; for (let k = 0; k < 12 && interfaz < .003; k++) { a.ui_.last = {}; a.uiSfx('confirm'); interfaz = await pico(500); }
  const enPausa = !!document.querySelector('#pause.show'); document.querySelector('#resume').click();      // al cambiar de app la carrera queda en pausa: se sigue a mano
  window.__freeze = false; await zz(900); let vuelve = 0; for (let k = 0; k < 20 && vuelve < .005; k++) vuelve = await pico(700); an.disconnect(); return { antes, callado, estado, interfaz, enPausa, vuelve };
});
ok('Pestaña oculta: motor y fanfarria callan; al volver se reanuda y la interfaz suena', oculto.antes > .005 && oculto.callado < oculto.antes * .05 && oculto.estado === 'running' && oculto.interfaz > .003 && oculto.enPausa && oculto.vuelve > .005, oculto);
await page.evaluate(() => { const n = window.__fuAudio.narr; n.enabled = true; n.say('Frase larga de prueba que no puede seguir en la pausa.', 2); n.say('Otra más.'); });
await page.keyboard.press('Escape');
const paused = await page.waitForSelector('#pause.show', { timeout: 15000 }).then(() => true).catch(() => false);
const ip = await info();
const np = await page.evaluate(() => window.__fuAudio.narr.queue.length + (window.__fuAudio.narr.busy ? 1 : 0)); ok('Pausa: el relator se calla', np === 0, np);
ok('Pausa: sin música', paused && !ip.on && ip.sources === 0, { paused, on: ip.on });
await page.evaluate(() => document.getElementById('quit').click());
await page.waitForFunction(() => document.querySelector('#menu.show'), null, { timeout: 30000 });
await page.waitForFunction(() => window.__fuAudio.music.on && window.__fuAudio.music.info.mode, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(600);
const ib = await info();
ok('La música se reanuda al volver al menú', ib.on && !!ib.mode && ib.sources >= 1 && ib.sources <= 2, ib);
// apagar/encender desde la ficha de música
await page.click('#musicChip'); await page.waitForTimeout(1600);
const off = await info();
await page.click('#musicChip'); await page.waitForTimeout(800);
const on2 = await info();
ok('Ficha de música apaga y vuelve a encender sin duplicar', !off.on && off.sources === 0 && on2.on && on2.sources >= 1 && on2.sources <= 2, { off: [off.on, off.sources], on: [on2.on, on2.sources] });

// 3) sonidos de interfaz
const sfx = await page.evaluate(async () => {
  const a = window.__fuAudio.audio, res = {};
  for (const k of ['move', 'select', 'confirm', 'back', 'open', 'sign', 'event', 'error']) { a.ui_.last = {}; a.ui_.lastBig = { t: -1e9, p: 0 }; res[k] = a.uiSfx(k); await new Promise(r => setTimeout(r, 160)); }
  a.ui(); // compatibilidad
  // limitación de repetición del hover
  a.ui_.last = {}; let n = 0; for (let k = 0; k < 10; k++) if (a.uiSfx('move')) n++;
  return { res, errors: a.ui_.errors, throttled: n };
});
ok('uiSfx: los 8 tipos suenan sin excepciones', Object.values(sfx.res).every(Boolean) && sfx.errors === 0, sfx.res);
ok('uiSfx: hover limitado (no se dispara en ráfaga)', sfx.throttled === 1, sfx.throttled + ' de 10');
// navegación real: hover sobre el raíl y clic en un modo
const before = await page.evaluate(() => window.__fuAudio.audio.ui_.count);
const rail = await page.$$('#menu .rail-btn, #menu .mitem, #menu button');
for (const b of rail.slice(0, 4)) { await b.hover().catch(() => {}); await page.waitForTimeout(90); }
await page.click('#raceBtn'); await page.waitForTimeout(400);
await page.click('#modeBack').catch(() => {}); await page.waitForTimeout(400);
const after = await page.evaluate(() => window.__fuAudio.audio.ui_.count);
ok('Hover, confirmación y volver en la interfaz real disparan sonidos', after - before >= 3, `${after - before} sonidos`);

// 4) ajustes de sonido: valores aplicados en vivo y persistentes tras recargar
await page.evaluate(() => window.__game.show('settings'));
await page.click('#setTabs [data-t=sonido]').catch(() => {}); // los ajustes van ahora por pestañas
await page.click('#setTabs [data-t=sonido]');   // los ajustes van por pestañas
await page.waitForSelector('#setMusicVol', { state: 'visible' });
const setRange = (sel, v) => page.evaluate(([s, val]) => { const el = document.querySelector(s); el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); }, [sel, v]);
await setRange('#setMusicVol', '0.35'); await setRange('#setSfxVol', '0.55'); await setRange('#setVol', '0.6');
await page.click('#settingsForm .seg[data-set=narrator] button[data-v="0"]');
await page.waitForTimeout(500);
const live = await page.evaluate(() => { const a = window.__fuAudio.audio; return { mus: +a.musicBus.gain.value.toFixed(2), sfx: +a.master.gain.value.toFixed(2), main: +a.mainOut.gain.value.toFixed(2), narr: window.__fuAudio.narr.enabled, txt: document.getElementById('musicVolTxt').textContent }; });
ok('Ajustes de volumen aplicados en vivo', Math.abs(live.mus - .35) < .03 && Math.abs(live.sfx - .55) < .03 && Math.abs(live.main - .6) < .03 && !live.narr && /35/.test(live.txt), live);
await page.reload();
await page.waitForFunction(() => window.__game && window.__fuAudio && document.querySelector('#menu.show'), null, { timeout: 120000 });
const st = await page.evaluate(() => { const s = window.__game.settings; return { musicVol: s.musicVol, sfxVol: s.sfxVol, volume: s.volume, narrator: s.narrator, narrEnabled: window.__fuAudio.narr.enabled }; });
ok('Ajustes de sonido persisten tras recargar', st.musicVol === .35 && st.sfxVol === .55 && st.volume === .6 && st.narrator === false && st.narrEnabled === false, st);
await page.mouse.click(5, 700); await page.waitForTimeout(400);
const ap = await page.evaluate(() => { const a = window.__fuAudio.audio; return { mus: +a.musicVol.toFixed(2), sfx: +a.sfxVol.toFixed(2) }; });
ok('Volúmenes guardados aplicados al crear el audio', ap.mus === .35 && ap.sfx === .55, ap);
await page.evaluate(() => { localStorage.removeItem('fu.settings'); for (const k of Object.keys(localStorage)) if (/settings/.test(k)) localStorage.removeItem(k); });
// música apagada en ajustes: no arranca con el gesto
await page.evaluate(() => { const s = window.__game.settings; s.music = false; window.dispatchEvent(new CustomEvent('fu-music')); });
await page.waitForTimeout(1500);
const mOff = await info();
ok('Música desactivada: silencio en menús', !mOff.on && mOff.sources === 0, mOff);
await page.evaluate(() => { window.__game.settings.music = true; window.dispatchEvent(new CustomEvent('fu-music')); });
ok('Sin errores de página (sesión principal)', errs.length === 0, errs.slice(0, 3));

// 5) narrador sin speechSynthesis: solo subtítulos
const p2 = await ctx.newPage();
const errs2 = []; p2.on('pageerror', e => errs2.push(e.message));
await p2.addInitScript(() => { try { delete window.speechSynthesis; } catch (e) { /* */ } Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true }); Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: undefined, configurable: true }); });
await p2.goto(BASE.replace('&screen=menu', '') + '&auto=race&autopilot&track=0', { waitUntil: 'domcontentloaded', timeout: 120000 });
await p2.waitForFunction(() => window.__game && window.__game.race && window.__fuAudio, null, { timeout: 120000 });
const n2 = await p2.evaluate(async () => {
  const { narr } = window.__fuAudio; narr.enabled = true;
  window.__game.race.narrIntro = true; narr.cancel();   // el saludo de la carrera no debe cruzarse con las frases de prueba
  narr.say('Prueba de subtítulos sin voz.', 2); narr.say('Segunda frase en cola.'); narr.say('Tercera.', 0);
  await new Promise(r => setTimeout(r, 300));
  const cap = document.querySelector('#narr p')?.textContent, shown = document.getElementById('narr').classList.contains('show');
  await new Promise(r => setTimeout(r, 3600));
  const cap2 = document.querySelector('#narr p')?.textContent;
  narr.stop();
  return { hasVoice: narr.hasVoice, cap, shown, cap2, spoken: narr.spoken, captions: narr.captions, busy: narr.busy };
});
ok('Narrador sin speechSynthesis: solo subtítulos, en orden y sin errores', !n2.hasVoice && n2.shown && /sin voz/.test(n2.cap) && /Segunda/.test(n2.cap2) && n2.spoken === 0 && errs2.length === 0 && !n2.busy, { ...n2, errs: errs2.slice(0, 2) });
// voz simulada que llega tarde (voiceschanged) y cancelación sin solapes
await p2.close();
const p3 = await ctx.newPage();
const errs3 = []; p3.on('pageerror', e => errs3.push(e.message));
await p3.addInitScript(() => {
  const listeners = []; let voices = []; const log = { speaking: 0, max: 0, spoken: [] };
  window.__speechLog = log;
  const synth = { paused: false, getVoices: () => voices, addEventListener: (t, f) => listeners.push(f), cancel() { log.speaking = 0; for (const u of this._q || []) setTimeout(() => u.onerror && u.onerror({}), 5); this._q = []; }, resume() {},
    speak(u) { this._q = (this._q || []).concat(u); log.speaking++; log.max = Math.max(log.max, log.speaking); log.spoken.push(u.text); setTimeout(() => { if (!this._q.includes(u)) return; this._q = this._q.filter(x => x !== u); log.speaking--; u.onend && u.onend({}); }, 400); } };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  setTimeout(() => { voices = [{ lang: 'es-ES', name: 'Prueba' }]; listeners.forEach(f => f()); }, 1500);
});
await p3.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
await p3.waitForFunction(() => window.__game && window.__fuAudio && document.querySelector('#menu.show'), null, { timeout: 120000 });
await p3.waitForTimeout(1600);
const n3 = await p3.evaluate(async () => {
  const { narr } = window.__fuAudio; narr.enabled = true;
  // de fábrica la voz viene apagada: el texto sale y no se habla
  const off = !narr.voz && !window.__game.settings.narrVoice; narr.say('Solo texto.'); await new Promise(r => setTimeout(r, 60)); const soloTexto = off && !window.__speechLog.spoken.includes('Solo texto.') && document.querySelector('#narr p')?.textContent === 'Solo texto.'; narr.cancel(); narr.voz = true;
  const v = narr.hasVoice;
  narr.say('Uno.'); narr.say('Dos.'); narr.say('Tres importante.', 2); narr.say('Cuatro.');
  for (let t = performance.now(); performance.now() - t < 9000 && (narr.busy || performance.now() - t < 2500);) await new Promise(r => setTimeout(r, 100));   // el menú puede estar cargando autos: se espera a que termine la cola
  return { soloTexto, busy: narr.busy, voz: narr.voz, cola: narr.queue.length, lateVoice: v, log: window.__speechLog };
});
ok('Voz del relator apagada de fábrica: sale el texto y no se habla', n3.soloTexto, n3.soloTexto);
ok('Narrador: voz cargada tarde, frase importante corta la cola y nunca se solapan', n3.lateVoice && n3.log.max <= 1 && n3.log.spoken.includes('Tres importante.') && n3.log.spoken.includes('Cuatro.') && !n3.log.spoken.includes('Dos.') && errs3.length === 0, n3);

console.log(`\n${pass}/${pass + fail} pruebas de audio superadas`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
