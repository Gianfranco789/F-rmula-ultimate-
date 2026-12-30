# Hornea con Cycles la luz del suelo de cada circuito, vista en planta: canal A = cielo libre (tribunas, muros, puentes y árboles lo tapan),
# canal F = lo que llega de los focos con sus sombras y rebotes. blender -b -P tools/blender/luz_hornea.py -- carpeta muestras id…  →  <id>_A.npy, <id>_F.npy
import bpy, sys, json, numpy as np, time, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; D, SM, ids = a[0], int(a[1]), a[2:]; RES = 2048
def malla(nombre, V, F, mat):
    me = bpy.data.meshes.new(nombre); n = len(F); k = F.shape[1]; me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype('f4').ravel()); me.loops.add(n * k); me.loops.foreach_set('vertex_index', F.astype('i4').ravel()); me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(n, dtype='i4') * k); me.update(calc_edges=True); me.validate()
    o = bpy.data.objects.new(nombre, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat); return o
def mat(nombre, gris, transp=0):
    m = bpy.data.materials.new(nombre); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); d = nt.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (gris,) * 3 + (1,); s = nt.nodes.new('ShaderNodeOutputMaterial'); out = d.outputs[0]
    if transp: t = nt.nodes.new('ShaderNodeBsdfTransparent'); x = nt.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value = transp; nt.links.new(d.outputs[0], x.inputs[1]); nt.links.new(t.outputs[0], x.inputs[2]); out = x.outputs[0]
    nt.links.new(out, s.inputs[0]); return m
for ID in ids:
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; j = json.load(open(f'{D}/{ID}.json')); n, S, x0, z0 = j['n'], j['S'], j['x0'], j['z0']
    H = np.array([np.nan if h is None else h for h in j['H']], 'f8').reshape(n, n); T = np.fromfile(f'{D}/{ID}.bin', '<f4').reshape(-1, 3, 3).astype('f8')
    # losas a ras de suelo fuera: taparían el propio suelo
    c = T.mean(1); gi = np.clip(((c[:, 0] - x0) / 4).round().astype(int), 0, n - 1); gj = np.clip(((c[:, 2] - z0) / 4).round().astype(int), 0, n - 1); hs = H[gj, gi]; N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); L = np.linalg.norm(N, axis=1) + 1e-12
    T = T[~((np.abs(N[:, 1]) / L > .8) & (T[:, :, 1].max(1) - np.nan_to_num(hs, nan=-1e9) < .45)) & (L > 1e-8)]
    for q in j['focos']:      # la carcasa del propio foco no debe taparlo
        cc = T.mean(1) - np.array(q[:3]); T = T[(np.abs(cc[:, 0]) > 3) | (np.abs(cc[:, 2]) > 3) | (cc[:, 1] < -1.6)]
    B = lambda P: np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)      # y arriba → z arriba
    malla('mundo', B(T).reshape(-1, 3), np.arange(len(T) * 3).reshape(-1, 3), mat('m', .34))
    if j['arb']:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1); ic = bpy.context.object; iv = np.array([v.co[:] for v in ic.data.vertices]); fi = np.array([p.vertices[:] for p in ic.data.polygons]); bpy.data.objects.remove(ic)
        A = np.array(j['arb']); C = np.stack([A[:, 0], -A[:, 2], A[:, 1] + A[:, 4] * .6], -1); R = np.stack([A[:, 3] * .3, A[:, 3] * .3, A[:, 4] * .34], -1); malla('arboles', (C[:, None] + iv[None] * R[:, None]).reshape(-1, 3), (fi[None] + np.arange(len(A))[:, None, None] * len(iv)).reshape(-1, 3), mat('a', .08, .3))
    ok = np.isfinite(H); q = ok[:-1, :-1] & ok[1:, :-1] & ok[:-1, 1:] & ok[1:, 1:]; jj, ii = np.nonzero(q); X, Z = np.meshgrid(x0 + np.arange(n) * 4., z0 + np.arange(n) * 4.); V = np.stack([X.ravel(), -Z.ravel(), np.nan_to_num(H.ravel())], -1); f = np.stack([jj * n + ii, (jj + 1) * n + ii, (jj + 1) * n + ii + 1, jj * n + ii + 1], -1)
    us, inv = np.unique(f, return_inverse=True); V = V[us]; f = inv.reshape(f.shape); ms = mat('suelo', .14); su = malla('suelo', V, f, ms); uv = su.data.uv_layers.new(name='u'); P = V[f.ravel()]; uv.data.foreach_set('uv', np.stack([(P[:, 0] - x0) / S, (-P[:, 1] - z0) / S], -1).astype('f4').ravel())
    img = bpy.data.images.new('h', RES, RES, float_buffer=True); nd = ms.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = img; ms.node_tree.nodes.active = nd
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); so = w.node_tree.nodes.get('World Output') or w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0], so.inputs[0]); bg.inputs[0].default_value = (1, 1, 1, 1)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SM; sc.cycles.max_bounces = 2; sc.cycles.diffuse_bounces = 1; sc.cycles.use_adaptive_sampling = False; sc.cycles.transparent_max_bounces = 6; sc.render.threads_mode = 'FIXED'; sc.render.threads = int(__import__('os').environ.get('HILOS', 2)); sc.render.bake.margin = 6; sc.render.bake.use_selected_to_active = False
    for o in sc.objects: o.select_set(False)
    su.select_set(True); bpy.context.view_layer.objects.active = su
    def hornea(suf):
        t = time.time(); bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}); px = np.empty(RES * RES * 4, 'f4'); img.pixels.foreach_get(px); np.save(f'{D}/{ID}_{suf}.npy', px.reshape(RES, RES, 4)[:, :, 0]); print(ID, suf, f'{time.time() - t:.0f}s', flush=True)
    hornea('A')
    if j['focos']:
        bg.inputs[1].default_value = 0; sc.cycles.samples = max(16, SM // 2)
        def foco(p, d, E, ang):      # p, d en ejes del juego
            l = bpy.data.lights.new('f', 'SPOT'); l.energy = E; l.spot_size = math.radians(ang); l.spot_blend = 1; l.shadow_soft_size = 1.2; o = bpy.data.objects.new('f', l); sc.collection.objects.link(o); o.location = (p[0], -p[2], p[1]); o.rotation_euler = Vector((d[0], -d[2], d[1])).to_track_quat('-Z', 'Y').to_euler()
        LF = []
        for x, y, z, fx, fz, big in j['focos']: k = 15 if big else 6.5; q = np.array([fx * k, -(22 if big else 10), fz * k]); E = 60000 if big else 14000; LF.append((np.array([x, y, z]), q / np.linalg.norm(q), E, 63 if big else 66)); foco((x, y, z), q, E, 126 if big else 132)
        # la tribuna tapa parte de los focos: donde el centro de la pista queda por debajo de lo normal, foco de apoyo en el borde del techo
        dg = bpy.context.evaluated_depsgraph_get(); P = np.array(j['pts']); paso = 10; val = []
        def llega(p):
            s = 0
            for o, d, E, an in LF:
                v = p - o; r = np.linalg.norm(v)
                if r > 90: continue
                c = v @ d / r; w = np.clip((c - math.cos(math.radians(an))) / (1 - math.cos(math.radians(an))), 0, 1)
                if w <= 0: continue
                dv = Vector((-v[0], v[2], -v[1])).normalized(); hit = sc.ray_cast(dg, Vector((p[0], -p[2], p[1] + .4)), dv, distance=r - 1)
                if not hit[0]: s += E * w * (-v[1] / r) / r ** 2
            return s
        val = np.array([llega(P[i, :3]) for i in range(0, len(P), paso)]); med = np.median(val); sv = np.convolve(np.r_[val[-1], val, val[0]], [.25, .5, .25], 'valid'); na = 0
        for k, i in enumerate(range(0, len(P), paso)):
            if k % 2 or sv[k] > .62 * med or P[i, 4] < .99: continue
            a, b = P[(i + 2) % len(P)], P[i - 2]; t = a[:3] - b[:3]; t /= np.linalg.norm(t); s = 1 if k % 4 else -1; n = np.array([-t[2], 0, t[0]]) * s; off = P[i, 3] + 3.5; q = np.array([-n[0] * off * .8, -15, -n[2] * off * .8]); r2 = off ** 2 + 225; foco(P[i, :3] + n * off + np.array([0, 15, 0]), q, (med * 1.05 - sv[k]) * r2 / (15 / r2 ** .5) * 1.0, 128); na += 1
        print(ID, 'focos', len(LF), 'de apoyo', na, 'tramos oscuros', int((sv < .62 * med).sum()), 'de', len(sv), flush=True); hornea('F')
    print(ID, 'total', f'{time.time() - t0:.0f}s', flush=True)
