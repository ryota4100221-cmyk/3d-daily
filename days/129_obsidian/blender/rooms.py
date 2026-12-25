# 左右の札の部屋（架空）を Cycles で描く： Blender -b --factory-startup -P rooms.py -- snow|sea 出力.png
import bpy, sys, math, random
from mathutils import Vector
kind, out = sys.argv[sys.argv.index('--')+1:][:2]; random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def mat(n, c, r=.5, noise=0, sc_=8, em=0, stretch=(1,1,1), c2=None):
    m = bpy.data.materials.new(n); m.use_nodes = True; nt = m.node_tree; b = [x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'][0]
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r
    if em: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = em
    if noise:
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs[3].default_value = stretch
        t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = sc_; t.inputs['Detail'].default_value = 8
        cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = .3; cr.color_ramp.elements[1].position = .7
        cr.color_ramp.elements[0].color = (*(c2 or [k*(1-noise) for k in c]), 1); cr.color_ramp.elements[1].color = (*c, 1)
        nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs['Vector']); nt.links.new(t.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], b.inputs['Base Color'])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .12; nt.links.new(t.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])
    return m
def box(x, y, z, sx, sy, sz, m, rz=0, bev=.01):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z), rotation=(0, 0, rz)); o = bpy.context.object; o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(location=False, rotation=False)
    if bev: b = o.modifiers.new('b', 'BEVEL'); b.width = min(bev, .45*min(sx, sy, sz)); b.segments = 3
    o.data.materials.append(m); bpy.ops.object.shade_smooth() if bev > .05 else None; return o
def cyl(x, y, z, r, d, m, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=r, radius2=r2 or r, depth=d, location=(x, y, z)); o = bpy.context.object; o.data.materials.append(m); bpy.ops.object.shade_smooth_by_angle(angle=.6); return o
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = [n for n in wd.node_tree.nodes if n.type == 'BACKGROUND'][0]
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
def look(p, t, lens): cam.location = p; cam.rotation_euler = (Vector(t)-Vector(p)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; cam.data.sensor_fit = 'VERTICAL'
def sofa(x, y, m, rz):      # 丸い背の椅子：半円筒の背＋座
    bpy.ops.mesh.primitive_torus_add(major_radius=.42, minor_radius=.13, location=(x, y, .62), rotation=(0, 0, rz)); o = bpy.context.object; o.scale = (1, 1, 2.3); o.data.materials.append(m); bpy.ops.object.shade_smooth()
    bm = o.modifiers.new('b', 'BOOLEAN'); c = box(x+.55*math.cos(rz), y+.55*math.sin(rz), .7, .7, .62, 1.6, m, rz, 0); c.hide_render = True; bm.object = c; bm.operation = 'DIFFERENCE'
    cyl(x, y, .36, .44, .26, m)
    for a in (0.8, 2.4, 3.9, 5.5): cyl(x+.3*math.cos(a), y+.3*math.sin(a), .12, .02, .24, dark)
dark = mat('dark', (.018, .015, .013), .4)
def sky(z0, z1, st, zmax=.6):        # 地平は白く、上へ青く
    nt = wd.node_tree; tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); cr = nt.nodes.new('ShaderNodeValToRGB'); mr.inputs[2].default_value = zmax
    cr.color_ramp.elements[0].color = (*z0, 1); cr.color_ramp.elements[1].color = (*z1, 1)
    nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs[2], mr.inputs[0]); nt.links.new(mr.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = st
def tub(x, y, rz, mt, leg, k=1):      # 丸く包む椅子：背の高さが前へ下がる殻＋座
    import bmesh
    me = bpy.data.meshes.new('tub'); bm = bmesh.new(); rows = []; N = 40
    for i in range(N+1):
        a = -2.25+4.5*i/N; t = abs(a)/2.25; top = .80-.22*t**2.2; rows.append([bm.verts.new((r*math.cos(a+math.pi)*k, r*math.sin(a+math.pi)*k, z*k)) for r, z in ((.34, .36), (.40, top), (.44, top+.012), (.48, top), (.40, .30))])
    for a, b in zip(rows, rows[1:]):
        for q in range(4): bm.faces.new((a[q], b[q], b[q+1], a[q+1]))
    bm.to_mesh(me); o = bpy.data.objects.new('tub', me); sc.collection.objects.link(o); o.location = (x, y, 0); o.rotation_euler = (0, 0, rz); me.materials.append(mt); m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 2
    for p in me.polygons: p.use_smooth = True
    cyl(x, y, .40*k, .40*k, .13*k, mt)
    for a in (.8, 2.35, 3.95, 5.5): cyl(x+.30*k*math.cos(a), y+.30*k*math.sin(a), .17*k, .016*k, .34*k, leg, .022*k)
if kind == 'snow':
    sky((.70, .76, .84), (.50, .61, .77), 1.0)
    floor = mat('f', (.16, .13, .10), .24, .55, 2.2); leather = mat('lea', (.27, .155, .065), .55, .35, 7); wood = mat('wo', (.12, .065, .035), .5, .5, 4, stretch=(9, 1, 1)); rug = mat('rug', (.23, .15, .08), 1, .5, 50)
    grey = mat('g', (.27, .28, .30), .9); fac = mat('fa', (.36, .36, .38), .9); win = mat('wi', (.10, .12, .15), .3); lit = mat('l', (1, .66, .34), .5, em=1.3); snow = mat('s', (.82, .86, .92), .95, .12, .8)
    pot = mat('pot', (.02, .02, .022), .5); leaf = mat('lf', (.20, .12, .04), .8); clay = mat('cl', (.42, .38, .33), .9)
    box(0, 0, -.05, 12, 7, .1, floor, bev=0); box(0, 0, 3.05, 12, 6.2, .1, wood, bev=0); box(-6, 0, 1.5, .1, 7, 3, grey, bev=0); box(6, 0, 1.5, .1, 7, 3, grey, bev=0); box(0, -3.4, 1.5, 12, .1, 3, grey, bev=0)
    for x in (-3.9, -1.62, .06, 1.9, 3.6): box(x, 3, 1.5, .10, .15, 3, dark)
    box(0, 3, .05, 12, .18, .1, dark); box(0, 3, 2.95, 12, .18, .14, dark)
    box(0, 60, -2.4, 200, 113, .2, snow, bev=0)
    bx, by = -4.2, 46                      # 遠くの庁舎：縦の柱と窓の列
    box(bx, by, 2.0, 11, 8, 9, fac, bev=0); box(bx-9, by+6, .4, 12, 6, 5, grey, bev=0)
    for i in range(12): box(bx-5.2+i*.95, by-4.15, 2.0, .22, .3, 9, fac, bev=0)
    for i in range(11):
        for j in range(6): box(bx-4.73+i*.95, by-4.02, -1.3+j*1.35, .70, .1, .85, lit if random.random() < (.55 if j < 2 else .10) else win, bev=0)
    tones = [(mat('b%d' % i, c, .95), mat('t%d' % i, t, .95)) for i, (c, t) in enumerate((((.085, .08, .08), (.72, .76, .82)), ((.17, .18, .20), (.74, .78, .84)), ((.33, .36, .40), (.76, .80, .86))))]
    def tree(x, y, H, tone, lv=5):         # 細い枝まで分かれ、上に雪が載る木
        cu, cs = [bpy.data.curves.new('t', 'CURVE') for _ in '12']
        for c, m in zip((cu, cs), tones[tone]):
            c.dimensions = '3D'; c.bevel_depth = 1; c.bevel_resolution = 0; o = bpy.data.objects.new('t', c); sc.collection.objects.link(o); c.materials.append(m)
        def br(p, d, l, r, k):
            pts = [p.copy()]; dd = d.copy()
            for _ in range(3): dd = (dd+Vector((random.gauss(0, .17), random.gauss(0, .17), random.uniform(-.04, .13)))).normalized(); pts.append(pts[-1]+dd*l/3)
            for c, off, f in ((cu, 0, 1), (cs, r*.55+.006, .95)):
                if c is cs and k > 4: continue
                s = c.splines.new('POLY'); s.points.add(3)
                for i, q in enumerate(pts): s.points[i].co = (q.x, q.y, q.z+off, 1); s.points[i].radius = max(r*f*(1-.17*i), .007 if c is cu else .017)
            if k:
                for t in range(4 if k > 1 else 5): b = pts[random.choice((1, 2, 2, 3, 3))]; br(b, (dd+Vector((random.gauss(0, .75), random.gauss(0, .75), random.uniform(-.25, .6)))).normalized(), l*random.uniform(.55, .75), r*.52, k-1)
        br(Vector((x, y, -2.4)), Vector((0, 0, 1)), H*.36, .012*H, lv)
    for a in ((1.7, 9.5, 8.6, 0), (3.6, 12, 9.5, 0), (.75, 14, 7.8, 1), (-6.6, 15, 6.2, 1), (-8.6, 18, 7.5, 1), (5.4, 15, 9, 1)): tree(*a)
    for _ in range(30): x = random.uniform(-15, 9); tree(x, random.uniform(22, 38), random.uniform(5, 8.5), 2, 4)
    tub(-1.45, .72, -.9, leather, dark, 1.15); tub(1.75, 2.05, 2.7, clay, dark, .95)
    cyl(1.02, 2.35, .19, .17, .38, pot, .22)
    pl = bpy.data.curves.new('p', 'CURVE'); pl.dimensions = '3D'; pl.bevel_depth = .006; o = bpy.data.objects.new('p', pl); sc.collection.objects.link(o); pl.materials.append(leaf)
    import bmesh
    me = bpy.data.meshes.new('lv'); bm = bmesh.new()
    for i in range(46):                    # 枯れ色の葉の鉢植え
        a, e = random.uniform(0, 6.28), random.uniform(.25, .8); p = Vector((1.55, 2.5, .55)); s = pl.splines.new('POLY'); s.points.add(5); d = Vector((math.cos(a)*e*.5, math.sin(a)*e*.5, 1))
        for q in range(6):
            s.points[q].co = (*p, 1); p = p+d*.16; d += Vector((math.cos(a)*.13, math.sin(a)*.13, -.12))
            if q > 1:
                for _ in range(5):
                    u = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(-.3, .7))).normalized()*.085; w_ = u.cross(Vector((random.random(), random.random(), 1))).normalized()*.018; c = p+Vector((random.gauss(0, .05),)*3)
                    bm.faces.new([bm.verts.new(v) for v in (c, c+u*.5+w_, c+u, c+u*.5-w_)])
    bm.to_mesh(me); o = bpy.data.objects.new('lv', me); sc.collection.objects.link(o); me.materials.append(leaf)
    cyl(1.55, 2.5, .28, .16, .55, clay, .21); box(1.45, 1.15, .012, 1.5, 1.2, .02, rug, .35, 0)
    for loc, rot, e, c, sz in (((-1, -2.9, 2.7), (52, 0, 8), 190, (1, .80, .58), 2.6), ((3.6, .3, 2.6), (30, 60, 0), 80, (1, .78, .55), 1.4)):   # 室内の灯り
        l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.color = c; l.size = sz; o = bpy.data.objects.new('a', l); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; sc.collection.objects.link(o); o.visible_glossy = False; o.visible_camera = False
    look((-1.30, -1.75, 1.5), (-.22, 3, 1.17), 22.5)
    sc.view_settings.exposure = .5
else:
    sky((.80, .88, .96), (.20, .42, .82), 1.7, .45)
    floor = mat('f', (.30, .225, .165), .10, .72, 1.7, c2=(.085, .06, .042)); wood = mat('wo', (.44, .19, .07), .42, .4, 5, stretch=(1, 9, 9)); wall = mat('w', (.80, .74, .67), .95); cl2 = mat('c2', (.72, .66, .57), .95, .1, 60); teak = mat('tk', (.22, .10, .04), .5)
    sea = mat('sea', (.010, .070, .17), .45, .5, .5, stretch=(1, .35, 1)); cloth = mat('cl', (.95, .93, .90), .95); flower = mat('fl', (.55, .17, .06), .9); green = mat('gr', (.05, .12, .03), .7)
    [n for n in cloth.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0].inputs['Transmission Weight'].default_value = .55
    box(0, 6, -.05, 9, 26, .1, floor, bev=0); box(0, 6, 3.55, 9, 26, .1, wall, bev=0); box(-4.5, 6, 1.75, .1, 26, 3.6, wall, bev=0); box(0, 19, 1.75, 9, .1, 3.6, wall, bev=0)
    box(400, 100, -9, 795, 900, .1, sea, bev=0)
    for k in range(11): box(3, -2.6+k*2, 1.75, .12, .12, 3.6, wall)
    box(3, 6, .04, .16, 26, .08, wall, bev=0)
    import bmesh
    def curtain(y0, L, x0=2.8, back=False):   # 薄い布：細かいひだの波
        me = bpy.data.meshes.new('cu'); bm = bmesh.new(); prev = None; n = int(L*110)
        for i in range(n+1):
            t = i/n; d = .055*math.sin(t*L*42+1.4*math.sin(t*9))+.02*math.sin(t*L*97); v = (y0+t*L, x0+d) if not back else (18.7+d, x0+t*L)
            a = bm.verts.new((v[1], v[0], .02)); b = bm.verts.new((v[1], v[0], 3.5))
            if prev: bm.faces.new((prev[0], a, b, prev[1]))
            prev = (a, b)
        bm.to_mesh(me); o = bpy.data.objects.new('cu', me); sc.collection.objects.link(o); me.materials.append(cloth)
        for p in me.polygons: p.use_smooth = True
    for y0, L in ((-.9, .3), (2.55, .85), (5.0, .95), (7.3, 1.0), (9.6, 1.1), (12, 1.4), (14.6, 1.5), (17, 1.5)): curtain(y0, L)
    curtain(0, 7.2, -4.4, True)
    for (x, y, L) in ((1.62, 1.75, 2.1), (.35, 6.4, 2.5), (.2, 10.6, 2.6)):
        box(x, y, .74, 1.0 if y < 3 else 1.1, L, .075, wood, bev=.012); box(x-.05, y-L*.24, .35, .62, .30, .70, wood, bev=.01); box(x-.05, y+L*.30, .35, .62, .30, .70, wood, bev=.01)
    tub(1.75, .10, 1.75, cl2, teak, .9); tub(2.45, 2.6, 3.3, cl2, teak, .9)
    for y in (5.6, 6.9): tub(1.3, y, 3.14, cl2, teak, .95); tub(-.65, y, 0, cl2, teak, .95)
    for y in (9.9, 11.2): tub(1.15, y, 3.14, cl2, teak, .95)
    box(-1.9, 13.4, .3, 2.6, 1.0, .5, cl2, 0, .1); box(-1.9, 13.9, .6, 2.6, .3, .6, cl2, 0, .1); cyl(-2.3, 12.4, .3, .4, .5, cl2)
    for _ in range(60): bpy.ops.mesh.primitive_ico_sphere_add(radius=random.uniform(.05, .11), location=(-2.3+random.gauss(0, .17), 12.4+random.gauss(0, .17), .85+random.gauss(0, .14))); bpy.context.object.data.materials.append(green)
    cyl(1.95, 2.35, .88, .045, .22, cloth, .028)
    for _ in range(34): bpy.ops.mesh.primitive_ico_sphere_add(radius=random.uniform(.012, .034), location=(1.95+random.gauss(0, .075), 2.35+random.gauss(0, .075), 1.17+random.gauss(0, .07))); bpy.context.object.data.materials.append(random.choice((flower, flower, cl2)))
    for y in (3.5, 6.5): box(.6, y, 3.49, .16, .55, .02, dark, bev=0)
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 5.5; l.angle = .02; l.color = (1, .86, .70); o = bpy.data.objects.new('s', l); o.rotation_euler = (math.radians(-22), math.radians(56), 0); sc.collection.objects.link(o)
    look((-.95, -2.35, 1.62), (1.02, 3.4, 1.24), 25)
    sc.view_settings.exposure = 1.25
sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; sc.cycles.use_denoising = True
try:
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = True
    sc.cycles.device = 'GPU'
except Exception as e: print(e)
sc.view_settings.view_transform = 'Filmic'; sc.view_settings.look = 'High Contrast'
sc.render.resolution_x, sc.render.resolution_y = 480, 680; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88; sc.render.filepath = out
bpy.ops.render.render(write_still=True)
