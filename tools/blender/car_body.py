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
    """F2: morro más ancho y redondo, chasis alto y macizo, pontones cortos de cajón, toma de aire triangular y capó con aleta"""
    G = Grid((-4*h, .02, -2.62), (.84, 1.04, 2.98), h); X, Y, Z = G.X, G.Y, G.Z; z = G.ax[2]
    W = curve([(2.9, .075), (2.75, .092), (2.45, .115), (2.0, .15), (1.6, .188), (1.2, .232), (.85, .272), (.5, .3), (.1, .312), (-.35, .31), (-.8, .25), (-1.3, .15), (-1.7, .06)], .09)
    Tp = curve([(2.9, .215), (2.75, .25), (2.45, .33), (2.0, .435), (1.6, .53), (1.2, .605), (.85, .655), (.5, .672), (.1, .69), (-.3, .715), (-.8, .66), (-1.3, .52), (-1.7, .38)], .08)
    B = curve([(2.9, .12), (2.75, .122), (2.45, .145), (2.0, .19), (1.6, .215), (1.2, .18), (.9, .13), (.6, .09), (-1, .08), (-1.7, .1)], .1)
    n = curve([(2.9, 2.2), (2.4, 2.4), (1.8, 2.8), (1.2, 3.4), (.5, 4.4), (-1, 4.2)], .1)
    tap = curve([(2.9, .05), (2.2, .1), (1.6, .16), (1.0, .2), (.4, .1), (-1, 0)], .1)
    mono = loft_field(G, W, Tp, B, n, tap)
    mono = smax(mono, np.sqrt((Z - 2.70)**2 * (Z > 2.70) + 0 * Y) - .19, .12); mono = smax(mono, -1.65 - Z, .1)
    # capó: joroba más alta y corta, cola muy estrecha
    hump = loft_field(G, curve([(-.1, .2), (-.4, .245), (-.75, .235), (-1.1, .175), (-1.45, .12), (-1.9, .085), (-2.25, .062), (-2.45, .05)], .1), curve([(-.1, .66), (-.4, .75), (-.75, .735), (-1.1, .665), (-1.5, .58), (-1.9, .52), (-2.25, .485), (-2.45, .475)], .1),
                      curve([(-.1, .1), (-1.2, .12), (-1.6, .2), (-2.0, .32), (-2.45, .37)], .1), curve([(-.1, 2.8), (-1, 2.5), (-2.45, 2.2)], .1))
    hump = smax(hump, np.maximum(Z + .2, -2.33 - Z), .06)
    Ws = curve([(-.2, .098), (-.36, .104), (-.6, .092), (-.95, .062), (-1.3, .042), (-1.7, .03), (-2.4, .02)], .07)
    Ts = curve([(-.2, .985), (-.36, .99), (-.6, .968), (-.95, .885), (-1.3, .775), (-1.7, .65), (-2.1, .55), (-2.4, .49)], .08)
    Bs = curve([(-.2, .79), (-.36, .775), (-.6, .55), (-1, .4), (-2.4, .36)], .08)
    vv = curve([(-.2, .34), (-.5, .2), (-.9, 0), (-2.4, 0)], .08)      # boca triangular: más ancha abajo
    zq = z; w, t, b = Ws(zq).astype(F32), Ts(zq).astype(F32), Bs(zq).astype(F32); v = (Y - (t + b)/2) / np.maximum((t - b)/2, .004)
    spine = G.nd(sup(X / (w * (1 - vv(zq).astype(F32) * v)), v, 2.7) - 1)
    spineb = spine; spine = smax(spine, np.maximum(Z - (-.30 - (Y - .88) * .42), -2.32 - Z), .016)
    pil = loft_field(G, curve([(-.2, .06), (-.4, .11), (-.8, .1), (-1.3, .04)], .06), curve([(-.2, .84), (-.6, .8), (-1.3, .6)], .06), curve([(-.2, .5), (-1.3, .45)], .05), lambda q: 2.4 + 0*q)
    pil = smax(pil, np.maximum(Z + .37, -1.25 - Z), .05)
    # pontones de cajón: hombro ancho, techo casi plano, socavado corto, cierre brusco
    Xo = curve([(.7, .655), (.45, .69), (.15, .70), (-.2, .685), (-.55, .62), (-.9, .47), (-1.2, .325), (-1.5, .22), (-1.9, .15), (-2.3, .12)], .09)
    Yt = curve([(.7, .56), (.45, .575), (.15, .572), (-.2, .55), (-.55, .505), (-.9, .44), (-1.2, .385), (-1.5, .34), (-1.9, .3), (-2.3, .28)], .09)
    U = curve([(.7, .16), (.4, .15), (0, .11), (-.5, .06), (-1, .02), (-2.3, 0)], .1); Hs = curve([(.7, .2), (0, .22), (-.6, .2), (-1.2, .12), (-2.3, .06)], .1)
    xo, yt, uu, hs = [f(z).astype(F32) for f in (Xo, Yt, U, Hs)]; rel = np.clip((X - .3) / np.maximum(xo - .3, .05), 0, 1.3); top = yt - .03 * rel ** 2.2
    a = np.clip((yt - hs - Y) / np.maximum(yt - hs - .1, .05), 0, 1); side = xo - uu * (a * a * (3 - 2 * a))
    pod = smax(G.nd(Y - top), G.nd(X - side), curve([(.7, .09), (.2, .12), (-.5, .15), (-2.3, .1)], .1)(z).astype(F32)); pod = smax(pod, .085 - Y, .03)
    front = Z - (.50 + np.clip(.57 - Y, 0, .6) * .10 - np.clip(X - .45, 0, .4) ** 2 * .9); podb = pod     # boca vertical, labio inferior adelantado
    pod = smax(pod, G.nd(front), .03); pod = smax(pod, -1.95 - Z, .1)
    d = smin(mono, hump, .18); d = smin(d, pil, .14); d = smin(d, spine, curve([(-.2, .03), (-.5, .12), (-1, .18), (-2.4, .14)], .1)(z).astype(F32))
    d = smin(d, pod, curve([(.7, .04), (.3, .06), (-.3, .09), (-.8, .15), (-2.3, .14)], .1)(z).astype(F32)); rise = .2 * 1.35 * ss(-1.5, -2.62, z) ** 1.15; d = smax(d, (.082 + rise).astype(F32) - Y, .03)     # el vientre acompaña al techo del difusor
    d0 = d.copy()
    lip = .024
    mouth = smax(smax(podb + lip, .26 - Y + np.clip(.6 - X, 0, .3) * .3, .06), .375 - X, .06); mouth = np.maximum(mouth, .02 - Z); d = smax(d, -mouth, .016)
    aw = np.maximum(smax(spineb + .02, .81 - Y, .03), -.66 - Z); d = smax(d, -aw, .01)
    q = np.where(Z > -.12, (Z + .12) / .74, (Z + .12) / .31); cock = G.nd((np.abs(q) ** np.where(Z > -.12, 2.1, 3.4) + (np.abs(X) / .238) ** 2.4) - 1); cock = smax(cock, .33 - Y, .06); d = smax(d, -cock, .022)
    d = blur(d, 1.1); F = Field(G, d, True, 1.5); F.d0 = Field(G, d0, True); return F

if __name__ == '__main__':
    import time; t = time.time(); F = body_f1(.01); V, Q = F.mesh(); print('body', len(V), len(Q), time.time() - t)
