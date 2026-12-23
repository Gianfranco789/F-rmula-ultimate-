# Personas (2/3, tercera parte): monta el cuerpo (buzo, guantes, botas, cuello), casco, visera, balaclava, HANS, gorra y las
# cabezas sobre un solo esqueleto; pinta la máscara de equipo (R=color 1, G=color 2, B=tinta; negro = tela oscura) y hornea
# normales y oclusión. → work/people.blend, work/people_{mask,n,orm}.png
import sys, os, time; sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people_lib import *
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFont, ImageFilter
SZ = 2048; NOBAKE = 'sinhornear' in sys.argv
sm = lambda a, b, t: (lambda q: q * q * (3 - 2 * q))(np.clip((t - a) / (b - a), 0, 1))
reset(); H, T = services()
from bl_ext.user_default.mpfb.services.clothesservice import ClothesService as C
from bl_ext.user_default.mpfb.entities.clothes.mhclo import Mhclo
base = human(); rig = H.add_builtin_rig(base, 'game_engine'); me = base.data; co0 = verts(me); isb = group_w(base, 'body') > 0
f = ASSETS + '/clothes/shoes05/shoes05.mhclo'; shoe = H.add_mhclo_asset(f, base, subdiv_levels=0, material_type='NONE', set_up_rigging=False); shoe.parent = None
LIFT = -verts(shoe.data)[:, 2].min(); print('[suelo] sube', LIFT)
bones = [x.name for x in rig.data.bones if x.name != 'Root']; gi = {g.index: g.name for g in base.vertex_groups}
W = np.zeros((len(co0), len(bones)), 'f4'); bix = {n: i for i, n in enumerate(bones)}
for v in me.vertices:
    for g in v.groups:
        n = gi[g.group]
        if n in bix: W[v.index, bix[n]] = g.weight
W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
bi = np.nonzero(isb)[0]; bco = co0[bi]; bW = W[bi]
ul = me.uv_layers.active.data; UVB = np.empty(len(ul) * 2, 'f4'); ul.foreach_get('uv', UVB); UVB = UVB.reshape(-1, 2)
polys = [(list(p.vertices), list(p.loop_indices)) for p in me.polygons]
from scipy.spatial import cKDTree
near = cKDTree(bco)
def wnear(P, k=4, only=None):
    t, w = (near, bW) if only is None else (cKDTree(bco[only]), bW[only]); d, i = t.query(P, k=k); q = 1 / (d + .002) ** 2; q /= q.sum(1, keepdims=True); return (w[i] * q[..., None]).sum(1)
def wbone(n, name): a = np.zeros((n, len(bones)), 'f4'); a[:, bix[name]] = 1; return a
OBJ = {}
def make(name, V, F, UV, w, uvloops=None):
    m = bpy.data.meshes.new(name); m.from_pydata(np.asarray(V, float).tolist(), [], [list(map(int, q)) for q in F]); l = m.uv_layers.new(name='UVMap')
    if uvloops is None: uvloops = np.asarray(UV)[np.concatenate([np.asarray(q) for q in F]).astype(int)]
    l.data.foreach_set('uv', np.asarray(uvloops, 'f4').ravel()); m.shade_smooth(); o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o)
    k = np.argsort(-w, 1)[:, :4]
    for b in np.unique(k): o.vertex_groups.new(name=bones[b])
    for i in range(len(V)):
        s = w[i, k[i]].sum()
        for b in k[i]:
            if w[i, b] > .004: o.vertex_groups[bones[b]].add([i], float(w[i, b] / s), 'REPLACE')
    OBJ[name] = o; return o
def sub(mask):   # parte del cuerpo con el UV original
    n = -np.ones(len(co0), int); n[mask] = np.arange(mask.sum()); F, L = [], []
    for vs, ls in polys:
        if all(mask[i] for i in vs): F.append([n[i] for i in vs]); L += ls
    return np.nonzero(mask)[0], F, UVB[L]
slot = lambda uv, a, b, c, d: np.stack([a + np.asarray(uv)[:, 0] * (c - a), b + np.asarray(uv)[:, 1] * (d - b)], 1)
# ---- buzo
D = np.load(WORK + '/suit.npz'); ids = bi[D['idx']]; mask = np.zeros(len(co0), bool); mask[ids] = True
si, SF, SL = sub(mask); assert (si == ids).all()
E = np.unique(np.sort(np.concatenate([[(q[k], q[(k + 1) % len(q)]) for k in range(len(q))] for q in SF]), 1), axis=0); low = smooth(D['low'], E, np.ones(len(ids)) * .8, 2)
sW = bW[D['idx']].copy()
for k in range(sW.shape[1]):   # pesos más repartidos: la tela dobla sin quebrarse
    if sW[:, k].max() > 0: sW[:, k] = smooth(np.repeat(sW[:, k:k + 1], 3, 1).astype('f8'), E, np.ones(len(ids)), 3)[:, 0]
make('traje', low, SF, None, sW, SL); bs_ = D['base'].copy(); PB = OBJ['traje'].data.attributes.new('pb', 'FLOAT_VECTOR', 'POINT'); PB.data.foreach_set('vector', (bs_ + [0, 0, LIFT]).astype('f4').ravel())
# ---- guantes con dedos y puño por encima de la manga
Wr = np.array([.493, -.207, 1.082]); Ae = np.array([.36, -.019, 1.208]); L = np.linalg.norm(Wr - Ae); dr = (Wr - Ae) / L
q = co0.copy(); q[:, 0] = np.abs(q[:, 0]); arm = (q - Ae) @ dr / L; hm = isb & (arm > .80) & (q[:, 0] > .36) & (q[:, 2] < 1.2)
ix, GF, GL = sub(hm); g = co0[ix]; ge = np.unique(np.sort(np.concatenate([[(q[k], q[(k + 1) % len(q)]) for k in range(len(q))] for q in GF]), 1), axis=0); g = smooth(g, ge, np.ones(len(g)), 2, .45)
t = bpy.data.meshes.new('t'); t.from_pydata(g.tolist(), [], [list(map(int, x)) for x in GF]); t.update(); a = arm[ix]; off = .0017 + .0150 * (1 - sm(.93, 1.08, a)) + .003 * (1 - sm(.80, .84, a)); g = g + normals(t) * off[:, None]
make('guantes', g, GF, None, bW[np.searchsorted(bi, ix)], GL)
# ---- botas (zapatilla CC0 deformada a bota de competición: caña lisa)
sv = verts(shoe.data); se = edges(shoe.data); ank = sm(.05, .10, sv[:, 2] + LIFT); sv = smooth(sv, se, ank, 6); sl = np.empty(len(shoe.data.loops) * 2, 'f4'); shoe.data.uv_layers.active.data.foreach_get('uv', sl)
make('botas', sv, [list(p.vertices) for p in shoe.data.polygons], None, wnear(sv), slot(sl.reshape(-1, 2), .665, .28, .90, .52)); bpy.data.objects.remove(shoe)
# ---- cuello alzado
bvh = BVHTree.FromPolygons(co0.tolist(), [vs for vs, _ in polys if isb[vs[0]]])
def ringr(az, z, ax=(0, -.022)):   # radio del cuello en esa dirección
    d = Vector((math.sin(az), -math.cos(az), 0)); h = bvh.ray_cast(Vector((ax[0], ax[1], z)) + d * .16, -d, .16); return (h[0].xy - Vector(ax)).length if h[0] else .06
n, V, UV, F = 40, [], [], []
prof = [(-.022, .005), (-.008, .0085), (.006, .0085), (.020, .009), (.029, .010), (.0315, .008), (.029, .0055), (.008, .0045)]
for i in range(n + 1):
    az = i / n * 2 * math.pi; cz = 1.474 + .50 * (-.022 - math.cos(az) * .062 + .02)
    for j, (h, o) in enumerate(prof): r = ringr(az, cz + h) + o + [.020, .008, 0, 0, 0, 0, 0, 0][j] * math.sin(az) ** 2; r = max(r, .056 + o); V.append((math.sin(az) * r, -.022 - math.cos(az) * r, cz + h + .004 * (math.cos(az) < -.2))); UV.append((i / n, j / (len(prof) - 1)))
m = len(prof); V = np.array(V).reshape(n + 1, m, 3)
for _ in range(3): V[:-1] = V[:-1] * .5 + .25 * (np.roll(V[:-1], 1, 0) + np.roll(V[:-1], -1, 0)); V[-1] = V[0]
F = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(n) for j in range(m - 1)]; V = V.reshape(-1, 3)
make('cuello', V, F, slot(UV, .912, .41, .995, .52), wnear(V))
# ---- casco integral: superficie radial con hueco real de visor
HC = np.array([0, -.062, 1.655])
def fh(P):
    e = lambda c, r: (np.sqrt((((P - c) / r) ** 2).sum(-1)) - 1) * min(r)
    smin = lambda a, b, k: (lambda h: np.minimum(a, b) - h * h * k / 4)(np.maximum(k - np.abs(a - b), 0) / k)
    d = smin(e(np.array([0, -.060, 1.668]), np.array([.125, .145, .122])), e(np.array([0, -.134, 1.586]), np.array([.080, .082, .054])), .085); return smin(d, e(np.array([0, .035, 1.622]), np.array([.092, .075, .075])), .07)
def radial(D, off=0):
    lo, hi_ = np.zeros(len(D)), np.full(len(D), .3)
    for _ in range(26): m_ = (lo + hi_) / 2; ins = fh(HC + D * m_[:, None]) < 0; lo = np.where(ins, m_, lo); hi_ = np.where(ins, hi_, m_)
    return HC + D * (lo + off)[:, None]
dirs = lambda az, el: np.stack([np.sin(az) * np.cos(el), -np.cos(az) * np.cos(el), np.sin(el)], -1)
R = math.radians; HF, E0, E1 = 66, R(-18), R(11)
azs = np.concatenate([np.linspace(-180, -HF, 13)[:-1], np.linspace(-HF, HF, 21), np.linspace(HF, 180, 13)[1:]]) * math.pi / 180
def elmin(az): lo, h = R(-88), R(-15); zc = 1.538 + .022 * (1 - math.cos(az)) / 2 - .008 * math.sin(az) ** 2; return next((e for e in np.linspace(lo, h, 90) if radial(dirs(np.array([az]), np.array([e])))[0, 2] > zc), h)
em = np.array([elmin(a) for a in azs]); em[-1] = em[0]; em = np.convolve(np.r_[em[-3:-1], em, em[1:3]], [.1, .2, .4, .2, .1], 'valid')
els = lambda k: np.concatenate([np.linspace(em[k], E0, 7)[:-1], np.linspace(E0, E1, 6), np.linspace(E1, R(90), 11)[1:]]); EL = np.array([els(k) for k in range(len(azs))]); n, m = EL.shape
V = radial(dirs(np.repeat(azs, m), EL.ravel())); UV = np.stack([np.repeat(azs, m) / (2 * math.pi) + .5, (EL.ravel() + R(75)) / R(165)], 1)
port = lambda i, j: abs((azs[i] + azs[i + 1]) / 2) < R(HF) and 6 <= j < 11
F = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(n - 1) for j in range(m - 1) if not port(i, j)]
hs = (.665, .535, .995, .775); o = make('casco', V, F, slot(UV, *hs), wbone(len(V), 'head'))
bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
if sum(f.normal.dot(f.calc_center_median() - Vector(HC)) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
bm.to_mesh(o.data); bm.free(); o.data.materials.append(bpy.data.materials.new('a')); o.data.materials.append(bpy.data.materials.new('b'))
s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .021; s.offset = -1; s.material_offset = 1; s.material_offset_rim = 1; apply_all(o)
BLACK = (.945, .345); l = o.data.uv_layers.active.data
for p in o.data.polygons:
    if p.material_index == 1:
        for k in p.loop_indices: l[k].uv = BLACK
o.data.materials.clear()
def grid(name, AZ, EL_, off, w, uvs, th=0, bone='head'):
    a, e = np.meshgrid(AZ, EL_, indexing='ij'); V = radial(dirs(a.ravel(), e.ravel()), off if np.isscalar(off) else off.ravel()); n, m = a.shape; F = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(n - 1) for j in range(m - 1)]
    u = np.stack(np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, m), indexing='ij'), -1).reshape(-1, 2); return V, F, slot(u, *uvs)
V, F, UV = grid('visera', np.linspace(-R(72), R(72), 25), np.linspace(R(-21), R(14), 8), .0032, None, (0, 0, 1, 1)); o = make('visera', V, F, UV, wbone(len(V), 'head'))
s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .0025; s.offset = -1; apply_all(o)
# alerón trasero y anclajes de la visera
P = []
for sx in (-1, 1): P.append((Matrix.Translation(Vector(radial(dirs(np.array([sx * R(74)]), np.array([R(-3)])), .003)[0])) @ Matrix.Rotation(sx * R(74), 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'), .013, .004))
bm = bmesh.new()
for M, r, h in P: bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=r, radius2=r * .75, depth=h * 2, matrix=M)
mm = bpy.data.meshes.new('x'); bm.to_mesh(mm); bm.free(); make('casco_x', verts(mm), [list(p.vertices) for p in mm.polygons], np.tile(BLACK, (len(mm.vertices), 1)), wbone(len(mm.vertices), 'head'))
u = np.linspace(-1, 1, 13); top = [];
for t_, zz, yy in ((0, 1.752, .025), (.5, 1.750, .062), (1, 1.757, .098), (1, 1.750, .099), (.4, 1.738, .062), (0, 1.735, .03)):
    top.append(np.stack([u * (.062 - .012 * t_), yy - .03 * u ** 2, zz - .012 * u ** 2], 1))
V = np.concatenate(top); m = 13; F = [(j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i) for j in range(5) for i in range(m - 1)] + [tuple(j * m for j in range(5, -1, -1)), tuple(j * m + m - 1 for j in range(6))]
make('casco_y', V, F, slot(np.tile([.5, .97], (len(V), 1)), *hs), wbone(len(V), 'head'))
# ---- balaclava (sólo se ve por el visor y al quitarse el casco)
c = co0.copy(); hood = isb & (c[:, 2] + .25 * (c[:, 1] + .02) > 1.465) & (np.abs(c[:, 0]) < .10) & ~((UVB[[ls[0] for _, ls in polys]][:, 1] < 0).any()); ix, F, _ = sub(hood)
uvc = {}
for vs, ls in polys:
    for i, l_ in zip(vs, ls): uvc[i] = UVB[l_]
inner = np.array([uvc[i][0] > .74 and uvc[i][1] < .144 for i in ix]); P = co0[ix]; e = np.unique(np.sort(np.concatenate([[(q[k], q[(k + 1) % len(q)]) for k in range(len(q))] for q in F]), 1), axis=0)
P = smooth(P, e, np.ones(len(P)), 14); D_ = P - np.array([0, -.06, 1.62]); D_ /= np.linalg.norm(D_, axis=1, keepdims=True)
# envoltura convexa suave: radio exterior por dirección (sin orejas ni boca)
u_, v_ = np.meshgrid(np.linspace(-math.pi, math.pi, 41), np.linspace(R(-52), R(90), 22), indexing='ij'); dd = dirs(u_.ravel(), v_.ravel()); cen = Vector((0, -.06, 1.625)); rr = []
heads = [np.load(f'{WORK}/head_{i}.npz', allow_pickle=True) for i in range(4)]; bh = []
for h in heads: s_ = h['kind'] == 0; fs = np.split(h['polys'], np.cumsum(h['plen'])[:-1]); bh.append(BVHTree.FromPolygons(h['co'].tolist(), [f_.tolist() for f_ in fs if s_[f_[0]]]))
for d in dd:
    hits = [b.ray_cast(cen + Vector(d) * .25, -Vector(d), .25)[0] for b in bh]; rr.append(max([(h - cen).length for h in hits if h] or [.06]))
rr = np.array(rr).reshape(u_.shape); ar = (np.abs(np.abs(u_) - R(82)) < R(26)) & (np.abs(v_ + R(2)) < R(32))
for _ in range(40): a_ = rr.copy(); a_[1:-1, 1:-1] = (rr[2:, 1:-1] + rr[:-2, 1:-1] + rr[1:-1, 2:] + rr[1:-1, :-2]) / 4; rr = np.where(ar, a_, rr)
for _ in range(2): a_ = rr.copy(); a_[1:-1, 1:-1] = (rr[2:, 1:-1] + rr[:-2, 1:-1] + rr[1:-1, 2:] + rr[1:-1, :-2]) / 4; rr = np.maximum(a_, rr - .001)
V = np.array(cen) + dd * (rr.ravel() + .006)[:, None]; n, m = u_.shape; V.reshape(n, m, 3)[-1] = V.reshape(n, m, 3)[0]
ey = lambda i, j: (abs(u_[i, j] + R(4.5)) < R(48)) and R(-14) < v_[i, j] + R(3.4) < R(19)
F = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(n - 1) for j in range(m - 1) if not ey(i, j)]
hb_ = len(V); nn = 24; T_ = []
for i in range(nn + 1):
    az = i / nn * 2 * math.pi
    for t_ in np.linspace(0, 1, 5): zz = 1.468 + .5 * (-math.cos(az) * .06) + t_ * (.080 + .02 * (1 + math.cos(az)) / 2 * 2); r = max(ringr(az, min(zz, 1.555)), .056) + .0055; T_.append((math.sin(az) * r, -.022 - math.cos(az) * r - .012 * t_ * (math.cos(az) > 0) * math.cos(az), zz))
T_ = np.array(T_).reshape(nn + 1, 5, 3)
for _ in range(2): T_[:-1] = T_[:-1] * .5 + .25 * (np.roll(T_[:-1], 1, 0) + np.roll(T_[:-1], -1, 0)); T_[-1] = T_[0]
u_ = np.concatenate([u_.ravel(), np.repeat(np.linspace(-3, 3, nn + 1), 5)]); v_ = np.concatenate([v_.ravel(), np.tile(np.linspace(-1, -.8, 5), nn + 1)])
V = np.vstack([V, T_.reshape(-1, 3)]); F += [(hb_ + i * 5 + j, hb_ + (i + 1) * 5 + j, hb_ + (i + 1) * 5 + j + 1, hb_ + i * 5 + j + 1) for i in range(nn) for j in range(4)]
o = make('balaclava', V, F, slot(np.stack([u_.ravel() / 6.2832 + .5, (v_.ravel() + 1) / 2.6], 1), .785, .02, .995, .26), np.where((V[:, 2] > 1.56)[:, None], wbone(len(V), 'head'), wnear(V)))
# ---- HANS
pth = np.array([(.078, -.128, 1.385), (.086, -.104, 1.420), (.096, -.058, 1.456), (.100, -.005, 1.488), (.088, .048, 1.512), (.055, .078, 1.540), (0, .090, 1.552)]); pth = np.concatenate([pth, pth[-2::-1] * [-1, 1, 1]])
from scipy.interpolate import CubicSpline
cs = CubicSpline(np.linspace(0, 1, len(pth)), pth); tt = np.linspace(0, 1, 37); C_ = cs(tt); Tn = cs(tt, 1); Tn /= np.linalg.norm(Tn, axis=1, keepdims=True); out = C_ - np.array([0, -.03, 1.40]); out[:, 2] *= .6
ew = sm(.26, .44, np.abs(tt - .5))[:, None]; out = out / np.linalg.norm(out, axis=1, keepdims=True) * (1 - ew) + ew * np.stack([np.sign(C_[:, 0]) * .15, np.full(len(tt), -.78), np.full(len(tt), .6)], 1); nrm = out - (out * Tn).sum(1, keepdims=True) * Tn; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True); bn = np.cross(Tn, nrm); V, UV = [], []
for (a_, b_) in ((-.024, -.003), (-.022, .004), (0, .0065), (.022, .004), (.024, -.003), (0, -.004)): V.append(C_ + bn * a_ + nrm * (b_ + .010))
m = 6; V = np.stack(V, 1).reshape(-1, 3); F = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(36) for j in range(m)] + [tuple(range(m - 1, -1, -1)), tuple(36 * m + j for j in range(m))]
make('hans', V, F, slot(np.tile([.5, .5], (len(V), 1)), .915, .30, .99, .335), wbone(len(V), 'spine_03'))
# ---- gorra de equipo
u_, v_ = np.meshgrid(np.linspace(-math.pi, math.pi, 37), np.linspace(R(14), R(90), 10), indexing='ij'); dd = dirs(u_.ravel(), v_.ravel()); rr = np.array([max([(h - cen).length for h in [b.ray_cast(cen + Vector(d) * .25, -Vector(d), .25)[0] for b in bh] if h] or [.1]) for d in dd]).reshape(u_.shape)
for _ in range(6): a_ = rr.copy(); a_[1:-1, 1:-1] = (rr[2:, 1:-1] + rr[:-2, 1:-1] + rr[1:-1, 2:] + rr[1:-1, :-2]) / 4; rr = np.maximum(a_, rr)
V = np.array(cen) + dd * (rr.ravel() + .0135 + .002 * np.sin(v_.ravel()))[:, None]; n, m = u_.shape; F = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(n - 1) for j in range(m - 1)]
UV = np.stack([.5 + dd[:, 0] * .5 * (1.2 - v_.ravel() / 2.2), .60 - dd[:, 1] * .38 * (1.2 - v_.ravel() / 2.2)], 1)
nb = len(V); bz = np.linspace(-R(58), R(58), 15); B0 = V.reshape(n, m, 3)
for k in range(5):   # visera curva
    for a_ in bz:
        i_ = (a_ + math.pi) / (2 * math.pi) * (n - 1); i0 = int(i_); p0 = B0[i0, 0] * (1 - (i_ - i0)) + B0[min(i0 + 1, n - 1), 0] * (i_ - i0); t_ = [0, .5, 1, 1, 0][k]; r_ = .084 * t_ * math.cos(a_ / R(58) * math.pi / 2) ** .55
        V = np.vstack([V, p0 + np.array([math.sin(a_) * r_ * .45, -r_, -.10 * r_ - .55 * (p0[0] + math.sin(a_) * r_ * .45) ** 2 / .1 * t_ * .25 - (.003 if k > 2 else 0)])]); UV = np.vstack([UV, [.5 + a_ / R(58) * .42, .13 - t_ * .12]])
F += [(nb + k * 15 + i, nb + k * 15 + i + 1, nb + (k + 1) * 15 + i + 1, nb + (k + 1) * 15 + i) for k in range(4) for i in range(14)]
make('gorra', V, F, slot(UV, .775, .80, .995, .995), wbone(len(V), 'head'))
# ---- auriculares de comunicación (mecánicos)
BLK = (.945, .345); CLR = (.955, .505)   # texel negro / color 2 (cuello)
bm = bmesh.new()
for sx in (-1, 1):
    bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=.034, radius2=.030, depth=.030, matrix=Matrix.Translation((sx * .099, -.046, 1.632)) @ Matrix.Rotation(sx * math.pi / 2, 4, 'Y'))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=.024, radius2=.020, depth=.008, matrix=Matrix.Translation((sx * .117, -.046, 1.632)) @ Matrix.Rotation(sx * math.pi / 2, 4, 'Y'))
mm = bpy.data.meshes.new('x'); bm.to_mesh(mm); bm.free(); V = verts(mm).tolist(); F = [list(p.vertices) for p in mm.polygons]; b0 = len(V); nn = 17
for i in range(nn):
    a = math.pi * i / (nn - 1); cx, cz = math.cos(a) * .104, 1.640 + math.sin(a) * .142
    for dx, dr in ((-.012, 0), (.012, 0), (.012, .007), (-.012, .007)): V.append((cx + math.cos(a) * dr, -.046 + dx, cz + math.sin(a) * dr))
F += [(b0 + i * 4 + j, b0 + i * 4 + (j + 1) % 4, b0 + (i + 1) * 4 + (j + 1) % 4, b0 + (i + 1) * 4 + j) for i in range(nn - 1) for j in range(4)]; b1 = len(V)
for i in range(7):   # micrófono
    t_ = i / 6; p = np.array([.108 - .062 * t_ ** 2, -.060 - .125 * t_, 1.612 - .040 * t_]); [V.append(tuple(p + np.array(d) * .0035)) for d in ((1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1))]
F += [(b1 + i * 4 + j, b1 + i * 4 + (j + 1) % 4, b1 + (i + 1) * 4 + (j + 1) % 4, b1 + (i + 1) * 4 + j) for i in range(6) for j in range(4)]
make('auricular', V, F, np.tile(BLK, (len(V), 1)), wbone(len(V), 'head'))
# ---- cabezas con gestos; ojos con hueso propio
eb = rig.data; active(rig); bpy.ops.object.mode_set(mode='EDIT'); hb = eb.edit_bones['head']
for sd, sx in (('l', 1), ('r', -1)):
    c_ = np.mean([h['co'][h['kind'] == 1][(h['co'][h['kind'] == 1][:, 0] * sx) > 0].mean(0) for h in heads], 0); b = eb.edit_bones.new('eye_' + sd); b.head = c_; b.tail = c_ + np.array([0, -.02, 0]); b.parent = hb
b = eb.edit_bones.new('casco'); b.head = hb.head; b.tail = hb.tail; b.roll = hb.roll; b.parent = hb
b = eb.edit_bones.new('objeto'); b.head = (0, -.30, 1.20); b.tail = (0, -.30, 1.30); b.parent = eb.edit_bones['spine_03']
for n_ in list(eb.edit_bones):   # orientación neutra y raíz fuera
    if n_.name == 'Root': eb.edit_bones.remove(n_)
for b in eb.edit_bones: b.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT'); bones += ['eye_l', 'eye_r']; bix = {n: i for i, n in enumerate(bones)}; bW = np.pad(bW, ((0, 0), (0, 2)))
for hi_, h in enumerate(heads):
    k = h['kind']; nm = list(h['names']); co = h['co']; fs = np.split(h['polys'], np.cumsum(h['plen'])[:-1]); us = np.split(h['uv'], np.cumsum(h['plen'])[:-1]); w = np.zeros((len(co), len(bones)), 'f4'); w[:, bix['head']] = 1
    sk = k == 0; ws = bW[np.searchsorted(bi, h['src'])]; hw = sm(1.565, 1.60, co[sk][:, 2]); w[sk] = ws * (1 - hw[:, None]) + w[sk] * hw[:, None]
    # dientes: a un sexto de triángulos, con los gestos tomados del vértice original más cercano
    ti = nm.index('diente'); tf = [i for i in range(len(fs)) if k[fs[i][0]] == ti]; tv = np.nonzero(k == ti)[0]; r0 = tv[0]; o = bpy.data.objects.new('t', bpy.data.meshes.new('t')); bpy.context.collection.objects.link(o); o.data.from_pydata(co[tv].tolist(), [], [(fs[i] - r0).tolist() for i in tf]); o.data.uv_layers.new().data.foreach_set('uv', np.concatenate([us[i] for i in tf]).astype('f4').ravel()); o.modifiers.new('d', 'DECIMATE').ratio = .15; apply_all(o)
    nv = verts(o.data); near_ = tv[cKDTree(co[tv]).query(nv)[1]]; uu = np.empty(len(o.data.loops) * 2, 'f4'); o.data.uv_layers.active.data.foreach_get('uv', uu); uu = uu.reshape(-1, 2); base_ = len(co)
    kf = [i for i in range(len(fs)) if k[fs[i][0]] != ti]; fs = [fs[i] for i in kf] + [np.array(p.vertices) + base_ for p in o.data.polygons]; us = [us[i] for i in kf] + [uu[list(p.loop_indices)] for p in o.data.polygons]
    h = {a: h[a] for a in h.files}; 
    for g_ in ('parpadeo', 'sonrisa', 'boca'): h['m_' + g_] = np.vstack([h['m_' + g_], h['m_' + g_][near_]])
    co = np.vstack([co, nv]); k = np.concatenate([k, np.full(len(nv), ti)]); w = np.vstack([w, np.repeat(w[near_[:1]] * 0, len(nv), 0)]); w[-len(nv):, bix['head']] = 1; sk = np.pad(sk, (0, len(nv))); bpy.data.objects.remove(o)
    e_ = k == 1; w[e_] = 0; w[e_ & (co[:, 0] > 0), bix['eye_l']] = 1; w[e_ & (co[:, 0] < 0), bix['eye_r']] = 1
    hp = nm.index('pelo') if 'pelo' in nm else 99
    for name, cond in (('cara', lambda q: q not in (hp,)), ('pelo', lambda q: q == hp)):
        fi = [i for i in range(len(fs)) if cond(k[fs[i][0]])]
        if name == 'cara': fi = [i for i in fi if not (k[fs[i][0]] == 0 and (lambda c: c[2] - .5 * (c[1] + .02) < 1.466 + 1.1 * max(0, abs(c[0]) - .066))(co[fs[i]].mean(0)))]   # piel que quedaría bajo la tela del hombro
        if not fi: continue
        used = np.unique(np.concatenate([fs[i] for i in fi])); r_ = -np.ones(len(co), int); r_[used] = np.arange(len(used)); o = make(f'{name}_{hi_}', co[used], [r_[fs[i]] for i in fi], None, w[used], np.concatenate([us[i] for i in fi])); o['src'] = 1
        if name == 'cara':
            vg = o.vertex_groups.new(name='dientes'); ti = np.nonzero(k[used] == nm.index('diente'))[0].tolist(); vg.add(ti, 1, 'REPLACE'); np.save(f'{WORK}/cara_{hi_}_kind.npy', k[used])
            o.shape_key_add(name='Basis')
            for g_ in ('parpadeo', 'sonrisa', 'boca'):
                s_ = o.shape_key_add(name=g_, from_mix=False); s_.value = 0; s_.data.foreach_set('co', (co[used] + h['m_' + g_][used]).astype('f4').ravel())
# ---- unir y levantar al suelo
def joinobj(name, L):
    bpy.ops.object.select_all(action='DESELECT')
    for x in L: OBJ[x].select_set(True)
    bpy.context.view_layer.objects.active = OBJ[L[0]]; bpy.ops.object.join(); o = OBJ[L[0]]; o.name = name; o.data.name = name
    for x in L[1:]: OBJ.pop(x)
    OBJ[name] = OBJ.pop(L[0]) if name != L[0] else o; return o
for x in ('guantes', 'botas', 'cuello'): a = OBJ[x].data.attributes.new('pb', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', (verts(OBJ[x].data) + [0, 0, LIFT]).astype('f4').ravel())
for i, x in enumerate(('traje', 'guantes', 'botas', 'cuello', 'casco', 'casco_x', 'casco_y', 'visera', 'balaclava', 'hans', 'gorra', 'auricular')):
    a = OBJ[x].data.attributes.new('reg', 'FLOAT', 'POINT'); a.data.foreach_set('value', np.full(len(OBJ[x].data.vertices), i, 'f4'))
hime = bpy.data.meshes.new('hi'); hime.from_pydata(D['hi'].tolist(), [], D['hif'].tolist()); hime.shade_smooth(); s0 = bpy.data.objects.new('hi0', hime); bpy.context.collection.objects.link(s0); mod = s0.modifiers.new('s', 'SUBSURF'); mod.levels = 1; apply_all(s0)
h1 = dup(OBJ['guantes'], 'hi1'); h2 = dup(OBJ['botas'], 'hi2'); h3 = dup(OBJ['cuello'], 'hi3')
for o in (h1, h2, h3): mod = o.modifiers.new('s', 'SUBSURF'); mod.levels = 1; apply_all(o)
joinobj('traje', ['traje', 'guantes', 'botas', 'cuello']); joinobj('casco', ['casco', 'casco_x', 'casco_y'])
for x in ('casco', 'visera'): OBJ[x].vertex_groups['head'].name = 'casco'
for o in list(OBJ.values()) + [s0, h1, h2, h3]:
    if o.data.shape_keys:
        for s_ in o.data.shape_keys.key_blocks: a = np.empty(len(s_.data) * 3, 'f4'); s_.data.foreach_get('co', a); a[2::3] += LIFT; s_.data.foreach_set('co', a)
    setverts(o.data, verts(o.data) + [0, 0, LIFT])
rig.location.z += LIFT; active(rig); bpy.ops.object.transform_apply(location=True)
bpy.data.objects.remove(base)
# ---- mapa de posición por texel
def raster(objs, S):
    pos = np.zeros((S, S, 3), 'f4'); rg = np.full((S, S), -1, 'f4'); nr = np.zeros((S, S, 3), 'f4'); wa = np.zeros((S, S, 2), 'f4')
    for o in objs:
        m = o.data; m.calc_loop_triangles(); co = verts(m); no = normals(m);
        if 'pb' in m.attributes: q = np.empty(len(co) * 3, 'f4'); m.attributes['pb'].data.foreach_get('vector', q); co = q.reshape(-1, 3).astype('f8')
        r = np.empty(len(co), 'f4'); m.attributes['reg'].data.foreach_get('value', r); armw = sum(group_w(o, b + s) for b in ('upperarm', 'lowerarm', 'hand') for s in ('_l', '_r')); legw = sum(group_w(o, b + s) for b in ('thigh', 'calf') for s in ('_l', '_r'))
        uv = np.empty(len(m.loops) * 2, 'f4'); m.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * S; uv[:, 1] = S - uv[:, 1]
        for t in m.loop_triangles:
            q = uv[list(t.loops)]; vi = list(t.vertices); lo = np.floor(q.min(0) - 2).astype(int).clip(0); hi_ = np.ceil(q.max(0) + 2).astype(int).clip(0, S - 1); D_ = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
            if abs(D_) < 1e-6: continue
            X, Y = np.meshgrid(np.arange(lo[0], hi_[0] + 1) + .5, np.arange(lo[1], hi_[1] + 1) + .5); a = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / D_; b = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / D_; c = 1 - a - b
            e_ = 1.6 / max(math.sqrt(abs(D_)), 1.2); M = (a > -e_) & (b > -e_) & (c > -e_); ins = (a >= -.001) & (b >= -.001) & (c >= -.001); yy, xx = Y[M].astype(int), X[M].astype(int); keep_ = ins[M] | (rg[yy, xx] < 0); yy, xx = yy[keep_], xx[keep_]; A = np.stack([a[M], b[M], c[M]], 1)[keep_]
            pos[yy, xx] = A @ co[vi]; nr[yy, xx] = A @ no[vi]; rg[yy, xx] = r[vi[0]]; wa[yy, xx] = A @ np.stack([armw[vi], legw[vi]], 1)
    return pos, rg, nr, wa
t0 = time.time(); pos, rg, nr, wa = raster([OBJ[x] for x in ('traje', 'casco', 'balaclava', 'hans', 'gorra')], SZ); print('[mapa]', time.time() - t0)
np.savez(WORK + '/maps.npz', pos=pos, rg=rg.astype('i1'), nr=nr, wa=wa)
if not NOBAKE:
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; low = OBJ['traje']; mt = bpy.data.materials.new('bake'); mt.use_nodes = True; tn = mt.node_tree.nodes.new('ShaderNodeTexImage'); mt.node_tree.nodes.active = tn; low.data.materials.clear(); low.data.materials.append(mt)
    for o in bpy.data.objects: o.hide_render = o not in (low, s0, h1, h2, h3)
    for kind, S, smp in (('NORMAL', SZ, 1), ('AO', 1024, 40)):
        im = bpy.data.images.new(kind, S, S, alpha=False, float_buffer=False, is_data=True); im.generated_color = (.5, .5, 1, 1) if kind == 'NORMAL' else (1, 1, 1, 1); tn.image = im; sc.cycles.samples = smp
        bpy.ops.object.select_all(action='DESELECT')
        for o in (s0, h1, h2, h3): o.select_set(True)
        low.select_set(True); bpy.context.view_layer.objects.active = low
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=.009, max_ray_distance=.05, margin=8, margin_type='EXTEND', use_clear=False); im.filepath_raw = f'{WORK}/bake_{kind}.png'; im.file_format = 'PNG'; im.save(); print('[horno]', kind, time.time() - t0)
    low.data.materials.clear()
for o in (s0, h1, h2, h3): bpy.data.objects.remove(o)
for o in OBJ.values():
    o.parent = rig; m = o.modifiers.new('Armature', 'ARMATURE'); m.object = rig; o.hide_render = False
print({k: (len(o.data.vertices), sum(len(p.vertices) - 2 for p in o.data.polygons)) for k, o in OBJ.items()})
bpy.ops.wm.save_as_mainfile(filepath=WORK + '/people.blend')
