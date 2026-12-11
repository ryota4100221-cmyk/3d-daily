import React, { Suspense, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame } from '@react-three/fiber'
import { useGLTF, Environment, Lightformer } from '@react-three/drei'

const base = import.meta.env.BASE_URL
const S = 168
const px = (x, y, d = 0) => [(x - 720) / S, (450 - y) / S, d]

// 地：左が青紫、中央〜右が明るい藤色、左上に灰みのかかった帯
function Backdrop() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: {},
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying vec2 vUv;
      vec3 srgb(vec3 c){ return pow(c, vec3(2.2)); }
      void main(){
        vec2 p = (vUv - 0.5) * vec2(16.0/13.7, 10.0/8.57) + 0.5;   // 画面の 0..1
        vec3 TL = srgb(vec3(0.48,0.44,0.72)), TR = srgb(vec3(0.45,0.50,0.77));
        vec3 BL = srgb(vec3(0.50,0.44,0.80)), BR = srgb(vec3(0.78,0.65,0.85));
        vec3 c = mix(mix(BL, BR, smoothstep(0.0,1.0,p.x)), mix(TL, TR, smoothstep(0.0,1.0,p.x)), smoothstep(0.0,1.0,p.y));
        // 中央の明るい藤色（桃み）
        c = mix(c, srgb(vec3(0.76,0.68,0.90)), 0.75*exp(-pow(length((p-vec2(0.38,0.55))*vec2(1.3,1.0))/0.30, 2.0)));
        c = mix(c, srgb(vec3(0.86,0.74,0.90)), 0.55*exp(-pow(length((p-vec2(0.20,0.62))*vec2(1.4,1.0))/0.18, 2.0)));
        // 左の中ほどの青紫の深み
        c = mix(c, srgb(vec3(0.53,0.45,0.82)), 0.6*exp(-pow(length((p-vec2(0.02,0.45))*vec2(1.0,0.7))/0.12, 2.0)));
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), [])
  return <mesh position={[0, 0, -6]} material={mat}><planeGeometry args={[16, 10]} /></mesh>
}

function labelTexture() {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 2048
  const g = c.getContext('2d')
  g.scale(2, 2)
  g.clearRect(0, 0, 2048, 1024)
  g.fillStyle = '#4b4a9c'; g.textAlign = 'center'
  g.font = '300 210px Inter'; g.fillStyle = '#aaa4dc'; g.fillText('Nuvel', 1240, 480); g.fillStyle = '#4b4a9c'; g.fillText('Nuvel', 1024, 250)
  g.font = '700 54px Inter'; g.fillText('SEALING DEW OIL', 1024, 620)
  g.font = '700 70px Inter'; g.fillText('SHAMPOO', 1024, 700)
  g.font = '400 30px Inter'; g.fillStyle = '#6a68b0'
  ;['Sealed in a quiet, glassy veil,', 'we keep each strand soft and clear', 'through the long dry season,', 'and give it back its light.'].forEach((t, i) => g.fillText(t, 1024, 790 + i * 42))
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16
  return t
}

function Bottle({ nodes }) {
  const label = useMemo(labelTexture, [])
  const mats = useMemo(() => ({
    body: new THREE.MeshPhysicalMaterial({ color: '#e4e4ec', metalness: 0.38, roughness: 0.14, iridescence: 0.7, iridescenceIOR: 1.6, iridescenceThicknessRange: [300, 900], envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.04 }),
    collar: new THREE.MeshPhysicalMaterial({ color: '#b8b8c2', metalness: 0.6, roughness: 0.18, envMapIntensity: 1.0, iridescence: 0 }),
    pump: new THREE.MeshPhysicalMaterial({ color: '#eeeaf6', metalness: 0.4, roughness: 0.15, envMapIntensity: 1.3 }),
  }), [])
  // 透けた瓶に見せる：正面（視線に向く面）は奥の暗い灰が透けて暗く、縁ほど明るい
  mats.body.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float facing = abs(dot(normal, normalize(vViewPosition)));
      float h = vObj.y;
      // 透けた瓶：正面は奥が透けて暗く、縁ほど明るい。肩の下は中の銀の筒が暗く透ける
      diffuseColor.rgb *= mix(1.0, 0.62, smoothstep(0.30, 0.95, facing));
      float inner = smoothstep(0.55, 0.95, facing) * smoothstep(-1.4, -0.2, h) * (1.0 - smoothstep(0.55, 0.8, h));
      diffuseColor.rgb *= mix(1.0, 0.62, inner);
      // 胴の下半は中身の虹（桃・水色）
      vec3 irid = 0.5 + 0.5*cos(6.2832*(h*0.45 + facing*0.9 + vec3(0.0, 0.33, 0.67)));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*(0.75 + 0.5*irid), 0.55*smoothstep(-0.4, -1.8, h));`)
  }
  return (
    <group>
      <mesh geometry={nodes.bottle_body.geometry} material={mats.body} />
      <mesh geometry={nodes.bottle_collar.geometry} material={mats.collar} />
      <mesh geometry={nodes.bottle_pump.geometry} material={mats.pump} />
      <group position={px(505, 315, 0)} rotation={[THREE.MathUtils.degToRad(-7), 0, THREE.MathUtils.degToRad(10.7), 'ZXY']}>
        <mesh position={[0, -1.42, 0]}>
          <cylinderGeometry args={[0.808, 0.808, 2.6, 96, 1, true, -Math.PI * 0.45, Math.PI * 0.9]} />
          <meshBasicMaterial map={label} alphaTest={0.35} toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}

function Gel({ nodes }) {
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: '#ffffff', metalness: 0, roughness: 0.03, transmission: 1, thickness: 0.45, ior: 1.4,
    iridescence: 0.0, iridescenceIOR: 1.8, iridescenceThicknessRange: [100, 1200],
    attenuationColor: '#e4dcff', attenuationDistance: 10, envMapIntensity: 1.0, clearcoat: 1, clearcoatRoughness: 0.02,
    specularIntensity: 1, dispersion: 0,
  }), [])
  // 膜（ボトルの右＝世界 x > 0.3）だけ厚く屈折させる。殻は薄いまま（銘板を読ませる）
  mat.onBeforeCompile = (sh) => {
    let chunk = THREE.ShaderChunk.transmission_fragment
    // 膜（ボトルの右＝世界 x > 0.2）だけ厚く屈折させ、殻の頭（y > 0.6）は薄く（ポンプを読ませる）
    chunk = chunk.replace('material.thickness = thickness;',
      'material.thickness = thickness * mix(mix(1.0, 0.25, smoothstep(0.6, 1.2, vWorldPosition.y)), 3.8, smoothstep(0.2, 1.6, vWorldPosition.x));')
    // 膜は「奥の環境」を屈折で映す（地だけを映すと平たい板になる）。殻は縁ほど。波長ごとに曲がりをずらして虹の縁
    chunk = chunk.replace('totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );', `
      #ifdef ENVMAP_TYPE_CUBE_UV
        float fr = 1.0 - clamp(dot(n, v), 0.0, 1.0);
        float wS = max(smoothstep(0.25, 1.3, pos.x) * ENVW, pow(fr, 2.0) * 0.5);
        vec3 eR = textureCubeUV(envMap, envMapRotation * normalize(mix(-v, -n, 0.42)), 0.02).rgb;
        vec3 eG = textureCubeUV(envMap, envMapRotation * normalize(mix(-v, -n, 0.50)), 0.02).rgb;
        vec3 eB = textureCubeUV(envMap, envMapRotation * normalize(mix(-v, -n, 0.58)), 0.02).rgb;
        vec3 envT = vec3(eR.r, eG.g, eB.b) * envMapIntensity;
        transmitted.rgb = mix(transmitted.rgb, envT, wS);
      #endif
      totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <transmission_fragment>', chunk.replace('ENVW', '0.38'))
  }
  const bub = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; void main(){
      float f = 1.0 - abs(dot(vN, vV));
      float rim = smoothstep(0.35, 0.9, f);
      float spec = smoothstep(0.82, 0.95, dot(vN, normalize(vec3(-0.5,0.6,0.6))));
      vec3 c = mix(vec3(0.33,0.27,0.62), vec3(1.0), max(spec, rim*0.85));
      gl_FragColor = vec4(c, 0.18 + 0.85*rim + spec);
    }`,
  }), [])
  const gel = nodes.gel || nodes.gel_sheet
  return (
    <group>
      <mesh geometry={gel.geometry} material={mat} />
      <mesh geometry={nodes.gel_bubbles.geometry} material={bub} renderOrder={10} />
    </group>
  )
}

const FREE = [[110, 232, 36, 0.3], [285, 582, 25, 0.6], [280, 508, 20, 0.6], [240, 662, 13, 0.4], [682, 52, 15, -0.5], [1365, 97, 21, -0.5], [1290, 120, 14, -0.5], [1218, 322, 9, 0], [255, 522, 9, 0.4], [770, 360, 7, 0]]
function Droplets() {
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#efeaff', roughness: 0.03, transmission: 1, thickness: 0.6, ior: 1.4, iridescence: 0.8, attenuationColor: '#c4b2ff', attenuationDistance: 3, envMapIntensity: 1.8 }), [])
  return FREE.map(([x, y, r, d], i) => (
    <mesh key={i} position={px(x, y, d)} material={mat}><sphereGeometry args={[r / S * (10 - d) / 10, 48, 32]} /></mesh>
  ))
}

function Model() {
  const { nodes } = useGLTF(base + 'wrap.glb')
  const g = useRef()
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (g.current) { g.current.rotation.z = Math.sin(t * 0.35) * 0.006; g.current.position.y = Math.sin(t * 0.5) * 0.015 }
  })
  return (
    <group ref={g}>
      <Bottle nodes={nodes} />
      <Gel nodes={nodes} />
    </group>
  )
}

export default function Scene() {
  return (
    <Canvas dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 30, position: [0, 0, 10], near: 0.1, far: 50 }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.0 }}>
      <Backdrop />
      <Suspense fallback={null}>
        <Model />
        <ambientLight intensity={1.1} color="#f4f0ff" />
        <directionalLight position={[-4, 5, 6]} intensity={2.2} color="#ffffff" />
        <Droplets />
        <Environment resolution={512} frames={1}>
          <color attach="background" args={['#5a4ea0']} />
          <Lightformer form="rect" intensity={3} color="#ffffff" position={[-3, 4, 5]} rotation={[0.6, -0.5, 0]} scale={[6, 2, 1]} />
          <Lightformer form="rect" intensity={2.0} color="#f2ecff" position={[4, 2, 5]} rotation={[0, 0.7, 0]} scale={[3, 8, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#a8f0ff" position={[5, -3, 2]} rotation={[0, 1.2, 0]} scale={[2, 6, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#ffffff" position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 3, 1]} />
          <Lightformer form="circle" intensity={1.2} color="#ff9fe0" position={[2, -1, 5]} scale={[4, 4, 1]} />
          <Lightformer form="circle" intensity={1} color="#7fe8ff" position={[5, 3, 3]} scale={[3, 3, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#c9b6ff" position={[-6, 0, 0]} rotation={[0, Math.PI / 2, 0]} scale={[3, 10, 1]} />
          {[-3, 2.5].map((x, i) => (
            <Lightformer key={i} form="rect" intensity={5} color="#ffffff" position={[x, 1 - i * 0.5, 6]} rotation={[0, Math.atan2(x, 6), 1.0]} scale={[0.12, 12, 1]} />
          ))}
          {[-3, 0.5, 2.5].map((x, i) => (
            <Lightformer key={'d' + i} form="rect" intensity={1} color="#2c2468" position={[x, -1 + i, 6]} rotation={[0, Math.atan2(x, 6), -0.5]} scale={[0.6, 12, 1]} />
          ))}
          <Lightformer form="rect" intensity={1.5} color="#e2d6ff" position={[0, 0, -7]} scale={[9, 12, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#7a74e6" position={[2.8, 2, -6]} rotation={[0, 0, 0.8]} scale={[1.4, 14, 1]} />
          <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[-2, 2, -6]} rotation={[0, 0, 0.9]} scale={[0.35, 14, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#ffffff" position={[2.5, -1, -6]} rotation={[0, 0, 0.7]} scale={[0.2, 14, 1]} />
          <Lightformer form="rect" intensity={1.0} color="#eab4f0" position={[0.5, 1, -6]} rotation={[0, 0, 0.8]} scale={[1.6, 14, 1]} />
          <Lightformer form="rect" intensity={1.1} color="#9fe6ff" position={[-0.8, -0.5, -6]} rotation={[0, 0, 0.8]} scale={[0.9, 14, 1]} />
          <Lightformer form="rect" intensity={1} color="#8a80d0" position={[4, 0, -6]} rotation={[0, 0, 0.8]} scale={[2.2, 14, 1]} />
          <Lightformer form="rect" intensity={1} color="#8a80d0" position={[-4.5, 0, -6]} rotation={[0, 0, 0.8]} scale={[2, 14, 1]} />
          <Lightformer form="rect" intensity={1.5} color="#2a2260" position={[0, -6, 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[14, 6, 1]} />
        </Environment>
      </Suspense>
    </Canvas>
  )
}
