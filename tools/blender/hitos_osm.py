# Extrae de OpenStreetMap (ODbL, © colaboradores de OpenStreetMap) las plantas reales de los hitos y las pasa a coordenadas del juego.
# Uso: python3 hitos_osm.py carpeta_osm [salida.js [geoOmitir.js [game/assets/geo]]]  → imprime el bloque `const O = {…}` que lleva game/js/hitos.js (números en decímetros).
# carpeta_osm/<pista>.json: respuesta de Overpass (`out body geom`) de la zona; además marinabay_mbs.json para Marina Bay Sands, que queda fuera del recuadro.
import json, sys, os, math
import numpy as np
AQ = os.path.dirname(os.path.abspath(__file__)); GR = json.load(open(os.path.join(AQ, '../trazados/geo/georef.json')))
IDS = {
  'monza': dict(podio='way/219396377', boxes='way/34404652', trC='way/193647796', trD='way/34404645', trS='way/193647795', hosp='way/194458105',
                sopN1='way/1313097098', sopN2='way/19982933', sopN3='way/725687995', sopN4='way/725687994', sopN5='way/34404729', sopN6='way/34404730', sopE='way/231256008', sopS1='way/231256009', sopS2='way/34404638', sopS3='way/19983025', sopS4='way/1313098146'),
  'montecarlo': dict(casino='way/161769674', paris='relation/8280869', cafe='way/157719654', fairmont='relation/2093796', palacio='relation/393226', piscina='way/197170037', aud='way/112689159', yacht='relation/8269572', herm='way/94252402', sardan='way/161733281'),
  'silverstone': dict(wing='way/227332429'),
  'spa': dict(boxes='way/77352246', endu='way/77352249', salons='way/176136366', hotel='way/1509741652', raid='way/1134053908', trF1='way/174882363', silver='way/1353159437', trEn='way/1353159436'),
  'suzuka': dict(boxes='way/184422099', noria='way/184107083', v2='way/183394522', vip='way/183394524', centro='way/184430907', teatro='way/466813342'),
  'interlagos': dict(boxes='way/33779114', extremo='way/1262374301', tM='way/138420844', tB='way/138420848'),
  'marinabay': dict(boxes='way/49890775', flyer='way/230082125', base='way/51761904', teatro='way/256163012', concierto='way/256163011', espl='way/97582570', full='way/46595395', anderson='way/29377119', cavenagh='way/479234323', jubileo='way/1160850805', onefull='way/46595394', helix='way/164881537', stam='way/172364975'),
  'sakhir': dict(torre='way/187123438', trib='way/187123419', boxes='way/187123416', batelco='way/187123414', t1='way/271535967', v1='way/271535964', v2='way/271535981'),
  'albertpark': dict(pab='way/993669986'),
  'montreal': dict(boxes='way/42229671', bio='way/26288030', cas1='way/439917766', cas2='way/26698931', cas3='way/1566570490', canada='way/46866695', torre='way/1074327625', jc='way/1208000499'),
  'zandvoort': dict(boxes='way/52473177', trib='way/52473180', palace='way/52473140', sant='way/271613447'),
  'yasmarina': dict(w1='way/1228229328', w2='way/520940413', trib='way/188731381', boxes='way/133907082', ala1='way/1473728615', ala2='way/188339057', torre='way/1473728616', norte='way/168411369', oeste='way/133907352', marina='way/133907079', sur='way/133907081', puente='way/188732722', ptePista='way/133904804', media='way/188732698')
}
MBS = dict(sky='way/116800998', t1='way/116801004', t2='way/172307472', t3='way/172307471', shop='relation/2298319', arts='relation/14314416')
def conv(g):
    R = np.array(g['R']); T = np.array(g['T'])
    return lambda q: ((np.array([(q['lon'] - g['lon0']) * g['mx'], -(q['lat'] - g['lat0']) * g['my']]) - T) / g['k']) @ R.T
def dp(P, e):
    if len(P) < 3: return P
    a, b = P[0], P[-1]; d = b - a; l = np.hypot(*d); v = P - a; h = np.abs(v[:, 0] * d[1] - v[:, 1] * d[0]) / l if l > 1e-6 else np.hypot(v[:, 0], v[:, 1])
    i = int(h.argmax()); return np.array([a, b]) if h[i] < e else np.vstack([dp(P[:i + 1], e)[:-1], dp(P[i:], e)])
def union(ms):  # une los tramos exteriores de una relación
    ms = [list(m) for m in ms if m]; o = ms.pop(0)
    while ms:
        for k, m in enumerate(ms):
            if np.hypot(*(m[0] - o[-1])) < .05: o += m[1:]; ms.pop(k); break
            if np.hypot(*(m[-1] - o[-1])) < .05: o += m[::-1][1:]; ms.pop(k); break
        else: break
    return o
def saca(fn, ids, g, eps=.35):
    f = conv(g); E = {f"{e['type']}/{e['id']}": e for e in json.load(open(fn))['elements']}; o = {}
    for k, i in ids.items():
        e = E.get(i)
        if not e: print('// falta', i, k, file=sys.stderr); continue
        if e['type'] == 'way': P = np.array([f(q) for q in e['geometry']])
        else: P = np.array(union([[f(q) for q in m['geometry']] for m in e['members'] if m.get('role') in ('outer', 'outline', '') and m.get('geometry')]))
        P = dp(P, eps) if len(P) > 3 else P
        if len(P) > 3 and np.hypot(*(P[0] - P[-1])) < .1: P = P[:-1]
        o[k] = [int(round(v * 10)) for p in P for v in p]
    return o
def dentro(P, x, z):
    r = False; j = len(P) - 1
    for i in range(len(P)):
        (a, b), (c, d) = P[i], P[j]
        if (b > z) != (d > z) and x < (c - a) * (z - b) / (d - b) + a: r = not r
        j = i
    return r
# ids de OSM (edificios y partes) cuyo centro cae dentro de la planta de un hito: los modelos los reemplazan → game/js/geoOmitir.js
EXTRA = {'montecarlo': ['way/112681614'], 'marinabay': ['relation/2298319'], 'zandvoort': ['way/271611762', 'way/271613350', 'way/271613347', 'way/271613456', 'way/52470859']}
SIN = {'jc', 'helix', 'anderson', 'cavenagh', 'jubileo', 'puente', 'ptePista', 'flyer', 'media', 'sardan', 'silver', 'trF1', 'tM', 'tB', 'centro', 'trC', 'trD', 'trS', 'hosp', 'oeste'}  # sin modelo propio: los dibuja geoWorld.js
def ids_geo(fn):  # ids que realmente dibuja geoWorld.js (tira «ed» de assets/geo/<id>.json): sobran los demás
    A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; C = {c: i for i, c in enumerate(A)}; t = json.load(open(fn))['ed']; k = 0; d = 0; o = set()
    def n():
        nonlocal k
        v = 0; m = 1
        while True:
            c = C[t[k]]; k += 1
            if c < 32: return v + c * m
            v += (c - 32) * m; m *= 32
    while k < len(t):
        for _ in range(6): n()
        v = n(); d += -(v + 1) // 2 if v % 2 else v // 2; o.add(f"{'relation' if d % 2 else 'way'}/{d // 2}")
        for _ in range(2 * n()): n()
    return o
def omite(t, fn, plantas):
    f = conv(GR[t]); o = set(EXTRA.get(t, []))
    Q = [np.array(v).reshape(-1, 2) / 10 for k, v in plantas.items() if k not in SIN and not k.startswith('sop') and len(v) > 6]
    if t == 'marinabay': Q.append(np.array([[-172, 470], [-160, 476], [-18, 366], [-24, 350]]))
    for e in json.load(open(fn))['elements']:
        g = e.get('tags', {})
        if not (g.get('building') or g.get('building:part')): continue
        q = e.get('geometry') or [x for m in e.get('members', []) for x in m.get('geometry', [])]; q = [x for x in q if x]
        if not q: continue
        P = np.array([f(x) for x in q]); c = P.mean(0) if e['type'] == 'relation' else (P.min(0) + P.max(0)) / 2
        if any(dentro(A, *c) for A in Q): o.add(f"{e['type']}/{e['id']}")
    for k, i in IDS[t].items():
        if k not in SIN and not k.startswith('sop'): o.add(i)
    if len(sys.argv) > 4: o &= ids_geo(f'{sys.argv[4]}/{t}.json')
    return sorted(o)
# plantas fuera del recorte de Overpass usado aquí, leídas del entorno del juego (game/assets/geo, también OSM): Ferrari World = way/139010069, 40 m de alto
PLANTAS = {'yasmarina': {'fworld': [-50,-15220,-340,-16050,-470,-16280,-720,-16660,-1210,-17200,-1390,-17500,-1530,-17900,-1510,-17930,-1220,-17560,-620,-17090,-120,-16840,200,-16810,240,-16920,240,-17080,50,-17660,-310,-18330,-620,-18700,-580,-18710,-20,-18340,620,-17620,880,-17390,1300,-17120,2100,-16740,2830,-16530,3570,-16430,4090,-16450,4950,-16620,5630,-16580,5660,-16540,5280,-16460,5000,-16350,4300,-15970,3970,-15690,3900,-15520,4210,-15350,4920,-15250,5440,-15260,5880,-15390,5580,-15150,5240,-15000,4340,-14810,3950,-14650,3310,-14270,2490,-13640,2200,-13320,1810,-12790,1310,-11540,1060,-11210,880,-11040,1040,-11450,1130,-12140,1090,-12690,1010,-12960,940,-13000,760,-12910,290,-12410,10,-11980,-240,-11420,-260,-11440,-270,-11880,-220,-12180,50,-12900,140,-13470,120,-14440]}}
IDS['yasmarina']['fworld'] = 'way/139010069'
if __name__ == '__main__':
    D = sys.argv[1]; r = {}
    for t, ids in IDS.items(): r[t] = saca(f'{D}/{t}.json', ids, GR[t])
    if os.path.exists(f'{D}/marinabay_mbs.json'): r['marinabay'].update(saca(f'{D}/marinabay_mbs.json', MBS, GR['marinabay']))
    for t, d in PLANTAS.items(): r[t].update(d)
    s = 'const O = {\n' + ',\n'.join('  %s: { %s }' % (t, ', '.join(f"{k}: [{','.join(map(str, v))}]" for k, v in d.items())) for t, d in r.items()) + '\n};\n'
    open(sys.argv[2], 'w').write(s) if len(sys.argv) > 2 else print(s)
    if len(sys.argv) > 3: open(sys.argv[3], 'w').write('// Edificios de OpenStreetMap que ya están modelados en hitos.js: geoWorld.js no debe dibujarlos. Generado por tools/blender/hitos_osm.py.\nexport const OMITIR = {\n' + ',\n'.join(f"  {t}: [{', '.join(repr(i) for i in omite(t, f'{D}/{t}.json', r[t]))}]" for t in IDS) + '\n};\n')
