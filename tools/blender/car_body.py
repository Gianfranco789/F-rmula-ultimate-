# Carrocerías (SDF) de los dos monoplazas. Cada función devuelve un Field con la carrocería completa y, aparte, los datos
# que necesitan las demás piezas (altura del lomo, costado del pontón…).
from car_lib import *

def loft_field(G, W, T, B, n, taper=None, cx=0):
    """volumen por secciones superelípticas: semiancho W(z), techo T(z), suelo B(z), exponente n(z) y estrechamiento inferior"""
    z = G.ax[2]; w, t, b, e = [f(z).astype(F32) for f in (W, T, B, n)]
    cy, hh = (t + b) / 2, np.maximum((t - b) / 2, .004); v = (G.Y - cy) / hh
    if taper is not None: w = w * (1 - taper(z).astype(F32) * np.clip(.5 - v / 2, 0, 1.2) ** 1.3)
    u = (np.abs(G.X - cx)) / np.maximum(w, .004)
    return G.nd(sup(u, v, e) - 1)

def body_f1(h=.0075):
    G = Grid((-4*h, .02, -2.62), (.86, 1.02, 2.98), h); X, Y, Z = G.X, G.Y, G.Z; z = G.ax[2]
    # ---- monocasco y morro 2026: estrecho, punta alta sobre el alerón, chasis en "V"
    W = curve([(2.86, .062), (2.7, .074), (2.4, .092), (2.0, .124), (1.6, .166), (1.2, .212), (.85, .262), (.5, .3), (.1, .318), (-.35, .315), (-.8, .25), (-1.3, .15), (-1.7, .06)], .09)
    Tp = curve([(2.86, .2), (2.7, .238), (2.4, .318), (2.0, .43), (1.6, .528), (1.2, .598), (.85, .64), (.5, .662), (.1, .688), (-.3, .712), (-.8, .66), (-1.3, .52), (-1.7, .38)], .09)
    B = curve([(2.86, .125), (2.7, .132), (2.4, .165), (2.0, .235), (1.6, .275), (1.2, .235), (.9, .15), (.6, .09), (-1, .08), (-1.7, .1)], .1)
    n = curve([(2.86, 2.3), (2.4, 2.7), (1.8, 3.2), (1.2, 3.6), (.5, 4.2), (-1, 4.2)], .1)
    tap = curve([(2.86, .1), (2.2, .24), (1.6, .34), (1.0, .4), (.4, .2), (-1, 0)], .1)
    mono = loft_field(G, W, Tp, B, n, tap)
    mono = smax(mono, np.sqrt((Z - 2.68)**2 * (Z > 2.68) + 0 * Y) - .165, .09)       # punta redondeada
    mono = smax(mono, -1.65 - Z, .1)
    # ---- joroba del motor (volumen bajo y ancho que cae hacia la caja de cambios)
    Wc = curve([(-.1, .2), (-.35, .25), (-.7, .262), (-1.1, .225), (-1.5, .165), (-1.9, .115), (-2.25, .08), (-2.45, .062)], .1)
    Tc = curve([(-.1, .66), (-.35, .74), (-.7, .735), (-1.1, .665), (-1.5, .575), (-1.9, .5), (-2.25, .455), (-2.45, .44)], .1)
    Bc = curve([(-.1, .1), (-1.2, .1), (-1.6, .16), (-2.0, .27), (-2.45, .33)], .1)
    hump = loft_field(G, Wc, Tc, Bc, curve([(-.1, 2.6), (-1, 2.4), (-2.45, 2.1)], .1))
    hump = smax(hump, np.maximum(Z + .2, -2.4 - Z), .06)
    # ---- toma de aire y lomo (espina estrecha)
    Ws = curve([(-.2, .1), (-.34, .105), (-.55, .098), (-.85, .072), (-1.2, .05), (-1.6, .034), (-2.0, .024), (-2.4, .02)], .07)
    Ts = curve([(-.2, .95), (-.34, .955), (-.55, .946), (-.85, .895), (-1.2, .805), (-1.6, .69), (-2.0, .575), (-2.4, .47)], .08)
    Bs = curve([(-.2, .765), (-.34, .75), (-.6, .55), (-1, .4), (-2.4, .36)], .08)
    ns = curve([(-.2, 2.5), (-.6, 2.3), (-1, 2.05), (-2.4, 2)], .08)
    spine = loft_field(G, Ws, Ts, Bs, ns)
    zf = -.275 - (Y - .86) * .28                                                    # boca inclinada
    spineb = spine; spine = smax(spine, np.maximum(Z - zf, -2.38 - Z), .016)
    # arco de vuelco: columna carenada bajo la toma
    pil = loft_field(G, curve([(-.2, .05), (-.4, .1), (-.8, .1), (-1.3, .04)], .06), curve([(-.2, .82), (-.6, .8), (-1.3, .6)], .06), curve([(-.2, .5), (-1.3, .45)], .05), curve([(-.2, 2.2), (-1.3, 2.2)], .05))
    pil = smax(pil, np.maximum(Z + .36, -1.25 - Z), .05)
    # ---- pontones: hombro alto, labio superior adelantado, socavado profundo, rampa "downwash" y cola de botella
    Xo = curve([(.8, .69), (.55, .725), (.3, .742), (0, .742), (-.35, .715), (-.7, .645), (-1.05, .535), (-1.4, .4), (-1.7, .285), (-2.0, .2), (-2.3, .15)], .09)
    Yt = curve([(.8, .622), (.55, .63), (.3, .628), (0, .608), (-.35, .56), (-.7, .492), (-1.05, .42), (-1.4, .355), (-1.7, .312), (-2.0, .285), (-2.3, .27)], .09)
    U = curve([(.8, .33), (.45, .335), (.1, .315), (-.35, .25), (-.8, .165), (-1.3, .08), (-1.8, .02), (-2.3, .0)], .1)
    Hs = curve([(.8, .1), (.3, .12), (-.3, .15), (-1, .13), (-1.6, .09), (-2.3, .06)], .1)      # altura del costado antes del socavado
    xo, yt, uu, hs = [f(z).astype(F32) for f in (Xo, Yt, U, Hs)]
    # techo con caída lateral y canal central ("waterslide")
    rel = np.clip((X - .3) / np.maximum(xo - .3, .05), 0, 1.3)
    gul = curve([(.5, 0), (.1, .012), (-.4, .05), (-.9, .055), (-1.4, .025), (-1.8, 0), (-2.3, 0)], .1)(z).astype(F32)
    top = yt - gul * np.exp(-((rel - .5) / .3) ** 2) - .018 * rel ** 2
    a = np.clip((yt - hs - Y) / np.maximum(yt - hs - .1, .05), 0, 1); side = xo - uu * (a * a * (3 - 2 * a)) - .012 * np.clip((Y - yt + hs) / .15, 0, 1) ** 2
    pod = smax(G.nd(Y - top), G.nd(X - side), curve([(.8, .1), (.3, .13), (-.6, .16), (-1.4, .14), (-2.3, .1)], .1)(z).astype(F32))
    pod = smax(pod, .085 - Y, .03)
    front = Z - (.67 - np.clip(.63 - Y, 0, .6) * .62 - np.clip(X - .45, 0, .4) ** 2 * .55)    # boca en voladizo
    podb = pod; pod = smax(pod, G.nd(front), .03); pod = smax(pod, -2.15 - Z, .1)
    # ---- fusión con radios de acuerdo
    d = smin(mono, hump, .2); d = smin(d, pil, .14); d = smin(d, spine, curve([(-.2, .03), (-.5, .12), (-1, .2), (-2.4, .16)], .1)(z).astype(F32))
    d = smin(d, pod, curve([(.7, .04), (.3, .06), (-.3, .1), (-.8, .16), (-2.3, .16)], .1)(z).astype(F32))
    rise = .235 * 1.35 * ss(-1.5, -2.62, z) ** 1.15; d = smax(d, (.082 + rise).astype(F32) - Y, .03)     # el vientre acompaña al techo del difusor
    d0 = d.copy()     # volumen macizo: sirve para saber qué caras son interior de tomas y habitáculo
    # ---- vaciados: boca del pontón, toma de aire, habitáculo
    lip = .022
    mouth = smax(smax(podb + lip, .485 - Y + np.clip(.62 - X, 0, .3) * .12, .05), .372 - X, .05)
    mouth = np.maximum(mouth, .16 - Z); d = smax(d, -mouth, .014)
    aw = np.maximum(smax(spineb + .019, .79 - Y, .03), -.62 - Z); d = smax(d, -aw, .01)
    q = np.where(Z > -.12, (Z + .12) / .74, (Z + .12) / .31)
    cock = G.nd((np.abs(q) ** np.where(Z > -.12, 1.75, 3.2) + (np.abs(X) / .238) ** 2.2) - 1)
    cock = smax(cock, .33 - Y, .06)
    d = smax(d, -cock, .022)
    d = blur(d, 1.1); F = Field(G, d, True, 1.5); F.d0 = Field(G, d0, True)
    F.info = dict(Ts=Ts, Tp=Tp, W=W, Yt=Yt, Xo=Xo, zcut=[.16, -.62]); return F

def body_f2(h=.0075):
    """Dallara F2 2024 (temporadas 2024-2026), medido sobre las fotos de perfil con la batalla real de 3,135 m: ejes en z = 1,26 y
    -1,875. Trompa en cuña hasta el borde del alerón, pontón de boca ancha con vientre que sube delante y detrás, capó corto
    abierto alrededor del escape alto y lomo triangular que acaba en punta."""
    G = Grid((-4*h, .02, -1.80), (.86, 1.04, 2.70), h); X, Y, Z = G.X, G.Y, G.Z; z = G.ax[2]
    W = curve([(2.64, .042), (2.57, .076), (2.46, .100), (2.2, .114), (1.9, .130), (1.6, .154), (1.26, .188), (1.0, .23), (.75, .27), (.5, .298), (.1, .312), (-.35, .31), (-.8, .25), (-1.3, .15), (-1.6, .1)], .05)
    Tp = curve([(2.64, .138), (2.5, .2), (2.3, .282), (2.0, .397), (1.73, .496), (1.4, .562), (1.1, .604), (.7, .642), (.5, .66), (.1, .69), (-.3, .715), (-.8, .66), (-1.3, .5), (-1.6, .4)], .06)
    B = curve([(2.64, .088), (2.3, .1), (2.0, .135), (1.7, .19), (1.4, .235), (1.1, .245), (.9, .19), (.65, .09), (-1, .08), (-1.6, .1)], .07)
    n = curve([(2.64, 2.5), (2.4, 3.8), (1.8, 4.6), (1.2, 4.6), (.5, 4.6), (-1, 4.2)], .1)
    mono = loft_field(G, W, Tp, B, n, curve([(2.64, .02), (1.8, .08), (1.0, .18), (.4, .1), (-1, 0)], .1))
    mono = smax(mono, Z - 2.64, .04)
    # capó: hombros tras el habitáculo que caen hacia el escape
    hump = loft_field(G, curve([(-.1, .2), (-.4, .262), (-.75, .262), (-1.1, .222), (-1.45, .165), (-1.7, .13)], .1), curve([(-.1, .66), (-.4, .745), (-.75, .74), (-1.1, .712), (-1.45, .672), (-1.7, .64)], .1),
                      curve([(-.1, .1), (-1.2, .12), (-1.7, .2)], .1), curve([(-.1, 2.8), (-1, 2.4), (-1.7, 2.2)], .1))
    hump = smax(hump, Z + .2, .06)
    # toma de aire y lomo: sección triangular que baja recta hasta la punta
    Ws = curve([(-.3, .098), (-.42, .104), (-.65, .096), (-.95, .08), (-1.3, .066), (-1.7, .05)], .06); Bs = curve([(-.3, .765), (-.42, .74), (-.65, .55), (-1, .45), (-1.7, .42)], .06)
    Ts = curve([(-.3, 1.032), (-.386, 1.033), (-.6, 1.018), (-.846, .966), (-1.16, .867), (-1.42, .795), (-1.7, .72)], .04); vv = curve([(-.3, .24), (-.6, .36), (-1, .5), (-1.7, .6)], .08)
    w, t, b = Ws(z).astype(F32), Ts(z).astype(F32), Bs(z).astype(F32); v = (Y - (t + b)/2) / np.maximum((t - b)/2, .004)
    spine = G.nd(sup(X / (w * (1 - vv(z).astype(F32) * v)), v, 2.8) - 1); spineb = spine; spine = smax(spine, Z - (-.375 - (Y - .88) * .06), .014)
    pil = loft_field(G, curve([(-.3, .07), (-.5, .11), (-.8, .1), (-1.3, .04)], .06), curve([(-.3, .82), (-.6, .8), (-1.3, .6)], .06), curve([(-.3, .5), (-1.3, .45)], .05), lambda q: 2.4 + 0*q); pil = smax(pil, np.maximum(Z + .44, -1.25 - Z), .05)
    # pontones
    Xo = curve([(.55, .70), (.28, .748), (0, .758), (-.4, .742), (-.8, .675), (-1.1, .575), (-1.4, .455), (-1.6, .38), (-1.8, .32)], .08)
    Yt = curve([(.55, .575), (.2, .588), (-.2, .575), (-.6, .535), (-1.0, .475), (-1.3, .43), (-1.6, .39), (-1.8, .37)], .09)
    Yb = curve([(.55, .31), (.3, .292), (.14, .235), (0, .15), (-.15, .096), (-.4, .084), (-.95, .086), (-1.2, .115), (-1.4, .175), (-1.6, .26), (-1.8, .33)], .05)
    xo, yt, yb = [f(z).astype(F32) for f in (Xo, Yt, Yb)]; rel = np.clip((X - .3) / np.maximum(xo - .3, .05), 0, 1.3)
    a = np.clip((yt - .16 - Y) / .32, 0, 1); side = xo - curve([(.5, .05), (0, .03), (-.6, .035), (-1.6, .06)], .1)(z).astype(F32) * a * a
    pod = smax(G.nd(Y - (yt - .022 * rel ** 2.2)), G.nd(X - side), curve([(.55, .10), (.2, .13), (-.5, .16), (-1.8, .16)], .1)(z).astype(F32)); podc = pod; pod = smax(pod, G.nd(yb - Y), .035)
    front = Z - (.475 - np.clip(X - .36, 0, .5) * .40 - np.clip(X - .56, 0, .3) * .75 + np.clip(.42 - Y, 0, .3) * .12)
    podm = pod; pod = smax(pod, G.nd(front), .026)
    d = smin(mono, hump, .18); d = smin(d, pil, .12); d = smin(d, spine, curve([(-.3, .02), (-.5, .08), (-1, .13), (-1.7, .1)], .1)(z).astype(F32))
    d = smin(d, pod, curve([(.6, .03), (.3, .05), (-.3, .09), (-.8, .17), (-1.7, .17)], .1)(z).astype(F32)); d = smax(d, .082 - Y, .02)
    zc = -1.43 - .17 * (1 - ss(.45, .60, G.ax[1])).astype(F32)[None, :, None]; d = smax(d, zc - Z, .012)      # corte del capó: vertical junto al escape, más largo abajo
    d0 = d.copy()
    mouth = smax(smax(podm + .022, .315 - Y, .04), .352 - X + np.clip(.45 - Z, 0, .4) * .12, .085); mouth = np.maximum(mouth, .0 - Z); d = smax(d, -mouth, .014)
    aw = np.maximum(smax(spineb + .018, .785 - Y, .03), -.70 - Z); d = smax(d, -aw, .01)
    hue = np.maximum(d0 + .022, Z + 1.16); d = smax(d, -hue, .008)      # capó hueco: se ven escape y caja
    q = np.where(Z > -.12, (Z + .12) / .74, (Z + .12) / .31); cock = G.nd((np.abs(q) ** np.where(Z > -.12, 2.1, 3.4) + (np.abs(X) / .238) ** 2.4) - 1); cock = smax(cock, .33 - Y, .06); d = smax(d, -cock, .022)
    d = blur(d, 1.0); F = Field(G, d, True, 1.5); F.d0 = Field(G, d0, True); return F

if __name__ == '__main__':
    import time; t = time.time(); F = body_f1(.01); V, Q = F.mesh(); print('body', len(V), len(Q), time.time() - t)
