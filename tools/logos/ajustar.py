"""Acomoda cada logotipo dentro de la chapa que se ve de costado en el modelo del juego (máscaras de zonas.mjs), lo más cerca posible
de su sitio real y sin deformarlo ni encimarlo con otro. Lo importa recortar.py."""
import numpy as np
from PIL import Image
from scipy import ndimage as nd
K = 100                                                   # celdas de 1 cm; x = (2.95 - z), y hacia abajo desde 1.2 m
def masks(folder, cat):
    a = np.asarray(Image.open(f'{folder}/zona-{cat}.png').convert('RGB')).astype(int); a = a[2::4, 2::4]
    m = {'lado': a[..., 0] > 200, 'rp': a[..., 1] > 200, 'fp': a[..., 2] > 200}
    m['lado'] = m['lado'] & (a[..., 1] < 60); m = {k: nd.binary_closing(np.pad(v, 3), iterations=2)[3:-3, 3:-3] & True for k, v in m.items()}
    return m
NUM = {'F1': (-1.20, .765, .20, .125), 'F2': (-1.24, .735, .20, .13)}       # hueco del dorsal
def fit(items, m, cat, log=''):
    free = {k: v.astype(np.int32) for k, v in m.items()}; out = {}
    def cells(z, y, w, h, e=0): return (int(round((2.95 - z - w/2)*K)) - e, int(round((1.2 - y - h/2)*K)) - e, int(round((2.95 - z + w/2)*K)) + e, int(round((1.2 - y + h/2)*K)) + e)
    def block(k, *b):
        x0, y0, x1, y1 = cells(*b, 1); free[k][max(0, y0):y1, max(0, x0):x1] = 0
    block('lado', *NUM[cat])
    for i in sorted(range(len(items)), key=lambda i: -items[i][4] * items[i][5]):
        n, k, z, y, w, h = items[i][:6]; I = np.pad(free[k].cumsum(0).cumsum(1), ((1, 0), (1, 0))); best = None
        for s in (1, .93, .86, .8, .74, .68, .62, .56, .5, .44):
            W, H = max(2, round(w*s*K)), max(2, round(h*s*K)); A = I[H:, W:] - I[:-H, W:] - I[H:, :-W] + I[:-H, :-W]; ok = A >= W*H*.988
            if not ok.any(): continue
            yy, xx = np.nonzero(ok); cz = 2.95 - (xx + W/2)/K; cy = 1.2 - (yy + H/2)/K; d = np.hypot((cz - z) * .8, (cy - y) * 1.25) + (1 - s) * (.55 if w*h > .03 else .30); j = d.argmin()
            if best is None or d[j] < best[0]: best = (d[j], cz[j], cy[j], s)
        if best is None or best[0] > .75: print('  sin lugar', log, n); continue
        _, cz, cy, s = best; block(k, cz, cy, w*s, h*s); out[i] = [n, k, round(cz, 3), round(cy, 3), round(w*s, 3), round(h*s, 3)] + items[i][6:]
    return [out[i] for i in sorted(out)]
