# Personas (2/3, segunda parte): 4 cabezas genéricas (no representan a nadie) con ojos, pestañas, cejas, dientes y pelo,
# gestos (parpadeo, sonrisa, boca abierta) y un atlas RGBA por cara. → work/head_N.npz + work/head_N.png
import sys, os; sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people_lib import *
from PIL import Image, ImageFilter
SZ = 2048
V = [
 dict(race=(0, 1, 0), age=.46, skin='young_caucasian_male', hair='short04', hairc=(.30, .19, .11), eye='brownlight', brow='eyebrow010', tint=(1.0, .97, .94), stub=.32,
      t={'head-oval': .35, 'chin-width-incr': .25, 'nose-hump-incr': .25, 'nose-scale-vert-incr': .15, 'mouth-scale-horiz-incr': .2, 'asym-brown-1-l': .3, 'asym-mouth-1-r': .25}),
 dict(race=(0, .12, .88), age=.48, skin='young_african_male', hair=None, hairc=(.035, .03, .03), eye='brown', brow='eyebrow001', tint=(1.12, 1.06, 1.0), stub=.25,
      t={'head-rectangular': .3, 'chin-prominent-incr': .25, 'nose-width2-decr': .3, 'mouth-scale-vert-decr': .15, 'asym-eye-1-l': .25, 'asym-nose-1-r': .25}),
 dict(race=(.92, .08, 0), age=.44, skin='young_asian_male', hair='short02', hairc=(.045, .04, .042), eye='brown', brow='eyebrow009', tint=(1.0, .965, .91), stub=.10,
      t={'head-triangular': .2, 'chin-triangle': .3, 'nose-point-up': .2, 'mouth-scale-horiz-decr': .15, 'asym-jaw-1-l': .3}),
 dict(race=(.12, .72, .16), age=.56, skin='middleage_caucasian_male', hair='short01', hairc=(.075, .05, .038), eye='brownlight', brow='eyebrow009', tint=(.90, .80, .70), stub=1.0,
      t={'head-square': .35, 'chin-height-incr': .2, 'nose-greek-incr': .3, 'cheek-bones': .3, 'nose-volume-incr': .2, 'asym-brown-2-r': .3}),
]
# recortes del UV de MakeHuman (u0,v0,u1,v1) → hueco en el atlas (px desde arriba: x,y,w,h)
SLOT = {'cara': ((.635, .145, 1.0, .832), (0, 0, 1024, 1927)), 'oreja': ((.003, .540, .160, .640), (1040, 1040, 330, 210)), 'boca': ((.752, .008, .930, .142), (1390, 1040, 256, 192)), 'cuello': ((.18, .845, .58, .985), (1040, 1270, 620, 217)),
        'ojo': ((0, 0, 1, 1), (1040, 1510, 320, 320)), 'ceja': ((0, 0, 1, 1), (1370, 1510, 320, 320)), 'pest': ((0, 0, 1, 1), (1700, 1510, 320, 320)), 'diente': ((0, 0, 1, 1), (1680, 1040, 340, 340)), 'pelo': ((0, 0, 1, 1), (1036, 8, 1004, 1004))}
def remap(uv, k):
    (a, b, c, d), (x, y, w, h) = SLOT[k]; q = np.empty_like(uv); q[:, 0] = (x + (uv[:, 0] - a) / (c - a) * w) / SZ; q[:, 1] = 1 - (y + (1 - (uv[:, 1] - b) / (d - b)) * h) / SZ; return q
def crop(im, k):
    (a, b, c, d), (x, y, w, h) = SLOT[k]; W, H = im.size; return im.resize((w, h), Image.LANCZOS, box=(a * W, (1 - d) * H, c * W, (1 - b) * H)), (x, y)
def png(folder, sub=''):
    import glob; return Image.open(sorted(glob.glob(folder + '/*' + sub + '*.png'))[0])
def bleed(im, col):
    a = np.asarray(im.convert('RGBA')).astype('f4'); al = a[..., 3:] / 255; a[..., :3] = a[..., :3] * al + np.array(col) * 255 * (1 - al); return Image.fromarray(a.astype('u1'), 'RGBA')
def tinted(im, col, k=.75):
    """re-tiñe pelo conservando su veta"""
    a = np.asarray(im.convert('RGBA')).astype('f4') / 255; L = a[..., :3].mean(-1); m = L[a[..., 3] > .5].mean(); g = np.clip(L / m, .25, 2.4)[..., None] ** .9
    c = np.array(col) ** (1 / 2.2) * g; a[..., :3] = np.clip(a[..., :3] * (1 - k) + c * k, 0, 1); return bleed(Image.fromarray((a * 255).astype('u1'), 'RGBA'), np.array(col) ** (1 / 2.2) * .8)

reset(); H, T = services()
from bl_ext.user_default.mpfb.services.clothesservice import ClothesService as C
from bl_ext.user_default.mpfb.entities.clothes.mhclo import Mhclo
base = human(); co0 = verts(base.data); isbody = group_w(base, 'body') > 0
only = [int(a) for a in sys.argv[sys.argv.index('--') + 1:]] if '--' in sys.argv else range(4)
for vi in only:
    v = V[vi]; q = human(race=dict(zip(('asian', 'caucasian', 'african'), v['race'])), build={'age': v['age']})
    for k, w in v['t'].items():
        if k == 'cheek-bones': load_target(q, 'l-cheek-bones-incr', w); load_target(q, 'r-cheek-bones-incr', w)
        else: load_target(q, k, w)
    co1 = verts(q.data); bpy.data.objects.remove(q)
    ring = isbody & (co0[:, 2] > 1.47) & (co0[:, 2] < 1.53) & (np.abs(co0[:, 0]) < .09); sh = (co1 - co0)[ring].mean(0)
    m = np.clip((co0[:, 2] - 1.45) / .07, 0, 1); m = m * m * (3 - 2 * m) * (np.abs(co0[:, 0]) < .3); cur = co0 + (co1 - co0 - sh) * m[:, None]; setverts(base.data, cur)
    rn = 'african' if v['race'][2] > .5 else 'asian' if v['race'][0] > .5 else 'caucasian'
    unit = lambda *L: [setverts(base.data, cur)] + [load_target(base, 'expression/units/' + rn + '/' + n, w) for n, w in L]
    G = {'parpadeo': [('eye-left-closure', 1), ('eye-right-closure', 1)],
         'sonrisa': [('mouth-corner-puller', .62), ('mouth-part-later', .12), ('eye-left-slit', .28), ('eye-right-slit', .28), ('mouth-upward-retraction', .10)],
         'boca': [('mouth-open', .45), ('mouth-corner-puller', .45), ('eyebrows-left-up', .4), ('eyebrows-right-up', .4), ('mouth-upward-retraction', .15)]}
    parts = [('ojo', 'eyes/low-poly/low-poly'), ('ceja', f"eyebrows/{v['brow']}/{v['brow']}"), ('pest', 'eyelashes/eyelashes01/eyelashes01'), ('diente', 'teeth/teeth_shape01/teeth_shape01')]
    if v['hair']: parts.append(('pelo', f"hair/{v['hair']}/{v['hair']}"))
    obs = []
    for k, f in parts:
        if not os.path.exists(f'{ASSETS}/{f}.mhclo'): import glob; f = sorted(glob.glob(f'{ASSETS}/{os.path.dirname(f)}/*.mhclo'))[0][len(ASSETS) + 1:-6]
        o = H.add_mhclo_asset(f'{ASSETS}/{f}.mhclo', base, subdiv_levels=0, material_type='NONE', set_up_rigging=False); mc = Mhclo(); mc.load(f'{ASSETS}/{f}.mhclo'); mc.clothes = o; obs.append((k, o, mc))
    P, F, UV, MK, off = [], [], [], [], 0
    # piel: cabeza y cuello
    keepv = isbody & (co0[:, 2] - .5 * (co0[:, 1] + .02) > 1.462) & (np.abs(co0[:, 0]) < .105); newi = -np.ones(len(co0), int); newi[keepv] = np.arange(keepv.sum())
    ul = base.data.uv_layers.active.data; polys = []; uvs = []
    for p in base.data.polygons:
        if all(keepv[i] for i in p.vertices):
            u = np.array([ul[l].uv for l in p.loop_indices]); c = u.mean(0); k = 'oreja' if c[0] < .165 and c[1] < .7 else 'cuello' if c[0] < .6 else 'boca' if c[1] < .144 else 'cara'; polys.append([int(newi[i]) for i in p.vertices]); uvs.append(remap(u, k))
    sk = np.nonzero(keepv)[0]; get = lambda: np.concatenate([verts(base.data)[sk]] + [verts(o.data) for _, o, _ in obs])
    for k, o, mc in obs:
        off = len(sk) + sum(len(q.data.vertices) for j, q, _ in obs[:[x[0] for x in obs].index(k)]); ul = o.data.uv_layers.active.data
        for p in o.data.polygons: polys.append([i + off for i in p.vertices]); uvs.append(remap(np.array([ul[l].uv for l in p.loop_indices]), k))
    B = get(); morph = {}
    for g, L in G.items():
        unit(*L)
        for _, o, mc in obs: C.fit_clothes_to_human(o, base, mc)
        morph[g] = get() - B
        if g != 'parpadeo':   # los dientes superiores asoman bajo el labio
            t0 = len(sk) + sum(len(q.data.vertices) for j, q, _ in obs[:3]); t1 = t0 + len(obs[3][1].data.vertices); zt = B[t0:t1, 2]; upt = zt > (zt.min() + zt.max()) / 2 ; morph[g][t0:t1][upt] += (0, -.002, -.0045 if g == 'boca' else -.0025)
    kind = np.concatenate([np.zeros(len(sk), int)] + [np.full(len(o.data.vertices), 1 + i) for i, (_, o, _) in enumerate(obs)]); names = ['piel'] + [k for k, _, _ in obs]
    print('[cara]', vi, len(B), 'v', sum(len(p) - 2 for p in polys), 'tri', {g: float(np.abs(d).max()) for g, d in morph.items()}, [(k, int((kind == i).sum())) for i, k in enumerate(names)])
    # ---- atlas
    at = Image.new('RGBA', (SZ, SZ), (0, 0, 0, 255)); skin = png(f"{ASSETS}/skins/{v['skin']}", 'diffuse').convert('RGB'); s = np.asarray(skin).astype('f4') * np.array(v['tint']); skin = Image.fromarray(np.clip(s, 0, 255).astype('u1'))
    at.paste(tuple(int(x) for x in s.reshape(-1, 3).mean(0).clip(0, 255)) + (255,), (0, 0, SZ, SZ))
    for k in ('cara', 'oreja', 'boca', 'cuello'): i, p = crop(skin, k); at.paste(i, p)
    # pelo rapado / patillas / barba de unos días: por posición 3D
    uvv = {}; tri = []
    for p, u in zip(polys, uvs):
        if p[0] < len(sk):
            for j in range(1, len(p) - 1): tri.append((p[0], p[j], p[j + 1], u[0], u[j], u[j + 1]))
    pos = np.zeros((SZ // 2, SZ // 2, 3), 'f4'); S2 = SZ // 2
    for a, b, c, ua, ub, uc in tri:
        t = np.array([ua, ub, uc]) * S2; t[:, 1] = S2 - t[:, 1]; lo = np.floor(t.min(0) - 1).astype(int).clip(0); hi = np.ceil(t.max(0) + 1).astype(int).clip(0, S2 - 1); X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5)
        D = (t[1, 1] - t[2, 1]) * (t[0, 0] - t[2, 0]) + (t[2, 0] - t[1, 0]) * (t[0, 1] - t[2, 1])
        if abs(D) < 1e-9: continue
        w0 = ((t[1, 1] - t[2, 1]) * (X - t[2, 0]) + (t[2, 0] - t[1, 0]) * (Y - t[2, 1])) / D; w1 = ((t[2, 1] - t[0, 1]) * (X - t[2, 0]) + (t[0, 0] - t[2, 0]) * (Y - t[2, 1])) / D; w2 = 1 - w0 - w1; M = (w0 > -.08) & (w1 > -.08) & (w2 > -.08)
        pos[Y[M].astype(int), X[M].astype(int)] = w0[M][:, None] * B[a] + w1[M][:, None] * B[b] + w2[M][:, None] * B[c]
    eye = B[kind == 1].mean(0); mouth = B[kind == names.index('diente')].mean(0); x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]; ok = z > .5; rng = np.random.default_rng(vi)
    ey, ez = B[kind == 1][:, 1].mean(), B[kind == 1][:, 2].mean(); sm = lambda a, b, t: (lambda q: q * q * (3 - 2 * q))(np.clip((t - a) / (b - a), 0, 1))
    # línea del pelo: frente a +5,2 cm de los ojos, baja por la sien hasta la oreja y la nuca
    fy = y - ey; hl = np.where(fy < .06, .055 + .012 * (1 - np.clip(x / .06, 0, 1)) , .055 - (fy - .06) * 1.6); hl = np.where(fy > .055, np.maximum(hl, np.where(fy < .125, -.012 - .0 * fy, -.07)), hl)
    n = np.asarray(Image.fromarray((rng.random((S2, S2)) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(.6))).astype('f4') / 255; n = (n - n.mean()) / n.std()
    scalp = sm(-.006, .008, (z - ez) - hl + .0018 * n) * ok
    ear = np.zeros((S2, S2), bool); xo, yo, wo, ho = SLOT['oreja'][1]; ear[yo // 2:(yo + ho) // 2, xo // 2:(xo + wo) // 2] = True; scalp[ear] = 0
    mz = z - mouth[2]; jaw = sm(.034, .012, mz) * sm(-.115, -.07, mz) * sm(.115, .07, fy) * sm(.017, .024, np.hypot(x * .72, (mz) * 1.25) + .006 * (mz < 0)); must = sm(.03, .023, x) * sm(.006, .011, mz) * sm(.027, .021, mz); side = sm(.055, .06, x) * sm(.10, .085, fy) * sm(.05, .062, fy) * sm(.045, .0, mz - .03)
    beard = np.clip(np.maximum(np.maximum(jaw, must * .9), side * .8), 0, 1) * ok * (~ear); beard[S2 * 1040 // SZ:, S2 * 1036 // SZ:] *= 0
    up = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).resize((SZ, SZ), Image.BILINEAR)).astype('f4') / 255
    A = np.asarray(at).astype('f4').copy(); gr = np.asarray(Image.fromarray((rng.random((SZ, SZ)) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(.8))).astype('f4') / 255; gr = np.clip((gr - gr.mean()) / gr.std() * .25 + .5, 0, 1)
    hc = np.array(v['hairc']) ** (1 / 2.2) * 255; ks = up(scalp) * (.90 if v['hair'] is None else .72) * (.72 + .38 * gr); kb = up(beard) * v['stub'] * (.16 + .62 * gr ** 1.6)
    for k in (ks, kb): A[..., :3] = A[..., :3] * (1 - k[..., None]) + hc * (.8 + .5 * gr[..., None]) * k[..., None]
    at = Image.fromarray(A.clip(0, 255).astype('u1'), 'RGBA')
    e, p = crop(png(ASSETS + '/eyes/materials', v['eye'] + '_eye').convert('RGB'), 'ojo'); at.paste(e, p)
    for k, f, c in (('ceja', f"{ASSETS}/eyebrows/{v['brow']}", np.array(v['hairc']) * .7), ('pest', ASSETS + '/eyelashes/eyelashes01', (.02, .015, .012))):
        i, p = crop(tinted(png(f), c, .9), k); at.paste(i, p)
    i, p = crop(png(ASSETS + '/teeth/teeth_shape01' if os.path.exists(ASSETS + '/teeth/teeth_shape01') and any(x.endswith('.png') for x in os.listdir(ASSETS + '/teeth/teeth_shape01')) else ASSETS + '/teeth/teeth_base').convert('RGB'), 'diente'); at.paste(i, p)
    if v['hair']: i, p = crop(tinted(png(f"{ASSETS}/hair/{v['hair']}", 'diffuse'), v['hairc'], .8), 'pelo'); at.paste(i, p)
    at.save(f'{WORK}/head_{vi}.png')
    np.savez(f'{WORK}/head_{vi}.npz', co=B, kind=kind, names=names, src=sk, polys=np.array([i for p in polys for i in p]), plen=np.array([len(p) for p in polys]), uv=np.concatenate(uvs), **{'m_' + g: d for g, d in morph.items()})
    for _, o, _ in obs: bpy.data.objects.remove(o)
    # ---- comprobación
    setverts(base.data, co0); base.hide_render = True
    im = bpy.data.images.load(f'{WORK}/head_{vi}.png'); mt = bpy.data.materials.new('h'); mt.use_nodes = True; nt = mt.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = im; nt.links.new(tx.outputs[0], bs.inputs['Base Color']); nt.links.new(tx.outputs[1], bs.inputs['Alpha']); bs.inputs['Roughness'].default_value = .5; bs.inputs['Subsurface Weight'].default_value = .1; bs.inputs['Subsurface Scale'].default_value = .01
    fl = []
    for gi, (g, w) in enumerate((('sonrisa', 0), ('sonrisa', 1), ('boca', 1), ('parpadeo', 1))):
        me = bpy.data.meshes.new('t'); me.from_pydata(B + morph[g] * w, [], polys); me.uv_layers.new().data.foreach_set('uv', np.concatenate(uvs).ravel()); me.materials.append(mt); me.shade_smooth(); o = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(o)
        for an, cam in (('f', (.12, -.95, 1.66)), ('s', (-.6, -.65, 1.7))) if gi == 0 else (('f', (.12, -.95, 1.66)),):
            f = f'{WORK}/hc_{vi}_{gi}{an}.png'; shot(f, cam, (0, -.03, 1.63), 420, 520, 85, 16); fl.append(f)
        bpy.data.objects.remove(o)
    os.system(f'python3 {MH}/mont.py {WORK}/hc_{vi}.png ' + ' '.join(fl))
