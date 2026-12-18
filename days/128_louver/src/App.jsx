import { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import Scene from './Scene.jsx'

function Clock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id) }, [])
  const p = (n) => String(n).padStart(2, '0')
  return <div className="clock">{`${now.getFullYear()}/${p(now.getMonth() + 1)}/${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`}</div>
}

export default function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => { if (ready) document.body.dataset.ready = '1' }, [ready])
  return (
    <div className="page">
      <Canvas
        className="gl"
        orthographic
        dpr={[1, 2]}
        camera={{ position: [0, 0, 20], zoom: 100, near: 0.1, far: 100 }}
        gl={{ antialias: true, toneMapping: THREE.NoToneMapping }}
        onCreated={({ gl }) => gl.setClearColor('#0e0f10')}
      >
        <Suspense fallback={null}>
          <Scene onReady={() => setReady(true)} />
        </Suspense>
      </Canvas>

      <nav className="nav"><a>BLOG</a><span>|</span><a>CONTACT</a></nav>
      <div className="hero">
        <h1>HALOGRAIN</h1>
        <p>光の届くところまで、私たちはひとつずつ丁寧につくり続けていく</p>
        <div className="scroll"><span>SCROLL</span><i /></div>
      </div>
      <div className="coord">35.0116° N, 135.7681° E</div>
      <Clock />

      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 128 — The Louvers Raked by a Ring of Light</span>
        <span>A study after GRAMPIXEL. Brand and copy are fictional.</span>
      </a>
    </div>
  )
}
