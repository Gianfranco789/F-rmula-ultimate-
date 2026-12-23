# FORMULA ULTIMATE — público de las gradas: figuras 3D sentadas/de pie fotografiadas en 8 tiras de 12 m con alfa.
# Salida out/tmp/gente.png → world_atlas.py → game/assets/world_gente.webp (2048×1024, tira k en v = k/8)
import bpy, numpy as np, os, math
HERE = os.path.dirname(os.path.abspath(__file__)); TMP = os.path.join(HERE, 'out', 'tmp'); os.makedirs(TMP, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.use_denoising = False; S.render.threads_mode = 'FIXED'; S.render.threads = 2
S.render.film_transparent = True; S.view_settings.view_transform = 'Standard'; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.resolution_x, S.render.resolution_y = 2048, 128; S.render.pixel_aspect_y = (1.12 / 128) / (12 / 2048)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 12; cam.location = (0, -20, .56); cam.rotation_euler = (math.pi / 2, 0, 0)
m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .35; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = .85
g = nt.nodes.new('ShaderNodeNewGeometry'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value = -1; mr.inputs[2].default_value = 1; mr.inputs[3].default_value = .45; mr.inputs[4].default_value = 1.3; e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial')
L = nt.links.new; L(a.outputs[0], mx.inputs[6]); L(ao.outputs[1], mx.inputs[7]); L(mx.outputs[2], e.inputs[0]); L(g.outputs['Normal'], sp.inputs[0]); L(sp.outputs[2], mr.inputs[0]); L(mr.outputs[0], e.inputs[1]); L(e.outputs[0], o.inputs[0])
bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8); so = bpy.context.object; SV = np.array([v.co[:] for v in so.data.vertices]); SF = [list(p.vertices) for p in so.data.polygons]; bpy.data.objects.remove(so)
lin = lambda h: [(int(h[i:i+2], 16) / 255) ** 2.2 for i in (1, 3, 5)]
SH = [lin(h) for h in ('#e8e8e8', '#d8d8d4', '#22262e', '#b3121d', '#c1121f', '#1f3f7a', '#2a5ea8', '#e06a10', '#d9a916', '#3a7d4a', '#8a8f96', '#c7bfa8', '#6b4a86', '#1b5e6b', '#e4e0d2', '#111318')]; SK = [lin(h) for h in ('#e0b08c', '#c98f66', '#9a6440', '#f0c4a0', '#6d452c')]; HR = [lin(h) for h in ('#2a1c12', '#111111', '#5a3a20', '#a8803f', '#7a7a7a')]
AT = np.zeros((1024, 2048, 4), np.float32); rng = np.random.default_rng(4)
for k in range(8):
    V, F, C = [], [], []
    def ell(c, r, col, rot=0., lean=0.):  # elipsoide girado en el plano XZ
        p = SV * r; cs, sn = math.cos(rot), math.sin(rot); q = np.c_[p[:, 0] * cs - p[:, 2] * sn, p[:, 1], p[:, 0] * sn + p[:, 2] * cs] + c; b = sum(len(v) for v in V); V.append(q); F.extend([[i + b for i in f] for f in SF]); C.append(np.tile(col, (len(q), 1)))
    x = -5.75 + rng.uniform(0, .3)
    while x < 5.75:
        if rng.random() < .07: x += .5; continue
        sh, sk, hr = SH[rng.integers(len(SH))], SK[rng.integers(len(SK))], HR[rng.integers(len(HR))]; st = .12 if rng.random() < .2 else 0.; y = rng.uniform(-.05, .05); s = rng.uniform(.9, 1.06); z = st + rng.uniform(-.03, .03)
        ell((x, y, .28 + z), (.19 * s, .14, .33 * s), sh); ell((x, y, .5 * s + z), (.22 * s, .12, .12), sh); hz = .77 * s + z; ell((x, y - .02, hz - .1), (.06, .06, .09), sk); ell((x, y - .02, hz), (.088, .1, .115), sk)
        t = rng.random()
        if t < .45: cc = SH[rng.integers(len(SH))]; ell((x, y - .0, hz + .045), (.098, .108, .08), cc); ell((x, y - .13, hz + .035), (.08, .08, .015), cc)
        else: ell((x, y + .025, hz + .04), (.1, .1, .095), hr)
        if t > .93: ell((x, y - .11, hz + .015), (.075, .02, .022), (.01, .01, .012))
        for q in (-1, 1):
            if rng.random() < .16: ell((x + q * .23, y - .03, .62 * s + z), (.045, .05, .17), sh, -q * .35); ell((x + q * .3, y - .05, .84 * s + z), (.04, .04, .1), sk, -q * .2)
            else: ell((x + q * .23 * s, y - .05, .38 * s + z), (.055, .06, .17), sh, q * .12); ell((x + q * .15, y - .2, .22 + z), (.1, .12, .045), sk, q * .3)
        ell((x - .1, y - .2, .07 + z), (.09, .24, .08), (.03, .04, .07)); ell((x + .1, y - .2, .07 + z), (.09, .24, .08), (.03, .04, .07)); x += rng.uniform(.42, .56)
    V = np.concatenate(V); C = np.concatenate(C); me = bpy.data.meshes.new('g'); me.from_pydata(V.tolist(), [], F); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); me.materials.append(m); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); ob = bpy.data.objects.new('g', me); S.collection.objects.link(ob)
    S.render.filepath = f'{TMP}/g{k}.png'; bpy.ops.render.render(write_still=True); bpy.data.objects.remove(ob); im = bpy.data.images.load(S.render.filepath); A = np.empty(2048 * 128 * 4, np.float32); im.pixels.foreach_get(A); A = A.reshape(128, 2048, 4)
    al = A[..., 3:]; A[..., :3] = np.where(al > .02, A[..., :3], A[..., :3][al[..., 0] > .5].mean(0)); AT[k * 128:(k + 1) * 128] = A
im = bpy.data.images.new('G', 2048, 1024, alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(AT.ravel()); im.filepath_raw = f'{TMP}/gente.png'; im.file_format = 'PNG'; im.save()
