import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'

// ─── 形の数字（JS の半径関数とシェーダで共有） ───────────────────────────
export const P = {
  R: 1.0,
  // 銘板（角丸の長円の凹み）
  plT: Math.PI / 2 - 0.6, plY: 0.22, plA: 0.18, plL: 0.46, depth: 0.012, cw: 0.013,
  // 斜めの段差（上側が少し細い）
  cutY: 0.0, cutK: 5.0, cutT: 0.75, R2: 0.93, cutW: 0.012,
  // 継ぎ目の溝
  seamY: -0.95,
  // 大きな円筒でえぐった面（C 字の稜線）
  scPhi: Math.PI / 2 + 0.85, scY: -0.9, scRc: 18.0, scDc: 18.7,
  // 斜めの平面で本体を切り、奥の細い管を見せる（mode 1）
  fx: -1.2, fi: 1.6, fw: 2, an: 0.12, mw: 4, mi: 2.6, litS: 0.5, tx: -0.34, mx: 1.6, li: 0.7, lx: -6,
  mode: 1, pk: 2.0, pPhi: 0.57, pY: 0.0, rs: 0.85,
}
if (typeof location !== 'undefined') {
  const q = new URLSearchParams(location.search)
  for (const k of ['tx', 'litS', 'fx', 'fi', 'fw', 'mode', 'pk', 'pPhi', 'pY', 'rs', 'an', 'mw', 'mi', 'mx', 'li', 'lx']) if (q.has(k)) P[k] = parseFloat(q.get(k))
}

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

function radius(t, y) {
  const { R } = P
  let r = R
  if (P.mode === 1) {
    const yb = P.pY + P.pk * Math.cos(t - P.pPhi)
    if (y > yb) r = P.rs
  }
  const dy = y - P.scY
  if (P.mode === 0 && Math.abs(dy) < P.scRc) {
    const df = P.scDc - Math.sqrt(P.scRc * P.scRc - dy * dy)
    const cc = Math.cos(t - P.scPhi)
    if (cc > 0.05) r = Math.min(r, df / cc)
  }
  const s = (t - P.plT) * R, yy = y - P.plY
  const d = Math.hypot(s, Math.max(Math.abs(yy) - P.plL, 0)) - P.plA
  if (false && d < 0) {
    const k = Math.min(1, Math.max(0, (d + P.cw) / P.cw)) // 0=底 1=縁
    const ch = 1 - Math.pow(1 - k, 1.6)
    r = Math.min(r, R - P.depth * (1 - ch))
  }
  return r
}

function buildBody() {
  const ta = Math.PI / 2 - 1.95, tb = Math.PI / 2 + 1.95
  const ya = -5.2, yb = 5.2
  const nt = 760, ny = 1150
  const pos = new Float32Array((nt + 1) * (ny + 1) * 3)
  const uv = new Float32Array((nt + 1) * (ny + 1) * 2)
  let p = 0, q = 0
  for (let j = 0; j <= ny; j++) {
    const y = ya + (yb - ya) * (j / ny)
    for (let i = 0; i <= nt; i++) {
      const t = ta + (tb - ta) * (i / nt)
      const r = radius(t, y)
      pos[p++] = r * Math.cos(t); pos[p++] = y; pos[p++] = r * Math.sin(t)
      uv[q++] = 1 - i / nt; uv[q++] = j / ny
    }
  }
  const idx = new Uint32Array(nt * ny * 6)
  let k = 0
  for (let j = 0; j < ny; j++) for (let i = 0; i < nt; i++) {
    const a = j * (nt + 1) + i, b = a + 1, c = a + nt + 1, d = c + 1
    idx[k++] = a; idx[k++] = c; idx[k++] = b
    idx[k++] = b; idx[k++] = c; idx[k++] = d
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeVertexNormals()
  g.computeTangents()
  return g
}

// 銘板の文字だけはマスク（素材の絵ではなく、ロゴの形）
function logoTexture() {
  const W = 256, H = 1024
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const ctx = cv.getContext('2d')
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.rotate(Math.PI / 2)
  ctx.fillStyle = '#fff'
  ctx.font = 'italic 500 104px "Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText('CalmBeam', -30, 0)
  ctx.beginPath(); ctx.arc(300, 14, 17, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.NoColorSpace
  tex.anisotropy = 8
  return tex
}

const GLSL_HEAD = /* glsl */`
varying vec3 vObj;
uniform sampler2D uLogo;
uniform vec4 uPl;   // plT, plY, plA, plL
uniform vec2 uPl2;  // depth, cw
uniform vec4 uCut;  // cutY, cutK, cutT, R2
uniform float uSeamY;
uniform float uLitS;
uniform vec4 uSc;
uniform float uMode;
uniform vec4 uPc;
float gRough; vec3 gCol; float gTiltS; float gTiltY;

float h11(float x){ return fract(sin(x * 91.3458) * 47453.5453); }
float n1(float x){ float i = floor(x), f = fract(x); float u = f*f*(3.0-2.0*f); return mix(h11(i), h11(i+1.0), u); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
float aaW(float fw, float f){ return 1.0 - smoothstep(0.22, 0.55, fw * f); }

// 旋盤目（3晩目の作り直し2）：拡大で測ると ref の溝は画面で約 8 px おきの「ほぼ等間隔・断面は柔らかい波」
// → 1 rad に 80 本の cos 断面。1本ごとの深さは 0.7〜1.0 だけばらつかせ、位置はわずかに揺らす
// 返り値＝溝の深さ（0=山 1=谷底）
float valley(float s, float y, float fw){
  float warp = 0.12 * n2(vec2(s * 2.0, y * 0.15)) + 0.45 * n1(s * 7.0) + 0.25 * n1(s * 31.0);  // 間隔を少しずつ揺らす（ゼブラ止め）
  float x1 = s * 80.0 + warp; float c1 = floor(x1); float f1 = fract(x1);
  float dep = 0.7 + 0.3 * h11(c1);
  float streak = 0.75 + 0.15 * n2(vec2(c1, y * 1.3)) + 0.1 * n2(vec2(c1 * 3.1, y * 60.0)) * (1.0 - smoothstep(0.3, 0.7, fwidth(y) * 60.0));  // 軸方向の細かな毛羽
  float v = dep * streak * (0.5 - 0.5 * cos(6.2831853 * f1));
  return v * (1.0 - smoothstep(0.3, 0.6, fw * 80.0));
}

float sdPlate(vec2 p){ return length(vec2(p.x, max(abs(p.y) - uPl.w, 0.0))) - uPl.z; }

void computeSurf(){
  float th = atan(vObj.z, vObj.x);
  float s = th;              // R = 1
  float y = vObj.y;
  float fw = max(fwidth(s), 1e-5);

  // 本体：旋盤目
  float e = max(fw * 0.5, 0.0004);
  float v = valley(s, y, fw);
  float vd = (valley(s + e, y, fw) - valley(s - e, y, fw)) / (2.0 * e);
  float rpatch = n2(vec2(s * 1.4, y * 0.55)) * 0.6 + n2(vec2(s * 4.0, y * 2.0)) * 0.4;
  float bandD = (n1((s + 0.01) * 6.0 + 2.0) - n1((s - 0.01) * 6.0 + 2.0)) / 0.02;  // 幅の広いゆるい起伏
  gRough = 0.08 + 0.06 * rpatch + 0.06 * v;
  // 1本ずつの明るさのムラと、軸方向のざらつき（遠い所は fwidth で消す）
  float gx = s * 80.0; float gc = floor(gx + 0.12 * n2(vec2(s * 2.0, y * 0.15)));
  float grain = n2(vec2(gc * 1.7, y * 22.0)) * (1.0 - smoothstep(0.3, 0.7, fwidth(y) * 22.0));
  gCol = vec3((1.0 - 0.45 * v) * (0.86 + 0.14 * h11(gc + 3.0)) * (0.95 + 0.08 * grain));
  gRough += 0.05 * grain;
  gTiltS = -vd * 0.00022 + bandD * 0.006;
  gTiltY = 0.0;
  // 切った先の細い管：別の素材（暗く・粗め）
  float tube = 1.0 - smoothstep(0.9, 0.96, length(vObj.xz));
  gRough = mix(gRough, 0.42 + 0.1 * rpatch, tube);  // 粗め＝ボケたような柔らかい照り
  gCol = mix(gCol, vec3(0.55 - 0.15 * v), tube);
  gTiltS *= 1.0 - 0.85 * tube;

  // 継ぎ目の溝
  float sy = (y - uSeamY);
  float seam = exp(-pow(sy / 0.014, 2.0));
  float sCore = exp(-pow(sy / 0.007, 2.0));
  gTiltS *= 1.0 - sCore;
  gRough = mix(gRough, 0.35, sCore);
  gCol = mix(gCol, vec3(0.25), sCore);

  // 斜めの段差の稜線：少し粗さを下げて照らせる
  float sdy = y - uSc.y;
  float sdf = uSc.w - sqrt(max(uSc.z * uSc.z - sdy * sdy, 0.0));
  float scc = cos(th - uSc.x);
  float cutR = scc > 0.05 ? sdf / scc : 9.0;
  float pyb = uPc.z + uPc.x * cos(th - uPc.y);
  float rim = uMode < 0.5 ? exp(-pow((cutR - 1.0) / 0.012, 2.0)) : exp(-pow((y - pyb + 0.012) / 0.008, 2.0)) * step(0.95, length(vObj.xz));
  gRough = mix(gRough, 0.08, rim);
  gTiltS += rim * 0.5;
  gCol = mix(gCol, vec3(1.0), rim);

  // 銘板
  vec2 pl = vec2(s - uPl.x, y - uPl.y);
  float d = sdPlate(pl);
  float cw = uPl2.y;
  float inside = 1.0 - smoothstep(-cw - 0.003, -cw + 0.002, d);
  float chamfer = smoothstep(-cw - 0.004, -cw + 0.001, d) * (1.0 - smoothstep(-0.003, 0.003, d));
  // 梨地（ブラスト）
  float b1 = n2(pl * 900.0) * aaW(fw, 900.0);
  float b2 = n2(pl * 260.0 + 3.0) * aaW(fw, 260.0);
  float blast = 0.5 * b1 + 0.5 * b2;
  vec2 luv = vec2(0.5 - pl.x / (2.0 * uPl.z), 0.5 + pl.y / (2.0 * (uPl.w + uPl.z)));
  float lm = texture2D(uLogo, luv).r;
  float lmx = texture2D(uLogo, luv + vec2(0.004, 0.0)).r - texture2D(uLogo, luv - vec2(0.004, 0.0)).r;
  float lmy = texture2D(uLogo, luv + vec2(0.0, 0.001)).r - texture2D(uLogo, luv - vec2(0.0, 0.001)).r;
  float pR = mix(0.92 + 0.04 * blast, 0.85, lm);  // 梨地：鏡のグラデを拾わない
  vec3 pC = vec3(mix(0.72 + 0.05 * blast, 0.97, lm));  // 刻印（浮かせない）
  gRough = mix(gRough, pR, inside);
  gCol = mix(gCol, pC, inside);
  gTiltS = mix(gTiltS, (blast - 0.5) * 0.08 - lmx * 0.0, inside);
  gTiltY = mix(gTiltY, (b2 - 0.5) * 0.08 + lmy * 0.0, inside);
  vec2 gp = vec2(pl.x, sign(pl.y) * max(abs(pl.y) - uPl.w, 0.0));
  vec2 gr = normalize(gp + 1e-6);
  float wall = smoothstep(-cw, -cw * 0.6, d) * (1.0 - smoothstep(-0.0025, 0.0005, d));
  gTiltS = mix(gTiltS, -gr.x * 0.35, wall);
  gTiltY = mix(gTiltY, -gr.y * 0.35, wall);
  gRough = mix(gRough, 0.12, wall);
  // 凹みの壁：光の来る側の反対（上の端）は暗い隙間、手前の長辺は細い照り＝板が窪みに収まって見える
  float lit = smoothstep(-0.2, 0.6, dot(gr, normalize(vec2(uLitS, -1.0))));
  gCol = mix(gCol, vec3(mix(0.06, 0.95, lit)), wall);
  gRough = mix(gRough, mix(0.5, 0.12, lit), wall);
  // 底の隅の影
  gCol *= 1.0 - 0.15 * exp(-pow((d + cw) / 0.003, 2.0));
}
`

function makeMaterial(logo) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 1, roughness: 0.25,
    anisotropy: P.an, anisotropyRotation: 0,
    envMapIntensity: 1,
  })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLogo = { value: logo }
    sh.uniforms.uPl = { value: new THREE.Vector4(P.plT, P.plY, P.plA, P.plL) }
    sh.uniforms.uPl2 = { value: new THREE.Vector2(P.depth, P.cw) }
    sh.uniforms.uCut = { value: new THREE.Vector4(P.cutY, P.cutK, P.cutT, P.R2) }
    sh.uniforms.uSeamY = { value: P.seamY }
    sh.uniforms.uLitS = { value: P.litS }
    sh.uniforms.uMode = { value: P.mode }
    sh.uniforms.uPc = { value: new THREE.Vector4(P.pk, P.pPhi, P.pY, P.rs) }
    sh.uniforms.uSc = { value: new THREE.Vector4(P.scPhi, P.scY, P.scRc, P.scDc) }
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;')
    sh.fragmentShader = GLSL_HEAD + sh.fragmentShader
      .replace('void main() {', 'void main() {\ncomputeSurf();')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= gCol;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(gRough, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + normalize(vTangent) * gTiltS + normalize(vBitangent) * gTiltY);')
  }
  return m
}

export default function Scene() {
  const geo = useMemo(buildBody, [])
  const logo = useMemo(logoTexture, [])
  const mat = useMemo(() => makeMaterial(logo), [logo])
  const spin = useRef()
  useFrame(({ clock }) => {
    if (spin.current) spin.current.rotation.y = Math.sin(clock.elapsedTime * 0.12) * 0.035
  })
  return (
    <>
      <Environment resolution={512} frames={1}>
        <color attach="background" args={['#000']} />
        {/* 主の面光源：軸に沿う縦長の帯 */}
        <Lightformer form="rect" intensity={P.mi} color="#fff" position={[P.mx, 0, 6]} rotation={[0, Math.atan2(P.mx, 6), 0.57]} scale={[P.mw, 30, 1]} />
        {/* 右の縁の細い帯 */}
        <Lightformer form="rect" intensity={0.7} color="#fff" position={[6, 0, -1]} rotation={[0, -1.75, 0.57]} scale={[0.5, 30, 1]} />
        {/* 右の暗部に溝が拾う弱い面 */}
        <Lightformer form="rect" intensity={0.5} color="#fff" position={[5, -2, 3]} rotation={[0, Math.atan2(5, 3), 0.57]} scale={[1.5, 30, 1]} />
        {/* 左の細い帯 */}
        <Lightformer form="rect" intensity={P.li} color="#fff" position={[P.lx, 0, 2]} rotation={[0, Math.atan2(P.lx, 2), 0.57]} scale={[1.2, 30, 1]} />
        {/* 本体の左半分を柔らかく起こす広い面 */}
        <Lightformer form="rect" intensity={P.fi} color="#fff" position={[P.fx, 0, 6]} rotation={[0, Math.atan2(P.fx, 6), 0.57]} scale={[P.fw, 30, 1]} />
      </Environment>
      <group rotation={[0, 0, 0.57]}>
        <group rotation={[P.tx, 0, 0]} position={[-0.3, 0, 0]}>
          <group ref={spin}>
            <mesh geometry={geo} material={mat} />
          </group>
        </group>
      </group>
    </>
  )
}
