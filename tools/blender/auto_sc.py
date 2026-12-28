# FORMULA ULTIMATE — auto de seguridad (cupé GT verde, según fotos oficiales del auto de seguridad de la F1 2024-2025).
# Modelado propio: medidas tomadas a ojo de las fotos (batalla 2,705 m, 4,50 × 1,98 × 1,28 m). Ejes del juego (+Z adelante, +Y arriba).
#   blender -b --python auto_sc.py -- [preview]   → out/auto_sc.glb + out/tmp/sc_pos.npz (posición 3D de cada téxel, la pinta auto_sc_pintura.py)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from car_body import *
import car_build as cb
TMP = os.path.join(OUT, 'tmp'); os.makedirs(TMP, exist_ok=True); bpy.ops.wm.read_factory_settings(use_empty=True)
EF, ER, RW = 1.3525, -1.3525, .352
def cuerpo(h=.0125):
    G = Grid((-4*h, .05, -2.42), (1.12, 1.36, 2.46), h); X, Y, Z = G.X, G.Y, G.Z; z = G.ax[2]
    W = curve([(-2.3, .80), (-2.05, .885), (-1.75, .945), (-1.35, .972), (-.95, .95), (-.5, .905), (0, .89), (.5, .90), (.95, .935), (1.35, .955), (1.75, .925), (2.05, .86), (2.3, .74)], .1)
    T = curve([(-2.3, .915), (-2.1, .93), (-1.8, .955), (-1.35, .975), (-.9, .96), (-.4, .945), (.2, .935), (.62, .925), (1.0, .915), (1.35, .885), (1.65, .835), (1.95, .755), (2.15, .675), (2.3, .59)], .08)
    B = curve([(-2.3, .30), (-2.0, .22), (-1.6, .17), (1.7, .16), (2.1, .17), (2.3, .19)], .08); n = curve([(-2.3, 4.2), (-1.4, 3.2), (-.5, 3.3), (.6, 3.4), (1.4, 3.0), (2.3, 3.4)], .15)
    w, t, b, e = [f(z).astype(F32) for f in (W, T, B, n)]; cy = .56; v = np.where(Y > cy, (Y - cy) / np.maximum(t - cy, .02), (Y - cy) / np.maximum(cy - b, .02))
    # costado: entrante bajo la línea de cintura y faldón que vuelve a salir
    w2 = w - .035 * np.exp(-((Y - .40) / .13) ** 2) * np.exp(-(np.abs(z) / .85) ** 4).astype(F32)[None, None, :] - .05 * np.clip(-v, 0, 1.2) ** 4
    d = G.nd(sup(X / w2, v, e) - 1)
    # aletas musculosas
    for c, r in (((.735, .53, EF + .03), (.262, .385, .74)), ((.735, .55, ER + .02), (.285, .425, .74))): d = smin(d, ellipsoid(G, c, r), .16)
    # capó: nervio central elevado
    d = smin(d, smax(ellipsoid(G, (0, .56, .98), (.50, .385, .92)), .1 - Z, .1), .22)
    # habitáculo: silueta de la foto lateral, techo estrecho y parabrisas muy tendido
    Tg = curve([(-2.15, .93), (-1.85, .985), (-1.45, 1.095), (-1.1, 1.185), (-.78, 1.245), (-.45, 1.268), (-.12, 1.25), (.13, 1.185), (.36, 1.075), (.62, .935), (.8, .84)], .07)
    Wg = curve([(-2.15, .42), (-1.85, .55), (-1.45, .665), (-1.0, .735), (-.5, .765), (0, .765), (.35, .74), (.62, .66), (.8, .56)], .08); wg, tg = Wg(z).astype(F32), Tg(z).astype(F32); hv = np.clip((Y - .86) / np.maximum(tg - .86, .05), -1, 1.4)
    cab = G.nd(sup(X / (wg * (1 - .235 * np.maximum(hv, 0) ** 1.15)), np.maximum(hv, 0) + .0 * Y, 3.1) - 1); cab = smax(np.maximum(cab, .7 - Y), np.maximum(Z - .74, -2.12 - Z), .05); d = smin(d, cab, .075)
    # cola alta (labio) y cara trasera casi vertical, metida abajo
    zr = -2.225 + .30 * np.clip(X - .35, 0, 1) ** 2 * 1.1 + .13 * np.clip((Y - .74) / .2, -1.6, 0) ** 2 * .5 + .02; d = smax(d, G.nd(zr - Z), .05)
    lab = rbox(G, (0, .925, -2.17), (.70, .016, .10), .014, rx=.16); d = smin(d, lab, .07)
    # trompa: redonda en planta y perfil de tiburón
    zf = 2.275 - .40 * np.abs(X) ** 2.3 - .55 * np.clip(Y - .52, 0, 1) ** 1.7 - .35 * np.clip(.36 - Y, 0, 1) ** 1.4; d = smax(d, G.nd(Z - zf), .07)
    d = smax(d, .155 - Y, .02); d0 = d.copy()
    # ---- vaciados
    for zc in (EF, ER): # pasos de rueda con labio
        cyl = np.sqrt((Y - .352) ** 2 + (Z - zc) ** 2); flare = np.maximum(np.abs(cyl - .405) - .022, np.abs(X - .955) - .03); d = smin(d, smax(flare, .2 - Y, .02) + .012, .05); d = smax(d, -np.maximum(cyl - .392, .60 - X), .012)
    # parrilla: trapecio ancho y hundido
    gw = .60 - .24 * np.clip((.56 - Y) / .3, 0, 1) * 0 - .20 * np.clip((Y - .47) / .13, 0, 1) ** 2; par = smax(smax(np.abs(X) - gw, np.abs(Y - .405) - .165, .07), zf - .10 - Z, .01); d = smax(d, -G.nd(par, .2), .012)
    # tomas laterales del paragolpes, branquia del guardabarros, hueco del difusor
    tl = smax(smax(np.abs(X - .80 - .1 * (Y - .4)) - .035, np.abs(Y - .40) - .15, .03), 1.86 - Z, .02); d = smax(d, -G.nd(tl, .2), .01)
    br = smax(np.abs(Y - .705 + .25 * (Z - .72)) - .035, np.abs(Z - .79) - .10, .03); d = smax(d, -np.maximum(br, (w - .012) - X), .012)
    dif = smax(np.abs(X) - .80 + .15 * np.clip((Y - .3) / .2, 0, 1), Y - .43 + .10 * np.clip((.42 - X) / .15, 0, 1), .03); d = smax(d, -np.maximum(dif, Z + 2.07), .015)
    d = blur(d, .7); F = Field(G, d, True, 1.1); F.d0 = Field(G, blur(d0, .7), True, 1.1); return F
F = cuerpo(); V, Q = F.mesh(); print('malla', len(V), len(Q))
# ---- lámina de UV: cinco vistas ortogonales. (ancho, alto) en metros → [u0, v0, u1, v1]
PX = 340; AT = (1600, 1984); CH = {'izq': (0, 0), 'der': (0, 460), 'sup': (0, 920), 'fre': (0, 1624), 'tra': (720, 1624)}
Z0, Y0, X0 = 2.35, 1.33, 1.03
def uv_de(c, P):
    ox, oy = CH[c]; x, y, z = P[:, 0], P[:, 1], P[:, 2]
    a, b = {'izq': (Z0 - z, Y0 - y), 'der': (Z0 + z, Y0 - y), 'sup': (Z0 - z, X0 + x), 'fre': (X0 + x, Y0 - y - .27), 'tra': (X0 - x, Y0 - y - .27)}[c]
    return np.stack([(ox + a * PX) / AT[0], (oy + b * PX) / AT[1]], 1)
def carta(n):
    ax, ay, az = np.abs(n[:, 0]), n[:, 1], np.abs(n[:, 2]); c = np.where(n[:, 0] > 0, 0, 1); c = np.where((ay > ax * 1.5) & (ay > az * .8), 2, c); c = np.where((az > ax * 1.05) & (ay <= az * .8), np.where(n[:, 2] > 0, 3, 4), c); return c
NC = ['izq', 'der', 'sup', 'fre', 'tra']
o = mesh_obj('m', V, Q); decimate(o, 26000); V, Q = data_of(o); bpy.data.objects.remove(o); V = np.asarray(V); N = F.n(V); FC = np.array([np.mean(N[list(f)], 0) for f in Q]); C = carta(FC)
U, NN, FF = [], [], []
for f, c in zip(Q, C): U += uv_de(NC[c], V[list(f)]).tolist(); FF.append(tuple(f))
NN = np.concatenate([N[list(f)] for f in Q]); lim = cb.clean(V, FF, [tuple(u) for u in U], NN); ok = [i for i, f in enumerate(lim[1]) if np.linalg.norm(np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])) > 1e-9]; obs = [cb.make('sc__cuerpo', *lim, 'cuerpo')]
# posición por téxel (media resolución): rayo contra el volumen
D = {}
for c, (w, h) in {'izq': (1600, 460), 'der': (1600, 460), 'sup': (1600, 704), 'fre': (704, 360), 'tra': (704, 360)}.items():
    s = 4; a = (np.arange(0, w, s) + s / 2) / PX; b = (np.arange(0, h, s) + s / 2) / PX; A, Bb = np.meshgrid(a, b); A, Bb = A.ravel(), Bb.ravel(); z = np.zeros_like(A)
    Og, Dr = {'izq': (np.stack([z + 1.1, Y0 - Bb, Z0 - A], 1), (-1, 0, 0)), 'der': (np.stack([z - 1.1, Y0 - Bb, A - Z0], 1), (1, 0, 0)), 'sup': (np.stack([Bb - X0, z + 1.35, Z0 - A], 1), (0, -1, 0)), 'fre': (np.stack([A - X0, Y0 - .27 - Bb, z + 2.44], 1), (0, 0, -1)), 'tra': (np.stack([X0 - A, Y0 - .27 - Bb, z - 2.40], 1), (0, 0, 1))}[c]
    Dv = np.array(Dr, float); t = np.zeros(len(Og)); hit = np.zeros(len(Og), bool)
    for _ in range(400):
        v = F.d(Og + Dv * t[:, None]); hit |= v < .0008; t = np.where(hit | (t > 2.3), t, t + np.clip(v * .5, .0012, .03))
        if (hit | (t > 2.3)).all(): break
    P = Og + Dv * t[:, None]; n = F.n(P); D[c] = np.concatenate([P, n, hit[:, None], F.d0.d(P)[:, None]], 1).astype(np.float32).reshape(len(b), len(a), 8)
np.savez_compressed(TMP + '/sc_pos.npz', **D)
# ================================================================= piezas
def add(name, L, mat, ang=35):
    v, f = join(*L); n, f = cb.corner_normals(v, f, ang); P = np.asarray(v); obs.append(cb.make('sc__' + name, v, f, [(.5, .5)] * sum(map(len, f)), n, mat))
lima, carb, negro, amb, blanco, rojo, faro, crom = [], [], [], [], [], [], [], []
tubo = lambda P, r, m=6: sweep(P, ell(r, r, m)); sim = lambda L: L + [mirror(p) for p in L]
# divisor delantero: chapa que sobresale, con filo lima
xs = np.linspace(-.90, .90, 41); borde = lambda x: 2.305 - .42 * abs(x) ** 2.3; sube = lambda x: .135 + .085 * np.clip((abs(x) - .78) / .15, 0, 1) ** 2
carb.append(shell(np.array([[[x * k, sube(x) + .012 * (1 - k) , lerp(1.95 - .16 * ss(.6, .9, abs(x)), borde(x), t)] for t, k in ((0, .99), (.5, 1), (1, 1))] for x in xs]), .02)); lima.append(tubo([[x, sube(x) + .002, borde(x) + .004] for x in xs], .0085))
# faldones con filo lima
zs = np.linspace(-.93, .93, 25); fx = lambda z: .895 + .05 * np.clip((abs(z) - .55) / .4, 0, 1) ** 2
carb += sim([shell(np.array([[[fx(z) + a, y, z] for a, y in ((-.13, .285), (-.03, .215), (.035, .150), (-.16, .135))] for z in zs]), .014)]); lima += sim([tubo([[fx(z) + .037, .152, z] for z in zs], .0075)])
# paragolpes trasero: filo lima que rodea el difusor, difusor con aletas y cuatro escapes
R = [(.93, .235, -1.80), (.905, .27, -1.93), (.85, .42, -2.07), (.79, .485, -2.13), (.52, .47, -2.185), (.38, .385, -2.20), (0, .375, -2.215)]; lp = catmull(R, 28); lima.append(tubo(np.concatenate([lp, (lp * [-1, 1, 1])[::-1][1:]]), .0095))
xs = np.linspace(-.80, .80, 15); carb.append(shell(np.array([[[x, .135 + .13 * t ** 1.5 + .03 * (abs(x) > .5), lerp(-1.75, -2.23 + .22 * abs(x) ** 2, t)] for t in np.linspace(0, 1, 6)] for x in xs]), .016))
for x in (-.55, -.33, -.11, .11, .33, .55): carb.append(shell(np.array([[[x, lerp(.125 + .05 * t, .16 + .12 * t, k), lerp(-1.95, -2.20, t)] for k in (0, 1)] for t in np.linspace(0, 1, 5)]), .012))
for x in (.50, .635): negro += sim([lathe([(.040, -.10), (.050, -.10), (.0525, 0), (.047, .006), (.042, -.002), (.040, -.10)], 20, 'z', (x, .335, -2.10), close=True), lathe([(0, 0), (.042, 0)], 16, 'z', (x, .335, -2.13))])
negro.append(box((0, .30, -2.03), (.66, .11, .03), .01))
# parrilla: siete lamas curvas y fondo
pf = lambda x, y: 2.275 - .40 * abs(x) ** 2.3 - .55 * max(0, y - .52) ** 1.7 - .35 * max(0, .36 - y) ** 1.4
for k in range(7): y = .275 + k * .044; hw = .575 - .20 * max(0, (y - .47) / .13) ** 2 - .02 * abs(k - 3); crom.append(sweep([[x, y, pf(x, y) - .035] for x in np.linspace(-hw, hw, 21)], ell(.0045, .011, 6), up=(0, 0, 1)))
crom.append(sweep([[x, .568 , pf(x, .568) - .012] for x in np.linspace(-.40, .40, 17)], ell(.005, .005, 6)))
# alerón trasero: plano con puntas que bajan y filo lima; dos soportes calados
def ala(x):
    a = abs(x); p = np.clip((a - .72) / .20, 0, 1); return 1.075 + .015 * (1 - (a / .9) ** 2) - .155 * p ** 1.7, -2.03 + .10 * (a / .92) ** 2 + .06 * p
xs = np.concatenate([-np.linspace(.92, .74, 8), np.linspace(-.70, .70, 15), np.linspace(.74, .92, 8)]); LO = airfoil(9, .085, -.03, .02)
carb.append(wing([dict(x=x, y=ala(x)[0], z=ala(x)[1], c=.235, p=.13, up=(-math.copysign(min(1, max(0, abs(x) - .74) / .12) * .8, x), .7, 0)) for x in xs], LO)); lima.append(tubo([[x, ala(x)[0] + .037, ala(x)[1] - .236] for x in xs], .0085))
for sx in (.40,): carb += sim([sweep([[sx, .945, -1.98], [sx + .01, 1.0, -2.03], [sx + .015, 1.075, -2.08]], ell(.010, .018, 8), up=(1, 0, 0)), sweep([[sx, .945, -2.10], [sx + .01, 1.0, -2.13], [sx + .015, 1.075, -2.15]], ell(.010, .016, 8), up=(1, 0, 0)), box((sx, .952, -2.04), (.022, .008, .09), .004)])
# espejos
F_ = lambda c, r, rot: lathe([(0, -1), (.5, -.9), (.86, -.55), (1, 0), (.92, .5), (.80, .62), (0, .62)], 16, 'z')
def esp():
    v, f = F_(0, 0, 0); v = v * np.array([.098, .058, -.068]) ; return orient(v @ rotm(0, .12, .08).T + np.array([.945, 1.00, .33]), f)
negro += sim([esp(), sweep([[.78, .935, .36], [.85, .955, .33], [.90, .985, .335]], ell(.022, .012, 8))])
# puente de luces del techo
tb = 1.262; xs = np.linspace(-.52, .52, 19); arco = lambda x: -.035 * (x / .52) ** 2
negro.append(sweep([[x, tb + .066 + arco(x), -.66] for x in xs], [(.17, -.014), (.17, .006), (.10, .036), (-.12, .040), (-.18, .014), (-.18, -.016), (0, -.030)], up=(0, 1, 0)))
for sx in (-.40, .40): negro.append(box((sx, tb + .012, -.66), (.035, .035, .10), .01))
def led(x0, x1, z, L, m=7): L.append(sweep([[x, tb + .060 + arco(x), z] for x in np.linspace(x0, x1, m)], ell(.012, .024, 8, 4), up=(0, 1, 0)))
ambA, ambB = [], []
for z in (-.485, -.845): led(-.47, -.17, z, ambA); led(.17, .47, z, ambB); led(-.15, .15, z, blanco)
negro += [box((0, tb + .115, -.68), (.035, .045, .045), .012), box((0, tb + .165, -.66), (.14, .008, .06), .006), box((0, tb + .148, -.60), (.03, .018, .03), .008)]
negro += [tubo([[.0, 1.25, -.30], [0, 1.45, -.32]], .003, 5), tubo([[.45, .98, -1.62], [.45, 1.33, -1.66]], .003, 5), tubo([[-.45, .98, -1.62], [-.45, 1.33, -1.66]], .003, 5)]
add('carbono', carb, 'carbono'); add('lima', lima, 'lima'); add('negro', negro, 'negro'); add('cromo', crom, 'cromo'); add('ambarA', ambA, 'ambar'); add('ambarB', ambB, 'ambar'); add('blanco', blanco, 'blanco')
# ================================================================= rueda (eje X, cara exterior en +X): neumático 325/30 y llanta de rayos dobles
goma = lathe([(.262, -.135), (.300, -.150), (.335, -.146), (.349, -.125), (.352, -.09), (.352, -.045), (.347, -.042), (.347, -.034), (.352, -.031), (.352, .031), (.347, .034), (.347, .042), (.352, .045), (.352, .09), (.349, .125), (.335, .146), (.300, .150), (.268, .143), (.262, .13)], 44, 'x')
barril = lathe([(.262, .143), (.270, .150), (.262, .146), (.250, .125), (.243, .05), (.240, -.13)], 44, 'x', inv=True); disco = lathe([(0, .02), (.19, .02), (.19, -.01), (0, -.01)], 32, 'x'); fondo = lathe([(0, -.05), (.25, -.05)], 28, 'x'); tapa = lathe([(0, .128), (.030, .126), (.040, .112), (.052, .10), (.05, .06)], 20, 'x')
ray, filo = [], []
for k in range(10):
    a = k / 10 * 2 * math.pi
    def pr(r, da, x): return [x, r * math.sin(a + da), r * math.cos(a + da)]
    ray.append(sweep([pr(.035, 0, .105), pr(.10, 0, .112), pr(.155, 0, .118)], ell(.0125, .017, 6, 3), up=(1, 0, 0)))
    for s in (-1, 1): p = [pr(.15, 0, .118), pr(.195, s * .10, .127), pr(.257, s * .185, .140)]; ray.append(sweep(p, ell(.0095, .015, 6, 3), up=(1, 0, 0))); filo.append(sweep([[q[0] + .0135, q[1], q[2]] for q in p], ell(.0062, .003, 5), up=(1, 0, 0)))
    filo.append(sweep([[q[0] + .0155, q[1], q[2]] for q in (pr(.05, 0, .105), pr(.10, 0, .112), pr(.155, 0, .118))], ell(.008, .003, 5), up=(1, 0, 0)))
add('goma', [goma], 'goma', 30); add('llanta', [barril, tapa] + ray, 'llanta'); add('filo', filo, 'filo'); add('disco', [disco, fondo], 'disco')
pinza = lathe([(.13, .045), (.20, .045), (.205, .03), (.205, -.03), (.13, -.03)], 8, 'x', close=True, a0=1.0, a1=2.1); add('pinza', [pinza], 'pinza')
n = 0
for o in obs: o.data.calc_loop_triangles(); k = len(o.data.loop_triangles); n += k; print(o.name, k)
print('total', n); bpy.ops.object.select_all(action='DESELECT')
for o in obs: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'auto_sc.glb'), export_format='GLB', use_selection=True, export_yup=True, export_materials='EXPORT', export_normals=True, export_texcoords=True)
