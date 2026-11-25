import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { buildStreamlines, buildHooks, makeField, spherePoints, rng } from './globe.js'

// ref の実測：球の中心 (1083, 716)・半径 555 px（1440×900）
export const VIEW = { W: 1440, H: 900 }
export const GLOBE = { cx: 1083, cy: 716, R: 555, tilt: 24, elev: 14, ring: 765, ringRoll: 20.5, flowAxis: [0.56, 0.82, -0.1] }
const toWorld = (sx, sy) => [sx - VIEW.W / 2, VIEW.H / 2 - sy]

const lineVert = /* glsl */ `
  attribute float aT; attribute float aA; attribute float aS;
  uniform float uTime; uniform float uLimb;
  varying float vA;
  void main(){
    float taper = smoothstep(0.0, 0.18, aT) * smoothstep(1.0, 0.72, aT);
    float pulse = 0.82 + 0.18 * sin(uTime * 0.6 + aS * 40.0 - aT * 6.0);
    float nz = normalize((modelViewMatrix * vec4(position, 0.0)).xyz).z;
    vA = aA * taper * pulse * mix(1.0, 0.08 + 0.92 * smoothstep(0.0, 0.4, nz), uLimb);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const lineFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity;
  varying float vA;
  void main(){ gl_FragColor = vec4(uColor, vA * uOpacity); }`

const ptVert = /* glsl */ `
  attribute float aSize; attribute float aShade;
  uniform float uDpr;
  varying float vShade;
  void main(){
    vShade = aShade;
    gl_PointSize = aSize * uDpr;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const ptFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity;
  varying float vShade;
  void main(){
    float a = smoothstep(0.5, 0.3, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(uColor, a * vShade * uOpacity);
  }`

function useLineMat(color, opacity, limb = 1) {
  return useMemo(() => new THREE.ShaderMaterial({
    vertexShader: lineVert, fragmentShader: lineFrag, transparent: true, depthWrite: false,
    uniforms: { uLimb: { value: limb }, uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
  }), [color, opacity, limb])
}
function usePtMat(color, opacity, dpr) {
  return useMemo(() => new THREE.ShaderMaterial({
    vertexShader: ptVert, fragmentShader: ptFrag, transparent: true, depthWrite: false,
    uniforms: { uDpr: { value: dpr }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
  }), [color, opacity, dpr])
}

function circlePts(n, f) {
  const a = []
  for (let i = 0; i <= n; i++) a.push(...f((i / n) * Math.PI * 2))
  return new THREE.Float32BufferAttribute(a, 3)
}

export default function Scene({ spinRef, dragRef }) {
  const { R, tilt, elev, ring } = GLOBE
  const [wx, wy] = toWorld(GLOBE.cx, GLOBE.cy)
  const dpr = useThree((s) => s.viewport.dpr)
  const spin = useRef()
  const inner = useRef()
  const flow = useRef()

  const flowQ = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...GLOBE.flowAxis).normalize()), [])
  // 帯流の軸 A1 を流線の組の座標へ
  const axis2 = useMemo(() => new THREE.Vector3(-0.15, -0.96, 0.23).normalize().applyQuaternion(flowQ.clone().invert()), [flowQ])
  const field = useMemo(() => makeField(11, { waves: 8, amp: 0.55, zonal: 1.0, kmin: 1.0, kmax: 3.2 }), [])
  const lines = useMemo(() => buildStreamlines({ count: 16000, seed: 3, field, maxSteps: 55, minSteps: 12, jitter: 0.09 }), [field])
  const dots = useMemo(() => spherePoints({ count: 900, seed: 5, rmin: 1.004, rmax: 1.004 }), [])
  const lineMat = useLineMat('#969696', 0.58)
  const hooks = useMemo(() => buildHooks({ count: 450, R }), [R])
  const hookMat = useLineMat('#969696', 0.24, 0)
  const dotMat = usePtMat('#ababab', 1, dpr)

  // 地の点（球の後ろの平面・画面座標で散らす）
  const bgDots = useMemo(() => {
    const r = rng(21), pos = [], size = [], shade = []
    for (let i = 0; i < 120; i++) {
      const [x, y] = toWorld(r() * VIEW.W, r() * VIEW.H)
      pos.push(x, y, -1800)
      size.push(1.8 + 2.6 * Math.pow(r(), 2))
      shade.push(0.18 + 0.4 * r())
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
    g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1))
    return g
  }, [])
  const bgMat = usePtMat('#ababab', 1, dpr)

  // 経線（自転する）
  const meridians = useMemo(() => {
    const g = []
    for (const lon of [0.35, 0.9, 1.45, 2.05, 2.6, 3.1]) {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', circlePts(180, (t) => [Math.cos(lon) * Math.cos(t) * 1.002, Math.sin(t) * 1.002, Math.sin(lon) * Math.cos(t) * 1.002]))
      g.push(geo)
    }
    for (const lat of [-0.45, 0]) {
      const geo = new THREE.BufferGeometry(), c = Math.cos(lat) * 1.002, y = Math.sin(lat) * 1.002
      geo.setAttribute('position', circlePts(180, (t) => [c * Math.cos(t), y, c * Math.sin(t)]))
      g.push(geo)
    }
    return g
  }, [])

  // 赤道リングと目盛り（自転しない）
  const ringGeo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', circlePts(360, (t) => [Math.cos(t) * ring, 0, Math.sin(t) * ring]))
    return g
  }, [ring])
  const ticks = useMemo(() => {
    const a = []
    for (let d = 128; d <= 252; d += 5) {
      const t = (d * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t)
      // 外向き・やや上向きの短い目盛り
      a.push(c * ring, 0, s * ring, c * (ring + 17), 6, s * (ring + 17))
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3))
    return g
  }, [ring])

  // 輪郭（画面の円）
  const outline = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', circlePts(256, (t) => [Math.cos(t) * (R + 0.5), Math.sin(t) * (R + 0.5), 0]))
    return g
  }, [R])

  useFrame((st, dt) => {
    lineMat.uniforms.uTime.value = st.clock.elapsedTime
    hookMat.uniforms.uTime.value = st.clock.elapsedTime
    const d = dragRef.current
    if (!d.down) d.vel += (0.035 - d.vel) * Math.min(1, dt * 1.5)
    spinRef.current += d.vel * dt
    if (spin.current) spin.current.rotation.y = spinRef.current
    if (flow.current) flow.current.rotation.y = spinRef.current * 0.5
    if (inner.current) inner.current.rotation.x = THREE.MathUtils.degToRad(elev) + d.tiltY
  })

  return (
    <group position={[wx, wy, 0]}>
      <lineLoop geometry={outline} renderOrder={3} position={[0, 0, 900]}>
        <lineBasicMaterial color="#e2e2e2" transparent opacity={0.9} depthTest={false} />
      </lineLoop>
      <group rotation={[0, 0, THREE.MathUtils.degToRad(-GLOBE.ringRoll)]}>
        <group rotation={[THREE.MathUtils.degToRad(elev), 0, 0]}>
          <lineLoop geometry={ringGeo} renderOrder={2}>
            <lineBasicMaterial color="#9a9a9a" transparent opacity={0.75} />
          </lineLoop>
          <lineSegments geometry={ticks} renderOrder={2}>
            <lineBasicMaterial color="#9a9a9a" transparent opacity={0.6} />
          </lineSegments>
        </group>
      </group>
      <group rotation={[0, 0, THREE.MathUtils.degToRad(-tilt)]}>
        <group ref={inner}>
          {/* 自転軸 */}
          <lineSegments renderOrder={2}>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" count={2} array={new Float32Array([0, -R * 1.7, 0, 0, R * 1.75, 0])} itemSize={3} />
            </bufferGeometry>
            <lineBasicMaterial color="#9c9c9c" transparent opacity={0.7} />
          </lineSegments>
          <group ref={spin} scale={R}>
            {/* 白い球＝裏側を隠す */}
            <mesh renderOrder={0}>
              <sphereGeometry args={[0.998, 96, 64]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {meridians.map((g, i) => (
              <lineLoop key={i} geometry={g} renderOrder={1}>
                <lineBasicMaterial color="#a0a0a0" transparent opacity={0.45} depthWrite={false} />
              </lineLoop>
            ))}
            <points geometry={dots} material={dotMat} renderOrder={2} />
          </group>
        </group>
      </group>
      {/* 縁の鉤（画面に固定） */}
      <lineSegments geometry={hooks} material={hookMat} renderOrder={1} />
      {/* 流線：自転軸とは別の軸 A のまわりに流れる */}
      <group quaternion={flowQ}>
        <group ref={flow} scale={R}>
          <lineSegments geometry={lines} material={lineMat} renderOrder={1} />
        </group>
      </group>
      <points geometry={bgDots} material={bgMat} position={[-wx, -wy, 0]} renderOrder={-1} />
    </group>
  )
}

// リングの数字の画面座標（ref の実測に固定。リングは自転しない）
export function ringLabels() {
  return [{ d: 150, sx: 607, sy: 769 }, { d: 180, sx: 320, sy: 494 }, { d: 210, sx: 334, sy: 376 }, { d: 240, sx: 508, sy: 366 }]
}
