// Comprueba que los archivos del juego (carpeta game/) son idénticos byte a byte
// a los de la exportación, usando SHA256SUMS.txt.  Uso: npm run check:integrity
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const lines = readFileSync(root + 'SHA256SUMS.txt', 'utf8').trim().split('\n').filter(l => /^[0-9a-f]{64}  /.test(l));
let bad = 0;
for (const l of lines) {
  const [sum, path] = [l.slice(0, 64), l.slice(66)];
  let got = 'falta';
  try { got = createHash('sha256').update(readFileSync(root + path)).digest('hex'); } catch { }
  if (got !== sum) { bad++; console.log(`DISTINTO  ${path}`); }
}
console.log(`${lines.length - bad}/${lines.length} archivos idénticos a la exportación.`);
process.exit(bad ? 1 : 0);
