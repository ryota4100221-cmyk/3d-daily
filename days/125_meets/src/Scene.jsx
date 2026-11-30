import { useMemo, useRef, useLayoutEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { markShape } from './mark.js'

const BG = new THREE.Color('#e9e7dc')

// ---- 床：遠近の格子。線は fwidth で 1px、遠くは地の色に溶ける
const floorVert = /* glsl */ `
varying vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const floorFrag = /* glsl */ `
uniform vec3 uBg; uniform vec3 uLine; uniform vec3 uCam; uniform float uFogNear; uniform float uFogFar;
varying vec3 vW;
void main(){
  vec2 g = vW.xz / 1.0;
  vec2 fw = fwidth(g);
  vec2 a = abs(fract(g - 0.5) - 0.5) / fw;
  float line = 1.0 - min(min(a.x, a.y), 1.0);
  float d = length(vW - uCam);
  float fog = smoothstep(uFogNear, uFogFar, d);
  // 遠くで線が密になるとモアレ＝ fwidth の大きさで線を薄める
  float thin = 1.0 - smoothstep(0.25, 0.6, max(fw.x, fw.y));
  vec3 c = mix(uBg, uLine, line * thin * (1.0 - fog));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

function Floor({ cam }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: floorVert, fragmentShader: floorFrag, extensions: { derivatives: true },
    uniforms: {
      uBg: { value: BG.clone() }, uLine: { value: new THREE.Color('#cfcdc2') },
      uCam: { value: new THREE.Vector3() }, uFogNear: { value: 24 }, uFogFar: { value: 46 },
    },
  }), [])
  useFrame(({ camera }) => mat.uniforms.uCam.value.copy(camera.position))
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} material={mat}><planeGeometry args={[200, 200]} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.002} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <shadowMaterial transparent opacity={0.23} color="#3a3828" />
      </mesh>
    </>
  )
}

// ---- 印：黒い天面・橙の側面の押し出し
function Mark() {
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(markShape(), {
      depth: 0.58, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 6, curveSegments: 1, steps: 1,
    })
    // ※ computeVertexNormals は呼ばない（非インデックスのまま呼ぶと面ごとの平らな法線になり、面取りがのこぎり状に光る）
    // 面取りの上半分も天面の黒に入れる（橙の縁が天面を縁取ると「型に黒を流した」ように読める）
    const pos = g.attributes.position, top = [], side = []
    const zTop = 0.58 + 0.05 * 0.35
    for (let t = 0; t < pos.count; t += 3) {
      const z = Math.min(pos.getZ(t), pos.getZ(t + 1), pos.getZ(t + 2)) // 四角形の2つの三角形を同じ側へ（平均だと交互に分かれて縁が点線になる）
      ;(z > zTop ? top : side).push(t, t + 1, t + 2)
    }
    g.setIndex([...top, ...side])
    g.clearGroups(); g.addGroup(0, top.length, 0); g.addGroup(top.length, side.length, 1)
    return g
  }, [])
  const mats = useMemo(() => [
    new THREE.MeshStandardMaterial({ color: '#141415', roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: '#f2561c', roughness: 0.32, emissive: '#f2561c', emissiveIntensity: 0.36 }),
  ], [])
  // Shape の y を奥（−z）へ向け、押し出しを上（+y）へ
  return (
    <mesh geometry={geo} material={mats} rotation-x={-Math.PI / 2} position={[0, 0.07, 0.9]} castShadow scale={1.28} />
  )
}

// ---- 群れ：印を馬蹄形に囲むカプセル
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }

function Crowd({ n = 225 }) {
  const ref = useRef()
  const people = useMemo(() => {
    const r = rng(7), out = []
    while (out.length < n) {
      // 角度：奥(π/2)を中心に左右へ。手前（-π/2 付近）はまばら
      let th = Math.PI / 2 + (r() - 0.5) * 2 * 2.05
      const front = Math.sin(th) < -0.2
      if (front && r() < 0.7) continue
      const rad = 7.0 + r() * 7.5 + (Math.sin(th) < 0 ? 1.5 : 0)
      const cx = Math.cos(th) * rad * 1.3, cz = -Math.sin(th) * rad * 0.62 - 1.2
      const k = r() < 0.85 ? 1 : 1 + Math.floor(r() * 3)
      for (let m = 0; m < k && out.length < n; m++) {
        out.push({
          x: cx + (m ? (r() - 0.5) * 1.6 : 0), z: cz + (m ? (r() - 0.5) * 1.6 : 0),
          ph: r() * 6.28, sp: 0.15 + r() * 0.25, amp: 0.15 + r() * 0.35, dir: r() * 6.28,
        })
      }
    }
    // 手前のはぐれ
    for (const [x, z] of [[-6.6, 4.6], [4.6, 5.5], [11.2, 3.6], [-13, 2.5], [-10.2, 1.2], [13.6, 1.0]]) out.push({ x, z, ph: 0, sp: 0.2, amp: 0.2, dir: 1 })
    return out
  }, [n])
  const geo = useMemo(() => new THREE.CapsuleGeometry(0.18, 0.04, 6, 16), [])
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#121213', roughness: 0.6 }), [])
  const tmp = useMemo(() => new THREE.Object3D(), [])
  const up = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime + 20
    // 粒の軸を画面の縦にそろえる（下向きのカメラでは端の粒が外へ傾いて見えるため）
    up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    tmp.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, up)
    people.forEach((p, i) => {
      const s = t * p.sp + p.ph
      tmp.position.set(p.x + Math.cos(p.dir) * Math.sin(s) * p.amp, 0.2, p.z + Math.sin(p.dir) * Math.sin(s * 0.8) * p.amp)
      tmp.updateMatrix()
      ref.current.setMatrixAt(i, tmp.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[geo, mat, people.length]} castShadow frustumCulled={false} />
}

export default function Scene() {
  const { camera } = useThree()
  useLayoutEffect(() => {
    camera.position.set(0, 18.4, 23)
    camera.lookAt(0, 0, -7.6)
    camera.updateProjectionMatrix()
  }, [camera])
  return (
    <>
      <hemisphereLight args={['#ffffff', '#b9b5a6', 1.1]} />
      <directionalLight position={[-7, 10, -1]} intensity={1.6} castShadow
        shadow-mapSize={[2048, 2048]} shadow-radius={2} shadow-bias={-0.0004}
        shadow-camera-left={-22} shadow-camera-right={22} shadow-camera-top={22} shadow-camera-bottom={-22} shadow-camera-near={1} shadow-camera-far={40} />
      <fog attach="fog" args={['#e9e7dc', 33, 60]} />
      <directionalLight position={[2, 6, 14]} intensity={0.45} />
      <Floor />
      <Mark />
      <Crowd />
    </>
  )
}
