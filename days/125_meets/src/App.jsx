import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import Scene from './Scene.jsx'

const base = import.meta.env.BASE_URL
new FontFace('Inter', `url(${base}Inter.ttf)`, { weight: '100 900' }).load().then((ff) => document.fonts.add(ff)).catch(() => {})

const NAV = ['Meetups', 'Notes', 'Values', 'Archive', 'About', 'Contact']

function Glyph() {
  // 架空の印の平面版（ナビの丸アイコン）
  return (
    <svg viewBox="-2 -2 4 4" width="22" height="22"><g fill="#fff" transform="scale(1,-1)">
      <rect x="-1.7" y="-0.18" width="1.56" height="1.2" rx="0.34" />
      <circle cx="1.02" cy="0.5" r="0.56" />
      <rect x="0" y="-1.24" width="1.1" height="0.84" rx="0.22" />
      <circle cx="0.02" cy="-0.06" r="0.3" />
    </g></svg>
  )
}

export default function App() {
  return (
    <div className="stage">
      <Canvas className="gl" flat shadows={{ type: THREE.PCFSoftShadowMap }} dpr={[1, 2]} gl={{ antialias: true }}
        camera={{ fov: 32, near: 0.5, far: 200 }}
        onCreated={({ gl }) => gl.setClearColor('#e9e7dc', 1)}>
        <Scene />
      </Canvas>
      <div className="vig" />
      <div className="ui">
        <a className="logo"><Glyph /></a>
        <nav className="nav">{NAV.map((n) => <a key={n}>{n}</a>)}</nav>
        <a className="chat"><i style={{ background: '#e4572e' }} /><i style={{ background: '#f2b134' }} /><i style={{ background: '#2fa36b' }} /><i style={{ background: '#3d7fd9' }} /></a>
        <h1 className="head">Where craft <em>gathers.</em></h1>
        <p className="lead">Crit Circle is a monthly meetup sharing practical insights and honest<br />conversations on UX, product design, research, AI, and digital craft.</p>
        <a className="soon">Next meetup is coming soon</a>
      </div>
      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 125 — The Crowd That Gathers Around the Mark</span>
        <span>A study after UX Crunch. Brand and copy are fictional.</span>
      </a>
    </div>
  )
}
