// Capturas del Environment Showcase V2 (Playwright + Chromium).
//   node concept-showcase/environment-v2/tools/capture.mjs <dirSalida> [plan.json | s:c:cam:mode:q ...] [--mobile]
// Cada toma: sección:circuito:cámara:modo:calidad  (p. ej. veg:monza:close:split:high)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { startEnvV2Server } from '../serve.mjs';

const args = process.argv.slice(2);
const out = args.shift() || 'env-v2-shots';
const mobile = args.includes('--mobile');
const shots = args.filter(a => !a.startsWith('--'));
fs.mkdirSync(out, { recursive: true });
const port = 8790 + Math.floor(Math.random() * 200);
const server = await startEnvV2Server(port);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage(mobile ? { viewport: { width: 430, height: 932 }, deviceScaleFactor: 1 } : { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));
const first = (shots[0] || 'veg:monza:medium:after:high').split(':');
await page.goto(`http://127.0.0.1:${port}/concept-showcase/environment-v2/#capture=1&s=${first[0]}&c=${first[1]}&cam=${first[2]}&mode=${first[3]}&q=${first[4]}`);
await page.waitForFunction(() => window.__env && window.__env.ready, null, { timeout: 600000 });
const log = [];
for (const s of shots) {
  const [section, circuit, cam, mode, quality, extra] = s.split(':');
  const opts = { section, circuit, cam, mode, quality };
  opts.tint = false; opts.exaggerate = false; // por defecto sin depuración: no arrastrar el estado de la toma anterior
  if (extra === 'tint') opts.tint = true;
  if (extra === 'notint') opts.tint = false;
  if (extra === 'exa') { opts.tint = true; opts.exaggerate = true; }
  const t0 = Date.now();
  const st = await page.evaluate((o) => window.__env.set(o), opts);
  if (extra === 'noui' || mobile === false) await page.evaluate(() => document.body.classList.toggle('noui', false));
  await page.waitForTimeout(400);
  const file = path.join(out, s.replace(/:/g, '_') + '.png');
  await page.screenshot({ path: file });
  log.push({ shot: s, ms: Date.now() - t0, stats: st });
  console.log(s, JSON.stringify({ per: st.per, build: st.buildMs, extra: st.extra, geo: st.mem.geometries, tex: st.mem.textures, prog: st.programs }));
}
fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify({ log, errors }, null, 1));
if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 30).join('\n'));
await browser.close(); server.close();
