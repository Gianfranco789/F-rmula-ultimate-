# Personas (2/3, segunda parte): 12 cabezas genéricas (no representan a nadie) con ojos, pestañas, cejas, dientes y pelo,
# gestos (parpadeo, sonrisa, boca abierta) y un atlas RGBA por cara. → work/head_N.npz + work/head_N.png
import sys, os; sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people_lib import *
from PIL import Image, ImageFilter
SZ = 2048
par = lambda n, w: {'l-' + n: w, 'r-' + n: w}
V = [
 dict(race=(0, 1, 0), age=.44, skin='young_caucasian_male2', hair='short01', hairc=(.085, .050, .028), eye='brownlight', brow='eyebrow002', tint=(.97, .92, .87), stub=.45, edad=.1, pecas=.1,
      t={'head-oval': .5, 'chin-width-incr': .3, 'nose-hump-incr': .2, 'nose-scale-horiz-decr': .3, 'mouth-scale-horiz-incr': .3, **par('cheek-bones-incr', .3), 'asym-brown-1-l': .3, 'asym-mouth-1-r': .3}),
 dict(race=(0, .06, .94), age=.62, skin='middleage_african_male', hair=None, hairc=(.030, .027, .026), eye='brown', brow='eyebrow004', tint=(1.05, 1.0, .95), stub=1.5, edad=.5, pecas=0,
      t={'head-round': .7, 'head-fat-incr': .45, 'nose-scale-horiz-incr': .5, 'nose-volume-incr': .4, 'mouth-scale-vert-incr': .3, 'neck-scale-horiz-incr': .4, 'asym-eye-1-l': .3, 'asym-nose-1-r': .3}),
 dict(race=(.95, .05, 0), age=.42, skin='young_asian_male', hair='short02', hairc=(.018, .015, .016), eye='brown', brow='eyebrow008', tint=(.98, .93, .86), stub=.10, edad=0, pecas=0,
      t={'head-triangular': .5, 'chin-triangle': .5, 'head-fat-decr': .5, 'nose-point-up': .3, 'mouth-scale-horiz-decr': .2, **par('cheek-volume-decr', .4), 'asym-jaw-1-l': .4}),
 dict(race=(.08, .80, .12), age=.52, skin='young_caucasian_male', hair='short04', hairc=(.022, .017, .015), hl=.016, eye='brown', brow='eyebrow009', tint=(.90, .79, .68), stub=1.0, edad=.25, pecas=0,
      t={'head-rectangular': .7, 'head-scale-vert-incr': .4, 'chin-height-incr': .5, 'nose-hump-incr': .7, 'nose-scale-vert-incr': .4, 'nose-scale-depth-incr': .4, 'eyebrows-trans-down': .5, **par('cheek-bones-incr', .6), 'mouth-lowerlip-volume-incr': .3, 'asym-brown-2-r': .4, 'asym-nose-2-l': .3}),
 dict(race=(1, 0, 0), age=.86, skin='old_asian_male', hair='short04', hl=.014, hairc=(.34, .33, .32), eye='brown', brow='eyebrow005', tint=(.98, .98, .95), stub=.25, edad=1, pecas=.35,
      t={'head-diamond': .5, 'head-age-incr': .4, 'chin-prominent-incr': .4, 'forehead-scale-vert-incr': .4, 'nose-scale-vert-incr': .25, 'mouth-scale-vert-decr': .5, **par('eye-bag-incr', .5), **par('cheek-inner-decr', .5), 'asym-mouth-2-l': .3}),
 dict(race=(0, 1, 0), age=.84, skin='old_caucasian_male', hair='short01', hairc=(.55, .53, .50), eye='lightblue', brow='eyebrow009', tint=(.98, .90, .84), stub=.8, edad=1, pecas=.4,
      t={'head-square': .8, 'head-fat-incr': .5, 'chin-width-incr': .5, 'neck-double-incr': .5, 'nose-volume-incr': .6, 'nose-point-down': .4, 'eyebrows-trans-down': .4, **par('eye-bag-incr', .5), 'mouth-angles-down': .4, 'asym-eye-2-r': .3}),
 dict(race=(0, .1, .9), age=.85, skin='old_african_male', hair=None, hairc=(.17, .165, .16), eye='brown', brow='eyebrow012', tint=(1.12, 1.05, .98), stub=1.3, edad=1, pecas=.2,
      t={'head-rectangular': .6, 'head-fat-decr': .4, 'forehead-scale-vert-incr': .5, 'nose-scale-horiz-incr': .3, 'chin-prominent-incr': .4, **par('cheek-inner-decr', .4), **par('ear-scale-incr', .5), 'asym-cheek-1-r': .4}),
 dict(race=(0, 1, 0), age=.38, skin='young_caucasian_male', hair='short02', hairc=(.42, .27, .12), eye='blue', brow='eyebrow010', tint=(1.0, .92, .87), stub=.08, edad=0, pecas=1,
      t={'head-round': .7, 'head-scale-vert-decr': .3, 'nose-point-up': .6, 'nose-scale-vert-decr': .4, 'nose-curve-concave': .3, 'mouth-scale-vert-incr': .3, 'chin-height-decr': .3, **par('eye-scale-incr', .4), **par('ear-wing-incr', .5), 'asym-ear-1-l': .3}),
 dict(race=(.2, .55, .25), age=.5, skin='middleage_caucasian_male', hair='afro01', hairc=(.045, .028, .018), eye='brown', brow='eyebrow002', tint=(.82, .68, .56), stub=1.1, edad=.2, pecas=.1,
      t={'head-oval': .6, 'nose-scale-horiz-incr': .3, 'nose-greek-incr': .4, 'mouth-scale-horiz-incr': .4, 'mouth-upperlip-volume-incr': .4, 'mouth-lowerlip-volume-incr': .4, 'chin-cleft-incr': .6, 'eyebrows-angle-up': .3, 'asym-jaw-2-r': .3}),
 dict(race=(0, .2, .8), age=.42, skin='young_african_male', hair='afro01', hairc=(.018, .014, .013), eye='brown', brow='eyebrow001', tint=(1.25, 1.13, 1.02), stub=.15, edad=0, pecas=0,
      t={'head-diamond': .6, 'head-fat-decr': .5, 'nose-scale-horiz-decr': .3, 'nose-hump-incr': .2, 'chin-triangle': .4, **par('cheek-bones-incr', .7), 'mouth-scale-horiz-decr': .15, 'asym-eye-3-l': .3}),
 dict(race=(.8, .2, 0), age=.46, skin='middleage_asian_male', hair='short01', hairc=(.030, .020, .016), eye='brownlight', brow='eyebrow008', tint=(.92, .84, .75), stub=.5, edad=.15, pecas=0,
      t={'head-square': .5, 'chin-width-incr': .5, 'nose-scale-vert-incr': .3, 'nose-scale-horiz-incr': .2, **par('cheek-bones-incr', .5), 'mouth-angles-up': .3, 'eyebrows-angle-down': .2, 'asym-brown-1-r': .4}),
 dict(race=(0, 1, 0), age=.62, skin='middleage_caucasian_male', hair='short02', hairc=(.30, .095, .035), eye='green', brow='eyebrow012', tint=(1.03, .93, .88), stub=2.2, edad=.5, pecas=.7,
      t={'head-square': .4, 'head-fat-incr': .7, 'nose-point-width-incr': .5, 'nose-scale-depth-incr': .3, 'chin-height-incr': .3, 'neck-scale-horiz-incr': .4, 'forehead-temple-incr': .3, 'mouth-scale-vert-decr': .2, 'asym-mouth-1-l': .4}),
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
only = [int(a) for a in sys.argv[sys.argv.index('--') + 1:]] if '--' in sys.argv else range(len(V))
for vi in only:
    v = V[vi]; q = human(race=dict(zip(('asian', 'caucasian', 'african'), v['race'])), build={'age': v['age']})
    for k, w in v['t'].items():
        load_target(q, k, w)
    co1 = verts(q.data); bpy.data.objects.remove(q)
    ring = isbody & (co0[:, 2] > 1.47) & (co0[:, 2] < 1.53) & (np.abs(co0[:, 0]) < .09); sh = (co1 - co0)[ring].mean(0)
    m = np.clip((co0[:, 2] - 1.478) / .07, 0, 1); m = m * m * (3 - 2 * m) * (np.abs(co0[:, 0]) < .3); cur = co0 + (co1 - co0 - sh) * m[:, None]; setverts(base.data, cur)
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
    fy = y - ey; hl = v.get('hl', 0) * (fy < .06) + np.where(fy < .06, .055 + .012 * (1 - np.clip(x / .06, 0, 1)) , .055 - (fy - .06) * 1.6); hl = np.where(fy > .055, np.maximum(hl, np.where(fy < .125, -.012 - .0 * fy, -.07)), hl)
    n = np.asarray(Image.fromarray((rng.random((S2, S2)) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(.6))).astype('f4') / 255; n = (n - n.mean()) / n.std()
    scalp = sm(-.006, .008, (z - ez) - hl + .0018 * n) * ok
    ear = np.zeros((S2, S2), bool); xo, yo, wo, ho = SLOT['oreja'][1]; ear[yo // 2:(yo + ho) // 2, xo // 2:(xo + wo) // 2] = True; scalp[ear] = 0
    mz = z - mouth[2]; Lb = np.clip((x - .027) / .042, 0, 1) ** 1.2 * .046 - .006; jaw = sm(Lb + .011, Lb - .008, mz + .0012 * n) * sm(-.115, -.07, mz) * sm(.115, .07, fy) * sm(.015, .021, np.hypot(x * .72, (mz) * 1.25) + .006 * (mz < 0)); must = sm(.034, .024, x) * sm(.0045, .0085, mz - np.clip(.012 - x, 0, 1) * .12 + np.clip(x - .02, 0, 1) * .8) * sm(.020, .015, mz); side = sm(.055, .06, x) * sm(.10, .085, fy) * sm(.05, .062, fy) * sm(.045, .0, mz - .03)
    beard = np.clip(np.maximum(np.maximum(jaw, must * .9), side * .8), 0, 1) * ok * (~ear); beard[S2 * 1040 // SZ:, S2 * 1036 // SZ:] *= 0
    up = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).resize((SZ, SZ), Image.BILINEAR)).astype('f4') / 255
    A = np.asarray(at).astype('f4').copy(); gr = np.asarray(Image.fromarray((rng.random((SZ, SZ)) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(.8))).astype('f4') / 255; gr = np.clip((gr - gr.mean()) / gr.std() * .25 + .5, 0, 1)
    hc = np.array(v['hairc']) ** (1 / 2.2) * 255; ks = up(scalp) * (.90 if v['hair'] is None else .72) * (.72 + .38 * gr); kb = up(beard) * min(1.25, v['stub']) * (.16 + .62 * gr ** 1.6)
    for k in (ks, kb): A[..., :3] = A[..., :3] * (1 - k[..., None]) + hc * (.8 + .5 * gr[..., None]) * k[..., None]
    at = Image.fromarray(A.clip(0, 255).astype('u1'), 'RGBA')
    e, p = crop(png(ASSETS + '/eyes/materials', v['eye'] + '_eye').convert('RGB'), 'ojo'); q_ = np.asarray(e).astype('f4'); g0 = q_.mean(-1, keepdims=True); q_ = (g0 + (q_ - g0) * .62) * (.62 + .24 * np.clip(g0 / 200, 0, 1)); e = Image.fromarray(q_.clip(0, 255).astype('u1')); at.paste(e, p)
    for k, f, c in (('ceja', f"{ASSETS}/eyebrows/{v['brow']}", np.array(v['hairc']) * .7), ('pest', ASSETS + '/eyelashes/eyelashes01', (.02, .015, .012))):
        i, p = crop(tinted(png(f), c, .9), k); at.paste(i, p)
    i, p = crop(png(ASSETS + '/teeth/teeth_shape01' if os.path.exists(ASSETS + '/teeth/teeth_shape01') and any(x.endswith('.png') for x in os.listdir(ASSETS + '/teeth/teeth_shape01')) else ASSETS + '/teeth/teeth_base').convert('RGB'), 'diente'); at.paste(i, p)
    if v['hair']: i, p = crop(tinted(png(f"{ASSETS}/hair/{v['hair']}", 'diffuse'), v['hairc'], .8), 'pelo'); at.paste(i, p)
    at.save(f'{WORK}/head_{vi}.png')
    # ---- primer plano: ojos, nariz, boca, mejillas y barba a 1,6 veces el atlas, con detalle propio. RGB = color, A = relieve (128..255, 192 = liso)
    from PIL import ImageDraw
    X0, Y0, X1, Y1 = 330, 440, 970, 1400; W_, H_ = 1024, 1536
    def blurf(a, s):
        r_ = int(s * 3 + 1); kn = np.exp(-.5 * (np.arange(-r_, r_ + 1) / s) ** 2); kn /= kn.sum()
        for ax in (0, 1): a = np.apply_along_axis(lambda m: np.convolve(np.pad(m, r_, 'edge'), kn, 'valid'), ax, a)
        return a
    big = lambda a: np.asarray(Image.fromarray(a.astype('f4'), 'F').resize((W_, H_), Image.BICUBIC, box=(X0 / 2, Y0 / 2, X1 / 2, Y1 / 2)))
    (ua, va, ub_, vb), (sx_, sy_, sw_, sh_) = SLOT['cara']; SW, SH = skin.size
    fx = lambda x_: (ua + (x_ - sx_) / sw_ * (ub_ - ua)) * SW; fy_ = lambda y_: ((1 - vb) + (y_ - sy_) / sh_ * (vb - va)) * SH
    fr = np.asarray(skin.resize((W_, H_), Image.BICUBIC, box=(fx(X0), fy_(Y0), fx(X1), fy_(Y1)))).astype('f4')
    px_, py_, pz_ = big(pos[..., 0]), big(pos[..., 1]), big(pos[..., 2]); val = big((pos[..., 2] > .5).astype('f4')) > .98; zz = pz_ - ez; fy2 = py_ - ey; mz_ = pz_ - mouth[2]; ax_ = np.abs(px_)
    lum_ = fr.mean(-1); hp = lum_ - blurf(lum_, 5); hp2 = blurf(lum_, 1.2) - blurf(lum_, 14); h_ = np.clip(hp * .05, -.5, .5) + np.clip(hp2 * .045, -.75, .75) * (.7 + .6 * v['edad'])
    rn_ = lambda s: (lambda q: (q - q.mean()) / q.std())(blurf(rng.standard_normal((H_, W_)), s)); poro = rn_(1.5) - .6 * rn_(3.4); poro = np.clip(-poro - .75, 0, 2.2)
    bl_ = np.exp(-(((ax_ - .034) / .026) ** 2 + ((zz + .032) / .024) ** 2)); nz_ = np.exp(-((ax_ / .017) ** 2 + ((zz + .03) / .022) ** 2)); lab = np.exp(-((ax_ / .027) ** 4 + (mz_ / .010) ** 4)); par_ = np.exp(-(((ax_ - .031) / .019) ** 4 + (zz / .011) ** 4))
    kp = np.clip(.45 + .55 * bl_ + .8 * nz_ + .25 * np.exp(-((zz - .04) / .015) ** 2), 0, 1.35) * (1 - .9 * lab) * (1 - .75 * par_)
    h_ -= poro * .42 * kp; fr *= (1 - .055 * poro * kp)[..., None]; h_ += .10 * rn_(1.0) * (1 - lab)
    # arrugas de la frente y patas de gallo según la edad; surcos verticales de los labios
    wv = rn_(26) * .0016; fre = np.exp(-((zz - .040) / .016) ** 2 - (ax_ / .042) ** 4); L_ = np.clip(np.sin((zz + wv + .0022 * np.cos(px_ * 55)) * 2 * np.pi / .0095) - .55, 0, 1) / .45; edad = v['edad']; h_ -= L_ * fre * .9 * edad; fr *= (1 - .10 * L_ * fre * edad)[..., None]
    ga = np.exp(-(((ax_ - .056) / .009) ** 2 + ((zz + .002) / .014) ** 2)); th = np.arctan2(zz + .001, ax_ - .044); G_ = np.clip(np.sin(th * 13 + wv * 300) - .4, 0, 1); h_ -= G_ * ga * .7 * edad
    h_ -= np.clip(np.sin(px_ * 2 * np.pi / .0021 + rn_(9) * .9), 0, 1) * lab * .33
    # color vivo: mejillas, nariz y orejas más rojas; mentón más frío; manchas suaves; pecas
    pal = .45 + .55 * (1 - v['race'][2]); red = np.clip(.75 * bl_ + .7 * nz_, 0, 1) * pal; fr *= 1 + red[..., None] * np.array([.045, -.075, -.075]); fr *= 1 + (rn_(20)[..., None] * np.array([.012, .020, .022])) + (rn_(5)[..., None] * np.array([.006, .013, .015]))
    fr *= 1 - .10 * (np.exp(-(((ax_ - .030) / .017) ** 2 + ((zz + .017) / .007) ** 2)) * (.5 + edad))[..., None] * np.array([.7, 1, .85])
    if v['pecas']:
        pk = np.clip(rn_(2.6) - (2.05 if edad < .5 else 2.5), 0, 1) * np.clip(bl_ + nz_ + .35, 0, 1) * v['pecas']; pk = np.clip(pk * 2.2, 0, 1); fr *= 1 - pk[..., None] * np.array([.22, .36, .45])
    # barba y nacimiento del pelo, pelo por pelo (hacia abajo de la cara = +x del dibujo)
    bd_ = np.clip(big(beard), 0, 1) * val; sc_ = np.clip(big(scalp), 0, 1) * val; K4 = 2; dr = Image.new('L', (W_ * K4, H_ * K4), 0); D_ = ImageDraw.Draw(dr); st = v['stub']
    n_ = int(90000 * min(1.6, st + .12)); X_ = rng.integers(0, W_, n_); Y_ = rng.integers(0, H_, n_); ok_ = rng.random(n_) < bd_[Y_, X_] ** 1.3 * (.35 + .65 * min(1, st)); ln = 2.0 + 9 * np.clip(st - .3, 0, 1.6)
    for x_, y_ in zip(X_[ok_], Y_[ok_]): a_ = rng.normal(0, .38) + (y_ - H_ / 2) / H_ * .9; l_ = ln * (.6 + .8 * rng.random()); D_.line([x_ * K4, y_ * K4, (x_ + math.cos(a_) * l_) * K4, (y_ + math.sin(a_) * l_) * K4], fill=int(120 + 135 * rng.random()), width=2 if st > .3 else 1)
    n_ = 60000; X_ = rng.integers(0, W_, n_); Y_ = rng.integers(0, H_, n_); ok_ = rng.random(n_) < sc_[Y_, X_]; lh = 5 if v['hair'] is None else 15
    for x_, y_ in zip(X_[ok_], Y_[ok_]): a_ = math.pi + rng.normal(0, .3); l_ = lh * (.6 + .8 * rng.random()); D_.line([x_ * K4, y_ * K4, (x_ + math.cos(a_) * l_) * K4, (y_ + math.sin(a_) * l_) * K4], fill=int(110 + 145 * rng.random()), width=2)
    pl = np.asarray(dr.resize((W_, H_), Image.LANCZOS)).astype('f4') / 255; sb = np.clip(blurf(pl, 3.5), 0, 1); fr *= (1 - .30 * sb * min(1, st + .2))[..., None]; som = np.clip(sc_ * (.62 if v['hair'] is None else .5) + bd_ * min(.55, .22 * st), 0, .8); fr = fr * (1 - som[..., None]) + hc * .9 * som[..., None]
    vet = (.75 + .5 * rng.random((H_, W_)))[..., None]; k_ = np.clip(pl * 1.05, 0, .92)[..., None]; fr = fr * (1 - k_) + np.minimum(255, hc * vet) * k_; h_ += pl * .5 + sb * .25 * min(1.5, st)
    al_ = np.clip(192 + 52 * np.clip(h_, -1.2, 1.2), 128, 255); out_ = np.dstack([np.clip(fr, 0, 255), al_]).astype('u1'); Image.fromarray(out_, 'RGBA').save(f'{WORK}/head_{vi}_f.png')
    # el atlas toma el mismo tono para que no haya costura
    lo_ = Image.fromarray(out_[..., :3]).resize((X1 - X0, Y1 - Y0), Image.LANCZOS); mk = np.zeros((Y1 - Y0, X1 - X0), 'f4'); yy, xx = np.mgrid[0:Y1 - Y0, 0:X1 - X0]; bo = np.minimum(np.minimum(xx, X1 - X0 - 1 - xx), np.minimum(yy, Y1 - Y0 - 1 - yy)); mk = np.clip(bo / 60, 0, 1) * 255; at.paste(lo_.convert('RGBA'), (X0, Y0), Image.fromarray(mk.astype('u1'))); at.save(f'{WORK}/head_{vi}.png')
    np.savez(f'{WORK}/head_{vi}.npz', co=B, kind=kind, names=names, src=sk, polys=np.array([i for p in polys for i in p]), plen=np.array([len(p) for p in polys]), uv=np.concatenate(uvs), **{'m_' + g: d for g, d in morph.items()})
    for _, o, _ in obs: bpy.data.objects.remove(o)
    # ---- comprobación
    setverts(base.data, co0); base.hide_render = True
    im = bpy.data.images.load(f'{WORK}/head_{vi}.png'); mt = bpy.data.materials.new('h'); mt.use_nodes = True; nt = mt.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = im; nt.links.new(tx.outputs[0], bs.inputs['Base Color']); nt.links.new(tx.outputs[1], bs.inputs['Alpha']); bs.inputs['Roughness'].default_value = .5; bs.inputs['Subsurface Weight'].default_value = .1; bs.inputs['Subsurface Scale'].default_value = .01
    fl = []
    for gi, (g, w) in enumerate((('sonrisa', 0), ('sonrisa', 1))):
        me = bpy.data.meshes.new('t'); me.from_pydata(B + morph[g] * w, [], polys); me.uv_layers.new().data.foreach_set('uv', np.concatenate(uvs).ravel()); me.materials.append(mt); me.shade_smooth(); o = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(o)
        for an, cam in (('f', (.12, -.95, 1.66)), ('s', (-.6, -.65, 1.7))) if gi == 0 else (('f', (.12, -.95, 1.66)),):
            f = f'{WORK}/hc_{vi}_{gi}{an}.png'; shot(f, cam, (0, -.03, 1.63), 420, 520, 85, 16); fl.append(f)
        bpy.data.objects.remove(o)
    os.system(f'python3 {MH}/mont.py {WORK}/hc_{vi}.png ' + ' '.join(fl))
