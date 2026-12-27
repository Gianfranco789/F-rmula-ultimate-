# Vistas de revisión con Cycles (2 hilos). uso: blender -b -t 2 --python car_preview.py -- entrada.(blend|glb) salida_prefijo vistas [w h muestras]
import bpy, sys, math, os
from mathutils import Vector
def setup(w=1100, h=560, s=40):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = s; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'; sc.cycles.max_bounces = 5
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
    sc.render.resolution_x, sc.render.resolution_y = w, h; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    W = bpy.data.worlds.new('w'); sc.world = W; W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (.16, .17, .19, 1)
    def area(loc, rot, sx, sy, p, col=(1, 1, 1)):
        l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = p; l.color = col
        o = bpy.data.objects.new('a', l); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
    for x in (-1.6, 0, 1.6): area((x, 0, 4.2), (0, 0, 0), .35, 6.5, 190)
    area((5.5, 0, 1.8), (0, math.radians(75), 0), 1.2, 7, 150, (1, .95, .88)); area((-5.5, 0, 1.8), (0, math.radians(-75), 0), 1.2, 7, 110, (.85, .92, 1))
    area((0, -7, 2.4), (math.radians(65), 0, 0), 5, 1, 160); area((0, 7, 2.4), (math.radians(-65), 0, 0), 5, 1, 130)
    m = bpy.data.materials.new('floor'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.11, .115, .125, 1); b.inputs['Roughness'].default_value = .35
    bpy.ops.mesh.primitive_plane_add(size=400); bpy.context.object.data.materials.append(m)
VIEWS = {  # posición y objetivo en ejes del juego
    'q34': ((4.6, 1.55, 5.4), (0, .42, .1), 47), 'side': ((9.5, 1.0, 0), (0, .45, 0), 52), 'r34': ((-4.3, 1.9, -5.4), (0, .42, -.2), 46),
    'front': ((0, 1.0, 8.5), (0, .45, 0), 45), 'rear': ((0, 1.1, -8), (0, .45, 0), 45), 'top': ((0.01, 10, 0), (0, 0, 0), 36),
    'nose': ((1.9, .95, 4.1), (.1, .3, 2.2), 42), 'cock': ((1.7, 1.75, 1.5), (0, .68, -.05), 50), 'pod': ((2.5, 1.05, 1.9), (.45, .4, .1), 45),
    'whl': ((2.4, .75, 2.9), (.75, .36, 1.7), 60), 'tail': ((-1.7, 1.15, -4.2), (0, .5, -2.1), 45), 'cover': ((2.6, 1.9, -2.2), (0, .55, -.9), 42), 'susp': ((1.5, 1.15, 3.0), (.35, .4, 1.75), 45)}
def shoot(prefix, names):
    sc = bpy.context.scene; c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); sc.camera = co
    for n in names:
        p, t, f = VIEWS[n]; p = Vector((p[0], -p[2], p[1])); t = Vector((t[0], -t[2], t[1])); co.location = p; co.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler(); c.lens = f
        sc.render.filepath = prefix + n + '.png'; bpy.ops.render.render(write_still=True)
CELL_COL = [((.012,.012,.014),.85,0),((.01,.011,.013),.25,0),((.55,.53,.5),.28,1),((.7,.75,.8),.03,1),((.04,.02,.05),.05,.8),((.03,.035,.05),.8,0),((.02,.25,.12),.2,0),((.6,.4,.12),.3,1),((.6,.62,.65),.35,1),((.5,.01,.015),.6,0),((.8,.5,.02),.5,0),((.55,.02,.03),.4,.2),((.1,.1,.1),.6,.2),((.35,.33,.34),.3,1),((.8,.8,.78),.5,0),((.02,.02,.021),.75,0)]
def materials(M, livery=None):
    """materiales de revisión: sólo para mirar formas; en el juego los pone car.js"""
    import bpy
    def pal(m, cells, n):
        nt = m.node_tree; b = nt.nodes['Principled BSDF']; uv = nt.nodes.new('ShaderNodeUVMap'); im = bpy.data.images.new('p' + m.name, n, 1); im.pixels = [v for c in cells for v in (*[x ** (1/2.2) for x in c[0]], 1)]
        rm = bpy.data.images.new('r' + m.name, n, 1); rm.colorspace_settings.name = 'Non-Color'; rm.pixels = [v for c in cells for v in (0, c[1], c[2], 1)]
        for i, s in ((im, 'Base Color'), (rm, None)):
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = i; t.interpolation = 'Closest'; nt.links.new(uv.outputs[0], t.inputs[0])
            if s: nt.links.new(t.outputs[0], b.inputs[s])
            else: sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
        return nt, b, uv
    def P(m, col, r, me=0, coat=0, em=0):
        b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = me; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .05
        if em: b.inputs['Emission Color'].default_value = (1, .05, .02, 1); b.inputs['Emission Strength'].default_value = em
        return b
    for k, m in M.items():
        if k == 'paint':
            b = P(m, (.02, .09, .3), .35, .1, 1); f = os.environ.get('LIVERY', '')
            if f: nt = m.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); nt.links.new(t.outputs[0], b.inputs['Base Color'])
        elif k == 'carbon': P(m, (.018, .019, .022), .3, 0, .6)
        elif k == 'light': P(m, (.1, 0, 0), .4, 0, 0, 3)
        elif k == 'exhaust': P(m, (.01, .005, .004), .9)
        elif k == 'trim': pal(m, CELL_COL, 16)
        elif k == 'wheel':
            C = [((.75,.76,.78),.22,1),((.02,.02,.022),.5,0),((.16,.17,.19),.35,1),((.1,.105,.115),.32,1),((.45,.47,.5),.28,1),((.6,.1,.08),.3,.9),((.2,.2,.21),.4,1),((.5,.02,.03),.4,.2)] + [((.02,.02,.02),.6,0)]*8
            C[8:12] = [((.62,.64,.66),.42,.55), ((.02,.021,.023),.45,.3), ((.06,.055,.05),.45,.6), ((.30,.25,.16),.35,.9)]
            nt, b, uv = pal(m, C, 16)     # por encima de v=.34 goma, por debajo disco: grises
            col = nt.nodes.new('ShaderNodeMix'); col.data_type = 'RGBA'; sp = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(uv.outputs[0], sp.inputs[0]); mt = nt.nodes.new('ShaderNodeMath'); mt.operation = 'GREATER_THAN'; mt.inputs[1].default_value = .66; nt.links.new(sp.outputs[1], mt.inputs[0])
            src = b.inputs['Base Color'].links[0].from_socket; nt.links.new(mt.outputs[0], col.inputs[0]); nt.links.new(src, col.inputs[6]); col.inputs[7].default_value = (.018, .018, .019, 1); nt.links.new(col.outputs[2], b.inputs['Base Color'])
            for s_, v in (('Roughness', .75), ('Metallic', 0)):
                x = nt.nodes.new('ShaderNodeMix'); a = b.inputs[s_].links[0].from_socket; nt.links.new(mt.outputs[0], x.inputs[0]); nt.links.new(a, x.inputs[2]); x.inputs[3].default_value = v; nt.links.new(x.outputs[0], b.inputs[s_])
# vistas calcadas de las fotos de referencia del F2 (posición de cámara y focal en ejes del juego)
VIEWS.update({'fside': ((-12.5, 1.307, .02), (0, .45, .02), 72), 'fq34': ((3.6, 1.05, 6.2), (.1, .45, .1), 52), 'frear': ((0, .80, -7.6), (0, .52, 0), 62), 'frw': ((1.3, 1.45, -4.1), (.15, .72, -2.25), 80), 'fdif': ((-1.0, .55, -4.2), (0, .3, -2.3), 80), 'fpod': ((2.2, 1.5, 3.0), (.4, .5, .2), 75), 'fwh': ((2.6, .5, 1.9), (.85, .36, 1.26), 70), 'ftop': ((0, 2.75, 5.9), (0, .28, .35), 40)})
