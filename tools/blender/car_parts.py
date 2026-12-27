# Piezas de los monoplazas y montaje por LOD. car_f1.py / car_f2.py sólo eligen variante y exportan.
from car_lib import *
import car_body

# celdas de la paleta "trim" (deben coincidir con TRIM16 en game/js/car.js)
CELLS = ['matte', 'gloss', 'metal', 'glass', 'visor', 'suit', 'screen', 'gold', 'alu', 'red', 'yellow', 'caliper', 'disc', 'ti', 'white', 'rubber']
# ---- atlas de librea (mismas constantes en car.js, bloque ATLAS)
ZF, ZR, ZL = 2.95, -2.75, 5.7
SW = lambda k: (.5 + (k + .5) / 16, .96)          # 0 carbono 1 negro 2 acento 3 principal 4 terciario 5 T-cam 6 metal 7 luz
def uv_body(P, n):
    cy, cz = sum(p[1] for p in P) / len(P), sum(p[2] for p in P) / len(P); up = .62
    if cz < -.32 and min(p[1] for p in P) > .68: up = .84     # el lomo del capó cuenta como costado: ahí va el dorsal
    elif -1.2 < cz < .6 and cy < .565: up = .84               # hombro del pontón: el rótulo principal no se parte
    if n[1] > up: return [((ZF - p[2]) / ZL, .40 + min(1, max(0, (p[0] + .75) / 1.5)) * .30) for p in P]
    if n[1] < -.72: return [SW(0)] * len(P)
    c = sum(p[0] for p in P) / len(P); s = n[0] if abs(n[0]) > .08 else c
    return [((ZF - p[2]) / ZL if s > 0 else (p[2] - ZR) / ZL, (0 if s > 0 else .2) + min(1, max(0, 1.03 - p[1])) * .2) for p in P]
def uv_fwe(P, n):
    if n[1] < -.05: return [SW(0)] * len(P)
    return [((p[0] + .95) / 1.9 * .5, .70 + min(1, max(0, (p[2] - 2.25) / .65)) * .10) for p in P]
def uv_rwe(P, n):
    up = n[1] > 0 if abs(n[1]) > .15 else n[2] > 0
    v = lambda p: .70 + (1 - min(1, max(0, ((-p[2] - 2.22) + (p[1] - .76)) / .62))) * .10
    return [((.5 + (p[0] + .52) / 1.04 * .25) if up else (.75 + (.52 - p[0]) / 1.04 * .25), v(p)) for p in P]
def uv_plate(z0, y0, w, h, uo):
    def f(P, n):
        c = sum(p[0] for p in P) / len(P); left = c > 0; outer = (n[0] > 0) == left
        k = (0 if left else 1) if outer else (uo - uo / .25 * 0 and 0)
        base = uo + (.125 * k) if outer else (.5 if uo == 0 else .625)
        o = []
        for p in P:
            a = min(1, max(0, (z0 - p[2]) / w)); see_left = (n[0] > 0)          # se mira desde +X: el morro queda a la izquierda
            o.append((base + (a if see_left else 1 - a) * .125, .80 + min(1, max(0, (y0 - p[1]) / h)) * .12))
        return o
    return f
uv_rwp = uv_plate(-2.06, .98, .68, .66, 0); uv_fwp = uv_plate(2.90, .37, .70, .36, .25)
def uv_helmet(c):
    def f(P, n):
        a = [math.atan2(p[0] - c[0], p[2] - c[2]) / (2 * math.pi) for p in P]
        if max(a) - min(a) > .5: a = [x + 1 if x < 0 else x for x in a]
        return [((x % 1.0001 if max(a) <= 1 else x) * 0 + (x + .5) * .5 * .996 if x <= .5 else .499, .925 + (1 - min(1, max(0, (math.asin(max(-1, min(1, (p[1]-c[1]) / (1e-6 + math.dist(p, c))))) / math.pi + .5)))) * .07) for x, p in zip(a, P)]
    return f

class Car:
    def __init__(s, kind):
        s.kind = kind; s.F1 = kind == 'f1'; s.F = car_body.body_f1() if s.F1 else car_body.body_f2()
        s.xf, s.xr, s.wf, s.wr = (.81, .7625, .28, .375) if s.F1 else (.7975, .755, .305, .39)
        s.zf, s.zr = (1.8, -1.8) if s.F1 else (1.26, -1.875)      # F2: batalla real, 3,135 m
        s.cache = {}
    # ---------------------------------------------------------------- infraestructura
    def begin(s, q):
        s.q = q; s.HERO = q == 'hero'; s.HI = q in ('hero', 'hi'); s.MID = q == 'mid'; s.FAR = q == 'far'; s.parts = []; s.dp = 'body'
        s.k = {'hero': 2.0, 'hi': 1.0, 'mid': .5, 'far': .25}[q]
    def S(s, n, m=2): return max(m, int(round(n * s.k)))
    def add(s, role, vf, part='body', uv=None, N=None): s.parts.append(dict(role=role, V=np.asarray(vf[0], float), F=vf[1], part=s.dp if part == 'body' else part, uv=uv, N=N))
    def both(s, role, vf, part=('body', 'body'), uv=None):
        s.add(role, vf, part[0], uv); s.add(role, mirror(vf), part[1], uv)
    def sdf(s, key, make, tris, sym=False):
        """pieza SDF: malla densa en caché + diezmado al LOD, normales del campo"""
        if key not in s.cache: F = make(); s.cache[key] = (F, F.mesh())
        F, (V, Q) = s.cache[key]; o = mesh_obj('t', V, Q); decimate(o, tris[('hero', 'hi', 'mid', 'far').index(s.q)], sym)
        V, Q = data_of(o); me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me); return V, Q, F.n(V)
    def add_sdf(s, role, key, make, tris, part='body', uv=None, sym=False, mir=False):
        if tris[('hero', 'hi', 'mid', 'far').index(s.q)] <= 0: return
        V, Q, N = s.sdf(key, make, tris, sym); s.add(role, (V, Q), part, uv, N)
        if mir: s.add(role, mirror((V, Q)), part, uv, N * np.array([-1, 1, 1]))
    # ---------------------------------------------------------------- carrocería
    def body(s):
        F = s.F; T = dict(hero=(70000, 7000), hi=(9500, 800), mid=(3700, 330), far=(200, 0))[s.q]
        if 'body' not in s.cache:
            V, Q = F.mesh(); Q = np.array([(q if len(q) == 4 else (q[0], q[1], q[2], q[2])) for q in Q]); in_v = F.d0.d(V) < -.011
            # el borde pintura/interior se ajusta a la isolínea para que no quede en zigzag
            fi = in_v[Q].sum(1) >= 2; b = np.zeros(len(V), bool); b[np.unique(Q[fi])] = True; c = np.zeros(len(V), bool); c[np.unique(Q[~fi])] = True; b &= c; P = V[b]
            for _ in range(6):
                n = F.n(P); g = F.d0.n(P); g -= n * (g * n).sum(1)[:, None]; L = np.maximum((g * g).sum(1), .15)[:, None]
                P = P - g * np.clip(F.d0.d(P) + .011, -.004, .004)[:, None] / L
            V[b] = F.snap(P, 2); tl = lambda A: [tuple(dict.fromkeys(int(i) for i in f)) for f in A]
            def sub(A):
                u = np.unique(A); m = np.full(len(V), -1); m[u] = np.arange(len(u)); return V[u], tl(m[A])
            s.cache['body'] = (sub(Q[~fi]), sub(Q[fi]), (V, tl(Q)))
        out, cav, allm = s.cache['body']
        def lod(vf, t):
            o = mesh_obj('t', *vf); decimate(o, t); V, Q = data_of(o); me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me); return V, Q
        if s.FAR: vf = lod(allm, T[0]); s.add('paint', vf, uv=uv_body, N=F.n(vf[0])); return
        vf = lod(out, T[0]); s.add('paint', vf, uv=uv_body, N=F.n(vf[0])); vf = lod(cav, T[1]); s.add('trim:matte', vf, N=F.n(vf[0]))
    def surf(s, x, z, y0=1.1):
        P, h = s.F.cast(np.array([[x, y0, z]]), (0, -1, 0), 1.1, .004); return s.F.snap(P)[0], s.F.n(P)[0]
    def surf_side(s, y, z, x0=1.0):
        P, h = s.F.cast(np.array([[x0, y, z]]), (-1, 0, 0), 1.0, .004); return s.F.snap(P)[0], s.F.n(P)[0]
    def louvres(s, n, a, b, da, db, side=False, w=.02, h=.009):
        """branquias de refrigeración: n lamas entre los puntos a y b (x,z ó y,z), desplazadas da/db por lama"""
        m = 12 if s.HERO else 4; f = s.surf_side if side else s.surf
        for i in range(n):
            p0 = np.array(a, float) + np.array(da) * i; p1 = np.array(b, float) + np.array(db) * i; A, D = [], []
            for t in np.linspace(0, 1, m + 1):
                q = p0 + (p1 - p0) * t; P, N = f(q[0], q[1]); e = math.sin(min(1, max(0, t)) * math.pi) ** .4 if 0 < t < 1 else 0
                back = np.array([0, 0, -1.]) - N * N.dot([0, 0, -1.]); back /= np.linalg.norm(back)
                A.append([P + N * .0012, P + N * (.0015 + h * .55 * e) + back * w * .5, P + N * (.0015 + h * e) + back * w])
                D.append([P + N * .0016 + back * w * .75, P + N * .0016 + back * w * 1.75 * (.35 + .65 * e)])
            s.both('paint', shell(A, .003), uv=lambda P, n: [SW(3)] * len(P)); s.both('trim:matte', shell(D, .0008))
    # ---------------------------------------------------------------- alerón delantero
    def front_wing(s):
        F1 = s.F1; tip = lambda x: ss(.45, .9, abs(x))
        if F1:   # 2026: plano principal + 2 flaps, recogido hacia dentro de la placa
            inn = lambda x: ss(.32, .06, abs(x))
            els = [(0, lambda x: dict(y=.098 - .026*ss(.05, .3, abs(x)) + .02*tip(x), z=2.90 - .05*abs(x) - .085*abs(x)**2, c=.265 - .03*tip(x), p=.05 + .05*tip(x)), .085, .05),
                   (.072, lambda x: dict(y=.108 + .034*tip(x) + .01*inn(x), z=2.655 - .04*abs(x) - .1*abs(x)**2, c=.185 - .02*tip(x), p=.26 + .16*tip(x) - .12*inn(x)), .08, .075),
                   (.082, lambda x: dict(y=.16 + .055*tip(x) + .006*inn(x), z=2.495 - .04*abs(x) - .11*abs(x)**2, c=.16 - .02*tip(x), p=.5 + .18*tip(x) - .2*inn(x)), .08, .085)]
            xe = lambda z: .905 - .035*ss(2.45, 2.85, z); z0, z1 = 2.835, 2.265; ytop = lambda z: .115 + .235*ss(2.83, 2.42, z) - .055*ss(2.34, 2.262, z); ybot = lambda z: .034
        else:    # F2: plano principal casi recto y dos flaps sencillos de cuerda constante
            els = [(0, lambda x: dict(y=.085 + .012*tip(x), z=2.88 - .1*abs(x), c=.27, p=.05), .1, .04),
                   (.085, lambda x: dict(y=.118 + .022*tip(x), z=2.63 - .1*abs(x), c=.17, p=.3 + .08*tip(x)), .1, .06),
                   (.3, lambda x: dict(y=.175 + .03*tip(x), z=2.485 - .1*abs(x), c=.135, p=.52 + .08*tip(x)), .1, .07)]
            xe = lambda z: .925 + 0*z; z0, z1 = 2.86, 2.27; ytop = lambda z: .15 + .15*ss(2.84, 2.55, z); ybot = lambda z: .035
        N = 16 if s.HERO else s.S(7, 4); uv = uv_fwe
        for i, (x0, fn, th, ca) in enumerate(els):
            if s.FAR and i == 1: continue
            st = span(x0, xe(2.6) - .004, s.S(16, 4), fn); vf = wing(st, airfoil(N, th, ca))
            s.both('carbon' if i == 0 and not s.FAR else 'paint', vf, ('fwl', 'fwr'), uv)
            if s.HI and i:   # Gurney del borde de salida
                st2 = [dict(x=q['x'], y=q['y'] + math.sin(q['p'])*q['c'] + .004, z=q['z'] - math.cos(q['p'])*q['c'] + .001) for q in st[1:-1]]
                P = [[(q['x'], q['y'] - .004, q['z']), (q['x'], q['y'] + .005, q['z'] - .001)] for q in st2]; s.both('carbon', shell(P, .0022), ('fwl', 'fwr'))
        # placa lateral curvada con salida de aire hacia fuera
        nz, ny = s.S(14, 4), s.S(6, 2); P = []
        for i in range(nz + 1):
            t = (1 - math.cos(i/nz*math.pi))/2; z = z0 + (z1 - z0)*t; row = []
            for j in range(ny + 1):
                v = j/ny; y = lerp(ybot(z), ytop(z), v); row.append((xe(z) + (.022*v**2*ss(2.7, 2.3, z) if F1 else 0) - (.012*(1-v)**2 if F1 else 0), y, z))
            P.append(row)
        s.both('paint', shell(P, .011 if s.HI else .013), ('fwl', 'fwr'), uv_fwp)
        if not s.FAR:   # zapata exterior: túnel curvado hacia arriba
            P = []
            for i in range(nz + 1):
                z = lerp(z0 - .03, z1 + .015, i/nz); a = .012 + .045*ss(z0 - .1, z1 + .05, z); w = (.95 - xe(z)) * (.45 + .55*ss(z0, z0 - .18, z)) if F1 else .03
                P.append([(xe(z) - .01 + (w + .01)*u, .036 + a*math.sin(u*math.pi*.62), z) for u in np.linspace(0, 1, s.S(4, 2) + 1)])
            s.both('carbon', shell(P, .007), ('fwl', 'fwr'))
        if s.HI:
            if F1:  # plano de inmersión exterior y deflector vertical bajo el flap
                P = [[(xe(2.6) + .008 + .042*u, .088 + .06*t + .018*u, 2.70 - .30*t - .02*u) for u in np.linspace(0, 1, 4)] for t in np.linspace(0, 1, s.S(8))]
                s.both('carbon', shell(P, .005), ('fwl', 'fwr'))
                for x in (.42, .66):
                    P = [[(x - .02*t, .052 + .03*v + .02*t, 2.80 - .21*t) for v in (0, .5, 1)] for t in np.linspace(0, 1, 6)]; s.both('carbon', shell(P, .003), ('fwl', 'fwr'))
            # soportes entre elementos y ajustadores de flap
            for x in ((.3, .6, .8) if F1 else (.34, .72)):
                a, b, c = els[0][1](x), els[1][1](x), els[2][1](x)
                P = [[(x, lerp(a['y'] + .02, c['y'] + .055*v + .01, t) - .004, lerp(a['z'] - a['c']*.72, c['z'] - c['c']*.55, t)) for v in (0, .5, 1)] for t in np.linspace(0, 1, 6)]
                s.both('trim:metal', shell(P, .0028), ('fwl', 'fwr'))
        if not s.FAR:   # pilones del morro
            P = [[(lerp(.05, .042, v), lerp(.105, .185 - .02*t, v), lerp(2.80, 2.60, t) - .02*v) for v in np.linspace(0, 1, 4)] for t in np.linspace(0, 1, s.S(6, 2) + 1)]
            s.both('carbon', shell(P, .011), ('fwl', 'fwr'))
    # ---------------------------------------------------------------- alerón trasero
    def rear_wing(s):
        F1 = s.F1; xs = .515 if F1 else .475; N = s.S(10, 4); p = 'rw'
        dip = lambda x: ss(.2, .46, abs(x))
        if F1:
            els = [(lambda x: dict(y=.79 + .018*dip(x), z=-2.235, c=.235 - .02*dip(x), p=.16), .13, .075), (lambda x: dict(y=.858 + .008*dip(x), z=-2.452, c=.145, p=.62), .11, .08), (lambda x: dict(y=.908, z=-2.558, c=.088, p=.95), .11, .08)]
            fr = lambda v: -2.22 + .1*ss(.42, 0, v) * -1.0 + .09*ss(.45, 1, v) - .1*ss(.9, 1.0, v)**2; bk = lambda v: -2.695 + .09*ss(.38, 0, v) - 0*v + .035*ss(.93, 1, v)**2
            y0, y1 = .345, .982; xi = lambda v: xs - .05*ss(.45, 0, v) - .012*ss(.8, 1, v)**2
        else:
            els = [(lambda x: dict(y=.80, z=-2.27, c=.25, p=.2), .14, .08), (lambda x: dict(y=.885, z=-2.505, c=.16, p=.72), .12, .08)]
            fr = lambda v: -2.23 + .02*ss(.9, 1, v)*-1; bk = lambda v: -2.68 + .1*ss(.35, 0, v); y0, y1 = .50, .985; xi = lambda v: xs + 0*v
        for i, (fn, th, ca) in enumerate(els):
            s.add('paint', wing(span(-xs + .003, xs - .003, s.S(16, 2 if s.FAR else 4), fn), airfoil(N, th, ca)), p, uv_rwe)
        if s.HI:
            f = els[-1][0]; P = []
            for x in np.linspace(-xs + .006, xs - .006, s.S(12)):
                q = f(x); P.append([(x, q['y'] + math.sin(q['p'])*q['c'] - .002 + .014*v, q['z'] - math.cos(q['p'])*q['c'] + .003 - .004*v) for v in (0, 1)])
            s.add('carbon', shell(P, .0025), p)
        ny, nz = s.S(14, 4), s.S(9, 2); P = [[(xi(v), lerp(y0, y1, v), lerp(fr(v), bk(v), (1 - math.cos(j/nz*math.pi))/2)) for j in range(nz + 1)] for v in [(1 - math.cos(i/ny*math.pi))/2 for i in range(ny + 1)]]
        s.both('paint', shell(P, .012), (p, p), uv_rwp)
        if s.HI:   # ranuras de alivio en la placa: lamas finas
            for k in range(3 if F1 else 2):
                z = -2.60 - .0*k; yy = .63 - .045*k; P = [[(xs + .009, yy + .02*t, z + .14 - .2*t - .012*v) for v in (0, 1)] for t in np.linspace(0, 1, 6)]
                s.both('trim:matte', shell(P, .003), (p, p))
        if s.FAR: return
        # pilones en cuello de cisne con sección alar
        px = .07 if F1 else 0
        path = catmull([(px, .40, -2.30), (px, .56, -2.335), (px, .74, -2.36), (px, .835, -2.335), (px, .845, -2.29), (px, .815, -2.275)] if F1 else [(px, .42, -2.33), (px, .6, -2.36), (px, .815, -2.4)], s.S(14, 5))
        sec = ell(.007, .036 if F1 else .055, s.S(10, 6)); sw = sweep(path, sec, up=(1, 0, 0) if False else (0, 0, 1), scale=lambda t: (1, 1.25 - .45*t))
        # 'up' = z: la cuerda queda longitudinal
        (s.both('carbon', sw, (p, p)) if F1 else s.add('carbon', sw, p))
        if s.F1 is False:   # F2: ala inferior (beam wing) simple
            s.add('carbon', wing(span(-xs + .01, xs - .01, s.S(8), lambda x: dict(y=.52, z=-2.36, c=.15, p=.3)), airfoil(N, .12, .07)), p)
    # ---------------------------------------------------------------- suelo, tablas, difusor
    def floor(s):
        F1 = s.F1
        edge = curve([(1.06, .16), (1.0, .30), (.9, .46), (.75, .60), (.55, .715), (.3, .772), (0, .785), (-.6, .785), (-1.1, .77), (-1.3, .715), (-1.42, .6), (-1.55, .555), (-2.4, .53)] if F1 else
                     [(1.0, .2), (.92, .42), (.8, .6), (.6, .70), (.3, .73), (-.6, .73), (-1.15, .715), (-1.32, .62), (-1.45, .545), (-2.4, .5)], .035)
        rise = lambda z: (.235 if F1 else .2) * ss(-1.5, -2.62, z) ** 1.15 * 1.35
        z1, nz, nx = -2.42, s.S(34, 7), s.S(9, 2); zz = np.concatenate([np.linspace(1.06, -1.0, int(nz*.55)), np.linspace(-1.0, z1, nz - int(nz*.55) + 1)[1:]]); P = []
        for z in zz:
            e = float(edge(z)); row = []
            for u in np.linspace(-1, 1, 2*nx + 1):
                x = e * np.sign(u) * abs(u) ** .85; a = abs(u); curl = .028 * ss(.86, 1, a) * ss(.75, .35, z) * ss(-1.35, -1.15, z)
                row.append((x, .078 + curl + rise(z) + .03*ss(.8, 1.06, z), z))
            P.append(row)
        s.add('carbon', shell(P, .012))
        if s.FAR: return
        s.add('trim:gold' if False else 'trim:matte', box((0, .055, -.25), (.15, .012, 1.22), .004))   # plancha
        # ala de borde de suelo, separada por una ranura
        for (za, zb, yy) in ([(.35, -.42, .125), (-.46, -1.16, .118)] if F1 else [(.3, -1.0, .115)]):
            P = [[(float(edge(z)) + .006 + .034*u, yy - .03*(1 - u) + .012*math.sin(u*2.6) + .012*t, z) for u in np.linspace(0, 1, s.S(4, 2) + 1)] for t, z in [(t, lerp(za, zb, t)) for t in np.linspace(0, 1, s.S(10, 3))]]
            s.both('carbon', shell(P, .006))
        if s.HI and F1:
            for z in (.1, -.2, -.62, -.95): s.both('trim:metal', strut((float(edge(z)) - .03, .10, z), (float(edge(z)) + .03, .125, z), .005, .02, 3))
        # tablas verticales delante del pontón ("inwash"): 2 placas + 3 lamas horizontales
        if F1:
            nb, m = s.S(9, 3), s.S(4, 2)
            P = [[(lerp(.615, .775, t) + .012*math.sin(v*3.1), .09 + v*lerp(.17, .30, ss(0, .5, t)) * (1 - .3*ss(.75, 1, t)), lerp(1.02, .47, t) - .05*v) for v in np.linspace(0, 1, m + 1)] for t in np.linspace(0, 1, nb + 1)]
            s.both('carbon', shell(P, .008))
            for k in range(3 if s.HI else 1):
                y = .165 + k*.062; P = [[(lerp(.66, .775, t) + .055*(u - .1), y + .016*u + .02*t, lerp(.90 - .03*k, .50, t)) for u in np.linspace(0, 1, 3)] for t in np.linspace(0, 1, s.S(7, 3))]; s.both('carbon', shell(P, .005))
            for k in range(3 if s.HI else 0):  # vallas de entrada de los túneles
                P = [[(lerp(.24 + .11*k, .27 + .13*k, t), .085 + v*(.115 - .012*k)*math.sin(min(1, t*1.6 + .12)*math.pi/2), lerp(1.12 - .06*k, .55, t)) for v in (0, .5, 1)] for t in np.linspace(0, 1, s.S(8))]; s.both('carbon', shell(P, .005))
        else:
            for k in range(2 if s.HI else 0):
                P = [[(lerp(.36 + .2*k, .45 + .2*k, t), .085 + v*.13*math.sin(min(1, t*1.5 + .15)*math.pi/2), lerp(1.0 - .1*k, .5, t)) for v in (0, .5, 1)] for t in np.linspace(0, 1, s.S(7))]; s.both('carbon', shell(P, .006))
        # difusor: derivas y paredes
        for x, h in ([(.52, .05), (.335, 0), (.17, 0)] if F1 else [(.49, .03), (.25, 0)]):
            if x < .5 and not s.HI: continue
            P = [[(x*(1 + .0*t), lerp(.045 + .02*t, .078 + rise(z) + h*ss(0, .4, t) - .002, v), z) for v in np.linspace(0, 1, 3)] for t, z in [(t, lerp(-1.56, z1 - .01, t)) for t in np.linspace(0, 1, s.S(8, 3))]]
            s.both('carbon', shell(P, .006 if x < .5 else .01))
        if s.HI:   # Gurney del difusor
            P = [[(x, .078 + rise(z1) + .004 + .02*v, z1 + .004 - .004*v) for v in (0, 1)] for x in np.linspace(-.5, .5, s.S(8))]; s.add('carbon', shell(P, .003))
            # tornillería visible en suelo y borde
            for z in np.arange(.2, -1.1, -.22): s.both('trim:metal', lathe([(0, .0025), (.006, .002), (.007, 0)], 6 if not s.HERO else 12, 'y', (float(edge(z)) - .055, .085 + .001, z)))
    # ---------------------------------------------------------------- halo, habitáculo y piloto
    def halo(s):
        zf, yb = (.60, .652) if s.F1 else (.60, .665)
        def mk():
            G = Grid((-.026, .56, -.56), (.42, 1.0, .74), .0065); d = None
            ring = catmull([(0, .915, .33), (.10, .915, .305), (.205, .905, .215), (.272, .885, .06), (.295, .855, -.13), (.292, .79, -.30), (.283, .70, -.42), (.27, .60, -.52)], 40); baja = 0 if s.F1 else .028; ring[:, 1] -= baja*ss(.62, .84, ring[:, 1])
            for a, b in zip(ring[:-1], ring[1:]):
                q = capsule(G, a, b, .0235); d = q if d is None else np.minimum(d, q)
            # carenado: afila la parte trasera del tubo
            pil = None; path = catmull([(0, .912 - baja, .335), (0, .895 - baja, .40), (0, .80 - baja*.6, .505), (0, yb, zf), (0, yb - .06, zf + .05)], 18); g = Grid.__new__(Grid); g.__dict__ = dict(G.__dict__); g.X = G.X / .5
            for a, b in zip(path[:-1], path[1:]):
                q = capsule(g, a, b, .036) * .62; pil = q if pil is None else np.minimum(pil, q)
            d = smin(d, pil, .05); foot = ellipsoid(G, (.279, .668, -.42), (.034, .042, .13)); d = smin(d, foot, .06)
            return Field(G, blur(d.astype(F32), .8), True)
        s.add_sdf('paint', 'halo', mk, (9000, 1900, 420, 90), uv=lambda P, n: [SW(2)] * len(P), sym=True)
        if s.HI:
            for z, sx in ((-.36, 1), (-.45, 1)): s.both('trim:metal', lathe([(0, .004), (.007, .003), (.008, 0)], 8, 'x', (.327 if s.F1 else .327, .685, z)))
    def driver(s):
        s.dp = 'drv'; s._driver(); s.dp = 'body'      # 'drv' = piloto (se puede ocultar) · 'stw' = volante (gira)
    def _driver(s):
        c = (0, .80, -.045)
        def helm():
            G = Grid((-.02, .62, -.26), (.17, .97, .17), .0045)
            d = ellipsoid(G, (0, .808, -.05), (.126, .134, .142)); chin = ellipsoid(G, (0, .752, .035), (.092, .066, .083)); d = smin(d, chin, .09)
            d = smax(d, .690 - G.Y, .035)
            # boca de ventilación, nervios superiores y alerón trasero
            d = smax(d, -rbox(G, (0, .728, .118), (.034, .008, .02), .006), .006)
            d = smin(d, rbox(G, (0, .893, -.158), (.062, .008, .034), .007, rx=-.42), .045)   # alerón posterior integrado
            d = smax(d, -rbox(G, (.052, .926, .035), (.011, .010, .020), .005), .006)          # tomas superiores
            # hueco de la visera
            return Field(G, blur(d.astype(F32), .7), True)
        s.add_sdf('paint', 'helm', helm, (12000, 1500, 420, 110), uv=uv_helmet(c), sym=True)
        F = s.cache['helm'][0]; m, k = s.S(18, 5), s.S(6, 2); cc = np.array([0, .800, -.03]); P = []
        off = .0026
        for a in np.linspace(-1.28, 1.28, m + 1):
            row = []
            for e in np.linspace(-.10, .33, k + 1):
                e2 = e * (1 - .28*(a/1.28)**2) + .02; D = np.array([math.sin(a)*math.cos(e2), math.sin(e2), math.cos(a)*math.cos(e2)]); Q, _ = F.cast((cc + D*.3)[None], -D, .3, .003); row.append(Q[0] + D*off)
            P.append(row)
        s.add('trim:visor', shell(P, .003 if not s.FAR else .004))
        if s.HI:   # junta de la visera y anclajes
            P = np.array(P); loop = np.concatenate([P[:, 0], P[-1, 1:], P[::-1, -1][1:], P[0, ::-1][1:-1]]); s.add('trim:rubber', sweep(loop, ell(.0032, .0032, 6), closed=True))
            s.both('trim:alu', lathe([(0, .006), (.010, .005), (.012, 0)], s.S(8, 6), 'x', (P[-1, k//2][0] + .0005, P[-1, k//2][1], P[-1, k//2][2] - .006)))
        if s.FAR: return
        # torso, brazos y guantes al volante
        def suit():
            G = Grid((-.026, .40, -.32), (.262, .76, .46), .0075); X = G
            d = ellipsoid(G, (0, .53, -.12), (.205, .17, .13)); d = smin(d, capsule(G, (.05, .655, -.10), (.165, .635, -.08), .062, .06), .06)
            d = smin(d, capsule(G, (.18, .62, -.05), (.215, .53, .14), .052, .044), .04); d = smin(d, capsule(G, (.215, .53, .14), (.145, .605, .335), .042, .033), .03)
            d = smin(d, capsule(G, (0, .64, -.07), (0, .72, -.05), .062, .058), .04); return Field(G, blur(d.astype(F32), .8), True)
        s.add_sdf('trim:suit', 'suit', suit, (9000, 750, 160, 0), sym=True)
        def glove():
            G = Grid((.06, .53, .27), (.22, .72, .45), .0045); d = capsule(G, (.145, .605, .335), (.128, .632, .352), .036, .034)
            for j, y in enumerate((.612, .632, .652, .672)): d = smin(d, capsule(G, (.150, y, .362 + .0*j), (.112, y + .002, .376), .0115, .0105), .012)
            d = smin(d, capsule(G, (.115, .655, .345), (.105, .69, .362), .012, .011), .012); return Field(G, blur(d.astype(F32), .6))
        if s.HI: s.add_sdf('trim:red', 'glove', glove, (3600, 320, 0, 0), mir=True)
        # reposacabezas en U (tres almohadillas fundidas)
        s.dp = 'body'
        def pad():
            G = Grid((-.026, .58, -.44), (.262, .76, .20), .0065); d = rbox(G, (0, .665, -.335), (.2, .062, .06), .035); d = smin(d, rbox(G, (.193, .672, -.10), (.034, .042, .26), .028), .06)
            return Field(G, blur(d.astype(F32), .8), True)
        s.add_sdf('trim:rubber', 'pad', pad, (6000, 520, 160, 0), sym=True)
        if not s.HI: return
        # HANS y arneses
        s.dp = 'drv'
        hans = catmull([(.075, .615, .055), (.09, .665, -.01), (.105, .697, -.09), (.075, .725, -.155), (0, .735, -.172)], s.S(9)); s.both('carbon', sweep(hans, ell(.024, .006, s.S(6, 6))))
        for x, y0, y1 in ((.062, .70, .50),):
            P = [[(x + .02*t + w, .0, .0) for w in (-.024, 0, .024)] for t in np.linspace(0, 1, s.S(8))]; Fs = s.cache['suit'][0]
            for i, t in enumerate(np.linspace(0, 1, s.S(8))):
                for j in range(3):
                    xx = P[i][j][0]; o = np.array([[xx, lerp(y0, y1, t), .32]]); q, _ = Fs.cast(o, (0, 0, -1), .5, .004); P[i][j] = (xx, q[0][1], q[0][2] + .005)
            s.both('trim:red', shell(P, .003))
        # volante con pantalla, botonera y ruletas
        s.dp = 'stw'
        R = rotm(rx=.30); O = np.array([0, .640, .392]); W = lambda vf: (np.asarray(vf[0]) @ R.T + O, vf[1])
        def wheel():
            G = Grid((-.026, -.075, -.03), (.17, .075, .03), .0032); d = rbox(G, (0, .004, 0), (.112, .05, .011), .010); d = smax(d, -capsule(G, (0, -.085, 0), (0, -.075, 0), .045), .02)
            d = smin(d, capsule(G, (.126, .05, -.002), (.132, -.048, .004), .0165), .012); return Field(G, blur(d.astype(F32), .7), True)
        V, Q, N = s.sdf('wheel', wheel, (7000, 520, 0, 0), True); V, Q = W((V, Q)); s.add('carbon', (V, Q), N=N @ R.T)
        s.add('trim:screen', W(box((0, .02, -.0125), (.046, .026, .003), .002)))
        k = 0
        for x, y in ((.066, .038), (.083, .018), (.066, .012), (.088, -.008), (.062, -.018), (.03, -.026), (.012, -.026)):
            for sx in (1, -1):
                s.add('trim:' + ('red', 'yellow', 'white', 'alu', 'gold')[k % 5], W(lathe([(0, -.0185), (.0045, -.018), (.0055, -.011)], s.S(6, 6), 'z', (sx*x, y, 0)))); k += 1
        s.dp = 'body'; s.add('trim:metal', strut((0, .635, .40), (0, .56, .60), .03, .03, 5))
    # ---------------------------------------------------------------- retrovisores, cámaras, antenas
    def mirrors_cams(s):
        cx, cy, cz = (.615, .755, .47) if s.F1 else (.56, .775, .42)
        def mk():
            G = Grid((cx - .13, cy - .06, cz - .08), (cx + .13, cy + .06, cz + .09), .0045); t = np.clip((G.Z - cz)/.07, 0, 1); v = (G.Y - cy - .012*((G.X - cx)/.1)) / (.034*(1 - .55*t**2)); u = (G.X - cx) / (.104*(1 - .16*t**1.6))
            d = smax(G.nd(sup(u, v, 3.4) - 1), np.maximum(G.Z - cz - .058, cz - .035 - G.Z), .03); d = smax(d, -np.maximum(G.nd(sup(u/.91, v/.80, 3.4) - 1), G.Z - cz + .026), .004); return Field(G, blur(d.astype(F32), .6))
        if s.FAR: return
        s.add_sdf('paint', 'mir', mk, (3600, 560, 110, 0), uv=lambda P, n: [SW(2)] * len(P), mir=True)
        P = [[(cx + a*.092, cy + b*.0255 + .012*a*.92, cz - .0262 + .003*(a*a)) for a in np.linspace(1, -1, s.S(6))] for b in (-1, 0, 1)]; s.both('trim:glass', shell(P, .002))
        q, _ = s.surf(cx - .02, cz - .06); s.both('carbon', strut(q - np.array([0, .01, 0]), (cx + .005, cy - .022, cz + .005), .009, .05, 4, segs=1))
        if s.HI:
            W = .31; s.both('carbon', strut((W - .04, .655, cz - .1), (cx - .08, cy - .012, cz), .007, .038, 4))
        # cámara superior con montante
        top = float(s.F.cast(np.array([[0, 1.2, -.45]]), (0, -1, 0), 1, .004)[0][0][1])
        def cam():
            G = Grid((-.026, top - .02, -.60), (.075, top + .075, -.32), .0045); d = rbox(G, (0, top + .034, -.455), (.046, .018, .062), .016); d = smin(d, rbox(G, (0, top + .006, -.46), (.014, .03, .05), .012), .025); return Field(G, blur(d.astype(F32), .7), True)
        s.add_sdf('paint', 'tcam', cam, (2600, 420, 80, 0), uv=lambda P, n: [SW(5)] * len(P), sym=True)
        if s.HI:
            for sx in (1, -1): s.add('trim:gloss', lathe([(0, .0665), (.008, .066), (.010, .060)], s.S(8), 'z', (sx*.022, top + .034, -.455)))
            z = 1.18; q, n = s.surf(0, z); s.add('trim:gloss', strut(q, q + np.array([0, .085, -.02]), .003, .022, 3))                         # antena
            q, n = s.surf(0, 2.2); s.add('trim:metal', strut(q, q + np.array([0, .05, 0]), .004, .012, 3)); s.add('trim:metal', lathe([(0, .035), (.0035, .034), (.0045, -.03), (0, -.034)], 8, 'z', tuple(q + np.array([0, .053, .0]))))
            for sx in (1, -1):      # cámaras del morro
                y, z = .42, 1.90; q, n = s.surf_side(y, z); V, Fc = lathe([(0, .055), (.010, .052), (.0155, .035), (.016, -.03), (.010, -.052), (0, -.055)], s.S(9), 'z', (q[0] + .034, y, z)); vf = (V, Fc)
                vf = join(vf, strut((q[0] - .01, y, z), (q[0] + .03, y, z), .008, .035, 4)); s.add('trim:gloss', vf if sx > 0 else mirror(vf))
    # ---------------------------------------------------------------- suspensión, frenos, trasera
    def suspension(s):
        s.dp = 'susp'; s._suspension(); s.dp = 'body'      # el juego dobla estos brazos con el recorrido de cada rueda
    def _suspension(s):
        if s.FAR: return
        F1 = s.F1; n = s.S(5, 3); r = 'carbon'; hx = s.xf - s.wf/2 - .012; Z = s.zf; W = lambda z, y: float(s.surf_side(y, z)[0][0]) - .012; t, c = (.017, .062) if F1 else (.02, .04)
        hu, hl = (hx + .02, .485, Z), (hx + .035, .215, Z)
        L = [((W(Z + .33, .36), .365, Z + .33), hu), ((W(Z - .38, .50), .50, Z - .38), hu), ((W(Z + .28, .285), .285, Z + .28), hl), ((W(Z - .40, .31), .31, Z - .40), hl)]
        for a, b in L: s.both(r, strut(a, b, t, c, n, 1.12, .85))
        s.both(r, strut((W(Z - .08, .455), .455, Z - .08), (hx + .01, .262, Z), t*1.05, c*.72, n)); s.both(r, strut((W(Z + .18, .335), .335, Z + .18), (hx + .02, .34, Z + .13), t*.85, c*.7, n))
        if s.HI:   # rótulas y mangueta
            for a, b in L: s.both('trim:metal', lathe([(0, .012), (.011, .009), (.014, 0), (.011, -.009), (0, -.012)], s.S(6, 6), 'x', b))
            s.both('trim:alu', strut((hx + .03, .19, Z), (hx + .02, .51, Z), .03, .07, 5))
        # toma de freno delantera: conducto hueco
        def scoop(x, y, z, w, h, L0, sx=1):
            m = s.S(12, 8); a = np.arange(m)/m*2*np.pi; sec = np.stack([np.sign(np.cos(a))*np.abs(np.cos(a))**.6*w, np.sign(np.sin(a))*np.abs(np.sin(a))**.6*h], 1); P = []
            for q in np.linspace(0, 1, s.S(4, 2) + 1): k = 1 - .25*q; P.append([(x + p[0]*k + .03*q, y + p[1]*k, z - L0*q - .2*p[1]*(1 - q)) for p in np.vstack([sec, sec[:1]])])
            return shell(P, .004)
        s.both('carbon', scoop(hx - .045, .355, Z + .19, .034, .085 if F1 else .06, .16)); s.both('trim:matte', box((hx - .03, .355, Z + .05), (.03, .07, .012), .004))
        zr = s.zr; rx = s.xr - s.wr/2 - .012; hu, hl = (rx + .02, .50, zr), (rx + .03, .205, zr)
        L = [((.15, .46, zr + .33), hu), ((.09, .455, zr - .17), hu), ((.19, .235, zr + .36), hl), ((.11, .235, zr - .19), hl)]
        for a, b in L: s.both(r, strut(a, b, t, c*1.05, n, 1.15, .85))
        s.both(r, strut((.15, .24, zr + .20), (rx, .47, zr + .02), t, c*.7, n)); s.both(r, strut((.09, .35, zr - .22), (rx + .02, .34, zr - .13), t*.8, c*.6, n))
        s.both('trim:metal', strut((.08, .36, zr), (rx + .02, .36, zr), .038, .038, n))                    # palier
        if s.HI:
            s.both('trim:alu', strut((rx + .03, .18, zr), (rx + .02, .52, zr), .03, .07, 5))
            for k in range(3 if F1 else 1):       # aletas del conducto trasero
                st = [dict(x=rx - .10*(1 - u), y=.27 + .13*k + .02*u, z=zr + .17 - .02*k, c=.17, p=.18 + .12*k) for u in np.linspace(0, 1, 4)]; s.both('carbon', wing(st, airfoil(n, .08, .07)))
        s.both('carbon', scoop(rx - .04, .39, zr + .23, .03, .07, .15))
    def rear_end(s):
        F1 = s.F1; n = s.S(14, 6)
        if s.FAR: s.add('carbon', box((0, .35, -2.35), (.07, .07, .28), .01)); return
        def gb():
            G = Grid((-.03, .14, -2.70), (.2, .56, -1.75), .0085); f = curve([(-1.7, .13), (-2.0, .115), (-2.3, .085), (-2.65, .052)], .05); T = curve([(-1.7, .45), (-2.0, .43), (-2.3, .405), (-2.65, .375)], .05); B = curve([(-1.7, .12), (-2.0, .2), (-2.3, .26), (-2.65, .285)], .05)
            d = loft_(G, f, T, B); d = smax(d, -2.655 - G.Z, .02)
            for z in (-1.9, -2.02, -2.14): d = smin(d, smax(loft_(G, lambda q: f(q) + .006, lambda q: T(q) + .006, lambda q: B(q) - .006), np.abs(G.Z - z) - .006, .004), .008)   # nervios
            return Field(G, blur(d.astype(F32), .7), True)
        from car_body import loft_field
        loft_ = lambda G, a, b, c: loft_field(G, a, b, c, lambda q: 3.0 + 0*q)
        s.add_sdf('carbon', 'gb', gb, (5000, 900, 180, 0), sym=True)
        ey, ez, er = (.462, -2.40, .043) if F1 else (.47, -2.36, .036)
        for x in ((0,) if F1 else (0,)):
            s.add('trim:ti', lathe([(er - .012, .12), (er - .003, .10), (er, 0), (er + .002, -.13), (er + .0035, -.133), (er - .001, -.135), (er - .004, -.13), (er - .007, 0)], n, 'z', (x, ey, ez))); s.add('exhaust', lathe([(er - .004, -.001), (0, -.002)], n, 'z', (x, ey, ez - .06)))
            if s.HI: s.add('trim:gold', lathe([(er + .006, .06), (er + .009, .03), (er + .009, -.03), (er + .006, -.045)], n, 'z', (x, ey, ez)))
        # luz de lluvia con marco y luces de las placas
        s.add('trim:matte', box((0, .33, -2.664), (.052, .042, .012), .005)); s.add('light', box((0, .33, -2.677), (.043, .033, .004), .002))
        if s.HI:
            for i in range(4): s.add('trim:matte', box((-.0258 + i*.0172 + .0, .33, -2.6815), (.0009, .033, .0012), 0))
            s.add('trim:metal', sweep(catmull([(.025, .29, -2.62), (.025, .265, -2.68), (-.025, .265, -2.68), (-.025, .29, -2.62)], s.S(8)), ell(.005, .005, 6)))   # argolla de remolque
        xs = .515 if F1 else .475
        s.both('light', box((xs, .80, -2.700 if F1 else -2.686), (.0045, .11, .004), .001), ('rw', 'rw'))
    def details(s):
        if not s.HI: return
        F1 = s.F1
        if F1: s.louvres(8, (.36, -.50), (.56, -.60), (-.010, -.062), (-.019, -.062), w=.026, h=.010); s.louvres(5, (.60, -1.02), (.545, -1.06), (0, -.06), (0, -.06), side=True) if False else None
        else: s.louvres(8, (.40, -.40), (.55, -.44), (-.014, -.068), (-.026, -.068), w=.024, h=.009)
        # aleta de tiburón
    def fin(s):
        F1 = s.F1; za, zb = (-.95, -2.18) if F1 else (-.55, -2.22); h = (lambda t: .075*ss(0, .35, t)*(1 - .35*t)) if F1 else (lambda t: .165*ss(0, .3, t)*(1 - .1*t) + .0)
        n = s.S(14, 4); P = []
        for t in np.linspace(0, 1, n + 1):
            z = lerp(za, zb, t); q, _ = s.surf(0, z); e = q[1] + max(.004, h(t)); P.append([(0, lerp(q[1] - .03, e, v), z - (.02 if F1 else .05)*v*ss(.8, 1, t)) for v in np.linspace(0, 1, s.S(3, 2) + 1)])
        s.add('paint', shell(P, .009 if s.HI else .012), uv=uv_body)
    # ---------------------------------------------------------------- ruedas
    def wheel_far(s):
        for x, z, w in ((s.xf, s.zf, s.wf), (s.xr, s.zr, s.wr)):
            s.both('tyre', lathe([(.21, w*.38), (.30, w*.5), (.345, w*.47), (.36, w*.36), (.36, -w*.36), (.345, -w*.47), (.30, -w*.5), (.21, -w*.38)], 10, 'x', (x, .36, z)))
            s.both('rim', lathe([(0, w*.25), (.21, w*.38)], 10, 'x', (x, .36, z))); s.both('tyre', lathe([(.21, -w*.38), (0, -w*.25)], 10, 'x', (x, .36, z)))
    def build(s, q):
        s.begin(q); s.body(); s.front_wing(); s.rear_wing(); s.floor(); s.halo(); s.driver(); s.mirrors_cams(); s.suspension(); s.rear_end(); s.details(); s.fin()
        if q == 'far': s.wheel_far()
        return s.parts

# ====================================================================== ruedas (espacio unitario: ancho 1 en X, +X = cara exterior)
# atlas propio: v∈[0,.34] goma (perfil exterior→interior), v∈[.34,.40] 16 muestras de metal/carbono, disco radial y anillo aero abajo
def orient_uv(V, F, U):
    v = sum(np.dot(V[f[0]], np.cross(V[f[1]], V[f[2]])) for f in F)
    if v < 0:
        for i, f in enumerate(F): F[i] = f[::-1]; U[i] = U[i][::-1]
    return V, F
WS = lambda k: ((k + .5) / 16, .37)
def wheel_parts(kind, q):
    if kind == 'f2': from car_f2_partes import wheel_f2; return wheel_f2(q)
    F1 = kind == 'f1'; HERO, HI, MID = q == 'hero', q == 'hi', q == 'mid'; n = {'hero': 88, 'hi': 34, 'mid': 18}[q]; spin, fix = [], []
    prof = [(.395, .2255), (.43, .234), (.462, .247), (.488, .270), (.499, .297), (.494, .323), (.470, .3425), (.425, .3535), (.36, .3580), (.24, .3595), (.1, .36)]
    full = prof + [(-x, r) for x, r in prof[::-1]]
    if MID: full = [full[i] for i in (0, 3, 5, 7, 10)] + [full[-1 - i] for i in (10, 7, 5, 3, 0)]
    else: full = [tuple(p[:2]) for p in catmull([(x, r, 0) for x, r in full], 44 if HERO else 20)]
    m = len(full); V, _ = lathe([(r, x) for x, r in full], n, 'x'); L = np.concatenate([[0], np.cumsum([math.dist((a[0]*.3, a[1]), (b[0]*.3, b[1])) for a, b in zip(full[:-1], full[1:])])]); L /= L[-1]
    F, U = [], []
    for i in range(n):
        for j in range(m - 1): F.append((i*m + j, i*m + j + 1, ((i+1) % n)*m + j + 1, ((i+1) % n)*m + j)); U.append([(i/n, L[j]*.34), (i/n, L[j+1]*.34), ((i+1)/n, L[j+1]*.34), ((i+1)/n, L[j]*.34)])
    V, F = orient_uv(V, F, U); spin.append((V, F, U)); sw = lambda vf, k: (vf[0], vf[1], [[WS(k)]*len(f) for f in vf[1]])
    def radial(vf, cu, cv, R, r0):   # proyección frontal sobre un círculo del atlas
        return (vf[0], vf[1], [[(cu + vf[0][i][2]/r0*R, cv - vf[0][i][1]/r0*R) for i in f] for f in vf[1]])
    if MID:
        spin.append(radial(lathe([(.226, .40), (.215, .33), (.06, .22), (0, .24)], n, 'x'), .25, .70, .235, .2286)); spin.append(sw(lathe([(0, -.2), (.226, -.40)], n, 'x'), 1)); return spin, fix
    # aro: pestaña pulida + barril
    spin.append(sw(lathe([(.2265, .394), (.2335, .412), (.2335, .428), (.2275, .434), (.2205, .424), (.2160, .395)], n, 'x'), 0)); spin.append(sw(lathe([(.2160, .395), (.2085, .33), (.2045, .10), (.2085, -.25), (.2225, -.39), (.2265, -.395)], n, 'x', inv=True), 2))
    ns = 7 if F1 else 10
    prf = lambda t: .19 + .15*t**1.5        # x del radio: plato cóncavo
    for i in range(ns):
        for br in ((-1, 1) if F1 else (0,)):
            pts = []; k = {'hero': 9, 'hi': 4}[q]
            for t in np.linspace(0, 1, k):
                r = lerp(.050, .211, t); a = i/ns*2*math.pi + br*(.05 + .155*ss(.15, 1, t)); pts.append((prf(t), math.sin(a)*r, math.cos(a)*r))
            sec = [(-.5, -1), (-.3, -1.1), (.3, -1.1), (.5, -1), (.36, .75), (.2, 1), (-.2, 1), (-.36, .75)] if HERO else [(-.5, -1), (.5, -1), (.32, 1), (-.32, 1)]
            w = .021 if F1 else .026; spin.append(sw(sweep(pts, [(x*w, y*.055) for x, y in sec], up=(1, 0, 0), scale=lambda t: (1.25 - .35*t + .35*max(0, t - .75)*4*.25, 1 - .25*t)), 3 if F1 else 4))
    spin.append(sw(lathe([(.066, .08), (.066, .19), (.058, .235), (.036, .25), (.036, .27)], max(16, n//2), 'x'), 3 if F1 else 4))
    spin.append(sw(lathe([(.030, .20), (.030, .335), (.026, .35), (.012, .35), (.010, .30), (0, .30)], 6 if not HERO else 12, 'x'), 5))
    if F1:   # anillo aerodinámico de carbono sobre la llanta
        spin.append(radial(lathe([(.150, .372), (.153, .392), (.175, .413), (.205, .421), (.2195, .418), (.2195, .405)], n, 'x'), .25, .70, .235, .2286))
    # fijo: disco, campana, tambor y pinza
    d = lathe([(.085, .115), (.168, .115), (.170, .105), (.170, .02), (.168, .01), (.085, .01)], n, 'x'); fix.append(radial(d, .75, .70, .235, .172)); fix.append(sw(lathe([(.03, .14), (.07, .13), (.086, .10)], max(16, n//2), 'x'), 6))
    fix.append(sw(lathe([(.03, -.05), (.196, -.05), (.198, -.09), (.194, -.47), (.05, -.49)], max(16, n//2), 'x'), 1))
    if HI or HERO:
        a0, a1 = .55, 1.62; cal = lathe([(.118, .17), (.176, .17), (.186, .14), (.186, -.03), (.118, -.03)], 14 if HERO else 7, 'x', close=True, a0=a0, a1=a1); V, Fc = cal; m = 5; k = len(V)//m; Fc = Fc + [tuple(range(m)), tuple((k-1)*m + i for i in range(m))[::-1]]; Vc, Fc = orient(V, Fc); fix.append(sw((Vc, Fc), 7))
        for j in range(3):
            a = lerp(a0, a1, (j + .5)/3); fix.append(sw(lathe([(0, .19), (.012, .188), (.014, .165)], 10 if HERO else 6, 'x', (0, math.sin(a)*.15, math.cos(a)*.15)), 5))
    return spin, fix
