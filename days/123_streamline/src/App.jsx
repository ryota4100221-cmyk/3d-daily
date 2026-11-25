import { useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import Scene, { ringLabels, VIEW } from './Scene.jsx'

const NAV = [['01', 'PRODUCTS'], ['02', 'NEWS'], ['03', 'ABOUT'], ['04', 'CAREERS'], ['05', 'PRESS KIT'], ['06', 'CONTACT']]

function useClock() {
  const [t, setT] = useState('')
  useEffect(() => {
    const f = () => setT(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Tokyo', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: false }))
    f()
    const id = setInterval(f, 1000)
    return () => clearInterval(id)
  }, [])
  return t
}

export default function App() {
  const spinRef = useRef(0.36)
  const dragRef = useRef({ down: false, x: 0, y: 0, vel: 0.035, tiltY: 0 })
  const rotRef = useRef()
  const clock = useClock()
  const labels = ringLabels()

  useEffect(() => {
    let id
    const loop = () => {
      const deg = (((spinRef.current * 180) / Math.PI) % 360 + 360) % 360
      if (rotRef.current) rotRef.current.textContent = deg.toFixed(1) + '°'
      id = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(id)
  }, [])

  const onDown = (e) => { const d = dragRef.current; d.down = true; d.x = e.clientX; d.y = e.clientY }
  const onMove = (e) => {
    const d = dragRef.current
    if (!d.down) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    d.x = e.clientX; d.y = e.clientY
    spinRef.current += dx * 0.004
    d.vel = dx * 0.25
    d.tiltY = Math.max(-0.25, Math.min(0.25, d.tiltY + dy * 0.0015))
  }
  const onUp = () => { dragRef.current.down = false }

  return (
    <div className="stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
      <Canvas
        className="gl"
        orthographic
        flat
        dpr={[1, 2]}
        gl={{ antialias: true }}
        camera={{ left: -VIEW.W / 2, right: VIEW.W / 2, top: VIEW.H / 2, bottom: -VIEW.H / 2, near: 1, far: 6000, position: [0, 0, 2000] }}
        onCreated={({ gl }) => gl.setClearColor('#ffffff', 1)}
      >
        <Scene spinRef={spinRef} dragRef={dragRef} />
      </Canvas>

      <div className="frame">
        <header>
          <div className="logo">Tomevi</div>
          <nav>{NAV.map(([n, l]) => <span key={n}><i>{n}</i> {l}</span>)}</nav>
          <div className="meta"><span className="dot" />ONOMICHI, JP <span className="clk">{clock} JST</span> <span>JA <i>/</i> <i>EN</i></span></div>
        </header>

        <div className="coord">34.41° N<br />133.20° E</div>
        <div className="corp">TOMEVI INC.<br />EST. 2025</div>
        <div className="stats">
          <div className="row"><span>ROTATION</span><b ref={rotRef}>20.6°</b></div>
          <div className="bar" />
          <div className="row"><span>AXIAL TILT</span><b>23.4°</b></div>
        </div>

        {labels.map((l) => (
          <span key={l.d} className="ringlabel" style={{ left: l.sx, top: l.sy }}>{l.d}</span>
        ))}
        <span className="ringlabel eq">EQ 0°</span>

        <div className="mission"><span>// MISSION</span><span>CORP.TOMEVI.COM</span></div>
        <h1>人生の「余白」の意味を問い直し、<br />待つ時間をゼロへ近づける</h1>
        <p className="en">Rethinking the meaning of life’s margins, and bringing waiting time to zero.</p>

        <div className="news">
          <div className="thumb">
            <div className="h">Tomevi、尾道市の窓口で<br />AIヒアリングを試験導入</div>
            <div className="s">市民の待ち時間を短くする取り組みとして<br />2026年12月より窓口3か所で開始します</div>
            <span className="d">2026.11.25</span>
            <div className="band"><b>Tomevi</b><i>ONOMICHI CITY</i></div>
          </div>
          <div className="txt">
            <div className="lab">LATEST NEWS <i>·</i> 2026-11-25</div>
            <p>地方自治体の窓口で、AIヒアリングエージェント「Tomevi」の試験導入を開始しました</p>
          </div>
        </div>
      </div>

      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 123 — The Globe Combed into Streamlines</span>
        <span>A study after Kikuvi (corp.kikuvi.com). Brand and copy are fictional.</span>
      </a>
    </div>
  )
}
