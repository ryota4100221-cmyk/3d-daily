# Day 127 — Blender でモデリングして glb に書き出す（課題=形）
# 実行: Blender -b -P model.py -- <out.glb>
import bpy, bmesh, math, sys, random
from mathutils import Vector, Matrix, noise

out = sys.argv[sys.argv.index('--')+1]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = 168.0
def P(px, py, d=0.0):  # 画面px → Blender (x, y=奥, z=上)。d は手前+
    return Vector(((px-720)/S, -d, (450-py)/S))

# ---------- ボトル（旋盤の断面＋ローレット＋ポンプ） ----------
TILT_Y = math.radians(-10.7)   # 上を左へ
TILT_X = math.radians(-7)      # 上を奥へ
SHOULDER = P(505, 315, 0.0)
def bottle_xf():
    return Matrix.Translation(SHOULDER) @ Matrix.Rotation(TILT_Y, 4, 'Y') @ Matrix.Rotation(TILT_X, 4, 'X')

def lathe(name, prof, seg=96, rib=None):
    """prof: [(r,z)] 下→上。rib(r,z,th)->r で半径を変調"""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    rings = []
    for (r, z) in prof:
        ring = []
        for i in range(seg):
            th = 2*math.pi*i/seg
            rr = rib(r, z, th) if rib else r
            ring.append(bm.verts.new((rr*math.cos(th), rr*math.sin(th), z)))
        rings.append(ring)
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(seg):
            j = (i+1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    # 両端を蓋
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        if ring[0].co.xy.length > 1e-4:
            f = bm.faces.new(ring[::-1] if flip else ring)
    bm.normal_update()
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = True
    return ob

def arc(r0, z0, rad, a0, a1, n):
    return [(r0+rad*math.cos(a), z0+rad*math.sin(a)) for a in [a0+(a1-a0)*k/(n-1) for k in range(n)]]

R = 0.80
ZB = -3.45
body = [(0.0, ZB), (R-0.22, ZB)] + arc(R-0.22, ZB+0.22, 0.22, -math.pi/2, 0, 8)[1:] + [(R, -0.22)]
body += arc(R-0.22, -0.22, 0.22, 0, math.pi/2, 12)[1:]
body += [(0.40, 0.0), (0.40, 0.04), (0.0, 0.04)]
ob_body = lathe('bottle_body', body)

# ローレットのカラー（細く背が高い）
collar = [(0.0, 0.0), (0.37, 0.0), (0.385, 0.02), (0.385, 0.56)] + arc(0.355, 0.56, 0.03, 0, math.pi/2, 4)[1:] + [(0.18, 0.59), (0.0, 0.59)]
def knurl(r, z, th):
    if 0.04 < z < 0.54 and r > 0.38:
        return r + 0.022*(0.5+0.5*math.cos(th*48))**2
    return r
ob_collar = lathe('bottle_collar', collar, seg=288, rib=knurl)

# ポンプ：細いステム＋小さな頭＋左へ長いノズル
stem = [(0.0, 0.55), (0.17, 0.55), (0.17, 0.98), (0.0, 0.98)]
ob_stem = lathe('pump_stem', stem, seg=48)
head = [(0.0, 0.95), (0.30, 0.95)] + arc(0.26, 0.99, 0.04, -math.pi/2, 0, 4)[1:] + [(0.30, 1.13)]
head += arc(0.25, 1.13, 0.05, 0, math.pi/2, 5)[1:] + [(0.0, 1.18)]
ob_head = lathe('pump_head', head, seg=96)
cu = bpy.data.curves.new('nozzle', 'CURVE'); cu.dimensions = '3D'
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(1)
for bp, co in zip(sp.bezier_points, [(-0.1, 0, 1.10), (-0.95, 0, 1.08)]):
    bp.co = co; bp.handle_left_type = bp.handle_right_type = 'AUTO'
cu.bevel_depth = 0.055; cu.bevel_resolution = 6; cu.use_fill_caps = True
ob_noz = bpy.data.objects.new('pump_nozzle', cu); bpy.context.collection.objects.link(ob_noz)
bpy.context.view_layer.objects.active = ob_noz; ob_noz.select_set(True)
bpy.ops.object.convert(target='MESH'); ob_noz.select_set(False)
ob_noz.data.name = 'pump_nozzle'
for o in (ob_body, ob_collar, ob_stem, ob_head, ob_noz):
    o.data.transform(bottle_xf())
# ポンプの部品を1つに
bpy.ops.object.select_all(action='DESELECT')
for o in (ob_head, ob_noz, ob_stem): o.select_set(True)
bpy.context.view_layer.objects.active = ob_head
bpy.ops.object.join(); ob_head.name = 'bottle_pump'

def axis_pt(z, r=0.0, th=0.0):
    return bottle_xf() @ Vector((r*math.cos(th), r*math.sin(th), z))

# ---------- ジェル ① 流れる膜（縁が太る断面の掃引＋折れ）----------
ctrl = [  # px, py, 奥行き(手前+), 半幅px  — 左下→右上へ 50° で立ち上がり、右で寝る S 字
    (600, 470, -0.05, 360),
    (760, 360, -0.25, 360),
    (900, 250, -0.60, 380),
    (1040, 235, -0.80, 400),
    (1220, 210, -0.65, 400),
    (1420, 190, -0.50, 360),
    (1650, 220, -0.40, 340),
    (1850, 240, -0.30, 330),
]
def catmull(pts, t):
    n = len(pts)-1; f = t*n; i = min(int(f), n-1); u = f-i
    p0 = pts[max(i-1, 0)]; p1 = pts[i]; p2 = pts[i+1]; p3 = pts[min(i+2, n)]
    return tuple(0.5*((2*p1[k]) + (-p0[k]+p2[k])*u + (2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*u*u + (-p0[k]+3*p1[k]-3*p2[k]+p3[k])*u**3) for k in range(len(p1)))

NU, NS = 200, 140
me = bpy.data.meshes.new('gel_sheet'); bm = bmesh.new(); grid = []
for iu in range(NU+1):
    u = iu/NU
    px, py, d, hw = catmull(ctrl, u)
    c = P(px, py, d)
    a = P(*catmull(ctrl, min(u+0.004, 1))[:3]); b = P(*catmull(ctrl, max(u-0.004, 0))[:3])
    T = (a-b).normalized()
    depth = Vector((0, -1, 0))
    perp = T.cross(depth).normalized()          # 画面内で流れに直交
    tw = 0.2 + 0.85*math.sin(math.pi*1.2*u)**2   # ねじれ（見える幅が変わる）
    Wv = (perp*math.cos(tw) + depth*math.sin(tw)).normalized()
    N = T.cross(Wv).normalized()
    half = hw/S*1.18
    ring = []
    for js in range(NS):
        s = 2*math.pi*js/NS
        a_ = math.cos(s)                        # -1..1 幅方向
        # 断面の厚み：膜は薄く、縁は丸く太る。上の縁（a_<0）のほうが太い
        rim = 0.40 if a_ < 0 else 0.42
        th = 0.24 + rim*abs(a_)**6
        # 折れ：幅方向に2つの山、流れに沿って位相が進む
        fold = (0.62*math.sin(1.2*a_*math.pi + 3.5*u) + 0.28*math.sin(2.6*a_*math.pi - 2.0*u)) * (1-a_*a_)**0.5 * min(1, u*4)
        # 流れに沿う細い稜（幅方向に 6 と 13 周期、位相は流れに沿ってゆっくり進む）
        rid = (0.0*math.sin(5*math.pi*a_ + 2.2*u + 1.3*math.sin(3*u))) * (1-a_*a_)**0.7 * min(1, u*3)
        fold += rid
        # 縁は手前へ巻く
        curl = 0.45*max(0, -a_)**3 - 0.10*max(0, a_)**3
        w = a_*half*(1 + 0.12*math.sin(9*u + a_*2))*(0.68 if a_ > 0 else 1.0)
        p = c + Wv*w + N*(fold + curl + th*math.sin(s))
        # 根元（u小）は細くまとめてボトルに抱きつかせる
        ring.append(bm.verts.new(p))
    grid.append(ring)
for a, b in zip(grid[:-1], grid[1:]):
    for i in range(NS):
        j = (i+1) % NS
        bm.faces.new((a[i], a[j], b[j], b[i]))
bm.faces.new(grid[0][::-1]); bm.faces.new(grid[-1])
bm.normal_update(); bm.to_mesh(me); bm.free()
ob_sheet = bpy.data.objects.new('gel_sheet', me); bpy.context.collection.objects.link(ob_sheet)

# ---------- ジェル ② ボトルを包む塊（メタボール）----------
mb = bpy.data.metaballs.new('gel_jacket'); mb.resolution = 0.05; mb.threshold = 0.6
ob_mb = bpy.data.objects.new('gel_jacket', mb); bpy.context.collection.objects.link(ob_mb)
def ball(co, r, kind='BALL', sx=1, sy=1, sz=1, rot=None):
    e = mb.elements.new(); e.type = kind; e.co = co; e.radius = r
    if kind == 'ELLIPSOID': e.size_x, e.size_y, e.size_z = sx, sy, sz
    if rot: e.rotation = rot
    return e
# 左の瘤と上の盛り上がり
for (px, py, d, r) in [(700, 640, -0.6, 0.34), (760, 520, -0.7, 0.36), (640, 300, -0.4, 0.26), (660, 420, -0.5, 0.30), (630, 560, -0.5, 0.30)]:
    ball(P(px, py, d), r)
# 殻の左の瘤と垂れ（殻の厚みのムラ。殻と重なる位置に置き、リメッシュで溶かす）
_bulges = [(-0.5, 0.30), (-1.6, 0.26), (-2.7, 0.30), (0.5, 0.22)]
_BL = []
for (zz, rr) in _bulges:
    _BL.append((zz, rr))
# 下の滴の連なり（右下）
for (px, py, r) in [(905, 870, 0.20), (930, 830, 0.15), (955, 800, 0.10)]:
    ball(P(px, py, 0.6), r)
for (zz, rr) in _BL:   # 左（th=π）の縁から少し外へ
    ball(axis_pt(zz, R + 0.30, math.pi + 0.35), rr*1.3)
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
ob_mb.select_set(True); bpy.context.view_layer.objects.active = ob_mb
bpy.ops.object.convert(target='MESH')
ob_jk = bpy.context.view_layer.objects.active


# ---------- ジェル ②' ボトルを包む殻（ボトルの断面＋厚み、角度と高さで厚みが変わる）----------
def bottle_r(z):
    if z < ZB: return 0.0
    if z < -0.30: return R
    if z < 0.0: return 0.58 + 0.22*math.sqrt(max(0, 1-((z+0.22)/0.22)**2))
    if z < 0.59: return 0.39
    if z < 1.18: return 0.30
    return 0.0
def sstep(a, b, x):
    t = min(1, max(0, (x-a)/(b-a))); return t*t*(3-2*t)
# 殻＝ボトルを丸ごと包む「先細りのカプセル」。胴では R＋厚み、肩から上はなめらかに細り、ポンプとノズルを包んで丸く閉じる。
# 段（唇・棚）は作らない：左は胴の下まで一続き、前は薄く、右は膜の根元へ。
SEG, ZN = 96, 160
z0, z1 = ZB-0.35, 1.66
ZT = 1.22   # 頭の丸みが始まる高さ
me = bpy.data.meshes.new('gel_shell'); bm = bmesh.new(); rings = []
for iz in range(ZN+1):
    z = z0 + (z1-z0)*iz/ZN
    ring = []
    for k in range(SEG):
        th = 2*math.pi*k/SEG
        cx, sy = math.cos(th), math.sin(th)
        front = max(0, -sy); left = max(0, -cx); back = max(0, sy); right = max(0, cx)
        n1 = noise.noise(Vector((cx*0.9, sy*0.9, z*0.55)))
        n3 = noise.noise(Vector((cx*0.6+3, sy*0.6, z*0.9)))   # 大きな瘤（左と後ろで強い）
        n2 = noise.noise(Vector((cx*2.2, sy*2.2, z*1.6+4)))
        # 胴の厚み：左に厚く（0.30）、前は薄く
        t_body = 0.04 + 0.26*left**1.3 + 0.08*back + 0.05*right - 0.02*front + (1-0.8*front)*(0.10*n1 + 0.03*n2) + (left+0.6*back)*0.30*n3
        t_body += 0.30*right**2*sstep(-2.6, -1.6, z)*(1-sstep(0.2, 0.9, z))   # 右は膜の根元へ太る
        # 頭の半径：左（ノズル側）へ張り出す
        r_head = 0.40 + 0.52*left**1.2 + 0.08*back + 0.08*right + 0.24*right*(1-sstep(0.9, 1.3, z)) + 0.18*left*sstep(0.6, 1.0, z) + 0.08*n1 + 0.10*left*n3
        w = sstep(-0.55, 0.75, z)
        r = (R + max(t_body, 0.03))*(1-w) + r_head*w
        # 頭を丸く閉じる（楕円の肩）
        zt = ZT + 0.10*left - 0.14*right       # 頭の上はノズル側（左）が高く、右へ下がる
        ztop = 1.40 + 0.12*left - 0.16*right
        if z > zt:
            q = (z-zt)/(ztop-zt); r *= math.sqrt(max(0, 1-min(q, 1.0)**2.2))
        # 底：胴の底を包んで丸く閉じる
        if z < ZB+0.15:
            q = (ZB+0.15-z)/(ZB+0.15-z0); r *= math.sqrt(max(0, 1-q**2))
        ring.append(bm.verts.new(axis_pt(z, max(r, 0.0), th)))
    rings.append(ring)
for a, b in zip(rings[:-1], rings[1:]):
    for k in range(SEG):
        j = (k+1) % SEG
        bm.faces.new((a[k], a[j], b[j], b[k]))
bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); bm.normal_update(); bm.to_mesh(me); bm.free()
ob_shell = bpy.data.objects.new('gel_shell', me); bpy.context.collection.objects.link(ob_shell)

# 膜と塊を1つにして体積で溶かし合わせる
bpy.ops.object.select_all(action='DESELECT')
ob_sheet.select_set(True); ob_jk.select_set(True); ob_shell.select_set(True); bpy.context.view_layer.objects.active = ob_sheet
bpy.ops.object.join()
gel = ob_sheet; gel.name = 'gel'
m = gel.modifiers.new('rm', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.022; m.use_smooth_shade = True
bpy.ops.object.modifier_apply(modifier='rm')
m = gel.modifiers.new('sm', 'CORRECTIVE_SMOOTH'); m.iterations = 40; m.smooth_type = 'LENGTH_WEIGHTED'; m.use_only_smooth = True
bpy.ops.object.modifier_apply(modifier='sm')
# 揺らぎ（低周波の変位）
tex = bpy.data.textures.new('wob', 'CLOUDS'); tex.noise_scale = 1.1
m = gel.modifiers.new('dp', 'DISPLACE'); m.texture = tex; m.strength = 0.008; m.mid_level = 0.5
bpy.ops.object.modifier_apply(modifier='dp')
m = gel.modifiers.new('dc', 'DECIMATE'); m.ratio = 0.18
bpy.ops.object.modifier_apply(modifier='dc')
for p in gel.data.polygons: p.use_smooth = True

# ---------- ジェルの中の気泡 ----------
bm = bmesh.new()
for k in range(520):
    u = random.random(); a_ = random.uniform(-0.85, 0.85)
    px, py, d, hw = catmull(ctrl, u)
    if px > 1500 or px < 620: continue
    c = P(px + random.uniform(-30, 30), py + a_*hw*0.9, d + random.uniform(-0.15, 0.25))
    r = 0.010 + 0.06*random.random()**4
    mat = Matrix.Translation(c) @ Matrix.Diagonal((r, r, r*random.uniform(0.8, 1.3), 1))
    bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=1.0, matrix=mat)
meb = bpy.data.meshes.new('gel_bubbles'); bm.to_mesh(meb); bm.free()
ob_b = bpy.data.objects.new('gel_bubbles', meb); bpy.context.collection.objects.link(ob_b)
for p in meb.polygons: p.use_smooth = True

for o in bpy.context.scene.objects:
    if o.type == 'MESH':
        print(o.name, len(o.data.vertices), len(o.data.polygons))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=False,
                          export_materials='NONE', export_normals=True)
print('WROTE', out)
