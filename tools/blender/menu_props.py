# FORMULA ULTIMATE — Trofeo original y casco para las escenas del menú.
#   tools/blender/build.sh menu_props.py [preview]
# Trofeo «Ápice»: tres palas de metal que nacen de una peana de grafito, giran 150° y se abren en un vacío central con una
# pista en miniatura como aro. Casco integral genérico: calota, visera, spoiler y mentonera (colores del equipo en el juego).
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out'); os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); scn = bpy.context.scene
def mat(name, col, rough, metal=0., coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; c = [(int(col[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; return m
M = {k: mat(k, *v) for k, v in dict(t_silver=('#e4e7ea', .14, 1.), t_warm=('#d9b98a', .2, 1.), t_base=('#17191c', .28, .3), t_red=('#E10A1E', .3), h_shell=('#e9e9e6', .22, 0., 1.), h_c1=('#E10A1E', .22, 0., 1.), h_c2=('#15171b', .25, 0., 1.),
      h_visor=('#0b0d12', .05, .6), h_trim=('#15161a', .6), h_pad=('#26282c', .95)).items()}
def obj(name, vs, fs, m, sub=0, smooth=50, solid=0., bevel=0.):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in vs], [], fs); me.materials.append(M[m]) if isinstance(m, str) else [me.materials.append(M[x]) for x in m]
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
    if solid: d = o.modifiers.new('s', 'SOLIDIFY'); d.thickness = solid; d.offset = 0
    if bevel: d = o.modifiers.new('b', 'BEVEL'); d.width = bevel; d.segments = 2; d.limit_method = 'ANGLE'
    if sub: d = o.modifiers.new('u', 'SUBSURF'); d.levels = d.render_levels = sub
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    for d in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=d.name)
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); o.data.set_sharp_from_angle(angle=math.radians(smooth)); o.select_set(False); return o
def lathe(name, prof, m, seg=64, c=(0, 0, 0), bevel=0.):
    vs = [Vector(c) + Vector((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), h)) for r, h in prof for k in range(seg)]
    fs = [[i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k] for i in range(len(prof) - 1) for k in range(seg)]
    return obj(name, vs, fs, m, bevel=bevel)
# ---------------------------------------------------------------- trofeo (z arriba, 0,62 m)
T = []
T.append(lathe('tr_base', [(.0005, 0), (.125, 0), (.13, .004), (.13, .05), (.122, .058), (.112, .058), (.112, .064), (.104, .07), (.1, .1), (.09, .108), (.0005, .108)], 't_base'))
T.append(lathe('tr_ring', [(.1125, .0585), (.1165, .0585), (.1165, .0635), (.1125, .0635)], 't_red'))
T.append(lathe('tr_collar', [(.0005, .108), (.07, .108), (.075, .112), (.075, .12), (.062, .13), (.03, .134), (.0005, .134)], 't_silver'))
smooth = lambda t: t * t * (3 - 2 * t)
for b in range(3):
    n, w = 56, 10; vs = []; a0 = b * 2 * math.pi / 3
    for i in range(n + 1):
        t = i / n; ang = a0 + 2.6 * smooth(t); R = .03 + .02 * math.sin(math.pi * t * .9) + .085 * t ** 2.2; z = .125 + .41 * t + .02 * math.sin(math.pi * t)
        half = (.42 + .75 * math.sin(math.pi * min(1, t * 1.04)) ** .8) * (1 - .55 * t ** 6)      # medio ángulo que abraza la pala
        for j in range(w + 1):
            u = j / w * 2 - 1; a = ang + u * half; rr = R * (1 + .10 * u * u); zz = z + .055 * t * (1 - u * u) + .05 * u * t
            vs.append((rr * math.cos(a), rr * math.sin(a), zz))
    fs = [[i * (w + 1) + j, i * (w + 1) + j + 1, (i + 1) * (w + 1) + j + 1, (i + 1) * (w + 1) + j] for i in range(n) for j in range(w)]
    T.append(obj(f'tr_blade{b}', vs, fs, 't_silver' if b else 't_warm', solid=.0042, bevel=.0012, smooth=35))
# aro-pista con peralte y ondulación
n, vs = 180, []
for i in range(n):
    a = 2 * math.pi * i / n; R = .098 + .007 * math.sin(3 * a + .5); z = .565 + .02 * math.sin(2 * a); roll = .5 * math.sin(3 * a)
    for dx, dz in ((-.013, .0022), (.013, .0022), (.013, -.0022), (-.013, -.0022)): r = R + dx * math.cos(roll) - dz * math.sin(roll); vs.append((r * math.cos(a), r * math.sin(a), z + dx * math.sin(roll) + dz * math.cos(roll)))
T.append(obj('tr_track', vs, [[i * 4 + k, i * 4 + (k + 1) % 4, ((i + 1) % n) * 4 + (k + 1) % 4, ((i + 1) % n) * 4 + k] for i in range(n) for k in range(4)], 't_warm', bevel=.0012))
# ---------------------------------------------------------------- casco (mirando a −Y en Blender = +Z en el juego)
HX = Vector((0, 0, 0)); nu, nv = 96, 60
def shell(a, e, off=0.):
    """superficie del casco: a = azimut (0 = frente), e = elevación −1..1"""
    ce, se = math.cos(e), math.sin(e); f = math.cos(a)
    rx = .122 - .004 * f; ry = .150 if f > 0 else .146; rz = .142 if e > 0 else .150
    p = 2.25; k = (abs(ce * math.sin(a)) ** p + abs(ce * f) ** p + abs(se) ** p) ** (-1 / p); x, y, z = k * ce * math.sin(a) * (rx + off), -k * ce * f * (ry + off), k * se * (rz + off)
    if e < 0 and f > 0: y -= .022 * f ** 2 * math.sin(min(1, -e / .9) * math.pi) ** 1.; x *= 1 - .10 * f * min(1, -e)          # mentonera afilada
    if e < 0: s = min(1, -e / 1.1); x *= 1 - .16 * s * s; y *= 1 - .10 * s * s
    if e > .1 and f < 0: z += .006 * f * f                                              # nuca más llena
    return Vector((x, y, z))
EMIN = -.98; vis = lambda a, e: abs(a) < 1.16 and -.16 + .10 * (abs(a) / 1.16) ** 2 < e < .36 - .10 * (abs(a) / 1.16) ** 3
vs, fs, uvs = [], [], []      # la decoración se pinta en el juego sobre UV = (azimut, elevación)
for j in range(nv + 1):
    for i in range(nu): vs.append(shell(-math.pi + 2 * math.pi * i / nu, EMIN + (math.pi / 2 - EMIN) * j / nv))
for j in range(nv):
    for i in range(nu):
        a = -math.pi + 2 * math.pi * (i + .5) / nu; e = EMIN + (math.pi / 2 - EMIN) * (j + .5) / nv
        if vis(a, e): continue
        fs.append([j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i])
        uvs.append([((i + d) / nu, (j + f) / nv) for d, f in ((0, 0), (1, 0), (1, 1), (0, 1))])
me = bpy.data.meshes.new('h_shell'); me.from_pydata([tuple(v) for v in vs], [], fs)
me.materials.append(M['h_shell']); ul = me.uv_layers.new(name='UVMap')
for poly, u in zip(me.polygons, uvs):
    for li, c in zip(poly.loop_indices, u): ul.data[li].uv = c
me.polygons.foreach_set('use_smooth', [True] * len(fs)); h = bpy.data.objects.new('h_shell', me); scn.collection.objects.link(h)
bpy.context.view_layer.objects.active = h; d = h.modifiers.new('s', 'SOLIDIFY'); d.thickness = .006; d.offset = -1; bpy.ops.object.modifier_apply(modifier='s'); HL = [h]
# visera curva por encima de la abertura + marco + lengüeta
vv, vf = [], []; mu, mw = 48, 14
for j in range(mw + 1):
    for i in range(mu + 1):
        a = -1.32 + 2.64 * i / mu; t = j / mw; q = abs(a) / 1.32; lo, hi = -.20 + .12 * q * q, .42 - .16 * q ** 3; vv.append(shell(a, lo + (hi - lo) * t, .0035))
vf = [[j * (mu + 1) + i, j * (mu + 1) + i + 1, (j + 1) * (mu + 1) + i + 1, (j + 1) * (mu + 1) + i] for j in range(mw) for i in range(mu)]
HL.append(obj('h_visor', vv, vf, 'h_visor', solid=.003, smooth=60))
def strip(name, pts, r, m, seg=8, closed=False):
    pts = [Vector(p) for p in pts]; n = len(pts); vs = []; s0 = None
    for i, p in enumerate(pts):
        d = (pts[(i + 1) % n] - pts[i - 1] if closed else pts[min(i + 1, n - 1)] - pts[max(0, i - 1)]).normalized()
        if s0 is None: s0 = d.orthogonal().normalized()
        s0 = (s0 - d * s0.dot(d)).normalized(); t = d.cross(s0); vs += [p + (s0 * math.cos(2 * math.pi * k / seg) + t * math.sin(2 * math.pi * k / seg)) * r for k in range(seg)]
    fs = [[i * seg + k, i * seg + (k + 1) % seg, ((i + 1) % n) * seg + (k + 1) % seg, ((i + 1) % n) * seg + k] for i in range(n if closed else n - 1) for k in range(seg)]
    return obj(name, vs, fs, m)
HL.append(strip('h_rim', [shell(-math.pi + 2 * math.pi * i / 72, EMIN + .01, .001) for i in range(72)], .0065, 'h_trim', closed=True))
HL.append(strip('h_vtop', [shell(-1.32 + 2.64 * i / 40, .42 - .16 * abs(-1 + 2 * i / 40) ** 3, .005) for i in range(41)], .0035, 'h_trim'))
for sx in (-1, 1):     # pivotes de visera y tomas de aire
    p = shell(sx * 1.30, .06, .004); nrm = Vector((sx, 0, .0)); c0 = p; vs = []; seg = 28
    prof = [(.0005, .010), (.013, .010), (.017, .006), (.018, 0)]
    vs = [c0 + nrm * hh + Vector((0, math.cos(2 * math.pi * k / seg), math.sin(2 * math.pi * k / seg))) * r for r, hh in prof for k in range(seg)]
    HL.append(obj('h_piv', vs, [[i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k] for i in range(3) for k in range(seg)], 'h_trim'))
def patch(name, a0, a1, e0, e1, off, m, na=14, ne=6, th=.004):
    vs = [shell(a0 + (a1 - a0) * i / na, e0 + (e1 - e0) * j / ne, off * math.sin(math.pi * min(1, (j / ne) * 1.0)) ** .6 + .001) for j in range(ne + 1) for i in range(na + 1)]
    return obj(name, vs, [[j * (na + 1) + i, j * (na + 1) + i + 1, (j + 1) * (na + 1) + i + 1, (j + 1) * (na + 1) + i] for j in range(ne) for i in range(na)], m, solid=th, bevel=.001)
HL.append(patch('h_vent1', -.26, -.06, .66, .86, .008, 'h_c2')); HL.append(patch('h_vent2', .06, .26, .66, .86, .008, 'h_c2')); HL.append(patch('h_chin', -.30, .30, -.62, -.44, .006, 'h_c2'))
# spoiler trasero
sp = [shell(math.pi - .75 + 1.5 * i / 24, .55 + s * .12, .004 + s * (.026 * math.sin(math.pi * i / 24) ** .5)) for s in (0, 1) for i in range(25)]
HL.append(obj('h_spoiler', sp, [[i, i + 1, 25 + i + 1, 25 + i] for i in range(24)], 'h_c2', solid=.004, bevel=.0012))
HL.append(strip('h_pad', [shell(-math.pi + 2 * math.pi * i / 72, EMIN + .1, -.018) for i in range(72)], .016, 'h_pad', closed=True))
for lst, name in ((T, 'trophy'), (HL, 'helmet')):
    e = bpy.data.objects.new(name, None); scn.collection.objects.link(e)
    for o in lst: o.parent = e
if 'preview' in sys.argv:
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.color = (.02, .02, .025)
    def area(p, e, s): l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.size = s; o = bpy.data.objects.new('a', l); o.location = p; o.rotation_euler = (Vector((.2, 0, .25)) - o.location).to_track_quat('-Z', 'Y').to_euler(); scn.collection.objects.link(o)
    area((-.6, -1.2, 1.3), 18, .5); area((1.6, -.6, .9), 9, .25); area((.3, 1.2, 1.0), 14, .4)
    bpy.data.objects['helmet'].location = (.48, 0, .16); bpy.data.objects['helmet'].rotation_euler = (0, 0, -.6)
    bpy.ops.mesh.primitive_plane_add(size=6); bpy.context.object.data.materials.append(M['h_trim'])
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scn.collection.objects.link(c); scn.camera = c; c.data.lens = 62; c.location = (.2, -1.75, .62); c.rotation_euler = (Vector((.21, 0, .28)) - c.location).to_track_quat('-Z', 'Y').to_euler()
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 40; scn.cycles.use_denoising = True; scn.render.threads_mode = 'FIXED'; scn.render.threads = 2; scn.render.resolution_x = 1000; scn.render.resolution_y = 620; scn.render.filepath = os.path.join(OUT, 'prev_props.png'); bpy.ops.render.render(write_still=True); sys.exit(0)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'menu_trophy.glb'), use_selection=True, export_format='GLB', export_yup=True, export_apply=True)
print('OK', sum(len(o.data.polygons) for o in T + HL))
