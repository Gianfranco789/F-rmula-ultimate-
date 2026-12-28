# Pinta la lámina del auto de seguridad a partir de la posición 3D de cada téxel (sc_pos.npz de auto_sc.py).
#   python3 auto_sc_pintura.py  → game/assets/auto_sc_c.webp (color) y auto_sc_m.webp (R luz propia · G rugosidad · B metal)
# Logos: los originales que ya usa el juego (aramco en sponsors/monos.webp y Aston Martin en logos/). Sin logos de F1 ni FIA: no hay archivo oficial en el juego.
import numpy as np, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
H = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(H, '..', '..', 'game', 'assets'); T = os.path.join(H, 'out', 'tmp'); D = np.load(T + '/sc_pos.npz')
PX, AT = 340, (1600, 1984); CH = {'izq': (0, 0), 'der': (0, 460), 'sup': (0, 920), 'fre': (0, 1624), 'tra': (720, 1624)}; Z0, Y0, X0 = 2.35, 1.33, 1.03
FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
import glob
for g in ('**/LiberationSans-Bold.ttf', '**/Arimo*Bold*.ttf'):
    f = glob.glob('/usr/share/fonts/' + g, recursive=True)
    if f: FB = f[0]; break
def poli(px, py, Q):  # distancia con signo a un polígono
    d = np.full(px.shape, 1e9); s = np.ones(px.shape); n = len(Q)
    for i in range(n):
        (x0, y0), (x1, y1) = Q[i], Q[(i + 1) % n]; ex, ey = x1 - x0, y1 - y0; wx, wy = px - x0, py - y0; t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1); d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c = ((y0 <= py) != (y1 <= py)) & ((px - x0) < ex * (py - y0) / (ey if ey else 1e-9)); s = np.where(c, -s, s)
    return s * np.sqrt(d)
def linea(px, py, L):
    d = np.full(px.shape, 1e9)
    for (x0, y0), (x1, y1) in zip(L, L[1:]): ex, ey = x1 - x0, y1 - y0; t = np.clip(((px - x0) * ex + (py - y0) * ey) / (ex * ex + ey * ey), 0, 1); d = np.minimum(d, np.hypot(px - x0 - ex * t, py - y0 - ey * t))
    return d
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def suave(Q, n=3):
    for _ in range(n): Q = [q for a, b in zip(Q, Q[1:] + Q[:1]) for q in ((a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75))]
    return Q
VEN = suave([(.60, .925), (.40, .985), (.18, 1.085), (-.06, 1.15), (-.35, 1.175), (-.66, 1.155), (-.93, 1.09), (-1.17, .985), (-1.0, .965), (-.4, .955), (.2, .94)])
FARO = suave([(.50, 2.19), (.66, 2.16), (.82, 2.02), (.905, 1.80), (.90, 1.62), (.80, 1.72), (.66, 1.88), (.55, 2.03)], 2)
mo = Image.open(A + '/sponsors/monos.webp').convert('RGBA'); ar = np.array(mo.crop((1154, 635, 1454, 685)))[..., 3]; am = np.array(Image.open(T + '/am.png').convert('RGBA'))[..., 3]
def recorta(a): y, x = np.where(a > 20); return Image.fromarray(a[y.min():y.max() + 1, x.min():x.max() + 1])
ARA, WNG = recorta(ar), recorta(am)
def txt(t, h, sp=0):
    f = ImageFont.truetype(FB, h * 2); w = int(sum(f.getlength(c) + sp * 2 for c in t)) + 8; i = Image.new('L', (w, h * 3)); d = ImageDraw.Draw(i); x = 2
    for c in t: d.text((x, h * .3), c, font=f, fill=255); x += f.getlength(c) + sp * 2
    return recorta(np.array(i))
C = np.zeros((AT[1], AT[0], 3), np.float32); M = np.zeros_like(C); C[:] = (.02, .3, .24); M[:] = (0, .3, .5)
for c in D.files:
    a = D[c]; h, w = a.shape[0] * 4, a.shape[1] * 4; P = np.dstack([np.asarray(Image.fromarray(a[..., k]).resize((w, h), Image.BILINEAR)) for k in range(8)]); x, y, z, nx, ny, nz, hit, d0 = [P[..., k] for k in range(8)]; ax = np.abs(x)
    aa = lambda sd: np.clip(.5 - sd * PX * .8, 0, 1)
    col = np.zeros((h, w, 3)); col[:] = (0, 100, 84); m = np.zeros((h, w, 3)); m[:] = (0, .27, .55)
    def pinta(k, rgb, r=None, me=None, em=None):
        k = np.clip(k, 0, 1)[..., None]; col[:] = col * (1 - k) + np.array(rgb) * k
        for i, v in ((1, r), (2, me), (0, em)):
            if v is not None: m[..., i] = m[..., i] * (1 - k[..., 0]) + v * k[..., 0]
    neg = lambda k, r=.55, v=12: pinta(k, (v, v, v + 1), r, 0)
    # uniones de chapa
    for L in ([(.70, .90), (.66, .60), (.60, .30), (.55, .235)], [(-.70, .95), (-.73, .72), (-.66, .48), (-.52, .30), (-.45, .235)], [(.55, .235), (-.45, .235)]): neg(aa(linea(z, y, L) - .0016) * (ax > .6) * .85)
    for L in ([(.60, .66), (.70, 1.0), (.70, 1.45), (.60, 1.85), (.48, 2.10), (.30, 2.19), (0, 2.215)],): neg(aa(linea(ax, z, L) - .0016) * (ny > .3) * .85)
    neg(aa(linea(ax, z, [(.56, -1.62), (.66, -1.9), (.66, -2.3)]) - .0016) * (ny > .4) * .8); neg(aa(np.abs(linea(z, y, [(-.62, .845), (-.48, .845)]) - .011) - .0015) * (ax > .6) * .8)
    # cristales y techo de carbono
    med = np.interp(y, [.9, 1.0, 1.1, 1.2, 1.27], [.735, .69, .635, .57, .50])
    cab = np.maximum(ax - med + .055, .90 - y); lun = np.maximum(cab, np.maximum(z - (.655 - .30 * ax ** 2), (.06 - .10 * ax ** 2) - z)); tec = np.maximum(ax - med + .055, np.maximum(z - .075, -.93 - z)); tra = np.maximum(np.maximum(ax - med + .075, .955 - y), np.maximum(z + .92, -1.72 - z + .25 * ax ** 2))
    neg(aa(lun - .006), .6, 8); tr = (np.floor(x / .006) + np.floor(z / .006)) % 2; neg(aa(tec), .3, 14); pinta(aa(tec) * tr * .5, (24, 25, 27))
    neg(aa(tra - .006), .6, 8); s2 = np.maximum(poli(z, y, VEN), med - .012 - ax); lado = (np.abs(nx) > .35) & (ax > .45); neg(aa(s2 - .010) * lado, .5, 8)
    for g in (aa(lun) * (z < 5), aa(tra), aa(s2) * lado): pinta(g, (9, 12, 14), .05, .3)
    pinta(aa(lun) * ss(.45, .62, z) * .6, (3, 3, 4)); pinta(aa(s2) * lado * aa(np.abs(z + .735 + (y - 1.05) * .35) - .012), (8, 8, 9), .5, 0)
    pinta(aa(np.maximum(lun, z - .20)), (6, 6, 7), .4, 0)       # franja parasol
    for sx in (-1, 1): pinta(aa(((x - .33 * sx) / .20) ** 2 * .2 + ((y - 1.02) / .13) ** 2 * .13 - .10) * aa(lun) * .35, (26, 28, 30))   # butacas apenas visibles
    # rejillas del capó y tapa
    neg(aa(linea(ax, z, [(.27, .86), (.30, 1.10), (.235, 1.42)]) - .013) * (ny > .5), .7, 5); neg(aa(np.maximum(ax - .60, np.abs(z - (.69 - .30 * ax ** 2)) - .020)) * (y > .85), .7, 6)
    # faros
    f = np.maximum(poli(ax, z, FARO), .575 - y); neg(aa(f - .004), .5, 6); pinta(aa(f), (16, 18, 20), .08, .3)
    for q, r in (((.655, 2.02), .038), ((.755, 1.90), .032)): dd = np.hypot(ax - q[0], z - q[1]); pinta(aa(dd - r) * aa(f), (90, 96, 100), .1, .8); pinta(aa(dd - r * .62) * aa(f), (255, 252, 240), .2, 0, 1)
    pinta(aa(linea(ax, z, [(.60, 2.12), (.74, 2.055), (.845, 1.92), (.885, 1.74)]) - .0085) * aa(f), (255, 252, 244), .2, 0, 1)
    # tira de luz trasera
    yt = .838 - .070 * ss(.46, .66, ax); at = (z < -1.80); neg(aa(np.abs(y - yt) - .027) * at * (ax < .955), .2, 9); pinta(aa(np.abs(y - yt) - .0085 - .006 * ss(.6, .7, ax)) * at * (ax < .94), (255, 12, 16), .3, 0, .9)
    # bajos en carbono (siguen el filo lima), faldones
    yb = np.interp(ax, [0, .38, .52, .79, .85, .905, .95], [.375, .385, .47, .485, .42, .27, .20]); k = aa(y - yb) * (z < -1.76); neg(k, .4, 13); neg(aa(y - .205) * (z > -1.8), .45, 12)
    neg(aa(y - .215) * (z > 1.7), .4, 12)
    neg(ss(-.010, -.030, d0) * (hit > .5), .85, 4)       # todo lo vaciado (parrilla, tomas, pasos de rueda) es negro
    pinta(aa(np.maximum(np.abs(y - (.705 + .25 * (.72 - z))) - .004, np.abs(z - .74) - .13)) * (ax > .8), (190, 192, 195), .25, .9)
    col *= (.55 + .45 * ss(.12, .50, y))[..., None]        # suelo oscurece los bajos
    ox, oy = CH[c]; I = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)); Mi = Image.fromarray(np.clip(m * 255, 0, 255).astype(np.uint8))
    def sello(img, u, v, ancho, rgb=(238, 240, 240), giro=0, em=None):  # u, v en metros de la carta; ancho del texto en metros
        g = img.resize((max(1, round(ancho * PX)), max(1, round(ancho * PX * img.height / img.width))), Image.LANCZOS).rotate(giro, expand=True); p = (round(u * PX - g.width / 2), round(v * PX - g.height / 2)); I.paste(rgb, p, g); Mi.paste((0 if em is None else em, 95, 0), p, g)
    if c in ('izq', 'der'):
        U = (lambda q: Z0 - q) if c == 'izq' else (lambda q: Z0 + q); sello(txt('SAFETY CAR', 40, 2), U(-.03), Y0 - .735, .66); sello(ARA, U(-.03), Y0 - .565, .58); sello(txt('ASTON MARTIN', 30, 4), U(-.36), Y0 - 1.115, .34, (190, 194, 196))
    if c == 'sup':
        sello(txt('SAFETY CAR', 50, 3), Z0 - 1.10 + .10, X0, .50, giro=-90) if 0 else None
        sello(txt('SAFETY CAR', 50, 3), Z0 - .98, X0, .44, giro=-90); sello(ARA, Z0 - 1.50, X0, .62, giro=-90); sello(WNG, Z0 - 2.12, X0, .17, (215, 218, 220), -90); sello(txt('ASTON MARTIN', 40, 6), Z0 - .13, X0, .78, giro=-90); sello(txt('ASTON MARTIN', 40, 6), Z0 + 1.02, X0, .62, giro=90)
    if c == 'fre': sello(txt('SAFETY CAR', 40, 2), X0, Y0 - .27 - .600, .26)
    if c == 'tra':
        sello(ARA, X0, Y0 - .27 - .715, .52); sello(WNG, X0, Y0 - .27 - .885, .15, (215, 218, 220)); r = [round(q * PX) for q in (X0 - .25, Y0 - .27 - .615, X0 + .25, Y0 - .27 - .515)]; ImageDraw.Draw(I).rectangle(r, fill=(70, 22, 4)); ImageDraw.Draw(Mi).rectangle(r, fill=(150, 120, 0)); sello(txt('SAFETY CAR', 40, 2), X0, Y0 - .27 - .565, .43, (255, 176, 96), em=255)
    C[oy:oy + h, ox:ox + w] = np.asarray(I) / 255.; M[oy:oy + h, ox:ox + w] = np.asarray(Mi) / 255.
Image.fromarray((C * 255 + .5).astype(np.uint8)).save(A + '/auto_sc_c.webp', quality=90, method=6); Image.fromarray((M * 255 + .5).astype(np.uint8)).save(A + '/auto_sc_m.webp', quality=88, method=6)
