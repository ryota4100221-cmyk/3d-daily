import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'

const BASE = import.meta.env.BASE_URL
// 彫りの範囲（1440×900 の画面 px）。sculpt/relief.py と同じ値
const X0 = 360, Y0 = 380, W = 720, H = 600, GW = 241, GH = 201

// 装置：夜空を抱えた石。
// 面割り・法線・陰・色は sculpt/relief.py が数式で彫った組。ここでは
// 「黒いガラス（鏡面・含有物の粒・奥の赤）」と「つや消しの皮（拡散）」の2つの反射を書き分ける。
const vert = /* glsl */ `
varying vec2 vUv; varying vec3 vP; varying vec3 vT; varying vec3 vB; varying vec3 vN; varying vec2 vPx;
void main(){ vUv = uv; vPx = position.xy;
  vT = normalize(mat3(modelMatrix)*vec3(1,0,0)); vB = normalize(mat3(modelMatrix)*vec3(0,1,0)); vN = normalize(mat3(modelMatrix)*vec3(0,0,1));
  vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`

const frag = /* glsl */ `
varying vec2 vUv; varying vec3 vP; varying vec3 vT; varying vec3 vB; varying vec3 vN; varying vec2 vPx;
uniform sampler2D uN, uM, uA, uX; uniform float uT; uniform vec2 uL;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 h23(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q += dot(q, q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
// 真上手前の大きな光（鏡の向きで読む）：芯・暈・左の細い窓
vec3 sky(vec3 r, float k){
  r.xy += uL;
  float el = atan(r.y, r.z), az = atan(r.x, length(r.yz));
  float w = .24 + k;
  float core = exp(-pow(abs(el-.84)/w, 2.)) * exp(-pow(abs(az-.10)/(.62+k), 4.));
  float halo = exp(-pow((el-.9)/(.42+k), 2.)) * exp(-pow(az/.9, 2.));
  float win = exp(-pow((az+.95)/(.14+k), 2.)) * exp(-pow((el-.3)/.6, 2.));
  float rt = exp(-pow((az-1.0)/(.22+k), 2.)) * exp(-pow((el-.1)/.7, 2.));
  return vec3(.93,1.,1.02)*(4.6*core*.24/w + .10*halo) + vec3(.55,.62,.72)*win*.35 + vec3(.9,.8,.66)*rt*.45 + vec3(.0012,.0022,.0032);
}
// 含有物の粒：大きさ・明るさ・向きがばらばら。向きが光に合ったものだけ強く光る
vec3 grains(vec2 p, float sc, float keep, float rad, vec3 n, vec3 v, out float amb){
  vec2 q = p/sc, i = floor(q); vec3 a = vec3(0.); amb = 0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec2 c = i+vec2(x,y); vec3 r = h23(c+sc*17.); if (r.z > keep) continue;
    float s = h21(c+3.7), b = pow(h21(c+9.1), 5.);
    float d = length(q-(c+r.xy))*sc; float m = exp(-d*d/(rad*rad*(.18+1.5*s*s*s*s)));
    vec3 jn = normalize(n + (h23(c+41.)-.5)*.55);
    a += m*sky(reflect(-v, jn), .05)*(.35+s); amb += m*b;
  }
  return a;
}
void main(){
  vec3 t = texture2D(uN, vUv).rgb, m = texture2D(uM, vUv).rgb; vec3 alb = texture2D(uA, vUv).rgb; vec3 ax = texture2D(uX, vUv).rgb; float bandA = ax.r, upF = ax.g; alb *= alb;
  vec2 nxy = (t.xy-.50196)*2.; float ao = t.z*1.1, matte = m.r;
  vec3 n = normalize(vT*nxy.x + vB*nxy.y + vN*sqrt(max(.02, 1.-dot(nxy,nxy))));
  vec3 v = normalize(cameraPosition-vP); float nv = max(dot(n,v), .0);
  float F = .045 + .955*pow(1.-nv, 5.);
  // --- ガラス ---
  vec3 r = reflect(-v, n);
  float band = smoothstep(.25,.85,bandA); vec3 s = mix(sky(r,.02), sky(r,.09), .45*band) * mix(1., max(.07+.93*band, .60*ax.b), upF);
  // 微小な面のばらつき：画素ほどの粒ごとに向きが違う＝照りの縁が粒になってほどける
  vec3 mj = vec3(0.); for(int k=0;k<3;k++){ float fk = float(k); mat2 ro = mat2(.8,.6,-.6,.8); vec2 cq = (fk<.5?vPx:fk<1.5?ro*vPx:ro*ro*vPx)*(1.0-.17*fk)+fk*7.3; vec2 cl = floor(cq); vec2 cf = fract(cq)-.5; float dot_ = 2.4*exp(-dot(cf,cf)*7.); vec3 hh = h23(cl+fk*31.); mj += dot_*(.25+1.5*hh.z*hh.z)*sky(reflect(-v, normalize(n+(hh-.5)*(.20+.12*fk))), .0); }
  mj *= .333*mix(1., max(.10+.90*smoothstep(.02,.7,bandA), .8*ax.b), upF);
  s = mix(s, mj, mix(.40,.17,band));
  s = mix(s, s*s/(s+vec3(.95,.72,.62))*1.35, upF);                 // 黒から急に白へ（中間の灰を沈め、青緑を残す）
  s *= mix(vec3(1.), vec3(1.05,.80,.52), smoothstep(262.,275.,vPx.x)*(1.-upF));   // 右の縁は砂色を映す
  vec2 par = -v.xy/max(v.z,.2);                       // 見る角で奥の層がずれる＝粒が石の中に浮く
  float a1,a2,a3; float dens = smoothstep(.32,.72,fbm(vPx/75.+4.)), fine = smoothstep(.35,.7,fbm(vPx/22.+9.));
  vec3 g1 = grains(vPx, 1.15, .30+.55*dens*fine, .34, n, v, a1);
  vec3 g2 = grains(vPx+par*14., 5.2, .36, .44, n, v, a2);
  vec3 g3 = grains(vPx+par*34., 19., .42, .66, n, v, a3);
  vec3 tint = mix(vec3(.0002,.0017,.0030), vec3(.0028,.0010,.0016), smoothstep(700.,860.,vPx.x+720.));
  tint = mix(tint, vec3(.0010,.0042,.0066), upF); vec3 deep = tint + vec3(.030,.0006,.0004)*m.g*(.65+.7*fbm(vPx/55.+par*.4));
  float tw = .75+.25*sin(uT*1.1+h21(floor(vPx/4.2))*40.);
  vec3 glass = vec3(.0);
  s *= mix(vec3(1.), vec3(.40,.34,.50), (1.-upF)*smoothstep(275.,255.,vPx.x)*smoothstep(80.,130.,vPx.x));   // 奥の小さな段は紫に沈む
  glass = deep*(.55+.45*ao)
    + s*(.40+F)*smoothstep(.35,.95,ao)
    + (g1*mix(.16,.20,upF) + g2*.30*(1.-.75*upF))*(.12+1.1*dens)*(1.-.85*band)*smoothstep(.4,.9,ao)
    + upF*(1.-band)*vec3(.55,.72,.85)*(a1*1.5*(.35+.65*fine)*(.22+dens) + .055*(.3+fine)*dens*(.6+.8*h21(floor(vPx*1.3))))
    + vec3(.72,.86,1.)*(a1*.012*dens + a2*.46*tw*(.75+dens)*(1.-.5*upF) + a3*.60*tw);
  // --- 皮（つや消し）---
  vec3 L = normalize(vec3(.62,.58,.52)); float nl = dot(n,L);
  float dif = max(0., nl*1.05-.05); float up = .5+.5*n.y;
  float rk = smoothstep(150.,240.,vPx.x)*smoothstep(-190.,-250.,vPx.y); vec3 cor = alb*mix(1.,.72,rk)*(vec3(1.62,1.46,1.18)*pow(dif,1.7)*.95*mix(.12,1.,ao) + mix(vec3(.02,.026,.034), mix(vec3(.085,.115,.145), vec3(.06,.115,.18), rk), up)*ao);
  vec3 hv = normalize(L+v); cor += vec3(1.,.95,.8)*.025*pow(max(dot(n,hv),0.),22.)*ao + vec3(.8,.9,1.)*(a3*2.2+a2*.16);
  float lo = smoothstep(150.,330.,vPx.x)*smoothstep(-230.,-300.,vPx.y);
  cor *= mix(vec3(1.), vec3(.86,.93,1.02), lo);                   // 右下は床の影で冷たく
  // どの面にも同じガラスが通っている：皮の上にも艶と粒、影の側は皮が薄くなって黒い内部が透ける
  float lit = smoothstep(.02,.42,dif*mix(.35,1.,ao));
  cor += (s*(.012+.05*F+.10*rk) + (g1*.03+g2*.07)*(.4+dens) + vec3(.8,.9,1.)*a1*.012)*smoothstep(.3,.9,ao);
  float skin = matte*mix(.38,1.,lit);
  glass *= mix(1., .22, smoothstep(.25,.7,matte)); vec3 c = mix(glass, cor, skin);
  c += vec3(.72,.86,1.)*(a2*.6+a3*.7+a1*.12*fine)*smoothstep(.0,.2,matte)*(1.-lit)*(1.-rk);
  c = 1.-exp(-c*1.18);
  gl_FragColor = vec4(c, smoothstep(.12,.88,m.b));
  #include <colorspace_fragment>
}`

export default function Scene({ onReady }) {
  const [n, m, a, x] = useLoader(THREE.TextureLoader, ['normal', 'mat', 'albedo', 'aux'].map((k) => `${BASE}relief_${k}.png`))
  const buf = useLoader(THREE.FileLoader, `${BASE}relief_height.bin`, (l) => l.setResponseType('arraybuffer'))
  const g = useRef()
  const size = useThree((s) => s.size)
  const { geo, mat } = useMemo(() => {
    for (const t of [n, m, a, x]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8 }
    const z = new Float32Array(buf)
    const geo = new THREE.PlaneGeometry(W, H, GW - 1, GH - 1)
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + X0 + W / 2 - 720, p.getY(i) + 450 - Y0 - H / 2, z[i])
    geo.computeBoundingSphere()
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, toneMapped: false,
      uniforms: { uN: { value: n }, uM: { value: m }, uA: { value: a }, uX: { value: x }, uT: { value: 0 }, uL: { value: new THREE.Vector2() } } })
    return { geo, mat }
  }, [n, m, a, x, buf])
  useEffect(() => { requestAnimationFrame(() => requestAnimationFrame(onReady)) }, [onReady])
  useFrame(({ clock, pointer }, dt) => {
    const t = clock.elapsedTime
    mat.uniforms.uT.value = t
    const k = 1 - Math.exp(-dt * 2.5)
    mat.uniforms.uL.value.lerp(new THREE.Vector2(-pointer.x * 0.16, -pointer.y * 0.12), k)   // 光が指についてくる
    if (g.current) {
      g.current.rotation.y += (pointer.x * 0.07 + 0.018 * Math.sin(t * 0.35) - g.current.rotation.y) * k
      g.current.rotation.x += (-pointer.y * 0.04 + 0.010 * Math.sin(t * 0.27) - g.current.rotation.x) * k
    }
  })
  const px = (2 * 9 * Math.tan((12 * Math.PI) / 180)) / size.height   // 画面 1px の大きさ
  const u = Math.min(size.height / 900, size.width / 700), s = px * u         // styles.css の --u と同じ物差し
  const dy = -(size.height / 2 - 450 * u) * px                               // 縦長でも石は画面の下に据える
  return <group ref={g} scale={s} position={[0, dy, 0]}><mesh geometry={geo} material={mat} /></group>
}
