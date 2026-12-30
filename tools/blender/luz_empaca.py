# Une lo horneado (luz_hornea.py) en game/assets/luz/<id>.webp en gris: mitad de arriba = cielo libre; mitad de abajo (sólo donde hay focos) = luz de los focos
# (raíz de valor/2.2, 1 = media de la pista). Escribe game/js/luzMapas.js con el encuadre. Uso: python luz_empaca.py carpeta id…
import sys, json, numpy as np, os
from PIL import Image
from scipy.ndimage import gaussian_filter as G, distance_transform_edt as edt
D, ids = sys.argv[1], sys.argv[2:]; R = os.path.abspath(os.path.dirname(__file__) + '/../..'); js = R + '/game/js/luzMapas.js'
M = json.loads(open(js).read().split('LUZ_MAPAS = ')[1].rstrip().rstrip(';')) if os.path.exists(js) else {}
os.makedirs(R + '/game/assets/luz', exist_ok=True)
for ID in ids:
    j = json.load(open(f'{D}/{ID}.json')); A = np.load(f'{D}/{ID}_A.npy').astype('f8'); n = len(A); m = j['S'] / n; P = np.array(j['pts']); yy, xx = np.mgrid[0:n, 0:n]
    pu = (P[:, 0] - j['x0']) / m; pv = (P[:, 2] - j['z0']) / m; t = np.ones((n, n), bool); K = 6
    for k in range(K): q = k / K; a = pu * (1 - q) + np.roll(pu, -1) * q; b = pv * (1 - q) + np.roll(pv, -1) * q; t[np.clip(b.astype(int), 0, n - 1), np.clip(a.astype(int), 0, n - 1)] = False
    d = edt(t) * m; half = P[:, 3].mean(); borde = d - half; den = (A > .06) & np.isfinite(A) & (d < 118)
    ss = lambda a, b, x: (lambda u: u * u * (3 - 2 * u))(np.clip((x - a) / (b - a), 0, 1))
    def llena(X, s):      # bajo los edificios no hay dato: se rellena con lo de al lado para que no manche el borde
        w = den.astype('f8'); f = G(X * w, s) / np.maximum(G(w, s), 1e-4); g = G(X * w, 4) / np.maximum(G(w, 4), 1e-6); return np.where(G(w, s) > .15, f, np.clip(g, 0, 3))
    osc = np.ones((n, n), bool); I = P[:, 4] < .99; osc[np.clip(pv[I].astype(int), 0, n - 1), np.clip(pu[I].astype(int), 0, n - 1)] = False; tun = 1 - ss(12, 22, edt(osc) * m) if I.any() else np.zeros((n, n))
    a = llena(A, .7); a = np.clip(a / a[d < half].mean() ** .65, .12, 1)      # en calles cerradas la exposición ya compensa buena parte
    # más allá de lo horneado (110 m) no hay dato: el mapa se funde a «cielo libre» antes de terminar; el túnel tiene sus luminarias
    a += (1 - a) * np.maximum(ss(80, 108, d), tun)
    capas = [a]; info = ''
    if j['focos']:
        F = np.minimum(np.load(f'{D}/{ID}_F.npy').astype('f8'), 8); f = llena(F, 1.1); on = d < half; f /= f[on].mean(); info = 'focos en pista p5/50/95 ' + str(np.percentile(f[on], [5, 50, 95]).round(2)); e = next((e for e in np.arange(1, .3, -.05) if np.divide(*np.percentile(.12 + .88 * np.maximum(f[on], 0) ** e, [95, 5])) < 4.6), .35); f = .12 + .88 * np.maximum(f, 0) ** e; f /= f[on].mean(); f = np.where(f > 1.5, 1.5 + (1 - np.exp(-(f - 1.5) / .6)) * .6, f); f += (1 - f) * np.maximum(ss(14, 42, borde), tun); capas.append(np.sqrt(np.clip(f / 2.2, 0, 1)))
    ys, xs = np.nonzero(d < 110); u0, u1, v0, v1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1; T = max(1., j['S'] / 2048); w, h = [int(np.ceil(v * m / T / 4) * 4) for v in (u1 - u0, v1 - v0)]
    im = np.concatenate([np.asarray(Image.fromarray((c[v0:v1, u0:u1] * 255).astype('f4')).resize((w, h), Image.BILINEAR if T / m < 1.5 else Image.BOX)) for c in capas]); out = f'{R}/game/assets/luz/{ID}.webp'; Image.fromarray(np.clip(im + .5, 0, 255).astype('u1')).convert('RGB').save(out, quality=82, method=6)
    M[ID] = [round(j['x0'] + u0 * m, 2), round(j['z0'] + v0 * m, 2), round((u1 - u0) * m, 2), round((v1 - v0) * m, 2), w, h, 1 if j['focos'] else 0]; print(ID, w, h, os.path.getsize(out) // 1024, 'KB cielo medio en pista', round(a[d < half].mean(), 2), info)
open(js, 'w').write('// Lo escribe tools/blender/luz_empaca.py: encuadre de cada mapa de luz horneado [x0, z0, ancho m, fondo m, píxeles, píxeles, ¿focos?]\nexport const LUZ_MAPAS = ' + json.dumps(M, separators=(',', ':')) + ';\n')
