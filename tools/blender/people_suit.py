# Personas (2/3, primera parte): buzo de carrera. Cuerpo CC0 → tela holgada simulada (arrugas reales) → work/suit.npz
import sys, os, time; sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from people_lib import *
reset(); b = human(); me = b.data
keep(b, group_w(b, 'body') > 0); co = verts(me)
x, y, z = np.abs(co[:, 0]), co[:, 1], co[:, 2]; np.save(WORK + '/body.npy', co)
W = np.array([.493, -.207, 1.082]); A = np.array([.36, -.019, 1.208]); d = (W - A) / np.linalg.norm(W - A); q = co.copy(); q[:, 0] = x; arm = (q - A) @ d / np.linalg.norm(W - A)
hand = (arm > .97) & (x > .4); foot = z < .088; neck = z - .50 * (y + .02) > 1.480
suit = dup(b, 'suit'); s = ~(hand | foot | neck); idx = np.nonzero(s)[0]; keep(suit, s); m2 = suit.data
c = verts(m2); E2 = edges(m2); x, y, z = np.abs(c[:, 0]), c[:, 1], c[:, 2]; bd = boundary(m2)
c = smooth(c, E2, np.where(bd, 0, 1.), 14); c = smooth(c, E2, np.clip(1.3 * np.exp(-((x - .10) ** 2 + (z - 1.27) ** 2) / .055 ** 2) * (y < 0), 0, 1), 60); setverts(m2, c); n = normals(m2)
# holgura: más en ingle, codo, rodilla y gemelo; menos en hombros
loose = .010 + .010 * np.exp(-((z - .5) / .14) ** 2) * (x < .3) + .012 * np.exp(-((z - .88) / .12) ** 2) + .007 * np.exp(-((z - 1.12) / .10) ** 2) * (x < .25) + .012 * np.exp(-((z - .22) / .12) ** 2) + np.where(x > .24, .007, 0)
c = smooth(c + n * loose[:, None], E2, np.where(bd, .3, 1), 5); setverts(m2, c)
sub = dup(suit, 'cloth'); mod = sub.modifiers.new('s', 'SUBSURF'); mod.levels = mod.render_levels = 1; apply_all(sub)
cc = verts(sub.data); B = boundary(sub.data); z = cc[:, 2]; Es = edges(sub.data); pin = np.where(B, 1., 0)
for _ in range(3): p0 = pin.copy(); np.maximum.at(pin, Es[:, 0], p0[Es[:, 1]]); np.maximum.at(pin, Es[:, 1], p0[Es[:, 0]])
pin = np.clip(pin + .9 * np.exp(-((z - 1.045) / .018) ** 2) * (np.abs(cc[:, 0]) < .25), 0, 1)
vg = sub.vertex_groups.new(name='pin')
for i in np.nonzero(pin > .02)[0]: vg.add([int(i)], float(pin[i]), 'REPLACE')
b.modifiers.new('col', 'COLLISION'); b.collision.thickness_outer = .003; b.collision.cloth_friction = 12
cl = sub.modifiers.new('cloth', 'CLOTH'); S = cl.settings; S.quality = 7; S.mass = .35; S.tension_stiffness = S.compression_stiffness = 22; S.shear_stiffness = 6; S.bending_stiffness = float(os.environ.get('BEND', 1.2)); S.air_damping = 2
S.vertex_group_mass = 'pin'; S.pin_stiffness = 1; S.shrink_min = float(os.environ.get('SHR', -.075)); cl.collision_settings.distance_min = .003; cl.collision_settings.use_self_collision = False
N = int(os.environ.get('NF', 40)); cl.point_cache.frame_end = N; sc = bpy.context.scene; sc.frame_end = N; t = time.time()
for f in range(1, N + 1): sc.frame_set(f)
print('[tela] s', time.time() - t)
hi = bpy.data.meshes.new_from_object(sub.evaluated_get(bpy.context.evaluated_depsgraph_get())); r = verts(hi)
print('[tela] desplazamiento', np.linalg.norm(r - cc, axis=1).mean(), np.linalg.norm(r - cc, axis=1).max())
pw = np.exp(-((np.abs(r[:, 0]) - .105) ** 2 + (r[:, 2] - 1.255) ** 2) / .042 ** 2) * (r[:, 1] < 0); r = smooth(r, Es, np.clip(pw * 1.4, 0, 1), 90)   # sin arrugas de polo en el pecho
sub.modifiers.clear(); setverts(sub.data, r); np.savez(WORK + '/suit.npz', idx=idx, base=c, low=r[:len(c)], hi=r, hif=np.array([list(p.vertices) for p in sub.data.polygons]))
b.modifiers.clear(); b.hide_render = suit.hide_render = True
active(sub); bpy.ops.object.shade_smooth(); sub.modifiers.new('s', 'SUBSURF').render_levels = 1
bpy.ops.wm.save_as_mainfile(filepath=WORK + '/suit.blend')
shot(WORK + '/suit_f.png', (.9, -3.2, 1.3), (0, 0, .85), samples=12); shot(WORK + '/suit_b.png', (-1.2, 3.1, 1.3), (0, 0, .85), samples=12)
