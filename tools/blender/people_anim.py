# Personas (3/3): resuelve los movimientos, los hornea en el esqueleto, crea niveles de detalle y exporta out/people.glb y out/people_caras.glb
#   people_anim.py                      exporta      · people_anim.py -- ver clip,clip [n]   hoja de fotogramas en work/clip_*.png
import sys, os, time, json; sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people_lib import *
from people_rig import *
import people_clips
from mathutils import Matrix
A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; FPS = 30
bpy.ops.wm.open_mainfile(filepath=WORK + '/people.blend'); sc = bpy.context.scene; sc.render.fps = FPS
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); TB = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]])
G = lambda v: (v[0], v[2], -v[1])
order = []
def walk(b): order.append(b.name); [walk(c) for c in b.children]
for b in rig.data.bones:
    if not b.parent: walk(b)
bones = {n: (G(rig.data.bones[n].head_local), G(rig.data.bones[n].tail_local), rig.data.bones[n].parent.name if rig.data.bones[n].parent else None) for n in order}
R = Rig(bones); CL = people_clips.clips(R); REST = {n: np.array(rig.data.bones[n].matrix_local) for n in order}; RI = {n: np.linalg.inv(m) for n, m in REST.items()}
def pose(cl, t):
    W, P = R.solve(cl.at(t)); M = {}; out = {}
    for n in order:
        m = np.eye(4); m[:3, :3] = TB @ W[n] @ TB.T @ REST[n][:3, :3]; m[:3, 3] = TB @ P[n]; M[n] = m; p = bones[n][2]
        out[n] = np.linalg.inv((M[p] @ RI[p] @ REST[n]) if p else REST[n]) @ m
    return out
LOCB = ('pelvis', 'casco', 'objeto')
def setpose(cl, t):
    for n, m in pose(cl, t).items(): rig.pose.bones[n].matrix_basis = Matrix(m.tolist())
ONLY = A[1].split(',') if A[:1] == ['ver'] else None
if ONLY:
    from people_view import setup
    S = [k for k in A if k.startswith('car')]; n = int(A[2]) if len(A) > 2 else 8
    setup('10203a', 'e8622a', 3, 'casco'); mats = {o.name: o.data.materials[0] for o in bpy.data.objects if o.type == 'MESH' and o.data.materials}
    car = []
    if any(c in ('conducir', 'salir', 'victoria', 'bajar') for c in ONLY):
        b0 = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=OUT + '/car_f1.glb'); gm = bpy.data.materials.new('car'); gm.diffuse_color = (.5, .5, .5, 1)
        for o in [o for o in bpy.data.objects if o not in b0]:
            if o.type == 'MESH':
                if not (o.name.startswith('hero__') and '__drv' not in o.name): bpy.data.objects.remove(o); continue
                o.data.materials.clear(); o.data.materials.append(gm); car.append(o)
    stw = [o for o in car if '__stw' in o.name]; V0 = {o.name: verts(o.data) for o in stw}
    ob = bpy.data.objects
    for c in CL:
        if c.name not in ONLY: continue
        R.miss = R.leg = 0; F = []; incar = c.name in ('conducir', 'salir', 'victoria', 'bajar'); onh = c.name in ('conducir', 'salir', 'victoria', 'bajar', 'quitar_casco')
        if not onh: setup('a0211a', 'f0efe8', 1, 'pelo')
        for o in car: o.hide_render = not incar
        ts = [float(x) for x in A[3].split(',')] if len(A) > 3 else [c.dur * i / n for i in range(n)]
        if len(A) > 3 and len(ONLY) > 1: ts = [c.dur * i / n for i in range(n)]
        for i, t in enumerate(ts):
            setpose(c, t); bpy.context.view_layer.update()
            if stw and c.name in ('salir', 'conducir'):   # volante sigue al hueso objeto
                q = c.at(t); W, P = R.solve(q); M = W['objeto'] if c.name == 'salir' else rot('x', .30) @ rot('z', (t - 1) * 2.4); p = P['objeto'] if c.name == 'salir' else np.array([0, .640, .392]); R0 = rot('x', float(os.environ.get('STW', .30)))
                for o in stw: g = V0[o.name][:, [0, 2, 1]] * [1, 1, -1]; g = (g - [0, .640, .392]) @ R0 @ M.T + p; setverts(o.data, g[:, [0, 2, 1]] * [1, -1, 1])
            cam, look, L_ = {'conducir': ((.9, -1.9, 1.9), (0, -.15, .66), 60), 'salir': ((3.2, -3.4, 2.0), (0, 0, 1.25), 42), 'victoria': ((3.2, -3.4, 2.0), (0, 0, 1.5), 38), 'bajar': ((3.6, -4.2, 1.9), (.6, 0, 1.2), 36)}.get(c.name, ((1.9, -3.4, 1.5), (0, 0, .98), 50))
            if os.environ.get('CAM'): cam, look, L_ = eval(os.environ['CAM'])
            f = f'{WORK}/f_{c.name}_{i}.png'; shot(f, cam, look, 380, 430, L_, 6); F.append(f)
        os.system(f'python3 -c "from PIL import Image;F={F};I=[Image.open(f).convert(\'RGB\') for f in F];c=Image.new(\'RGB\',(380*5,430*-(-len(I)//5)));[c.paste(im,(i%5*380,i//5*430)) for i,im in enumerate(I)];c.save(\'{WORK}/clip_{c.name}.png\')"'); print('[ver]', c.name, 'fallo mano', round(R.miss, 3), 'pierna', round(R.leg, 3))
    sys.exit()
# ---- acciones
for b in rig.pose.bones: b.rotation_mode = 'QUATERNION'   # MPFB crea los huesos en Euler: sin esto el glTF pierde los giros
t0 = time.time(); rig.animation_data_create(); info = {}
for c in CL:
    n = max(2, round(c.dur * FPS)); fr = np.arange(n + 1); K = {b: np.empty((n + 1, 7)) for b in order}; R.miss = R.leg = 0; prev = {}
    for i in fr:
        for b, m in pose(c, c.dur * i / n).items():
            q = np.array(Matrix(m.tolist()).to_quaternion()); 
            if b in prev and prev[b] @ q < 0: q = -q
            prev[b] = q; K[b][i] = (*m[:3, 3], *q)
    a = bpy.data.actions.new(c.name); sl = a.slots.new(id_type='OBJECT', name='rig'); st = a.layers.new('l').strips.new(type='KEYFRAME'); cb = st.channelbag(sl, ensure=True)
    for b in order:
        for path, off, cnt in (('location', 0, 3), ('rotation_quaternion', 3, 4)):
            if path == 'location' and b not in LOCB: continue
            for k in range(cnt):
                f = cb.fcurves.new(f'pose.bones["{b}"].{path}', index=k); f.keyframe_points.add(n + 1); f.keyframe_points.foreach_set('co', np.stack([fr * 1. , K[b][:, off + k]], 1).astype('f4').ravel()); f.keyframe_points.foreach_set('interpolation', [1] * (n + 1)); f.update()
    a.use_fake_user = True; info[c.name] = dict(dur=c.dur, loop=c.loop, fallo=round(float(R.miss), 3), pierna=round(float(R.leg), 3), v=people_clips.CLIP_V.get(c.name, 0))
print('[clips]', json.dumps(info), round(time.time() - t0, 1))
ob = bpy.data.objects; M = {k: bpy.data.materials.new(k) for k in ('equipo', 'visor', 'cara')}
for o in ob:
    if o.type == 'MESH':
        o.data.materials.clear(); o.data.materials.append(M['visor' if o.name == 'visera' else 'cara' if o.name[:4] in ('cara', 'pelo') else 'equipo'])
        for a in ('reg', 'pb'):
            if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
def lod(name, src, tris):
    q = dup(ob[src], name); q.modifiers.clear()
    if q.data.shape_keys: active(q); bpy.ops.object.shape_key_remove(all=True)
    m = q.modifiers.new('d', 'DECIMATE'); m.ratio = tris / tri(q); m.use_collapse_triangulate = True; apply_all(q); m = q.modifiers.new('Armature', 'ARMATURE'); m.object = rig; q.parent = rig; return q
lod('traje_m', 'traje', 3400); lod('casco_m', 'casco', 700); lod('gorra_m', 'gorra', 420)
for i in range(4): lod(f'cara_{i}_m', f'cara_{i}', 1700); (f'pelo_{i}' in ob) and lod(f'pelo_{i}_m', f'pelo_{i}', 900)
# ---- rival: persona sentada ya posada (sin esqueleto), ≤2 000 triángulos en dos piezas
drv = next(c for c in CL if c.name == 'conducir'); setpose(drv, 1.0); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
def frozen(name, parts, tris, ymin):
    L = []
    for p in parts:
        o = ob[p]; q = bpy.data.objects.new(name + p, bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)); bpy.context.collection.objects.link(q); L.append(q)
    bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in L]; bpy.context.view_layer.objects.active = L[0]; bpy.ops.object.join(); q = L[0]; q.name = q.data.name = name; co = verts(q.data); keep(q, co[:, 2] > ymin)
    m = q.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / tri(q)); m.use_collapse_triangulate = True; apply_all(q); return q
frozen('rival_cuerpo', ['traje', 'hans'], 1250, .43); q = frozen('rival_casco', ['casco', 'visera'], 640, 0)
print('[tri]', {o.name: tri(o) for o in ob if o.type == 'MESH'})
for b in rig.pose.bones: b.matrix_basis = Matrix.Identity(4)
W0, P0 = R.solve(drv.at(1.0)); json.dump(dict(clips=info, cabeza=[round(float(x), 4) for x in P0['head']], casco=[round(float(x), 4) for x in (P0['head'] + W0['head'] @ (np.array([0, 1.6716, .062]) - R.h['head']))]), open(WORK + '/people_info.json', 'w'))
def export(path, names, anim):
    bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True)
    for n in names: ob[n].hide_set(False); ob[n].hide_render = False; ob[n].select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_animations=anim, export_animation_mode='ACTIONS', export_force_sampling=False, export_optimize_animation_size=False, export_skins=True, export_morph=True, export_morph_normal=True, export_materials='EXPORT', export_extras=False, export_def_bones=False, export_rest_position_armature=True, export_influence_nb=4)
rig.animation_data.action = None
export(OUT + '/people.glb', ['traje', 'traje_m', 'casco', 'casco_m', 'visera', 'balaclava', 'hans', 'gorra', 'gorra_m', 'auricular', 'rival_cuerpo', 'rival_casco'], True)
export(OUT + '/people_caras.glb', [o.name for o in ob if o.type == 'MESH' and o.name[:4] in ('cara', 'pelo')], False)
