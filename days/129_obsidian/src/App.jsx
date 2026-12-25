import { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import Scene from './Scene.jsx'

export default function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => { if (ready) document.body.dataset.ready = '1' }, [ready])
  return (
    <div className="page">
      <div className="bg" />
      <svg className="arc" viewBox="0 0 1440 900"><path d="M848,-5 C1060,40 1185,115 1185,215 C1185,330 1140,420 1080,472 C1000,545 930,580 846,615 C770,647 700,678 635,703 C580,725 530,745 492,769 C440,798 395,825 323,902" /></svg>
      <div className="plinth" />
      <div className="card left"><img src={`${import.meta.env.BASE_URL}room_snow.jpg`} alt="" /><b>P.</b></div>
      <div className="card right"><img src={`${import.meta.env.BASE_URL}room_sea.jpg`} alt="" /><b>I.</b></div>

      <header className="head">
        <div className="logo"><span>The</span><span>Umbral</span><span>Circle</span></div>
        <div className="tag">Made in Silence</div>
        <nav className="pills"><a>PLACES</a><i /><a>OBJECTS</a></nav>
        <a className="menu"><span className="lines" />MENU</a>
      </header>

      <h1 className="hl back"><span className="l1">Silence</span><span className="l2">Holds</span></h1>

      <Canvas
        className="gl"
        dpr={[1, 2]}
        camera={{ position: [0, 0, 9], fov: 24, near: 0.1, far: 100 }}
        gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      >
        <Suspense fallback={null}>
          <Scene onReady={() => setReady(true)} />
        </Suspense>
      </Canvas>

      <h1 className="hl front"><span className="l3">Faith</span></h1>
      <p className="side l">A Quiet Circle<br />for Makers</p>
      <p className="side r">Location<br />Undisclosed</p>
      <p className="vow"><span>Patience</span><span>Precedes</span><span>Craft /</span></p>
      <a className="cta">REQUEST ENTRY<i /></a>
      <div className="foot">MADE IN SILENCE</div>

      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 129 — The Stone That Holds a Night Sky</span>
        <span>A study after The Obsidian Assembly. Brand and copy are fictional.</span>
      </a>
    </div>
  )
}
