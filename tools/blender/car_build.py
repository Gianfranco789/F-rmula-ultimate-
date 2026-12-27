# Montaje: agrupa piezas por (LOD, parte, material), hornea AO con Cycles en color de vértice y exporta el GLB.
# Nodos del GLB:  <lod>__<parte>__<material>   lod: hero|hi|mid|far · parte: body|susp|drv|stw|fwl|fwr|rw · material: paint|carbon|trim|light|exhaust
#                 wheel_<lod>__spin / wheel_<lod>__fix   (espacio unitario en X; car.js escala el ancho y no gira "fix")
from car_parts import *
import time
LODS = ('hero', 'hi', 'mid', 'far')

def corner_normals(V, F, ang=38):
    o = mesh_obj('n', V, F); me = o.data; me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(ang)); n = np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector', n)
    F2 = [tuple(p.vertices) for p in me.polygons]; bpy.data.objects.remove(o); bpy.data.meshes.remove(me); return from_b(n.reshape(-1, 3)), F2

def pack(parts, far=False):
    """→ dict (parte, material) → V, F, UV por esquina, N por esquina"""
    G = {}
    for p in parts:
        V, F, role = p['V'], [tuple(int(i) for i in f) for f in p['F']], p['role']
        if p['N'] is not None: N = p['N'][np.concatenate([np.array(f) for f in F])]
        else: N, F = corner_normals(V, F)
        uv = p['uv']; mat = role.split(':')[0]; U = []
        if far and mat != 'paint':
            k = {'carbon': 0, 'trim': 1, 'tyre': 1, 'rim': 6, 'light': 7, 'exhaust': 1}[mat]; uv = lambda P, n, k=k: [SW(k)]*len(P); mat = 'paint'
            if role == 'trim:suit': pass
        i = 0
        for f in F:
            P = V[list(f)]
            if mat == 'trim': U += [((CELLS.index(role[5:]) + .5)/16, .5)]*len(f)
            elif mat in ('light', 'exhaust'): U += [(.5, .5)]*len(f)
            else:
                n = np.cross(P[1] - P[0], P[2] - P[0]) if len(f) == 3 else np.cross(P[2] - P[0], P[3] - P[1]) if len(f) == 4 else np.cross(P[1] - P[0], P[2] - P[0]); L = np.linalg.norm(n); n = n/L if L > 1e-12 else N[i]
                if uv: U += uv(P, n)
                else:
                    a = np.abs(n); U += [((q[2], q[1]) if a[0] >= a[1] and a[0] >= a[2] else (q[0], q[2]) if a[1] >= a[2] else (q[0], q[1])) for q in P*4]
            i += len(f)
        g = G.setdefault((('body' if far else p['part']), mat), dict(V=[], F=[], U=[], N=[], o=0)); g['F'] += [tuple(i + g['o'] for i in f) for f in F]; g['o'] += len(V); g['V'].append(V); g['U'] += U; g['N'].append(N)
    return G

MATS = {}
def material(name):
    if name not in MATS: m = bpy.data.materials.new(name); m.use_nodes = True; MATS[name] = m
    return MATS[name]
def make(name, V, F, U, N, mat, xs=1.):
    V = np.asarray(V, float); o = mesh_obj(name, V, F); me = o.data
    if len(me.polygons) != len(F): raise RuntimeError(f'{name}: {len(F) - len(me.polygons)} caras inválidas')
    me.shade_smooth(); l = me.uv_layers.new(name='UVMap'); uv = np.array(U, F32); uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1); l.data.foreach_set('uv', uv.ravel())
    N = np.asarray(N, float)*np.array([xs, 1, 1]); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]; me.normals_split_custom_set(to_b(N).tolist())
    c = me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT'); c.data.foreach_set('color', np.ones(len(me.vertices)*4, F32)); me.color_attributes.active_color = c; me.materials.append(material(mat)); return o

def clean(V, F, U, N):
    """quita caras degeneradas o repetidas antes de crear la malla"""
    seen, F2, U2, N2, i = set(), [], [], [], 0
    for f in F:
        k = tuple(sorted(f)); ok = len(set(f)) == len(f) and k not in seen
        if ok: seen.add(k); F2.append(f); U2 += U[i:i+len(f)]; N2.append(N[i:i+len(f)])
        i += len(f)
    return V, F2, U2, np.concatenate(N2)

def nuevo(kind):
    if kind == 'f1': return Car(kind)
    from car_f2_partes import CarF2; return CarF2(kind)
def build_all(kind, lods=LODS):
    car = nuevo(kind); objs = {}
    for q in lods:
        t = time.time(); G = pack(car.build(q), q == 'far')
        for (part, mat), g in G.items(): o = make(f'{q}__{part}__{mat}', *clean(np.concatenate(g['V']), g['F'], g['U'], np.concatenate(g['N'])), mat); o['lod'] = q; objs[o.name] = o
        if q != 'far':
            spin, fix = wheel_parts(kind, q)
            for nm, L in (('spin', spin), ('fix', fix)):
                if not L: continue
                V, F, U, N, off = [], [], [], [], 0
                for v, f, u in L:
                    v = np.asarray(v); vs = v*np.array([.33, 1, 1]); n, f2 = corner_normals(vs, f, 40)
                    if len(f2) != len(f): raise RuntimeError('rueda: caras inválidas')
                    V.append(v); F += [tuple(int(i) + off for i in q_) for q_ in f]; U += [t_ for q_ in u for t_ in q_]; N.append(n); off += len(v)
                o = make(f'wheel_{q}__{nm}', np.concatenate(V), F, U, np.concatenate(N), 'wheel', .33); o['lod'] = 'w' + q; objs[o.name] = o
        n = 0
        for o in objs.values():
            if o['lod'] == q: o.data.calc_loop_triangles(); n += len(o.data.loop_triangles)
        w = sum((o.data.calc_loop_triangles(), len(o.data.loop_triangles))[1] for o in objs.values() if o['lod'] == 'w' + q)
        print(f'[{kind}] {q}: carrocería {n} tri · rueda {w} tri ×4 = {n + 4*w} · {time.time() - t:.1f}s', {o.name: len(o.data.loop_triangles) for o in objs.values() if o['lod'] == q} if '-v' in sys.argv else '')
    return car, objs

def place_wheels(car, objs, q):
    out = []
    for x, z, w in ((car.xf, car.zf, car.wf), (-car.xf, car.zf, car.wf), (car.xr, car.zr, car.wr), (-car.xr, car.zr, car.wr)):
        for nm in ('spin', 'fix'):
            s = objs.get(f'wheel_{q}__{nm}')
            if not s: continue
            o = bpy.data.objects.new('W', s.data); bpy.context.scene.collection.objects.link(o); o.location = (x, -z, .36); o.scale = (w, 1, 1)
            if x < 0: o.rotation_euler = (0, 0, math.pi)
            out.append(o)
    return out

def bake_ao(car, objs, samples=48):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2; sc.render.bake.target = 'VERTEX_COLORS'
    w = bpy.data.worlds.new('ao'); sc.world = w; w.light_settings.distance = .7
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0)); gnd = bpy.context.object; allo = list(objs.values())
    def run(tg, vis):
        for o in allo: o.hide_render = o not in vis and o not in tg
        for o in bpy.context.selected_objects: o.select_set(False)
        for o in tg: o.select_set(True)
        bpy.context.view_layer.objects.active = tg[0]; bpy.ops.object.bake(type='AO')
        for o in tg:
            c = o.data.color_attributes['Color']; a = np.empty(len(c.data)*4, F32); c.data.foreach_get('color', a); a = a.reshape(-1, 4); v = a[:, 0]
            # suaviza el ruido del horneado con la media de los vecinos
            e = np.empty(len(o.data.edges)*2, int); o.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); k = np.bincount(e.ravel(), minlength=len(v)) + 1.
            for _ in range(2): v = (v + np.bincount(e[:, 0], v[e[:, 1]], len(v)) + np.bincount(e[:, 1], v[e[:, 0]], len(v)))/k
            v = .16 + .84*np.clip(v*1.12, 0, 1)**.85; a[:, :3] = v[:, None]; a[:, 3] = 1; c.data.foreach_set('color', a.ravel().astype(F32))
    for q in LODS:
        tg = [o for o in objs.values() if o['lod'] == q and not o.name.endswith(('light', 'exhaust'))]
        if not tg: continue
        t = time.time(); ws = place_wheels(car, objs, 'hi' if 'wheel_hi__spin' in objs else q) if q != 'far' else []
        for o in tg: run([o], tg) if False else None
        run(tg, tg)
        for o in ws: bpy.data.objects.remove(o)
        print(f'AO {q} {time.time() - t:.0f}s')
    gnd.hide_render = True
    for q in LODS[:3]:
        tg = [o for o in objs.values() if o['lod'] == 'w' + q]
        if not tg: continue
        for o in tg: o.scale = (.33, 1, 1)
        run(tg, tg)
        for o in tg: o.scale = (1, 1, 1)
    bpy.data.objects.remove(gnd)
    for o in allo: o.hide_render = False

def export(kind):
    os.makedirs(OUT, exist_ok=True); p = os.path.join(OUT, f'car_{kind}.glb')
    bpy.ops.export_scene.gltf(filepath=p, export_format='GLB', export_yup=True, export_apply=False, export_animations=False, export_materials='EXPORT', export_normals=True, export_texcoords=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_extras=False, export_cameras=False, export_lights=False)
    print('exportado', p, os.path.getsize(p)//1024, 'KB')

def main(kind):
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if 'preview' in a:      # preview vistas [lod] [w h muestras]
        import car_preview as pv; i = a.index('preview'); views = a[i+1].split(','); q = a[i+2] if len(a) > i+2 else 'hero'; car, objs = build_all(kind, (q,)); pv.materials(MATS); place_wheels(car, objs, q)
        for n in (f'wheel_{q}__spin', f'wheel_{q}__fix'):
            if n in objs: objs[n].hide_render = True
        pv.setup(*[int(x) for x in a[i+3:i+6]]); pv.shoot(os.environ.get('PV', '/tmp/pv_'), views); return
    car, objs = build_all(kind); bake_ao(car, objs, 8 if 'rapido' in a else 56)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'car_{kind}.blend'), compress=True) if 'blend' in a else None
    export(kind)
