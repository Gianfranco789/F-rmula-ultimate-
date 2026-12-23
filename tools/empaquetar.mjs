// Arma la versión para publicar: node tools/empaquetar.mjs [carpeta]   (por defecto dist/)
// Un solo .js (más el laboratorio de entorno, aparte) y un solo .css, comprimidos; three.js va dentro, solo con lo que se usa.
import { build } from 'esbuild'; import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'; import { join, dirname, resolve } from 'node:path'; import { fileURLToPath } from 'node:url';
const R = resolve(dirname(fileURLToPath(import.meta.url)), '..'), G = join(R, 'game'), O = resolve(process.argv[2] || join(R, 'dist'));
if (O === R || O === G || (existsSync(O) && readdirSync(O).length && !existsSync(join(O, '.fu-dist')))) { console.error('La carpeta de salida tiene otras cosas:', O); process.exit(1); }
rmSync(O, { recursive: true, force: true }); mkdirSync(join(O, 'js'), { recursive: true }); mkdirSync(join(O, 'css'), { recursive: true }); writeFileSync(join(O, '.fu-dist'), '');
let html = readFileSync(join(G, 'index.html'), 'utf8');
const hojas = [...html.matchAll(/<link rel="stylesheet" href="(css\/[^"]+)">\n?/g)];
await build({ entryPoints: [join(G, 'js/main.js')], outdir: join(O, 'js'), entryNames: 'juego', chunkNames: '[name]-[hash]', bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2021', legalComments: 'none', logLevel: 'warning',
  alias: { 'three': join(R, 'node_modules/three/build/three.module.js') }, plugins: [{ name: 'addons', setup(b) { b.onResolve({ filter: /^three\/addons\// }, a => ({ path: join(R, 'node_modules/three/examples/jsm', a.path.slice(13)) })); } }] });
await build({ stdin: { contents: hojas.map(h => `@import "./${h[1]}";`).join('\n'), resolveDir: G, loader: 'css' }, outfile: join(O, 'css/juego.css'), bundle: true, minify: true, external: ['*.woff2', '*.png', '*.webp', '*.svg', 'http*'], logLevel: 'warning' });
hojas.forEach((h, i) => { html = html.replace(h[0], i ? '' : '<link rel="stylesheet" href="css/juego.css">\n<link rel="modulepreload" href="js/juego.js">\n'); });
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\n?/, '').replace('src="js/main.js"', 'src="js/juego.js"')
  // las tipografías no frenan el primer dibujo
  .replace(/<link href="(https:\/\/fonts\.googleapis\.com[^"]+)" rel="stylesheet">/, '<link href="$1" rel="stylesheet" media="print" onload="this.media=\'all\'">');
writeFileSync(join(O, 'index.html'), html); cpSync(join(G, 'assets'), join(O, 'assets'), { recursive: true });
const peso = d => readdirSync(d, { withFileTypes: true }).reduce((a, e) => { const p = join(d, e.name), s = e.isDirectory() ? peso(p) : [1, statSync(p).size]; return [a[0] + s[0], a[1] + s[1]]; }, [0, 0]);
const [n, b] = peso(O); console.log(n, 'archivos', (b / 1e6).toFixed(1), 'MB · js', readdirSync(join(O, 'js')).map(f => f + ' ' + (statSync(join(O, 'js', f)).size / 1e3 | 0) + 'k').join(', '));
