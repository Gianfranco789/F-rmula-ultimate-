# Piezas propias del Dallara F2 2024 (parrillas 2024-2026). Medidas tomadas de las fotos de la FIA y de las siluetas oficiales de
# 2026 (perfil, frente, trasera) con la batalla de 3,135 m; formas modeladas desde cero. Comparte habitáculo, halo y piloto con Car.
from car_parts import *

NZ = lambda x: 2.628 - .235*abs(x)                       # borde de ataque del alerón delantero, en flecha desde la punta
# zonas del atlas propias del F2 (constantes gemelas en carGlb.js, bloque REG_F2)
def uv_fwe2(P, n):
    if n[1] < -.05: return [SW(0)] * len(P)
    return [((p[0] + .95) / 1.9 * .5, .70 + min(1, max(0, (p[2] - 1.75) / .9)) * .10) for p in P]
uv_fpl = uv_plate(2.46, .46, .72, .42, .25)
def uv_fwp2(P, n): return uv_fwe2(P, n) if abs(n[1]) > .72 else uv_fpl(P, n)
def uv_rwe2(P, n):
    up = n[1] > 0 if abs(n[1]) > .15 else n[2] > 0; v = lambda p: .70 + (1 - min(1, max(0, ((-p[2] - 2.05) + (p[1] - .76)) / .86))) * .10
    return [((.5 + (p[0] + .58) / 1.16 * .25) if up else (.75 + (.58 - p[0]) / 1.16 * .25), v(p)) for p in P]
def uv_rwh(P, n): return uv_rwp(P, n) if abs(n[0]) > .62 or min(p[1] for p in P) < .74 else uv_rwe2(P, n)
FLAP_LE = lambda x: (.898 - .034*ss(.1, .5, abs(x)), -2.375)      # eje del flap móvil (gemelo de EJE.F2 en aeroCircuito.js)
FLAP_TE = lambda x: .885 + .155*(1 - ss(.10, .50, abs(x))*.96) if abs(x) < .5 else .891

class CarF2(Car):
    def front_wing(s):
        FW = ('fwl', 'fwr'); far = s.FAR; tip = lambda x: ss(.45, .75, abs(x))
        st = span(0, .80, s.S(14, 3), lambda x: dict(y=.108 - .03*ss(.03, .3, x), z=NZ(x), c=.315, p=.03 + .03*ss(0, .5, x)), cos=False)
        s.both('paint', wing(st, airfoil(14 if s.HERO else s.S(7, 3), .085, .035)), FW, uv_fwe2)
        # deriva: la punta del plano se dobla hacia arriba y sube en curva hasta la esquina trasera
        nz, ny = s.S(14, 4), s.S(9, 3); P = []
        prof = catmull([(.765, .078, 0), (.82, .076, 0), (.862, .084, 0), (.888, .115, 0), (.899, .17, 0), (.904, .26, 0), (.902, .45, 0)], 60)
        for i in range(nz + 1):
            t = i/nz; top = .083 + .365*t**1.5; L = [q for q in prof if q[1] <= top or q[0] < .85]; k = np.linspace(0, len(L) - 1, ny + 1); L = np.array(L)
            row = np.stack([np.interp(k, np.arange(len(L)), L[:, c]) for c in (0, 1)], 1); P.append([(x, y, lerp(NZ(x) + .004, 1.785 + .02*ss(.3, .45, y), t)) for x, y in row])
        s.both('paint', shell(P, .010 if s.HI else .013), FW, uv_fwp2)
        # dos flaps de carbono por lado, más bajos junto a la trompa
        inn = lambda x: ss(.40, .16, abs(x)); N = 14 if s.HERO else s.S(7, 4); els = [
            lambda x: dict(y=.128 - .012*inn(x), z=2.335 - .20*x, c=.185, p=.24 - .10*inn(x)), lambda x: dict(y=.178 - .035*inn(x) + .008*tip(x), z=2.172 - .20*x, c=.215 - .02*tip(x), p=.50 - .24*inn(x))]
        if far: s.both('carbon', wing(span(.10, .745, 2, lambda x: dict(y=.13, z=2.335 - .2*x, c=.37, p=.34)), airfoil(3, .06, .06)), FW)
        else:
            for f in els: s.both('carbon', wing(span(.085, .745, s.S(12, 3), f), airfoil(N, .085, .07)), FW)
            # valla que cierra los flaps por fuera y soporte intermedio que sale del plano principal
            for x, z0, z1, h0, h1, w in ((.752, 2.235, 1.815, .10, .345, .006), (.375, 2.30, 1.90, .135, .325, .006)):
                P = [[(x, lerp(.085, lerp(h0, h1, t**.8), v), lerp(z0, z1, t) - .015*v) for v in np.linspace(0, 1, 3)] for t in np.linspace(0, 1, s.S(7, 3))]; s.both('carbon', shell(P, w), FW)
    def rear_wing(s):
        p = 'rw'; H = [(0, .835), (.15, .834), (.30, .829), (.40, .828), (.47, .826), (.518, .815), (.553, .788), (.573, .745), (.574, .69), (.548, .625), (.490, .555), (.42, .50), (.382, .455), (.366, .39), (.360, .30)]
        m = s.S(22, 4); h = catmull([(x, y, 0) for x, y in H], 2*m if s.HI else m)[:, :2]; pts = np.concatenate([(h*[-1, 1])[::-1], h[1:]]); T = np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; st = []
        for (x, y), (tx, ty) in zip(pts, T):
            a = abs(x); e = ss(.44, .572, a) if y > .75 else 1.; lo = ss(.70, .42, y)
            zl = -2.115 + .05*e - .165*lo; zt = -2.385 - .145*e + .06*lo
            st.append(dict(x=x, y=y - .0*e, z=zl, c=zl - zt, p=.20*(1 - ss(.20, .46, a)), t=lerp(1, .26, ss(.36, .52, a) if y > .77 else 1.), up=(-ty, tx, 0)))
        s.add('paint', wing(st, airfoil(s.S(9, 3), .125, .06)), p, uv_rwh)
        # flap superior en arco: es la pieza del DRS (malla suelta: marcarFlaps la reconoce)
        def fl(x):
            y, z = FLAP_LE(x); r = FLAP_TE(x) - y; d = .205 - .03*ss(.3, .5, abs(x)); return dict(y=y, z=z, c=math.hypot(r, d), p=math.atan2(r, d))
        s.add('paint', wing(span(-.492, .492, s.S(20, 4), fl), airfoil(s.S(8, 3), .075, .05)), p, uv_rwe2)
        if s.FAR: return
        # pilón central en cuello: sube por delante del plano y vuelve hacia atrás por encima
        Q = [(.40, -2.06, -2.19), (.55, -2.035, -2.13), (.72, -2.025, -2.10), (.84, -2.025, -2.105), (.90, -2.03, -2.16), (.945, -2.04, -2.30), (.985, -2.06, -2.345), (1.012, -2.09, -2.335)]
        m = s.S(12, 6); q = catmull(Q, m); s.add('carbon', shell([[(0, y, lerp(a, b, v)) for v in np.linspace(0, 1, s.S(4, 2) + 1)] for y, a, b in q], .017), p)
        s.add('carbon', shell([[(0, lerp(.845, .90, v), lerp(-2.15, -2.32, t)) for v in (0, .5, 1)] for t in np.linspace(0, 1, 4)], .013), p)
        for sx in (1, -1):      # escuadras que sujetan el flap
            s.add('trim:metal', shell([[(sx*.503, lerp(.825, .925 - .02*t, v), lerp(-2.345, -2.40, t) - .02*v) for v in (0, .5, 1)] for t in (0, .5, 1)], .006), p)
        if s.HI:
            s.add('trim:metal', strut((0, .962, -2.30), (0, .955, -2.40), .016, .016, 4), p)      # actuador
        # ala inferior en V abierta
        for sx in (1, -1): s.add('carbon', wing([dict(x=sx*x, y=.418 + .05*x/.365, z=-2.33, c=.165, p=.34) for x in np.linspace(.03, .365, s.S(4, 2) + 1)], airfoil(s.S(7, 3), .10, .07)), p)
    def floor(s):
        edge = curve([(.82, .30), (.74, .52), (.62, .68), (.45, .765), (.2, .79), (-.6, .79), (-1.1, .775), (-1.28, .72), (-1.42, .58), (-1.55, .53), (-2.45, .50)], .035)
        rise = lambda z: .225 * ss(-1.62, -2.47, z) ** 1.05; bow = lambda x, z: lerp(1, .22 + .78*ss(.0, .17, abs(x)), ss(-1.9, -2.3, z)); z1 = -2.45; nz, nx = s.S(34, 5), s.S(9, 2)
        zz = np.concatenate([np.linspace(.82, -1.1, int(nz*.52)), np.linspace(-1.1, z1, nz - int(nz*.52) + 1)[1:]]); P = []
        for z in zz:
            e = float(edge(z)); row = []
            for u in np.linspace(-1, 1, 2*nx + 1):
                a = abs(u)**.72; x = e*np.sign(u)*a; row.append((x, .078 + rise(z)*bow(x, z) - .11*(1 - math.sqrt(1 - min(1, max(0, (a - .70)/.30))**2))*ss(-1.9, -2.4, z) + .018*ss(.88, 1, a)*ss(.6, .1, z)*ss(-1.3, -1.1, z), z))
            P.append(row)
        s.add('carbon', shell(P, .012))
        if s.FAR: return
        s.add('trim:matte', box((0, .055, -.35), (.15, .012, 1.08), .004))
        # deriva exterior: nace alta delante del pontón y baja en curva hasta fundirse con el borde del suelo
        n, m = s.S(16, 4), s.S(4, 2); yt = lambda t: .086 + .235*(1 - ss(.02, .80, t))**1.25
        P = [[(lerp(.60, .797, ss(0, .55, t)) + .022*math.sin(v*2.6)*(1 - t), lerp(.072, yt(t), v), lerp(.80, -.35, t) - .03*v*(1 - t)) for v in np.linspace(0, 1, m + 1)] for t in np.linspace(0, 1, n + 1)]; s.both('carbon', shell(P, .008))
        # segunda chapa, tumbada hacia el pontón: hace el escalón que se ve de perfil
        P = [[(lerp(lerp(.60, .79, ss(0, .55, t)), .70 - .02*t, v), lerp(yt(t) - .012, .30 - .19*ss(.25, .95, t), v**1.4) if t < 1 else .086, lerp(.62, -.20, t)) for v in np.linspace(0, 1, m + 1)] for t in np.linspace(0, .97, n//2 + 1)]; s.both('carbon', shell(P, .006))
        for k in range(2 if s.HI else 0):
            P = [[(lerp(.27 + .13*k, .33 + .15*k, t), .085 + v*(.16 - .02*k)*math.sin(min(1, t*1.5 + .2)*math.pi/2), lerp(.86 - .05*k, .35, t)) for v in (0, .5, 1)] for t in np.linspace(0, 1, s.S(7))]; s.both('carbon', shell(P, .006))
        # aleta del borde trasero, delante de la rueda
        P = [[(lerp(.785, .60, ss(.35, 1, t)) - .05*v, .088 + .075*v*ss(0, .5, t), lerp(-.75, -1.46, t)) for v in (0, .5, 1)] for t in np.linspace(0, 1, s.S(8, 3))]; s.both('carbon', shell(P, .006))
        for x in (.36, .19):       # vallas del difusor
            if x < .3 and not s.HI: continue
            P = [[(x, lerp(.045 + .035*t, .072 + rise(z)*float(bow(x, z)), v), z) for v in (0, .5, 1)] for t, z in [(t, lerp(-1.62, z1 + .01, t)) for t in np.linspace(0, 1, s.S(7, 3))]]; s.both('carbon', shell(P, .006))
        if s.HI:
            for sx in (1, -1): s.add('trim:metal', strut((sx*.30, .33, -2.30), (sx*.46, .29, -2.40), .004, .006, 3))      # tirantes
            for z in np.arange(.1, -1.1, -.24): s.both('trim:metal', lathe([(0, .0025), (.006, .002), (.007, 0)], 6 if not s.HERO else 12, 'y', (float(edge(z)) - .06, .086, z)))
    def mirrors_cams(s):
        cx, cy, cz = .455, .728, .40
        if not s.FAR:
            def mk():
                G = Grid((cx - .13, cy - .06, cz - .08), (cx + .13, cy + .06, cz + .09), .0045); t = np.clip((G.Z - cz)/.07, 0, 1); v = (G.Y - cy) / (.031*(1 - .5*t**2)); u = (G.X - cx) / (.106*(1 - .10*t**1.6))
                d = smax(G.nd(sup(u, v, 4.2) - 1), np.maximum(G.Z - cz - .055, cz - .035 - G.Z), .03); d = smax(d, -np.maximum(G.nd(sup(u/.92, v/.80, 4.2) - 1), G.Z - cz + .026), .004); return Field(G, blur(d.astype(F32), .6))
            s.add_sdf('paint', 'mir', mk, (3600, 440, 100, 0), uv=lambda P, n: [SW(2)] * len(P), mir=True)
            P = [[(cx + a*.095, cy + b*.0235, cz - .0262 + .003*(a*a)) for a in np.linspace(1, -1, s.S(6))] for b in (-1, 0, 1)]; s.both('trim:glass', shell(P, .002))
            # brazo en L: sale del costado del chasis y sube al espejo
            q, _ = s.surf_side(.60, cz + .03); a = catmull([(q[0] - .015, .598, cz + .03), (cx - .06, .605, cz + .025), (cx - .012, .635, cz + .015), (cx - .005, cy - .02, cz + .01)], s.S(8, 4)); s.both('paint', sweep(a, ell(.011, .024, s.S(6, 5)), up=(0, 0, 1)), uv=lambda P, n: [SW(2)] * len(P))
        # cámara en T: pala ancha y fina sobre un pie estrecho (1,097 m de alto total)
        top = float(s.F.cast(np.array([[0, 1.2, -.48]]), (0, -1, 0), 1, .004)[0][0][1])
        def cam():
            G = Grid((-.026, top - .02, -.64), (.175, 1.11, -.34), .005); u = np.clip(np.abs(G.X)/.15, 0, 1); d = rbox(G, (0, 1.082, -.488), (.148, .0135, .098), .0125); d = smax(d, G.Z - (-.385 - .055*u*u), .012)
            d = smin(d, rbox(G, (0, (top + 1.075)/2, -.49), (.015, (1.09 - top)/2 + .02, .062), .013), .02); return Field(G, blur(d.astype(F32), .6), True)
        s.add_sdf('paint', 'tcam', cam, (2600, 380, 80, 20), uv=lambda P, n: [SW(5)] * len(P), sym=True)
        if s.HI:
            for sx in (1, -1): s.add('trim:gloss', lathe([(0, .0665), (.008, .066), (.010, .060)], s.S(8), 'z', (sx*.05, 1.082, -.485)))
            q, n = s.surf(0, .98); s.add('trim:gloss', strut(q, q + np.array([0, .085, -.02]), .003, .022, 3))
            q, n = s.surf(0, 1.55); s.add('trim:metal', strut(q, q + np.array([0, .05, 0]), .004, .012, 3)); s.add('trim:metal', lathe([(0, .035), (.0035, .034), (.0045, -.03), (0, -.034)], 8, 'z', tuple(q + np.array([0, .053, .0]))))
            q, n = s.surf_side(.43, .92); s.both('trim:gloss', box((q[0], .43, .92), (.006, .017, .045), .005))       # hueco del costado
    def rear_end(s):
        if s.FAR: s.add('carbon', box((0, .34, -2.35), (.06, .07, .27), .01)); return
        from car_body import loft_field
        def gb():      # bloque motor visible por el hueco del capó, caja y estructura de choque
            G = Grid((-.03, .12, -2.66), (.24, .60, -1.10), .0085); f = curve([(-1.1, .19), (-1.45, .18), (-1.8, .125), (-2.1, .11), (-2.35, .075), (-2.64, .056)], .05); T = curve([(-1.1, .5), (-1.5, .49), (-1.8, .455), (-2.15, .44), (-2.64, .43)], .05); B = curve([(-1.1, .1), (-1.7, .13), (-2.0, .2), (-2.3, .25), (-2.64, .262)], .05)
            L = lambda k: loft_field(G, lambda q: f(q) + k, lambda q: T(q) + k, lambda q: B(q) - k, lambda q: 3.0 + 0*q); d = smax(L(0), -2.622 - G.Z, .02); e = L(.006)
            for z in (-1.72, -1.98, -2.12): d = smin(d, smax(e, np.abs(G.Z - z) - .006, .004), .008)
            return Field(G, blur(d.astype(F32), .7), True)
        s.add_sdf('carbon', 'gb', gb, (5000, 640, 140, 0), sym=True)
        n = s.S(14, 6); er = .043; c = (0, .622, -1.50); s.add('trim:ti', lathe([(er - .010, .22), (er - .002, .20), (er, 0), (er + .002, -.125), (er + .0035, -.128), (er - .001, -.13), (er - .004, -.125), (er - .007, 0)], n, 'z', c)); s.add('exhaust', lathe([(er - .004, -.001), (0, -.002)], n, 'z', (0, .622, -1.56)))
        if s.HI:
            s.add('trim:gold', lathe([(er + .006, .06), (er + .009, .03), (er + .009, -.03), (er + .006, -.045)], n, 'z', (0, .622, -1.46)))
            for sx in (1, -1): s.add('trim:matte', sweep(catmull([(sx*.06, .56, -1.30), (sx*.12, .52, -1.42), (sx*.10, .44, -1.60)], s.S(7)), ell(.028, .028, s.S(7, 5))))      # colectores
        s.add('trim:matte', box((0, .343, -2.628), (.055, .083, .012), .006)); s.add('light', box((0, .343, -2.641), (.046, .070, .004), .002))
        if s.HI: s.add('trim:metal', sweep(catmull([(.025, .265, -2.58), (.025, .242, -2.625), (-.025, .242, -2.625), (-.025, .265, -2.58)], s.S(8)), ell(.005, .005, 6)))
    def details(s):
        if s.HI: s.louvres(8, (.47, -.02), (.665, -.06), (-.004, -.066), (-.013, -.066), w=.026, h=.010)
    def fin(s):      # punta del lomo que sobresale por detrás del capó
        n = s.S(6, 2); P = []
        for t in np.linspace(0, 1, n + 1):
            z = lerp(-1.20, -1.555, t); yt = lerp(.858, .762, t); yb = yt - lerp(.05, .085, ss(0, .6, t)) if z > -1.43 else lerp(.70, .758, (z + 1.43)/-.125); P.append([(0, lerp(yb, yt, v), z) for v in np.linspace(0, 1, 3)])
        s.add('paint', shell(P, .010), uv=uv_body)

# ruedas de 18": llanta plateada de ocho radios anchos, disco hundido, tuerca única oscura (celdas 8-11 de RIM en carGlb.js)
def wheel_f2(q):
    HERO, HI, MID = q == 'hero', q == 'hi', q == 'mid'; n = {'hero': 88, 'hi': 30, 'mid': 16}[q]; spin, fix = [], []; sw = lambda vf, k: (vf[0], vf[1], [[WS(k)]*len(f) for f in vf[1]])
    prof = [(.405, .2440), (.440, .252), (.470, .267), (.490, .287), (.499, .309), (.493, .331), (.468, .3465), (.425, .3548), (.36, .3585), (.24, .3597), (.1, .36)]; full = prof + [(-x, r) for x, r in prof[::-1]]
    if MID: full = [full[i] for i in (0, 3, 5, 7, 10)] + [full[-1 - i] for i in (10, 7, 5, 3, 0)]
    else: full = [tuple(p[:2]) for p in catmull([(x, r, 0) for x, r in full], 44 if HERO else 20)]
    m = len(full); V, _ = lathe([(r, x) for x, r in full], n, 'x'); L = np.concatenate([[0], np.cumsum([math.dist((a[0]*.34, a[1]), (b[0]*.34, b[1])) for a, b in zip(full[:-1], full[1:])])]); L /= L[-1]
    L = np.interp(L, [0, .195, .805, 1], [0, .235, .765, 1])       # el flanco ocupa en el atlas la misma franja que en la rueda del F1
    F, U = [], []
    for i in range(n):
        for j in range(m - 1): F.append((i*m + j, i*m + j + 1, ((i+1) % n)*m + j + 1, ((i+1) % n)*m + j)); U.append([(i/n, L[j]*.34), (i/n, L[j+1]*.34), ((i+1)/n, L[j+1]*.34), ((i+1)/n, L[j]*.34)])
    V, F = orient_uv(V, F, U); spin.append((V, F, U)); ns = 8; face = lambda r: .205 + .035*(r/.18)**2
    def petal(r0, r1, w0, wm, w1, k, back):
        """radio plano: se ensancha al unirse con el cubo y con el aro"""
        pts, wd = [], []
        for t in np.linspace(0, 1, k): r = lerp(r0, r1, t); pts.append((face(r), r)); wd.append(wm + (w0 - wm)*(1 - t)**3 + (w1 - wm)*t**5)
        out = []
        for i in range(ns):
            a = i/ns*2*math.pi; ca, sa = math.cos(a), math.sin(a); V = []; 
            for (x, r), w in zip(pts, wd):
                for u, dx in ((-.5, -back), (-.5, -.012), (-.30, .012), (.30, .012), (.5, -.012), (.5, -back)): V.append((x + dx, sa*r + ca*u*w, ca*r - sa*u*w))
            F = [(j*6 + c, j*6 + c + 1, j*6 + c + 7, j*6 + c + 6) for j in range(k - 1) for c in range(5)]; V, F = orient(V, F); 
            v0 = V[F[2][0]]; nn = np.cross(V[F[2][1]] - V[F[2][0]], V[F[2][2]] - V[F[2][0]]); out.append((V, F if nn[0] > 0 else [f[::-1] for f in F]))
        return join(*out)
    if MID:
        spin.append(sw(lathe([(.2445, .40), (.2505, .425), (.243, .43), (.188, .245)], n, 'x'), 8)); spin.append(sw(lathe([(.19, .22), (0, .13)], n, 'x'), 1)); spin.append(sw(lathe([(0, -.2), (.2445, -.40)], n, 'x'), 1))
        V, F = [], []
        for i in range(ns + 1 if False else ns):
            a = i/ns*2*math.pi; ca, sa = math.cos(a), math.sin(a); o = len(V)
            for r, w in ((.03, .046), (.195, .040)): V += [(face(r), sa*r + ca*u*w, ca*r - sa*u*w) for u in (-.5, .5)]
            F.append((o, o + 1, o + 3, o + 2))
        V = np.array(V, float); nn = np.cross(V[F[0][1]] - V[F[0][0]], V[F[0][2]] - V[F[0][0]]); spin.append(sw((V, F if nn[0] > 0 else [f[::-1] for f in F]), 8)); return spin, fix
    # pestaña, garganta honda y aro interior de la cara
    spin.append(sw(lathe([(.2445, .402), (.2508, .418), (.2508, .432), (.2460, .438), (.2410, .432), (.2375, .405)], n, 'x'), 8))
    spin.append(sw(lathe([(.2375, .405), (.2335, .33), (.2240, .275), (.2060, .248), (.1840, .243), (.1760, .232), (.1750, .19)], n, 'x', inv=True), 8))
    spin.append(sw(lathe([(.1750, .19), (.2045, .10), (.2085, -.25), (.2290, -.39), (.2445, -.402)], n, 'x', inv=True), 2))
    spin.append(sw(petal(.040, .181, .040, .0275, .052, 9 if HERO else 5, .055), 8))
    spin.append(sw(lathe([(.034, .16), (.036, .214), (.062, .220), (.072, .211), (.074, .15)], max(16, n//2), 'x'), 8)); spin.append(sw(lathe([(.036, .205), (.030, .175), (.022, .175)], max(16, n//2), 'x', inv=True), 9))
    spin.append(sw(lathe([(.024, .17), (.024, .235), (.020, .245), (.017, .245), (.017, .285), (.012, .295), (0, .295)], 10 if not HERO else 24, 'x'), 9)); spin.append(sw(lathe([(.0125, .2955), (0, .2985)], 10 if not HERO else 20, 'x'), 11))
    if HERO: spin.append(sw(lathe([(0, .30), (.0035, .298), (.004, .24)], 8, 'x', (0, math.sin(.39)*.212, math.cos(.39)*.212)), 0))      # válvula
    def radial(vf, cu, cv, R, r0): return (vf[0], vf[1], [[(cu + vf[0][i][2]/r0*R, cv - vf[0][i][1]/r0*R) for i in f] for f in vf[1]])
    d = lathe([(.085, .085), (.160, .085), (.162, .075), (.162, .0), (.160, -.01), (.085, -.01)], n, 'x'); fix.append(radial(d, .75, .70, .235, .165)); fix.append(sw(lathe([(.03, .12), (.07, .11), (.086, .08)], max(16, n//2), 'x'), 6))
    fix.append(sw(lathe([(.03, -.07), (.196, -.07), (.198, -.11), (.194, -.47), (.05, -.49)], max(16, n//2), 'x'), 1))
    a0, a1 = .65, 1.5; V, Fc = lathe([(.118, .135), (.166, .135), (.176, .11), (.176, -.04), (.118, -.04)], 14 if HERO else 7, 'x', close=True, a0=a0, a1=a1); m = 5; k = len(V)//m; Vc, Fc = orient(V, Fc + [tuple(range(m)), tuple((k-1)*m + i for i in range(m))[::-1]]); fix.append(sw((Vc, Fc), 10))
    return spin, fix
