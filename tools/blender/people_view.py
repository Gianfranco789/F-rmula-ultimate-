# Personas: vistas de comprobación (Cycles). uso: people_view.py -- c1 c2 cabeza casco|gorra|pelo [sufijo] [clip fotograma]
import sys, os; sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people_lib import *
A = sys.argv[sys.argv.index('--') + 1:]
def hexc(h): return [((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4)]
def setup(c1, c2, head, mode, objs=None):
    ob = bpy.data.objects; ink = (.85, .85, .83) if sum(hexc(c1)) < 1.5 else (.01, .012, .015)
    def mat(name):
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; return m, nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    m, nt, bs = mat('eq'); L = nt.links.new
    def tex(f, data=True):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return t
    t = tex(WORK + '/people_mask.png'); sp = nt.nodes.new('ShaderNodeSeparateColor'); L(t.outputs[0], sp.inputs[0]); prev = None
    base = nt.nodes.new('ShaderNodeRGB'); base.outputs[0].default_value = (.012, .013, .015, 1); prev = base.outputs[0]
    for i, c in enumerate((hexc(c1), hexc(c2), ink)):
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L(sp.outputs[i], mx.inputs['Factor']); L(prev, mx.inputs[6]); mx.inputs[7].default_value = (*c, 1); prev = mx.outputs[2]
    o = tex(WORK + '/people_orm.png'); so = nt.nodes.new('ShaderNodeSeparateColor'); L(o.outputs[0], so.inputs[0]); L(so.outputs[1], bs.inputs['Roughness']); L(prev, bs.inputs['Base Color']); n = tex(WORK + '/people_n.png'); nm = nt.nodes.new('ShaderNodeNormalMap'); L(n.outputs[0], nm.inputs['Color']); L(nm.outputs[0], bs.inputs['Normal'])
    h, nt, bs = mat('cara'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(f'{WORK}/head_{head}.png'); nt.links.new(tx.outputs[0], bs.inputs['Base Color']); nt.links.new(tx.outputs[1], bs.inputs['Alpha']); bs.inputs['Roughness'].default_value = .5; bs.inputs['Subsurface Weight'].default_value = .1; bs.inputs['Subsurface Scale'].default_value = .01
    v, nt, bs = mat('visor'); bs.inputs['Base Color'].default_value = (.02, .022, .03, 1); bs.inputs['Metallic'].default_value = .9; bs.inputs['Roughness'].default_value = .06
    show = {'traje': m, f'cara_{head}': h}
    if mode == 'casco': show.update({'casco': m, 'visera': v, 'balaclava': m, 'hans': m})
    elif mode == 'gorra': show.update({'gorra': m})
    elif mode == 'balaclava': show.update({'balaclava': m, 'hans': m})
    else: show[f'pelo_{head}'] = h
    for o in ob:
        if o.type == 'MESH':
            o.hide_render = o.name not in show
            if o.name in show: o.data.materials.clear(); o.data.materials.append(show[o.name])
if __name__ == '__main__':
    bpy.ops.wm.open_mainfile(filepath=WORK + '/people.blend'); setup(A[0], A[1], int(A[2]), A[3]); s = A[4] if len(A) > 4 else 'v'
    F = []
    for n, cam, look, w, l in (('f', (.8, -3.4, 1.35), (0, 0, .9), 520, 50), ('b', (-1.3, 3.2, 1.4), (0, 0, .9), 520, 50), ('c', (.45, -1.25, 1.62), (0, -.03, 1.52), 640, 70)): shot(f'{WORK}/{s}_{n}.png', cam, look, w, 900, l, 20); F.append(f'{WORK}/{s}_{n}.png')
    os.system(f'python3 {MH}/mont.py {WORK}/{s}.png ' + ' '.join(F))
