# Day 129 — 黒曜石の面割りを数式で彫り、PBR の組（法線・陰・艶/つや消し・色・深み）と形（変位）を書き出す
#   python3 sculpt/relief.py public
# 手順：①割れ面ごとに「向き（勾配）」を決める ②ポアソン方程式で1枚の連続した高さに統合 ③稜・段・流れ筋を足す
#       ④高さから法線・くぼみの陰・鍵光の落ち影を計算。再現元の画素は一切使わない（面割りの配置だけ目で合わせた）
import sys, os, numpy as np
from PIL import Image, ImageDraw
OUT = sys.argv[1]; S = 2.0; X0, Y0, W, H = 360, 380, 720, 600
w, h = int(W*S), int(H*S)
X, Y = np.meshgrid(X0 + (np.arange(w)+.5)/S, Y0 + (np.arange(h)+.5)/S)
X = X.astype(np.float32); Y = Y.astype(np.float32)

def hsh(i, j, s):
    n = (i.astype(np.int64)*374761393 + j.astype(np.int64)*668265263 + s*1442695041) & 0xffffffff
    n = ((n ^ (n >> 13))*1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff).astype(np.float32)/65535
def vn(x, y, s=0):
    i, j = np.floor(x), np.floor(y); f, g = x-i, y-j
    f = f*f*f*(f*(f*6-15)+10); g = g*g*g*(g*(g*6-15)+10)
    a = hsh(i, j, s); b = hsh(i+1, j, s); c = hsh(i, j+1, s); d = hsh(i+1, j+1, s)
    return (a+(b-a)*f+(c-a)*g+(a-b-c+d)*f*g)*2-1
def fbm(x, y, o=5, s=0, gain=.5):
    r = 0; a = 1; t = 0
    for k in range(o):
        r = r+a*vn(x, y, s+k*17); t += a; a *= gain; x, y = x*1.9+y*.35+3.1, y*1.9-x*.35+7.7
    return r/t
def ridged(x, y, o=5, s=0, gain=.5):
    r = 0; a = 1; t = 0
    for k in range(o):
        r = r+a*(1-np.abs(vn(x, y, s+k*17))*2); t += a; a *= gain; x, y = x*2.03, y*2.03+5.3
    return r/t
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
fx = np.fft.fftfreq(w*2)[None, :w+1]; fy = np.fft.fftfreq(h*2)[:, None]
def _fft(a, sg):                       # 端は鏡映
    H_, W_ = a.shape; p = np.pad(a, ((0, H_), (0, W_)), mode='symmetric')
    g = np.exp(-2*np.pi**2*sg**2*(np.fft.rfftfreq(2*W_)[None]**2+np.fft.fftfreq(2*H_)[:, None]**2))
    return np.fft.irfft2(np.fft.rfft2(p)*g, s=(2*H_, 2*W_))[:H_, :W_].astype(np.float32)
def blur(a, sig):                      # 小さいぼかしは直接、大きいぼかしは 1/4 に縮めて
    a = np.asarray(a, np.float32); sg = sig*S
    if sg <= 2.5:
        r = int(np.ceil(3*sg)); k = np.exp(-.5*(np.arange(r+1)/sg)**2); k = (k/(2*k.sum()-k[0])).astype(np.float32)
        p = np.pad(a, ((r, r), (0, 0)), mode='symmetric'); o = p[r:r+h]*k[0]
        for i in range(1, r+1): o += k[i]*(p[r-i:r-i+h]+p[r+i:r+i+h])
        p = np.pad(o, ((0, 0), (r, r)), mode='symmetric'); o = p[:, r:r+w]*k[0]
        for i in range(1, r+1): o += k[i]*(p[:, r-i:r-i+w]+p[:, r+i:r+i+w])
        return o
    if sg < 10: return _fft(a, sg)
    q = _fft(a.reshape(h//4, 4, w//4, 4).mean((1, 3)), sg/4)
    return np.asarray(Image.fromarray(q).resize((w, h), Image.BICUBIC), np.float32)
def poly(pts, soft=.5, warp=0, wl=14, seed=0):   # 縁を割れ肌で揺らした面の印
    k = 2; im = Image.new('L', (w, h)); ImageDraw.Draw(im).polygon([((x-X0)*S, (y-Y0)*S) for x, y in pts], fill=255)
    a = np.asarray(im, np.float32)/255
    if warp:
        dx = warp*fbm(X/wl, Y/wl, 4, 300+seed, .6); dy = warp*fbm(X/wl, Y/wl, 4, 400+seed, .6)
        ix = np.clip(((X+dx-X0)*S).astype(int), 0, w-1); iy = np.clip(((Y+dy-Y0)*S).astype(int), 0, h-1); a = a[iy, ix]
    return np.clip(blur(a, soft), 0, 1)

# 周回を速くする：同じ引数のノイズは /tmp に置いて使い回す（引数が変われば作り直し）
import hashlib
CD = '/tmp/d129-noise'; os.makedirs(CD, exist_ok=True)
def memo(f):
    def g(x, y, o=5, s=0, gain=.5):
        k = hashlib.md5(np.ascontiguousarray(x[::37, ::41]).tobytes()+np.ascontiguousarray(y[::37, ::41]).tobytes()+repr((f.__name__, x.shape, o, s, gain)).encode()).hexdigest()
        q = f'{CD}/{k}.npy'
        if os.path.exists(q): return np.load(q)
        r = f(x, y, o, s, gain).astype(np.float32); np.save(q, r); return r
    return g
fbm = memo(fbm); ridged = memo(ridged)
def height(ang, wu, wv, o, sd, g=.5, wp=5, kind=None):   # ang 度に伸びた割れ肌の高さ
    c, q = np.cos(np.radians(ang)), np.sin(np.radians(ang)); u = X*q+Y*c+wp*fbm(X/55, Y/55, 4, sd+1)
    return (kind or fbm)(u/wu, (X*c-Y*q)/wv, o, sd, g)

# ---- 面割り（画面 px）----
SIL = [(472,505),(510,472),(542,437),(580,412),(620,414),(650,406),(680,399),(740,405),(815,416),(832,413),(870,412),(912,409),(945,420),(987,437),(1027,452),
       (1037,495),(1052,540),(1054,590),(1045,655),(1030,708),(1023,755),(1023,808),(1012,900),(1000,990),(500,990),(487,900),(470,868),(451,844),(423,816),(414,794),(401,760),(395,730),(387,700),(385,665),(390,640),(395,600),(407,565),(430,535)]
LIP = [(520,612),(540,620),(585,630),(620,615),(692,602),(720,595),(752,581),(802,577),(840,555),(880,537),(920,520),(950,500),(987,481)]
sil = poly(SIL, .45, 3.2, 22)
C = poly([(570,395),(1040,380),(1000,470)]+LIP[::-1]+[(535,560),(566,515),(568,455)], .5, 4, 18, 1)
G = poly([(892,395),(892,422),(920,450),(955,470),(988,481),(990,462),(1060,452),(1060,380)], .5, 4, 20, 2)
S1 = poly([(476,480),(474,507),(478,540),(480,600),(451,645),(425,672),(410,692),(404,730),(360,730),(360,480)], .7, 4, 40, 3)
S1b = poly([(620,395),(575,437),(520,478),(486,500),(472,510),(440,500),(560,395)], .6, 4, 40, 4)*0.9
S2 = poly([(640,392),(572,440),(540,467),(512,490),(510,540),(495,580),(490,615),(472,660),(444,712),(455,712),(501,672),(520,650),(536,615),(556,565),(567,515),(568,456),(628,413)], .7, 4, 40, 5)
S3 = poly([(560,570),(541,612),(533,650),(505,690),(480,708),(500,700),(532,674),(541,640),(546,615),(556,590)], .5, 5, 14, 6)
B = poly([(395,728),(410,722),(451,716),(501,698),(532,674),(566,694),(594,716),(616,748),(637,808),(651,844),(669,880),(690,1000),(470,1000),(455,880),(440,835),(380,800)], .6, 4, 40, 7)
F = poly([(993,655),(966,694),(948,716),(916,733),(890,762),(901,780),(887,787),(858,833),(840,858),(801,876),(776,900),(740,990),(1060,990),(1060,640),(1012,640)], .7, 11, 40, 8)
Es = poly([(987,455),(989,490),(992,530),(1000,565),(999,602),(991,620),(993,660),(1012,690),(1080,690),(1080,440)], .5, 5, 16, 9)

def scoops(area, n, rmin, rmax, sx, sy, rot, seed, warp=9):
    # 貝殻状断口：球のえぐれを重ね、いちばん深いものを取る＝えぐれ同士の境が鋭い稜になる
    rg = np.random.default_rng(seed); o = np.zeros((h, w), np.float32)
    qx = X+warp*fbm(X/38, Y/38, 4, seed+1); qy = Y+warp*fbm(X/38, Y/38, 4, seed+2)
    ys, xs = np.nonzero(area[::8, ::8] > .4)
    for k in range(n):
        i = rg.integers(len(xs)); cx0, cy0 = X0+xs[i]*8/S, Y0+ys[i]*8/S; R = rmin+(rmax-rmin)*rg.random()**1.8
        dx, dy = qx-cx0, qy-cy0; an = rot+rg.normal()*.35; u = (dx*np.cos(an)+dy*np.sin(an))/sx; v = (-dx*np.sin(an)+dy*np.cos(an))/sy
        t = 1-(u*u+v*v)/(R*R); tilt = (u*rg.normal()+v*rg.normal())*.12
        o = np.minimum(o, np.where(t > 0, -R*(.16+.16*rg.random())*t+tilt*np.clip(t*3, 0, 1), 0))
    return o

# ---- 流れの座標 ----
cy = [380,412,440,490,540,600,660,715,760]; cx = [660,617,572,562,545,522,492,447,425]
a2 = X-np.interp(Y, cy, cx).astype(np.float32)
lipy = np.interp(X, [p[0] for p in LIP], [p[1] for p in LIP]).astype(np.float32)
dl = lipy-Y                                # 稜からの高さ（上が正）

# ---- 勾配（法線の傾き tx,ty：右・上が正）----
tx = np.zeros((h, w), np.float32); ty = np.zeros_like(tx)
def put(m, gx, gy):
    global tx, ty
    tx = tx*(1-m)+gx*m; ty = ty*(1-m)+gy*m
put(np.ones_like(tx), .02+.0*X, -.16+.05*fbm(X/170, Y/120, 3, 21))        # 暗い前面
# D の中の浅い段（紫に光る小さな面）
for (px, py, sx, sy, an, amp) in [(884,613,54,12,-.05,.54),(915,545,70,7,-.28,.36),(955,575,40,5,-.2,.22)]:
    u = (X-px)*np.cos(an)+(Y-py)*np.sin(an); v = -(X-px)*np.sin(an)+(Y-py)*np.cos(an)
    m = ss(1.12, .85, np.abs(u-v*1.1)/sx+.18*fbm(X/20, Y/8, 4, 33))*ss(1.05, .92, v/sy+.10*fbm(X/14, Y/7, 4, 35))*ss(-1.2, -.2, v/sy+.35*fbm(X/25, Y/7, 4, 36)); ty += amp*m*(.75+.5*fbm(X/7, Y/4, 3, 37)); tx += .08*m
# C：下の縁へ向かって上を向く、ゆるい鉢。右中ほどがいちばん強い
wv = 13*fbm(X/90, Y/60, 4, 41)
hgt = np.interp(X, [540, 600, 650, 700, 750, 800, 850, 900, 950, 990], [30, 26, 30, 48, 68, 82, 86, 58, 26, 10]).astype(np.float32); lobe = np.clip(hgt/86, 0, 1)
ramp = ss(1.75, .15, (np.clip(dl, 0, None)+wv)/hgt)
cty = -.10+.60*ramp*(.70+.30*lobe)+.13*fbm(X/80, Y/55, 4, 43)+.13*fbm(X/70, (Y+X*.33)/22, 4, 1205)*ramp
ctx = .02+.16*fbm(X/90, Y/70, 4, 47); rp = ridged((Y+X*.40+9*fbm(X/45, Y/35, 4, 951))/15, X/95, 5, 953, .55); cty = cty+.22*(rp-.35)*ramp*(1-.4*lobe)
# 左の浅いえぐれと、上の縁の小さな剥離
d1 = np.hypot((X-665)/95, (Y-520)/80); cty += .20*ss(1, .55, d1)*(Y-520)/80; ctx += .22*ss(1, .55, d1)*(X-665)/95
for (px, py, r, k) in [(720,440,60,.5),(790,430,55,.62),(850,425,50,.6),(905,445,34,.5),(640,440,45,.4),(590,570,55,.40),(560,600,40,.45)]:
    d = np.hypot(X-px, (Y-py)*1.5)/r+.25*fbm(X/30, Y/22, 4, int(px)); m = ss(1, .8, d); cty = cty+m*k*(np.clip(d, 0, 1)**2)*(Y-py)*1.5/r; ctx = ctx+m*k*.5*(X-px)/r
WASH = np.zeros((h, w), np.float32)
for (px, py, rx, ry, k_) in [(582,588,50,34,1.),(602,545,34,34,.4),(655,505,62,26,.45),(716,428,46,15,.7),(800,436,44,20,1.),(846,424,26,13,.9),(905,452,16,7,.9),(958,468,34,7,.55),(700,470,60,22,.3)]:
    d = np.hypot((X-px)/rx, (Y-py-.25*(px-X))/ry)+.75*fbm(X/26, Y/14, 5, int(px)+7, .6); WASH = np.maximum(WASH, k_*ss(1.05, .25, d))
wn = fbm(X/17+Y/40, Y/9, 5, 1201, .6); cty = cty*(1-WASH)+(.43+.55*wn)*WASH; ctx = ctx*(1-WASH)+.35*fbm(X/14, Y/12, 4, 1203)*WASH
put(C, ctx, cty)
put(G, .16+.14*fbm(X/50, Y/50, 3, 51), -.12+.22*fbm(X/40, Y/30, 4, 52))
# 左の皮：大きくなめらかな面＋流れに沿う細い筋。面の明るさは鍵光の向き(LX,LY)への傾き sl で指定する
LX, LY = .73, .68
def aniso(ang, wu, wv, o, sd, g=.5, wp=5):     # ang 度の向きに伸びた筋
    c, q = np.cos(np.radians(ang)), np.sin(np.radians(ang)); W1 = wp*fbm(X/60, Y/60, 3, sd+1)
    u, v = X*q+Y*c+W1, X*c-Y*q
    a = fbm(u/wu, v/wv, o, sd, g); 
    return a if wu > 5 else (a*(.25+1.1*ss(-.35, .45, fbm(u/11, v/45, 3, sd+5)))+.45*fbm(u/(wu*2.7), v/(wv*.7), 3, sd+7)*ss(-.3, .4, fbm(X/19, Y/19, 3, sd+9)))
s1n = aniso(44, 20, 95, 3, 601); s1f = aniso(42, 2.1, 26, 4, 611, .6)
s2n = fbm((a2+6*fbm(X/70, Y/90, 3, 127))/17, Y/170, 3, 621); s2f = fbm((a2+5*fbm(X/45, Y/60, 4, 101))/2.0, Y/34, 4, 631, .6)
def lin(p0, v0, p1, v1):                       # 2点の間で直線的に変わる場
    dx, dy = p1[0]-p0[0], p1[1]-p0[1]; t = np.clip(((X-p0[0])*dx+(Y-p0[1])*dy)/(dx*dx+dy*dy), -.15, 1.15); return v0+(v1-v0)*t
sl1 = .30+.38*s1n
sl2 = .46+.010*np.clip(a2, -45, 5)+.42*s2n
# 重なる薄い層：流れを横切る向きに鋸の歯。段の先は薄く光り、奥は次の層の影へ沈む
def flakes(c, per, sd):
    p = c/per+.9*fbm(c/38, Y/75, 4, sd, .5); k = np.floor(p); f = p-k
    amp = .35+.65*hsh(k.astype(np.int64), k.astype(np.int64)*0+3, sd); return f, amp*ss(-.35, .25, fbm(X/45, Y/60, 3, sd+9))
fk2, fa2 = flakes(a2+6*fbm(X/70, Y/90, 3, 127), 17, 911); fa2 = fa2*(.45+.55*ss(520, 610, Y))
dcr = X*.70+Y*.72; fk1, fa1 = flakes(dcr+10*fbm(X/60, Y/60, 3, 921), 25, 923)
sl2 = sl2+fa2*(1.15*fk2**1.5-.62); sl1 = sl1+fa1*(.95*fk1**1.6-.50)
EDG = np.maximum(S2*fa2*ss(.80, .97, fk2), np.maximum(S1, S1b)*fa1*.8*ss(.84, .98, fk1))
mS1 = np.maximum(S1, S1b); S1o, S2o, S3o = S1.copy(), S2.copy(), S3.copy(); SK = np.zeros((h, w), np.float32)
def skin(m, v): global SK; SK = SK*(1-m)+v*m
skin(mS1, sl1); skin(S2, sl2); skin(S3, .45+0*X)
put(np.maximum(mS1, np.maximum(S2, S3)), .03+0*X, -.12+.10*fbm(X/60, Y/60, 3, 651))      # 皮の下のガラスは平ら
put(B, .06+.0016*(X-530)+.10*fbm((X+Y*.45)/60, (Y-X*.6)/200, 3, 71), .10-.0009*(Y-780))
put(F, .10+.0022*(X-930)+.18*fbm(X/70, Y/70, 3, 81), .10+.25*fbm(X/60, Y/45, 3, 83))
put(Es, .30+0*X, .02+0*X)
# 右下の岩：割れ面ごとに (輪郭, 点0, 明0, 点1, 明1, 筋の向き, 筋の強さ, 色の冷たさ)。明＝鍵光へ向く傾き
FL = [([(700,1000),(776,902),(800,872),(842,858),(858,885),(866,1000)], (826,862),1.0,(838,888),-.12, 30,.6, .8),
      ([(842,860),(868,840),(873,868),(860,888),(866,1000),(910,1000),(900,890)], (858,850),1.0,(868,905),.35, 60,.7, .5),
      ([(857,846),(866,812),(880,798),(893,828),(907,862),(903,895),(912,1000),(896,1000),(880,885),(868,866)], (866,820),.02,(890,900),-.22, 82,1.5, .75),
      ([(878,806),(890,783),(930,772),(965,782),(985,800),(966,850),(945,874),(925,900),(905,1000),(900,895),(906,860),(893,826)], (915,782),.38,(930,870),-.42, 12,.9, 1.),
      ([(893,819),(915,822),(938,829),(966,828),(968,846),(940,842),(918,836),(901,836)], (920,818),.75,(925,842),1.05, 8,.7, .55),
      ([(884,764),(905,742),(949,714),(955,745),(960,772),(982,800),(940,782),(900,774)], (915,732),.62,(935,768),-.12, 36,.7, .15),
      ([(1080,775),(1012,790),(985,812),(955,850),(930,880),(905,912),(885,1000),(1080,1000)], (930,870),.42,(1010,850),.40, 46,1.0, .45),
      ([(994,655),(966,692),(949,714),(943,750),(950,772),(962,790),(990,770),(998,700)], (955,720),.92,(975,760),.60, 52,.7, .1),
      ([(995,664),(1012,694),(1024,700),(1016,765),(1008,785),(972,816),(962,786),(951,757),(966,727),(984,692)], (992,700),-.42,(984,796),.88, 62,.8, .25)]
BEV = 1.; FHD = np.zeros((h, w), np.float32); FSH = np.zeros((h, w), np.float32); FCOOL = np.zeros((h, w), np.float32); Fline = np.zeros((h, w), np.float32)
dgu = X*.70+Y*.72                                # 斜めの尾根を横切る向き
for k, (pts, p0, v0, p1, v1, an, am, cool) in enumerate(FL):
    m = poly(pts, (1.6, 1.2, 2.2, 2.0, 1.6, 2.4, 1.6, .6, .8)[k], 7, 26, 500)*F
    g_y, g_x = np.gradient(blur(m, 5)); g_y2, g_x2 = np.gradient(blur(m, 1.6))
    q = lin(p0, v0, p1, v1)+BEV*S*(9*(-g_x*LX+g_y*LY)+1.6*(-g_x2*LX+g_y2*LY))+.24*fbm(X/26, Y/22, 4, 520+k)
    if k == 6: q += 2.3*fbm((dgu+7*fbm(X/50, Y/50, 3, 777))/21, (X-Y)/330, 3, 778, .45)
    hk = am*(1.5*height(an, 9, 50, 5, 1700+k*20, .48, 9, ridged)*(.3+1.4*ss(-.25, .4, fbm(X/24, Y/24, 3, 1900+k)))+1.6*fbm(X/15, Y/12, 5, 560+k, .5)+.38*height(an, 1.9, 22, 3, 705+k*20, .55))
    if k == 6: hk += 6.5*ridged((dgu+9*fbm(X/45, Y/45, 4, 1777))/34, (X-Y)/260, 2, 1778, .4)
    FHD = FHD*(1-m)+hk*m
    FSH = np.maximum(FSH, 1.5*blur(m, 9)*(k > 0))*(1-m); put(m, LX*q, LY*q); skin(m, q); FCOOL = FCOOL*(1-m)+cool*m
    e = np.clip(blur(m, 1.1), 0, 1); Fline = np.maximum(Fline*(1-m), m*ss(.98, .62, e)*(.35+.65*ss(-.2, .3, fbm(X/16, Y/16, 3, 790+k))))
# 右の縁を縦に走る砂色の帯
STR = poly([(1028,452),(1080,452),(1080,700),(1034,840),(1016,836),(1006,776),(1011,706),(1020,652),(1026,615),(1019,585),(1034,545),(1036,505)], .7, 9, 26, 12)
sst = .50+.5*aniso(80, 9, 90, 3, 811)
put(STR, LX*sst, LY*sst); skin(STR, sst)
# 右の縁：黒いガラスから縦に裂けた砂色の薄片
slv = height(80, 9, 46, 4, 1301, .55, 12)+.30*height(74, 3.2, 26, 3, 1311, .6)
SLV = ss(.15, .23, slv-.07*ss(570, 520, Y)+.013*(X-1022)+.16*ss(560, 660, Y)-.30*ss(1003, 990, X))*Es*(1-STR)
g_y, g_x = np.gradient(blur(SLV, 1.8)); skin(SLV, .62+S*3.8*(-g_x*LX+g_y*LY)+.8*slv)
def _sc(k, f):                                  # えぐれも /tmp に置いて使い回す
    q = f'{CD}/{k}.npy'
    if not os.path.exists(q): np.save(q, f())
    return np.load(q)
scE = _sc('scE35', lambda: scoops(Es, 60, 9, 30, .55, 2.0, .10, 95, 6)); scC = _sc('scC35', lambda: scoops(np.maximum(C*(Y < lipy-60), G), 26, 14, 52, 1.5, .8, .25, 105))

# ---- ポアソンで高さへ（H の勾配 = (-tx, +ty)・画面は下が正）----
gx, gy = -tx, ty
bx = blur(gx, 1.2); by = blur(gy, 1.2)
px = np.block([[bx, -bx[:, ::-1]], [bx[::-1], -bx[::-1, ::-1]]]); py = np.block([[by, by[:, ::-1]], [-by[::-1], -by[::-1, ::-1]]])
kx = 2j*np.pi*np.fft.fftfreq(2*w)[None]*S; ky = 2j*np.pi*np.fft.fftfreq(2*h)[:, None]*S
den = kx**2+ky**2; den[0, 0] = 1
HH = np.real(np.fft.ifft2((kx*np.fft.fft2(px)+ky*np.fft.fft2(py))/den))[:h, :w].astype(np.float32)
del px, py, den

# ---- 稜・段・流れ筋（高さ px）----
flw = a2+5*fbm(X/45, Y/60, 4, 101)
fl = flw
def soft_side(m, x_, sg):                       # 皮の片側だけを奥のガラスへ溶かす
    return m*x_
# 皮の厚み：厚い所はカーキ、薄い所は黒いガラスが透ける
t1 = 1-1.0*np.exp(-((X-np.interp(Y, [470, 505, 555, 600, 640, 720], [500, 478, 446, 416, 392, 372])+16*fbm(X/40, Y/50, 3, 201))/19)**2)
t1 *= np.maximum(ss(474, 436, X+20*s1n), ss(585, 612, Y+.5*(X-450)))
t1 = np.clip(t1+.35*s1n+.16*s1f, 0, 1)
t2 = np.clip(ss(-60, 2, a2+20*fbm(X/38, Y/90, 3, 203)-.10*(Y-560))+.30*s2n+.14*s2f, 0, 1)*(1-.55*ss(-12, 6, a2+8*s2n)*ss(520, 450, Y))
tb = np.clip(.62+.9*aniso(38, 8, 60, 3, 205), 0, 1)
t2 = np.clip(t2-.75*fa2*ss(.45, .02, fk2)*ss(6, -14, a2), 0, 1); t1 = np.clip(t1-.55*fa1*ss(.40, .02, fk1), 0, 1)
thr = ss(.05, .30, fbm(flw/6.5, Y/95, 4, 931))*np.exp(-((a2+66)/15)**2)*ss(585, 640, Y)*ss(722, 700, Y)*.55     # 谷にかかる薄い皮の筋
S2 = np.maximum(S2, thr/np.maximum(t2, .35)*(1-B)); skin(thr > .02, .35+.4*s2n)
veil = .34*ss(-.15, .45, aniso(52, 7, 60, 4, 1511))*ss(-118, -95, a2)*ss(-28, -52, a2)*ss(470, 520, Y)*ss(735, 700, Y)*(1-B); skin(veil > .02, .25+.5*s2n+0*X)
# 谷に面した縁は、多角形で切らずに筋に沿って薄れて消える
ragg = .55*s2f+.40*s2n; mel2 = ss(.42, 1.02, blur(S2o, 10)+.42*ragg); mel1 = ss(.42, 1.02, blur(S1o, 11)+.42*(.6*s1f+.4*s1n))
t2 = t2*(mel2*ss(2, -14, a2)+1-ss(2, -14, a2)); t1 = t1*(1-(1-mel1)*ss(640, 590, Y+.4*(X-450)))
S1 = S1*t1; S1b = S1b*tb; S2 = np.maximum(S2*t2, veil); S3 = S3*np.clip(.45+1.0*s2n+.3*s2f+.5*ss(.7, .4, blur(S3, 1.5)), 0, 1)
matteA = np.clip(np.maximum(np.maximum(S1, S1b), np.maximum(S2, S3)), 0, 1)
mc = blur(np.maximum(S1b, np.maximum(S1, S2)), 1.6); matteA = np.maximum(matteA, ss(.35, .60, mc)*np.clip(mc*1.35, 0, 1)*ss(475, 450, Y))      # 皮と皮の継ぎ目を閉じる
D = .8*matteA+np.maximum(S1, S1b)*(1.5*height(44, 5, 70, 4, 661, .55, 8)+.8*height(42, 1.7, 26, 3, 671, .6))+S2*(1.5*fbm(flw/5, Y/75, 4, 681, .55)+.8*fbm(flw/1.7, Y/30, 3, 691, .6))+S3*fbm(flw/2.5, Y/40, 3, 693)
RG = np.exp(-((X-np.interp(Y, [700, 760, 820, 900], [588, 604, 622, 664])+5*fbm(X/40, Y/40, 3, 871))/np.where(X > np.interp(Y, [700, 760, 820, 900], [588, 604, 622, 664]), 9, 30))**2)*ss(690, 770, Y)     # 右寄りの明るい稜
ub = (X*.86+Y*-.5); vb = (X*.5+Y*.86)      # B の筋：右下へ
ubn = X*.80-Y*.42+6*fbm(X/70, Y/70, 3, 111); vbn = X*.42+Y*.8
D += B*(2.2+1.0*fbm(ubn/48, vbn/190, 4, 113, .45)+.07*fbm(X/1.8, Y/1.8, 3, 119)+.5*fbm(ubn/20, vbn/60, 3, 120)-3.0*np.exp(-((ubn-ubn[int((752-Y0)*S), int((572-X0)*S)])/1.6)**2-((vbn-vbn[int((752-Y0)*S), int((572-X0)*S)])/11)**2)+8*fbm(X/95+Y/300, Y/120, 3, 123)+.20*fbm(X/14, Y/14, 5, 845, .55)+.16*height(-52, 12, 190, 2, 861, .4, 3, ridged)+.22*fbm(X/3.2, Y/3.2, 3, 865)*ss(.15, .9, RG)+3.2*RG+.10*height(-50, 1.8, 45, 3, 863, .6)*ss(-.1, .4, fbm(X/45, Y/45, 3, 851)))
D += F*(1.2+FHD)
D += Es*(1-STR)*(1.0+.8*scE)+SLV*(.8+1.1*height(80, 3, 40, 4, 1321, .55))+STR*(2+1.5*height(80, 4, 60, 4, 821, .6)+.8*height(78, 1.6, 26, 3, 831, .6))
fc = (Y+X*.33)+7*fbm(X/60, Y/40, 3, 151)   # C の流理：右上がりの細い筋
D += np.maximum(C, G)*(.22+.30*ss(465, 430, Y)+.55*ss(0, .5, ramp))*scC
D += C*(.75*fbm(X/170, fc/24, 3, 153, .45)*(.35+.65*ramp)+.13*fbm(X/75, fc/6, 3, 155)*ramp-1.3*np.exp(-((X-748)/34)**2-((Y-553-.05*(X-748))/3.0)**2))
D += (1-np.clip(matteA+B+F+Es+C, 0, 1))*(.10*fbm(X/20, Y/16, 3, 161))
C = C*(1-np.clip(np.maximum(mS1, np.maximum(S2o, S3o)), 0, 1)); D += .5*np.exp(-(np.abs(blur(G, 1.5)-.5)/.22)**2)*np.maximum(C, G)
D += C*1.2                                  # 縁の段
Z = HH+D
gy_, gx_ = np.gradient(Z); gx_ *= S; gy_ *= S
nx, ny = -gx_, gy_                          # 上が正
dy_, dx_ = np.gradient(D); DR = np.clip(blur(np.maximum(matteA**.5, np.maximum(F, np.maximum(STR, SLV))), .6), 0, 1); SKb = blur(SK, .35)   # 皮と岩は指定した傾きをそのまま使う
nx = nx*(1-DR)+(LX*SKb-dx_*S)*DR; ny = ny*(1-DR)+(LY*SKb+dy_*S)*DR
inn = blur(sil, 3.5); bev = ss(.98, .5, inn)*(.35+.65*np.maximum(matteA, np.maximum(B, F))); g2, g1 = np.gradient(inn)     # 縁を丸く落とす
nx -= g1*S*9*bev; ny += g2*S*9*bev
nz = 1/np.sqrt(1+nx**2+ny**2); nx *= nz; ny *= nz
# ---- 陰 ----
cav = 0
for sg, k in [(1.2, .30), (4, .13), (14, .035)]: cav = cav+k*np.clip(blur(Z, sg)-Z, -3, 30)
rim = ss(.985, .86, blur(sil, 15)+.10*fbm(X/14, Y/60, 4, 211))*ss(960, 985, X)*ss(455, 500, Y)
ao = np.clip(1.02-.75*(1-.55*F)*np.clip(cav, -.15, 1.2), .08, 1.1)
sh = np.zeros_like(Z); L = np.array([.62, -.58]); 
for k in range(1, 26):
    d = k*1.6; ox, oy = int(round(L[0]*d*S)), int(round(L[1]*d*S)); Zs = np.roll(Z, (-oy, -ox), (0, 1)); sh = np.maximum(sh, (Zs-Z-d*.62)/(1.0+d*.16))
sink = 1-F*(1-STR)*.80*ss(.95, .50, blur(F, 13)+.18*fbm(X/22, Y/22, 4, 941))
shd = sink*(1-.72*np.clip(blur(FSH*F*(1-STR), .8), 0, 1))*(1-.8*blur(np.clip(sh, 0, 1), .7))
SM = np.clip(blur(np.maximum(mS1, np.maximum(S2o, S3o)), 1), 0, 1); shd = shd*(1-SM)+SM; ao = ao*(1-SM)+SM      # 皮の上には奥の段の影を落とさない
# ---- 材 ----
mt0 = np.maximum(matteA, np.maximum(B, F)); block = 1-.95*ss(.10, .5, blur(mt0, 1.8))*(1-mt0)
glE = ss(.02, .30, fbm(X/11, Y/40, 4, 171)*1.3+.9*(X-1026)/30+.5*ss(600, 660, Y)-1.2*ss(1002, 990, X)-.55*ss(-2.5, -.4, scE)*ss(1034, 1018, X))          # 右の縁：黒いガラスと砂色の皮が混ざる
glF = ss(-.35, .45, fbm(X/34, Y/22, 5, 173, .6)*1.2+ss(.40, .9, blur(F, 9))*1.3-.5+.004*(X-900)-.1)
matte = matteA
matte = np.maximum(matte, np.maximum(B, np.maximum(F*(.45+.55*ss(-.25, .30, blur(SK, 1.5)))*(.85+.15*glF), np.maximum(SLV, STR))))
dg = Y-(838+.85*(X-447))+14*fbm(X/30, Y/30, 4, 883); matte = matte*(1-B*ss(-8, 12, dg)*.93)       # 左の裾は黒いガラスへ沈む
fade = np.clip(ss(.30, .92, blur(F, 15)+.30*fbm(X/26, Y/22, 4, 1501))*(.40+.60*ss(800, 985, X-.35*(Y-800))), 0, 1); fade = fade*(1-STR)+STR
matte = matte*(1-F*(1-(.30+.70*fade)))                       # 右下の岩：奥ほど皮が薄れて黒いガラスと星が通る
matte0 = matte; block = block*(1-SM)+SM; block = block*(1-.45*F*(1-matte))
def rgb(*c): return np.array(c, np.float32)/255
A = np.zeros((h, w, 3), np.float32)
def col(m, c0, c1, t): global A; A = A*(1-m[..., None])+(c0+(c1-c0)*np.clip(t, 0, 1)[..., None])*m[..., None]
n1 = .5+.5*fbm(fl/16, Y/90, 5, 181); n2 = .5+.5*fbm(X/60, Y/60, 5, 183)
mA = np.clip(np.maximum(blur(np.maximum(mS1, np.maximum(S2o, S3o)), 3), veil*4)*3, 0, 1)
col(mA, rgb(94,98,72), rgb(166,163,124), .42+.5*n1-.25*(S1 > S2)+.25*s2f)
for mm, k_ in ((S1o, .8), (S2o, .55), (S3o, .9)):     # 皮の下側・右側の欠け口：薄く透ける金色の線
    g_y, g_x = np.gradient(blur(mm, 1.6)); ed = ss(.05, .20, -(g_x*.75+g_y*.65)*S)*mm*ss(.15, .6, blur(np.maximum(S1, np.maximum(S2, S3)), 3))*(.25+.75*ss(-.25, .3, fbm(X/22, Y/30, 3, 207)))
    A = A+(rgb(232,212,156)-A)*(ed*k_)[..., None]; matteA = np.maximum(matteA, ed*k_)
A = A+(rgb(226,212,164)-A)*(EDG*.55*ss(.2, .6, matteA))[..., None]; matte = np.maximum(matte, matteA)
col(B, rgb(94,95,90), rgb(122,118,106), n2*1.2-.1)
edB = ss(.99, .60, blur(B, 9))*ss(520, 620, X); scr = ss(.52, .80, ridged(ubn/3, vbn/60, 3, 231))*ss(.05, .45, fbm(X/45, Y/45, 3, 233))
bt = np.clip((X-430)/210-.35*(Y-700)/200, 0, 1); tc = ss(790, 700, Y+.25*(X-520)+20*fbm(X/60, Y/60, 3, 881))[..., None]; A = A*(1+B[..., None]*((rgb(238,232,212)*(1-tc)+rgb(226,234,238)*tc)*(1+.34*RG[..., None])-1)); A = A*(1+B*(.38*edB-.30*ss(760, 690, Y)*ss(440, 560, X)+.08*scr-.22*ss(840, 900, Y)))[..., None]
fm = np.clip(.5+.7*fbm(X/30, Y/30, 5, 185), 0, 1)[..., None]; cw = (rgb(104,88,72)*(1-fm)+rgb(150,132,110)*fm); cc = (rgb(84,92,98)*(1-fm)+rgb(132,136,134)*fm); fc_ = FCOOL[..., None]
A = A*(1-F[..., None])+(cw*(1-fc_)+cc*fc_)*F[..., None]; A = A+(rgb(206,192,164)-A)*(Fline*F*.55)[..., None]
col(STR, rgb(128,112,86), rgb(208,190,152), .35+.7*(sst-.42))
A_ = 0
col(Es*(1-STR), rgb(120,98,72), rgb(196,176,138), .5+.6*fbm(X/8, Y/50, 4, 187))
col(rim*0, rgb(138,120,90), rgb(236,216,172), .5+.7*fbm(X/6, Y/60, 4, 213)); matte = np.maximum(matte, rim*.0)
red = ss(760, 1000, X+26*fbm(X/60, Y/60, 3, 191))*ss(760, 600, Y+30*fbm(X/70, Y/50, 3, 193)+.10*(990-X))*(1-C)
red = red*(.45+.55*ss(-.35, .5, fbm(X/110, (Y+X*.3)/45, 4, 195)))
red = red*(1-.75*ss(985, 996, X)*(1-F)); red = np.maximum(red, .22*np.exp(-((X-880)/28)**2-((Y-420)/12)**2)*C)
rng = np.random.default_rng(1)
def save(n, *ch):
    a = np.stack([np.clip(c, 0, 1) for c in ch], -1)*255; a = np.clip(a+rng.random(a.shape)-.5, 0, 255)
    Image.fromarray(np.round(a).astype(np.uint8)).save(os.path.join(OUT, n))
GE = np.exp(-((blur(G, .7)-.5)/.2)**2)*np.maximum(C, G)*ss(405, 425, Y)*(.35+.65*ss(-.3, .3, fbm(X/16, Y/16, 3, 1401))); CV = np.exp(-((X-np.interp(Y, [455, 500, 540, 565, 602, 625, 660, 700], [986, 989, 992, 999, 998, 991, 992, 1010]))/.6)**2)*(.35+.65*ss(-.2, .3, fbm(X/12, Y/18, 3, 1405)))*ss(450, 462, Y)*ss(705, 680, Y)
gb = G*(.02+.10*ss(-.3, .4, fbm(X/28, Y/24, 5, 1403))); 
for m_, c_ in ((gb, rgb(104,122,126)), (GE*.55, rgb(196,208,200)), (CV*.65, rgb(206,190,150))):
    A = A*(1-(m_ > matte*.6)[..., None])+c_*(m_ > matte*.6)[..., None]; matte = np.maximum(matte, m_)
save('relief_normal.png', nx*.5+.5, ny*.5+.5, ao*shd*block/1.1)
top = (1-.75*G)*ss(462, 428, Y+16*fbm(X/45, Y/30, 4, 241))*np.maximum(C, G)*ss(-.15, .35, fbm(X/48, Y/26, 4, 243))
top = np.maximum(top*.5, 1.25*WASH*ss(-.45, .5, wn)); save('relief_aux.png', ramp*C, np.maximum(C, G), top)      # 帯の強さ・上の面の印
save('relief_mat.png', matte, red, sil)
save('relief_albedo.png', A[..., 0], A[..., 1], A[..., 2])
gw, gh = 241, 201
ix = np.clip(np.linspace(0, w-1, gw).astype(int), 0, w-1); iy = np.linspace(0, h-1, gh).astype(int)
Zg = np.clip(blur(HH, 3), -90, 90)-70*ss(.95, .15, blur(sil, 14))
Zg[np.ix_(iy, ix)].astype('<f4').tofile(os.path.join(OUT, 'relief_height.bin'))
print('H', HH.min(), HH.max())
