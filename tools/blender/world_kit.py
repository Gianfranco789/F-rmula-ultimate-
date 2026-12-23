# FORMULA ULTIMATE — kit modular del mundo (Blender 5.3): boxes, gradas, torres, focos, protecciones, vehículos, edificios…
# Todo es geometría real. Ejes de autoría: X a lo largo de la pista, frente hacia −Y (en el juego +Z), Z arriba, metros.
# Un único material 'kit': color por vértice (con oclusión ambiental horneada por trazado de rayos) y UV como código:
#   uv.x = rugosidad (+1 si la cara admite el tinte de la instancia)   uv.y = metal + 2·k  (k = emisión·8; k ≥ 64: solo de noche)
# Material 'gente': tiras de público con alfa (world_gente.webp, también fotografiada aquí desde figuras 3D).
# Cada pieza tiene nivel 0 (completo) y _l1 (lejano).
import bpy, numpy as np, os, sys, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'game', 'assets'); TMP = os.path.join(HERE, 'out', 'tmp'); os.makedirs(TMP, exist_ok=True)
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
def srgb(h): h = h.lstrip('#'); return np.array([((int(h[i:i+2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i+2], 16) > 10 else int(h[i:i+2], 16) / 255 / 12.92 for i in (0, 2, 4)])
class M:  # acabado: color, rugosidad, metal, emisión, noche, tinte
    def __init__(s, c, r=.7, m=0., e=0., n=False, t=False): s.c = srgb(c); s.uv = (min(.98, r) + .01 + (1 if t else 0), min(.98, m) + .01 + 2 * (round(e * 8) + (64 if n else 0))); s.e = e
W, GR, DK, BL = M('#dfe2e4', .55), M('#9aa0a6', .6), M('#33373d', .55), M('#15171a', .6)
CONC, CONC2 = M('#b3b0a8', .92), M('#8d8b85', .95)
STEEL, GALV, DSTEEL = M('#c8ccd0', .35, .8), M('#a4aaaf', .45, .7), M('#5b6066', .45, .7)
TINT, TINT2 = M('#ffffff', .5, 0, t=True), M('#c9c9c9', .55, 0, t=True)
GLASS, GLASS2 = M('#0e161d', .06, .55), M('#22323d', .08, .5)
ORANGE, RED, YEL, BLUE, GREEN = M('#e8590c', .6), M('#c1121f', .55), M('#f0b400', .55), M('#1c4f9c', .55), M('#1f7a3d', .6)
LAMP, SCR, WARM, WINN, WINC = M('#fff6e4', .4, 0, 9), M('#8fc3ff', .3, 0, 1.4), M('#fff0d8', .5, 0, 4), M('#ffcf8a', .3, 0, 1.6, True), M('#cfe2ff', .3, 0, 1.3, True)
RUB, SKIN, WOOD, TEXT = M('#141416', .9), M('#c68c66', .8), M('#8a6b48', .8), M('#24262b', .8)

class B:
    def __init__(s, lod): s.lod = lod; s.F = []; s.g = []  # F: (pts, normales, M)
    def face(s, P, m, N=None):
        P = [np.array(p, float) for p in P]; n = np.cross(P[1] - P[0], P[2] - P[0]); L = np.linalg.norm(n)
        if L < 1e-9: n = np.cross(P[2] - P[0], P[3] - P[0]) if len(P) > 3 else n; L = np.linalg.norm(n) or 1
        n /= L; s.F.append((P, [n] * len(P) if N is None else N, m, n))
    def box(s, x, y, z, sx, sy, sz, m, rz=0., skip='', top=None, div=0):  # centro en planta, z = base
        c, k = math.cos(rz), math.sin(rz); hx, hy = sx / 2, sy / 2
        def p(a, b, h): return (x + a * c - b * k, y + a * k + b * c, z + h)
        fs = {'f': [(-hx, -hy, 0), (hx, -hy, 0), (hx, -hy, sz), (-hx, -hy, sz)], 'b': [(hx, hy, 0), (-hx, hy, 0), (-hx, hy, sz), (hx, hy, sz)], 'r': [(hx, -hy, 0), (hx, hy, 0), (hx, hy, sz), (hx, -hy, sz)],
              'l': [(-hx, hy, 0), (-hx, -hy, 0), (-hx, -hy, sz), (-hx, hy, sz)], 't': [(-hx, -hy, sz), (hx, -hy, sz), (hx, hy, sz), (-hx, hy, sz)], 'd': [(-hx, hy, 0), (hx, hy, 0), (hx, -hy, 0), (-hx, -hy, 0)]}
        for q, v in fs.items():
            if q in skip: continue
            mm = top if (q == 't' and top) else m; V = [np.array(p(*a)) for a in v]
            if div and s.lod == 0:
                nu, nv = max(1, round(np.linalg.norm(V[1] - V[0]) / div)), max(1, round(np.linalg.norm(V[3] - V[0]) / div))
                for i in range(nu):
                    for j in range(nv):
                        f = lambda a, b: (V[0] * (1 - a) + V[1] * a) * (1 - b) + (V[3] * (1 - a) + V[2] * a) * b
                        s.face([f(i / nu, j / nv), f((i + 1) / nu, j / nv), f((i + 1) / nu, (j + 1) / nv), f(i / nu, (j + 1) / nv)], mm)
            else: s.face(V, mm)
    def cyl(s, a, b, r0, m, r1=None, n=8, cap=True, capm=None):
        a, b = np.array(a, float), np.array(b, float); r1 = r0 if r1 is None else r1; d = b - a; d /= np.linalg.norm(d); u = np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        if s.lod: n = max(4, n // 2)
        R = [u * math.cos(i / n * 6.28318) + v * math.sin(i / n * 6.28318) for i in range(n)]
        for i in range(n):
            j = (i + 1) % n; s.face([a + R[i] * r0, a + R[j] * r0, b + R[j] * r1, b + R[i] * r1], m, [R[i], R[j], R[j], R[i]])
        if cap: s.face([b + R[i] * r1 for i in range(n)], capm or m); s.face([a + R[i] * r0 for i in reversed(range(n))], capm or m)
    def ext(s, prof, x0, x1, m, caps=True, closed=True):  # perfil (y, z) extruido en X, sentido antihorario visto desde +X
        n = len(prof)
        for i in range(n if closed else n - 1):
            a, b = prof[i], prof[(i + 1) % n]; s.face([(x0, a[0], a[1]), (x1, a[0], a[1]), (x1, b[0], b[1]), (x0, b[0], b[1])][::-1] if False else [(x1, a[0], a[1]), (x1, b[0], b[1]), (x0, b[0], b[1]), (x0, a[0], a[1])], m)
        if caps: s.face([(x1, *p) for p in prof], m); s.face([(x0, *p) for p in reversed(prof)], m)
    def beam(s, a, b, t, m): s.cyl(a, b, t * .707, m, n=4, cap=False)
    def truss(s, a, b, w, m, step=1.6, t=.09):  # viga de celosía cuadrada entre a y b (eje X o Z)
        a, b = np.array(a, float), np.array(b, float); d = b - a; L = np.linalg.norm(d); d /= L; u = np.array([0, 1, 0]) if abs(d[1]) < .9 else np.array([1, 0, 0]); v = np.cross(d, u); C = [(u * i + v * j) * w / 2 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for c in C: s.beam(a + c, b + c, t, m)
        if s.lod: return
        n = max(1, round(L / step))
        for k in range(n):
            p, q = a + d * L * k / n, a + d * L * (k + 1) / n
            for i in range(4): s.beam(p + C[i], q + C[(i + 1) % 4], t * .55, m)
    def rail(s, x0, x1, y, z, m, h=1.05, glass=False):
        s.box((x0 + x1) / 2, y, z + h - .05, x1 - x0, .05, .05, m)
        if glass: s.box((x0 + x1) / 2, y, z + .08, x1 - x0, .02, h - .15, GLASS2, skip='lrtd')
        elif not s.lod: s.box((x0 + x1) / 2, y, z + h * .5, x1 - x0, .03, .03, m)
        if not s.lod:
            n = max(1, round((x1 - x0) / 1.8))
            for i in range(n + 1): s.box(x0 + (x1 - x0) * i / n, y, z, .04, .04, h, m)
    def person(s, x, y, z, m, legs=TEXT, sit=False, rz=0.):
        if s.lod: s.box(x, y, z, .4, .28, 1.7 if not sit else 1.2, m, skip='d'); return
        # figura con volumen: botas, piernas, pelvis, torso entallado, hombros, brazos con codo, manos, cuello, cabeza y gorra
        c, q = math.cos(rz), math.sin(rz); sd = int(abs(x * 7.3 + y * 3.1) * 10) % 5; T = lambda a, b, h: (x + a * c - b * q, y + a * q + b * c, z + h)
        def limb(a, b, r0, r1, mm, n=7): s.cyl(T(*a), T(*b), r0, mm, r1, n, cap=False)
        def ring(L, mm, n=9):  # cuerpo por anillos elípticos [(h, rx, ry, dy)]
            R = [[T(rx * math.cos(i / n * 6.28318), dy + ry * math.sin(i / n * 6.28318), h) for i in range(n)] for h, rx, ry, dy in L]; NN = [[np.array(T(math.cos(i / n * 6.28318), math.sin(i / n * 6.28318), 0)) - np.array(T(0, 0, 0)) for i in range(n)]] * len(L)
            for u in range(len(L) - 1):
                for i in range(n): w = (i + 1) % n; s.face([R[u][i], R[u][w], R[u + 1][w], R[u + 1][i]], mm, [NN[u][i], NN[u][w], NN[u + 1][w], NN[u + 1][i]])
            s.face(R[-1], mm)
        o = -.42 if sit else 0
        for e in (-1, 1):
            if sit: limb((e * .1, 0, .5), (e * .11, -.42, .5), .085, .065, legs); limb((e * .11, -.42, .5), (e * .11, -.44, .08), .062, .045, legs); s.box(*T(e * .11, -.5, 0), .1, .27, .09, DK, rz=rz, skip='d')
            else: st = .05 * ((sd + (e > 0)) % 2) * e; limb((e * .1, 0, .92), (e * .12, -.02 + st, .5), .092, .068, legs); limb((e * .12, -.02 + st, .5), (e * .125, .01 + st, .08), .064, .046, legs); s.box(*T(e * .125, -.05 + st, 0), .1, .28, .1, DK, rz=rz, skip='d')
        ring([(.86 + o, .155, .11, 0), (.98 + o, .15, .105, 0), (1.12 + o, .165, .112, 0), (1.32 + o, .2, .12, 0), (1.43 + o, .185, .105, 0), (1.49 + o, .075, .07, 0)], m)
        for e in (-1, 1):
            el = (e * .29, -.03, 1.13 + o); ha = [(e * .27, -.24, .98 + o), (e * .3, -.06, .86 + o), (e * .1, -.24, 1.16 + o), (e * .3, -.1, .87 + o), (e * .22, -.3, 1.05 + o)][(sd + (e > 0) * 2) % 5]
            limb((e * .2, 0, 1.42 + o), el, .062, .048, m); limb(el, ha, .046, .034, m); s.cyl(T(*ha), T(ha[0], ha[1] - .02, ha[2] - .09), .036, SKIN, .028, 6)
        limb((0, 0, 1.46 + o), (0, -.01, 1.56 + o), .05, .05, SKIN)
        ring([(1.53 + o, .045, .05, -.02), (1.58 + o, .07, .085, -.015), (1.65 + o, .077, .098, 0), (1.7 + o, .076, .096, .005)], SKIN); ring([(1.69 + o, .081, .101, .005), (1.745 + o, .074, .09, .01), (1.78 + o, .04, .05, .012)], m); s.box(*T(0, -.12, 1.69 + o), .12, .1, .012, m, rz=rz)
GI = M('#8d949b', .55, 0, .05)  # interior de garaje
P = {}  # nombre → función(b)
def piece(f): P[f.__name__] = f; return f
def strip(b, x0, x1, y, z, h, k, flip=False): b.g.append((x0, x1, y, z, h, k, flip))   # tira de público

# ============================================================ BOXES (módulo de equipo: 14,4 m = 2 plazas)
MW = 14.4
@piece
def garaje(b):
    D, H = 11, 4.9; L = b.lod
    for x, t in ((-MW / 2, .5), (MW / 2, .5), (0, .35)): b.box(x, D / 2 + .1, 0, t, D - .2, H, GI, div=2.2); b.box(x, .05, 0, t + .02, .12, H, W); b.box(x, D / 2, 2.5, t + .03, D - .6, .22, M('#ffffff', .5, 0, .3, t=True), skip='fbtd')
    b.box(0, D - .15, 0, MW, .3, H, GI, div=2.4); b.box(0, D - .32, .9, MW - 1, .06, 2.9, M('#ffffff', .5, 0, .5, t=True), skip='bd')          # panel trasero del equipo
    b.box(0, D / 2 - .6, .02, MW, D + 1.2, .08, M('#565b60', .2, 0, .06), skip='dblr', div=2.2)                                        # suelo pulido
    b.box(0, D / 2, H - .3, MW, D, .3, M('#3a3f45', .7, 0, .1), div=2.4)
    b.box(0, -.2, 4.05, MW, .7, .95, M('#ffffff', .4, 0, t=True)); b.box(0, -.56, 4.0, MW, .04, .06, STEEL)                                                                     # dintel con color de equipo
    for sx in (-1, 1):
        cx = sx * MW / 4
        for y in (2.2, 4.8, 7.4): b.box(cx, y, H - .42, 5.2, .16, .08, M('#ffffff', .4, 0, 5), skip='t')                                      # luminarias
        b.box(cx, D - .4, 3.0, 2.6, .1, 1.1, SCR, skip='bd')
        if L: continue
        b.box(cx, .15, 3.75, MW / 2 - .5, .12, .3, GALV)                                                                                     # persiana recogida
        for k in range(3): b.box(cx - 2.2 + k * 1.05, D - .75, 0, 1.0, .6, 1.0, M('#ffffff', .4, .2, t=True), top=DK); b.box(cx - 2.2 + k * 1.05, D - 1.06, .45, .9, .02, .03, STEEL)
        for q in range(3): b.box(cx + 1.6 + q * .62, D - .72, 1.15, .55, .05, .36, SCR)
        b.box(cx + 2.2, D - .75, 0, 2.0, .6, 1.05, DK, top=GR)
        for e in (-1, 1):                                                                                                                    # paredes de herramienta, cajoneras y pantallas laterales
            wx = cx + e * (MW / 4 - .3 - (.05 if sx * e > 0 else 0)); b.box(wx, 5.4, 1.15, .04, 3.4, 1.2, M('#1b1e22', .6)); b.box(wx - e * .3, 5.4, .1, .55, 3.3, .95, M('#ffffff', .4, .2, t=True), top=STEEL)
            for r in range(4):
                for u in range(9): b.box(wx - e * .04, 3.95 + u * .36, 1.24 + r * .28, .03, .05 + .05 * ((u * 3 + r) % 3), .1 + .11 * ((u + r * 2) % 2), STEEL if (u + r) % 4 else (RED if u % 2 else YEL), skip='d')
            for r in range(3): b.box(wx - e * .585, 5.4, .3 + r * .26, .02, 3.1, .025, STEEL)
            b.box(wx - e * .06, 2.3, 1.55, .05, 1.15, .68, SCR); b.box(wx - e * .02, 2.3, 1.5, .05, 1.25, .78, BL)
        for yy in (1.6, 9.2): b.cyl((cx - 3, yy, H - .62), (cx + 3, yy, H - .62), .13, GALV, n=8, cap=False)
        for q in range(4): b.beam((cx - 1.8 + q * 1.2, 5.2, H - .75), (cx - 1.8 + q * 1.2, 5.2, 2.5), .025, [YEL, RED, BLUE, DK][q])
        for st in range(2):                                                                                                                  # torres de neumáticos con manta
            tx = cx + sx * 2.75
            for q in range(3): b.cyl((tx, 2.2 + st * .9, q * .42), (tx, 2.2 + st * .9, q * .42 + .4), .36, RUB if st else M('#26282d', .85), n=10)
        b.beam((cx - 1.2, 3, H - .5), (cx - 1.2, 7, H - .5), .12, DK); b.box(cx, 5.2, H - .85, .5, .9, .12, DK); b.person(cx - 1.9, 3.0, .1, TINT2, rz=.5); b.person(cx + 1.5, 6.9, .1, TINT2, rz=-1); b.person(cx + .3, 8.6, .1, TINT2, rz=2.6)
        b.box(cx, 5.0, .1, 5.2, 2.05, .012, M('#ffffff', .5, 0, .15, t=True), skip='dlrfb'); b.box(cx, 5.0, .112, 4.9, 1.75, .012, M('#3c4045', .3, 0, .1), skip='dlrfb')
@piece
def paddock(b):  # planta alta: club acristalado, terraza y cubierta volada (se apoya sobre garaje a z = 4,9)
    L = b.lod; z = 4.9
    b.box(0, 4.5, z, MW, 13.2, .45, TINT, div=3); b.box(0, 5.9, z + .45, MW, 9.8, 3.8, M('#1b2126', .7), skip='fdt')
    b.box(0, 1.1, z + .45, MW, .1, 3.8, GLASS, skip='bd'); b.box(0, 6, z + .5, MW - .2, 9, .05, M('#c8b79c', .6, 0, .2), skip='dlrfb')
    for i in range(3): b.box(-4.8 + i * 4.8, 1.02, z + 3.3, 4.3, .04, .5, WINN, skip='btdlr')
    for i in range(5 if L else 9): b.box(-MW / 2 + MW * i / (4 if L else 8), .98, z + .45, .09, .16, 3.8, STEEL)
    b.box(0, .98, z + 1.5, MW, .1, .06, STEEL)
    b.rail(-MW / 2, MW / 2, -1.95, z + .45, STEEL, glass=True)
    pr = [(-3.6, z + 4.75), (-3.6, z + 4.45), (11.2, z + 4.15), (11.2, z + 4.75)]; b.ext(pr[::-1], -MW / 2, MW / 2, M('#ffffff', .45, .1, t=True), True)
    b.box(0, -3.62, z + 4.42, MW, .06, .36, M('#ffffff', .4, 0, 1.2, True), skip='b')                                                              # línea de luz en el canto
    b.box(0, 3.9, z + 4.25, MW - .6, 13, .02, M('#d8d8d4', .8), skip='tlrfb')
    # terraza y azotea con público: filas escalonadas tras la barandilla
    strip(b, -MW / 2 + .2, MW / 2 - .2, -1.5, z + .5, 1.18, 2); strip(b, -MW / 2 + .2, MW / 2 - .2, -.75, z + .72, 1.18, 5)
    b.rail(-MW / 2, MW / 2, -3.3, z + 4.75, STEEL)
    for r in range(4): b.box(0, -2.7 + r * .8, z + 4.7, MW, .8, .25 + r * .5, CONC2, skip='db'); strip(b, -MW / 2 + .15, MW / 2 - .15, -2.8 + r * .8, z + 4.95 + r * .5, 1.25, r * 3 + 1)
    if L: return
    for x in (-MW / 2 + .4, 0, MW / 2 - .4): b.cyl((x, -1.7, z + .45), (x, -3.2, z + 4.5), .07, STEEL, n=6)
    for i in range(6): x = -6 + i * 2.35; b.cyl((x, -.4, z + .45), (x, -.4, z + 1.45), .03, STEEL, n=5); b.cyl((x, -.4, z + 1.45), (x, -.4, z + 1.5), .34, W, n=8); b.person(x + .55, -.7, z + .45, [W, BLUE, RED, DK, GR, YEL][i % 6]); (b.person(x - .55, -.3, z + .45, [DK, W, GREEN][i % 3]) if i % 2 else None)
    b.box(3.4, 7.5, z + 4.75, 3.6, 2.4, 1.3, GR); b.box(-3.6, 8.2, z + 4.75, 2.2, 2.2, 1.0, GALV); b.cyl((-3.6, 8.2, z + 5.75), (-3.6, 8.2, z + 5.85), .8, DK, n=10)
@piece
def paddock_fin(b):  # remate lateral con escalera acristalada (6 m)
    b.box(0, 5.4, 0, 6, 11.2, 9.9, TINT, div=3.2); b.box(0, -.25, .3, 4.6, .12, 9.2, GLASS)
    for i in range(6): b.box(0, -.33, .3 + i * 1.84, 4.7, .06, .09, STEEL)
    for i in range(4): b.box(-2.3 + i * 1.533, -.33, .3, .08, .06, 9.2, STEEL)
    b.box(0, -.28, 1.0, 4.2, .05, 1.0, WINN, skip='b'); b.box(0, -.28, 6.6, 4.2, .05, .8, WINN, skip='b'); b.box(0, 5, 9.9, 6.4, 12.4, .35, M('#ffffff', .45, .1, t=True))
@piece
def muro_equipo(b):  # puesto de mando en el muro de boxes (frente = pit lane)
    b.box(0, 0, .0, 6.4, 1.5, .5, DK); b.box(0, -.75, 1.05, 6.2, .5, .08, BL); b.box(0, 0, 2.75, 6.8, 2.2, .14, TINT); b.box(0, -1.06, 2.62, 6.8, .08, .34, TINT)
    for x in (-3.1, 0, 3.1): b.box(x, .5, .5, .1, .1, 2.3, STEEL)
    for i in range(6): b.box(-2.65 + i * 1.06, -.55 + .35, 1.65, .98, .05, .58, SCR, skip='td'); b.box(-2.65 + i * 1.06, -.13, 1.62, 1.0, .07, .64, BL)
    if b.lod: return
    for i in range(6): b.box(-2.65 + i * 1.06, .1 - .3, 1.18, .9, .05, .4, SCR); b.cyl((-2.65 + i * 1.06, -1.25, 0), (-2.65 + i * 1.06, -1.25, .75), .04, STEEL, n=5); b.box(-2.65 + i * 1.06, -1.25, .75, .36, .36, .06, BL)
    for i in (0, 2, 3, 5): b.person(-2.65 + i * 1.06, -1.2, .5, TINT2, sit=True)
@piece
def pit_equipo(b):  # utillaje exterior de la plaza: pistolas, gatos y 4 mecánicos
    b.box(-3.2, 0, 0, .5, .5, 1.1, TINT); b.box(3.2, 0, 0, .5, .5, 1.1, TINT); b.beam((-3.2, 0, 3.2), (3.2, 0, 3.2), .1, DK); b.beam((-3.2, 0, 1.), (-3.2, 0, 3.2), .08, DK); b.beam((3.2, 0, 1.), (3.2, 0, 3.2), .08, DK)
    for x in (-1.6, 1.6): b.beam((x, 0, 1.5), (x, 0, 3.2), .03, YEL)
    if not b.lod:
        for i, x in enumerate((-2.4, -.8, .9, 2.5)): b.person(x, .9 + (i % 2) * .5, 0, TINT2)

# ============================================================ PÓRTICO / PUENTES
@piece
def portico_pie(b):  # torre de celosía 9,2 m
    b.box(0, 0, 0, 2.0, 2.0, .9, CONC); b.truss((0, 0, .9), (0, 0, 9.2), 1.0, STEEL, 1.3, .1); b.box(0, 0, 9.1, 1.4, 1.4, .3, DK)
    if not b.lod: b.box(0, 0, .9, 1.3, 1.3, .1, YEL)
@piece
def portico_viga(b):  # tramo de 4 m (se repite); base z = 0
    b.truss((-2, 0, .6), (2, 0, .6), 1.2, STEEL, 1.33, .1); b.box(0, 0, 1.22, 4, 1.0, .06, GALV)
    if not b.lod: b.rail(-2, 2, .5, 1.28, STEEL); b.rail(-2, 2, -.5, 1.28, STEEL)
@piece
def semaforo(b):  # caja del semáforo: 5 columnas; luces rojas encendidas las pone el juego
    b.box(0, 0, 0, 6.2, .5, 2.7, BL); b.box(0, -.25, 2.7, 6.4, 1.0, .08, BL)
    for c in range(5):
        x = -2.4 + c * 1.2; b.box(x, -.28, .12, 1.0, .08, 2.46, M('#24272c', .5))
        for r in range(4):
            z = .42 + r * .62; b.cyl((x, -.3, z), (x, -.62, z + .02), .27, M('#0a0a0b', .7), .27, 10, cap=False); b.cyl((x, -.3, z), (x, -.34, z), .24, M('#3a0a08', .25), n=10)
@piece
def pancarta(b):  # soporte de pancarta 12 × 2,6 (el rótulo lo dibuja el juego en y = −0,16)
    b.box(0, 0, 0, 12, .28, 2.6, DK); b.box(0, 0, -.12, 12.2, .36, .12, STEEL); b.box(0, 0, 2.6, 12.2, .36, .12, STEEL)

# ============================================================ GRADAS (módulo 24 m, frente hacia la pista)
def tiers(b, x0, x1, n, dep, rise, z0, seat=True, y0=0., step=CONC, sk=1):
    L = b.lod
    for r in range(n):
        y = y0 + r * dep; z = z0 + r * rise; b.face([(x0, y, z - (rise if r else 0)), (x1, y, z - (rise if r else 0)), (x1, y, z), (x0, y, z)], CONC2); b.face([(x0, y, z), (x1, y, z), (x1, y + dep, z), (x0, y + dep, z)], step)
        if seat:
            sec = [(x0 + .8, x0 + 11.2), (x0 + 12.8, x1 - .8)] if x1 - x0 > 20 else [(x0 + .3, x1 - .3)]
            for q, (a, c) in enumerate(sec):
                yb = y + dep * .72
                if L or sk > 1: b.box((a + c) / 2, yb, z + .1, c - a, .1, .72, TINT, skip='dlrb')
                else:
                    ns = round((c - a) / 1.04)
                    for i in range(ns): xx = a + (c - a) * (i + .5) / ns; b.box(xx, yb, z + .38, .94, .06, .42, TINT if (i + r + q) % 9 else TINT2, skip='dlrb'); b.face([(xx - .47, yb - .36, z + .4), (xx + .47, yb - .36, z + .4), (xx + .47, yb, z + .38), (xx - .47, yb, z + .38)], TINT)
                strip(b, a, c, y + dep * .5, z + .12, 1.12, r * 3 + q)
    return z0 + (n - 1) * rise
@piece
def grada_c(b):  # cubierta permanente
    n, dep, rise, z0 = 16, .86, .52, 2.6; ztop = tiers(b, -12, 12, n, dep, rise, z0); yb = n * dep; L = b.lod
    b.box(0, -.12, 0, 24, .25, z0 + .9, TINT, div=3); b.rail(-12, 12, -.12, z0 + .9, STEEL, .35)
    b.box(0, yb + .25, 0, 24, .5, ztop + 3.4, W, div=3.4); b.box(0, yb * .5 + .3, 0, 23.6, yb, .3, CONC2, skip='fb')
    for x in (-12, 12): b.face([(x, 0, 0), (x, yb, 0), (x, yb, ztop), (x, 0, z0)] if x > 0 else [(x, 0, z0), (x, yb, ztop), (x, yb, 0), (x, 0, 0)], CONC)
    zr = ztop + 5.0; pr = [(yb + 1.2, zr - .5), (yb + 1.2, zr - .15), (-3.4, zr + 1.5), (-3.4, zr + 1.1)]; b.ext(pr[::-1] if False else [(-3.4, zr + 1.1), (yb + 1.2, zr - .5), (yb + 1.2, zr - .15), (-3.4, zr + 1.5)], -12.05, 12.05, M('#eef0f1', .5, .1), True)
    b.box(0, -3.42, zr + .75, 24.1, .12, 1.0, TINT)
    for x in (-9, -3, 3, 9):
        b.box(x, yb + .3, ztop + 1.0, .5, .6, zr - ztop - 1.2, STEEL); b.beam((x, yb, zr - .9), (x, -3, zr + .95), .28, STEEL)
        if not L: b.beam((x, yb + .3, ztop + 2.6), (x, 4.5, zr + .05), .16, STEEL); b.beam((x, yb + .5, ztop + 1.2), (x, yb + 3, 0), .22, STEEL)
    if L: return
    for x in (-12, -.0, 12): b.box(max(-11.6, min(11.6, x)), 3.2, 0, .8, .3, 2.2, DK)
    for i in range(4): b.box(-9 + i * 6, -2.6, zr + .9, .5, .3, .25, LAMP if False else M('#fff6e4', .4, 0, 5, True), skip='t')
@piece
def grada_a(b):  # abierta de hormigón
    n, dep, rise, z0 = 13, .84, .46, 1.9; ztop = tiers(b, -12, 12, n, dep, rise, z0); yb = n * dep
    b.box(0, -.12, 0, 24, .25, z0 + .9, W, div=3); b.box(0, yb + .15, 0, 24, .3, ztop + 1.2, CONC, div=3.4)
    for x in (-12, 12): b.face([(x, 0, 0), (x, yb, 0), (x, yb, ztop), (x, 0, z0)] if x > 0 else [(x, 0, z0), (x, yb, ztop), (x, yb, 0), (x, 0, 0)], CONC)
    b.rail(-12, 12, yb + .15, ztop + 1.2, STEEL)
    for x in (-11.5, 0, 11.5): b.cyl((x, yb + .2, ztop), (x, yb + .2, ztop + 6.5), .07, STEEL, n=5); b.box(x + .85, yb + .2, ztop + 5.2, 1.6, .03, 1.1, TINT)
@piece
def grada_t(b):  # temporal de andamio
    n, dep, rise, z0 = 11, .8, .42, 1.7; ztop = tiers(b, -12, 12, n, dep, rise, z0, step=GALV, sk=2); yb = n * dep; L = b.lod
    b.rail(-12, 12, -.05, z0, STEEL); b.box(0, -.08, z0 - .55, 24, .06, .9, TINT); b.rail(-12, 12, yb, ztop, STEEL, 1.3)
    for i in range(5 if L else 9):
        x = -12 + 24 * i / (4 if L else 8)
        for k in range(4): y = .2 + (yb - .4) * k / 3; b.beam((x, y, 0), (x, y, z0 + (ztop - z0) * y / yb), .07, GALV)
        if not L: b.beam((x, .2, .2), (x, yb - .2, ztop * .8), .05, GALV); b.beam((x, .2, 1.2), (x, yb - .2, 1.2), .05, GALV); (b.beam((x, yb - .2, .2), (x + 3, yb - .2, ztop * .9), .05, GALV) if i < 8 else None)

# ============================================================ TORRES, TV, COMISARIOS, FOCOS
@piece
def torre(b):  # torre de control
    b.box(0, 0, 0, 7, 7, 17, W, div=3.4); b.box(0, -3.55, 1, 2.2, .1, 15, GLASS); b.box(0, 0, 17, 10.5, 10.5, .5, TINT); b.box(0, 0, 17.5, 10, 10, 3.2, GLASS, skip='d'); b.box(0, 0, 20.7, 11.4, 11.4, .5, W); b.box(0, 0, 21.2, 5, 5, 1.6, GR)
    for i in range(9):
        t = -5 + i * 1.25
        for q in (-5.03, 5.03): b.box(t, q, 17.5, .09, .09, 3.2, STEEL); b.box(q, t, 17.5, .09, .09, 3.2, STEEL)
    b.box(0, -5.05, 19.9, 9.4, .04, .35, WINN, skip='b'); b.rail(-5.6, 5.6, -5.6, 21.2, STEEL); b.cyl((1.5, 0, 22.8), (1.5, 0, 31), .09, STEEL, .04, 6); b.cyl((-1.5, .6, 22.8), (-1.5, .6, 23.8), .8, W, .9, 10); b.box(0, -3.62, 9.5, 5.4, .08, 1.4, TINT)
    for i in range(4): b.box(0, -3.6, 1 + i * 3.7, 2.3, .06, .12, STEEL)
@piece
def torre_tv(b):  # andamio con cámara y operador
    for x in (-1.1, 1.1):
        for y in (-1.1, 1.1): b.beam((x, y, 0), (x, y, 6.6), .09, GALV)
    b.box(0, 0, 5.4, 2.6, 2.6, .12, WOOD); b.box(0, -1.15, 5.5, 2.4, .04, 1.0, DK); b.rail(-1.2, 1.2, 1.15, 5.5, GALV); b.box(0, 0, 7.7, 2.9, 2.9, .08, TINT)
    for x in (-1.2, 1.2): b.beam((x, 1.2, 6.5), (x, 1.2, 7.7), .06, GALV); b.beam((x, -1.2, 6.5), (x, -1.2, 7.7), .06, GALV)
    b.cyl((0, -.5, 5.5), (0, -.5, 6.7), .07, BL, n=6); b.box(0, -.75, 6.7, .34, .8, .36, BL); b.cyl((0, -1.1, 6.88), (0, -1.55, 6.88), .15, BL, .18, 10); b.person(0, .15, 5.52, DK)
    if b.lod: return
    for k in range(3):
        for s2 in (-1, 1): b.beam((-1.1, 1.1 * s2, k * 1.8), (1.1, 1.1 * s2, k * 1.8 + 1.8), .045, GALV); b.beam((1.1 * s2, -1.1, k * 1.8), (1.1 * s2, 1.1, k * 1.8 + 1.8), .045, GALV)
@piece
def comisario(b):  # puesto con techo, banderas y 2 comisarios
    b.box(0, .6, 0, 2.8, 2.2, .35, CONC); b.box(0, 1.6, .35, 2.8, .1, 2.2, W)
    for x in (-1.3, 1.3): b.beam((x, -.4, .35), (x, -.4, 2.7), .08, STEEL); b.box(x, .6, .35, .06, 1.9, 1.0, W)
    b.box(0, .5, 2.65, 3.2, 2.7, .12, ORANGE); b.person(-.55, .3, .35, ORANGE, M('#e8e8e4', .8)); b.person(.6, .6, .35, ORANGE, M('#e8e8e4', .8))
    if not b.lod:
        for i, m in enumerate((YEL, GREEN, BLUE, RED)): b.cyl((-1.0 + i * .22, 1.4, .35), (-1.0 + i * .22, 1.3, 1.9), .018, STEEL, n=4); b.box(-1.0 + i * .22, 1.3, 1.3, .16, .05, .55, m)
@piece
def panel_luz(b):  # panel electrónico de comisarios (la luz la pone el juego en y = −0,16)
    b.beam((0, .1, 0), (0, .1, 2.6), .12, DSTEEL); b.box(0, 0, 1.7, 1.5, .26, 1.5, BL); b.box(0, -.18, 3.2, 1.6, .5, .05, BL)
@piece
def mastil(b):  # torre de focos permanente 24 m (batería 12 proyectores inclinada hacia −Y)
    b.box(0, 0, 0, 1.6, 1.6, .7, CONC); b.cyl((0, 0, .7), (0, 0, 23), .34, GALV, .17, 10, cap=False); b.box(0, -.3, 22.4, 7.2, .2, .2, DSTEEL); b.box(0, -.3, 24.2, 7.2, .2, .2, DSTEEL); b.box(0, 0, 21.9, 1.6, 1.2, .1, DSTEEL)
    for r in range(2):
        for i in range(6):
            x = -3.1 + i * 1.24; z = 22.6 + r * 1.75; y = -.75; a = .75; c, s2 = math.cos(a), math.sin(a)  # apunta hacia abajo-delante
            o = np.array([x, y, z]); u = np.array([1, 0, 0]) * .5; v = np.array([0, s2 * -1, c]) * -.5; v = np.array([0, -s2 * .5, c * .5]); n = np.cross(u, v); n /= np.linalg.norm(n); n = -n if n[1] > 0 else n
            q = [o - u - v, o + u - v, o + u + v, o - u + v]; q = q if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), n) > 0 else q[::-1]; b.face([p + n * .02 for p in q], LAMP)
            if not b.lod: bk = [p - n * .3 for p in q]; b.face(bk[::-1], DK); [b.face([bk[i2], bk[(i2 + 1) % 4], q[(i2 + 1) % 4], q[i2]], DK) for i2 in range(4)]
@piece
def mastil_urbano(b):  # báculo de celosía con brazo sobre la pista (11 m) y 4 proyectores
    b.box(0, 0, 0, 1.4, 1.2, .9, CONC); b.truss((0, 0, .9), (0, 0, 11.2), .42, GALV, .9, .07); b.truss((0, 0, 11), (0, -3.6, 11), .4, GALV, .9, .06)
    for i in range(4):
        x = -1.65 + i * 1.1; b.box(x, -3.5, 10.55, .95, .75, .22, DK); b.box(x, -3.5, 10.52, .82, .62, .03, LAMP, skip='tlrfb')
    b.box(0, -3.5, 10.8, 4.4, .16, .16, GALV)

# ============================================================ PROTECCIONES
@piece
def tecpro(b):  # bloque 1,5 × 1,0 × 1,2 × 2 filas (largo 3 m)
    for i in range(2):
        x = -.75 + i * 1.5; m = M('#c9d0d6', .75) if i else M('#b3121d', .7)
        b.box(x, 0, .02, 1.46, .9, 1.18, m); b.box(x, .95, .02, 1.46, .9, 1.18, M('#8f979e', .8))
        if not b.lod: [b.box(x, -.46, .25 + k * .34, 1.4, .04, .07, BL) for k in range(3)]
@piece
def neumaticos(b):  # paquete de neumáticos 2,1 m × 3 filas × 5 alturas con banda
    for r in range(1 if b.lod else 2):
        for i in range(3):
            x = -.7 + i * .7; y = r * .66
            if b.lod: b.cyl((x, y, 0), (x, y, 1.22), .35, RUB, n=8); continue
            for k in range(5): b.cyl((x, y, k * .245 + .01), (x, y, k * .245 + .235), .345, RUB if (i + k) % 4 else M('#1e1f22', .85), n=9, cap=(k == 4))
    b.box(0, -.37, .3, 2.1, .05, .62, TINT)
@piece
def poste_valla(b):  # poste con cabeza inclinada hacia la pista (la malla la extruye el juego)
    b.box(0, 0, 0, .1, .15, 3.3, GALV, skip='dt'); Q = [(0, 3.3), (-.15, 3.85), (-.45, 4.3), (-.85, 4.55)]
    for p, q in zip(Q[:-1], Q[1:]): b.beam((0, *p), (0, *q), .12, GALV)
    if not b.lod: b.box(0, .02, 0, .3, .3, .05, STEEL); b.beam((0, .1, 1.6), (0, .75, .0), .07, GALV)
@piece
def bandera(b):  # asta de 5,5 m con bandera ondeada de dos colores (sin escudos)
    b.cyl((0, 0, 0), (0, 0, 5.5), .045, STEEL, .03, 6); n = 3 if b.lod else 9; X = [(.05 + 2.2 * i / n, .16 * math.sin(i / n * 7.) * (i / n), -.12 * (i / n) ** 2) for i in range(n + 1)]
    for a, c in zip(X[:-1], X[1:]):
        for z0, z1, m in ((3.95, 4.7, W), (4.7, 5.45, TINT)):
            f = [(a[0], a[1], z0 + a[2]), (c[0], c[1], z0 + c[2]), (c[0], c[1], z1 + c[2]), (a[0], a[1], z1 + a[2])]; b.face(f, m); b.face([(p[0], p[1] + .012, p[2]) for p in f][::-1], m)
@piece
def poste_armco(b): b.box(0, .12, 0, .12, .16, 1.0, GALV)
@piece
def bolardo(b): b.cyl((0, 0, 0), (0, 0, .75), .11, ORANGE, .09, 8); b.cyl((0, 0, .45), (0, 0, .58), .112, W, .11, 8, cap=False); b.cyl((0, 0, 0), (0, 0, .05), .2, BL, n=8)
@piece
def cartel(b): b.box(0, .06, 0, .1, .1, 1.1, STEEL); b.box(0, .02, 1.0, 1.36, .06, 1.36, BL)

# ============================================================ PUBLICIDAD ELEVADA, CARPAS, VEHÍCULOS
@piece
def valla_publi(b):  # valla 12 × 3 sobre celosía (rótulo en y = −0,18, z 3,4…6,4)
    b.box(0, 0, 3.3, 12.2, .3, 3.2, DK)
    for x in (-4.6, 0, 4.6): b.truss((x, .45, 0), (x, .45, 6.2), .5, DSTEEL, 1.1, .07); b.beam((x, .6, 5), (x, 3, 0), .09, DSTEEL)
    if not b.lod: b.box(0, -.5, 3.1, 12.2, .8, .06, GALV); [b.box(x, -.95, 3.05, .4, .25, .2, M('#fff6e4', .4, 0, 5, True), skip='d') for x in (-4.5, -1.5, 1.5, 4.5)]
@piece
def carpa(b):  # pagoda 5 × 5
    for x in (-2.4, 2.4):
        for y in (-2.4, 2.4): b.beam((x, y, 0), (x, y, 2.6), .09, STEEL)
    c = (0, 0, 4.6); q = [(-2.6, -2.6, 2.55), (2.6, -2.6, 2.55), (2.6, 2.6, 2.55), (-2.6, 2.6, 2.55)]; m2 = (.8, 3.35)
    for i in range(4):
        p, r = np.array(q[i]), np.array(q[(i + 1) % 4]); f = lambda v: np.array([v[0] * .3, v[1] * .3, 3.45]); b.face([p, r, f(r), f(p)], TINT); b.face([f(p), f(r), c], TINT); b.face([p - [0, 0, .35], r - [0, 0, .35], r, p], TINT2)
    b.box(0, 2.35, 0, 4.8, .04, 2.5, TINT2); b.box(0, -.6, 0, 3, .7, 1.0, DK, top=WOOD)
@piece
def camion(b):  # tráiler de equipo 16 m
    b.box(1.6, 0, 1.05, 12.6, 2.5, 2.95, TINT); b.box(1.6, 0, .75, 12.4, 2.2, .32, BL); b.box(-6.4, 0, .75, 2.4, 2.45, 2.9, TINT2); b.box(-7.55, 0, 2.0, .14, 2.2, 1.1, GLASS); b.box(-6.7, -1.24, 2.0, 1.2, .04, .9, GLASS); b.box(-6.7, 1.24, 2.0, 1.2, .04, .9, GLASS); b.box(-6.3, 0, 3.65, 2.0, 2.3, .5, TINT2)
    for x in (-6.7, -4.2, 4.6, 5.9, 7.2):
        for y in (-1.02, 1.02): b.cyl((x, y - .16, .52), (x, y + .16, .52), .52, RUB, n=12)
    b.box(1.6, -1.27, 2.2, 11.8, .02, .5, W, skip='b')
@piece
def motorhome(b):  # hospitality 16 × 9 de dos plantas
    b.box(0, 0, 0, 16, 9, 7, TINT, div=3.4); b.box(0, -4.55, .3, 14.6, .12, 2.8, GLASS); b.box(0, -4.55, 3.7, 14.6, .12, 2.6, GLASS); b.box(0, -5.2, 3.2, 16.4, 1.8, .22, W); b.box(0, 0, 7, 16.6, 9.8, .3, W); b.box(0, -4.63, 5.7, 14, .05, .4, WINN, skip='b'); b.box(0, -4.63, 2.5, 14, .05, .4, WINN, skip='b'); b.rail(-8, 8, -6, 3.42, STEEL, glass=True)
    for i in range(8): b.box(-7.3 + i * 2.086, -4.64, .3, .1, .08, 6, STEEL)
def rueda4(b, xs, y, r): [b.cyl((x, s2 * y - .11, r), (x, s2 * y + .11, r), r, RUB, n=10, capm=GALV) for x in xs for s2 in (-1, 1)]
@piece
def coche(b):  # turismo aparcado
    pr = [(-2.1, .35), (2.1, .35), (2.1, .85), (1.55, .95), (.75, 1.42), (-.85, 1.45), (-1.55, .98), (-2.1, .88)]
    for s2 in (-1, 1):
        y = s2 * .86; pts = [(x, y, z) for x, z in pr]; b.face(pts if s2 < 0 else pts[::-1], TINT); w2 = [(1.25, .97), (.68, 1.34), (-.8, 1.36), (-1.3, .99)]; pw = [(x, y * 1.012, z) for x, z in w2]; b.face(pw if s2 < 0 else pw[::-1], GLASS)
    for i in range(len(pr)):
        a, c = pr[i], pr[(i + 1) % len(pr)]; mm = GLASS if i in (3, 5) else TINT; b.face([(a[0], .86, a[1]), (a[0], -.86, a[1]), (c[0], -.86, c[1]), (c[0], .86, c[1])][::-1], mm)
    rueda4(b, (-1.3, 1.32), .8, .33); b.box(2.1, 0, .6, .03, 1.5, .14, M('#f4f4f0', .2)); b.box(-2.1, 0, .66, .03, 1.5, .12, M('#8c1016', .3))
@piece
def grua(b):  # grúa telescópica de recuperación
    b.box(0, 0, .6, 5.2, 2.3, 1.0, YEL); b.box(-1.7, -.3, 1.6, 1.5, 1.3, 1.4, YEL); b.box(-1.7, -.97, 1.8, 1.2, .05, 1.0, GLASS); b.box(-2.47, -.3, 1.8, .05, 1.1, 1.0, GLASS); b.beam((1.6, .4, 2.0), (-4.6, .4, 5.8), .5, YEL); b.beam((-3.6, .4, 5.2), (-6.8, .4, 7.1), .34, GR); b.beam((-6.7, .4, 7.0), (-6.7, .4, 4.4), .04, BL); b.box(-6.7, .4, 4.1, .3, .3, .35, RED); b.box(1.9, .4, 1.6, 1.4, 1.4, .8, DK)
    for x in (-1.7, 1.7):
        for y in (-1.05, 1.05): b.cyl((x, y - .22, .62), (x, y + .22, .62), .62, RUB, n=12, capm=YEL)
@piece
def coche_seg(b):  # vehículo de intervención médica
    b.box(0, 0, .4, 4.7, 1.85, .75, W); b.box(-.35, 0, 1.15, 3.2, 1.7, .72, GLASS, top=W); b.box(-.2, 0, 1.9, 1.3, .35, .16, M('#2f7bff', .3, 0, 2)); b.box(0, -.94, .62, 4.5, .02, .22, RED, skip='b'); b.box(0, .94, .62, 4.5, .02, .22, RED, skip='f'); rueda4(b, (-1.45, 1.45), .84, .37)
@piece
def banderas(b):
    for i in range(3):
        x = -4 + i * 4; b.cyl((x, 0, 0), (x, 0, 11), .08, W, .04, 6); n = 4
        for k in range(n):
            f = lambda q: (x + .08 + q / n * 2.7, .22 * math.sin(q * 1.9 + i)); a, c = f(k), f(k + 1); mm = TINT if i % 2 == 0 else W; Q = [(a[0], a[1], 9), (c[0], c[1], 8.95), (c[0], c[1], 10.7), (a[0], a[1], 10.8)]; b.face(Q, mm); b.face([(p[0], p[1] + .01, p[2]) for p in Q][::-1], mm)
@piece
def barco(b):  # yate 24 m (proa hacia +X), línea de flotación z = 0
    st = [(-12, 2.7, 1.7), (-4, 3.0, 1.9), (4, 2.7, 2.2), (9, 1.4, 2.6), (12.5, .08, 3.0)]
    for i in range(4):
        a, c = st[i], st[i + 1]
        for s2 in (-1, 1): q = [(a[0], s2 * a[1] * .72, -.5), (c[0], s2 * c[1] * .6, -.5), (c[0], s2 * c[1], c[2]), (a[0], s2 * a[1], a[2])]; b.face(q if s2 < 0 else q[::-1], W)
        b.face([(a[0], -a[1], a[2]), (c[0], -c[1], c[2]), (c[0], c[1], c[2]), (a[0], a[1], a[2])], WOOD)
    b.face([(-12, 2.7 * .72, -.5), (-12, -2.7 * .72, -.5), (-12, -2.7, 1.7), (-12, 2.7, 1.7)], W)
    for z, x0, x1, w2, h in ((1.9, -8.5, 5, 2.2, 2.2), (4.1, -7, 2.4, 1.9, 2.0), (6.1, -5.5, -.5, 1.5, .4)): b.box((x0 + x1) / 2, 0, z, x1 - x0, w2 * 2, h, W); (b.box((x0 + x1) / 2 + .3, 0, z + .75, x1 - x0 + .1, w2 * 2 + .06, h * .42, GLASS) if h > 1 else None); (b.box((x0 + x1) / 2, 0, z + h - .2, x1 - x0 - .4, w2 * 2 + .08, .08, WINN) if h > 1 else None)
    b.cyl((-3, 0, 6.5), (-3.6, 0, 9), .1, W, .05, 6); b.box(-3.3, 0, 8, .3, 1.6, .15, W)
@piece
def velero(b): b.ext([(-1.3, .9), (0, -.4), (1.3, .9)][::-1], -5, 3, W); b.cyl((0, 0, .9), (0, 0, 13), .08, STEEL, .05, 5); b.beam((0, 0, 1.8), (-4.4, 0, 1.8), .09, STEEL); b.box(-1, 0, .9, 3.4, 1.5, .55, W); b.face([(3, -1.3, .9), (3, 1.3, .9), (5.4, 0, 1.1)], W); b.face([(3, 0, -.4), (3, -1.3, .9), (5.4, 0, 1.1)], W); b.face([(3, 1.3, .9), (3, 0, -.4), (5.4, 0, 1.1)], W)

# ============================================================ EDIFICIOS (con ventanas rehundidas o muro cortina; luces solo de noche)
def windows(b, rng, w, d, z0, fl, fh, bay, m, frame, lit=.5, win=GLASS, ww=.55, wh=.6, balc=0, warm=.75, sides='fblr'):
    for sd in sides:
        L = w if sd in 'fb' else d; n = max(1, round(L / bay)); dist = (d if sd in 'fb' else w) / 2
        for f in range(fl):
            z = z0 + f * fh + fh * (1 - wh) * .5
            if b.lod:  # banda continua
                cc = 0; q = [(-L / 2 + .4, z), (L / 2 - .4, z), (L / 2 - .4, z + fh * wh), (-L / 2 + .4, z + fh * wh)]; b.face([pt(sd, u, v, dist + .03) for u, v in q], M('#4b5359', .4)); 
                nl = max(1, n // 4)
                for i in range(nl):
                    if rng.random() < lit: u0 = -L / 2 + .4 + (L - .8) * i / nl; u1 = u0 + (L - .8) / nl * .6; b.face([pt(sd, u, v, dist + .06) for u, v in ((u0, z), (u1, z), (u1, z + fh * wh), (u0, z + fh * wh))], WINN if rng.random() < warm else WINC)
                continue
            for i in range(n):
                c = -L / 2 + L * (i + .5) / n; h = L / n * ww / 2; on = rng.random() < lit; b.face([pt(sd, u, v, dist + .03) for u, v in ((c - h, z), (c + h, z), (c + h, z + fh * wh), (c - h, z + fh * wh))], (WINN if rng.random() < warm else WINC) if on and rng.random() < .85 else win)
                if frame: b.face([pt(sd, c - h - .12, z - .1, dist + .16), pt(sd, c + h + .12, z - .1, dist + .16), pt(sd, c + h + .12, z, dist + .16), pt(sd, c - h - .12, z, dist + .16)], frame); b.face([pt(sd, c - h - .12, z, dist + .16), pt(sd, c + h + .12, z, dist + .16), pt(sd, c + h + .12, z, dist), pt(sd, c - h - .12, z, dist)], frame)
            if balc and f % balc == 0 and sd in 'fb': s2 = -1 if sd == 'f' else 1; b.box(0, s2 * (dist + .6), z0 + f * fh, L * .92, 1.2, .16, frame); b.box(0, s2 * (dist + 1.18), z0 + f * fh + .16, L * .92, .05, .95, DSTEEL, skip='tdlr')
def pt(sd, u, z, dist): return {'f': (u, -dist, z), 'b': (-u, dist, z), 'r': (dist, u, z), 'l': (-dist, -u, z)}[sd]
def med(b, seed, w, d, fl):
    rng = np.random.default_rng(seed); fh = 3.3; h = fl * fh + 1.2; b.box(0, 0, 0, w, d, h, TINT, div=6 if not b.lod else 0); b.box(0, 0, h, w + .9, d + .9, .4, M('#e9e2d2', .8)); b.box(0, 0, fh + 1.0, w + .3, d + .3, .22, M('#e9e2d2', .8))
    windows(b, rng, w, d, 1.2, fl, fh, 3.0, None, M('#f1ece0', .8), .42, M('#2a3b42', .25, .2), .42, .62, 1 if seed % 2 else 2)
    if seed % 3 != 1: r = 2.4; zz = h + .4; a, c = w / 2 + .5, d / 2 + .5; roof = M('#a8573a', .9); k = min(a, c) * .75; b.face([(-a, -c, zz), (a, -c, zz), (a - k, 0, zz + r), (-a + k, 0, zz + r)], roof); b.face([(a, c, zz), (-a, c, zz), (-a + k, 0, zz + r), (a - k, 0, zz + r)], roof); b.face([(a, -c, zz), (a, c, zz), (a - k, 0, zz + r)], roof); b.face([(-a, c, zz), (-a, -c, zz), (-a + k, 0, zz + r)], roof)
    else: b.box(w * .1, 0, h + .4, w * .55, d * .55, 2.8, TINT2); b.rail(-w / 2, w / 2, -d / 2, h + .4, STEEL, glass=True)
for i, a in enumerate(((1, 20, 14, 6), (2, 16, 15, 8), (4, 26, 14, 5), (5, 18, 16, 11))): P[f'edif_med{i}'] = (lambda a: lambda b: med(b, *a))(a)
def torre_c(b, seed, w, d, fl, style):
    rng = np.random.default_rng(seed); fh = 4.0; h = fl * fh; body = [M('#16222c', .08, .7), M('#263842', .1, .65), M('#1a2430', .07, .75), M('#30363c', .15, .5)][style]; b.box(0, 0, 0, w, d, h, body, skip='d'); sl = [STEEL, M('#dfe3e6', .5), M('#7f8a93', .3, .6), M('#c9b89a', .6)][style]
    st = 1 if not b.lod else 4
    for f in range(0, fl + 1, st): b.box(0, 0, f * fh, w + .35, d + .35, .55 if style != 1 else 1.3, sl, skip='td' if f else 'd')
    if style in (0, 3) and not b.lod:
        for i in range(round(w / 3.2) + 1): x = -w / 2 + w * i / round(w / 3.2); b.box(x, -d / 2 - .15, 0, .25, .3, h, sl, skip='td'); b.box(x, d / 2 + .15, 0, .25, .3, h, sl, skip='td')
        for i in range(round(d / 3.2) + 1): y = -d / 2 + d * i / round(d / 3.2); b.box(-w / 2 - .15, y, 0, .3, .25, h, sl, skip='td'); b.box(w / 2 + .15, y, 0, .3, .25, h, sl, skip='td')
    for sd in 'fblr':
        L = w if sd in 'fb' else d; D2 = (d if sd in 'fb' else w) / 2 + .05; n = max(2, round(L / (6.4 if not b.lod else 12)))
        for f in range(0, fl, st):
            for i in range(n):
                if rng.random() < .46: u0 = -L / 2 + L * i / n + .3; u1 = u0 + L / n - .6; z = f * fh + 1.1; b.face([pt(sd, u, v, D2) for u, v in ((u0, z), (u1, z), (u1, z + (2.4 if not b.lod else 5)), (u0, z + (2.4 if not b.lod else 5)))], WINN if rng.random() < .55 else WINC)
    b.box(0, 0, h, w * .7, d * .7, 5, GR); b.box(0, 0, h + .1, w + .5, d + .5, .5, sl)
    if style != 1: b.cyl((0, 0, h + 5), (0, 0, h + 20), .3, STEEL, .06, 6); b.cyl((0, 0, h + 20), (0, 0, h + 20.6), .3, M('#ff2a1a', .5, 0, 4, True), n=6)
    b.box(0, -d / 2 - .25, h - 5, w * .66, .16, 3, M('#ffffff', .4, 0, 2.2, True, True), skip='b')     # rótulo de coronación (tinte)
for i, a in enumerate(((11, 30, 26, 32, 0), (12, 34, 22, 20, 1), (13, 24, 24, 44, 2), (14, 38, 24, 14, 3))): P[f'edif_torre{i}'] = (lambda a: lambda b: torre_c(b, *a))(a)
@piece
def nave(b):  # nave industrial / almacén 30 × 18
    b.box(0, 0, 0, 30, 18, 6.5, TINT, div=6); b.ext([(-9.4, 6.4), (9.4, 6.4), (0, 9)], -15.4, 15.4, GALV); [b.box(-10 + i * 6.6, -9.05, 0, 4.4, .1, 4.4, GR) for i in range(4)]; b.box(0, -9.06, 5.2, 27, .06, .7, GLASS)
@piece
def casa(b):  # casa con tejado a dos aguas
    b.box(0, 0, 0, 11, 8.4, 5.4, TINT); b.face([(5.5, -4.2, 5.4), (5.5, 4.2, 5.4), (5.5, 0, 8.6)], TINT); b.face([(-5.5, 4.2, 5.4), (-5.5, -4.2, 5.4), (-5.5, 0, 8.6)], TINT); R2 = M('#6b3f30', .9)
    for s2 in (-1, 1): q = [(-6, s2 * 4.9, 4.9), (6, s2 * 4.9, 4.9), (6, 0, 8.8), (-6, 0, 8.8)]; b.face(q if s2 < 0 else q[::-1], R2); b.face([(p[0], p[1], p[2] - .15) for p in (q[::-1] if s2 < 0 else q)], W)
    b.box(2.5, 1.2, 7, .9, .9, 2.6, M('#8a4a38', .9)); windows(b, np.random.default_rng(3), 11, 8.4, .4, 2, 2.6, 2.7, None, W, .5, GLASS2, .42, .55); b.box(-1.2, -4.25, 0, 1.1, .1, 2.2, WOOD)
@piece
def aerogenerador(b):
    b.cyl((0, 0, 0), (0, 0, 78), 2.1, W, 1.2, 12, cap=False); b.box(0, .8, 77, 3, 8, 3.2, W); b.cyl((0, -3.2, 78.6), (0, -5.4, 78.6), 1.5, W, .5, 10)
    for i in range(3): a = i * 2.094 + .5; d = np.array([math.cos(a), 0, math.sin(a)]); s2 = np.array([-d[2], 0, d[0]]); o = np.array([0, -4.2, 78.6]); q = [o + d * 1 - s2 * .5, o + d * 1 + s2 * .9, o + d * 12 + s2 * 1.6, o + d * 42 + s2 * .1, o + d * 42 - s2 * .1, o + d * 12 - s2 * .8]; b.face(q, W); b.face([p + [0, .35, 0] for p in q][::-1], W)
@piece
def noria(b):  # noria Ø 68 m con cabinas e iluminación nocturna
    R, cz, n = 34, 39, 24 if not b.lod else 12
    for y in (-1.6, 1.6):
        for i in range(n * 2): a0, a1 = i / n / 2 * 6.2832, (i + 1) / n / 2 * 6.2832; b.beam((math.cos(a0) * R, y, cz + math.sin(a0) * R), (math.cos(a1) * R, y, cz + math.sin(a1) * R), .7, W); 
        for i in range(n): a = i / n * 6.2832; b.beam((0, y * .8, cz), (math.cos(a) * R, y, cz + math.sin(a) * R), .22, W)
        for s2 in (-1, 1): b.beam((0, y * 2.4, cz), (s2 * 13, y * 4.4, 0), 1.3, W)
    b.cyl((0, -4.4, cz), (0, 4.4, cz), 1.7, TINT, n=12)
    for i in range(n): a = i / n * 6.2832; c = (math.cos(a) * (R + 1.6), 0, cz + math.sin(a) * (R + 1.6)); b.cyl((c[0], -1.3, c[2]), (c[0], 1.3, c[2]), 1.25, TINT, n=8); b.cyl((c[0], -1.36, c[2]), (c[0], -1.34, c[2]), .9, WINC, n=8)
    for i in range(n * 2): a = i / n / 2 * 6.2832; p = np.array([math.cos(a) * R, -1.95, cz + math.sin(a) * R]); b.box(p[0], p[1], p[2] - .3, .6, .1, .6, M('#ffffff', .4, 0, 5, True, True), skip='b')
@piece
def hotel(b):  # hotel junto al puerto: dos bloques curvos bajo una piel ondulada con luz nocturna
    nx = 26 if not b.lod else 12; L = 120
    for s2 in (-1, 1): b.box(s2 * 31, 0, 0, 56, 18, 26, W, div=6); [b.box(s2 * 31, 0, 3 + f * 3.8, 56.4, 18.4, 2.2, GLASS, skip='td') for f in range(6)]; [b.box(s2 * 31 - 24 + i * 8, -9.25, 3.3 + ((i * 7) % 6) * 3.8, 5, .1, 1.5, WINN, skip='b') for i in range(7)]
    b.box(0, 0, 9, 10, 9, 7, GLASS2); b.box(0, 0, 8.6, 12, 10, .5, STEEL); b.box(0, 0, 16, 12, 10, .5, STEEL); ny = 7
    def sh(i, j): x = -L / 2 + L * i / nx; t = j / ny; h = 28 + 7 * math.sin(x * .07) + 3 * math.sin(x * .15 + 1); y = -15 + 30 * t; return np.array([x, y, 5 + (h - 5) * math.sin(math.pi * (.08 + .84 * t)) ** .55])
    for i in range(nx):
        for j in range(ny):
            q = [sh(i, j), sh(i + 1, j), sh(i + 1, j + 1), sh(i, j + 1)]; c = sum(q) / 4; f = [c + (p - c) * .86 for p in q]; m = M('#cfe0ea', .15, .4, .9, True, True) if (i + j) % 2 else M('#b9c9d3', .15, .5, .5, True, True); b.face(f, m); b.face([p - [0, 0, .12] for p in f][::-1], m)
            if not b.lod: b.beam(q[0], q[1], .22, STEEL); b.beam(q[0], q[3], .22, STEEL)

# ============================================================ horneado de oclusión y exportación
def bake(b, name):
    F = b.F; V = [p for f in F for p in f[0]]; idx = []; k = 0
    for f in F: idx.append(list(range(k, k + len(f[0])))); k += len(f[0])
    bvh = BVHTree.FromPolygons([Vector(v) for v in V], idx); rng = np.random.default_rng(1); size = np.ptp(np.array(V), axis=0).max(); maxd = min(14., max(1.2, size * .35)); nr = 14 if size > 30 else 22
    u1 = (np.arange(nr) + .5) / nr; ph = np.arange(nr) * 2.39996; r = np.sqrt(u1); hemi = np.stack([r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - u1)], 1); cols = []; uv = []; N = []
    for (P0, Nn, m, n) in F:
        t = np.cross(n, [0, 0, 1] if abs(n[2]) < .9 else [1, 0, 0]); t /= np.linalg.norm(t); bt = np.cross(n, t); D = hemi @ np.stack([t, bt, n]); c = sum(P0) / len(P0)
        for p, nn in zip(P0, Nn):
            if m.e >= 1: ao = 1.
            else:
                o = p * .88 + c * .12 + n * .025; occ = 0.
                for d in D:
                    hit = bvh.ray_cast(Vector(o), Vector(d), maxd)
                    if hit[0] is not None: occ += 1 - (hit[3] / maxd) ** 1.0 * .6
                    elif d[2] < 0 and -o[2] / d[2] < maxd: occ += .35 * (1 - (-o[2] / d[2]) / maxd)
                ao = max(0, 1 - occ / nr); ao = .3 + .7 * ao ** .85
            cols.append(m.c * ao); uv.append(m.uv); N.append(nn)
    return V, idx, cols, uv, N
t4 = bpy.data.images.new('t4', 4, 4); t4.pixels.foreach_set(np.random.default_rng(1).random(64).astype(np.float32)); t4.pack()
def gmat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = t4; nt.links.new(ti.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color']); return m
MK, MG = gmat('kit'), gmat('gente')
def tomesh(name, V, idx, cols, uv, N, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([list(map(float, v)) for v in V], [], idx); l = me.uv_layers.new(name='UVMap'); li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li); l.data.foreach_set('uv', np.asarray(uv, np.float32)[li].ravel())
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.c_[np.asarray(cols), np.ones(len(cols))].astype(np.float32).ravel()); me.materials.append(mat); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.normals_split_custom_set_from_vertices(np.asarray(N, float).tolist())
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); return o
def gente(b):  # tiras de público → malla con alfa. Atlas: 8 tiras (v), 12 m de ancho
    V, I, C, U, N = [], [], [], [], []
    for (x0, x1, y, z, h, k, fl) in b.g:
        v0 = (k % 8) / 8; du = (x1 - x0) / 12; u0 = ((k * 37) % 16) / 16; b0 = len(V)
        for (x, zz, u, v) in ((x0, 0, u0, .003), (x1, 0, u0 + du, .003), (x1, h, u0 + du, .122), (x0, h, u0, .122)): V.append((x, y, z + zz)); U.append((u, v0 + v)); C.append((1, 1, 1)); N.append((0, -.8, .6))
        I.append([b0, b0 + 1, b0 + 2, b0 + 3])
    return V, I, C, U, N
only = [a for a in ARGS if not a.startswith('-')]
objs = []
if not only or only != ['gente']:
    import time; tot = [0, 0]
    for name, f in P.items():
        if only and name not in only: continue
        for lod in (0, 1):
            t0 = time.time(); b = B(lod); f(b); nm = name + ('_l1' if lod else ''); r = bake(b, nm); o = tomesh(nm, *r, MK); objs.append(o); tr = sum(len(i) - 2 for i in r[1]); tot[lod] += tr
            if b.g: objs.append(tomesh(nm + '__gente', *gente(b), MG))
            print('PIEZA %-18s %6d tri  %.1fs' % (nm, tr, time.time() - t0), flush=True)
    print('TOTAL', tot)
if '--preview' in ARGS:  # comprobación visual
    pm = bpy.data.materials.new('pv'); pm.use_nodes = True; nt = pm.node_tree; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; bs = nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = .6; nt.links.new(vc.outputs[0], bs.inputs['Base Color'])
    S.render.engine = 'CYCLES'; S.cycles.samples = 14; S.cycles.use_denoising = False; S.render.threads_mode = 'FIXED'; S.render.threads = 2; w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .68, .85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    su = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); su.data.energy = 3.2; su.rotation_euler = (.75, .15, -.5); S.collection.objects.link(su); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; S.render.resolution_x, S.render.resolution_y = 420, 300; S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = -.2
    for o in objs: o.hide_render = True
    for o in objs:
        if '_l1' in o.name or '__' in o.name: continue
        o.data.materials[0] = pm; o.hide_render = False; vs = np.array([v.co[:] for v in o.data.vertices]); c = (vs.max(0) + vs.min(0)) / 2; R = np.linalg.norm(np.ptp(vs, axis=0)) / 2; d = Vector((-.55, -1, .42)).normalized(); cam.location = Vector(c) + d * R * 3.0; cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); cam.data.lens = 48; cam.data.clip_end = 2000; S.render.filepath = f'{TMP}/pv_{o.name}.png'; bpy.ops.render.render(write_still=True); o.hide_render = True; o.data.materials[0] = MK
if not only:
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, 'out', 'world_kit.glb'), use_selection=True, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True)
