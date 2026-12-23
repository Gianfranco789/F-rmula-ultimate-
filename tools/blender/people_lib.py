# FORMULA ULTIMATE — Personas (1/3): utilidades. Cuerpo base de MakeHuman/MPFB2 (CC0, ver LICENSES/PERSONAS.md).
# Requiere MPFB2 instalado como extensión (BLENDER_USER_RESOURCES) y el paquete "makehuman_system_assets_cc0".
#   FU_MH = carpeta de trabajo con  bl/extensions/user_default/mpfb , assets/ (paquete CC0) y pylib/ (pillow, scipy)
import bpy, bmesh, os, sys, math, numpy as np
MH = os.environ.get('FU_MH', '/tmp/claude-0/s/651015956059/scratchpad/mh'); sys.path.append(MH + '/pylib')
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = HERE + '/out'; ASSETS = MH + '/assets'; WORK = MH + '/work'
os.makedirs(WORK, exist_ok=True); os.makedirs(OUT, exist_ok=True)

BUILD = {"gender": 1.0, "age": .5, "muscle": .66, "weight": .45, "proportions": .7, "height": .48, "cupsize": .5, "firmness": .5, "race": {"asian": 0, "caucasian": 1, "african": 0}}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')

def services():
    from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
    from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
    return H, T

def verts(me): a = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype('f8')
def setverts(me, a): me.vertices.foreach_set('co', np.asarray(a, 'f4').ravel()); me.update()
def normals(me): a = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('normal', a); return a.reshape(-1, 3).astype('f8')
def edges(me): a = np.empty(len(me.edges) * 2, 'i4'); me.edges.foreach_get('vertices', a); return a.reshape(-1, 2)
def group_w(o, name):
    w = np.zeros(len(o.data.vertices)); g = o.vertex_groups.get(name)
    if g:
        i = g.index
        for v in o.data.vertices:
            for x in v.groups:
                if x.group == i: w[v.index] = x.weight
    return w

def boundary(me):
    bm = bmesh.new(); bm.from_mesh(me); r = np.array([v.is_boundary for v in bm.verts]); bm.free(); return r

def smooth(co, E, w, it, lam=.5):
    """Laplaciano ponderado por vértice (w 0..1)."""
    n = len(co); deg = np.bincount(E.ravel(), minlength=n).astype('f8'); deg[deg == 0] = 1; c = co.copy()
    for _ in range(it):
        s = np.zeros_like(c)
        for k in range(3): s[:, k] = np.bincount(E[:, 0], c[E[:, 1], k], n) + np.bincount(E[:, 1], c[E[:, 0], k], n)
        c += (s / deg[:, None] - c) * (lam * w)[:, None]
    return c

def human(detail=None, race=None, build=None):
    H, T = services(); m = dict(BUILD); m.update(build or {})
    if race: m['race'] = race
    b = H.create_human(mask_helpers=False, detailed_helpers=True, macro_detail_dict=m)
    T.bake_targets(b)
    return b

def load_target(b, name, w):
    """target facial (nombre sin extensión, busca en data/targets) aplicado directamente a los vértices."""
    import gzip, glob
    base = MH + '/bl/extensions/user_default/mpfb/data/targets/'
    f = glob.glob(base + '**/' + name + '.target*', recursive=True); assert f, name
    co = verts(b.data)
    for l in gzip.open(f[0], 'rt') if f[0].endswith('gz') else open(f[0]):
        p = l.split()
        if len(p) == 4 and p[0].isdigit(): co[int(p[0])] += np.array([float(p[1]), -float(p[3]), float(p[2])]) * .1 * w
    setverts(b.data, co)

def keep(o, mask):
    """deja sólo los vértices de la máscara"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(~mask)[0]], context='VERTS'); bm.to_mesh(o.data); bm.free(); o.data.update()

def dup(o, name):
    q = o.copy(); q.data = o.data.copy(); q.name = name; bpy.context.collection.objects.link(q); return q
def active(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply_all(o):
    active(o)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)

def shot(path, cam, look, w=700, h=900, lens=50, samples=24):
    """vista de comprobación"""
    from mathutils import Vector
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = w, h
    if not sc.world: sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True; bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.55, .6, .68, 1); bg.inputs[1].default_value = .5
    if 'KEY' not in bpy.data.objects:
        for n, p, e, s in (('KEY', (2.2, -3, 3.6), 220, 1.0), ('RIM', (-2.6, 2.4, 2.8), 160, 1)):
            l = bpy.data.lights.new(n, 'AREA'); l.energy = e; l.size = s; q = bpy.data.objects.new(n, l); q.location = p; bpy.context.collection.objects.link(q); q.rotation_euler = (Vector((0, 0, 1.1)) - q.location).to_track_quat('-Z', 'Y').to_euler()
        c = bpy.data.objects.new('CAM', bpy.data.cameras.new('CAM')); bpy.context.collection.objects.link(c); sc.camera = c
    c = bpy.data.objects['CAM']; c.location = cam; c.data.lens = lens; c.data.clip_start = .02; c.rotation_euler = (Vector(look) - Vector(cam)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
