# FORMULA ULTIMATE — texturas de suelo horneadas desde geometría real (Blender/Cycles).
# Cada textura es una tesela sin costuras: se modelan de verdad las piedras del asfalto, la grava y las briznas de
# hierba (las que tocan el borde se duplican al otro lado) y se fotografían desde arriba con cámara ortográfica:
#   *_c.webp  color · oclusión (luz uniforme)      *_n.webp  mapa de normales (+Y arriba, espacio tangente)
# Uso: tools/blender/build.sh world_tex.py     → game/assets/world_{asfalto,grava,hierba,arena}_{c,n}.webp
import bpy, numpy as np, os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'game', 'assets')
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 40; S.cycles.use_denoising = False
S.cycles.max_bounces = 3; S.render.threads_mode = 'FIXED'; S.render.threads = 2
S.render.resolution_x = S.render.resolution_y = 1024
S.view_settings.view_transform = 'Standard'; S.render.dither_intensity = 0
S.render.image_settings.file_format = 'WEBP'
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera = cam
cam.data.type = 'ORTHO'; cam.location = (0, 0, 5)

def vcol_mat():
    m = bpy.data.materials.new('vc'); m.use_nodes = True; nt = m.node_tree
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
    nt.links.new(a.outputs[0], b.inputs['Base Color']); return m
def normal_mat():
    m = bpy.data.materials.new('nm'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    g = nt.nodes.new('ShaderNodeNewGeometry'); ad = nt.nodes.new('ShaderNodeVectorMath'); ad.operation = 'MULTIPLY_ADD'
    ad.inputs[1].default_value = (.5, .5, .5); ad.inputs[2].default_value = (.5, .5, .5)
    e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(g.outputs['Normal'], ad.inputs[0]); nt.links.new(ad.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); return m
VC, NM = vcol_mat(), normal_mat()

def mesh(name, V, F, C, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist() if hasattr(V, 'tolist') else V, [], F.tolist() if hasattr(F, 'tolist') else F)
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel())
    me.materials.append(VC)
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); return o

def ico(sub):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1); o = bpy.context.object; me = o.data
    V = np.array([v.co[:] for v in me.vertices]); F = np.array([p.vertices[:] for p in me.polygons]); bpy.data.objects.remove(o); return V, F

def rot(n, rng):  # rotaciones aleatorias uniformes
    q = rng.normal(size=(n, 4)); q /= np.linalg.norm(q, axis=1)[:, None]; w, x, y, z = q.T
    return np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], 1).reshape(n, 3, 3)

def wrap(P, r, L):  # duplica lo que toca el borde
    I = [np.arange(len(P))]; D = [np.zeros((len(P), 2))]
    for dx in (-L, 0, L):
        for dy in (-L, 0, L):
            if not dx and not dy: continue
            q = P[:, :2] + (dx, dy); k = np.where((np.abs(q[:, 0]) < L/2 + r) & (np.abs(q[:, 1]) < L/2 + r))[0]
            I.append(k); D.append(np.tile([dx, dy], (len(k), 1)))
    return np.concatenate(I), np.concatenate(D)

def stones(name, P, R, col, sub, rng, squash=.7, L=1., rough=.18):
    BV, BF = ico(sub); n = len(P); M = rot(n, rng); nv = len(BV)
    sc = np.stack([np.ones(n), rng.uniform(.65, 1, n), rng.uniform(.5, .9, n)], 1)
    jit = 1 + rng.uniform(-rough, rough, (n, nv))
    V = BV[None] * jit[..., None] * sc[:, None] * R[:, None, None]; V = np.einsum('nij,nvj->nvi', M, V); V[:, :, 2] *= squash
    I, D = wrap(P, float(R.max()) * 1.2, L)
    VV = V[I] + P[I][:, None]; VV[:, :, :2] += D[:, None]
    F = (BF[None] + (np.arange(len(I)) * nv)[:, None, None]).reshape(-1, 3)
    return mesh(name, VV.reshape(-1, 3), F, np.repeat(col[I], nv, 0))

def tilenoise(n, freqs, rng):
    out = np.zeros((n, n)); y, x = np.mgrid[0:n, 0:n] / n * 2 * np.pi
    for f, a in freqs:
        for _ in range(7):
            kx, ky = rng.integers(-f, f + 1, 2); out += a * np.sin(kx * x + ky * y + rng.uniform(0, 6.28)) / 3
    return out

def ground(name, L, H, C):  # malla de relieve n×n, teselable (rebasa un poco el borde)
    n = H.shape[0]; k = np.arange(-2, n + 3); X, Y = np.meshgrid(k / n * L - L/2, k / n * L - L/2)
    Z = H[np.ix_(k % n, k % n)]; col = C[np.ix_(k % n, k % n)]; m = len(k)
    V = np.stack([X, Y, Z], -1).reshape(-1, 3); a = (np.arange(m-1)[:, None] * m + np.arange(m-1)).ravel()
    return mesh(name, V, np.stack([a, a+1, a+m+1, a+m], 1), col.reshape(-1, 3), True)

def shoot(name, L, gain=1.0):
    cam.data.ortho_scale = L
    w.node_tree.nodes['Background'].inputs[1].default_value = gain
    S.view_layers[0].material_override = None; S.cycles.samples = 40
    S.view_settings.view_transform = 'Standard'; S.render.image_settings.quality = 82
    S.render.filepath = os.path.join(OUT, f'world_{name}_c.webp'); bpy.ops.render.render(write_still=True)
    S.view_layers[0].material_override = NM; S.cycles.samples = 12; S.view_settings.view_transform = 'Raw'; S.render.image_settings.quality = 80
    S.render.filepath = os.path.join(OUT, f'world_{name}_n.webp'); bpy.ops.render.render(write_still=True)
    for o in [o for o in S.collection.objects if o != cam]: bpy.data.objects.remove(o)

def lerp(a, b, t): return np.asarray(a) * (1 - t) + np.asarray(b) * t

if not only or 'asfalto' in only:
    rng = np.random.default_rng(3); L = 1.0; n = 34000
    R = np.clip(rng.lognormal(math.log(.0052), .35, n), .002, .011); P = np.c_[rng.uniform(-.5, .5, (n, 2)), .0002 - R * rng.uniform(.25, .75, n)]
    g = rng.normal(.115, .035, n).clip(.05, .26); warm = rng.uniform(-.012, .018, n)
    col = np.stack([g + warm, g + warm * .5, g - warm * .3], 1).clip(.02, .4)
    stones('s', P, R, col, 2, rng, .75, L, .12)
    m = 300; h = tilenoise(m, [(4, .0002), (14, .0004), (40, .0004)], rng); ground('b', L, h, np.tile([.042, .042, .045], (m, m, 1)) + tilenoise(m, [(3, .004)], rng)[..., None])
    shoot('asfalto', L, 1.55)

if not only or 'grava' in only:
    rng = np.random.default_rng(5); L = 1.6; n = 9500
    R = np.clip(rng.lognormal(math.log(.0135), .32, n), .006, .03); lay = rng.integers(0, 3, n)
    P = np.c_[rng.uniform(-L/2, L/2, (n, 2)), -.012 + lay * .009 + rng.uniform(-.004, .004, n)]
    t = rng.uniform(0, 1, n)[:, None]; col = lerp([.42, .36, .27], [.62, .58, .5], t); k = rng.random(n) < .22; col[k] = lerp([.24, .22, .2], [.34, .28, .22], t[k])
    stones('s', P, R, col, 2, rng, .8, L, .13); m = 40; ground('b', L, np.full((m, m), -.02), np.tile([.2, .165, .12], (m, m, 1)))
    shoot('grava', L, 1.25)

if not only or 'hierba' in only:
    rng = np.random.default_rng(7); L = 2.0; n = 105000
    cl = rng.uniform(-L/2, L/2, (2600, 2)); P = cl[rng.integers(0, len(cl), n)] + rng.normal(0, .035, (n, 2)); k = rng.random(n) < .4; P[k] = rng.uniform(-L/2, L/2, (k.sum(), 2))
    P = (P + L/2) % L - L/2
    a = rng.uniform(0, 6.283, n); ln = rng.uniform(.022, .06, n); wd = rng.uniform(.0013, .0026, n); lean = rng.uniform(.35, .95, n); h0 = rng.uniform(.012, .03, n)
    d = np.c_[np.cos(a), np.sin(a)]; s = np.c_[-d[:, 1], d[:, 0]] * wd[:, None]
    p0 = np.c_[P, np.zeros(n)]; p1 = np.c_[P + d * (ln * lean * .5)[:, None], h0 * .8]; p2 = np.c_[P + d * (ln * lean)[:, None], h0]
    V = np.stack([p0 - np.c_[s, 0*wd], p0 + np.c_[s, 0*wd], p1 - np.c_[s, 0*wd], p1 + np.c_[s, 0*wd], p2], 1)
    t = rng.uniform(0, 1, n)[:, None]; col = lerp([.105, .165, .036], [.24, .3, .085], t); dry = rng.random(n) < .1; col[dry] = lerp([.36, .32, .14], [.46, .41, .22], t[dry])
    I, D = wrap(P, .07, L); VV = V[I]; VV[:, :, :2] += D[:, None]; b = np.arange(len(I)) * 5
    F = np.concatenate([np.stack([b, b+1, b+3], 1), np.stack([b, b+3, b+2], 1), np.stack([b+2, b+3, b+4], 1)])
    C = np.repeat(col[I][:, None], 5, 1); C[:, :2] *= .55; C[:, 4] *= 1.15
    mesh('g', VV.reshape(-1, 3), F, C.reshape(-1, 3)); m = 60; ground('b', L, np.full((m, m), 0.), np.tile([.085, .075, .035], (m, m, 1)))
    shoot('hierba', L, 1.6)

if not only or 'arena' in only:
    rng = np.random.default_rng(9); L = 3.0; m = 640
    y, x = np.mgrid[0:m, 0:m] / m * 2 * np.pi; warp = tilenoise(m, [(2, .8), (5, .35)], rng)
    h = .011 * (np.abs(np.sin((9 * y + 2 * x + warp * 2.2) / 2)) ** .7) * (1 + .4 * tilenoise(m, [(3, .5)], rng)) + tilenoise(m, [(3, .012), (60, .0009), (110, .0008)], rng)
    c = tilenoise(m, [(3, .035), (12, .02), (90, .025)], rng)[..., None]; C = np.array([.56, .43, .28]) * (1 + c * 1.6)
    ground('b', L, h, C.clip(.05, .9)); n = 1300; R = np.clip(rng.lognormal(math.log(.006), .5, n), .002, .02)
    P = np.c_[rng.uniform(-L/2, L/2, (n, 2)), rng.uniform(0, .012, n)]; stones('s', P, R, lerp([.36, .28, .2], [.6, .5, .38], rng.uniform(0, 1, n)[:, None]), 1, rng, .7, L)
    shoot('arena', L, 1.3)
