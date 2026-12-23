# Personas: pinta por posición 3D la máscara de equipo y compone normales y ORM. Python normal (numpy + pillow + scipy).
# Sin marcas: los patrocinadores reales de cada equipo los estampa el juego (monosReales.js) con la guía people_guia.json que sale de aquí. R=color 1, G=color 2, B=tinta clara/oscura; el resto es tela negra.
import os, sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import map_coordinates, gaussian_filter
MH = os.environ.get('FU_MH', '/tmp/claude-0/s/651015956059/scratchpad/mh'); WORK = MH + '/work'; HERE = os.path.dirname(os.path.abspath(__file__))
FONT = HERE + '/../../optional/offline-fonts/titillium-0'; OUT = HERE + '/../../game/assets/'
D = np.load(WORK + '/maps.npz'); pos, rg, nr, wa = D['pos'], D['rg'], D['nr'], D['wa']; S = pos.shape[0]; LIFT = .0166346
x, y, z = pos[..., 0], pos[..., 1], pos[..., 2] - LIFT; ax = np.abs(x); ok = rg >= 0; arm, leg = wa[..., 0], wa[..., 1]
sm = lambda a, b, t: (lambda q: q * q * (3 - 2 * q))(np.clip((t - a) / (b - a), 0, 1)); AA = .0012
le = lambda d: sm(AA, -AA, d)              # d<0 dentro
band = lambda d, w: le(np.abs(d) - w)
R = np.zeros((S, S, 4), 'f4')              # c1,c2,tinta,(negro implícito)
H = np.zeros((S, S), 'f4'); RG = np.full((S, S), .74, 'f4')
def put(m, k):                              # k: 0 c1, 1 c2, 2 tinta, 3 negro
    for i in range(3): R[..., i] = R[..., i] * (1 - m) + (m if i == k else 0)
def text(t, f=5, w=1024, h=220, box=False):
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im); s = h; F = ImageFont.truetype(FONT + str(f) + '.woff2', s)
    while F.getbbox(t)[2] > w * .97 or (F.getbbox(t)[3] - F.getbbox(t)[1]) > h * .92: s -= 4; F = ImageFont.truetype(FONT + str(f) + '.woff2', s)
    b = F.getbbox(t); d.text(((w - b[2] - b[0]) / 2, (h - b[3] - b[1]) / 2), t, font=F, fill=255); return np.asarray(im).astype('f4') / 255
def decal(t, u, v, W_, H_, mask, k=2, f=5):  # u,v en metros, centrados
    h = int(1024 * H_ / W_); T = text(t, f, 1024, h); q = map_coordinates(T, [(.5 - v / H_) * h, (u / W_ + .5) * 1024], order=1, cval=0, prefilter=False); put(q * mask, k); return q * mask
suit, glove, boot, collar, hel, hx, hy, vis, bal, hans, cap = [(rg == i) for i in range(11)]
tor = suit & (arm < .5); front = tor & (nr[..., 1] < .15); back = tor & (nr[..., 1] >= .15)
W0 = np.array([.493, -.207, 1.082]); A0 = np.array([.194, -.021, 1.399]); E0 = np.array([.36, -.019, 1.208])
P = np.stack([ax, y, z], -1); s1 = np.clip(((P - A0) @ (E0 - A0)) / ((E0 - A0) @ (E0 - A0)), -.4, 1); s2 = ((P - E0) @ (W0 - E0)) / ((W0 - E0) @ (W0 - E0)); s = np.where(s2 > 0, 1 + s2, s1)   # 0 hombro · 1 codo · 2 muñeca
# ---- buzo
put(suit * 1., 0)
yo = z - (1.352 + .30 * np.clip(ax - .02, 0, .3) ** 1.0 * np.where(y > 0, .35, 1) - np.where(y > .02, .02, 0))   # canesú
sh = np.where(arm > .5, s - .42, -yo) ; d = np.where(arm > .5, (s - .50) * .25, -yo); put(suit * le(d), 1); put(suit * band(d - .006, .0055), 2)
side = ax - (.128 + .02 * sm(1.0, 1.3, z)) - np.where(z < .98, .0, 0); fl = tor & (z > .96) & (z < 1.36); lat = np.abs(nr[..., 0]) > .62
flank = le(.80 - np.abs(nr[..., 0]) - .10 * sm(1.0, 1.25, z)) * sm(1.345, 1.33, z) * tor * (z > 1.0); flank = gaussian_filter(flank, 1.2)
put(np.clip(flank, 0, 1) * tor, 3)
# banda lateral de la pierna, se afina hacia el tobillo
hipx = np.interp(z, [.07, .5, .93], [.197, .151, .13]); ly = np.interp(z, [.07, .5, .93], [-.010, -.022, .0]); an = np.arctan2(y - ly, ax - hipx)
L = suit & (z < 1.035); wd = np.interp(z, [.1, .5, .9, 1.03], [.20, .42, .62, .60]); rad = np.hypot(y - ly, ax - hipx); dl = (np.abs(an) - wd) * rad; outer = L & (np.cos(an) > 0)
put(outer * le(dl), 1); put(outer * band(dl - .006, .0045), 2)
kn = le(np.maximum(np.abs(z - .50) - .075, (np.abs(np.abs(an) - math.pi / 2) - .95) * .06)) * (y < ly) * L; put(kn, 3)     # rodillera elástica
lb = le(np.maximum(np.abs(z - 1.095) - .035, ax - .115)) * back; put(lb, 3)
sb = le((np.abs(s - .93) - .14) * .25) * suit * (arm > .5) * sm(.25, .1, -nr[..., 1] * 0 + nr[..., 2] * .5 + .1); put(sb, 3)
put(suit * (arm > .5) * band((s - 1.42) * .25, .022), 1); put(suit * (arm > .5) * band((s - 1.42) * .25 - .027, .004), 2); put(suit * (arm > .5) * band((s - 1.42) * .25 + .027, .004), 2)
belt = band(z - 1.045, .020) * tor; put(belt, 3); put(band(z - 1.045, .013) * le(ax - .020) * front, 2)
zipm = le(ax - .0045) * front * (z > .90) * (z < 1.55); put(zipm * (belt < .5), 3)
put(le((.13 - z)) * 0, 3); put(suit * le(z - .105), 3)
# marcas (coordenadas suavizadas: los pliegues de la cremallera no deben morder las letras)
tm = gaussian_filter(tor.astype('f4'), 9) + 1e-4; x0, z0 = x, z; x = np.where(tor, gaussian_filter(x * tor, 9) / tm, x); z = np.where(tor, gaussian_filter(z * tor, 9) / tm, z)
dec = np.zeros_like(x)
ua = suit & (arm > .5); ctr = A0 + (E0 - A0) * np.clip(s1, 0, 1)[..., None]; q = P - ctr; yy = q[..., 1]
# guía de estampado: por hueco, rejilla de coordenadas (u,v en [0,1]) sobre su recuadro de textura; k = color de fondo (0 c1, 1 c2)
GUIA = []
def hueco(n, k, u, v, W_, H_, mask, paso=8):
    m = mask & ok & (np.abs(u) < W_ / 2 + .012) & (np.abs(v) < H_ / 2 + .012)
    from scipy.ndimage import label
    lb, c = label(m); dentro = m & (np.abs(u) < W_ / 2) & (np.abs(v) < H_ / 2)
    for i in range(1, c + 1):
        a = lb == i
        if (a & dentro).sum() < 60: continue
        yy_, xx_ = np.nonzero(a & dentro); x0_, x1_, y0_, y1_ = xx_.min(), xx_.max() + 1, yy_.min(), yy_.max() + 1
        nx_, ny_ = max(2, math.ceil((x1_ - x0_) / paso) + 1), max(2, math.ceil((y1_ - y0_) / paso) + 1); gx_, gy_ = np.meshgrid(np.linspace(x0_, x1_, nx_), np.linspace(y0_, y1_, ny_))
        Y, X = np.nonzero(a); cx, cy, sc = (x0_ + x1_) / 2, (y0_ + y1_) / 2, max(x1_ - x0_, y1_ - y0_) / 2
        base = lambda X, Y: np.stack([((X - cx) / sc) ** p * ((Y - cy) / sc) ** r for p in range(4) for r in range(4 - p)], -1)
        out = []
        for f, T_ in ((u, W_), (v, H_)):
            co, *_ = np.linalg.lstsq(base(X, Y), f[a], rcond=None); res = np.where(a, f, 0).astype('f8'); full = np.zeros_like(res); yy2, xx2 = np.mgrid[max(0, y0_ - 12):min(S, y1_ + 13), max(0, x0_ - 12):min(S, x1_ + 13)]
            r_ = np.zeros_like(res); r_[Y, X] = f[a] - base(X, Y) @ co; w_ = gaussian_filter(a.astype('f8')[yy2[:, 0].min():yy2[:, 0].max() + 1, xx2[0].min():xx2[0].max() + 1], 1.5) + 1e-6; r_ = gaussian_filter(r_[yy2[:, 0].min():yy2[:, 0].max() + 1, xx2[0].min():xx2[0].max() + 1], 1.5) / w_
            val = base(gx_, gy_) @ co + map_coordinates(r_, [gy_ - yy2[:, 0].min(), gx_ - xx2[0].min()], order=1, mode='nearest'); out.append(val / T_ + .5)
        GUIA.append(dict(n=n, k=k, asp=round(W_ / H_, 3), r=[round(float(q_) / S, 5) for q_ in (x0_, y0_, x1_, y1_)], nx=nx_, ny=ny_, u=[round(float(q_), 4) for q_ in out[0].ravel()], v=[round(1 - float(q_), 4) for q_ in out[1].ravel()]))
hueco('pecho', 0, x, z - 1.255, .235, .062, front)
hueco('peq0', 0, x - .085, z - 1.330, .095, .036, front); hueco('peq1', 0, x + .085, z - 1.330, .095, .036, front)
hueco('panza', 0, x, z - 1.190, .200, .040, front); hueco('peq2', 0, x, z - 1.130, .150, .040, front)
hueco('pecho', 0, -x0, z0 - 1.250, .260, .070, back); hueco('panza', 0, -x0, z0 - 1.172, .190, .045, back)
for sg in (1, -1): hueco('peq0' if sg > 0 else 'peq1', 1, np.where(x > 0, -(s - .17) * .253, (s - .17) * .253), yy, .12, .044, ua & (nr[..., 2] > .1) & (np.sign(x) == sg))
for sg in (1, -1): hueco('pierna', 0, (z - .73) * (-1), (x * sg - .115) * sg, .16, .046, L & (y < 0) & (np.sign(x) == sg) & (nr[..., 1] < -.2))
x, z = x0, z0
# relieve: canalé elástico, costuras y acolchado
rib = np.clip(kn + lb + sb + np.clip(flank, 0, 1) * tor, 0, 1); H += rib * .0011 * np.sin(np.where(arm > .5, s * .25, z) * 2 * math.pi / .0085)
seam = np.maximum.reduce([band(d - .013, .0011) * suit, band(dl - .0125, .0011) * outer, band(np.abs(z - 1.045) - .022, .001) * tor, band(ax - .016, .001) * front * (z < 1.5)]); H -= seam * .0012
H += belt * .002 + dec * .0004; RG -= dec * .18 + belt * .2
RG[suit & (belt > .5)] = .5
# ---- guantes: dorso color 2, palma y yemas negras con agarre
put(glove * 1., 3); hs = s - 2; hand_up = nr[..., 2] * .62 + np.abs(nr[..., 0]) * .6 * np.sign(nr[..., 0] * x) - nr[..., 1] * .1
put(glove * sm(.05, .22, hand_up) * (hs > -.08), 1); put(glove * le((hs + .10) * .25 - .008) , 0); put(glove * band((hs + .10) * .25 - .012, .004), 2)
gt = glove & (hand_up < .0) & (hs > .1); H += gt * .0007 * (np.sin(x * 2 * math.pi / .006) * np.sin(z * 2 * math.pi / .006)); RG[glove] = .70
# ---- botas
put(boot * 1., 3); sole = z + LIFT < .022; put(boot * band(z + LIFT - .026, .0022), 2); put(boot * le(-(y + .165)) * 0, 2)
put(boot * le(.045 - (z + .4 * (y + .06))) * le(y + .02) * (np.abs(ax - .197) < .035) * (~sole), 0); put(boot * (z > .066) * 1., 3); put(boot * band(z - .060, .003), 2); H += (boot & sole) * .0012 * np.sin(y * 2 * math.pi / .012); RG[boot] = .5
# ---- cuello
put(collar * 1., 1); decal('FU', x, z - 1.468, .04, .016, collar * (y < -.05)); RG[collar] = .72
# ---- casco: diseño por acimut/elevación
az = np.arctan2(x, -(y + .062)); r_ = np.sqrt(x ** 2 + (y + .062) ** 2 + (z - 1.655) ** 2) + 1e-6; el = np.arcsin(np.clip((z - 1.655) / r_, -1, 1)); hh = hel | hx | hy; aaz = np.abs(az); AH = .006
lh = lambda d: sm(AH, -AH, d)
put(hh * 1., 0)
c1 = el - (.62 - .26 * np.cos(aaz * 1.0) + .10 * np.cos(aaz * 3)); put(hel * lh(-c1), 1); put(hel * lh(np.abs(c1) - .030), 2)
c2 = -el - (.28 - .55 * sm(1.0, 2.6, aaz)); put(hel * lh(-c2 - .0) * (el < .30), 1); put(hel * lh(np.abs(c2 + .035) - .022) * (el < .35), 2); put(hel * lh(-(-el - (.55 - .40 * sm(1.0, 2.8, aaz)))), 3)
st = np.abs(x) - .016 - .004 * np.cos(az); put(hel * (el > .5) * sm(.0016, -.0016, st), 2); put(hel * (el > .5) * sm(.0016, -.0016, np.abs(st - .007) - .0025), 3)
for sg in (1, -1): hueco('casco', 1, (aaz - 1.95) * .13 * sg, (el - .10) * .13, .13, .034, hel & (np.sign(x) == sg))
fr = np.maximum(aaz - math.radians(72), np.maximum(-math.radians(23.5) - el, el - math.radians(18))); put(hel * lh(fr - .02), 3)
RG[hh] = .22; H += hel * lh(fr - .02) * -.001
vent = hel * lh(np.maximum(aaz - .20, np.abs(el + .66) - .045)); put(vent, 3)
if 'mec' in sys.argv:   # uniforme de mecánico: camisa de equipo, pantalón y guantes negros
    lg = suit & (z < 1.03) & (arm < .5); keepst = outer * band(dl + .02, .006); put(lg * 1., 3); put(keepst, 1); put(glove * 1., 3); put(boot * 1., 3); put(boot * band(z + LIFT - .026, .003), 2)
    put(np.clip(kn + lb + sb, 0, 1) * suit * (z > 1.03), 0); RG[lg] = .82
# ---- balaclava blanca, HANS negro, gorra
put(bal * 1., 2); RG[bal] = .85; H += bal * .0004 * np.sin(z * 2 * math.pi / .004); put(hans * 1., 3); RG[hans] = .32
put(cap * 1., 0); brim = cap & (y < -.175); put(brim * 1., 1); T = text('FU', 3, 400, 220); q = map_coordinates(T, [(.5 - (z - 1.728) / .034) * 220, (x / .062 + .5) * 400], order=1, cval=0); put(q * cap * (y < -.10) * (~brim), 2)
azc = np.arctan2(x, -(y + .06)); H -= cap * (~brim) * .0012 * sm(.035, .0, np.abs(((azc / (math.pi / 3) + .5) % 1) - .5)); RG[cap] = .82
# ---- salida
if 'guia' in sys.argv:
    import json; json.dump(GUIA, open(WORK + '/people_guia.json', 'w'), separators=(',', ':')); print([(g['n'], g['r'], g['nx'], g['ny']) for g in GUIA]); sys.exit()
def fill(a, m, n=10):   # sangrado de bordes
    a = a.copy(); m = m.copy()
    for _ in range(n):
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh_ = np.roll(a, (dy, dx), (0, 1)); ms = np.roll(m, (dy, dx), (0, 1)); f = ms & ~m; a[f] = sh_[f]; m |= f
    return a
M = fill(np.clip(R[..., :3], 0, 1), ok)
if 'mec' in sys.argv: Image.fromarray((M * 255).astype('u1')).resize((1024, 1024), Image.LANCZOS).save(OUT + 'people_mask_mec.webp', quality=86, method=6); sys.exit()
Image.fromarray((M * 255).astype('u1')).save(WORK + '/people_mask.png'); Image.fromarray((M * 255).astype('u1')).save(OUT + 'people_mask.webp', quality=86, method=6)
N = np.asarray(Image.open(WORK + '/bake_NORMAL.png').convert('RGB')).astype('f4') / 127.5 - 1; bk = suit | glove | boot | collar; N[~bk] = (0, 0, 1)
# relieve → normal en espacio UV (densidad ~ m/px)
gx = lambda a, ax_: (np.roll(a, -1, ax_) - np.roll(a, 1, ax_)) / 2
def dens(A): return np.sqrt((gx(pos, A) ** 2).sum(-1)).clip(2e-4, 6e-3)
Hf = fill(H, ok); nx, ny = -gx(Hf, 1) / dens(1), gx(Hf, 0) / dens(0); e_ = np.zeros_like(ok); e_ = ok & np.roll(ok, 2, 0) & np.roll(ok, -2, 0) & np.roll(ok, 2, 1) & np.roll(ok, -2, 1); nx = np.where(e_, nx, 0).clip(-1.2, 1.2); ny = np.where(e_, ny, 0).clip(-1.2, 1.2)
N[..., 0] += nx * .8; N[..., 1] += ny * .8; N /= np.linalg.norm(N, axis=-1, keepdims=True); N = fill(N, ok); im = Image.fromarray(((N * .5 + .5) * 255).clip(0, 255).astype('u1')); im.save(WORK + '/people_n.png'); im.save(OUT + 'people_n.webp', quality=88, method=6)
ao = np.asarray(Image.open(WORK + '/bake_AO.png').convert('L').resize((S, S), Image.BILINEAR)).astype('f4') / 255; ao[~bk] = 1; ao = .25 + .75 * ao; orm = np.stack([ao, fill(RG, ok), np.zeros_like(ao)], -1)
im = Image.fromarray((orm * 255).clip(0, 255).astype('u1')).resize((1024, 1024), Image.LANCZOS); im.save(WORK + '/people_orm.png'); im.save(OUT + 'people_orm.webp', quality=80, method=6)
for i in range(4): Image.open(f'{WORK}/head_{i}.png').save(OUT + f'people_cara_{i}.webp', quality=84, method=6, alpha_quality=80)
os.system('ls -la ' + OUT + 'people_*')
