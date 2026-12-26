# Personas: monta las cabezas de people_heads.py sobre el esqueleto ya hecho (work/people.blend) y exporta una por archivo:
# out/caras/people_cara_N.glb con cara_N, cara_N_m, pelo_N y pelo_N_m. Los pesos del cuello salen de la primera versión (work/viejo/head_0.npz).
import sys, os; sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people_lib import *
from scipy.spatial import cKDTree
bpy.ops.wm.open_mainfile(filepath=WORK + '/people.blend'); ob = bpy.data.objects; rig = next(o for o in ob if o.type == 'ARMATURE'); os.makedirs(OUT + '/caras', exist_ok=True)
old = np.load(f'{WORK}/viejo/head_0.npz', allow_pickle=True); ok = np.load(f'{WORK}/viejo/cara_0_kind.npy'); c0 = ob['cara_0']; v0 = verts(c0.data); LIFT = v0[ok == 1][:, 2].mean() - old['co'][old['kind'] == 1][:, 2].mean(); print('[suelo]', LIFT)
bones = [b.name for b in rig.data.bones]; bix = {n: i for i, n in enumerate(bones)}; W = np.zeros((len(v0), len(bones)), 'f4'); gn = {g.index: g.name for g in c0.vertex_groups}
for v in c0.data.vertices:
    for g in v.groups:
        if gn[g.group] in bix: W[v.index, bix[gn[g.group]]] = g.weight
sk0 = np.nonzero(ok == 0)[0]; ps = old['co'][old['kind'] == 0]; d, i = cKDTree(ps).query(v0[sk0] - [0, 0, LIFT]); assert np.median(d) < 1e-4, np.median(d); por = {int(old['src'][a]): W[b] for a, b in zip(i, sk0)}; tr = cKDTree(v0[sk0]); cam = c0.modifiers[0].name
def make(name, co, fs, w, us):
    me = bpy.data.meshes.new(name); me.from_pydata(co.tolist(), [], [list(map(int, f)) for f in fs]); me.uv_layers.new().data.foreach_set('uv', np.concatenate(us).astype('f4').ravel()); me.shade_smooth(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.data.materials.append(MT)
    for b in np.nonzero(w.max(0) > 0)[0]:
        g = o.vertex_groups.new(name=bones[b])
        for q in np.nonzero(w[:, b] > 0)[0]: g.add([int(q)], float(w[q, b]), 'REPLACE')
    m = o.modifiers.new('Armature', 'ARMATURE'); m.object = rig; o.parent = rig; return o
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
def lod(name, src, tris):
    q = dup(src, name); q.modifiers.clear()
    if q.data.shape_keys: active(q); bpy.ops.object.shape_key_remove(all=True)
    m = q.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / tri(q)); m.use_collapse_triangulate = True; apply_all(q); m = q.modifiers.new('Armature', 'ARMATURE'); m.object = rig; q.parent = rig; return q
MT = bpy.data.materials.new('cara'); [bpy.data.objects.remove(o) for o in list(ob) if o.type == 'MESH']; rig.animation_data_clear()
N = [int(a) for a in sys.argv[sys.argv.index('--') + 1:]]
for n in N:
    h = np.load(f'{WORK}/head_{n}.npz', allow_pickle=True); k = h['kind']; nm = list(h['names']); co = h['co'] + [0, 0, LIFT]; fs = np.split(h['polys'], np.cumsum(h['plen'])[:-1]); us = np.split(h['uv'], np.cumsum(h['plen'])[:-1]); w = np.zeros((len(co), len(bones)), 'f4'); w[:, bix['head']] = 1; mo = {g: h['m_' + g] for g in ('parpadeo', 'sonrisa', 'boca')}
    for a, s in enumerate(h['src']): q = por.get(int(s)); w[a] = q if q is not None else W[sk0[tr.query(co[a])[1]]]
    ti = nm.index('diente'); tf = [i for i in range(len(fs)) if k[fs[i][0]] == ti]; tv = np.nonzero(k == ti)[0]; o = bpy.data.objects.new('t', bpy.data.meshes.new('t')); bpy.context.collection.objects.link(o); o.data.from_pydata(co[tv].tolist(), [], [(fs[i] - tv[0]).tolist() for i in tf]); o.data.uv_layers.new().data.foreach_set('uv', np.concatenate([us[i] for i in tf]).astype('f4').ravel()); o.modifiers.new('d', 'DECIMATE').ratio = .15; apply_all(o)
    nv = verts(o.data); ne = tv[cKDTree(co[tv]).query(nv)[1]]; uu = np.empty(len(o.data.loops) * 2, 'f4'); o.data.uv_layers.active.data.foreach_get('uv', uu); uu = uu.reshape(-1, 2); b0 = len(co); kf = [i for i in range(len(fs)) if k[fs[i][0]] != ti]
    fs = [fs[i] for i in kf] + [np.array(p.vertices) + b0 for p in o.data.polygons]; us = [us[i] for i in kf] + [uu[list(p.loop_indices)] for p in o.data.polygons]; mo = {g: np.vstack([m, m[ne]]) for g, m in mo.items()}; co = np.vstack([co, nv]); k = np.concatenate([k, np.full(len(nv), ti)]); wn = np.zeros((len(nv), len(bones)), 'f4'); wn[:, bix['head']] = 1; w = np.vstack([w, wn]); bpy.data.objects.remove(o)
    e = k == 1; w[e] = 0; w[e & (co[:, 0] > 0), bix['eye_l']] = 1; w[e & (co[:, 0] < 0), bix['eye_r']] = 1; hp = nm.index('pelo') if 'pelo' in nm else 99; names = []
    for name, cond in (('cara', lambda q: q != hp), ('pelo', lambda q: q == hp)):
        fi = [i for i in range(len(fs)) if cond(k[fs[i][0]])]
        if name == 'cara': fi = [i for i in fi if not (k[fs[i][0]] == 0 and (lambda c: c[2] - LIFT - .5 * (c[1] + .02) < 1.468 + 1.6 * max(0, abs(c[0]) - .060))(co[fs[i]].mean(0)))]
        if not fi: continue
        used = np.unique(np.concatenate([fs[i] for i in fi])); r = -np.ones(len(co), int); r[used] = np.arange(len(used)); o = make(f'{name}_{n}', co[used], [r[fs[i]] for i in fi], w[used], [us[i] for i in fi])
        if name == 'cara':
            vg = o.vertex_groups.new(name='dientes'); vg.add(np.nonzero(k[used] == ti)[0].tolist(), 1, 'REPLACE'); o.shape_key_add(name='Basis')
            for g, m in mo.items(): s = o.shape_key_add(name=g, from_mix=False); s.value = 0; s.data.foreach_set('co', (co[used] + m[used]).astype('f4').ravel())
        names += [o, lod(o.name + '_m', o, 1700 if name == 'cara' else 900)]
    print('[cabeza]', n, {o.name: tri(o) for o in names})
    bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True); [o.select_set(True) for o in names]
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/caras/people_cara_{n}.glb', export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_animations=False, export_skins=True, export_morph=True, export_morph_normal=True, export_materials='EXPORT', export_extras=False, export_def_bones=False, export_rest_position_armature=True)
