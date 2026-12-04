import React, { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import Scene from './Scene.jsx'

const base = import.meta.env.BASE_URL
new FontFace('Inter', `url(${base}Inter.ttf)`, { weight: '100 900' }).load().then((ff) => document.fonts.add(ff)).catch(() => {})
new FontFace('NotoJP', `url(${base}NotoSansJP-Medium-sub.otf)`, { weight: '500' }).load().then((ff) => document.fonts.add(ff)).catch(() => {})

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { err: null } }
  static getDerivedStateFromError(err) { return { err } }
  render() { return this.state.err ? null : this.props.children }
}

export default function App() {
  return (
    <div className="stage">
      <div className="ground" />
      <Canvas
        className="gl"
        dpr={2}
        gl={{ antialias: true, alpha: true }}
        camera={{ fov: 25, position: [0, 0, 6.2], near: 0.1, far: 60 }}
      >
        <Guard><Suspense fallback={null}><Scene /></Suspense></Guard>
      </Canvas>
      <div className="ui">
        <nav className="nav">
          <a>CalmBeam</a><a>KOUSEI</a><a>ABOUT US</a><a>RECRUIT</a><a className="ir">IR <i /></a><a>NEWS</a>
        </nav>
        <div className="brand">SHIROKO</div>
        <a className="jp">JP</a>
        <a className="contact">CONTACT</a>
        <h1 className="head">CalmBeamで、<br />鋼の手入れを、もっと静かに。</h1>
        <div className="scroll">SCROLL DOWN <span>↓</span></div>
        <div className="next"><i /></div>
      </div>
      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 126 — The Cylinder That Keeps Its Lathe Marks</span>
        <span>A study after TOYOKOH. Brand and copy are fictional.</span>
      </a>
    </div>
  )
}
