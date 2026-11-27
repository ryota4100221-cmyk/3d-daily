import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { makeBoardTexture, makeLeafMask } from './textures.js'

// 1 world unit = 1 px of the 1440×900 frame. origin = frame centre, y up.
export const VIEW = { W: 1440, H: 900 }
const P = (px, py) => [px - 720, 450 - py]

// ---- pallet layout (measured on ref.png) -----------------------------------
const PX0 = 446, PX1 = 993
const BOARDS = [ // [top, bottom] in px
  [268, 334], [352, 398], [417, 484], [502, 548], [566, 632],
]
const STRINGERS = [[446, 513], [687, 752], [927, 993]]

const LIGHT_GLSL = /* glsl */ `
uniform sampler2D uLeafA;
uniform sampler2D uLeafB;
uniform float uTime;
float leafOnly(vec2 wp) {
  vec2 uv = (wp + vec2(720.0, 450.0)) / vec2(1440.0, 900.0);
  vec2 sway = vec2(sin(uTime * 0.55) * 0.010 + sin(uTime * 1.3) * 0.003, cos(uTime * 0.42) * 0.006);
  float a = texture2D(uLeafA, uv + sway).r;
  float b = texture2D(uLeafB, uv * vec2(0.85, 0.9) + vec2(0.07, 0.03) - sway * 0.5).r;
  return smoothstep(0.3, 0.95, a) * mix(0.5, 1.0, smoothstep(0.2, 0.9, b));
}
float leafLight(vec2 wp) {
  vec2 uv = (wp + vec2(720.0, 450.0)) / vec2(1440.0, 900.0);
  vec2 sway = vec2(sin(uTime * 0.55) * 0.010 + sin(uTime * 1.3) * 0.003, cos(uTime * 0.42) * 0.006);
  float a = texture2D(uLeafA, uv * vec2(1.0, 1.0) + sway).r;
  float b = texture2D(uLeafB, uv * vec2(0.85, 0.9) + vec2(0.07, 0.03) - sway * 0.5).r;
  float leaf = smoothstep(0.3, 0.95, a) * mix(0.45, 1.0, smoothstep(0.2, 0.9, b));
  // broad pool of sun: upper-left / left
  vec2 q = (uv - vec2(0.22, 0.66)) * vec2(0.85, 1.0);
  float sun = smoothstep(0.85, 0.1, length(q));
  sun = max(sun, 0.8 * smoothstep(0.5, 0.0, length((uv - vec2(0.08, 0.40)) * vec2(1.4, 1.0))));
  sun = max(sun, 0.5 * smoothstep(0.35, 0.0, length((uv - vec2(0.5, 0.75)) * vec2(1.0, 1.3))));
  sun = max(sun, 0.12 * smoothstep(-0.2, 0.8, uv.y));
  return clamp(leaf * sun, 0.0, 1.0);
}
`

const NOISE_GLSL = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
`

function sdBox(cx, cy, hx, hy) { return { cx, cy, hx, hy } }

function useLeaves() {
  return useMemo(() => ({
    a: makeLeafMask({ seed: 11, blur: 17, scale: 0.9, branches: 52 }),
    b: makeLeafMask({ seed: 29, blur: 22, scale: 1.7, branches: 18 }),
  }), [])
}

function Ground({ uniforms }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vW;
      ${LIGHT_GLSL}
      ${NOISE_GLSL}
      float sdRect(vec2 p, vec2 c, vec2 h, float r) { vec2 d = abs(p - c) - h + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
      float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
      void main() {
        vec2 p = vW;
        float L = leafLight(p);
        // concrete: mottled albedo, rust stains, fine grit, pale specks
        float m = fbm(p * 0.006);
        float m2 = fbm(p * 0.03 + 7.0);
        float grit = h21(floor(p)) ;
        float rust = smoothstep(0.56, 0.74, fbm(p * 0.012 + 31.0)) * smoothstep(0.4, 0.8, fbm(p * 0.05 + 3.0));
        float speck = step(0.9965, h21(floor(p * 0.5) + 17.0));
        vec3 shade = vec3(0.090, 0.098, 0.125);
        vec3 lit = vec3(0.42, 0.35, 0.285);
        float alb = 0.74 + 0.4 * m + 0.18 * m2 + 0.08 * (grit - 0.5);
        // pallet shadow: sun from upper-left → shadow down-right, soft
        float dP = sdRect(p, vec2(-0.5 + 12.0, -14.0), vec2(273.5, 182.0), 6.0);
        float sh = mix(0.25, 1.0, smoothstep(-8.0, 34.0, dP));
        float occl = mix(0.82, 1.0, smoothstep(-2.0, 40.0, sdRect(p, vec2(-0.5, 0.0), vec2(273.5, 182.0), 6.0)));
        // pencil + ruler shadows
        float dPen = sdSeg(p, vec2(${(1177 - 720 + 6).toFixed(1)}, ${(450 - 293 - 6).toFixed(1)}), vec2(${(1240 - 720 + 6).toFixed(1)}, ${(450 - 233 - 6).toFixed(1)}));
        sh *= mix(0.35, 1.0, smoothstep(2.0, 9.0, dPen));
        float dR = 1e5;
        ${RULER.slice(0, -1).map((a, i) => {
          const b = RULER[i + 1]
          return `dR = min(dR, sdSeg(p, vec2(${(a[0] - 720 + 5).toFixed(1)}, ${(450 - a[1] - 6).toFixed(1)}), vec2(${(b[0] - 720 + 5).toFixed(1)}, ${(450 - b[1] - 6).toFixed(1)})));`
        }).join('\n        ')}
        sh *= mix(0.35, 1.0, smoothstep(3.0, 11.0, dR));
        float light = pow(L, 1.25) * sh;
        vec3 col = mix(shade, lit, light) * alb * occl;
        col = mix(col, col * vec3(1.25, 0.95, 0.7), rust * (0.35 + 0.65 * light));
        col += speck * 0.06 * (0.4 + light);
        // scratches: thin faint streaks
        float sc = smoothstep(0.985, 1.0, vnoise(vec2(p.x * 0.004 + p.y * 0.05, p.y * 0.004 - p.x * 0.02) * 3.0));
        col += sc * 0.03 * (0.3 + light);
        col *= 0.9 + 0.2 * fbm(p * 0.08 + 11.0) * (0.3 + light);
        col *= 0.92 + 0.16 * (h21(p + fract(uTime) * 13.0) - 0.5);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  }), [uniforms])
  return (
    <mesh position={[0, 0, 0]} material={mat}>
      <planeGeometry args={[3200, 2000]} />
    </mesh>
  )
}

function makeLitMaterial(uniforms, map, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map }, uColor: { value: new THREE.Color(opts.color || '#ffffff') }, uUseMap: { value: map ? 1 : 0 }, uLeafAmt: { value: opts.leafAmt ?? 0.3 }, uBase: { value: opts.base ?? 0.8 }, uLeafOnly: { value: opts.leafOnly ? 1 : 0 }, uGrad: { value: opts.grad ?? 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec2 vW; varying vec3 vN; varying vec3 vL;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xy; vL = position; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec2 vW; varying vec3 vN; varying vec3 vL;
      uniform sampler2D uMap; uniform vec3 uColor; uniform float uUseMap; uniform float uLeafAmt; uniform float uBase; uniform float uGrad; uniform float uLeafOnly;
      ${LIGHT_GLSL}
      void main() {
        vec3 alb = uUseMap > 0.5 ? texture2D(uMap, vUv).rgb : uColor;
        float L = uLeafOnly > 0.5 ? leafOnly(vW) : leafLight(vW);
        vec3 sunDir = normalize(vec3(-0.45, 0.5, 0.75));
        float lam = clamp(dot(normalize(vN), sunDir), 0.0, 1.0);
        float light = uBase + uLeafAmt * L;
        light *= mix(0.55, 1.0, lam / 0.75);
        vec3 col = alb * light;
        col *= 1.0 + uGrad * (vUv.x - 0.5);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

// knots / nails laid out in board-texture px (texture is 2× the board's on-screen size)
function boardSpec(i) {
  const [t, b] = BOARDS[i]
  const h = (b - t) * 2, w = (PX1 - PX0) * 2
  const knotSets = [
    [{ x: 85, y: 34, r: 9 }],
    [{ x: 830, y: 52, r: 8 }, { x: 955, y: 40, r: 6 }],
    [{ x: 360, y: 46, r: 6 }],
    [{ x: 50, y: 30, r: 8 }, { x: 860, y: 18, r: 9 }, { x: 1010, y: 66, r: 7 }, { x: 525, y: 82, r: 5 }],
    [{ x: 510, y: 36, r: 7 }, { x: 1080, y: 20, r: 5 }],
  ]
  const nails = []
  const cols = [[28, 102], [508, 584], [988, 1068]]
  const rows = h > 110 ? [0.47, 0.82] : [0.3, 0.75]
  for (const c of cols) for (const x of c) for (const ry of rows) nails.push({ x, y: h * ry })
  return { w, h, seed: 3 + i * 17, knots: knotSets[i], nails }
}

function Pallet({ uniforms }) {
  const parts = useMemo(() => {
    const out = []
    BOARDS.forEach(([t, b], i) => {
      const s = boardSpec(i)
      const tex = makeBoardTexture(s)
      const w = PX1 - PX0, hgt = b - t
      const [x, y] = P((PX0 + PX1) / 2, (t + b) / 2)
      out.push({ key: 'b' + i, pos: [x, y, 40], size: [w, hgt, 22], mat: makeLitMaterial(uniforms, tex, { leafAmt: 0.2, base: 0.86, leafOnly: true }) })
    })
    STRINGERS.forEach(([l, r], i) => {
      const tex = makeBoardTexture({ w: 728, h: (r - l) * 2, seed: 91 + i * 5, knots: [], nails: [] })
      tex.center.set(0.5, 0.5)
      const [x, y] = P((l + r) / 2, 450)
      out.push({ key: 's' + i, pos: [x, y, 14], size: [r - l, 364, 26], rot: Math.PI / 2, mat: makeLitMaterial(uniforms, tex, { leafAmt: 0.12, base: 0.84 }) })
    })
    return out
  }, [uniforms])
  const corners = [[PX0, BOARDS[0][0], 0], [PX1, BOARDS[0][0], 1], [PX1, BOARDS[4][1], 2], [PX0, BOARDS[4][1], 3]]
  return (
    <group>
      {corners.map(([cx, cy, k]) => {
        const [x, y] = P(cx, cy)
        return (
          <mesh key={'c' + k} position={[x, y, 60]} rotation={[0, 0, Math.PI / 4]}>
            <planeGeometry args={[8, 8]} />
            <meshBasicMaterial color="#1b1c22" toneMapped={false} />
          </mesh>
        )
      })}
      {parts.map((p) => (
        <mesh key={p.key} position={p.pos} material={p.mat} rotation={p.rot ? [0, 0, p.rot] : [0, 0, 0]}>
          <boxGeometry args={p.rot ? [p.size[1], p.size[0], p.size[2]] : p.size} />
        </mesh>
      ))}
    </group>
  )
}

export const RULER = [[-4, 724], [68, 667], [155, 682], [232, 634], [318, 653], [398, 614]]

function Ruler({ uniforms }) {
  const segs = useMemo(() => {
    const out = []
    for (let i = 0; i < RULER.length - 1; i++) {
      const [ax, ay] = P(...RULER[i]), [bx, by] = P(...RULER[i + 1])
      const len = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax)
      const mat = makeLitMaterial(uniforms, null, { color: i % 2 ? '#f5df8e' : '#f8e6a0', leafAmt: 0.3, base: 0.88, grad: 0.2 })
      out.push({ pos: [(ax + bx) / 2, (ay + by) / 2, 30 + i * 0.5], len, ang, mat })
    }
    return out
  }, [uniforms])
  return segs.map((s, i) => (
    <mesh key={i} position={s.pos} rotation={[0, 0, s.ang]} material={s.mat}>
      <boxGeometry args={[s.len + 3, 7.5, 1.2]} />
    </mesh>
  ))
}

function Pencil({ uniforms }) {
  const { body, tip, lead, pos, ang, len } = useMemo(() => {
    const [ax, ay] = P(1177, 293), [bx, by] = P(1236, 236)
    const len = Math.hypot(bx - ax, by - ay)
    return {
      body: makeLitMaterial(uniforms, null, { color: '#d9473d', leafAmt: 0.15, base: 0.95 }),
      tip: makeLitMaterial(uniforms, null, { color: '#efdcbc', leafAmt: 0.15, base: 0.95 }),
      lead: makeLitMaterial(uniforms, null, { color: '#3b3634', leafAmt: 0.0, base: 1.0 }),
      pos: [(ax + bx) / 2, (ay + by) / 2, 36], ang: Math.atan2(by - ay, bx - ax), len,
    }
  }, [uniforms])
  return (
    <group position={pos} rotation={[0, 0, ang - Math.PI / 2]}>
      <mesh material={body}><cylinderGeometry args={[5, 5, len, 6]} /></mesh>
      <mesh material={tip} position={[0, len / 2 + 7, 0]}><cylinderGeometry args={[1.2, 5.6, 14, 12]} /></mesh>
      <mesh material={lead} position={[0, len / 2 + 14.4, 0]}><coneGeometry args={[0.9, 2, 8]} /></mesh>
    </group>
  )
}

export default function Scene() {
  const leaves = useLeaves()
  const uniforms = useMemo(() => ({ uLeafA: { value: leaves.a }, uLeafB: { value: leaves.b }, uTime: { value: 0 } }), [leaves])
  const { camera, size } = useThree()
  useFrame((_, dt) => {
    uniforms.uTime.value += Math.min(dt, 0.05)
    const z = Math.max(size.width / VIEW.W, size.height / VIEW.H)
    if (camera.zoom !== z) { camera.zoom = z; camera.updateProjectionMatrix() }
  })
  return (
    <>
      <Ground uniforms={uniforms} />
      <Pallet uniforms={uniforms} />
      <Ruler uniforms={uniforms} />
      <Pencil uniforms={uniforms} />
    </>
  )
}
