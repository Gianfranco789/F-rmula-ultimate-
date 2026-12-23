# Personas (3/3): solucionador de poses propio (numpy). Coordenadas del JUEGO: +X izquierda de la persona, +Y arriba, +Z delante.
# Cada clip es un conjunto de pistas independientes con claves; manos y pies van por cinemática inversa, así que lo que toca
# (volante, halo, suelo, trofeo) queda clavado y no patina.
import math, numpy as np
D2 = math.pi / 180
def rot(ax, a):
    c, s = math.cos(a), math.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax])
def axang(k, a): k = k / (np.linalg.norm(k) + 1e-12); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
def ypr(v): return rot('y', v[0] * D2) @ rot('x', v[1] * D2) @ rot('z', v[2] * D2)   # cabeceo + = adelante
def nz(v): return v / (np.linalg.norm(v) + 1e-12)
def basis(f, p): f = nz(np.asarray(f, float)); p = np.asarray(p, float); p = nz(p - f * (p @ f)); return np.stack([f, p, np.cross(f, p)], 1)
def frac(R, k):   # fracción de una rotación
    a = math.acos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    if a < 1e-6: return np.eye(3)
    return axang(np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]), a * k)
def pch(ts, vs, t):
    """hermite monótono: donde dos claves coinciden, el valor queda quieto"""
    n = len(ts)
    if t <= ts[0]: return vs[0]
    if t >= ts[-1]: return vs[-1]
    i = int(np.searchsorted(ts, t, 'right')) - 1; h = ts[i + 1] - ts[i]; u = (t - ts[i]) / h; d = (vs[i + 1] - vs[i]) / h
    def m(j):
        if j == 0 or j == n - 1: return np.zeros_like(vs[0])
        a, b = (vs[j] - vs[j - 1]) / (ts[j] - ts[j - 1]), (vs[j + 1] - vs[j]) / (ts[j + 1] - ts[j]); return np.where(a * b > 0, 2 * a * b / np.where(np.abs(a + b) < 1e-12, 1, a + b), 0)
    a, b = m(i), m(i + 1); return (2 * u**3 - 3 * u * u + 1) * vs[i] + (u**3 - 2 * u * u + u) * h * a + (-2 * u**3 + 3 * u * u) * vs[i + 1] + (u**3 - u * u) * h * b

class Rig:
    def __init__(s, bones):   # bones: {nombre: (cabeza, cola, padre)} en coordenadas del juego
        s.b = bones; s.names = list(bones); s.h = {n: np.array(v[0], float) for n, v in bones.items()}; s.t = {n: np.array(v[1], float) for n, v in bones.items()}; s.par = {n: v[2] for n, v in bones.items()}
        s.hand = {}
        for sd in 'lr':
            w, mid, tip = s.h['hand_' + sd], s.h['middle_01_' + sd], s.t['middle_03_' + sd]; f = nz(mid - w); lat = s.h['index_01_' + sd] - s.h['pinky_01_' + sd]; p = nz(np.cross(f, lat))
            if p @ (tip - mid) < 0: p = -p
            s.hand[sd] = basis(f, p)
        s.ank = s.h['foot_l'][1]
    def solve(s, q):
        """q: canales ya resueltos en mundo → {hueso: (R_mundo, pos)}"""
        W, P = {}, {}; h = s.h
        def child(n, R): p = s.par[n]; W[n] = R; P[n] = P[p] + W[p] @ (h[n] - h[p])
        W['pelvis'] = ypr(q['pr']); P['pelvis'] = np.array(q['pel'], float)
        sp = ypr(q['sp']); a, b = frac(sp, .28), frac(sp, .36)
        child('spine_01', W['pelvis'] @ a); child('spine_02', W['spine_01'] @ b); child('spine_03', W['spine_02'] @ b)
        C = W['spine_03']; hd = q['hd']
        if q.get('look') is not None:
            e = P['spine_03'] + C @ (h['head'] - h['spine_03']) + C @ np.array([0, .05, .05]); d = C.T @ (np.array(q['look'], float) - e); y = math.atan2(d[0], d[2]) / D2; pt = -math.atan2(d[1], math.hypot(d[0], d[2])) / D2
            hd = np.array([np.clip(y, -75, 75) + hd[0], np.clip(pt, -45, 50) + hd[1], hd[2]])
        R = ypr(hd); child('neck_01', C @ frac(R, .42)); child('head', C @ R)
        for e in 'lr':
            if 'eye_' + e in h: child('eye_' + e, W['head'] @ ypr((q['ojo'][0], q['ojo'][1], 0)))
        s.C, s.CP = C, P['spine_03']; s.Hd, s.HP = W['head'], P['head']
        if 'casco' in h: child('casco', W['head'])
        if 'objeto' in h: child('objeto', C)
        if q.get('casco') is not None: P['casco'], W['casco'] = q['casco'](s)
        if q.get('obj') is not None: P['objeto'], W['objeto'] = q['obj'](s)
        s.K, s.KP, s.O, s.OP = W['casco'], P['casco'], W['objeto'], P['objeto']
        for sd, sg in (('l', 1), ('r', -1)):
            # ---- brazo
            T, Rh = q['h' + sd](s) ; cl, ua, la, ha = ['%s_%s' % (n, sd) for n in ('clavicle', 'upperarm', 'lowerarm', 'hand')]
            S0 = P['spine_03'] + C @ (h[ua] - h['spine_03']); d = C.T @ nz(T - S0); up = max(0, d[1] + .15) * 24 * D2; fw = np.clip(d[2] - .35, -.8, .7) * 16 * D2 + max(0, -d[0] * sg) * 10 * D2
            up += q['hom'] * D2; child(cl, C @ rot('y', -sg * fw) @ rot('z', sg * up)); child(ua, np.eye(3)); S = P[ua]
            v0, v1 = h[la] - h[ua], h[ha] - h[la]; a, b = np.linalg.norm(v0), np.linalg.norm(v1); d = T - S; L = np.linalg.norm(d); Lm = (a + b) * .995
            if L > Lm: d = d * Lm / L; L = Lm; T = S + d
            u = d / L; ca = np.clip((a * a + L * L - b * b) / (2 * a * L), -1, 1); pole = C @ np.array(q['e' + sd], float); pole = nz(pole - u * (pole @ u)); E = S + u * a * ca + pole * a * math.sqrt(1 - ca * ca)
            n0 = np.cross(v0, v1); n1 = np.cross(E - S, T - E)
            if np.linalg.norm(n1) < 1e-5: n1 = np.cross(E - S, -pole)
            Ru = basis(E - S, n1) @ basis(v0, n0).T; Rl = basis(T - E, n1) @ basis(v1, n0).T
            RH = basis(Rh[0], Rh[1]) @ s.hand[sd].T
            k = nz(T - E); X = RH @ Rl.T; tw = 2 * math.atan2(np.array([X[2, 1] - X[1, 2], X[0, 2] - X[2, 0], X[1, 0] - X[0, 1]]) @ k / 4, (1 + np.trace(X)) / 4 + 1e-9); tw = (tw + math.pi) % (2 * math.pi) - math.pi; tw = np.clip(tw, -2.6, 2.6)
            W[ua] = axang(nz(E - S), tw * .16) @ Ru; child(la, axang(k, tw * .60) @ Rl); child(ha, RH); s.miss = max(getattr(s, 'miss', 0), np.linalg.norm(P[ha] - T))
            # ---- dedos
            g = np.atleast_1d(q['g' + sd]); cu = g[0]; th = g[1] if len(g) > 1 else cu; k0 = np.cross(s.hand[sd][:, 0], s.hand[sd][:, 1])
            for j, f in enumerate(('index', 'middle', 'ring', 'pinky')):
                prev = RH; c = cu * (1 + .06 * j) + (.05 * (j - 1.5) if cu < .3 else 0)
                for i, m in enumerate((64, 78, 44)): n = '%s_0%d_%s' % (f, i + 1, sd); prev = prev @ axang(k0, m * D2 * c); child(n, prev)
            prev = RH
            for i, m in enumerate((22, 34, 40)):
                n = 'thumb_0%d_%s' % (i + 1, sd); ta = np.cross(nz(s.t[n] - s.h[n]), nz(h['pinky_01_' + sd] - h['thumb_02_' + sd])); prev = prev @ axang(ta, m * D2 * th); child(n, prev)
            # ---- pierna
            th_, ca_, fo, ba = ['%s_%s' % (n, sd) for n in ('thigh', 'calf', 'foot', 'ball')]; F = q['f' + sd]; Rf = rot('y', F[3] * D2); pit = F[4] * D2; base = np.array(F[:3], float)
            pv = (h[ba] - h[fo]) * [0, 0, 1] if pit > 0 else np.array([0, 0, -.055]); pv = pv + np.array([0, -s.ank, 0]); Rq = Rf @ rot('x', pit)
            A = base + [0, s.ank, 0] + Rf @ pv - Rq @ pv; child(th_, np.eye(3)); S = P[th_]; v0, v1 = h[ca_] - h[th_], h[fo] - h[ca_]; a, b = np.linalg.norm(v0), np.linalg.norm(v1); d = A - S; L = np.linalg.norm(d); Lm = (a + b) * .9985
            if L > Lm: s.leg = max(getattr(s, 'leg', 0), L - Lm); d = d * Lm / L; L = Lm; A = S + d
            u = d / L; cs = np.clip((a * a + L * L - b * b) / (2 * a * L), -1, 1); pole = W['pelvis'] @ rot('y', sg * q['k' + sd] * D2) @ np.array([0, .25, 1.]) * .55 + Rf @ rot('y', sg * q['k' + sd] * D2) @ np.array([0, 0, 1.]) * .45; pole = nz(pole - u * (pole @ u)); K = S + u * a * cs + pole * a * math.sqrt(1 - cs * cs)
            lat1 = np.cross(pole, u); lat1 = lat1 if np.cross([0, 0, 1.], [0, -1., 0])[0] > 0 else -lat1; lat0 = np.array([1., 0, 0])
            W[th_] = basis(K - S, lat1) @ basis(v0, lat0).T; child(ca_, basis(A - K, lat1) @ basis(v1, lat0).T); child(fo, Rq); child(ba, Rq @ rot('x', -min(max(pit, 0), .9) * .9))
        return W, P

DEF = dict(pel=(0, .955, 0), pr=(0, 0, 0), sp=(0, 2, 0), hd=(0, 0, 0), ojo=(0, 0), hom=(0,), el=(.55, -.55, -.75), er=(-.55, -.55, -.75), gl=(.32, .2), gr=(.32, .2), fl=(.115, 0, 0, 7, 0), fr=(-.115, 0, 0, -7, 0), kl=(6,), kr=(6,))
HANG = {'l': ('C', .275, -.245, .045, .10, -1, .12, -.9, 0, -.25), 'r': ('C', -.275, -.245, .045, -.10, -1, .12, .9, 0, -.25)}
def FR(r, sp):   # W mundo · C pecho · H cabeza · K casco · O objeto · P pelvis
    return {'W': lambda: (np.eye(3), np.zeros(3)), 'C': lambda: (r.C, r.CP), 'H': lambda: (r.Hd, r.HP), 'K': lambda: (r.K, r.KP), 'O': lambda: (r.O, r.OP)}[sp]()
class Clip:
    """pistas: canal → [(t, valor)]. Manos: (espacio, x,y,z, dedos xyz, palma xyz); espacios W mundo, C pecho, H cabeza."""
    def __init__(s, name, dur, loop=False, **tr):
        s.name, s.dur, s.loop, s.tr = name, dur, loop, {}; s.fn = {}
        for k in ('hl', 'hr'): tr.setdefault(k, [(0, HANG[k[1]])])
        for k, v in DEF.items(): tr.setdefault(k, [(0, v)])
        for k, v in tr.items():
            if callable(v): s.fn[k] = v
            else: s.tr[k] = ([a for a, _ in v], [b for _, b in v])
    def at(s, t):
        q = {}
        for k, (ts, vs) in s.tr.items():
            if k in ('hl', 'hr'):
                def f(r, ts=ts, vs=vs):
                    out = []
                    for v in vs: R, O = FR(r, v[0]); out.append(np.concatenate([O + R @ np.array(v[1:4], float), nz(R @ np.array(v[4:7], float)), nz(R @ np.array(v[7:10], float))]))
                    a = pch(ts, out, t); return a[:3], (a[3:6], a[6:9])
                q[k] = f
            elif k in ('casco', 'obj'):
                def g(r, ts=ts, vs=vs):
                    out = []
                    for v in vs: R, O = FR(r, v[0]); M = R @ ypr(v[4:7]); out.append(np.concatenate([O + R @ np.array(v[1:4], float), M[:, 0], M[:, 1]]))
                    a = pch(ts, out, t); y = nz(a[6:9]); x = nz(a[3:6] - y * (a[3:6] @ y)); return a[:3], np.stack([x, y, np.cross(x, y)], 1)
                q[k] = g
            else: q[k] = pch(ts, [np.array(v, float) for v in vs], t)
        for k, f in s.fn.items(): q[k] = (lambda r, f=f: f(t, r)) if k in ('hl', 'hr', 'casco', 'obj') else f(t)
        q['hom'] = float(np.atleast_1d(q['hom'])[0])
        for k in ('kl', 'kr'): q[k] = float(np.atleast_1d(q[k])[0])
        # vida: respiración y microbalanceo
        if s.name != 'conducir':
            w = 2 * math.pi * max(1, round(s.dur / 3.6)) / s.dur if s.loop else 1.75; q['sp'] = np.array(q['sp']) + np.array([0, -.9 * math.sin(w * t), 0]); q['hd'] = np.array(q['hd']) + np.array([0, .7 * math.sin(w * t), 0])
        return q
