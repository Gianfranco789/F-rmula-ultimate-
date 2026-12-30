#!/usr/bin/env python3
"""Entorno real de cada circuito a partir de OpenStreetMap (ODbL, «© colaboradores de OpenStreetMap»).

Lee  <osm>/<id>.json (Overpass `out body geom`), <osm2>/<id>.json (aparcamientos y plazas; opcional) y geo/georef.json
     (paso de coordenadas del juego a geográficas) y el pasillo real del juego (trazado, muros y boxes, sacado de trackBuilder.js).
Deja game/assets/geo/<id>.json: edificios, tribunas, agua, suelos, calles, puentes, muros, árboles y barcos en metros del juego.

Uso: python3 tools/trazados/entorno.py CARPETA_OSM [--osm2 CARPETA] [id …]        (necesita numpy, scipy y shapely)

Lo que OSM no trae (alturas sin etiqueta, tribunas desmontables de los callejeros, hileras de árboles dentro de un bosque)
se estima aquí y queda marcado: `ap` cuenta los edificios con altura estimada y las tribunas de TEMPORALES llevan ap=1.
"""
import sys, os, json, math, subprocess, tempfile, random, collections
import numpy as np
from scipy.spatial import cKDTree
import shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString, Point, box
from shapely.ops import unary_union, polygonize, linemerge, split
_union = unary_union
def unary_union(g):   # unión tolerante: si la topología falla se repite en una rejilla de 1 cm
    g = [g] if hasattr(g, 'geom_type') else list(g)
    try: return _union(g)
    except shapely.errors.GEOSException: return shapely.union_all([shapely.make_valid(q).buffer(0) for q in g], grid_size=.01)
from shapely.strtree import STRtree

AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.dirname(os.path.dirname(AQUI)); SAL = os.path.join(RAIZ, 'game/assets/geo')
U = 4            # unidades por metro (0,25 m)
CERCA, LEJOS = 350, 950
ORDEN = 'monza montecarlo silverstone spa suzuka interlagos marinabay sakhir albertpark montreal zandvoort yasmarina imola'.split()

# ------------------------------------------------------------------ pasillo del juego (muros, boxes)
JS = r'''
const [,,base,sal]=process.argv,fs=await import('node:fs');await import(base+'/scripts/headless-track.mjs');
const {TRACKS}=await import(base+'/game/js/tracks.js'),{buildTrack}=await import(base+'/game/js/trackBuilder.js'),{planPit}=await import(base+'/game/js/worldBuilder.js'),O={};
for(const d of TRACKS){const t=buildTrack(Object.assign({},d),'baja',{headless:true}),z=planPit(t,!!t.urbano),r=a=>Array.from(a,v=>+v.toFixed(2));
O[d.id]={ds:t.ds,half:t.half,tunel:d.tema.tunel||null,p:t.pts.map(p=>[p.x,p.z,p.y]),s:t.side.map(p=>[p.x,p.z]),L:r(z&&z.side<0?z.vis:t.wallL),R:r(z&&z.side>0?z.vis:t.wallR),pit:z&&{side:z.side,a:z.a,bodyA:z.bodyA,bodyB:z.bodyB,endM:z.endM,face:z.face}}}
fs.writeFileSync(sal,JSON.stringify(O));process.exit(0)'''
def pasillo():
    d = tempfile.mkdtemp(); f = d + '/p.mjs'; open(f, 'w').write(JS); s = d + '/p.json'
    subprocess.run(['node', f, RAIZ, s], check=True); return json.load(open(s))

# ------------------------------------------------------------------ codificación: enteros de longitud variable en 64 letras
ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
class Tira:
    def __init__(s): s.o = []; s.x = s.z = 0
    def n(s, v):                      # natural
        v = int(v); assert v >= 0, v
        while v >= 32: s.o.append(ABC[32 + v % 32]); v //= 32
        s.o.append(ABC[v]); return s
    def i(s, v): v = int(v); return s.n(v * 2 if v >= 0 else -v * 2 - 1)
    def p(s, x, z):                   # punto, relativo al anterior
        a, b = round(x * U), round(z * U); s.i(a - s.x); s.i(b - s.z); s.x, s.z = a, b; return s
    def linea(s, q):
        s.n(len(q))
        for x, z in q: s.p(x, z)
        return s
    def __str__(s): return ''.join(s.o)

def morton(x, z):
    a, b, r = int(x / 25) + 512, int(z / 25) + 512, 0
    for k in range(11): r |= ((a >> k) & 1) << (2 * k) | ((b >> k) & 1) << (2 * k + 1)
    return r

# ------------------------------------------------------------------ carácter de cada lugar
# base: suelo por defecto del juego · orilla: 0 muelle, 1 hierba, 2 escollera, 3 playa · alt: plantas por defecto según superficie
LUGAR = {
  'monza':       dict(base='prado', pal=.5),
  'montecarlo':  dict(base='ciudad', orilla=0, alt=(3, 5, 7, 8), maxe=1500),
  'silverstone': dict(base='prado'), 'spa': dict(base='prado'), 'suzuka': dict(base='prado'),
  'interlagos':  dict(base='prado', alt=(1, 2, 2, 3), maxe=1500),
  'marinabay':   dict(base='ciudad', orilla=0, alt=(2, 4, 6, 8), maxe=1300),
  'sakhir':      dict(base='desierto'),
  'albertpark':  dict(base='prado', orilla=1, alt=(1, 2, 3, 4), maxe=1500),
  'montreal':    dict(base='prado', orilla=2, alt=(2, 2, 3, 4)),
  'imola':       dict(base='prado', alt=(1, 2, 3, 3), maxe=1500),
  'zandvoort':   dict(base='dunas', orilla=3, alt=(2, 2, 3, 4)),
  'yasmarina':   dict(base='desierto', orilla=0, alt=(1, 2, 3, 5)),
}
# Tribunas desmontables (no están en OSM): [desde m, hasta m, lado (+1 derecha del piloto), tipo c/a/t, separación extra]. Situación APROXIMADA,
# según los planos públicos de venta de entradas de cada gran premio.
TEMPORALES = {
  'montecarlo': [[60, 125, -1, 't', 0], [735, 785, -1, 't', 2], [2215, 2375, 1, 't', 1], [2395, 2470, 1, 't', 1], [2545, 2610, 1, 't', 1], [2655, 2790, 1, 't', 1], [2880, 2950, -1, 't', 1]],
  'marinabay': [[4560, 4900, 1, 'c', 1], [20, 130, 1, 'a', 1], [250, 345, -1, 'a', 2], [560, 660, 1, 'a', 2], [1395, 1490, 1, 'a', 2], [2030, 2260, -1, 'a', 2], [2290, 2350, -1, 't', 2], [3090, 3160, 1, 't', 2], [4020, 4080, -1, 'a', 2], [4130, 4330, 1, 'a', 1]],
  'albertpark': [[5010, 5270, -1, 'c', 2], [20, 200, -1, 'a', 2], [330, 430, -1, 'a', 3], [455, 560, 1, 'a', 3], [1010, 1080, -1, 't', 3], [1190, 1290, 1, 'a', 3], [2470, 2580, -1, 'a', 3], [3440, 3560, -1, 'a', 3], [4090, 4180, -1, 'a', 3], [4330, 4440, -1, 'a', 3], [4540, 4640, -1, 'a', 3], [4720, 4830, 1, 'a', 3]],
  'zandvoort': [[3990, 4250, -1, 'a', 3], [10, 190, -1, 'a', 3], [235, 330, -1, 'a', 4], [345, 440, -1, 'a', 4], [820, 900, -1, 'a', 5], [3060, 3180, -1, 'a', 4], [3215, 3400, 1, 'a', 4], [3440, 3560, -1, 'a', 4], [3680, 3800, -1, 'a', 6]],
  'interlagos': [[3900, 4190, 1, 'a', 3], [4215, 4300, 1, 'c', 3], [20, 230, 1, 'c', 3], [900, 1130, 1, 'a', 4], [1290, 1390, 1, 'a', 4]],
  'spa': [[60, 150, -1, 'c', 3], [205, 290, -1, 'a', 5]],
}
BARCOS = {'montecarlo': (150, 1.0), 'yasmarina': (70, .9), 'marinabay': (5, .8), 'zandvoort': (0, 1), 'montreal': (10, .6), 'albertpark': (16, .45)}

# Edificios singulares cuya altura falta (o figura como 0 o sólo con el zócalo) en OSM: altura pública redondeada, APROXIMADA
ALTURAS = {
  'way/161769674': 34, 'relation/8280869': 26, 'way/157719654': 14, 'relation/2093796': 22, 'way/161885377': 12,     # Hôtel de Paris, Casino, Café de Paris, Fairmont, quai Antoine Ier
  'way/46594816': 75, 'way/742205653': 80, 'way/155987124': 80, 'relation/5901695': 135, 'way/303311927': 22, 'way/393090489': 35,  # Marina Centre y Suntec
  'way/46595146': 181, 'way/46595147': 181, 'way/46595145': 75, 'way/427064886': 218, 'way/427064883': 160, 'way/44414529': 90, 'way/46594832': 110,
  'way/335167827': 280, 'way/171999282': 162, 'way/694047464': 280, 'way/171999283': 133, 'way/106193390': 168, 'way/106193386': 175, 'way/407926393': 150, 'way/986973996': 60,
  'way/47300930': 113, 'way/47300926': 100, 'way/1206694672': 245, 'way/560240330': 170, 'way/427064874': 186, 'way/725743263': 160, 'way/1077992828': 175, 'way/1419179267': 160,
  'relation/6985173': 25, 'way/612174812': 40, 'way/155980025': 22, 'relation/13262095': 30,
}
ANCHO = {'motorway': 11, 'trunk': 10, 'primary': 9.5, 'secondary': 8.5, 'tertiary': 7.5, 'residential': 6.5, 'unclassified': 6, 'living_street': 5.5, 'service': 4.6, 'pedestrian': 6, 'motorway_link': 6, 'trunk_link': 6, 'primary_link': 6, 'secondary_link': 6, 'raceway': 10, 'track': 3.2, 'busway': 7, 'footway': 2.4, 'path': 2, 'cycleway': 2.6, 'steps': 2.4}

num = lambda v, d=None: (lambda m: float(m.group()) if m else d)(__import__('re').search(r'-?\d+(\.\d+)?', str(v or '')))
def polis(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [q for p in getattr(g, 'geoms', []) for q in polis(p)]
def lineas(g):
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    return [q for p in getattr(g, 'geoms', []) for q in lineas(p)]
def sana(p):
    if not p.is_valid: p = p.buffer(0)
    return p

def obb(p):
    r = p.minimum_rotated_rectangle; c = np.array(r.exterior.coords)[:4]; a, b = c[1] - c[0], c[2] - c[1]; la, lb = np.hypot(*a), np.hypot(*b)
    if la < lb: a, b, la, lb = b, a, lb, la
    return c.mean(0), (a / max(la, 1e-6)), la, lb, r.area

def hacer(t, P, osm, osm2):
    L = LUGAR[t]; rng = random.Random(sum(map(ord, t))); g = json.load(open(AQUI + '/geo/georef.json'))[t]; R, T = np.array(g['R']), np.array(g['T'])
    X = lambda G: (np.array([[(p['lon'] - g['lon0']) * g['mx'], -(p['lat'] - g['lat0']) * g['my']] for p in G if p]) - T) @ R.T / g['k']
    p = np.array(P['p'])[:, :2]; yy = np.array(P['p'])[:, 2]; s = np.array(P['s']); WL, WR = np.array(P['L']), np.array(P['R']); N, ds = len(p), P['ds']; kd = cKDTree(p)
    # ---- pasillo: por cuadriláteros (el trazado puede cruzarse consigo mismo)
    def cinta(l0, l1, i0=0, i1=None):
        i1 = N if i1 is None else i1; Q = []
        for i in range(i0, i1):
            a, b = i % N, (i + 1) % N; q = Polygon([p[a] + s[a] * l0(a), p[a] + s[a] * l1(a), p[b] + s[b] * l1(b), p[b] + s[b] * l0(b)]); Q.append(q if q.is_valid else q.convex_hull)
        return unary_union(Q).buffer(.02)
    pas = cinta(lambda i: -WL[i], lambda i: WR[i]); cor = pas.buffer(1.2); eje = LineString(np.vstack([p, p[:1]])); boxz = Polygon()
    tun = Polygon()
    if P['tunel']: a, b = [int(f * N) for f in P['tunel']]; tun = cinta(lambda i: -WL[i] - 1.5, lambda i: WR[i] + 1.5, a, b)
    if P['pit']:
        z = P['pit']; m = lambda v: int(round(v / ds)); boxz = cinta(lambda i: z['side'] * min(P['half'], z['face']), lambda i: z['side'] * (z['face'] + 17), m(z['bodyA'] - 8), m(z['bodyB'] + 8))
        boxz = unary_union([boxz, cinta(lambda i: z['side'] * z['face'], lambda i: z['side'] * (z['face'] + 13), m(z['bodyB'] + 8), m(z['bodyB'] + 24))])
    cor = shapely.set_precision(unary_union([cor, boxz]).buffer(0), .01); dist = lambda q: kd.query(q)[0]
    zona = eje.buffer(LEJOS); cerca = eje.buffer(CERCA); caja = box(*(np.r_[p.min(0) - LEJOS, p.max(0) + LEJOS]))
    # ---- lectura de OSM
    E = json.load(open(osm))['elements']
    if osm2 and os.path.exists(osm2): E += json.load(open(osm2))['elements']
    ways, areas, vistos = [], [], set()
    for e in E:
        k = (e['type'], e['id']);
        if k in vistos: continue
        vistos.add(k); tg = e.get('tags', {})
        if e['type'] == 'way' and e.get('geometry'):
            q = X(e['geometry'])
            if len(q) < 2: continue
            ways.append((e, tg, q))
            if len(q) > 3 and np.hypot(*(q[0] - q[-1])) < .5: areas.append((e, tg, sana(Polygon(q))))
        elif e['type'] == 'relation' and e.get('members'):
            o = [LineString(X(m['geometry'])) for m in e['members'] if m.get('geometry') and m.get('role') != 'inner' and len([v for v in m['geometry'] if v]) > 1]; h = [LineString(X(m['geometry'])) for m in e['members'] if m.get('geometry') and m.get('role') == 'inner' and len([v for v in m['geometry'] if v]) > 1]
            if not o: continue
            O = unary_union(list(polygonize(unary_union(o)))); H = unary_union(list(polygonize(unary_union(h)))) if h else Polygon()
            if not O.is_empty: areas.append((e, tg, O.difference(H)))
    areas = [(e, tg, a) for e, tg, a in areas if not a.is_empty and a.intersects(caja)]
    # ================================================= AGUA
    agua = [a for e, tg, a in areas if (tg.get('natural') == 'water' or tg.get('water') or tg.get('waterway') == 'riverbank') and tg.get('amenity') != 'fountain' and tg.get('intermittent') != 'yes' and tg.get('tunnel') != 'yes']
    costa = [LineString(q) for e, tg, q in ways if tg.get('natural') == 'coastline']
    if costa:
        cl = unary_union(costa); big = box(*(np.r_[p.min(0) - 1500, p.max(0) + 1500])); hull = box(*unary_union(costa).bounds)
        # prolonga los extremos abiertos de la costa hasta el marco
        lm = linemerge(cl) if cl.geom_type != 'LineString' else cl; ext = []
        for l in lineas(lm):
            c = np.array(l.coords)
            if np.hypot(*(c[0] - c[-1])) < 1: continue
            for a, b in ((c[0], c[min(6, len(c) - 1)]), (c[-1], c[-min(7, len(c))])):
                v = (a - b) / max(1e-6, np.hypot(*(a - b))); ext.append(LineString([a, a + v * 6000]))
        caras = [f for f in polygonize(unary_union([cl, big.exterior] + ext)) if f.area > 20]; T2 = [(np.array(l.coords)) for l in costa]
        mar = []
        for f in caras:
            f2 = f.buffer(-.4); dentro = fuera = 0
            for c in T2:
                for a, b in zip(c[:-1], c[1:]):
                    v = b - a; d = np.hypot(*v)
                    if d < .5: continue
                    m0 = (a + b) / 2; n = np.array([-v[1], v[0]]) / d * .6                       # +z hacia el sur: derecha del sentido = (-dz, dx)
                    if f2.contains(Point(m0 + n)): dentro += d
                    elif f2.contains(Point(m0 - n)): fuera += d
            if dentro > fuera and dentro > 0: mar.append(f)
        agua += mar
    A = unary_union([a.buffer(.05) for a in agua if a.area > 60]) if agua else Polygon()
    piers = unary_union([Polygon() ] + [LineString(q).buffer(num(tg.get('width'), 3) / 2) if np.hypot(*(q[0] - q[-1])) > 1 else sana(Polygon(q)) if len(q) > 3 else Polygon() for e, tg, q in ways if tg.get('man_made') in ('pier', 'breakwater', 'groyne')])
    A = A.difference(pas.buffer(4.5)).difference(boxz.buffer(8)); fino = [q for q in polis(A) if q.area > 60]; A = MultiPolygon(fino) if fino else Polygon()
    mar_ = Tira(); nA = 0
    for q in polis(A.simplify(.5)):
        q = sana(q)
        for w in polis(q):
            rs = [w.exterior] + [h for h in w.interiors if Polygon(h).area > 40]; d = dist(np.array(w.exterior.coords)).min()
            if w.area < (150 if d < 200 else 900): continue
            tipo = L.get('orilla', 1) if w.area > 5000 else 1 if L.get('orilla') != 0 or t == 'yasmarina' else 0
            mar_.n(tipo).n(len(rs)); nA += 1
            for r in rs:
                c = np.array(r.coords)[:-1]; tol = LineString(r.coords)
                if len(c) > 260: c = np.array(tol.simplify(1.2).coords)[:-1]
                mar_.linea(c)
    # ================================================= EDIFICIOS
    B = []; partes = []; tribunas = []
    for e, tg, a in areas:
        esp = tg.get('building:part')
        nom = (tg.get('name') or '').lower()
        gr = tg.get('building') == 'grandstand' or esp == 'grandstand' or tg.get('leisure') == 'bleachers'
        if gr: tribunas.append((e, tg, a)); continue
        if tg.get('location') == 'underground' or (num(tg.get('layer'), 0) < 0 and 'building' in tg): continue
        if 'building' in tg and tg['building'] != 'no': B.append([e, tg, a, False])
        elif esp and esp != 'no': partes.append([e, tg, a, True])
        elif tg.get('man_made') in ('storage_tank', 'silo', 'gasometer', 'water_tower', 'chimney') : B.append([e, dict(tg, building='tank'), a, False])
    # edificios con partes: valen las partes (Simple 3D Buildings) si cubren casi toda la planta
    if partes:
        tr = STRtree([b[2] for b in partes]); usa = set()
        for b in B:
            h = num(b[1].get('height')); ii = [k for k in tr.query(b[2]) if partes[k][2].intersection(b[2]).area > .6 * partes[k][2].area]
            if ii and unary_union([partes[k][2] for k in ii]).intersection(b[2]).area > .55 * b[2].area:
                b[3] = 'partes'
                for k in ii: usa.add(k); partes[k][1] = dict({kk: v for kk, v in b[1].items() if kk not in ('height', 'building:levels', 'min_height')}, **partes[k][1]); partes[k].append(b[0])
        B = [b for b in B if b[3] != 'partes'] + [[q[4] if len(q) > 4 else q[0], q[1], q[2], True] for k, q in enumerate(partes) if k in usa]
    def altura(tg):
        h = num(tg.get('height'));
        if h and h > 1.5: return h
        l = num(tg.get('building:levels'))
        if l: return l * 3.2 + (1.2 if l > 1 else .8) + (num(tg.get('roof:levels'), 0) * 2.6)
        return None
    con = [(np.array(b[2].centroid.coords[0]), altura(b[1]), b[2].area) for b in B if altura(b[1]) and not b[3]]; kh = cKDTree([c[0] for c in con]) if len(con) > 25 else None
    TIPO = {'house': 6, 'detached': 6.5, 'semidetached_house': 6, 'terrace': 6.5, 'bungalow': 4, 'garage': 2.8, 'garages': 2.8, 'shed': 2.6, 'roof': 5, 'carport': 3.2, 'industrial': 8, 'warehouse': 9, 'hangar': 11, 'static_caravan': 2.8, 'service': 3.2, 'toilets': 3, 'kiosk': 3, 'farm': 7, 'barn': 7, 'farm_auxiliary': 5, 'church': 13, 'cathedral': 18, 'chapel': 9, 'school': 8, 'retail': 6, 'commercial': 9, 'hotel': 20, 'train_station': 8, 'sports_hall': 10, 'bunker': 2.5, 'greenhouse': 4, 'tank': 9, 'container': 2.7, 'hut': 2.6, 'cabin': 3}
    def estima(tg, a):
        k = tg['building'] if 'building' in tg else 'yes'
        if k in TIPO: return TIPO[k]
        c = a.centroid; ar = a.area; pl = L.get('alt', (1, 1, 2, 2)); n = pl[0] if ar < 90 else pl[1] if ar < 260 else pl[2] if ar < 900 else pl[3]
        if k in ('apartments', 'residential') and n < 3 and ar > 200: n = 3
        h = n * 3.2 + .8
        if kh is not None:                                        # media con los vecinos de altura conocida
            d, ii = kh.query(c.coords[0], 6); w = [(con[i][1]) for dd, i in zip(d, ii) if dd < 160 and .4 < con[i][2] / max(ar, 1) < 2.5]
            if len(w) >= 2: h = .4 * h + .6 * float(np.median(w))
        return max(2.6, h)
    def estilo(tg, a, h):
        k = tg.get('building', 'yes'); ar = a.area; nm = (tg.get('name', '') + tg.get('amenity', '') + tg.get('tourism', '')).lower()
        if k in ('roof', 'carport', 'canopy') or tg.get('building:part') == 'roof': return 6
        if k in ('industrial', 'warehouse', 'hangar', 'shed', 'garage', 'garages', 'barn', 'farm_auxiliary', 'greenhouse', 'tank', 'container', 'static_caravan', 'bunker', 'service'): return 4
        if k in ('church', 'cathedral', 'chapel', 'mosque', 'temple', 'civic', 'government', 'public', 'museum') or 'worship' in nm or 'hall' in nm and t == 'marinabay' or 'casino' in nm: return 8
        if t == 'montecarlo': return 5 if k in ('commercial', 'office', 'retail') and ar > 500 else 0
        if t == 'marinabay': return (1 if h > 45 and k not in ('apartments', 'residential') else 2 if k in ('apartments', 'residential') or h > 30 else 8 if h < 18 and ar < 2500 else 5)
        if k in ('house', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'farm', 'hut', 'cabin'): return 7 if t in ('zandvoort', 'silverstone') or (t == 'albertpark' and k == 'terrace') else 3
        if h > 22: return 1 if k in ('office', 'commercial', 'hotel') or (t in ('albertpark', 'yasmarina') and rng.random() < .5) else 2
        if k in ('apartments', 'residential', 'dormitory', 'hotel'): return 3 if h < 8 and ar < 260 else 2
        if t == 'interlagos': return 3 if ar < 350 else 4 if ar > 900 else 2
        if t == 'imola' and ar < 480: return 3
        if t in ('zandvoort', 'monza', 'spa', 'albertpark', 'montreal') and ar < 300: return 7 if t == 'zandvoort' else 3
        return 4 if ar > 1200 and t in ('suzuka', 'silverstone', 'sakhir') else 5
    # edificio de boxes real: si el jugable ya ocupa buena parte de su planta, se omite entero (con sus partes); si sólo lo roza, queda como prolongación
    bx = [] if boxz.is_empty else [a for _, _, a, _ in B if a.area > 800 and a.intersects(boxz)]
    real = unary_union([a.buffer(1) for a in bx if a.intersection(boxz).area > (.02 if t == 'silverstone' else .2) * a.area] or [Polygon()]); roza = unary_union(bx or [Polygon()])
    out = []; nombres = []; est = 0; usados = []
    for e, tg, a, parte in B:
        c = np.array(a.centroid.coords[0]); d = float(dist(np.array(a.simplify(2).exterior.coords if a.geom_type == 'Polygon' else [c])).min()); ar = a.area
        if d > LEJOS or ar < 10: continue
        ref = ('way/' if e['type'] == 'way' else 'relation/') + str(e['id']); h = altura(tg); fijo = h is not None
        if ref in ALTURAS and not parte: h, fijo = ALTURAS[ref], True
        if not fijo: h = estima(tg, a)
        mh = num(tg.get('min_height')) or (num(tg.get('building:min_level'), 0) * 3.2)
        if mh >= h: mh = 0
        if d > CERCA and not (h - 0 > 14 and ar > 120 or ar > 1200 or h * math.sqrt(ar) > 130): continue
        if d > 140 and ar < 22 or d > 220 and ar < 55: continue
        est += not fijo; nm = tg.get('name:es') or tg.get('name:en') or tg.get('name')
        if nm and (d < CERCA or h > 40): o = obb(a); nombres.append([ref, nm, round(o[0][0], 1), round(o[0][1], 1), round(math.degrees(math.atan2(o[1][0], o[1][1])) % 180, 1), round(o[2], 1), round(o[3], 1), round(h, 1), [[round(v, 1) for v in q] for q in list(max(polis(a), key=lambda q: q.area).simplify(1.5).exterior.coords)[:-1]] if d < 200 or h > 60 else 0])
        st = estilo(tg, a, h) if ref not in ('way/161769674', 'relation/8280869', 'relation/2093796') else {'r': 8}.get(ref[0] + ('' if '828' in ref else '-'), 0); piezas = []; tol = .45 if d < 90 else .9 if d < CERCA else 2
        if a.intersects(cor):
            sobre = a.intersection(tun) if not tun.is_empty else Polygon()
            # voladizos y pasarelas anchas sobre la pista (hotel de Yas): se quedan, por encima del gálibo
            if sobre.area > 25: piezas += [(q, 'S') for q in polis(sobre)]
            elif st == 6 or (tg.get('building:part') and mh >= 5): piezas += [(q, 'S') for q in polis(a.intersection(pas.buffer(1.2)))]; st = 6 if st == 6 else st
            r = a.difference(cor).difference(tun); r = r.buffer(-1.2).buffer(1.2, join_style=2) if not r.is_empty else r
            if r.area > .3 * ar or r.area > 150: piezas += [(q, '') for q in polis(r) if q.area > 25]
            if a.intersection(boxz).area > .3 * ar: piezas = [q for q in piezas if q[1] == 'S']
        else: piezas = [(q, '') for q in polis(a)]
        if not real.is_empty and a.intersection(real).area > .6 * ar: piezas = [q for q in piezas if q[1] == 'S']
        elif st == 4 and not roza.is_empty and a.intersection(roza).area > .6 * ar: st = 5
        for q, f in piezas:
            q = sana(Polygon(q.exterior).simplify(tol))
            for w in polis(q):
                if w.area < 8 or len(w.exterior.coords) < 4: continue
                if len(w.exterior.coords) > 60: w = sana(w.simplify(tol * 3))
                if w.geom_type != 'Polygon': w = max(polis(w), key=lambda v: v.area)
                usados.append(w); rs = tg.get('roof:shape'); n = len(w.exterior.coords) - 1; rec = w.area / max(1, w.minimum_rotated_rectangle.area)
                tej = 0
                if h < 34 and rec > .8 and n <= 9 and f == '':
                    if rs in ('gabled', 'half-hipped', 'gambrel', 'saltbox'): tej = 1
                    elif rs in ('hipped', 'pyramidal', 'mansard'): tej = 2
                    elif rs is None and st in (3, 7) and t not in ('interlagos', 'sakhir', 'yasmarina'): tej = 2 if t == 'albertpark' and rng.random() < .6 else 1
                    elif rs is None and st == 3 and t == 'interlagos' and rng.random() < .5: tej = 1
                    elif rs is None and st == 0 and h < 24 and rng.random() < .55: tej = 2
                    elif rs is None and st == 4 and w.area > 150 and w.area < 6000 and tg.get('building') != 'tank': tej = 1
                if rs in ('dome', 'onion', 'round') and rec > .6: tej = 3
                out.append(dict(q=np.array(shapely.geometry.polygon.orient(w, 1).exterior.coords)[:-1], h=h, b=(mh if mh else 0), st=st, tj=tej, th=num(tg.get('roof:height'), 0), f=1 if f == 'S' else 0, col=(tg.get('building:colour') or '').lower(), id=ref, d=d, ar=w.area, h2=h))
    # zonas densas lejanas: se funden las casas pegadas de la misma altura
    lej = [b for b in out if b['d'] > 230 and b['h'] < 14 and b['ar'] < 900 and not b['f']]; res = [b for b in out if not (b['d'] > 230 and b['h'] < 14 and b['ar'] < 900 and not b['f'])]
    if len(out) > L.get('maxe', 1400):
        gr = collections.defaultdict(list)
        for b in lej: c = b['q'].mean(0); gr[(int(c[0] // 90), int(c[1] // 90), b['st'], int(b['h'] // 4))].append(b)
        lej = []
        for bs in gr.values():
            for q in polis(unary_union([Polygon(b['q']).buffer(1.6, join_style=2) for b in bs]).buffer(-1.6, join_style=2).simplify(2)):
                if q.area > 70 and q.is_valid: k = bs[0]; lej.append(dict(k, q=np.array(shapely.geometry.polygon.orient(Polygon(q.exterior), 1).exterior.coords)[:-1], ar=q.area, h=float(np.mean([b['h'] for b in bs])), tj=1 if k['tj'] and len(q.exterior.coords) < 7 else 0, id=''))
    out = res + lej; peso = lambda b: (b['d'] / 100) - math.log(max(2, b['ar'])) * .35 - b['h'] / 22; out.sort(key=peso); out = out[:L.get('maxe', 1400)]
    edi = unary_union([Polygon(b['q']).buffer(.3) for b in out if not b['f']]) if out else Polygon()
    cols = sorted({b['col'] for b in out if b['col']}); ed = Tira(); out.sort(key=lambda b: morton(*b['q'].mean(0))); idp = 0
    for b in out:
        ed.n(b['st']).n(round(b['h'] * 2)).n(round(b['b'] * 2)).n(b['tj'] + (4 if b['f'] else 0)).n(round(b['th'] * 2)).n(cols.index(b['col']) + 1 if b['col'] else 0)
        k = int(b['id'].split('/')[1]) * 2 + (b['id'][0] == 'r') if b['id'] else 0; ed.i(k - idp); idp = k; ed.linea(b['q'])
    # ================================================= TRIBUNAS
    st = Tira(); nT = 0; tocup = []; seen = []
    LG = 24.1
    def modulo(c, dr, lg, fo, ty, ap, y=0):
        nonlocal nT
        q = np.array([-dr[1], dr[0]]); r = Polygon([c + q * lg / 2 * u + dr * fo * v for u, v in ((-1, 0), (1, 0), (1, -1), (-1, -1))])
        if r.intersection(pas).area > 6 or r.intersection(boxz).area > .2 * r.area or r.intersection(A).area > .45 * r.area: return False
        if any(r.intersection(o).area > .2 * r.area for o in seen): return False
        if ap and not edi.is_empty and r.intersection(edi).area > .12 * r.area: return False
        seen.append(r); tocup.append(r.buffer(1)); st.n('cat'.index(ty)).n(ap).p(*c).i(round(math.degrees(math.atan2(dr[0], dr[1])))).n(round(lg * U)).n(round(fo * U)); nT += 1; return True
    # las techadas: con otra planta encima (roof) o las principales
    techo = unary_union([Polygon()] + [a for e, tg, a in areas if tg.get('building') == 'roof' or tg.get('building:part') == 'roof'])
    for e, tg, a in sorted(tribunas, key=lambda v: -v[2].area):
        for w in polis(a):
            if w.area < 40: continue
            c, u, lg, fo, ar = obb(w); d, i = kd.query(c)
            if d > 420: continue
            nm = (tg.get('name') or '').lower(); cub = tg.get('covered') == 'yes' or tg.get('roof:shape') or w.intersection(techo).area > .4 * w.area or any(k in nm for k in ('central', 'main', 'principal', 'hoofd', 'f1', 'v2', 'v1', 'victory', 'laterale')) or t == 'yasmarina' or t == 'sakhir' and 'grandstand' in nm
            if w.area / ar > .74 or lg < 45 or d > 140:                            # recta: rectángulo orientado, de cara a la pista
                n = np.array([-u[1], u[0]]); hacia = p[i] - c; n = n * (1 if n @ hacia > 0 else -1)
                if fo > lg * .8 and lg < 40: pass
                fo2 = min(fo, 26); m = max(1, round(lg / LG)); ty = 'c' if cub and fo2 > 9 else 'a' if fo2 > 8.5 else 't'
                filas = max(1, int(fo // 26)) if fo > 34 else 1
                for k in range(m): modulo(c + n * fo2 / 2 * (1 if fo <= 34 else fo / fo2) + u * lg * ((k + .5) / m - .5), n, lg / m, max(5, fo2), ty, 0)
            else:                                                                   # curva: por rebanadas perpendiculares a la pista
                q = np.array(w.exterior.coords); _, ii = kd.query(q); ref = i; ii = [((k - ref + N // 2) % N) - N // 2 for k in ii]; i0, i1 = min(ii), max(ii); lar = w.length / 2; m = max(1, round(lar / LG)); 
                for k in range(m):
                    j = (ref + round(i0 + (i1 - i0) * (k + .5) / m)) % N; lado = 1 if (c - p[j]) @ s[j] > 0 else -1; ray = LineString([p[j], p[j] + s[j] * lado * 420]); x = w.intersection(ray)
                    if x.is_empty: continue
                    x = max(lineas(x) or [LineString([p[j], p[j]])], key=lambda v: v.length)
                    if x.length < 3: continue
                    c2 = np.array(sorted(x.coords, key=lambda v: np.hypot(*(np.array(v) - p[j])))[0]); r0 = np.hypot(*(c2 - p[j])); a0, a1 = (ref + round(i0 + (i1 - i0) * k / m)) % N, (ref + round(i0 + (i1 - i0) * (k + 1) / m)) % N
                    lg2 = np.hypot(*((p[a0] + s[a0] * lado * r0) - (p[a1] + s[a1] * lado * r0))); 
                    if lg2 < 6: continue
                    fo2 = min(max(5, x.length), 26); modulo(c2, -s[j] * lado, min(lg2, 32), fo2, 'c' if cub and fo2 > 9 else 'a' if fo2 > 8.5 else 't', 0)
    for m0, m1, la, ty, sep in TEMPORALES.get(t, []):
        fo = {'c': 17, 'a': 11.3, 't': 9}[ty]; n = max(1, round((m1 - m0) / LG))
        for k in range(n):
            j = int(((m0 + (k + .5) * (m1 - m0) / n) / ds)) % N; W = (WR if la > 0 else WL)[j]
            for e in (0, 5, 10): 
                if modulo(p[j] + s[j] * la * (W + 3.2 + sep + e), -s[j] * la, LG, fo, ty, 1): break
    trib = unary_union(tocup) if tocup else Polygon()
    # ================================================= CALLES Y SUELOS
    asf, sen, pza = [], [], []; pu = []; aparc = []
    for e, tg, q in ways:
        hw = tg.get('highway'); l = LineString(q)
        if not hw and not tg.get('railway') == 'rail': continue
        if tg.get('tunnel') and tg['tunnel'] not in ('no', 'building_passage') or num(tg.get('layer'), 0) < 0 and tg.get('covered') == 'yes' or tg.get('indoor') == 'yes' or tg.get('location') == 'underground' or hw in ('proposed', 'construction', 'corridor', 'elevator', 'platform'): continue
        if not l.intersects(cerca): continue
        w = num(tg.get('width')) or (num(tg.get('lanes'), 0) * 3.3 + .6 if num(tg.get('lanes'), 0) else 0) or ANCHO.get(hw, 5); w = min(w, 22); br = tg.get('bridge') and tg['bridge'] != 'no'
        prop = np.mean(dist(np.array([l.interpolate(f, normalized=True).coords[0] for f in np.linspace(0, 1, 9)])) < P['half'] + 3)
        if hw == 'raceway' and prop > .6: continue
        if br:
            if prop < .55: pu.append((l, w, 1 if hw in ('footway', 'path', 'cycleway', 'steps', 'corridor') else 0, num(tg.get('layer'), 1), tg.get('name')))
            continue
        if tg.get('service') == 'parking_aisle': aparc.append(l.buffer(8, cap_style=2)); continue
        if tg.get('area') == 'yes' or tg.get('area:highway'): continue
        if hw in ('footway', 'path', 'cycleway', 'steps', 'track'):
            if l.intersects(eje.buffer(110)) and w > 1.9: sen.append(l.buffer(w / 2, cap_style=2, quad_segs=2))
        elif hw: asf.append(l.buffer(w / 2, cap_style=1 if w > 5 else 2, quad_segs=1))
    for e, tg, a in areas:
        if tg.get('amenity') == 'parking' and tg.get('parking') in (None, 'surface', 'street_side', 'lane'): aparc.append(a)
        elif tg.get('highway') == 'pedestrian' or tg.get('place') == 'square' or tg.get('area:highway') in ('footway', 'pedestrian'): pza.append(a)
        elif tg.get('highway') and tg.get('area') == 'yes' and tg['highway'] != 'raceway': asf.append(a)
    fuera = unary_union([cor, A]); hueco = lambda G, r=.4: (unary_union(G).intersection(cerca).difference(fuera) if G else Polygon())
    ver, are, urb, can, pis, arb = [], [], [], [], [], []; bosque = []; mator = []
    for e, tg, a in areas:
        n, l, z = tg.get('natural'), tg.get('landuse'), tg.get('leisure')
        if n == 'wood' or l == 'forest': bosque.append(a)
        elif n == 'scrub': mator.append(a)
        elif n in ('sand', 'beach', 'shingle') or tg.get('golf') == 'bunker': are.append(a)
        elif l in ('grass', 'meadow', 'village_green', 'recreation_ground', 'flowerbed', 'greenery', 'farmland') or z in ('park', 'garden', 'golf_course', 'common', 'nature_reserve') or n in ('grassland', 'heath'): ver.append(a)
        elif z in ('pitch', 'track'): can.append(a)
        elif z == 'swimming_pool' and a.area > 15: pis.append(a)
        elif l in ('residential', 'commercial', 'retail', 'industrial', 'construction', 'depot', 'garages', 'railway', 'education', 'religious'): urb.append(a)
    base = L['base']; suel = []            # (clase, geometría): 0 asfalto, 1 estacionamiento, 2 hierba, 3 arena, 4 urbano, 5 cancha, 6 piscina, 7 sendero/plaza
    V = hueco(ver); Bq = hueco(bosque)
    if base != 'ciudad': # patios y aceras alrededor de lo construido (aproximado: el contorno de cada manzana)
        urb.append(unary_union([Polygon(b['q']).buffer(9, join_style=2) for b in out if b['st'] in (1, 2, 3, 5, 7, 8) and b['ar'] > 60 and b['d'] < 420 and not b['f']]).buffer(-2.5, join_style=2).simplify(3) if out else Polygon())
    if base != 'prado': suel.append((2, unary_union([V, Bq]) if base == 'ciudad' else V))
    if base != 'ciudad': suel.append((4, hueco(urb).difference(Bq.buffer(.1)) if urb else Polygon()))
    suel += [(3, hueco(are) if base != 'desierto' else Polygon()), (5, hueco(can)), (7, unary_union([hueco(pza), hueco(sen)])), (1, hueco(aparc)), (0, hueco(asf)), (6, hueco(pis).difference(edi) if not edi.is_empty else hueco(pis))]
    if t == 'montecarlo' or t == 'marinabay': suel = [(k, g_) for k, g_ in suel if k != 3]
    sue = Tira(); nS = 0; ocupa = []
    for k, G in suel:
        ps = [q for q in polis(G.simplify(.8 if k in (0, 1, 6, 7) else 2)) if q.area > (14 if k in (6, 7) else 30)]; ps.sort(key=lambda q: morton(*q.centroid.coords[0]))
        if k in (0, 1, 7, 6): ocupa += ps
        for q in ps:
            rs = [q.exterior] + [h for h in q.interiors if Polygon(h).area > 30]; sue.n(k + 1).n(len(rs)); nS += 1
            for r in rs: sue.linea(np.array(r.coords)[:-1])
    calle = unary_union(ocupa) if ocupa else Polygon()
    # coches aparcados: hileras en los estacionamientos a menos de 170 m de la pista
    co = Tira(); nC = 0; PK = hueco(aparc)
    for w in polis(PK.intersection(eje.buffer(170)).difference(unary_union(asf) if asf else Polygon())):
        if w.area < 120 or nC > 420: continue
        c, u, lg, fo, _ = obb(w); v = np.array([-u[1], u[0]]); f0 = -fo / 2 + 3
        while f0 < fo / 2 - 2:
            x = -lg / 2 + 1.6
            while x < lg / 2 - 1.4:
                q = c + u * x + v * f0
                if rng.random() < .62 and w.contains(Point(q).buffer(2.1)) and not (not trib.is_empty and trib.contains(Point(q))) and not edi.contains(Point(q)): co.p(*q).n(round(math.degrees(math.atan2(v[0], v[1]))) % 360); nC += 1
                x += 2.75
            f0 += 5.2 if int((f0 + fo) / 5) % 3 else 11
    # ================================================= PUENTES Y PASARELAS
    pt = Tira(); nP = 0; hechos = []
    for foot in (0, 1):
        for anc in sorted({round(w) for l, w, f, y, n in pu if f == foot}):
            ls = [l for l, w, f, y, n in pu if f == foot and round(w) == anc]; m = linemerge(unary_union(ls)) if len(ls) > 1 else ls[0]; ca = max([y for l, w, f, y, n in pu if f == foot and round(w) == anc])
            for l in lineas(m):
                l = l.intersection(eje.buffer(320));
                for l in lineas(l):
                    if l.length < 6: continue
                    cz = l.crosses(eje); 
                    if not cz and (foot and not l.intersects(eje.buffer(140)) or l.length < 14): continue
                    if any(l.distance(h) < 2 and l.intersection(h.buffer(6)).length > .6 * l.length for h in hechos) and cz: continue
                    if cz: hechos.append(l)
                    pt.n(foot).n(max(2, round(anc))).n(1 if cz else 0).n(int(max(1, ca))).linea(np.array(l.simplify(.6).coords)); nP += 1
    # ================================================= MUROS Y SETOS (fuera de la pista)
    mu = Tira(); nM = 0
    for e, tg, q in ways:
        b = tg.get('barrier');
        if b not in ('wall', 'retaining_wall', 'hedge', 'city_wall'): continue
        l = LineString(q).intersection(eje.buffer(130)).difference(cor.buffer(1.5)).difference(edi if not edi.is_empty else Polygon()).difference(trib)
        for w in lineas(l):
            if w.length < 7: continue
            h = num(tg.get('height')) or {'wall': 2.2, 'retaining_wall': 2.5, 'hedge': 1.6, 'city_wall': 5}[b]; mu.n({'hedge': 1}.get(b, 0)).n(round(min(h, 9) * 4)).linea(np.array(w.simplify(.7).coords)); nM += 1
    # ================================================= ÁRBOLES
    nope = unary_union([cor.buffer(1.5), A.buffer(1.5), edi.buffer(1.2), trib.buffer(1), calle.buffer(.6)]); shapely.prepare(nope); arbs = []; rej = set()
    def planta(x, z, k, sz, pri, chk=True):
        q = (int(x // 2.6), int(z // 2.6))
        if q in rej: return False
        if chk and nope.contains(Point(x, z)): return False
        rej.add(q); arbs.append((x, z, k, sz, pri)); return True
    hoja = lambda tg: 2 if 'palm' in (tg.get('leaf_type', '') + tg.get('genus', '') + tg.get('species', '') + tg.get('taxon', '') + tg.get('species:en', '') + tg.get('trees', '')).lower() or tg.get('genus') in ('Phoenix', 'Washingtonia', 'Roystonea') else 1 if tg.get('leaf_type') == 'needleleaved' or tg.get('genus') in ('Pinus', 'Picea', 'Cupressus', 'Araucaria') else 0
    for e in E:
        tg = e.get('tags', {})
        if e['type'] == 'node' and tg.get('natural') == 'tree':
            x, z = X([e])[0]; d = dist([x, z]); h = num(tg.get('height'))
            if d < 420: planta(x, z, hoja(tg), min(1.7, max(.4, h / 13)) if h else .75 + rng.random() * .4, d * .55)
    for e, tg, q in ways:
        if tg.get('natural') == 'tree_row':
            l = LineString(q); n = int(l.length / 7.5)
            for k in range(n + 1): x, z = l.interpolate(k * 7.5).coords[0]; d = dist([x, z]); d < 420 and planta(x, z, hoja(tg), .8 + rng.random() * .3, d * .6)
    nInd = len(arbs); masa = [(g_, k) for G, k in ((bosque, 0), (mator, 5)) for g_ in G]; hojaA = {id(a): hoja(tg) if tg.get('leaf_type') or tg.get('trees') else 0 for e, tg, a in areas}
    for a, k in masa:                                              # masa forestal: densa en el borde visible, rala dentro
        a2 = a.intersection(eje.buffer(620));
        for w in polis(a2):
            if w.area < 60: continue
            shapely.prepare(w); x0, z0, x1, z1 = w.bounds; paso = 6.5 if k == 0 else 7; nn = min(60000, int(w.area / paso ** 2)); hj = hojaA.get(id(a), 0)
            X_ = np.random.default_rng(int(abs(x0 * 7 + z0))).uniform([x0, z0], [x1, z1], (int(nn * (x1 - x0) * (z1 - z0) / w.area) + 1, 2)); X_ = X_[shapely.contains_xy(w, X_)]; 
            if not len(X_): continue
            D = dist(X_); X_, D = X_[~shapely.contains_xy(nope, X_)], D[~shapely.contains_xy(nope, X_)]
            for (x, z), d in zip(X_, D):
                if rng.random() < math.exp(-max(0, d - 45) / (170 if k == 0 else 90)): planta(x, z, 5 if k == 5 else hj, (.6 + rng.random() * .6) if k == 5 else .8 + rng.random() * .45, 20 + d * (.75 if k == 0 else 1.6) + rng.random() * 60, False)
    # parques y praderas sin arbolado dibujado: pies sueltos (aproximado)
    if t in ('interlagos', 'silverstone', 'suzuka', 'spa', 'monza', 'montreal', 'zandvoort'):
        GV = V if not V.is_empty else Polygon(); den = {'interlagos': 1 / 260, 'monza': 1 / 420, 'montreal': 1 / 420, 'suzuka': 1 / 900, 'silverstone': 1 / 2600, 'spa': 1 / 1800, 'zandvoort': 1 / 2500}[t]
        zonas = polis(GV.intersection(eje.buffer(330))) + ([q for q in polis(eje.buffer(320 if t == 'monza' else 120).difference(unary_union([cor.buffer(4), V.buffer(1), hueco(urb), A])))] if t in ('interlagos', 'monza') else [])
        for w in zonas:
            n = int(w.area * den); x0, z0, x1, z1 = w.bounds; shapely.prepare(w)
            for _ in range(n * 3):
                if n <= 0: break
                x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
                if shapely.contains_xy(w, x, z) and planta(x, z, 0, .7 + rng.random() * .5, 70 + rng.random() * 120): n -= 1
    arbs.sort(key=lambda a: a[4]); mx = {'spa': 8200, 'monza': 7800, 'suzuka': 6500, 'albertpark': 5200, 'montreal': 5500, 'zandvoort': 4200, 'imola': 7000}.get(t, 3800); arbs = arbs[:mx]; ar = []; cor_ = [0, .45, 1]
    for a0, a1 in zip(cor_, cor_[1:]):
        T_ = Tira(); G = sorted(arbs[int(len(arbs) * a0):int(len(arbs) * a1)], key=lambda a: morton(a[0], a[1]))
        for x, z, k, sz, _ in G: T_.p(round(x * 2) / 2, round(z * 2) / 2).n(k + 8 * min(15, max(0, round((sz - .3) * 10))))
        ar.append(str(T_))
    # ================================================= BARCOS amarrados de popa al muelle y pantalanes
    ba = Tira(); nB = 0; mxb, esc = BARCOS.get(t, (0, 1))
    if mxb and not A.is_empty:
        AA = A.difference(piers.buffer(.6)); AB = AA.buffer(.5); shapely.prepare(AB); tierra = eje.buffer(1100).difference(A); shapely.prepare(tierra); ROSA = [np.array([math.cos(k * math.pi / 6), math.sin(k * math.pi / 6)]) for k in range(12)]; sitio = []; ocu = []
        for w in polis(AA):
            for r in [w.exterior] + list(w.interiors):
                l = LineString(r.coords); k = 4
                while k < l.length:
                    a, b = np.array(l.interpolate(k - 1).coords[0]), np.array(l.interpolate(k + 1).coords[0]); c = (a + b) / 2; v = b - a; m0 = np.hypot(*v); k += 2
                    if m0 < 1.7: continue
                    n = np.array([-v[1], v[0]]) / m0; n = n if w.contains(Point(c + n * 2)) else -n; d = dist(c)
                    if d > 330: continue
                    lo = rng.choice([9, 11, 13, 16, 20, 26, 34] if t in ('montecarlo',) else [9, 11, 14, 18, 24]) * esc; sitio.append((d, c, n, lo))
        rng.shuffle(sitio); sitio.sort(key=lambda v: (int(v[0] / 120), -v[3] if t == 'montecarlo' and v[0] < 60 else 0))
        for d, c, n, lo in sitio:
            if nB >= mxb: break
            q = c + n * (lo / 2 + 1.6); u = np.array([-n[1], n[0]]); an = lo * .27 + .7; r = Polygon([q + n * lo / 2 * x + u * an / 2 * y for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            if t == 'montecarlo' and sum(LineString([q + v_ * 6, q + v_ * 750]).intersects(tierra) for v_ in ROSA) < 11: continue   # sólo aguas abrigadas
            if not AB.contains(r) or any(r.intersects(o) for o in ocu): continue
            ocu.append(r); ba.p(*q).i(round(math.degrees(math.atan2(n[0], n[1])))).n(round(lo * U)); nB += 1
    pi = Tira(); nQ = 0
    for q in polis(piers.intersection(A).simplify(.4)) if not A.is_empty else []:
        if q.area > 12: pi.linea(np.array(q.exterior.coords)[:-1]); nQ += 1
    J = dict(v=1, id=t, fuente='© colaboradores de OpenStreetMap (ODbL 1.0)', u=U, base=base, col=cols, ed=str(ed), nEd=len(out), est=est, tr=str(st), ag=str(mar_), su=str(sue), pu=str(pt), mu=str(mu), ar=ar, co=str(co), ba=str(ba), pi=str(pi), nom=sorted(nombres, key=lambda n: -n[7])[:90])
    os.makedirs(SAL, exist_ok=True); f = SAL + '/' + t + '.json'; json.dump(J, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(f'{t:12} {os.path.getsize(f) / 1024:6.0f} KB · edificios {len(out)} (altura estimada {est}) · tribunas {nT} · agua {nA} · suelos {nS} · puentes {nP} · muros {nM} · árboles {len(arbs)} ({nInd} cartografiados) · coches {nC} · barcos {nB}', {k: len(J[k]) // 1024 for k in ('ed', 'su', 'ag', 'mu', 'nom')}, flush=True)

if __name__ == '__main__':
    A_ = sys.argv[1:]; o2 = None
    if '--osm2' in A_: k = A_.index('--osm2'); o2 = A_[k + 1]; del A_[k:k + 2]
    osm = A_[0]; ids = A_[1:] or ORDEN; Pz = pasillo()
    for t in ids: hacer(t, Pz[t], f'{osm}/{t}.json', f'{o2}/{t}.json' if o2 else None)
