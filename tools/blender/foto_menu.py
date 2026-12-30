# blender -b --python foto.py -- auto.glb salida.png boxes|noche ancho alto muestras hilos
# Foto del menú. Antes: node tools/blender/foto_menu_auto.mjs modelo auto.glb. FU_TMP: carpeta con foto/{asfalto_c,gente,vallas}.png (las .webp de game/assets pasadas a PNG) y el HDRI del día
import bpy, math, os, sys, random
from mathutils import Vector, Matrix
A=sys.argv[sys.argv.index('--')+1:]; GLB,OUT,ESC=A[:3]; W,H,N,T=map(int,A[3:7]); R=os.path.abspath(os.path.dirname(__file__)+'/../..')+'/'; D=os.environ['FU_TMP'].rstrip('/')+'/'; NOCHE=ESC=='noche'; random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def nodo(nt,t,**k):
    n=nt.nodes.new(t)
    for a,v in k.items(): setattr(n,a,v)
    return n
def img(p,datos=False):
    i=bpy.data.images.load(p,check_existing=True)
    if datos: i.colorspace_settings.name='Non-Color'
    return i
# ---------- auto ----------
bpy.ops.import_scene.gltf(filepath=GLB)
auto=[o for o in bpy.data.objects if o.type=='MESH']
for m in {m for o in auto for m in o.data.materials}:
    nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'); L=nt.links; bc=b.inputs['Base Color']; m.use_backface_culling=False
    tx=[n for n in nt.nodes if n.type=='TEX_IMAGE']; col=next((n for n in tx if n.image.colorspace_settings.name=='sRGB'),None); k=m.name.split('.')[0]
    if col and not k.startswith('wheel'):           # sin el color por vértice: la oclusión la calcula Cycles
        L.new(col.outputs['Color'],bc)
    if k=='paint':
        b.inputs['Roughness'].default_value=.32; b.inputs['Metallic'].default_value=.12; b.inputs['Coat Weight'].default_value=1; b.inputs['Coat Roughness'].default_value=.02
        col.interpolation='Cubic'
    if k=='light': b.inputs['Emission Color'].default_value=(1,.02,.01,1); b.inputs['Emission Strength'].default_value=3 if NOCHE else .6
    print('#mat',m.name,len(tx))
def mat(n,c,r=.6,me=0,em=None,f=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=me
    if em: b.inputs['Emission Color'].default_value=(*em,1); b.inputs['Emission Strength'].default_value=f
    return m
def caja(x0,x1,y0,y1,z0,z1,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)); o=bpy.context.object; o.scale=(x1-x0,y1-y0,z1-z0); o.data.materials.append(m); return o
# ---------- asfalto: textura + parches, goma en la trazada y brillo irregular ----------
def asfalto():
    m=bpy.data.materials.new('asfalto'); m.use_nodes=True; nt=m.node_tree; L=nt.links; b=nt.nodes['Principled BSDF']; g=nodo(nt,'ShaderNodeNewGeometry')
    def tex(f,e,datos=False):
        mp=nodo(nt,'ShaderNodeMapping'); mp.inputs['Scale'].default_value=(e,e,e); L.new(g.outputs['Position'],mp.inputs[0]); t=nodo(nt,'ShaderNodeTexImage',image=img(D+'foto/'+f,datos)); L.new(mp.outputs[0],t.inputs[0]); return t
    def ruido(e,d=4,sc_=(1,1,1)):
        mp=nodo(nt,'ShaderNodeMapping'); mp.inputs['Scale'].default_value=sc_; L.new(g.outputs['Position'],mp.inputs[0]); n=nodo(nt,'ShaderNodeTexNoise'); n.inputs['Scale'].default_value=e; n.inputs['Detail'].default_value=d; L.new(mp.outputs[0],n.inputs['Vector']); return n.outputs['Fac']
    def rango(s,a,b_,c,d):
        r=nodo(nt,'ShaderNodeMapRange'); L.new(s,r.inputs[0]); [setattr(r.inputs[i+1],'default_value',v) for i,v in enumerate((a,b_,c,d))]; return r.outputs[0]
    def mate(op,x,y):
        n=nodo(nt,'ShaderNodeMath',operation=op); 
        for i,v in enumerate((x,y)): L.new(v,n.inputs[i]) if hasattr(v,'node') else setattr(n.inputs[i],'default_value',v)
        return n.outputs[0]
    t=tex('asfalto_c.png',.32); fino=ruido(210,3); grano=rango(fino,.35,.68,.55,1.5); mancha=rango(ruido(.35,5),.3,.7,.78,1.18); estr=rango(ruido(1.4,4,(3.2,.05,1)),.35,.7,1.03,.84)
    k=mate('MULTIPLY',mate('MULTIPLY',grano,mancha),estr); bw=nodo(nt,'ShaderNodeRGBToBW'); L.new(t.outputs[0],bw.inputs[0]); k=mate('MULTIPLY',k,rango(bw.outputs[0],0,.25,.6,1.4))
    v=mate('MULTIPLY',k,.052); c=nodo(nt,'ShaderNodeCombineColor'); [L.new(mate('MULTIPLY',v,f),c.inputs[i]) for i,f in enumerate((1.0,.985,.97))]; L.new(c.outputs[0],b.inputs['Base Color'])
    L.new(rango(estr,.84,1.03,.34 if NOCHE else .46,.62 if NOCHE else .8),b.inputs['Roughness']); bp=nodo(nt,'ShaderNodeBump'); bp.inputs['Strength'].default_value=.35; bp.inputs['Distance'].default_value=.004; L.new(fino,bp.inputs['Height']); L.new(bp.outputs[0],b.inputs['Normal']); return m
bpy.ops.mesh.primitive_plane_add(size=1); s=bpy.context.object; s.scale=(120,700,1); s.data.materials.append(asfalto())
def pintura():
    m=mat('linea',(.72,.72,.70),.55); nt=m.node_tree; b=nt.nodes['Principled BSDF']; g=nodo(nt,'ShaderNodeNewGeometry'); n=nodo(nt,'ShaderNodeTexNoise'); n.inputs['Scale'].default_value=26; n.inputs['Detail'].default_value=8; nt.links.new(g.outputs['Position'],n.inputs['Vector']); r=nodo(nt,'ShaderNodeMapRange'); nt.links.new(n.outputs['Fac'],r.inputs[0])
    for i,v in enumerate((.34,.46,0,1)): r.inputs[i+1].default_value=v
    nt.links.new(r.outputs[0],b.inputs['Alpha']); return m
LI=pintura(); cemento=mat('cemento',(.42,.42,.41),.85); negro=mat('negro',(.02,.02,.022),.6); rojo=mat('rojo',(.5,.02,.02),.5); gris=mat('gris',(.25,.26,.27),.5,.7)
def linea(x0,x1,y0,y1): caja(x0,x1,y0,y1,.001,.003,LI)
XI,XD=-9.0,8.5                     # bordes de pista: boxes a la izquierda, tribunas a la derecha
linea(XI,XI+.18,-300,300); linea(XD-.18,XD,-300,300)
for i in range(-6,14):             # cajones de largada alternados, 8 m
    y=-3.05+i*8; x=0 if i%2==0 else -4.6 
    linea(x-1.35,x+1.35,y,y+.14); linea(x-1.35,x-1.21,y,y+.9); linea(x+1.21,x+1.35,y,y+.9)
# muros y alambrado
caja(XI-1.4,XI-1.0,-300,300,0,1.05,cemento); caja(XD+1.6,XD+2.0,-300,300,0,1.05,cemento)
for y in range(-60,200,4):
    caja(XD+1.75,XD+1.85,y,y+.1,1,4.2,gris)
rj=mat('malla',(.35,.36,.38),.4,.8); nt=rj.node_tree; g=nodo(nt,'ShaderNodeNewGeometry'); wv=[]
sp=nodo(nt,'ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Position'],sp.inputs[0])
for ax in ('Y','Z'):
    a=nodo(nt,'ShaderNodeMath',operation='PINGPONG'); nt.links.new(sp.outputs[ax],a.inputs[0]); a.inputs[1].default_value=.05; c=nodo(nt,'ShaderNodeMath',operation='LESS_THAN'); nt.links.new(a.outputs[0],c.inputs[0]); c.inputs[1].default_value=.004; wv.append(c)
mx=nodo(nt,'ShaderNodeMath',operation='MAXIMUM'); nt.links.new(wv[0].outputs[0],mx.inputs[0]); nt.links.new(wv[1].outputs[0],mx.inputs[1]); nt.links.new(mx.outputs[0],nt.nodes['Principled BSDF'].inputs['Alpha'])
caja(XD+1.8,XD+1.802,-60,200,1,4.2,rj)
# ---------- piezas del circuito ----------
antes=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=R+'tools/blender/out/world_kit.glb'); kit={o.name:o for o in bpy.data.objects if o not in antes and o.type=='MESH'}
for o in set(bpy.data.objects)-antes: o.hide_render=True
for m in bpy.data.materials:
    if m.name in('kit','gente'):
        nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'); vc=nodo(nt,'ShaderNodeVertexColor',layer_name='Color')
        if m.name=='gente':
            t=nodo(nt,'ShaderNodeTexImage',image=img(D+'foto/gente.png')); nt.links.new(t.outputs[0],b.inputs['Base Color']); nt.links.new(t.outputs[1],b.inputs['Alpha']); 
        else: nt.links.new(vc.outputs[0],b.inputs['Base Color'])
        b.inputs['Roughness'].default_value=.6; b.inputs['Metallic'].default_value=0
def pon(n,x,y,rz=0,z=0,e=1):
    for k in (n,n+'__gente'):
        if k in kit: o=kit[k].copy(); o.parent=None; o.hide_render=False; sc.collection.objects.link(o); o.matrix_world=Matrix.Translation((x,y,z))@Matrix.Rotation(rz,4,'Z')@Matrix.Scale(e,4)
for i in range(-2,10): pon('grada_c' if i%3 else 'grada_a',XD+8,i*24.2,-math.pi/2)
for i in range(-3,16):
    pon('garaje',XI-22,i*14.6,math.pi/2); pon('paddock',XI-22,i*14.6,math.pi/2)
for i in range(-3,12): pon('muro_equipo',XI-3.6,i*15+4,math.pi/2)
for y in (46,): 
    pon('portico_pie',XI-1.9,y); pon('portico_pie',XD+3.2,y)
    n=6; 
    for i in range(n): pon('portico_viga',XI+(XD-XI)*(i+.5)/n-.2,y,0,6.6)
for i in range(-2,12): pon('mastil',XD+6.8,i*26+(9 if NOCHE else 6),-math.pi/2); 
# carteles de los socios sobre el muro y al pie de las tribunas (texto legible desde la pista)
vm=mat('socios',(1,1,1),.45); nt=vm.node_tree; t=nodo(nt,'ShaderNodeTexImage',image=img(D+'foto/vallas.png')); nt.links.new(t.outputs[0],nt.nodes['Principled BSDF'].inputs['Base Color'])
def cartel(x,y,z,w,h,k):
    u,v=(k%4)/4,1-(k//4+1)/3; me=bpy.data.meshes.new('c'); me.from_pydata([(x,y+w/2,z),(x,y-w/2,z),(x,y-w/2,z+h),(x,y+w/2,z+h)],[],[(0,1,2,3)]); l=me.uv_layers.new()
    for i,q in enumerate(((u,v),(u+.25,v),(u+.25,v+1/3),(u,v+1/3))): l.data[i].uv=q
    me.materials.append(vm); sc.collection.objects.link(bpy.data.objects.new('c',me))
for i in range(-10,60): cartel(XD+1.57,i*4.0,.1,3.8,.9,(i*5+i//3)%12)
for i in range(-3,24): cartel(XD+7.4,i*10.2,1.5,9.6,2.2,(i*7+2)%12)
# ---------- luz ----------
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']
if NOCHE:
    bg.inputs[0].default_value=(.010,.014,.030,1); bg.inputs[1].default_value=.8
    foco=mat('foco',(1,1,1),.5,0,(1,.96,.90),60)
    for lado,x in((1,XD+7),(-1,XI-9)):
        for i in range(-2,9):
            y=i*17+(4 if lado>0 else 9); l=bpy.data.lights.new('f','AREA'); l.shape='RECTANGLE'; l.size=3.4; l.size_y=1.4; l.energy=3000 if lado>0 else 2300; l.color=(1,.95,.88) if lado>0 else (.86,.93,1)
            o=bpy.data.objects.new('f',l); sc.collection.objects.link(o); o.location=(x,y,17); o.rotation_euler=(Vector((0,y-2,0))-o.location).to_track_quat('-Z','Y').to_euler()
            for a in range(6):
                for c in range(2): 
                    q=caja(-.22,.22,-.02,.02,-.2,.2,foco); q.matrix_world=Matrix.Translation(o.location+Vector((0,(a-2.5)*.6,c*.55)))@o.rotation_euler.to_matrix().to_4x4()@Matrix.Rotation(math.pi/2,4,'X')@Matrix.Diagonal((.44,.04,.4,1))
    for i in range(-3,16):     # luz cálida de los garajes
        l=bpy.data.lights.new('g','AREA'); l.size=9; l.energy=420; l.color=(1,.9,.76); o=bpy.data.objects.new('g',l); sc.collection.objects.link(o); o.location=(XI-25,i*14.6,4.3)
else:
    e=nodo(nt,'ShaderNodeTexEnvironment',image=img(D+'concept-showcase-before/assets/hdris/industrial_sunset_02_puresky_1k.hdr')); mp=nodo(nt,'ShaderNodeMapping'); tc=nodo(nt,'ShaderNodeTexCoord'); nt.links.new(tc.outputs['Generated'],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],bg.inputs[0]); mp.inputs['Rotation'].default_value=(0,0,math.radians(float(A[7]) if len(A)>7 else 270)); bg.inputs[1].default_value=.75
    l=bpy.data.lights.new('sol','SUN'); l.energy=8; l.angle=.012; l.color=(1,.74,.48); o=bpy.data.objects.new('sol',l); sc.collection.objects.link(o); o.rotation_euler=(-Vector((-.42,-.78,.46))).to_track_quat('-Z','Y').to_euler()
# ---------- cámara: baja, tres cuartos delantero, teleobjetivo y poca profundidad ----------
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); sc.collection.objects.link(co); sc.camera=co
P,O=(Vector((-3.1,-9.6,.80)),Vector((-.62,-.1,.70))) if not NOCHE else (Vector((-5.0,-8.6,.55)),Vector((-.38,-.1,.68)))
co.location=P; co.rotation_euler=(O-P).to_track_quat('-Z','Y').to_euler(); c.lens=56 if NOCHE else 58; c.sensor_width=36; c.dof.use_dof=True; c.dof.focus_distance=(Vector((.3,-1.9,.45))-P).length; c.dof.aperture_fstop=2.0; c.dof.aperture_blades=9
sc.render.engine='CYCLES'; cy=sc.cycles; cy.device='CPU'; cy.samples=N; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.02; cy.use_denoising=True; cy.max_bounces=7; cy.transparent_max_bounces=12; cy.sample_clamp_indirect=6; cy.caustics_reflective=cy.caustics_refractive=False
sc.render.threads_mode='FIXED'; sc.render.threads=T; sc.render.resolution_x,sc.render.resolution_y=W,H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - High Contrast'; sc.view_settings.exposure=.25 if NOCHE else .12
sc.render.filepath=OUT; bpy.ops.render.render(write_still=True); print('#ok')
