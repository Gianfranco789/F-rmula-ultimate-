// Regenera game/js/vozManifest.js con los clips que hay en game/assets/voz y avisa de los que faltan.
import { readdirSync, writeFileSync, existsSync } from 'node:fs';
import { BANK, NOMBRES } from '../game/js/narrBank.js';
const dir = new URL('../game/assets/voz/', import.meta.url), ids = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4)).sort() : [], S = new Set(ids);
writeFileSync(new URL('../game/js/vozManifest.js', import.meta.url), `// Clips de voz disponibles en assets/voz (sin extensión). Lo genera: node tools/voz_manifest.mjs\nexport const VOZ_LISTA = '${ids.join(' ')}'.split(' ').filter(Boolean);\n`);
const need = [...BANK.map(b => b.id), ...Object.keys(NOMBRES).map(k => 'n_' + k)], miss = need.filter(i => !S.has(i));
console.log(`${ids.length} clips · faltan ${miss.length} de ${need.length}`, miss.slice(0, 20).join(' '));
