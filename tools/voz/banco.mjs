// vuelca js/narrBank.js a JSON (texto sin huecos) para generar.py
import { writeFileSync } from 'node:fs'; import { BANK, NOMBRES } from '../../game/js/narrBank.js';
const clean = t => t.replace(/^\s*\{\w+\}[\s,…:.;]*/, '').replace(/[\s,…:;]*\{\w+\}[\s.…]*$/, '').trim();
const cap = t => t.replace(/^([¡¿]*)(\p{L})/u, (_, a, b) => a + b.toUpperCase());
const L = BANK.map(b => ({ id: b.id, voz: b.voz, e: b.energia, t: cap(clean(b.texto)) }));
for (const [k, n] of Object.entries(NOMBRES)) { L.push({ id: 'n_' + k, voz: 'relator', e: 1, t: cap(n) + '.' }, { id: `n_${k}_x`, voz: 'relator', e: 3, t: '¡' + cap(n) + '!' }); }
const bad = L.filter(x => !x.t || /[{}]/.test(x.t)); if (bad.length) console.log('REVISAR', bad);
writeFileSync(process.argv[2], JSON.stringify(L)); console.log(L.length, 'clips');
