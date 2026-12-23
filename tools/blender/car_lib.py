# FORMULA ULTIMATE — utilidades de modelado de monoplazas (Blender 5.3, sólo bpy + numpy + openvdb).
#
# Convenio: todo se modela en EJES DEL JUEGO (metros): +Z adelante, +Y arriba, +X = izquierda del coche.
# mesh_obj() lo pasa a ejes de Blender (x, -z, y); al exportar con export_yup=True vuelve a los del juego.
#
# Dos familias de superficies:
#  · Carrocería orgánica → campo de distancias (SDF) en rejilla: monocasco, pontones y capó son volúmenes definidos por
#    curvas longitudinales, fundidos con uniones suaves C2 (radios de acuerdo reales, sin bultos que se cruzan) y con
#    tomas/habitáculo vaciados de verdad. Se malla con OpenVDB, se diezma por LOD y las normales salen del gradiente del
#    campo (reflejos limpios aunque el LOD tenga pocos triángulos).
#  · Alas, suelo, placas, brazos, ruedas → superficies paramétricas (shell/wing/sweep/lathe) con canto redondeado.
import bpy, bmesh, math, sys, os
import numpy as np
import openvdb

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
F32 = np.float32

# ------------------------------------------------------------------ curvas
def pchip(xk, yk, x):
    xk = np.asarray(xk, float); yk = np.asarray(yk, float)
    h = np.diff(xk); d = np.diff(yk) / h; m = np.zeros(len(xk))
    for i in range(1, len(xk) - 1):
        if d[i-1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i-1], h[i] + 2 * h[i-1]
            m[i] = (w1 + w2) / (w1 / d[i-1] + w2 / d[i])
    m[0], m[-1] = d[0], d[-1]
    x = np.clip(x, xk[0], xk[-1]); i = np.clip(np.searchsorted(xk, x) - 1, 0, len(h) - 1)
    t = (x - xk[i]) / h[i]; t2 = t * t; t3 = t2 * t
    return (2*t3-3*t2+1)*yk[i] + (t3-2*t2+t)*h[i]*m[i] + (-2*t3+3*t2)*yk[i+1] + (t3-t2)*h[i]*m[i+1]

def curve(keys, sm=.05):
    """claves (z, valor) → función suave (PCHIP + suavizado gaussiano sm metros: curvatura continua)"""
    k = sorted(keys); xk = [a for a, _ in k]; yk = [b for _, b in k]
    pad = sm * 4 + .01; xs = np.linspace(xk[0] - pad, xk[-1] + pad, 3000); ys = pchip(xk, yk, xs)
    # extrapolación lineal en los extremos para que el suavizado no aplane las puntas
    s0 = (ys[np.searchsorted(xs, xk[0] + .02)] - yk[0]) / .02; s1 = (yk[-1] - ys[np.searchsorted(xs, xk[-1] - .02)]) / .02
    ys = np.where(xs < xk[0], yk[0] + s0 * (xs - xk[0]), np.where(xs > xk[-1], yk[-1] + s1 * (xs - xk[-1]), ys))
    if sm > 0:
        dx = xs[1] - xs[0]; r = int(3 * sm / dx); g = np.exp(-.5 * (np.arange(-r, r + 1) * dx / sm) ** 2); g /= g.sum()
        ys = np.convolve(np.pad(ys, r, mode='reflect', reflect_type='odd'), g, mode='valid')
    return lambda z: np.interp(z, xs, ys)

def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t

def catmull(P, n, closed=False):
    """curva Catmull-Rom centrípeta remuestreada a longitud de arco constante"""
    P = np.asarray(P, float); N = len(P); out = []
    segs = N if closed else N - 1
    for i in range(segs):
        g = (lambda j: P[j % N]) if closed else (lambda j: P[min(max(j, 0), N - 1)] if 0 <= j < N else (2 * P[0] - P[1] if j < 0 else 2 * P[-1] - P[-2]))
        p0, p1, p2, p3 = g(i - 1), g(i), g(i + 1), g(i + 2)
        t0 = 0; t1 = t0 + max(1e-6, np.linalg.norm(p1 - p0)) ** .5; t2 = t1 + max(1e-6, np.linalg.norm(p2 - p1)) ** .5; t3 = t2 + max(1e-6, np.linalg.norm(p3 - p2)) ** .5
        for t in np.linspace(t1, t2, 24, endpoint=False):
            A1 = (t1-t)/(t1-t0)*p0+(t-t0)/(t1-t0)*p1; A2 = (t2-t)/(t2-t1)*p1+(t-t1)/(t2-t1)*p2; A3 = (t3-t)/(t3-t2)*p2+(t-t2)/(t3-t2)*p3
            B1 = (t2-t)/(t2-t0)*A1+(t-t0)/(t2-t0)*A2; B2 = (t3-t)/(t3-t1)*A2+(t-t1)/(t3-t1)*A3
            out.append((t2-t)/(t2-t1)*B1+(t-t1)/(t2-t1)*B2)
    out.append(P[0] if closed else P[-1]); out = np.array(out)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    s = np.linspace(0, L[-1], n + 1)
    r = np.stack([np.interp(s, L, out[:, k]) for k in range(3)], 1)
    return r[:-1] if closed else r

# ------------------------------------------------------------------ SDF
class Grid:
    def __init__(s, lo, hi, h):
        s.h = h; s.lo = np.array(lo, float); n = [int(math.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]; s.n = n
        ax = [(s.lo[i] + np.arange(n[i]) * h).astype(F32) for i in range(3)]; s.ax = ax
        s.X = ax[0][:, None, None]; s.Y = ax[1][None, :, None]; s.Z = ax[2][None, None, :]
    def full(s, a): return np.broadcast_to(a, s.n).astype(F32)
    def nd(s, F, lim=.3):
        """convierte un campo implícito cualquiera en distancia aproximada: F/|∇F|"""
        F = s.full(F); gx, gy, gz = np.gradient(F, s.h)
        g = np.sqrt(gx*gx + gy*gy + gz*gz); return np.clip(F / np.maximum(g, .35), -lim, lim).astype(F32)

def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * h * k / 6
def smax(a, b, k): return -smin(-a, -b, k)
def sup(u, v, n): return (np.abs(u) ** n + np.abs(v) ** n) ** (1 / n)
def capsule(G, a, b, ra, rb=None):
    a = np.array(a, float); b = np.array(b, float); d = b - a; rb = ra if rb is None else rb
    t = np.clip(((G.X-a[0])*d[0] + (G.Y-a[1])*d[1] + (G.Z-a[2])*d[2]) / d.dot(d), 0, 1)
    return np.sqrt((G.X-a[0]-t*d[0])**2 + (G.Y-a[1]-t*d[1])**2 + (G.Z-a[2]-t*d[2])**2) - (ra + (rb-ra)*t)
def ellipsoid(G, c, r):
    k = np.sqrt(((G.X-c[0])/r[0])**2 + ((G.Y-c[1])/r[1])**2 + ((G.Z-c[2])/r[2])**2)
    return G.nd(k - 1, .4)
def rbox(G, c, half, r, rx=0, ry=0, rz=0):
    x, y, z = G.X - c[0], G.Y - c[1], G.Z - c[2]
    for ang, (p, q) in ((rx, 'yz'), (ry, 'zx'), (rz, 'xy')):
        if ang:
            v = {'x': x, 'y': y, 'z': z}; co, si = math.cos(-ang), math.sin(-ang)
            v[p], v[q] = co * v[p] - si * v[q], si * v[p] + co * v[q]; x, y, z = v['x'], v['y'], v['z']
    q = [np.abs(a) - (h - r) for a, h in ((x, half[0]), (y, half[1]), (z, half[2]))]
    return np.sqrt(np.maximum(q[0], 0)**2 + np.maximum(q[1], 0)**2 + np.maximum(q[2], 0)**2) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r

def blur(a, s):
    r = max(1, int(s * 3 + .5)); g = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2); g = (g / g.sum()).astype(F32)
    for ax in range(3):
        p = [(0, 0)] * 3; p[ax] = (r, r); b = np.pad(a, p, mode='edge'); out = np.zeros_like(a)
        for i, w in enumerate(g):
            sl = [slice(None)] * 3; sl[ax] = slice(i, i + a.shape[ax]); out += w * b[tuple(sl)]
        a = out
    return a

class Field:
    """campo final: muestreo trilineal de distancia y gradiente (normales, proyección sobre la superficie)"""
    def __init__(s, G, D, mirror=False, nsm=1.2):
        lo = G.lo.copy()
        if mirror:   # G.X empieza en -4h…: se refleja la mitad positiva
            k = int(round(-lo[0] / G.h)); D = np.concatenate([D[k+1:][::-1], D[k:]], 0); lo[0] = -(D.shape[0] // 2) * G.h
        s.lo = lo; s.h = G.h; s.D = D
        s.g = [blur(x.astype(F32), nsm) for x in np.gradient(D, G.h)]
    def _s(s, A, P):
        q = (np.asarray(P) - s.lo) / s.h; q = np.clip(q, 0, np.array(A.shape) - 1.001); i = q.astype(int); f = q - i; o = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[:, 0] if a else 1-f[:, 0]) * (f[:, 1] if b else 1-f[:, 1]) * (f[:, 2] if c else 1-f[:, 2])
                    o = o + w * A[i[:, 0]+a, i[:, 1]+b, i[:, 2]+c]
        return o
    def d(s, P): return s._s(s.D, P)
    def n(s, P):
        N = np.stack([s._s(g, P) for g in s.g], 1); return N / np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
    def snap(s, P, it=2):
        P = np.array(P, float)
        for _ in range(it): P -= s.n(P) * s.d(P)[:, None] * .9
        return P
    def cast(s, O, D, t1=1.2, step=.006):
        """primer cruce del rayo O + tD con la superficie (vectorizado)"""
        O = np.atleast_2d(np.asarray(O, float)); D = np.asarray(D, float); D = np.broadcast_to(D / np.linalg.norm(D), O.shape); t = np.zeros(len(O)); hit = np.zeros(len(O), bool)
        while (t < t1).any() and not hit.all():
            v = s.d(O + D * t[:, None]); new = v <= .001; hit |= new; t = np.where(hit | (t >= t1), t, t + np.maximum(v * .7, step * .25))
            if (hit | (t >= t1)).all(): break
        return O + D * t[:, None], hit
    def mesh(s):
        g = openvdb.FloatGrid(float(s.D.max())); g.copyFromArray(s.D)
        p, t, q = g.convertToPolygons(0.0, 0.0)
        V = s.snap(p.astype(float) * s.h + s.lo, 2)
        F = [tuple(x[::-1]) for x in q.tolist()] + [tuple(x[::-1]) for x in t.tolist()]
        # orientación: comprobar con el gradiente
        f = np.array(F[0]); a, b, c = V[f[0]], V[f[1]], V[f[2]]
        if np.dot(np.cross(b - a, c - a), s.n(a[None])[0]) < 0: F = [x[::-1] for x in F]
        return V, F

# ------------------------------------------------------------------ superficies paramétricas (devuelven V, F)
def grid_faces(n, m, wrap=False, off=0, flip=False):
    F = []
    for i in range(n - 1):
        for j in range(m if wrap else m - 1):
            a, b = off + i*m + j, off + i*m + (j+1) % m; c, d = b + m, a + m
            F.append((a, d, c, b) if flip else (a, b, c, d))
    return F
def orient(V, F, o=None, inv=False):
    """caras coherentes y hacia fuera (bmesh las hace consistentes; el signo sale del volumen respecto a o)"""
    V = np.asarray(V, float); bm = bmesh.new(); vs = [bm.verts.new(p) for p in V.tolist()]; L = []
    for f in F: L.append(bm.faces.new([vs[i] for i in f]))
    for i, v in enumerate(vs): v.index = i
    bmesh.ops.recalc_face_normals(bm, faces=L); F = [tuple(v.index for v in f.verts) for f in L]; bm.free()
    c = np.zeros(3) if o is None else np.array(o, float); W = V - (V.mean(0) if o is None else c); vol = 0
    for f in F:
        for k in range(1, len(f) - 1): vol += np.dot(W[f[0]], np.cross(W[f[k]], W[f[k+1]]))
    return V, ([f[::-1] for f in F] if (vol < 0) != inv else F)

def shell(P, t, rim=.45):
    """chapa curva cerrada con canto redondeado. P: (nu, nv, 3); t: grosor escalar o (nu,nv)"""
    P = np.asarray(P, float); nu, nv = P.shape[:2]; t = np.broadcast_to(t, (nu, nv))
    du = np.gradient(P, axis=0); dv = np.gradient(P, axis=1); N = np.cross(du, dv); N /= np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None]
    # las caras se meten un poco hacia dentro en el borde; el anillo exterior queda en el plano medio → canto en bisel
    Q = P.copy()
    def inset(i, j, ii, jj):
        d = P[ii, jj] - P[i, j]; L = max(1e-9, np.linalg.norm(d)); return P[i, j] + d / L * min(L * .45, t[i, j] * rim)
    for i in range(nu): Q[i, 0] = inset(i, 0, i, 1); Q[i, -1] = inset(i, nv-1, i, nv-2)
    for j in range(nv):
        a, b = Q[0, j].copy(), Q[-1, j].copy(); d = P[1, j] - P[0, j]; L = max(1e-9, np.linalg.norm(d)); Q[0, j] = a + d/L*min(L*.45, t[0, j]*rim)
        d = P[-2, j] - P[-1, j]; L = max(1e-9, np.linalg.norm(d)); Q[-1, j] = b + d/L*min(L*.45, t[-1, j]*rim)
    A = (Q + N * t[..., None] / 2).reshape(-1, 3); B = (Q - N * t[..., None] / 2).reshape(-1, 3); k = nu * nv
    F = grid_faces(nu, nv) + grid_faces(nu, nv, off=k, flip=True)
    ring = [(i, 0) for i in range(nu)] + [(nu-1, j) for j in range(1, nv)] + [(i, nv-1) for i in range(nu-2, -1, -1)] + [(0, j) for j in range(nv-2, 0, -1)]
    R = np.array([P[i, j] for i, j in ring]); V = np.concatenate([A, B, R]); m = len(ring)
    for q in range(m):
        i, j = ring[q]; i2, j2 = ring[(q+1) % m]; a, a2 = i*nv+j, i2*nv+j2; r, r2 = 2*k+q, 2*k+(q+1) % m
        F += [(a, r, r2, a2), (r, k+a, k+a2, r2)]
    return orient(V, F)

def airfoil(N=10, th=.1, ca=.05, te=.012):
    """perfil NACA simplificado con borde de salida redondeado; devuelve bucle (x: 0 ataque → 1 salida, y)"""
    b = np.linspace(0, 1, N + 1); x = (1 - np.cos(b * np.pi)) / 2
    t = 5 * th * (.2969*np.sqrt(x) - .126*x - .3516*x**2 + .2843*x**3 - .1036*x**4) + te / 2 * x; c = ca * 4 * x * (1 - x) * (1.15 - .3 * x)
    return np.concatenate([np.stack([x, c + t], 1), np.stack([x[1:], c[1:] - t[1:]], 1)[::-1]])

def wing(st, loop, caps=True):
    """ala por estaciones: dict x,y,z (borde de ataque), c cuerda, p ángulo (+ salida arriba), t escala de grosor"""
    P = np.array([[s['x'], s['y'], s['z']] for s in st], float); n = len(st); V = []
    for i, s in enumerate(st):
        T = P[min(n-1, i+1)] - P[max(0, i-1)]; T /= np.linalg.norm(T)
        # el perfil se mantiene en planos z-y (como el ala real entre placas) salvo que la envergadura gire mucho
        d = np.array([0, math.sin(s['p']), -math.cos(s['p'])]); d -= T * d.dot(T) * .6; d /= np.linalg.norm(d)
        u = np.cross(d, T); u /= np.linalg.norm(u)
        ref = np.array([0, math.cos(s['p']), math.sin(s['p'])])
        if s.get('up') is not None: ref = np.array(s['up'], float)
        if u.dot(ref) < 0: u = -u
        V.append(P[i] + loop[:, :1] * s['c'] * d + loop[:, 1:] * s['c'] * s.get('t', 1) * u)
    m = len(loop); F = grid_faces(n, m, wrap=True); V = np.concatenate(V)
    if caps:
        h = (m + 1) // 2
        for base in (0, (n-1) * m):
            for k in range(1, h - 1):
                a, b, c, d = base+k, base+k+1, base+m-k-1, base+m-k
                q = (a, b, c, d) if len({a, b, c, d}) == 4 else None
                if q: F.append(q if base else q[::-1])
            F.append((base, base+1, base+m-1) if base else (base+m-1, base+1, base))
    # caras degeneradas fuera, orientación global
    F = [tuple(dict.fromkeys(f)) for f in F]; F = [f for f in F if len(f) > 2]
    return orient(V, F)

def span(x0, x1, n, fn, cos=True):
    out = []
    for i in range(n + 1):
        t = i / n; t = (1 - math.cos(t * math.pi)) / 2 if cos else t; x = x0 + (x1 - x0) * t; out.append({'x': x, **fn(x)})
    return out

def sweep(path, sec, closed=False, up=(0, 1, 0), scale=None, caps=True):
    """barrido de una sección cerrada 2D [(a,b)] (a: lateral, b: 'arriba') a lo largo de path con marco de vector fijo"""
    P = np.asarray(path, float); n = len(P); up = np.array(up, float); V = []; m = len(sec); sec = np.asarray(sec, float)
    for i in range(n):
        T = (P[(i+1) % n] - P[i-1]) if closed else (P[min(n-1, i+1)] - P[max(0, i-1)]); T /= np.linalg.norm(T)
        A = np.cross(up, T); L = np.linalg.norm(A); A = A / L if L > 1e-4 else np.array([1., 0, 0]); B = np.cross(T, A)
        k = scale(i / max(1, n-1)) if scale else (1, 1)
        V.append(P[i] + sec[:, :1] * k[0] * A + sec[:, 1:] * k[1] * B)
    V = np.concatenate(V); F = grid_faces(n, m, wrap=True)
    if closed: F += [(a, b, c, d) for a, b, c, d in [((n-1)*m+j, (n-1)*m+(j+1) % m, (j+1) % m, j) for j in range(m)]]
    elif caps: F += [tuple(range(m))[::-1], tuple((n-1)*m + k for k in range(m))]
    return orient(V, F)
def ell(a, b, n=10, pw=2.0):
    t = np.arange(n) / n * 2 * np.pi; c, s = np.cos(t), np.sin(t); return np.stack([np.sign(c)*np.abs(c)**(2/pw)*a, np.sign(s)*np.abs(s)**(2/pw)*b], 1)

def strut(a, b, thick, chord, N=6, k0=1., k1=1., tw=0., segs=1):
    """brazo de suspensión con sección aerodinámica real (perfil simétrico, cuerda en el sentido de la marcha)"""
    a, b = np.array(a, float), np.array(b, float); d = b - a; d /= np.linalg.norm(d); z = np.array([0, math.sin(tw), -math.cos(tw)]); z -= d * d.dot(z); z /= np.linalg.norm(z); u = np.cross(d, z)
    L = airfoil(N, 1., 0, .12); L[:, 0] -= .38; V = []
    for i in range(segs + 1):
        t = i / segs; k = lerp(k0, k1, t); V.append(a + (b - a) * t + L[:, :1] * chord * k * z + L[:, 1:] * thick * k * .98 * u)
    m = len(L); return orient(np.concatenate(V), grid_faces(segs + 1, m, wrap=True) + [tuple(range(m))[::-1], tuple(segs*m + k for k in range(m))])

def lathe(prof, seg, axis='x', c=(0, 0, 0), close=False, a0=0., a1=2*math.pi, inv=False):
    """revolución: prof [(r, h)] alrededor del eje indicado"""
    full = abs(a1 - a0 - 2*math.pi) < 1e-6; n = seg if full else seg + 1; prof = np.asarray(prof, float); V = []
    for i in range(n):
        t = a0 + (a1 - a0) * i / seg; co, si = math.cos(t), math.sin(t); r, h = prof[:, 0], prof[:, 1]
        V.append(np.stack({'x': (h, r*si, r*co), 'z': (r*co, r*si, h), 'y': (r*si, h, r*co)}[axis], 1))
    V = np.concatenate(V) + np.array(c); m = len(prof); F = []
    for i in range(seg):
        for j in range(m if close else m - 1):
            a, b = i*m + j, i*m + (j+1) % m; i2 = (i+1) % n; F.append((a, b, i2*m + (j+1) % m, i2*m + j))
    F2 = []
    for f in F:   # polos
        g = []
        for q in f:
            if not g or np.linalg.norm(V[q] - V[g[-1]]) > 1e-7: g.append(q)
        if len(g) > 2 and np.linalg.norm(V[g[0]] - V[g[-1]]) < 1e-7: g.pop()
        if len(g) > 2: F2.append(tuple(g))
    return orient(V, F2, c, inv)      # inv: superficie que se ve por dentro (barril, bocas)
def box(c, half, r=.004, rot=None):
    """caja con aristas achaflanadas (24 vértices)"""
    hx, hy, hz = half; r = min(r, hx*.8, hy*.8, hz*.8); V = []; F = []
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2)
    for v in bm.verts: v.co = (v.co.x*hx, v.co.y*hy, v.co.z*hz)
    if r > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=1, affect='EDGES', profile=.5)
    bm.verts.index_update(); V = np.array([v.co[:] for v in bm.verts]); F = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
    if rot is not None: V = V @ np.array(rot).T
    return V + np.array(c), F
def rotm(rx=0, ry=0, rz=0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
def mirror(vf): V, F = vf; V = np.array(V); V[:, 0] *= -1; return V, [f[::-1] for f in F]
def join(*L):
    V, F, o = [], [], 0
    for v, f in L: V.append(np.asarray(v)); F += [tuple(i + o for i in q) for q in f]; o += len(v)
    return np.concatenate(V), F

# ------------------------------------------------------------------ Blender
def to_b(V): V = np.asarray(V, float); return np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
def from_b(V): V = np.asarray(V, float); return np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1)
def mesh_obj(name, V, F, coll=None):
    me = bpy.data.meshes.new(name); me.from_pydata(to_b(V).tolist(), [], [tuple(int(i) for i in f) for f in F]); me.validate(); me.update()
    o = bpy.data.objects.new(name, me); (coll or bpy.context.scene.collection).objects.link(o); return o
def verts_of(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return from_b(a.reshape(-1, 3))
def activate(o):
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
def decimate(o, tris, sym=True):
    me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
    if tris >= n: return o
    activate(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True
    if sym: m.use_symmetry = True; m.symmetry_axis = 'X'
    bpy.ops.object.modifier_apply(modifier='d'); return o
def data_of(o):
    return verts_of(o), [tuple(p.vertices) for p in o.data.polygons]
