// Socios oficiales de la F1 para vallas y podio: lámina de 4 × 3 celdas de 512 × 128 (procedencia en LICENSES/LOGOS.md). Prueba privada.
let IMG = null, P = null;
export const SOCIOS = ['aramco', 'aws', 'dhl', 'heineken', 'lenovo', 'lvmh', 'msc', 'pirelli', 'qatar', 'salesforce', 'crypto', 'tagheuer'];
export const preloadSocios = () => P ||= (async () => { try { const i = new Image(); i.src = 'assets/sponsors/vallas.webp'; await i.decode(); IMG = i; } catch { P = null; } })();
// dibuja la celda k; si la lámina no cargó devuelve false y quien llama deja su propio rótulo
export function pintarSocio(g, k, x, y, w, h) { if (!IMG) return false; k = ((k % 12) + 12) % 12; const X = (k % 4) * 512, Y = (k >> 2) * 128, s = Math.min(w / 512, h / 128), W = 512 * s, H = 128 * s;
  g.drawImage(IMG, X + 3, Y + 3, 2, 2, x, y, w, h); g.drawImage(IMG, X, Y, 512, 128, x + (w - W) / 2, y + (h - H) / 2, W, H); return true;   // el fondo se extiende, el logotipo no se deforma
}
