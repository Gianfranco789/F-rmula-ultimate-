"""Desenrolla el flanco del neumático de las fotos oficiales (Pirelli P Zero y Cinturato) a una tira: x = giro horario, y = 0 borde exterior.
Uso: python3 -I tools/logos/flancos.py <fotos> <salida>"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
SRC, OUT = sys.argv[1:3]
def strip(foto, W, H, box, c, r, mask, name):
    im = Image.open(f'{SRC}/{foto}.webp').convert('RGBA'); im = im.crop(im.getchannel('A').getbbox()); kx = im.width / W; ky = im.height / H if H else kx
    im = im.crop((int(box[0]*kx), int(box[1]*ky), int(box[2]*kx), int(box[3]*ky))).convert('RGB'); a = np.asarray(im).astype(np.float32); sx, sy = im.width/640, im.height/640
    N, M = 2048, 90; t = (np.arange(N) + .5) / N * 2 * np.pi; q = r[1] - (np.arange(M) + .5) / M * (r[1] - r[0]); T, Q = np.meshgrid(t, q)
    X = (c[0] + Q * np.sin(T)) * sx; Y = (c[1] - Q * np.cos(T)) * sy; p = np.stack([nd.map_coordinates(a[..., k], [Y, X], order=1) for k in range(3)], -1)
    m = mask(p); lb, n = nd.label(m > .4); sz = np.bincount(lb.ravel(), minlength=n + 1); m[(sz < 60)[lb] & (lb > 0)] = 0
    o = np.full((M, N, 4), 255, np.uint8); o[..., 3] = (np.clip(m, 0, 1) * 255).astype(np.uint8); Image.fromarray(o, 'RGBA').save(f'{OUT}/{name}.webp', quality=88, method=6)
    g = Image.new('RGB', (N, M), (30, 30, 34)); I = Image.fromarray(o, 'RGBA'); g.paste(I, (0, 0), I); return g
A = strip('audi', 1500, 0, (1108, 120, 1336, 336), (351, 341), (222, 274), lambda p: (p.mean(-1) - 150) / 50, 'pirelli-pzero')
B = strip('camposracing', 1000, 250, (172, 85, 324, 240), (288, 337), (226, 278), lambda p: np.minimum((p[..., 2] - 120) / 50, (p[..., 2] - p[..., 0] - 50) / 40), 'pirelli-cinturato')
g = Image.new('RGB', (2048, 184)); g.paste(A, (0, 0)); g.paste(B, (0, 94)); g.save(sys.argv[3])
