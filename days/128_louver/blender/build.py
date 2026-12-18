# Day 128 — 溝の壁を、前に浮かぶ光の輪で照らす（Cycles で焼く）
#   Blender -b --factory-startup -P days/128_louver/blender/build.py -- days/128_louver/blender/scene.blend [params.json]
# 座標：1 単位 = 画面 100 px。壁は Blender の XZ 平面（y=0）、カメラは -Y 側。three では (x, z, -y)。
import bpy, bmesh, math, sys, os, json
argv = sys.argv[sys.argv.index('--') + 1:]
OUTP = os.path.abspath(argv[0])
P = dict(
    W=15.2, H=9.8,            # 壁の大きさ（画面 14.4×9 より少し大きく）
    period=0.226,             # 溝の間隔（ref 実測 22.6 px）
    depth=0.07,               # 溝の深さ
    jump=0.012,               # 段の面の幅（ほぼ垂直）
    ring_r=5.55, ring_minor=0.05, ring_d=0.35,   # 光の輪：半径・太さ・壁からの距離
    cool=[0.70, 0.86, 1.0], cool_E=30.0, cool_dr=-0.12,
    warm=[1.0, 0.72, 0.48], warm_E=22.0, warm_dr=0.30,
    albedo=0.55,
    tiles=[2, 2], lm_res=2048,
    centerA=[0.3, 0.15], shiftB=[0.48, 0.05], scaleB=1.025,           # 状態 b：輪が少しずれて大きくなる
)
if len(argv) > 1:
    P.update(json.load(open(argv[1])))

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def mat(name, rgb, rough=0.6, emit=None, E=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = E
    return m


# ---------- 溝の壁：のこぎり刃の断面を斜め 45° に流す ----------
# 溝の横断方向 u = (x + z)/√2。各溝は「なだらかな斜面（深さ 0→depth）＋ほぼ垂直の段」
per, dep, jmp = P['period'], P['depth'], P['jump']
L = (P['W'] + P['H']) / math.sqrt(2) + 2 * per    # 回す前の帯の長さ（はみ出しは後で切る）
n = int(L / per) + 2
bm = bmesh.new()
us = []
SEG = int(P.get('seg', 8)); g = float(P.get('curve', 0.6))
if P.get('flat'):   # 背面光の拡散板：溝は three 側で「厚みの吸収」として掛ける。焼くのは平らな板に落ちる輪の光だけ
    dep = 0.0; SEG = 1
for k in range(-n // 2, n // 2 + 1):
    u0 = k * per
    for s_ in range(SEG + 1):
        f = s_ / SEG
        if P.get('profile', 'flip') == 'flip':
            # 段の直後が手前に出て（h=dep）、凸の面で奥へ沈む（h=0）→ 次の段で手前へ戻る
            h = dep * (1 - f) ** g
        else:
            h = dep * f
        us.append((u0 + f * (per - jmp), h))
vs = [-L / 2, L / 2]
rows = []
for (u, h) in us:
    row = []
    for v in vs:
        # (u, v) を 45° 回して x, z へ。y は手前が負（カメラ側へ出る）
        x = (u - v) / math.sqrt(2); z = (u + v) / math.sqrt(2)
        row.append(bm.verts.new((x, -h, z)))
    rows.append(row)
for i in range(len(rows) - 1):
    a, b = rows[i], rows[i + 1]
    bm.faces.new((a[0], b[0], b[1], a[1]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
# 法線はカメラ側（-y）を向く
for f in bm.faces:
    f.normal_update()
    if f.normal.y > 0:
        f.normal_flip()
full = bm

tx, tz = P['tiles']
wmat = mat('wall', (P['albedo'],) * 3, 0.55)
for i in range(tx):
    for j in range(tz):
        x0 = -P['W'] / 2 + P['W'] * i / tx; x1 = x0 + P['W'] / tx
        z0 = -P['H'] / 2 + P['H'] * j / tz; z1 = z0 + P['H'] / tz
        b2 = full.copy()
        for co, no in (((x0, 0, 0), (-1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, 0, z0), (0, 0, -1)), ((0, 0, z1), (0, 0, 1))):
            geom = b2.verts[:] + b2.edges[:] + b2.faces[:]
            bmesh.ops.bisect_plane(b2, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
        me = bpy.data.meshes.new(f'wall_{i}{j}')
        b2.to_mesh(me); b2.free()
        uv0 = me.uv_layers.new(name='UVMap'); uvl = me.uv_layers.new(name='lm')
        for lp in me.loops:
            co = me.vertices[lp.vertex_index].co
            uu = ((co.x - x0) / (x1 - x0), (co.z - z0) / (z1 - z0))
            uv0.data[lp.index].uv = uu
            # 焼きの縁のにじみ用に 1% 内側へ
            uvl.data[lp.index].uv = (0.005 + 0.99 * uu[0], 0.005 + 0.99 * uu[1])
        for p in me.polygons:
            p.use_smooth = abs(p.normal.y) > 0.3   # 斜面はなめらか、段の面は角
        o = bpy.data.objects.new(me.name, me); sc.collection.objects.link(o)
        me.materials.append(wmat)
        o['lm_uv'] = 'keep'; o['lm_res'] = P['lm_res']

# ---------- 光の輪（発光するトーラス）：状態 a / b ----------
def ring(name, r, minor, d, rgb, E, state, shift=(0, 0), s=1.0):
    bpy.ops.mesh.primitive_torus_add(major_radius=r * s, minor_radius=minor, major_segments=256, minor_segments=12,
                                     location=(shift[0], -d, shift[1]), rotation=(math.radians(90), 0, 0))
    o = bpy.context.active_object; o.name = name
    o.scale = (P.get('sx', 1.0), P.get('sz', 1.0), 1.0)   # 輪を楕円に（トーラスは X 軸まわりに 90° 回してあるので、局所 Y が画面の縦）
    o.data.materials.append(mat(name + '_m', (0, 0, 0), 1.0, rgb, E))
    o['bake'] = 'skip'; o['state'] = state
    return o

for st, sh, s in (('a', tuple(P['centerA']), 1.0), ('b', tuple(P['shiftB']), P['scaleB'])):
    if P.get('glow_E', 0) > 0:   # 遠めの太い輪：帯の外の広い裾（輪の近くの締まった帯とは別に）
        ring(f'glow_{st}', P['ring_r'] + P.get('glow_dr', 0.0), P['ring_minor'] * 3, P.get('glow_d', 1.2), P.get('glow_rgb', P['cool']), P['glow_E'], st, sh, s)
    ring(f'cool_{st}', P['ring_r'] + P['cool_dr'], P.get('cool_minor', P['ring_minor']), P['ring_d'], P['cool'], P['cool_E'], st, sh, s)
    ring(f'warm_{st}', P['ring_r'] + P['warm_dr'], P['ring_minor'] * 2, P.get('warm_d', P['ring_d'] * 1.4), P['warm'], P['warm_E'], st, sh, s)

# ---------- 正面の弱い面光（部屋の回り込み）：溝の内側の明暗をならす ----------
if P.get('fill_E', 0) > 0:
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -P.get('fill_d', 8.0), 0), rotation=(math.radians(90), 0, 0))
    fo = bpy.context.active_object; fo.name = 'fill'; fo.scale = (P.get('fill_w', 24), P.get('fill_w', 24) * 0.7, 1)
    fo.data.materials.append(mat('fill_m', (0, 0, 0), 1.0, P.get('fill_rgb', [0.8, 0.85, 0.95]), P['fill_E']))
    fo['bake'] = 'skip'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
sc['bake_states'] = 'a,b'
sc['world_a'] = [0.0, 0.0, 0.0, 0.0]
sc['world_b'] = [0.0, 0.0, 0.0, 0.0]
os.makedirs(os.path.dirname(OUTP), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUTP)
print('SAVED', OUTP, 'objects', len(sc.objects))
