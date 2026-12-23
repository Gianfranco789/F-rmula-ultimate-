// FORMULA ULTIMATE — Environment Showcase V2: servidor estático independiente.
// Sirve la raíz del repositorio (solo lectura) para que el prototipo pueda reutilizar
// los assets CC0 de concept-showcase/ y las texturas procedurales del juego (game/js/textures.js)
// para las comparaciones "antes". No modifica nada del juego ni del showcase Wave 1.
//   node concept-showcase/environment-v2/serve.mjs [puerto]   →  http://127.0.0.1:8790/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream', '.woff2': 'font/woff2', '.md': 'text/plain; charset=utf-8'
};
// solo lo que el prototipo necesita
const ALLOW = ['concept-showcase/', 'game/js/textures.js', 'game/js/envArt.js', 'game/vendor/addons/objects/Reflector.js'];

export function startEnvV2Server(port = 8790, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/' || urlPath === '/index.html') { res.writeHead(302, { Location: '/concept-showcase/environment-v2/' }); res.end(); return; }
      if (urlPath.endsWith('/')) urlPath += 'index.html';
      const rel = urlPath.replace(/^\/+/, '');
      const full = path.resolve(ROOT, rel);
      if (!full.startsWith(ROOT + path.sep) || !ALLOW.some(a => rel.startsWith(a))) { res.writeHead(403); res.end('Forbidden'); return; }
      fs.stat(full, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        fs.createReadStream(full).pipe(res);
      });
    });
    server.on('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || process.env.PORT || 8790);
  const host = process.env.HOST || '127.0.0.1';
  startEnvV2Server(port, host).then(() => console.log(`Environment Showcase V2 → http://${host}:${port}/concept-showcase/environment-v2/`));
}
