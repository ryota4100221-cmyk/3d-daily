import React, { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { RoundedBox, Environment, Lightformer } from '@react-three/drei'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makePouchGeometry, makeSeamShape, makePouchTexture } from './pouch.js'

// 画面（カード 870×640 px）の座標を z=0 の面に写す：1 単位 ≈ 99.5 px
const PX = 99.5
export const P = (cx, cy) => [(cx - 435) / PX, (320 - cy) / PX]

// ── 撮影ブースの地（ホリゾント）：窓の光・右上の葉の影を1枚に描く
function useBackdrop() {
  return useMemo(() => {
    const w = 1400, h = 1050
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    const lin = g.createLinearGradient(0, 0, w, 0)
    lin.addColorStop(0, '#ebebeb')
    lin.addColorStop(0.45, '#e9e9e9')
    lin.addColorStop(1, '#dedede')
    g.fillStyle = lin
    g.fillRect(0, 0, w, h)
    // 左上の窓の光
    const win = g.createRadialGradient(w * 0.18, h * 0.12, 10, w * 0.18, h * 0.12, w * 0.55)
    win.addColorStop(0, 'rgba(255,255,255,0.55)')
    win.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = win
    g.fillRect(0, 0, w, h)
    // 床（下半分）は明るく
    const fl = g.createLinearGradient(0, h * 0.5, 0, h)
    fl.addColorStop(0, 'rgba(255,255,255,0)')
    fl.addColorStop(1, 'rgba(255,255,255,0.5)')
    g.fillStyle = fl
    g.fillRect(0, h * 0.5, w, h * 0.5)
    // 葉の影（右上）
    g.save()
    g.filter = 'blur(5px)'
    g.fillStyle = 'rgba(140,140,140,0.3)'
    let s = 11
    const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (let k = 0; k < 22; k++) {
      const x = w * (0.55 + R() * 0.5), y = h * (-0.05 + R() * 0.5)
      g.save()
      g.translate(x, y)
      g.rotate(-0.9 + R() * 0.8)
      g.beginPath()
      g.ellipse(0, 0, 70 + R() * 60, 14 + R() * 10, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
    g.restore()
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
}

const edgeShader = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float edge;\nvarying float vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = edge;')
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEdge;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.80, 0.79), vEdge);')
}

function Pouch({ W = 1.7, H = 2.5, T = 0.2, taper = 0.32, label, seed, light = 0, ...props }) {
  const geo = useMemo(() => makePouchGeometry({ W, H, T, taper }), [W, H, T, taper])
  const tex = useMemo(() => makePouchTexture({ W, H, label, seed, light }), [W, H, label, seed, light])
  const [seam, tab] = useMemo(() => makeSeamShape({ W, H, taper }), [W, H, taper])
  const top = H * 0.5 + 0.09
  const neck = W * (1 - taper) * 0.5
  return (
    <group {...props}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshPhysicalMaterial map={tex} transparent roughness={0.42} clearcoat={0.45} clearcoatRoughness={0.3} sheen={0.3} sheenColor="#ff9a8a" envMapIntensity={0.8} onBeforeCompile={edgeShader} />
      </mesh>
      <mesh castShadow>
        <shapeGeometry args={[[seam, tab], 24]} />
        <meshPhysicalMaterial color="#ededed" transparent opacity={0.2} roughness={0.22} clearcoat={1} side={THREE.DoubleSide} depthWrite={false} envMapIntensity={1.1} />
      </mesh>
      {[-1, 1].map((k) => (
        <group key={k} position={[k * neck * 0.48, top + 0.12, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.075, 0.085, 0.62, 20]} />
            <meshPhysicalMaterial color="#fafafa" transparent opacity={0.42} roughness={0.2} clearcoat={1} />
          </mesh>
          <mesh position={[0, 0.34, 0]}>
            <cylinderGeometry args={[0.09, 0.09, 0.1, 20]} />
            <meshPhysicalMaterial color="#f6f6f6" transparent opacity={0.6} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// マネキンの頭（左向きの横顔）：横顔の輪郭を厚く押し出し、頂点を溶接して滑らかに陰影をつける
function Head(props) {
  const geo = useMemo(() => {
    const p = [
      [0.3, -1.1], [0.32, -0.2], [0.42, 0.15], [0.55, 0.5], [0.52, 0.88], [0.32, 1.16], [0.0, 1.27],
      [-0.25, 1.17], [-0.37, 0.96], [-0.4, 0.76], [-0.39, 0.66], [-0.44, 0.57], [-0.5, 0.47], [-0.45, 0.42],
      [-0.42, 0.36], [-0.415, 0.27], [-0.37, 0.12], [-0.3, 0.05], [-0.14, 0.02],
      [-0.1, -0.3], [-0.14, -1.1],
    ]
    // 横顔の輪郭をラスタにし、縁からの距離で膨らませた浮き彫り（袋と同じ「膨らみ」の考え方）
    const pts = new THREE.SplineCurve(p.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(240)
    const x0 = -0.62, x1 = 0.66, y0 = -1.12, y1 = 1.34
    const NX = 300, NY = Math.round((NX * (y1 - y0)) / (x1 - x0))
    const cv = document.createElement('canvas')
    cv.width = NX + 1
    cv.height = NY + 1
    const cx = cv.getContext('2d')
    const toPx = (q) => [((q.x - x0) / (x1 - x0)) * NX, ((y1 - q.y) / (y1 - y0)) * NY]
    cx.beginPath()
    pts.forEach((q, i) => (i ? cx.lineTo(...toPx(q)) : cx.moveTo(...toPx(q))))
    cx.closePath()
    const inside = new Uint8Array((NX + 1) * (NY + 1))
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) inside[j * (NX + 1) + i] = cx.isPointInPath(i, j) ? 1 : 0
    // チャンファ距離（2パス）
    const W1 = NX + 1, INF = 1e9
    const d = new Float32Array(W1 * (NY + 1)).map((_, k) => (inside[k] ? INF : 0))
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const k = j * W1 + i
      if (!inside[k]) continue
      if (i > 0) d[k] = Math.min(d[k], d[k - 1] + 1)
      if (j > 0) d[k] = Math.min(d[k], d[k - W1] + 1)
      if (i > 0 && j > 0) d[k] = Math.min(d[k], d[k - W1 - 1] + 1.414)
      if (i < NX && j > 0) d[k] = Math.min(d[k], d[k - W1 + 1] + 1.414)
    }
    for (let j = NY; j >= 0; j--) for (let i = NX; i >= 0; i--) {
      const k = j * W1 + i
      if (!inside[k]) continue
      if (i < NX) d[k] = Math.min(d[k], d[k + 1] + 1)
      if (j < NY) d[k] = Math.min(d[k], d[k + W1] + 1)
      if (i < NX && j < NY) d[k] = Math.min(d[k], d[k + W1 + 1] + 1.414)
      if (i > 0 && j < NY) d[k] = Math.min(d[k], d[k + W1 - 1] + 1.414)
    }
    // 距離場をならして（ボックスぼかし3回）チャンファの筋を消す
    for (let it = 0; it < 3; it++) {
      const c2 = d.slice()
      for (let j = 1; j < NY; j++) for (let i = 1; i < NX; i++) {
        const k = j * W1 + i
        if (!inside[k]) continue
        c2[k] = (d[k] * 4 + d[k - 1] + d[k + 1] + d[k - W1] + d[k + W1] + (d[k - W1 - 1] + d[k - W1 + 1] + d[k + W1 - 1] + d[k + W1 + 1]) * 0.5) / 10
      }
      d.set(c2)
    }
    const cell = (x1 - x0) / NX, R = 0.42, D = 0.34
    const pos = [], idx = []
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const t = Math.min((d[j * W1 + i] * cell) / R, 1)
      pos.push(x0 + i * cell, y1 - j * cell, D * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))))
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = j * W1 + i, b = a + 1, c = a + W1, e = c + 1
      if (inside[a] + inside[b] + inside[c] + inside[e] < 2) continue
      idx.push(a, c, b, b, c, e)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <mesh geometry={geo} {...props} castShadow receiveShadow>
      <meshStandardMaterial color="#ececec" roughness={0.9} emissive="#4a4a4a" envMapIntensity={0.25} />
    </mesh>
  )
}

function Tube({ pts, r = 0.05, z = 0 }) {
  const geo = useMemo(() => {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y, zz]) => new THREE.Vector3(...P(x, y), zz ?? z)))
    return new THREE.TubeGeometry(c, 300, r, 20, false)
  }, [pts, r, z])
  return (
    <mesh geometry={geo} castShadow>
      <meshStandardMaterial color="#f2f2f2" roughness={0.35} />
    </mesh>
  )
}

function Disc(props) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')
    g.fillStyle = '#f6f6f6'
    g.fillRect(0, 0, 256, 256)
    g.strokeStyle = 'rgba(200,200,200,0.35)'
    for (let r = 8; r < 128; r += 9) {
      g.lineWidth = 1.5
      g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke()
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  return (
    <mesh {...props}>
      <cylinderGeometry args={[0.55, 0.55, 0.16, 64]} />
      <meshPhysicalMaterial map={tex} roughness={0.35} clearcoat={0.6} />
    </mesh>
  )
}

export default function Scene() {
  const back = useBackdrop()
  const rig = useRef()
  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime
    camera.position.x = Math.sin(t * 0.18) * 0.12
    camera.position.y = 0.35 + Math.sin(t * 0.13) * 0.05
    camera.lookAt(0, 0, 0)
    if (rig.current) rig.current.children.forEach((c, i) => (c.rotation.z = Math.sin(t * 0.4 + i) * 0.004))
  })
  const [rbx, rby] = P(602, 205)
  const [fbx, fby] = P(478, 460)
  const [lbx, lby] = P(305, 310)
  return (
    <>
      <color attach="background" args={['#e9e9e9']} />
      <mesh position={[0, 0, -6]}>
        <planeGeometry args={[15.8, 11.8]} />
        <meshBasicMaterial map={back} toneMapped={false} />
      </mesh>
      {/* 接地の影だけを受ける床 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.72, 0]} receiveShadow>
        <planeGeometry args={[30, 30]} />
        <shadowMaterial opacity={0.12} />
      </mesh>

      <hemisphereLight args={['#ffffff', '#d6d6d6', 1.15]} />
      <directionalLight
        position={[-7, 6, 5]}
        intensity={3.0}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-radius={9}
        shadow-blurSamples={16}
        shadow-bias={-0.0004}
      />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={2.2} position={[-5, 5, 5]} scale={[8, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.8} position={[5, 2, 4]} scale={[6, 6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.6} position={[0, -4, 3]} scale={[12, 3, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.5} position={[0, 2, -6]} scale={[14, 8, 1]} />
      </Environment>

      {/* 奥：マネキンの頭 */}
      <Head position={[0.85, 1.7, -3.6]} scale={2.35} rotation={[0, 0.06, 0]} />

      {/* 白い台 */}
      <RoundedBox args={[2.4, 2.4, 2.4]} radius={0.015} position={[2.55, -1.4, -0.9]} rotation={[0, 0.55, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#f3f3f3" roughness={0.92} envMapIntensity={0.5} />
      </RoundedBox>
      <RoundedBox args={[2.2, 1.4, 2.0]} radius={0.015} position={[-1.15, -2.0, -1.6]} rotation={[0, 0.2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#f3f3f3" roughness={0.92} envMapIntensity={0.5} />
      </RoundedBox>

      <group ref={rig}>
        <Pouch W={1.62} H={3.0} T={0.15} taper={0.3} seed={3} label={[0.08, 0.4, 0.95, 0.86]} position={[lbx - 0.1, lby + 0.05, -1.6]} rotation={[0, 0.28, 0]} />
        <Pouch W={1.85} H={2.3} T={0.15} taper={0.28} seed={5} light={-0.3} label={[0.03, 0.36, 0.94, 0.99]} position={[rbx + 0.2, rby - 0.2, -1.4]} rotation={[0, -0.12, 0.02]} />
        <Pouch W={1.8} H={2.45} T={0.16} taper={0.3} seed={9} light={1.0} label={[0.06, 0.26, 0.9, 0.98]} position={[fbx - 0.1, fby - 0.05, 0.6]} scale={0.88} rotation={[0, 0.18, -0.02]} />
      </group>

      <Tube r={0.028} pts={[[220, -60, -1.9], [214, 60, -1.9], [240, 130, -1.9], [198, 190, -1.9], [232, 250, -1.9], [210, 330, -1.9], [226, 430, -1.9], [245, 700, -1.9]]} />
      <Disc position={[...P(205, 318), -0.9]} rotation={[Math.PI / 2, 0.3, 0]} scale={1.05} />
    </>
  )
}

// 右のカードの白い編み目の球
export function Woven() {
  const g = useRef()
  useFrame(({ clock }) => g.current && (g.current.rotation.y = clock.elapsedTime * 0.08))
  const rings = useMemo(() => {
    const out = []
    const N = 10
    for (let k = 0; k < N; k++) {
      const y = 1 - ((k + 0.5) / N) * 2
      const r = Math.sqrt(1 - y * y)
      const th = k * 2.399963
      const dir = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r)
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
      out.push(new THREE.Euler().setFromQuaternion(q))
    }
    return out
  }, [])
  return (
    <>
      <hemisphereLight args={['#ffffff', '#c9d3d6', 1.6]} />
      <directionalLight position={[-3, 4, 5]} intensity={1.6} />
      <group ref={g} rotation={[0.3, 0, 0.2]}>
        {rings.map((e, i) => (
          <mesh key={i} rotation={e}>
            <torusGeometry args={[1.5 + (i % 3) * 0.04, 0.1, 24, 160]} onUpdate={(g) => { if (!g.userData.f) { g.scale(1, 1, 2.6); g.rotateX(Math.PI / 2); g.computeVertexNormals(); g.userData.f = 1 } }} />
            <meshStandardMaterial color="#f3f3f3" roughness={0.75} />
          </mesh>
        ))}
      </group>
    </>
  )
}

// ポップアップの白い正方形の中の袋1つ
export function Thumb() {
  return (
    <>
      <color attach="background" args={['#ffffff']} />
      <hemisphereLight args={['#ffffff', '#dddddd', 1.8]} />
      <directionalLight position={[-3, 4, 5]} intensity={1.8} />
      <Environment resolution={64} frames={1}>
        <Lightformer form="rect" intensity={2} position={[-4, 4, 5]} scale={[6, 6, 1]} target={[0, 0, 0]} />
      </Environment>
      <Pouch W={1.85} H={2.2} T={0.15} taper={0.28} seed={21} light={0.3} label={[0.06, 0.34, 0.92, 0.95]} position={[0, -0.45, 0]} scale={1.25} />
    </>
  )
}
