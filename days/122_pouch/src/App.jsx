import React, { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import Scene, { Woven, Thumb } from './Scene.jsx'

class Guard extends React.Component {
  constructor(p) { super(p); this.state = { err: false } }
  static getDerivedStateFromError() { return { err: true } }
  render() { return this.state.err ? null : this.props.children }
}

const base = import.meta.env.BASE_URL
function useFonts() {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    const list = [
      new FontFace('Sora', `url(${base}Sora.ttf)`, { weight: '100 800' }),
      new FontFace('Archivo', `url(${base}Archivo.ttf)`, { weight: '100 900', stretch: '62% 125%' }),
      new FontFace('Inter', `url(${base}Inter.ttf)`, { weight: '100 900' }),
    ]
    Promise.all(list.map((f) => f.load().then((ff) => document.fonts.add(ff)).catch(() => null))).then(() => setOk(true))
  }, [])
  return ok
}

export default function App() {
  const ok = useFonts()
  return (
    <div className="stage">
      <div className="glow" />
      <header className="top">
        <div className="brand">
          <div className="logo">sanguina<small>HEALTHCARE</small></div>
          <div className="years"><b>25</b><span>YEARS</span></div>
        </div>
        <nav className="nav"><span>veratek</span><span>v·lab</span><span>v·sol</span><span>v·mach</span><span>veraflush</span></nav>
        <div className="btn user"><svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="8" r="4.2" fill="none" stroke="#fff" strokeWidth="1.6" /><path d="M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5" fill="none" stroke="#fff" strokeWidth="1.6" /></svg></div>
        <div className="btn menu"><i /><i /><i /></div>
      </header>

      <section className="card main">
        {ok && (
          <Canvas className="gl" dpr={[1, 2]} shadows="variance" flat gl={{ antialias: true }} camera={{ fov: 30, position: [0, 0.35, 12], near: 1, far: 40 }}>
            <Guard><Suspense fallback={null}><Scene /></Suspense></Guard>
          </Canvas>
        )}
        <h1>A careful range<br />of pouches</h1>
        <p className="kick">Browse the categories</p>
      </section>

      <section className="card side a">
        {ok && (
          <div className="ball">
            <Canvas dpr={[1, 2]} flat camera={{ fov: 30, position: [0, 0, 9.2] }} gl={{ alpha: true }}>
              <Woven />
            </Canvas>
          </div>
        )}
        <h2>Veraform</h2>
        <p className="kick">Reinventing care</p>
      </section>
      <section className="card side b">
        <h2>Timeline</h2>
        <p className="kick small">Our story</p>
        <div className="dots"><i /><i /><i /></div>
      </section>

      <aside className="pop">
        <p className="kick">Latest updates</p>
        <span className="x" />
        <h3>Sanguina Studio Receives a<br />Quiet Seal of Care for<br />Storage Pouches.</h3>
        <div className="thumb">
          {ok && (
            <Canvas dpr={[1, 2]} flat camera={{ fov: 30, position: [0, 0, 9.5] }}>
              <Guard><Suspense fallback={null}><Thumb /></Suspense></Guard>
            </Canvas>
          )}
        </div>
        <span className="go"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="#fff" strokeWidth="1.3" /></svg></span>
      </aside>

      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 122 — The Pouches That Stand on White Plinths</span>
        <span>A study after Demophorius (demophorius.com). Brand and copy are fictional.</span>
      </a>
    </div>
  )
}
