# Máscaras de bosque (128 × 128 celdas de 40 m, un bit por celda) alrededor de cada circuito → game/js/bosques.js
# Lee <carpeta osm>/<id>.json (Overpass «out geom» de landuse=forest, natural=wood y, en Zandvoort y Montecarlo, natural=scrub).
# Datos: © colaboradores de OpenStreetMap, ODbL 1.0.   Uso: python3 bosques.py <carpeta osm>
import json, sys, os, base64, numpy as np
AQUI = os.path.dirname(os.path.abspath(__file__)); G = json.load(open(AQUI + '/geo/georef.json')); N, PX = 128, 40; sal = {}
for t in ('monza', 'montecarlo', 'silverstone', 'spa', 'suzuka', 'interlagos', 'albertpark', 'montreal', 'zandvoort', 'imola'):
    f = f'{sys.argv[1]}/{t}.json'
    if not os.path.exists(f) or os.path.getsize(f) < 1200: print(t, 'sin datos'); continue
    g = G[t]; R, T = np.array(g['R']), np.array(g['T']); X = lambda q: (np.array([[(p['lon'] - g['lon0']) * g['mx'], -(p['lat'] - g['lat0']) * g['my']] for p in q]) - T) @ R.T / g['k']
    a, b, c, d = g['bbox']; cen = X([{'lat': (a + c) / 2, 'lon': (b + d) / 2}])[0]; ox, oz = np.round(cen - N * PX / 2); M = np.zeros((N, N), bool)
    for e in json.load(open(f))['elements']:
        L = [e['geometry']] if e['type'] == 'way' else [m['geometry'] for m in e.get('members', []) if m.get('geometry')]
        S = [np.c_[P[:-1], P[1:]] for P in (X([p for p in q if p]) for q in L if q) if len(P) > 1]
        if not S: continue
        S = np.vstack(S); m = np.zeros((N, N), bool)
        for j in range(N):      # par-impar por filas: vale también para las relaciones con tramos sueltos
            z = oz + (j + .5) * PX; k = (S[:, 1] > z) != (S[:, 3] > z)
            if k.any(): xs = np.sort(S[k, 0] + (S[k, 2] - S[k, 0]) * (z - S[k, 1]) / (S[k, 3] - S[k, 1])); m[j] = np.searchsorted(xs, ox + (np.arange(N) + .5) * PX) % 2 == 1
        M |= m
    sal[t] = [int(ox), int(oz), base64.b64encode(np.packbits(M)).decode()]; print(t, f'{M.mean():.1%}')
open(AQUI + '/../../game/js/bosques.js', 'w').write('// Máscaras de bosque real por circuito (tools/trazados/bosques.py): [x0, z0, bits], 128 × 128 celdas de 40 m.\n// Datos: © colaboradores de OpenStreetMap, licencia ODbL 1.0 (ver LICENSES/OPENSTREETMAP.md).\nconst B = ' + json.dumps(sal, separators=(',', ':')) + ''';
export function bosqueEn(id) { const b = B[id]; if (!b) return null; const s = atob(b[2]); return (x, z) => { const i = Math.floor((x - b[0]) / 40), j = Math.floor((z - b[1]) / 40); if (i < 0 || j < 0 || i > 127 || j > 127) return false; const k = j * 128 + i; return !!(s.charCodeAt(k >> 3) & (128 >> (k & 7))); }; }
''')
