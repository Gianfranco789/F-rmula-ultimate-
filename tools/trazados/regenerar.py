"""Rehace los trazados del juego a partir del conjunto abierto f1-circuits (T. Bacinger, licencia MIT) a escala 1:1.
uso: python3 regenerar.py f1-circuits.geojson trazados-actuales.json salida.json
trazados-actuales.json: [{id, p:[[x,z]…]}] del juego (sólo se usa para conservar la línea de meta y el marco de coordenadas).
A diferencia de la versión anterior no abre las curvas lentas: suaviza lo justo para que el eje sea continuo (radio mínimo 10,5 m)."""
import json, sys, numpy as np
LEN = {'monza': 5793, 'montecarlo': 3337, 'silverstone': 5891, 'spa': 7004, 'suzuka': 5807, 'interlagos': 4309, 'marinabay': 4927, 'sakhir': 5412, 'albertpark': 5278, 'montreal': 4361, 'zandvoort': 4259, 'yasmarina': 5281}
ID = dict(monza='it-1922', montecarlo='mc-1929', silverstone='gb-1948', spa='be-1925', suzuka='jp-1962', interlagos='br-1940', marinabay='sg-2008', sakhir='bh-2002', albertpark='au-1953', montreal='ca-1978', zandvoort='nl-1948', yasmarina='ae-2009')
RMIN = {'montecarlo': 10.5}
cum = lambda p: np.r_[0, np.cumsum(np.hypot(*np.diff(np.vstack([p, p[:1]]), axis=0).T))]
def rs(p, n):
    q = np.vstack([p, p[:1]]); d = cum(p); t = np.linspace(0, d[-1], n, endpoint=False); return np.c_[np.interp(t, d, q[:, 0]), np.interp(t, d, q[:, 1])]
def cat(p, step=1.):       # Catmull-Rom centrípeto cerrado
    out = []; n = len(p)
    for i in range(n):
        P = [p[(i + k) % n] for k in (-1, 0, 1, 2)]; t = [0.]
        for a, b in zip(P, P[1:]): t.append(t[-1] + max(1e-6, np.hypot(*(b - a))) ** .5)
        m = max(1, int(np.hypot(*(P[2] - P[1])) / step)); u = np.linspace(t[1], t[2], m, endpoint=False)[:, None]
        L = lambda a, b, ta, tb: (tb - u) / (tb - ta) * a + (u - ta) / (tb - ta) * b
        A1, A2, A3 = L(P[0], P[1], t[0], t[1]), L(P[1], P[2], t[1], t[2]), L(P[2], P[3], t[2], t[3]); B1, B2 = L(A1, A2, t[0], t[2]), L(A2, A3, t[1], t[3]); out.append(L(B1, B2, t[1], t[2]))
    return np.vstack(out)
def gauss(p, s, ds):
    n = len(p); f = np.fft.fftfreq(n); g = np.exp(-2 * (np.pi * f * s / ds) ** 2)[:, None]; return np.fft.ifft(np.fft.fft(p, axis=0) * g, axis=0).real
def curv(p, ds, h=5.):
    s = max(1, round(h / ds)); a = p - np.roll(p, s, 0); b = np.roll(p, -s, 0) - p; w = np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1)); return w / (s * ds)
def proc(X, Y, sc=None):   # X → Y
    x, y = X - X.mean(0), Y - Y.mean(0); U, s, Vt = np.linalg.svd(x.T @ y); D = np.diag([1, np.sign(np.linalg.det(U @ Vt))]); R = U @ D @ Vt; k = sc or (s * np.diag(D)).sum() / (x ** 2).sum(); e = np.hypot(*((x @ R) * k - y).T); return e, R, k, Y.mean(0) - X.mean(0) @ R * k
if __name__ == '__main__':
    G = {f['properties']['id']: f for f in json.load(open(sys.argv[1]))['features']}; J = json.load(open(sys.argv[2])); OUT = {}
    for t in J:
        k = t['id']; c = np.array(G[ID[k]]['geometry']['coordinates'])[:, :2]; la = np.radians(c[:, 1].mean()); o = np.c_[(c[:, 0] - c[0, 0]) * 111320 * np.cos(la), -(c[:, 1] - c[0, 1]) * 110574]
        if np.hypot(*(o[0] - o[-1])) < 2: o = o[:-1]
        B = rs(np.array(t['p'], float), 1500); p = cat(o); p = rs(p, int(cum(p)[-1])); ds = cum(p)[-1] / len(p)
        p = gauss(p, 4.2, ds)
        for _ in range(60):  # sólo donde el radio baja del mínimo se redondea más
            q = np.abs(curv(p, ds)); bad = q > 1 / RMIN.get(k, 12.5)
            if not bad.any(): break
            w = np.convolve(np.r_[bad, bad, bad].astype(float), np.hanning(27), 'same')[len(p):2 * len(p)]; w = np.minimum(1, w)[:, None] * .5; p = p * (1 - w) + gauss(p, 5, ds) * w
        p *= LEN[k] / cum(p)[-1]; best = None
        for rv in (0, 1):
            A = rs(p[::-1] if rv else p, 1500)
            for sh in range(0, 1500, 5):
                X = np.roll(A, -sh, 0); e = proc(X, B)[0].mean()
                if best is None or e < best[0]: best = (e, rv, sh)
        e0, rv, sh = best; A = rs(p[::-1] if rv else p, 1500); R0 = proc(np.roll(A, -sh, 0), B)[1]; loc = None; W = np.r_[0:170, 1500 - 170:1500]        # la recta de meta y sus curvas mandan
        for q in range(sh - 60, sh + 61):
            X = np.roll(A, -q, 0)[W]; e, R, _, T = proc(X, B[W], 1.)
            if loc is None or e.mean() < loc[0]: loc = (e.mean(), q, R)
        P = np.roll(A, -loc[1], 0); full = p[::-1] if rv else p; i0 = np.hypot(*(full - P[0]).T).argmin(); F = np.roll(full, -i0, 0); F = (F - F[0]) @ R0
        L = cum(F)[-1]; ds = L / len(F); K = np.abs(curv(F, ds, 4)); KM = np.array([np.roll(K, s) for s in range(-6, 7)]).max(0); out = [F[0]]; at = 0.
        while True:
            at += float(np.clip(np.sqrt(8 * .035 / max(KM[int(at / ds) % len(F)], 1e-6)), 2.6, 34))
            if at > L - 2.4: break
            out.append(F[int(at / ds)])
        Q = np.array(out); rr = np.sort(1 / np.maximum(K, 1e-6)); OUT[k] = dict(rev=rv, pts=np.round(Q, 1).tolist())
        print(f"{k:12} {len(Q):4} pts L={cum(Q)[-1]:.0f} rmin={rr[3]:.1f} giro={np.degrees(np.arctan2(R0[0,1],R0[0,0])):.1f}° rev={rv} meta: error local {loc[0]:.1f} m global {e0:.1f} m")
    json.dump(OUT, open(sys.argv[3], 'w'))
