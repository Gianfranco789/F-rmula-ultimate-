// Comprueba que game/vendor/ es exactamente three@0.188.0 de npm:
//   game/vendor/three.module.js y three.core.js == node_modules/three/build/
//   game/vendor/addons/**        == node_modules/three/examples/jsm/**
// Uso: npm install && npm run check:vendor
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const nm = join(root, 'node_modules/three');
const pkg = JSON.parse(readFileSync(join(nm, 'package.json'), 'utf8'));
console.log('three en node_modules:', pkg.version);
const same = (a, b) => { try { return readFileSync(a).equals(readFileSync(b)); } catch { return false; } };
let bad = 0, n = 0;
const check = (a, b) => { n++; if (!same(a, b)) { bad++; console.log('DISTINTO', relative(root, a)); } };
for (const f of ['three.module.js', 'three.core.js']) check(join(root, 'game/vendor', f), join(nm, 'build', f));
const walk = d => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
const addons = join(root, 'game/vendor/addons');
for (const f of walk(addons)) check(f, join(nm, 'examples/jsm', relative(addons, f)));
console.log(`${n - bad}/${n} archivos de vendor/ coinciden con three@${pkg.version}.`);
process.exit(bad ? 1 : 0);
