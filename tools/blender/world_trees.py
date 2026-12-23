# FORMULA ULTIMATE — árboles del mundo (Blender 5.3): 7 especies × 2 variantes.
#   1. ramitas modeladas hoja a hoja → fotografiadas con transparencia (fila inferior del atlas)
#   2. árboles 3D (tronco + ramas + racimos de ramitas con normales de copa y oclusión en color de vértice) → world_trees.glb
#   3. impostores: cada árbol 3D fotografiado de lado (resto del atlas) para la distancia
# Atlas game/assets/world_arboles.webp (2048²): celdas de 512 (4×4). 14 impostores: celda = especie*2+variante (de arriba-izq);
# última fila: x 1024.. no usada por impostores → ver CARD (ramitas 256×256) .
import bpy, numpy as np, os, sys, math, random
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'game', 'assets'); TMP = os.path.join(HERE, 'out', 'tmp'); os.makedirs(TMP, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 36; S.cycles.use_denoising = False; S.cycles.max_bounces = 3; S.cycles.transparent_max_bounces = 24
S.render.threads_mode = 'FIXED'; S.render.threads = 2; S.render.film_transparent = True; S.view_settings.view_transform = 'Standard'
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; BG = w.node_tree.nodes['Background']; BG.inputs[0].default_value = (1, 1, 1, 1)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera = cam; cam.data.type = 'ORTHO'; cam.data.clip_end = 500
ESP = ['pino', 'platano', 'cipres', 'palmera', 'abeto', 'arbusto', 'eucalipto']
# celdas del atlas en UV de Blender (v hacia arriba): impostor k → 512 px; tarjetas → 256 px en las 2 últimas celdas de 512 (k = 14, 15)
def cell512(k): return (k % 4) * .25, 1 - (k // 4 + 1) * .25
def card(k):  # 0..6 ramitas, 7 corteza
    x0, y0 = cell512(14 + k // 4); q = k % 4; return x0 + (q % 2) * .125, y0 + (q // 2) * .125

def mat_vc():
    m = bpy.data.materials.new('vc'); m.use_nodes = True; nt = m.node_tree; a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0; nt.links.new(a.outputs[0], b.inputs['Base Color']); return m
VC = mat_vc()
def obj(name, V, F, C, mat, uv=None, N=None):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V).tolist(), [], [list(f) for f in F]); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.c_[np.asarray(C), np.ones(len(C))].astype(np.float32).ravel()); me.materials.append(mat)
    if uv is not None:
        l = me.uv_layers.new(name='UVMap'); idx = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', idx); l.data.foreach_set('uv', np.asarray(uv, np.float32)[idx].ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if N is not None: me.normals_split_custom_set_from_vertices(np.asarray(N).tolist())
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); return o
def shoot(path, res, size, loc, rot, gain):
    S.render.resolution_x = S.render.resolution_y = res; cam.data.ortho_scale = size; cam.location = loc; cam.rotation_euler = rot; BG.inputs[1].default_value = gain
    S.render.filepath = path; bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------- 1. ramitas (plano XY, base abajo, 1 × 1)
def twig(k, rng):
    V, F, C = [], [], []
    def leaf(p, ang, L, W, col, seg=4, z=0., curl=.15):
        d = np.array([math.cos(ang), math.sin(ang), 0]); s = np.array([-d[1], d[0], 0]); b = len(V); tilt = rng.uniform(-.5, .5)
        for j in range(seg + 1):
            t = j / seg; ww = W * math.sin(math.pi * min(.97, max(.04, t)) ** .8); c = np.array(p) + d * L * t; zc = z + curl * L * math.sin(t * 2.5)
            sh = .8 + .35 * t
            for q in (-1, 0, 1):
                V.append(c + s * ww * q + np.array([0, 0, zc + abs(q) * ww * .35 + q * ww * tilt])); C.append(np.array(col) * sh * (1.12 if q == 0 else 1))
        for j in range(seg):
            for q in range(2): a = b + j * 3 + q; F.append((a, a + 1, a + 4, a + 3))
    def stem(p, q, r, col):
        p, q = np.array(p + [0.]), np.array(q + [0.]); d = q - p; d /= np.linalg.norm(d); s = np.array([-d[1], d[0], 0]) * r; b = len(V)
        for v in (p - s, p + s, q + s * .5, q - s * .5): V.append(v); C.append(np.array(col))
        F.append((b, b + 1, b + 2, b + 3))
    def mix(a, b): t = rng.random(); return np.array(a) * (1 - t) + np.array(b) * t
    br = [.12, .08, .045]
    if k in (1, 5, 6):  # plátano / arbusto / eucalipto: ramillas con hojas
        P = {1: ((.09, .17, .03), (.2, .3, .07), .075, .03, 420), 5: ((.07, .13, .03), (.16, .24, .06), .05, .02, 620), 6: ((.13, .19, .09), (.26, .32, .17), .12, .0125, 520)}[k]
        st = [([.0, -.5], [0., .1])]
        for j in range(20): y = -.42 + .5 * j / 20; a = 1.57 + (-1) ** j * rng.uniform(.25, 1.25); l = rng.uniform(.3, .42); st.append(([0., y], [math.cos(a) * l, min(.42, y + math.sin(a) * l)]))
        for a, b in st: stem(a, b, .006, br)
        for i in range(P[4]):
            a, b = st[rng.integers(0, len(st))]; t = rng.uniform(.15, 1.05); p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]
            base = math.atan2(b[1] - a[1], b[0] - a[0]); an = base + rng.uniform(-1.3, 1.3) if k != 6 else base * .4 - rng.uniform(.4, 1.6)
            L = P[2] * rng.uniform(.7, 1.3); leaf(p, an, L, P[3] * rng.uniform(.8, 1.2), mix(P[0], P[1]), 4, rng.uniform(-.06, .06))
    elif k == 0:  # pino: mechones de agujas
        for _ in range(15):
            a = rng.uniform(.0, 3.14); r = rng.uniform(.0, .3); c = [math.cos(a) * r, -.2 + math.sin(a) * r * 1.2, 0]; stem([0., -.5], [c[0], c[1]], .008, br); z = rng.uniform(-.08, .08); d = math.atan2(c[1] + .5, c[0])
            for _ in range(70): leaf(c, d + rng.normal(0, .95), rng.uniform(.12, .22), .0034, mix((.06, .12, .035), (.17, .25, .08)), 2, z + rng.uniform(-.03, .03))
    elif k == 2:  # ciprés: ramillas escamosas apretadas
        for _ in range(60):
            x = rng.normal(0, .15); y = rng.uniform(-.5, .1); a = math.pi / 2 - x * 1.6 + rng.normal(0, .25); L = rng.uniform(.18, .34); z = rng.uniform(-.1, .1); c0 = mix((.045, .085, .035), (.12, .18, .07))
            for j in range(9): t = j / 9; p = [x + math.cos(a) * L * t, y + math.sin(a) * L * t, 0]; [leaf(p, a + s * rng.uniform(.3, .7), .06 * (1.2 - t * .5), .011, c0 * (.8 + .5 * t), 2, z) for s in (-1, 1, 0)]
    elif k == 4:  # abeto: ramo plano
        st = [([0., -.5], [0., .45])] + [([0., -.42 + i * .085], [s * (.42 - i * .035), -.25 + i * .085]) for i in range(10) for s in (-1, 1)]
        for a, b in st:
            stem(a, b, .006, br); d = math.atan2(b[1] - a[1], b[0] - a[0]); L = math.hypot(b[0] - a[0], b[1] - a[1])
            for j in range(int(L * 150)): t = rng.random(); leaf([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0], d + rng.choice([-1, 1]) * rng.uniform(.5, 1.1), rng.uniform(.045, .07), .0042, mix((.03, .075, .045), (.1, .17, .09)), 2, rng.uniform(-.02, .02))
    elif k == 3:  # palma: raquis y folíolos (se usa como tira)
        stem([0., -.5], [0., .5], .012, [.3, .27, .12])
        for i in range(64):
            y = -.44 + .93 * i / 64; L = .46 * math.sin(math.pi * min(1, .12 + .88 * (1 - (y + .5)) ** .7)) ** .6
            for s in (-1, 1): leaf([0, y, 0], math.pi / 2 - s * (1.15 - .55 * (y + .5)) + rng.normal(0, .05), L * rng.uniform(.85, 1.05), .0125, mix((.12, .18, .05), (.24, .31, .1)), 5, rng.uniform(-.02, .02))
    return obj('twig', V, F, C, VC)
rng = np.random.default_rng(11)
for k in range(7): o = twig(k, rng); shoot(f'{TMP}/ramita{k}.png', 256, 1.0, (0, 0, 5), (0, 0, 0), 1.45); bpy.data.objects.remove(o)

def load(path): im = bpy.data.images.load(path); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(im.size[1], im.size[0], 4); bpy.data.images.remove(im); return a
def bleed(a, it=24):  # extiende el color bajo el alfa para que los mipmaps no saquen halo
    rgb = a[..., :3].copy(); al = a[..., 3]; m = al > .02; 
    for _ in range(it):
        s = np.zeros_like(rgb); n = np.zeros(m.shape)
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)): mm = np.roll(m, (dy, dx), (0, 1)); s += np.roll(rgb, (dy, dx), (0, 1)) * mm[..., None]; n += mm
        k = (~m) & (n > 0); rgb[k] = s[k] / n[k][:, None]; m |= k
    if m.any(): rgb[~m] = rgb[m].mean(0)
    return np.dstack([rgb, al])
AT = np.zeros((2048, 2048, 4), np.float32)
def put(a, u, v): y, x = round(v * 2048), round(u * 2048); AT[y:y + a.shape[0], x:x + a.shape[1]] = a
for k in range(7): put(bleed(load(f'{TMP}/ramita{k}.png')), *card(k))
# corteza: fibras verticales (opaca)
r2 = np.random.default_rng(2); X = r2.random((8, 64)).repeat(4, 1).repeat(32, 0); X = (X + np.roll(X, 1, 1) + np.roll(X, 7, 0) + np.roll(X, 13, 0)) / 4; X = X * .7 + r2.random((256, 256)) * .3
put(np.dstack([.42 + .45 * X] * 3 + [np.ones((256, 256))]).astype(np.float32), *card(7))
img = bpy.data.images.new('world_arboles', 2048, 2048, alpha=True); img.alpha_mode = 'CHANNEL_PACKED'; img.pixels.foreach_set(AT.ravel()); img.update()

mh = bpy.data.materials.new('hojas'); mh.use_nodes = True; nt = mh.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = img; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
nt.links.new(ti.outputs[0], mx.inputs[6]); nt.links.new(vc.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 1.6; ao.samples = 4; ml = nt.nodes.new('ShaderNodeMix'); ml.data_type = 'RGBA'; ml.blend_type = 'MULTIPLY'; ml.inputs[0].default_value = .55
nt.links.new(mx.outputs[2], ml.inputs[6]); nt.links.new(ao.outputs[1], ml.inputs[7]); em = nt.nodes.new('ShaderNodeEmission'); em.inputs[1].default_value = 1.25; nt.links.new(ml.outputs[2], em.inputs[0]); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); ms = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(tr.outputs[0], ms.inputs[1]); nt.links.new(em.outputs[0], ms.inputs[2]); MO = nt.nodes['Material Output']; nt.links.new(ms.outputs[0], MO.inputs[0])
gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = .4; nt.links.new(ti.outputs[1], gt.inputs[0]); nt.links.new(gt.outputs[0], ms.inputs[0])

# ---------------------------------------------------------------- 2. árboles (Z arriba, base en el origen)
def tree(sp, var):
    rng = np.random.default_rng(100 + sp * 10 + var); V, F, C, UV, N = [], [], [], [], []
    bu, bv = card(7)
    def tube(P, R, col, sides=7):
        b = len(V); P = [np.array(p, float) for p in P]
        for j, p in enumerate(P):
            d = P[min(j + 1, len(P) - 1)] - P[max(j - 1, 0)]; d /= np.linalg.norm(d); a = np.cross(d, [0, .3, 1] if abs(d[2]) < .9 else [1, 0, 0]); a /= np.linalg.norm(a); c = np.cross(d, a)
            for q in range(sides + 1):
                th = q / sides * 6.2832; n = a * math.cos(th) + c * math.sin(th); V.append(p + n * R[j]); N.append(n); C.append(np.array(col) * (.75 + .25 * min(1, p[2] / 2))); UV.append((bu + .004 + q / sides * .117, bv + .004 + (j / max(1, len(P) - 1)) * .117))
        for j in range(len(P) - 1):
            for q in range(sides): i = b + j * (sides + 1) + q; F.append((i, i + 1, i + sides + 2, i + sides + 1))
    def quad(p, d, up, wd, ht, cid, ctr, ao, tint=1.):
        # tarjeta: base en p, crece hacia d; normal de copa (desde ctr)
        d = d / np.linalg.norm(d); s = np.cross(d, up); s /= (np.linalg.norm(s) + 1e-6); u0, v0 = card(cid); b = len(V)
        for sx, t in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
            q = p + s * sx * wd / 2 + d * ht * t; V.append(q); n = q - ctr; n = n / (np.linalg.norm(n) + 1e-6) + np.array([0, 0, .35]); N.append(n / np.linalg.norm(n)); a = ao * (.72 + .28 * t); C.append(np.array([a, a, a]) * tint)
            UV.append((u0 + .003 + (sx + 1) / 2 * .119, v0 + .003 + t * .119))
        F.append((b, b + 1, b + 2, b + 3))
    def blob(c, r, n, size, cid, crown, topbias=0.):
        c = np.array(c, float); r = np.array(r, float)
        for _ in range(n):
            u = rng.normal(size=3); u /= np.linalg.norm(u)
            if topbias and u[2] < 0 and rng.random() < topbias: u[2] = -u[2]
            rr = rng.uniform(.45, .98); p = c + u * r * rr; out = u * .8 + rng.normal(0, .35, 3) + np.array([0, 0, .25]); hz = (p[2] - crown[2]) / (crown[3] + 1e-6)
            ao = (.42 + .58 * ((rr - .45) / .53)) * (.62 + .38 * min(1, max(0, hz * .5 + .5)) + .05); sz = size * rng.uniform(.8, 1.25)
            quad(p - out / np.linalg.norm(out) * sz * .4, out, rng.normal(size=3), sz, sz, cid, np.array(crown[:3]) * .35 + c * .65, ao, rng.uniform(.88, 1.12))
    if sp in (1, 6):  # caducifolio ancho / eucalipto alto
        H = (15, 13)[var] if sp == 1 else (20, 17)[var]; th = H * (.26 if sp == 1 else .42); R0 = H * (.026 if sp == 1 else .017); col = [.42, .36, .28] if sp == 1 else [.78, .7, .6]
        lean = rng.normal(0, .25, 2); top = np.array([lean[0], lean[1], th]); tube([(0, 0, -.3), (lean[0] * .3, lean[1] * .3, th * .5), top, top + [lean[0], lean[1], H * .32]], [R0 * 1.4, R0, R0 * .85, R0 * .4], col, 8)
        nb = 11 if sp == 1 else 10; crown = (0, 0, H * .64, H * .3)
        for j in range(nb):
            a = j * 2.4 + rng.uniform(-.3, .3); f = j / (nb - 1); rad = H * ((.3 if sp == 1 else .19) * math.sin(math.pi * (.22 + .68 * f)) + .02); z = H * ((.42 if sp == 1 else .5) + (.47 if sp == 1 else .42) * f); c = np.array([math.cos(a) * rad, math.sin(a) * rad, z])
            tube([top + [0, 0, max(-.4, (z - th) * .25)], (top + c) / 2 + [0, 0, H * .03], c], [R0 * .5, R0 * .32, R0 * .12], col, 5)
            s = H * rng.uniform(.13, .175) * (1 if sp == 1 else .72); blob(c, (s * 1.15, s * 1.15, s * .85), 62 if sp == 1 else 46, H * (.125 if sp == 1 else .115), 1 if sp == 1 else 6, crown, .3)
        blob((0, 0, H * .66), (H * .22, H * .22, H * .22), 60, H * .13, 1 if sp == 1 else 6, crown)
    elif sp == 0:  # pino mediterráneo (piñonero): copa en parasol
        H = (14, 11.5)[var]; b2 = rng.normal(0, .5, 2); top = np.array([b2[0], b2[1], H * .62]); tube([(0, 0, -.3), (b2[0] * .7, b2[1] * .7, H * .33), top], [.34, .25, .19], [.5, .34, .24], 8); crown = (b2[0], b2[1], H * .74, H * .16)
        for j in range(11):
            a = j * 2.4; rad = H * .3 * math.sqrt((j + .3) / 11); c = top + [math.cos(a) * rad, math.sin(a) * rad, H * (.24 - .11 * (rad / (H * .3)) ** 2)]
            tube([top - [0, 0, rng.uniform(0, 1.4)], (top + c) / 2 + [0, 0, -.2], c], [.12, .08, .04], [.45, .31, .22], 5); s = H * rng.uniform(.105, .14); blob(c, (s * 1.25, s * 1.25, s * .62), 58, H * .115, 0, crown, .65)
    elif sp == 2:  # ciprés
        H = (15, 12.5)[var]; tube([(0, 0, -.3), (0, 0, H * .5)], [.22, .1], [.36, .29, .22], 6)
        for i in range(380):
            f = rng.random() ** .95; z = H * (.04 + .87 * f); r = H * .085 * (min(1, f * 7 + .5) * (1 - f ** 2.6) ** .8 + .03) * (.9 + .1 * math.sin(f * 31 + var)); a = rng.uniform(0, 6.283); k = rng.uniform(.55, 1); p = np.array([math.cos(a) * r * k, math.sin(a) * r * k, z]); d = np.array([math.cos(a) * .42, math.sin(a) * .42, 1.]) + rng.normal(0, .1, 3); sz = H * .09
            quad(p - d * sz * .25, d, rng.normal(size=3), sz, sz * 1.15, 2, np.array([0, 0, z - r]), (.38 + .62 * (k - .55) / .45) * (.72 + .28 * f), rng.uniform(.85, 1.15))
    elif sp == 4:  # abeto
        H = (23, 18)[var]; tube([(0, 0, -.3), (0, 0, H * .5), (0, 0, H * .97)], [.32, .18, .03], [.33, .26, .2], 7); nw = 27
        for j in range(nw):
            f = j / (nw - 1); z = H * (.1 + .86 * f); L = H * .19 * (1 - f) ** .8 + .7; nb = 8 if f < .75 else 5
            for q in range(nb):
                a = q / nb * 6.283 + j * .9 + rng.uniform(-.2, .2); l = L * rng.uniform(.82, 1.12); dr = -.38 + .6 * f; d = np.array([math.cos(a), math.sin(a), dr]); d /= np.linalg.norm(d); p = np.array([0, 0, z]); ctr = np.array([0, 0, z - l * .7]); wd = l * .85
                quad(p + d * l * .08, d, np.array([0, 0, 1.]), wd, l, 4, ctr, .5 + .4 * f, rng.uniform(.85, 1.15)); quad(p - d * l * .06, d + [0, 0, -.1], np.array([math.sin(a), -math.cos(a), .35]), wd * .8, l * .85, 4, ctr, .42 + .4 * f)
    elif sp == 3:  # palmera
        H = (12, 9.5)[var]; b2 = rng.normal(0, .7, 2); P = [np.array([b2[0] * t * t, b2[1] * t * t, H * t * .82 - .3 * (t == 0)]) for t in np.linspace(0, 1, 7)]; tube(P, [.3, .22, .2, .19, .19, .2, .27], [.5, .43, .33], 8); top = P[-1]
        for i in range(44):
            a = i * 2.39996; el = 1.25 - 1.75 * (i / 44) + rng.uniform(-.1, .1); L = H * .3 * rng.uniform(.9, 1.1); hd = np.array([math.cos(a), math.sin(a), 0]); s = np.array([-hd[1], hd[0], 0]); b = len(V); u0, v0 = card(3); p = top + [0, 0, .15]; ns = 5; e = el
            for j in range(ns + 1):
                t = j / ns; n = hd * -math.sin(e) + np.array([0, 0, math.cos(e)]); drop = .32 * L * .16 * math.sin(math.pi * t); ao = (.55 + .45 * t) * (.62 if el < -.1 else .95)
                for q in (-1, 0, 1):
                    V.append(p + s * q * L * .13 * (1 - .8 * t ** 3) - n * abs(q) * drop); nn = n + s * q * .5 + np.array([0, 0, .3]); N.append(nn / np.linalg.norm(nn)); C.append(np.array([ao, ao, ao]) * (np.array([1.1, .92, .6]) if el < -.3 else 1)); UV.append((u0 + .0625 + q * .06, v0 + .003 + t * .119))
                p = p + (hd * math.cos(e) + np.array([0, 0, math.sin(e)])) * L / ns; e -= .34
            for j in range(ns):
                for q in range(2): i0 = b + j * 3 + q; F.append((i0, i0 + 1, i0 + 4, i0 + 3))
    else:  # arbusto
        H = (2.6, 1.9)[var]; crown = (0, 0, H * .45, H * .5)
        for j in range(6): a = j * 2.4; blob((math.cos(a) * H * .38 * (j > 0), math.sin(a) * H * .38 * (j > 0), H * rng.uniform(.3, .5)), (H * .4, H * .4, H * .36), 34, H * .4, 5, crown, .5)
    o = obj(f'arbol_{sp}_{var}', V, F, np.clip(C, 0, 1), mh, UV, N); return o

trees = [tree(s, v) for s in range(7) for v in range(2)]
for o in trees:
    o.hide_render = True
for k, o in enumerate(trees):
    o.hide_render = False; z = np.array([v.co[:] for v in o.data.vertices]); size = max(z[:, 2].max() + .1, 2 * np.abs(z[:, :2]).max()) * 1.02; o['lado'] = float(size)
    print('ARBOL', o.name, len(o.data.polygons), 'lado %.2f' % size); shoot(f'{TMP}/imp{k}.png', 512, size, (0, -100, size / 2 - .05), (math.pi / 2, 0, 0), 1.25); o.hide_render = True
for k in range(14): put(bleed(load(f'{TMP}/imp{k}.png')), *cell512(k))
# atlas final → WebP
img.pixels.foreach_set(AT.ravel()); img.update(); img.filepath_raw = f'{TMP}/atlas.png'; img.file_format = 'PNG'; img.save()
S.render.image_settings.file_format = 'WEBP'; S.render.image_settings.quality = 86; S.view_settings.view_transform = 'Raw'
# el GLB solo necesita geometría: textura mínima para que el compresor conserve las UV
t4 = bpy.data.images.new('t4', 4, 4); t4.pixels.foreach_set(np.random.default_rng(1).random(64).astype(np.float32)); t4.pack(); ti.image = t4
nt.links.new(b.outputs[0], MO.inputs[0]); nt.links.new(ti.outputs[0], b.inputs['Base Color'])
bpy.ops.object.select_all(action='DESELECT')
for o in trees: o.hide_render = False; o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, 'out', 'world_trees.glb'), use_selection=True, export_yup=True, export_extras=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_materials='EXPORT')
