# FORMULA ULTIMATE — Garaje del menú (diseño propio): box claro de equipo, suelo epoxi pulido y cajas de luz grandes.
# Modela el box completo (techo de luz, paredes, puestos de trabajo, racks, pit lane iluminado) y HORNEA la luz con Cycles:
#   · arquitectura y suelo → mapas de luz (assets/menu_garage_lm.webp, menu_garage_floor_lm.webp; UV1)
#   · muebles y utillaje   → luz por vértice (COLOR_0)
# Codificación en ambos casos: sqrt(irradiancia/π / 4). La decodifica js/menuSet.js.
# Coordenadas del juego en todo el script: x (izquierda del coche), y arriba, z hacia el morro/puerta del box.
#   tools/blender/build.sh menu_garage.py            (final)
#   tools/blender/build.sh menu_garage.py fast       (prueba rápida)
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'out')
FAST = 'fast' in sys.argv; PREVIEW = 'preview' in sys.argv; NOBAKE = 'nobake' in sys.argv
os.makedirs(OUT, exist_ok=True)
random.seed(26)
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
G = lambda x, y, z: (x, -z, y)          # juego → Blender

# ---------------------------------------------------------------- materiales
MAT = {}
def mat(name, col, rough=.5, metal=0., emit=0., ecol=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    hexl = lambda c: tuple((v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)))
    b.inputs['Base Color'].default_value = (*hexl(col), 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*hexl(ecol or col), 1); b.inputs['Emission Strength'].default_value = emit
    MAT[name] = m; return m
mat('floor', '#b9bdc1', .2); mat('wall', '#a9aeb4', .7); mat('panel', '#d3d6d9', .42, .05); mat('panel_lt', '#e6e8ea', .4, .03); mat('ceil', '#5d6168', .85)
mat('steel', '#7d848c', .34, .85); mat('dark', '#1d2024', .5, .35); mat('chrome', '#c9ced4', .16, 1.); mat('rubber', '#141518', .82); mat('accent', '#E10A1E', .38, .05)
mat('white', '#e8e8e4', .5); mat('wood', '#5b3f2c', .45); mat('paper', '#efece4', .8); mat('red', '#c20c1c', .4); mat('yellow', '#d8a916', .45); mat('blue', '#3d5f80', .5)
mat('asphalt', '#2b2d30', .8); mat('concrete', '#8b8d8e', .85); mat('line', '#dcdcd6', .6); mat('case', '#24272c', .42, .2)
mat('led', '#fff6ea', .5, 0, 25); mat('ledstrip', '#fff2e0', .5, 0, 11); mat('flood', '#dfeaff', .5, 0, 60); mat('lampw', '#ffc98a', .5, 0, 40)
mat('dots', '#ffe2b8', .5); mat('soft', '#fffaf2', .5, 0, 5.5); mat('graph', '#2b2f35', .38, .15); mat('blanket', '#22252a', .9)
SCREENS = ['screen_main', 'screen_cal', 'screen_eng0', 'screen_eng1', 'screen_eng2'] + [f'screen_t{i}' for i in range(6)]
for s in SCREENS: mat(s, '#0b0d10', .3)   # sin emisión en el horneado: solo añadirían grano

# ---------------------------------------------------------------- acumulador de geometría
class Buf:
    def __init__(s): s.v = []; s.f = []; s.uv = []; s.sm = []
BUFS = {}
def add(group, m, verts, faces, smooth=False, uvs=None):
    b = BUFS.setdefault((group, m), Buf()); o = len(b.v)
    b.v += [G(*p) for p in verts]
    for k, f in enumerate(faces):
        b.f.append([o + i for i in f]); b.sm.append(smooth)
        b.uv.append(uvs[k] if uvs else [(0, 0)] * len(f))

def box(g, m, x, y, z, sx, sy, sz, bev=.008, ry=0., rx=0., rz=0.):
    """caja centrada con bisel de un segmento (se lee como arista mecanizada)"""
    hx, hy, hz = sx / 2, sy / 2, sz / 2; b = min(bev, hx * .45, hy * .45, hz * .45)
    vs = []; idx = {}
    for i, X in enumerate((-1, 1)):
        for j, Y in enumerate((-1, 1)):
            for k, Z in enumerate((-1, 1)):
                for ax in range(3):
                    p = [X * hx, Y * hy, Z * hz]
                    for a in range(3):
                        if a != ax: p[a] -= (X, Y, Z)[a] * b
                    idx[(i, j, k, ax)] = len(vs); vs.append(Vector(p))
    fs = []
    for ax in range(3):       # caras
        a, c = [q for q in range(3) if q != ax]
        for s in (0, 1):
            q = []
            for (u, w) in ((0, 0), (1, 0), (1, 1), (0, 1)):
                t = [0, 0, 0]; t[ax] = s; t[a] = u; t[c] = w; q.append(idx[(*t, ax)])
            nu = nw = 1
            if g == 'prop':      # caras grandes en rejilla: la luz por vértice conserva degradados y sombras
                nu = min(10, max(1, round((sx, sy, sz)[a] / .22))); nw = min(10, max(1, round((sx, sy, sz)[c] / .22)))
                if min((sx, sy, sz)[a], (sx, sy, sz)[c]) < .05: nu = nw = 1
            if nu * nw == 1: fs.append(q); continue
            o0 = len(vs); P0, P1, P2, P3 = (vs[i] for i in q)
            for i in range(nu + 1):
                for j in range(nw + 1): f, h = i / nu, j / nw; vs.append(P0 * (1 - f) * (1 - h) + P1 * f * (1 - h) + P2 * f * h + P3 * (1 - f) * h)
            fs += [[o0 + i * (nw + 1) + j, o0 + (i + 1) * (nw + 1) + j, o0 + (i + 1) * (nw + 1) + j + 1, o0 + i * (nw + 1) + j + 1] for i in range(nu) for j in range(nw)]
    if b > 0:
        for ax in range(3):   # aristas
            a, c = [q for q in range(3) if q != ax]
            for u in (0, 1):
                for w in (0, 1):
                    t0 = [0, 0, 0]; t0[a] = u; t0[c] = w; t1 = list(t0); t1[ax] = 1
                    fs.append([idx[(*t0, a)], idx[(*t1, a)], idx[(*t1, c)], idx[(*t0, c)]])
        for i in (0, 1):
            for j in (0, 1):
                for k in (0, 1): fs.append([idx[(i, j, k, 0)], idx[(i, j, k, 1)], idx[(i, j, k, 2)]])
    M = Matrix.Rotation(ry, 3, 'Y') @ Matrix.Rotation(rx, 3, 'X') @ Matrix.Rotation(rz, 3, 'Z')
    add(g, m, [M @ v + Vector((x, y, z)) for v in vs], fs)

def frame_of(d):
    d = Vector(d).normalized(); u = Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0)); s = d.cross(u).normalized(); return d, s, s.cross(d)
def tube(g, m, pts, r, seg=10, cap=True, closed=False):
    pts = [Vector(p) for p in pts]; n = len(pts); vs = []; fs = []; s0 = None
    for i, p in enumerate(pts):
        d = pts[(i + 1) % n] - pts[i - 1] if closed else pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        d.normalize()
        if s0 is None: _, s0, _ = frame_of(d)
        s0 = (s0 - d * s0.dot(d)).normalized(); t = d.cross(s0)
        rr = r[i] if isinstance(r, (list, tuple)) else r
        for k in range(seg): a = 2 * math.pi * k / seg; vs.append(p + s0 * math.cos(a) * rr + t * math.sin(a) * rr)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(seg): q = (k + 1) % seg; fs.append([i * seg + k, i * seg + q, j * seg + q, j * seg + k])
    if cap and not closed: fs += [list(range(seg))[::-1], [(n - 1) * seg + k for k in range(seg)]]
    add(g, m, vs, fs, True)
def cyl(g, m, p0, p1, r, seg=20): tube(g, m, [p0, p1], r, seg)
def lathe(g, m, c, prof, axis=(0, 1, 0), seg=36, close=False):
    """perfil [(radio, altura)] alrededor de un eje"""
    d, s, t = frame_of(axis); c = Vector(c); vs = []; fs = []; n = len(prof)
    for (r, h) in prof:
        for k in range(seg): a = 2 * math.pi * k / seg; vs.append(c + d * h + s * math.cos(a) * r + t * math.sin(a) * r)
    for i in range(n if close else n - 1):
        j = (i + 1) % n
        for k in range(seg): q = (k + 1) % seg; fs.append([i * seg + k, i * seg + q, j * seg + q, j * seg + k])
    add(g, m, vs, fs, True)
def quad(g, m, a, b, c, d): add(g, m, [a, b, c, d], [[0, 1, 2, 3]], False, [[(0, 0), (1, 0), (1, 1), (0, 1)]])   # abajo-izq, abajo-der, arriba-der, arriba-izq
def helix(p0, p1, r, turns, n=160):
    p0, p1 = Vector(p0), Vector(p1); d, s, t = frame_of(p1 - p0); L = (p1 - p0).length
    return [p0 + d * (L * i / n) + s * math.cos(turns * 2 * math.pi * i / n) * r + t * math.sin(turns * 2 * math.pi * i / n) * r for i in range(n + 1)]

A, P = 'arch', 'prop'
W, ZB, ZF, H = 9., -8., 9., 4.7          # medio ancho, pared del fondo, puerta, altura
# ================================================================ ARQUITECTURA
add('floor', 'floor', [(-W, 0, ZF), (W, 0, ZF), (W, 0, ZB), (-W, 0, ZB)], [[0, 1, 2, 3]], False, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
quad(A, 'ceil', (-W, H, ZB), (W, H, ZB), (W, H, ZF), (-W, H, ZF))
# muros: zócalo oscuro + paneles modulados con junta, línea de equipo y remate técnico superior
def wall_run(axis, pos, a0, a1, inward):
    n = round((a1 - a0) / 1.5); w = (a1 - a0) / n
    for i in range(n):
        c = a0 + (i + .5) * w
        for (y, h, m) in ((.16, .28, 'dark'), (1.02, 1.36, 'panel'), (2.42, 1.36, 'panel' if i % 3 else 'wall'), (3.42, .56, 'wall')):
            t = .06 if m != 'dark' else .1
            if axis == 'x': box(A, m, c, y, pos + inward * t / 2, w - .018, h, t, .012)
            else: box(A, m, pos + inward * t / 2, y, c, t, h, w - .018, .012)
    L = a1 - a0; mid = (a0 + a1) / 2
    for y, t, m, d in ((1.72, .035, 'accent', .075), (3.78, .1, 'steel', .1), (4.25, .8, 'wall', .02)):
        if axis == 'x': box(A, m, mid, y, pos + inward * d / 2, L, t, d, .004)
        else: box(A, m, pos + inward * d / 2, y, mid, d, t, L, .004)
wall_run('x', ZB, -W, W, 1); wall_run('z', -W, ZB, ZF, 1); wall_run('z', W, ZB, ZF, -1)
# frente con la puerta abierta (x ±5,2 · 3,7 m) y persiana recogida
for sx in (-1, 1): box(A, 'panel', sx * 7.1, H / 2, ZF, 3.8, H, .3, .02); box(A, 'steel', sx * 5.24, 1.85, ZF - .02, .16, 3.7, .42, .02)
box(A, 'panel', 0, 4.25, ZF, 10.6, .95, .3, .02); lathe(A, 'steel', (-5.1, 3.98, ZF - .32), [(0.001, 0), (.24, 0), (.24, 10.2), (0.001, 10.2)], (1, 0, 0), 28)
box(A, 'accent', 0, 3.74, ZF - .17, 10.4, .05, .05, .004)
for sx in (-1, 1): box(A, 'ledstrip', sx * 5.13, 1.85, ZF - .2, .02, 3.5, .03, 0)
# pilares y vigas
for z in (-7.7, -2.6, 2.6, 8.3):
    for sx in (-1, 1): box(A, 'steel', sx * 8.78, H / 2, z, .2, H, .28, .02)
    for sx in (-1, 1): box(A, 'ledstrip', sx * 8.672, 2.2, z, .016, 2.9, .035, 0)      # barra de luz vertical en cada pilar
    box(A, 'dark', 0, 4.5, z, 17.6, .26, .16, .015); box(A, 'dark', 0, 4.36, z, 17.6, .025, .3, .004)
# techo de luz: 3×3 marcos rectangulares suspendidos (firma del box) con perfil de aluminio y tensores
FY = 3.98
for iz, zc in enumerate((-5.0, 0., 5.0)):
    for xc in (-5.4, 0., 5.4):
        a, b = 2.2, 1.7
        for (x, z, sx, sz) in ((xc, zc - b, 2 * a, .11), (xc, zc + b, 2 * a, .11), (xc - a, zc, .11, 2 * b - .11), (xc + a, zc, .11, 2 * b - .11)):
            box(A, 'dark', x, FY + .045, z, sx + .03, .09, sz + .03, .006); box(A, 'led', x, FY - .006, z, sx - .01, .014, sz, 0)
        for sx in (-1, 1):
            for sz in (-1, 1): cyl(A, 'steel', (xc + sx * a, FY + .09, zc + sz * b), (xc + sx * a, H, zc + sz * b), .008, 5)
# cajas de luz largas: cinco difusores continuos sobre el coche y los laterales (marco de aluminio negro)
for (x, w, z0, z1) in ((-1.55, .62, -4.6, 5.6), (1.55, .62, -4.6, 5.6), (0, .3, -4.6, 5.6), (-5.4, .8, -6.6, 6.6), (5.4, .8, -6.6, 6.6)):
    box(A, 'dark', x, FY - .16, (z0 + z1) / 2, w + .09, .12, z1 - z0 + .09, .012); box(A, 'soft', x, FY - .224, (z0 + z1) / 2, w, .012, z1 - z0, 0)
    for z in np.linspace(z0 + .5, z1 - .5, 4): cyl(A, 'steel', (x, FY - .1, z), (x, H, z), .01, 6)
# bandejas de cables y conductos de aire
for x in (-3.4, 3.4):
    box(A, 'steel', x, 4.3, .4, .34, .02, 16.2, .004); box(A, 'steel', x - .17, 4.34, .4, .015, .1, 16.2, .003); box(A, 'steel', x + .17, 4.34, .4, .015, .1, 16.2, .003)
    for k in range(5): tube(A, 'dark' if k % 2 else 'red', [(x - .11 + k * .055, 4.33 + .012 * math.sin(z * 1.7 + k), z) for z in np.linspace(-7.6, 8.4, 26)], .018, 6)
for x in (-7.6, 7.6):
    lathe(A, 'panel_lt', (x, 4.32, -7.9), [(.2, 0), (.2, 16.6)], (0, 0, 1), 24)
    for z in np.arange(-6.6, 8.5, 2.2): lathe(A, 'steel', (x, 4.32, z), [(.2, 0), (.216, .005), (.216, .055), (.2, .06)], (0, 0, 1), 24)
# marcado del suelo: caja del coche y línea de box
def line(x0, z0, x1, z1, w, m='line'):
    if abs(x1 - x0) > abs(z1 - z0): add('floor', m, [(x0, .003, z0 + w / 2), (x1, .003, z0 + w / 2), (x1, .003, z0 - w / 2), (x0, .003, z0 - w / 2)], [[0, 1, 2, 3]])
    else: add('floor', m, [(x0 - w / 2, .003, z1), (x0 + w / 2, .003, z1), (x0 + w / 2, .003, z0), (x0 - w / 2, .003, z0)], [[0, 1, 2, 3]])
for sx in (-1, 1): line(sx * 1.75, -3.5, sx * 1.75, 3.5, .06)
line(-1.75, 3.5, 1.75, 3.5, .06); line(-1.75, -3.5, 1.75, -3.5, .06); line(-W, 7.7, W, 7.7, .1, 'accent')
# ================================================================ PIT LANE (noche, focos)
E_ = 'ext'
add(E_, 'asphalt', [(-34 + i * 4, -.02, z) for z in range(9, 47, 4) for i in range(18)], [[r * 18 + i, r * 18 + i + 1, (r - 1) * 18 + i + 1, (r - 1) * 18 + i] for r in range(1, 10) for i in range(17)])
for z in (12.6, 17.6): add(E_, 'line', [(-34, -.012, z + .08), (34, -.012, z + .08), (34, -.012, z - .08), (-34, -.012, z - .08)], [[0, 1, 2, 3]])
for i in range(-5, 6): add(E_, 'line', [(i * 3.4 - .05, -.012, 12.5), (i * 3.4 + .05, -.012, 12.5), (i * 3.4 + .05, -.012, 9.6), (i * 3.4 - .05, -.012, 9.6)], [[0, 1, 2, 3]])
for i in range(-11, 12): box(E_, 'concrete', i * 3, .5, 20.4, 2.96, 1.05, .32, .04); box(E_, 'accent' if i % 2 else 'white', i * 3, 1.06, 20.4, 2.96, .08, .34, .01)
for i in range(-17, 18): cyl(E_, 'steel', (i * 2, 1, 20.5), (i * 2, 3.3, 20.5), .035, 6)
for y in np.arange(1.3, 3.4, .25): cyl(E_, 'steel', (-34, y, 20.5), (34, y, 20.5), .008, 4)
for x in (-7.5, 7.5):   # puestos de muro con cubierta y pantallas
    box(E_, 'dark', x, 2.35, 19.5, 4.4, .08, 1.5, .03); box(E_, 'panel_lt', x, 1.02, 19.5, 4.1, .06, .6, .01); box(E_, 'accent', x, 2.42, 18.76, 4.4, .1, .04, .004)
    for sx in (-2, 2): cyl(E_, 'steel', (x + sx, 0, 19.9), (x + sx, 2.35, 19.9), .04, 8)
    for k in range(4): box(E_, 'dark', x - 1.5 + k, 1.45, 19.6, .85, .5, .05, .01); quad(E_, 'dots', (x - 1.1 + k, 1.23, 19.57), (x - 1.9 + k, 1.23, 19.57), (x - 1.9 + k, 1.67, 19.57), (x - 1.1 + k, 1.67, 19.57))
for x in (-24, -8, 8, 24):   # torres de focos
    cyl(E_, 'steel', (x, 0, 30), (x, 15, 30), .16, 8); box(E_, 'dark', x, 15.4, 30, 3.4, 1.5, .3, .03)
    for i in range(4):
        for j in range(2): quad(E_, 'flood', (x + 1.45 - i * .84, 14.85 + j * .65, 29.83), (x + .85 - i * .84, 14.85 + j * .65, 29.83), (x + .85 - i * .84, 15.3 + j * .65, 29.83), (x + 1.45 - i * .84, 15.3 + j * .65, 29.83))
for t in range(9): box(E_, 'dark', 0, 1.6 + t * .8, 37 + t * 1.1, 64, .8, 1.1, .02)   # tribuna en penumbra
for k in range(150):
    x, t = random.uniform(-31, 31), random.randrange(9); y, z = 2.05 + t * .8, 36.42 + t * 1.1
    quad(E_, 'dots', (x + .05, y, z), (x - .05, y, z), (x - .05, y + .07, z), (x + .05, y + .07, z))

# ================================================================ MOBILIARIO
def screen(name, x, y, z, w, h, ry, tilt=0., frame=.03, depth=.05):
    """monitor: carcasa + plano de imagen (UV 0..1) que mira a +z local girado ry"""
    M = Matrix.Rotation(ry, 3, 'Y') @ Matrix.Rotation(tilt, 3, 'X'); c = Vector((x, y, z))
    box(P, 'dark', *(c - M @ Vector((0, 0, depth / 2 + .004))), w + frame * 2, h + frame * 2, depth, .01, ry, tilt)
    quad('scr', name, *[c + M @ Vector(v) for v in ((-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0))])
screen('screen_main', 0, 2.42, ZB + .3, 6.3, 2.25, 0, 0, .05, .12)      # videowall
for sx in (-1, 1): box(P, 'steel', sx * 2.4, 3.9, ZB + .18, .08, .7, .1, .01)
def cabinet(x, z, ry, w=1.5, h=.94, d=.62, cols=2, col='panel_lt'):
    M = Matrix.Rotation(ry, 3, 'Y'); T = lambda a, b, c: tuple(Vector((x, 0, z)) + M @ Vector((a, b, c)))
    box(P, col, *T(0, h / 2 + .06, 0), w, h - .1, d, .012, ry); box(P, 'graph', *T(0, h + .03, 0), w + .04, .045, d + .04, .01, ry); box(P, 'dark', *T(0, .05, 0), w - .1, .1, d - .08, .01, ry)
    cw = (w - .08) / cols
    for c in range(cols):
        y = .16
        for hh in ([.22, .18, .14, .11, .11] if c % 2 == 0 else [.3, .26, .2]):
            if y + hh > h - .01: break
            box(P, 'panel', *T(-w / 2 + .04 + cw * (c + .5), y + hh / 2, d / 2 + .006), cw - .016, hh - .014, .02, .005, ry); box(P, 'graph', *T(-w / 2 + .04 + cw * (c + .5), y + hh - .035, d / 2 + .026), cw * .7, .014, .022, .004, ry); y += hh
    box(P, 'accent', *T(0, h - .02, d / 2 + .012), w - .06, .02, .02, .003, ry)
for z in (4.4, 5.95, 7.5): cabinet(-8.5, z, math.pi / 2)
for x in (-8.0, -6.45): cabinet(x, ZB + .5, 0)
# pared de herramientas: panel, llaves graduadas, destornilladores, vasos y pistolas de rueda con manguera espiral
def toolwall(ry, T0, w, h):
    M = Matrix.Rotation(ry, 3, 'Y'); T = lambda a, b, c: tuple(T0 + M @ Vector((a, b, c)))
    box(P, 'panel_lt', *T(0, 0, 0), w, h, .03, .006, ry); box(P, 'steel', *T(0, h / 2 + .015, .02), w + .04, .03, .07, .004, ry)
    nz, nx = M @ Vector((0, 0, 1)), M @ Vector((1, 0, 0))
    for i in range(12):
        x = -w / 2 + .14 + i * .085; L = .15 + i * .017; y = h / 2 - .1 - L / 2
        box(P, 'chrome', *T(x, y, .03), .016 + i * .0006, L, .008, .002, ry)
        lathe(P, 'chrome', T(x, y - L / 2, .024), [(.011 + i * .0008, 0), (.02 + i * .0012, 0), (.02 + i * .0012, .012), (.011 + i * .0008, .012)], nz, 12, True)
        for s in (-1, 1): box(P, 'chrome', *T(x + s * (.011 + i * .0008), y + L / 2 + .012, .03), .011, .036, .01, .002, ry, 0, s * -.25)
    for i in range(7):
        x = -w / 2 + .16 + i * .075; cyl(P, 'chrome', T(x, -.02, .04), T(x, -.17, .04), .004, 6); tube(P, 'red' if i % 2 else 'yellow', [T(x, .1, .04), T(x, .08, .04), T(x, .0, .04), T(x, -.02, .04)], [.009, .015, .014, .008], 8)
    for i in range(16): cyl(P, 'chrome', T(-w / 2 + .14 + i * .046, -h / 2 + .1, .015), T(-w / 2 + .14 + i * .046, -h / 2 + .1, .05), .012 + .0006 * i, 8)
    for k in range(2):
        x = w / 2 - .2 - k * .3
        lathe(P, 'dark', T(x - .13, .16, .1), [(.001, 0), (.05, .0), (.058, .03), (.058, .17), (.04, .2), (.026, .205), (.026, .27), (.001, .27)], nx, 18)
        lathe(P, 'accent', T(x - .06, .16, .1), [(.06, 0), (.06, .025)], nx, 18); box(P, 'dark', *T(x - .05, .05, .1), .045, .17, .05, .012, ry, 0, .16)
        tube(P, 'yellow', helix(T(x - .07, -.03, .1), T(x - .1, -h / 2 + .02, .1), .03, 9, 110), .006, 5)
toolwall(math.pi / 2, Vector((-8.86, 1.72, 6.7)), 3.0, .95)
toolwall(0, Vector((-7.2, 1.72, ZB + .13)), 2.9, .95)
# neumáticos: banda, flanco con marca de compuesto y llanta
def tyre(c, axis, m_ring='red', R=.36, w=.34):
    lathe(P, 'rubber', c, [(.235, -w / 2 + .015), (.25, -w / 2), (R - .045, -w / 2 - .006), (R - .012, -w / 2 + .03), (R, -w / 2 + .07), (R, w / 2 - .07), (R - .012, w / 2 - .03), (R - .045, w / 2 + .006), (.25, w / 2), (.235, w / 2 - .015)], axis, 30, True)
    for s in (-1, 1): lathe(P, m_ring, c, [(.283, s * (w / 2 + .007)), (.304, s * (w / 2 + .0085)), (.304, s * (w / 2)), (.283, s * (w / 2))], axis, 30, True)
    lathe(P, 'dark', c, [(.236, -w / 2 + .03), (.21, -w / 2 + .05), (.2, w / 2 - .06), (.236, w / 2 - .03)], axis, 24)
    d, s0, t0 = frame_of(axis); cc = Vector(c)
    for k in range(9): a = 2 * math.pi * k / 9; e = s0 * math.cos(a) + t0 * math.sin(a); p = cc + d * (w / 2 - .07); tube(P, 'steel', [p + e * .03, p + e * .13 + d * .012, p + e * .215], [.016, .011, .013], 5)
    lathe(P, 'chrome', cc + d * (w / 2 - .09), [(.001, .05), (.03, .05), (.045, .02), (.045, 0)], axis, 14)
def rack(x, z0, side, cols=4, rings=('red', 'yellow', 'white')):
    zs = [z0 + i * .78 for i in range(cols)]; z1 = zs[-1] + .4; zz = zs[0] - .4
    for zp in (zz, z1):
        for dx in (-.24, .24): cyl(P, 'steel', (x + dx, 0, zp), (x + dx, 2.34, zp), .02, 8)
        for yy in (.1, 2.32): cyl(P, 'steel', (x - .24, yy, zp), (x + .24, yy, zp), .015, 6)
    for r in range(3):
        y = .13 + r * .76
        for dx in (-.15, .15): cyl(P, 'steel', (x + dx, y, zz), (x + dx, y, z1), .016, 8)
        for z in zs: tyre((x, y + .34, z), (side, 0, 0), rings[r])
rack(-8.35, -4.2, 1); rack(8.35, 5.2, -1)
# puesto de tiempos: pórtico con seis monitores en dos filas y consola inclinada
for i in range(6):
    r, c = divmod(i, 3); screen(f'screen_t{i}', -8.42 + (.02 if r else 0), 2.86 - r * .8, 3.22 - c * 1.27, 1.18, .68, math.pi / 2, .16 if r == 0 else 0., .02)
for z in (3.95, -.05): box(P, 'steel', -8.6, 1.75, z, .09, 3.4, .09, .01)
for y in (3.28, 2.46, 1.62): box(P, 'steel', -8.6, y, 1.95, .06, .06, 4.0, .006)
box(P, 'case', -8.2, .84, 1.95, .75, .06, 3.9, .015); box(P, 'accent', -7.82, .84, 1.95, .02, .03, 3.9, .003); box(P, 'case', -8.45, .42, 1.95, .2, .8, 3.7, .01)
for z in (.9, 2.1, 3.2):
    box(P, 'dark', -8.12, .885, z, .17, .02, .46, .006)
    for i in range(12):
        for j in range(4): box(P, 'panel', -8.16 + .035 * j, .899, z - .2 + i * .037, .028, .01, .031, .002)
    lathe(P, 'dark', (-8.1, .872, z + .32), [(.03, 0), (.03, .01), (.02, .028), (.001, .03)], seg=12)
def stool(x, z):
    lathe(P, 'dark', (x, .62, z), [(.001, 0), (.17, 0), (.19, .02), (.185, .05), (.15, .075), (.001, .07)], seg=24); cyl(P, 'chrome', (x, .1, z), (x, .62, z), .028, 12); lathe(P, 'chrome', (x, .3, z), [(.15, 0), (.162, .008), (.15, .016), (.14, .008)], seg=24, close=True)
    for k in range(5): a = k * 2 * math.pi / 5; cx, cz = x + .27 * math.cos(a), z + .27 * math.sin(a); tube(P, 'chrome', [(x, .12, z), (cx, .06, cz)], [.022, .013], 6); lathe(P, 'rubber', (cx, .03, cz - .012), [(.001, 0), (.028, 0), (.028, .024), (.001, .024)], (0, 0, 1), 10)
stool(-7.35, 1.2); stool(-7.3, 2.75)
# estación de ingeniería (pared derecha): mesa, tres pantallas en arco, consola de mandos y auriculares
EZ = -1.4
box(P, 'case', 8.05, .8, EZ, .95, .05, 3.3, .02); box(P, 'accent', 7.57, .8, EZ, .02, .03, 3.3, .003)
for z in (EZ - 1.5, EZ + 1.5): box(P, 'steel', 8.1, .39, z, .7, .78, .05, .01)
for i, (dz, a) in enumerate(((1.09, .34), (0, 0), (-1.09, -.34))):
    k = abs(a); screen(f'screen_eng{i}', 8.42 - k * .55, 1.3, EZ + dz, .98, .56, -math.pi / 2 + a, 0, .015); box(P, 'steel', 8.5 - k * .5, .95, EZ + dz, .05, .3, .05, .006); box(P, 'steel', 8.45 - k * .5, .832, EZ + dz, .22, .015, .3, .005)
box(P, 'dark', 7.86, .838, EZ, .2, .024, .52, .008)
for i in range(13):
    for j in range(4): box(P, 'panel', 7.80 + .036 * j, .854, EZ - .22 + i * .037, .029, .01, .031, .002)
lathe(P, 'dark', (7.84, .826, EZ - .42), [(.034, 0), (.034, .01), (.022, .03), (.001, .034)], seg=14)
box(P, 'dark', 7.95, .85, EZ + .85, .3, .05, .42, .012)
for i in range(4):
    for j in range(3): lathe(P, 'accent' if (i + j) % 5 == 0 else 'panel_lt', (7.86 + j * .08, .874, EZ + .7 + i * .1), [(.018, 0), (.015, .02), (.001, .02)], seg=10)
def headset(x, y, z, ry=0.):
    M = Matrix.Rotation(ry, 3, 'Y'); T = lambda a, b, c: tuple(Vector((x, y, z)) + M @ Vector((a, b, c)))
    tube(P, 'dark', [T(.085 * math.cos(a), .09 + .1 * math.sin(a), 0) for a in np.linspace(0, math.pi, 16)], .009, 7)
    for s in (-1, 1): ax = M @ Vector((s, 0, 0)); lathe(P, 'rubber', T(s * .05, .07, 0), [(.001, 0), (.038, 0), (.046, .012), (.046, .03), (.036, .045), (.001, .048)], ax, 18); lathe(P, 'accent', T(s * .099, .07, 0), [(.024, 0), (.024, .002), (.001, .003)], ax, 14)
    tube(P, 'dark', [T(.09, .05, 0), T(.1, .02, .05), T(.06, .01, .1)], .004, 5)
headset(7.9, .83, EZ - .95, .6); stool(7.05, EZ + .1)
# mesa de circuito: plinto con aro de luz (el relieve del trazado se genera en el juego)
lathe(P, 'case', (5.9, 0, 3.0), [(.62, 0), (.66, .03), (.5, .12), (.46, .5), (.62, .74), (1.12, .84), (1.16, .87), (1.16, .905), (1.13, .92)], seg=64)
lathe(P, 'dark', (5.9, .92, 3.0), [(r, 0) for r in (1.13, .9, .6, .3, .001)], seg=64)
lathe('scr', 'ledstrip', (5.9, 0, 3.0), [(1.163, .876), (1.163, .892)], seg=64)
# pedestal del trofeo y pantalla de calendario
box(P, 'case', 6.1, .06, -5.7, .92, .12, .92, .02); box(P, 'panel', 6.1, .56, -5.7, .66, .9, .66, .012); box(P, 'case', 6.1, 1.04, -5.7, .76, .07, .76, .012); box(P, 'accent', 6.1, .98, -5.7, .67, .02, .67, .002)
screen('screen_cal', 6.1, 2.35, ZB + .22, 3.2, 1.9, 0, 0, .035, .08)
# escritorio del piloto (Historia): contrato, pluma, flexo cálido, taza, guantes y soporte del casco
DX, DZ = -5.35, -4.15
box(P, 'wood', DX, .765, DZ, 1.9, .05, .92, .012); box(P, 'dark', DX, .72, DZ, 1.7, .05, .74, .01)
for sx in (-1, 1): box(P, 'dark', DX + sx * .84, .36, DZ, .05, .72, .7, .008)
box(P, 'dark', DX + .55, .5, DZ, .46, .42, .62, .01); box(P, 'case', DX - .08, .795, DZ + .06, .5, .012, .36, .004, .12)
add('scr', 'paper', [tuple(Vector((DX - .08, .8035, DZ + .06)) + Matrix.Rotation(.12, 3, 'Y') @ Vector(v)) for v in ((-.108, 0, .153), (.108, 0, .153), (.108, 0, -.153), (-.108, 0, -.153))], [[0, 1, 2, 3]], False, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
tube(P, 'chrome', [(DX + .09, .81, DZ + .2), (DX + .1, .812, DZ + .16), (DX + .15, .812, DZ + .07)], [.002, .0045, .0045], 8)
cyl(P, 'dark', (DX - .78, .79, DZ - .3), (DX - .78, .81, DZ - .3), .085, 24); tube(P, 'dark', [(DX - .78, .8, DZ - .3), (DX - .82, 1.1, DZ - .33), (DX - .66, 1.32, DZ - .22)], .009, 8)
lathe(P, 'dark', (DX - .66, 1.33, DZ - .22), [(.02, .03), (.045, .02), (.085, -.07), (.08, -.07), (.04, .01)], seg=24); lathe('scr', 'lampw', (DX - .66, 1.275, DZ - .22), [(.055, 0), (.001, 0)], seg=20)
lathe(P, 'white', (DX - .5, .79, DZ + .28), [(.001, 0), (.041, 0), (.04, .09), (.036, .09), (.034, .01), (.001, .01)], seg=22); tube(P, 'white', [(DX - .54, .87, DZ + .28), (DX - .57, .86, DZ + .28), (DX - .572, .83, DZ + .28), (DX - .54, .81, DZ + .28)], .005, 6)
lathe(P, 'dark', (DX + .52, .79, DZ - .05), [(.105, 0), (.1, .012), (.05, .04), (.07, .1), (.001, .1)], seg=28)
box(P, 'rubber', DX - .45, .8, DZ + .02, .1, .02, .2, .01, .5); box(P, 'rubber', DX - .36, .806, DZ - .04, .1, .02, .19, .01, .15); stool(DX + .1, DZ + .95)
# gatos, cajas de vuelo, botellas, mangueras y carros
def jack(x, z, s):
    tube(P, 'accent', [(x - .3, .06, z), (x, .06, z), (x + .3, .06, z)], .022, 10)
    for sx in (-1, 1): cyl(P, 'accent', (x + sx * .22, .06, z), (x + sx * .12, .12, z + s * .95), .018, 8); lathe(P, 'rubber', (x + sx * .33, .075, z), [(.001, 0), (.075, 0), (.075, .035), (.001, .035)], (sx, 0, 0), 16)
    cyl(P, 'steel', (x - .14, .13, z - s * .08), (x + .14, .13, z - s * .08), .03, 10); tube(P, 'accent', [(x, .12, z + s * .9), (x, .5, z + s * 1.12), (x, .95, z + s * 1.2)], .018, 8); cyl(P, 'rubber', (x - .2, .97, z + s * 1.2), (x + .2, .97, z + s * 1.2), .02, 10)
jack(2.75, -4.6, -1); jack(-2.8, 5.4, 1)
def case(x, z, w, h, d, ry=0., y=0.):
    M = Matrix.Rotation(ry, 3, 'Y'); T = lambda a, b, c: tuple(Vector((x, y, z)) + M @ Vector((a, b, c)))
    box(P, 'case', *T(0, h / 2, 0), w, h, d, .01, ry)
    for a in (-1, 1):
        for c in (-1, 1): box(P, 'steel', *T(a * w / 2, h / 2, c * d / 2), .035, h + .01, .035, .006, ry)
    for yy in (0.01, h - .01, h * .68):
        for c in (-1, 1): box(P, 'steel', *T(0, yy, c * d / 2), w, .028, .02, .004, ry); box(P, 'steel', *T(c * w / 2, yy, 0), .02, .028, d, .004, ry)
    for a in (-.28, .28): box(P, 'chrome', *T(a * w, h * .68, d / 2 + .014), .07, .09, .012, .004, ry)
case(3.7, -7.2, 1.1, .8, .7); case(3.75, -7.22, .8, .45, .6, .1, .81); case(-3.95, -7.2, 1.0, .95, .66, -.06); case(6.9, 7.6, 1.2, .7, .7, .1); case(-3.0, -7.25, .7, .55, .6, .08)
for i in range(3): lathe(P, 'blue' if i % 2 else 'steel', (-7.0 + i * .28, 0, 8.55), [(.001, 0), (.11, 0), (.115, .03), (.115, 1.15), (.09, 1.27), (.035, 1.33), (.035, 1.4), (.001, 1.4)], seg=22)
for sx in (-1, 1):      # brazos de techo con mangueras espirales
    box(P, 'steel', sx * 2.55, 3.72, -.4, .12, .12, 5.2, .015)
    for z in (-2.7, 1.9): cyl(P, 'steel', (sx * 2.55, 3.72, z), (sx * 2.55, H, z), .025, 8)
    lathe(P, 'accent', (sx * 2.55 - .11, 3.5, -1.9), [(.001, 0), (.19, 0), (.19, .22), (.001, .22)], (1, 0, 0), 26)
    tube(P, 'red' if sx > 0 else 'blue', helix((sx * 2.5, 3.3, -1.9), (sx * 2.5, 1.55, -1.9), .055, 15, 260), .009, 6); lathe(P, 'chrome', (sx * 2.5, 1.45, -1.9), [(.001, 0), (.018, .02), (.016, .1), (.001, .1)], seg=10)
    tube(P, 'dark', [(sx * 2.55, 3.66, 1.6), (sx * 2.45, 2.7, 1.62), (sx * 2.5, 2.25, 1.55), (sx * 2.55, 2.6, 1.45), (sx * 2.56, 3.66, 1.4)], .018, 8)
for k in range(3): tube(P, 'dark', [(7.4 - t * 5.2, .012, -2.6 + .25 * math.sin(t * 5 + k) + k * .05 - t * 1.2) for t in np.linspace(0, 1, 30)], .011, 6)
for x in (-4.4, 4.4): lathe(P, 'chrome', (x, 0, 8.4), [(.001, 0), (.16, 0), (.16, .02), (.03, .04), (.025, .95), (.032, .96), (.032, 1.02), (.001, 1.02)], seg=20)
for (x, z) in ((3.15, -2.45), (-3.2, -2.2)):
    box(P, 'steel', x, .1, z, .62, .04, .62, .01)
    for a in (-1, 1):
        for b in (-1, 1): lathe(P, 'rubber', (x + a * .25, .04, z + b * .25), [(.001, 0), (.04, 0), (.04, .03), (.001, .03)], (1, 0, 0), 10)
    for k in range(3): tyre((x, .3 + k * .35, z), (0, 1, 0), 'yellow' if x > 0 else 'red', .355, .335)

# ---- alrededor del coche: refrigeración, mantas térmicas, caballete de morro, portátiles, cableado y alfombrillas
def fan(x, z, sx, mouth):
    """ventilador de refrigeración con manguera corrugada hasta la toma del pontón"""
    box(P, 'graph', x, .1, z, .46, .16, .4, .03); box(P, 'accent', x, .185, z, .4, .02, .34, .006)
    for a in (-1, 1): box(P, 'steel', x + a * .19, .3, z, .025, .26, .05, .006)
    lathe(P, 'graph', (x + sx * .15, .4, z), [(.02, 0), (.16, 0), (.185, .03), (.185, .25), (.16, .3), (.115, .34), (.115, .37)], (-sx, 0, 0), 26); lathe(P, 'accent', (x + sx * .06, .4, z), [(.187, 0), (.187, .05)], (-sx, 0, 0), 26)
    for k in range(6): a = k * math.pi / 3; box(P, 'steel', x + sx * .152, .4 + .085 * math.sin(a), z + .085 * math.cos(a), .008, .02, .12, .002, 0, a)
    p0, p3 = Vector((x - sx * .2, .4, z)), Vector(mouth); p1 = p0 + Vector((-sx * .42, -.2, .1)); p2 = p3 + Vector((sx * .16, .02, .62)); n = 96
    pts = [p0 * (1 - t) ** 3 + p1 * 3 * t * (1 - t) ** 2 + p2 * 3 * t * t * (1 - t) + p3 * t ** 3 for t in (i / n for i in range(n + 1))]
    tube(P, 'graph', pts, [.098 + (.012 if i % 2 else -.004) for i in range(n + 1)], 14)
    tube(P, 'dark', [(x + sx * .2, .08, z), (x + sx * .5, .012, z - .3), (x + sx * 1.1, .012, z - .9), (x + sx * 2.2, .012, z - 1.3)], .011, 6)
for s_ in (-1, 1): fan(s_ * 1.95, 1.55, s_, (s_ * .56, .52, .72))
def trolley(x, z, ry):
    """carro de telemetría: columna, bandeja, portátil abierto y cajones"""
    M = Matrix.Rotation(ry, 3, 'Y'); T = lambda a, b, c: tuple(Vector((x, 0, z)) + M @ Vector((a, b, c)))
    for a in (-1, 1):
        for c in (-1, 1): lathe(P, 'rubber', T(a * .24, .045, c * .2), [(.001, -.012), (.045, -.012), (.045, .012), (.001, .012)], M @ Vector((1, 0, 0)), 12)
    box(P, 'panel_lt', *T(0, .34, 0), .56, .5, .46, .015, ry); box(P, 'accent', *T(0, .6, 0), .57, .025, .47, .004, ry); box(P, 'graph', *T(0, 1.0, 0), .62, .03, .46, .01, ry)
    for a in (-1, 1): box(P, 'steel', *T(a * .25, .8, -.16), .035, .4, .035, .006, ry)
    for k in range(3): box(P, 'panel', *T(0, .19 + k * .145, .235), .5, .13, .02, .005, ry); box(P, 'graph', *T(0, .235 + k * .145, .25), .3, .014, .02, .004, ry)
    box(P, 'graph', *T(0, 1.025, .03), .38, .018, .26, .005, ry); box(P, 'graph', *T(0, 1.15, -.13), .38, .25, .012, .005, ry, -.28)
    for i in range(10):
        for j in range(4): box(P, 'panel', *T(-.153 + i * .034, 1.037, -.045 + j * .034), .026, .006, .026, .001, ry)
    c = Vector(T(0, 1.151, -.122)); R = M @ Matrix.Rotation(-.28, 3, 'X'); quad('scr', 'screen_eng0' if x < 0 else 'screen_eng2', *[c + R @ Vector(v) for v in ((-.175, -.108, 0), (.175, -.108, 0), (.175, .108, 0), (-.175, .108, 0))])
trolley(-3.35, .5, math.pi / 2); trolley(3.4, -1.15, -math.pi / 2 - .15)
# neumáticos con mantas térmicas sobre carro bajo
def blankets(x, z, n=4):
    box(P, 'steel', x, .1, z, .5, .04, n * .4 + .1, .01)
    for c in (-1, 1):
        for a in (-1, 1): lathe(P, 'rubber', (x + a * .2, .05, z + c * (n * .2 - .05)), [(.001, -.014), (.05, -.014), (.05, .014), (.001, .014)], (1, 0, 0), 12)
    for k in range(n):
        zc = z + (k - (n - 1) / 2) * .4; lathe(P, 'blanket', (x, .49, zc), [(.24, -.18), (.35, -.185), (.375, -.16), (.38, 0), (.375, .16), (.35, .185), (.24, .18)], (0, 0, 1), 32); lathe(P, 'accent', (x, .49, zc), [(.382, -.035), (.384, 0), (.382, .035)], (0, 0, 1), 32)
        lathe(P, 'dark', (x, .49, zc), [(.24, -.15), (.2, -.1), (.2, .1), (.24, .15)], (0, 0, 1), 20); box(P, 'graph', x + .2, .84, zc, .12, .06, .12, .012, 0, 0, -.5); tube(P, 'red', [(x + .24, .85, zc), (x + .5, .5, zc), (x + .55, .03, zc), (x + .7, .012, zc - .3)], .01, 6)
blankets(-4.75, 2.35); blankets(4.4, -4.0, 3)
# caballete con un alerón delantero de repuesto
def wingstand(x, z, ry):
    M = Matrix.Rotation(ry, 3, 'Y'); T = lambda a, b, c: tuple(Vector((x, 0, z)) + M @ Vector((a, b, c)))
    for a in (-.62, .62): tube(P, 'steel', [T(a, .03, -.34), T(a, .6, -.06), T(a, .92, .0)], .018, 8); tube(P, 'steel', [T(a, .03, .34), T(a, .6, .06), T(a, .92, .0)], .018, 8); cyl(P, 'rubber', T(a - .05, .93, 0), T(a + .05, .93, 0), .03, 10)
    cyl(P, 'steel', T(-.62, .3, .2), T(.62, .3, .2), .014, 8); cyl(P, 'steel', T(-.62, .3, -.2), T(.62, .3, -.2), .014, 8)
    for k, (yy, zz, ch, an) in enumerate(((.975, -.02, .3, -.05), (1.03, -.2, .16, -.32), (1.09, -.33, .12, -.5))):
        n = 18; vs = []; fs = []
        for i in range(n + 1):
            u = -.93 + 1.86 * i / n; dip = .05 * math.cos(u * 3.1) * (k == 0); cc = ch * (1 - .25 * abs(u))
            for (cz, cy) in ((.5, 0), (.2, .022), (-.5, .03), (-.5, .018), (.2, -.006)): q = Vector((u, yy - dip, zz)) + Matrix.Rotation(an, 3, 'X') @ Vector((0, cy, cz * cc)); vs.append(T(*q))
        fs = [[i * 5 + j, i * 5 + (j + 1) % 5, (i + 1) * 5 + (j + 1) % 5, (i + 1) * 5 + j] for i in range(n) for j in range(5)]; add(P, 'graph' if k == 0 else 'accent', vs, fs, True)
    for a in (-1, 1): box(P, 'accent', *T(a * .94, 1.04, -.12), .014, .2, .5, .005, ry)
    tube(P, 'accent', [T(0, 1.0, -.1), T(0, 1.05, -.45), T(0, 1.13, -.85)], [.07, .11, .15], 16)
wingstand(-3.1, 6.55, .5)
# alfombrillas de trabajo a los lados del coche y tiras de equipo
for s_ in (-1, 1): box(P, 'graph', s_ * 1.32, .006, -.1, .5, .012, 5.4, .004); box(P, 'accent', s_ * 1.045, .0065, -.1, .035, .013, 5.4, .002); box(P, 'accent', s_ * 1.595, .0065, -.1, .035, .013, 5.4, .002)
for k in range(3): tube(P, 'dark', [(-1.75 - t * 1.5, .014, -.6 + k * .045 + .22 * math.sin(t * 4 + k * .3) + t * .9) for t in np.linspace(0, 1, 24)], .009, 6)
# taquillas altas del color del equipo (fondo derecho y pared derecha)
def lockers(x, z, ry, n, w=.72, h=2.25, d=.5):
    M = Matrix.Rotation(ry, 3, 'Y'); T = lambda a, b, c: tuple(Vector((x, 0, z)) + M @ Vector((a, b, c)))
    for k in range(n):
        a = (k - (n - 1) / 2) * w; box(P, 'graph', *T(a, h / 2 + .04, 0), w - .004, h, d, .01, ry); box(P, 'accent' if k % 2 == 0 else 'panel_lt', *T(a, h / 2 + .06, d / 2 + .008), w - .03, h - .1, .022, .008, ry); box(P, 'dark', *T(a + w * .36, 1.15, d / 2 + .03), .022, .34, .03, .006, ry)
        for j in range(4): box(P, 'dark', *T(a, h - .22 - j * .035, d / 2 + .021), w * .5, .012, .004, .001, ry)
lockers(8.5, 2.2, -math.pi / 2, 4); lockers(-8.45, -6.9, math.pi / 2, 2)

# ================================================================ mallas
OBJ = {}
def build(group):
    obs = []
    for (g, m), b in BUFS.items():
        if g != group: continue
        me = bpy.data.meshes.new(f'{g}_{m}'); me.from_pydata([tuple(v) for v in b.v], [], b.f); me.materials.append(MAT[m])
        uv = me.uv_layers.new(name='UVMap')
        for poly, u in zip(me.polygons, b.uv):
            for li, c in zip(poly.loop_indices, u): uv.data[li].uv = c
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        if g not in ('scr', 'floor') and m not in ('dots', 'flood', 'asphalt', 'ceil') and (g, m) != (E_, 'line'):
            bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        me.set_sharp_from_angle(angle=math.radians(38))
        o = bpy.data.objects.new(f'{g}_{m}', me); scn.collection.objects.link(o); obs.append(o)
    return obs
for g in ('floor', A, E_, P, 'scr'): OBJ[g] = build(g)
for o in OBJ['floor'] + OBJ[E_]:
    if o.name.split('_')[1] in ('floor', 'line', 'accent', 'asphalt') and (o.name.startswith('floor') or o.name in ('ext_asphalt', 'ext_line')):
        if o.data.polygons[0].normal.z < 0: o.data.flip_normals()
for o in OBJ[A]:
    if o.name == 'arch_ceil' and o.data.polygons[0].normal.z > 0: o.data.flip_normals()
print('TRIANGULOS', {g: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs) for g, obs in OBJ.items()})

# coche de sustitución: proyecta su sombra en el horneado
car = []
for (x, y, z, sx, sy, sz) in ((0, .22, 0, .9, .3, 4.6), (0, .5, -.7, .5, .5, 2.4), (0, .16, 2.5, 1.8, .1, .5), (0, .75, -2.4, 1., .25, .4)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=G(x, y, z)); o = bpy.context.object; o.scale = (sx, sz, sy); o.data.materials.append(MAT['dark']); car.append(o)
for sx in (-1, 1):
    for z in (1.8, -1.8): bpy.ops.mesh.primitive_cylinder_add(radius=.35, depth=.34, location=G(sx * .8, .35, z), rotation=(0, math.pi / 2, 0)); o = bpy.context.object; o.data.materials.append(MAT['rubber']); car.append(o)

# ================================================================ luz
wd = bpy.data.worlds.new('w'); scn.world = wd; wd.use_nodes = True; bg = wd.node_tree.nodes.get('Background') or wd.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (.012, .017, .03, 1); bg.inputs[1].default_value = .6
if not wd.node_tree.nodes.get('World Output'): ow = wd.node_tree.nodes.new('ShaderNodeOutputWorld'); wd.node_tree.links.new(bg.outputs[0], ow.inputs[0])
def lamp(kind, p, tgt, power, col, **kw):
    l = bpy.data.lights.new('l', kind); l.energy = power; l.color = col
    for k, v in kw.items(): setattr(l, k, v)
    o = bpy.data.objects.new('l', l); o.location = G(*p); o.rotation_euler = (Vector(G(*tgt)) - o.location).to_track_quat('-Z', 'Y').to_euler(); scn.collection.objects.link(o)
def spot(p, tgt, power, size, col=(1, .95, .88)): lamp('SPOT', p, tgt, power, col, spot_size=size, spot_blend=.6, shadow_soft_size=.12)
spot((6.1, 3.7, -4.3), (6.1, 1.2, -5.7), 160, .75); spot((6.1, 3.7, -6.0), (6.1, 1.0, -5.7), 60, .5)
spot((5.9, 3.7, 3.0), (5.9, .9, 3.0), 110, .8, (.88, .94, 1)); spot((DX - .3, 3.6, DZ + .5), (DX, .8, DZ), 60, .7, (1, .82, .62))
for z in (5.0, 6.6): spot((-7.9, 3.6, z), (-8.8, 1.7, z + .2), 70, 1.)
spot((-7.2, 3.6, -6.9), (-7.2, 1.7, -8), 80, 1.1)
for x in (-24, -8, 8, 24): lamp('AREA', (x, 15, 29.4), (x * .5, 0, 12), 5200, (.8, .89, 1), shape='RECTANGLE', size=3.4, size_y=1.4)
scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'; scn.render.threads_mode = 'FIXED'; scn.render.threads = 2
if PREVIEW:
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); scn.collection.objects.link(co); scn.camera = co; cam.lens = 24
    scn.cycles.samples = 20; scn.cycles.use_denoising = True; scn.render.resolution_x = 800; scn.render.resolution_y = 450; scn.view_settings.view_transform = 'AgX'; scn.view_settings.exposure = -.4
    for i, (p, t) in enumerate((((5.6, 1.5, 6.6), (-.6, 1., -1.5)), ((-7.6, 1.5, -6.9), (-3, .9, -1)), ((3.7, 1.75, -2.4), (6.6, 1.6, -7)), ((-4.6, 1.8, 4.4), (-8.8, 1.9, 1.2)), ((3.7, 2.2, 6.0), (6.2, .8, 2.6)), ((5.0, 1.65, .4), (8.4, 1.05, -1.7)))):
        co.location = G(*p); co.rotation_euler = (Vector(G(*t)) - co.location).to_track_quat('-Z', 'Y').to_euler(); scn.render.filepath = os.path.join(OUT, f'prev_{i}.png'); bpy.ops.render.render(write_still=True)

# ================================================================ horneado
scn.cycles.samples = 24 if FAST else 110; scn.cycles.max_bounces = 6; scn.cycles.diffuse_bounces = 5; scn.cycles.glossy_bounces = 1; scn.cycles.sample_clamp_indirect = 4; scn.cycles.use_adaptive_sampling = False
bk = scn.render.bake; bk.use_pass_direct = True; bk.use_pass_indirect = True; bk.use_pass_color = False; bk.margin = 6
SCALE = 4.0
def select(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
def denoise(a, passes):
    """bilateral ligero: quita grano sin comerse los contornos de sombra"""
    for _ in range(passes):
        acc = np.zeros_like(a); wt = np.zeros(a.shape[:2] + (1,), np.float32); lum = a.mean(2, keepdims=True)
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                l2 = np.roll(lum, (dy, dx), (0, 1)); w = np.exp(-(dx * dx + dy * dy) / 4.5 - ((l2 - lum) / (.05 + .16 * lum)) ** 2); acc += np.roll(a, (dy, dx), (0, 1)) * w; wt += w
        a = acc / wt
    return a
def oidn(rgb):
    """reductor de ruido de Blender (OpenImageDenoise) sobre el mapa de luz"""
    try:
        h, w = rgb.shape[:2]; sc2 = bpy.data.scenes.new('dn'); im = bpy.data.images.new('dn_in', w, h, float_buffer=True, is_data=True); im.pixels.foreach_set(np.concatenate([rgb, np.ones((h, w, 1), np.float32)], 2).ravel())
        ng = bpy.data.node_groups.new('dn', 'CompositorNodeTree'); sc2.compositing_node_group = ng; ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        a, d, o = ng.nodes.new('CompositorNodeImage'), ng.nodes.new('CompositorNodeDenoise'), ng.nodes.new('NodeGroupOutput'); a.image = im; ng.links.new(a.outputs[0], d.inputs[0]); ng.links.new(d.outputs[0], o.inputs[0])
        r = sc2.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '32'; r.filepath = os.path.join(OUT, 'dn.exr'); r.use_compositing = True; sc2.view_settings.view_transform = 'Raw'
        cam = bpy.data.objects.new('dc', bpy.data.cameras.new('dc')); sc2.collection.objects.link(cam); sc2.camera = cam
        bpy.ops.render.render(write_still=True, scene='dn'); e = bpy.data.images.load(r.filepath); px = np.empty(w * h * 4, np.float32); e.pixels.foreach_get(px); out = px.reshape(h, w, 4)[:, :, :3]
        print('OIDN', rgb.mean(), out.mean(), flush=True); bpy.data.scenes.remove(sc2); os.remove(r.filepath)
        return out if .7 < out.mean() / max(1e-6, rgb.mean()) < 1.4 else None
    except Exception as ex: print('OIDN no disponible:', ex, flush=True); return None
def bake_map(obs, size, fname, unwrap):
    for o in obs: o.data.uv_layers.active = o.data.uv_layers.new(name='LM')
    if unwrap:
        select(obs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=2.5 / size, rotate=True)
        bpy.ops.object.mode_set(mode='OBJECT')
    else:
        for o in obs:
            uv = o.data.uv_layers['LM']
            for lp in o.data.loops: v = o.data.vertices[lp.vertex_index].co; uv.data[lp.index].uv = ((v.x + W) / (2 * W), (v.y + ZF) / (ZF - ZB))
    img = bpy.data.images.new(fname, size, size, float_buffer=True, is_data=True)
    for o in obs: nt = o.data.materials[0].node_tree; n = nt.nodes.get('BK') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'BK'; n.image = img; nt.nodes.active = n
    select(obs); bpy.ops.object.bake(type='DIFFUSE', target='IMAGE_TEXTURES')
    px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px); rgb = px.reshape(size, size, 4)[:, :, :3]
    print('LM', fname, 'media', rgb.mean(), 'p99', np.percentile(rgb, 99), flush=True)
    rgb = np.minimum(rgb, 12); dn = oidn(rgb); rgb = dn if dn is not None else denoise(rgb, 3)
    np.save(os.path.join(OUT, fname + '.npy'), (np.sqrt(np.clip(rgb / SCALE, 0, 1))[::-1] * 255 + .5).astype(np.uint8))
if not NOBAKE:
    import time; t0 = time.time()
    floor = [o for o in OBJ['floor'] if o.name == 'floor_floor']; lines = [o for o in OBJ['floor'] if o not in floor]
    for o in lines: o.hide_render = True
    bake_map(floor, 512 if FAST else 1024, 'menu_garage_floor_lm', False); print('suelo', time.time() - t0, flush=True)
    for o in lines: o.hide_render = False
    bake_map([o for o in OBJ[A] if o.name not in ('arch_led', 'arch_ledstrip', 'arch_soft')], 1024 if FAST else 1536, 'menu_garage_lm', True); print('arquitectura', time.time() - t0, flush=True)
    vb = [o for o in OBJ[P] + OBJ[E_] + lines if o.data.materials[0].name not in ('dots', 'flood')]
    for o in vb:            # vértices separados por arista viva: cada cara dura recibe su propia luz
        select([o]); m = o.modifiers.new('es', 'EDGE_SPLIT'); m.use_edge_angle = False; m.use_edge_sharp = True; bpy.ops.object.modifier_apply(modifier='es')
        o.data.color_attributes.active_color = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    scn.cycles.samples = 48 if FAST else 380
    select(vb); bpy.ops.object.bake(type='DIFFUSE', target='VERTEX_COLORS'); print('vertices', time.time() - t0, flush=True)
    for o in vb:
        at = o.data.color_attributes['Col']; n = len(at.data); c = np.empty(n * 4, np.float32); at.data.foreach_get('color', c); c = c.reshape(-1, 4)
        ed = np.empty(len(o.data.edges) * 2, np.int32); o.data.edges.foreach_get('vertices', ed); ed = ed.reshape(-1, 2); q = np.minimum(c[:, :3], 6)
        for _ in range(3):      # suavizado sobre la malla (las aristas vivas están separadas: no se mezclan caras)
            ac = q * 1.5; wt = np.full(n, 1.5, np.float32); np.add.at(ac, ed[:, 0], q[ed[:, 1]]); np.add.at(ac, ed[:, 1], q[ed[:, 0]]); np.add.at(wt, ed[:, 0], 1); np.add.at(wt, ed[:, 1], 1); q = ac / wt[:, None]
        c[:, :3] = q
        c[:, :3] = np.sqrt(np.clip(c[:, :3] / SCALE, 0, 1)); c[:, 3] = 1; at.data.foreach_set('color', c.ravel())
    for m in MAT.values():
        n = m.node_tree.nodes.get('BK')
        if n: m.node_tree.nodes.remove(n)
for o in car: bpy.data.objects.remove(o)
select([o for obs in OBJ.values() for o in obs])
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'menu_garage.glb'), use_selection=True, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='NONE' if NOBAKE else 'ACTIVE', export_cameras=False, export_lights=False)
