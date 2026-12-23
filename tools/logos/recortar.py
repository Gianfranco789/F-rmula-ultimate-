"""Recorta los patrocinadores de cada coche de las fotos oficiales de parrilla (formula1.com / fiaformula2.com) y los guarda
en una lámina por equipo + su posición real en el coche (metros, mismos ejes que el juego). No redibuja nada.
Uso: node tools/logos/cajas.mjs && python3 -I tools/logos/recortar.py <fotos .webp> game/assets/sponsors game/js/sponsors.js"""
import sys, json, os
import numpy as np
from scipy import ndimage as nd
from PIL import Image
SRC, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
SPEC = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cajas.json')))
# ruedas en la foto normalizada (F1: 1500 px de ancho; F2: 1000x250) -> metros del juego
# recorte de lo que queda por debajo de una recta (otra franja pintada bajo el logotipo)
BAJO = {('haas', 'haas'): (620, 602, 800, 550), ('racingbulls', 'visa'): (560, 257, 706, 243)}
def cut(im, box, mode):
    lim = .05 if mode.endswith('!') else .30; mode = mode.rstrip('!')
    a = np.asarray(im.crop(box).convert('RGB')).astype(np.float32); h, w, _ = a.shape
    if mode == 'raw': return np.dstack([a, np.full((h, w), 255, np.float32)])
    yy, xx = np.mgrid[0:h, 0:w]; X = np.stack([np.ones(h*w), (xx/w).ravel(), (yy/h).ravel(), (xx*yy/w/h).ravel(), ((xx/w)**2).ravel(), ((yy/h)**2).ravel()], 1)
    m = max(2, int(min(h, w) * .07)); ring = np.zeros((h, w), bool); ring[:m] = ring[-m:] = True; ring[:, :m] = ring[:, -m:] = True
    P = a.reshape(-1, 3); sel = ring.ravel().copy()
    med = np.median(P[sel], 0); sel &= np.abs(P - med).max(1) < 70
    for _ in range(5):                                   # fondo: superficie cuadrática robusta (quita el sombreado de la carrocería)
        c, *_ = np.linalg.lstsq(X[sel], P[sel], rcond=None); bg = X @ c; r = np.abs(P - bg).max(1); s2 = r < 26
        if s2.sum() < 60: break
        sel = s2
    d = np.abs(P - bg).max(1)
    if mode == 'mono':
        ink = np.median(P[d >= np.percentile(d[d > 40], 70)] if (d > 40).any() else P, 0); v = ink - bg
        al = np.clip((P - bg) * v, None, None).sum(1) / (v * v).sum(1); off = np.abs((P - bg) - al[:, None] * v).max(1); al = np.clip((al - .42) / .34, 0, 1) * (off < 95)
        g = ink.mean(); ink = np.array([246, 246, 244.]) if g > 150 and ink.max() - ink.min() < 45 else np.array([14, 14, 16.]) if g < 95 and ink.max() - ink.min() < 45 else ink
        rgb = np.repeat(ink[None], h*w, 0)
    else:
        t0 = 62 if mode == 'fuerte' else 22; al = np.clip((d - t0) / 48, 0, 1); rgb = np.clip(bg + (P - bg) / np.maximum(al, .35)[:, None], 0, 255); rgb = np.where(al[:, None] > .98, P, rgb)
    A = al.reshape(h, w)                                 # fuera los restos que entran por el borde del recorte (brillos, filetes, otros rótulos)
    lb, n = nd.label(nd.binary_dilation(A > .3, iterations=2) if mode == 'mono' and min(h, w) > 120 else A > .3); tot = (A > .3).sum() or 1
    if n:
        sz = np.bincount(lb.ravel(), (A > .3).ravel(), n + 1); edge = np.unique(np.concatenate([lb[0], lb[-1], lb[:, 0], lb[:, -1]]))
        bad = np.zeros(n + 1, bool); bad[[e for e in edge if e and (sz[e] < tot * lim or (lim > .1 and mode == 'mono' and sum(e in b for b in (lb[0], lb[-1], lb[:, 0], lb[:, -1])) > 1))]] = True; bad[(sz < max(5, tot * .0012))] = True; bad[0] = False
        A = np.where(bad[lb], 0, A)
        keep = nd.binary_dilation(~bad[lb] & (lb > 0), iterations=2); A = np.where(keep, A, 0)
    return np.dstack([rgb.reshape(h, w, 3), A * 255])
def trim(c):
    m = c[..., 3] > 70; r = np.where(m.mean(1) > .006)[0]; q = np.where(m.mean(0) > .006)[0]
    return (q[0], r[0], q[-1] + 1, r[-1] + 1) if len(r) and len(q) else None
def team(a):
    tid, t = a
    im = Image.open(f"{SRC}/{t['foto']}.webp").convert('RGBA'); bb = im.getchannel('A').getbbox(); bg = Image.new('RGBA', im.size, (150, 155, 160, 255)); bg.alpha_composite(im); im = bg.crop(bb)
    F2 = tid.startswith('f2-'); kx = im.width / (1000 if F2 else 1500); ky = im.height / 250 if F2 else kx
    xf, xr, yc, rad = t['ruedas']; ppm = abs(xf - xr) * kx / t['batalla']; items = []; ims = []
    for name, x0, y0, x1, y1, mode, where in t['logos']:
        b = [int(x0*kx), int((y0 - t['dy'])*ky), int(x1*kx), int((y1 - t['dy'])*ky)]; c = cut(im, b, mode)
        if (tid, name) in BAJO:
            ax, ay, bx, by = BAJO[tid, name]; yy, xx = np.mgrid[0:c.shape[0], 0:c.shape[1]]; X = xx / kx + x0; c[..., 3] *= (yy / ky + y0 < ay + (X - ax) * (by - ay) / (bx - ax)) | (X < ax)
        q = trim(c)
        if not q: print('vacío', tid, name); continue
        c = c[q[1]:q[3], q[0]:q[2]]; cx, cy = b[0] + (q[0]+q[2])/2, b[1] + (q[1]+q[3])/2
        z = t['zf'] - abs(cx - xf*kx) / ppm * (1 if (cx - xf*kx) * (xr - xf) > 0 else -1); y = .36 - (cy - (yc - t['dy'])*ky) / ppm * t['alto']
        w, h = (q[2]-q[0]) / ppm * t['alto'], (q[3]-q[1]) / ppm * t['alto']; z += {'rp': -.21, 'fp': .08}.get(where, 0)
        k = c[c[..., 3] > 200][:, :3].mean(0) if mode.startswith('mono') else None; tono = '' if k is None or k.max() - k.min() > 45 else 'c' if k.mean() > 150 else 'o'
        s = min(1, 440 / max(c.shape[1], c.shape[0]*1.6))
        I = Image.fromarray(c.clip(0, 255).astype(np.uint8), 'RGBA'); I = I.resize((max(1, round(I.width*s)), max(1, round(I.height*s))), Image.LANCZOS)
        ims.append(I); items.append([name, where, round(z, 3), round(y, 3), round(w, 3), round(h, 3), tono])
    order = sorted(range(len(ims)), key=lambda i: -ims[i].height); W = 1024; x = y = rowh = 0; pos = {}
    for i in order:
        if x + ims[i].width + 4 > W: x = 0; y += rowh + 4; rowh = 0
        pos[i] = (x, y); x += ims[i].width + 4; rowh = max(rowh, ims[i].height)
    sheet = Image.new('RGBA', (W, y + rowh), (0, 0, 0, 0))
    for i, p in pos.items(): sheet.paste(ims[i], p)
    sheet.save(f'{OUT}/{tid}.webp', quality=88, method=6)
    print(tid, sheet.size, os.path.getsize(f'{OUT}/{tid}.webp')//1024, 'KB', len(items), flush=True)
    return tid, [it + [*pos[i], *ims[i].size] for i, it in enumerate(items)]
from multiprocessing import Pool
with Pool(4) as p: index = dict(p.map(team, SPEC.items(), 1))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import ajustar
M = {c: ajustar.masks(sys.argv[4], c) for c in ('F1', 'F2')}
EMB = {'ferrari': [('ferrari', .88, .60, .07, .085)], 'redbull': [('redbull', -.62, .83, .62, .24)], 'racingbulls': [('redbull', -.62, .83, .62, .24)], 'alpine': [('alpine', -.98, .66, .34, .15)]}
emb = {}
for k, v in index.items():
    c = 'F2' if k.startswith('f2-') else 'F1'; r = ajustar.fit([[f'@{n}', 'lado', z, y, w, h] for n, z, y, w, h in EMB.get(k, [])] + v, M[c], c, k)
    emb[k] = [i for i in r if i[0][0] == '@']; index[k] = [i for i in r if i[0][0] != '@']
L = ["// GENERADO por tools/logos/recortar.py: patrocinadores de cada coche, recortados de las fotos oficiales de parrilla 2026 (ver LICENSES/LOGOS.md).",
"// Prueba privada: son marcas de sus titulares. Antes de distribuir el juego, vaciar esta tabla y borrar assets/sponsors/.",
"// [nombre, sitio (lado · rp placa trasera · fp placa delantera), z, y, ancho, alto (m), tono (c claro · o oscuro · '' a color), x, y, ancho, alto (px en la lámina)]",
"export const LAMINAS = {"]
for k, v in index.items(): L.append(f"  '{k}': [\n    " + ",\n    ".join(json.dumps(i, separators=(', ', ': '), ensure_ascii=False).replace('"', "'") for i in v) + "\n  ],")
L[-1] = L[-1][:-1]; L.append("};"); L.append("// emblemas de escudería que ese coche lleva además: [z, y, alto, ancho, logotipo de logos.js]"); L.append("export const EMBLEMAS = " + json.dumps({k: [[i[2], i[3], i[5], i[4], i[0][1:]] for i in v] for k, v in emb.items() if v}).replace('"', "'") + ";"); open(sys.argv[3], 'w').write("\n".join(L) + "\n")
