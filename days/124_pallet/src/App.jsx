import { Canvas } from '@react-three/fiber'
import Scene from './Scene.jsx'

const base = import.meta.env.BASE_URL
for (const f of [
  new FontFace('Archivo', `url(${base}Archivo.ttf)`, { weight: '100 900', stretch: '62% 125%' }),
  new FontFace('Inter', `url(${base}Inter.ttf)`, { weight: '100 900' }),
]) f.load().then((ff) => document.fonts.add(ff)).catch(() => {})

const NAV = ['HOME', 'SERVICES', 'LOGISTICS', 'PRODUCTS', 'CAREERS', 'CONTACT']

export default function App() {
  return (
    <div className="stage">
      <Canvas className="gl" orthographic flat dpr={[1, 2]} gl={{ antialias: true }}
        camera={{ position: [0, 0, 1000], near: 1, far: 5000, zoom: 1 }}
        onCreated={({ gl }) => gl.setClearColor('#16181f', 1)}>
        <Scene />
      </Canvas>
      <div className="ui">
        <nav className="nav">{NAV.map((n, i) => <a key={n} className={i === 0 ? 'on' : ''}>{n}</a>)}</nav>
        <p className="tag">PALLETS. EXPORT CRATES. OUR OWN FLEET.</p>
        <h1 className="mark">HALBERG PALETTEN</h1>
        <p className="lead">We build, pack and deliver.<br />From Lindhausen, with our own<br />trucks, right on time.</p>
        <a className="quote">REQUEST A QUOTE</a>
        <div className="scroll"><i>↓</i>KEEP SCROLLING</div>
        <div className="card">
          <svg className="deco" viewBox="0 0 80 90" fill="none" stroke="rgba(243,235,220,0.45)" strokeWidth="1"><path d="M2 58 L40 40 M14 88 L26 52 L52 70 M20 92 L60 84" /></svg>
          <h2>HOLZWERKE<br />HALBERG,<br />LINDHAUSEN.</h2>
          <hr />
          <p>Around the clock.<br />Around the world.</p>
        </div>
      </div>
      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 124 — The Pallet Under Moving Leaf Shade</span>
        <span>A study after RÜPAL – Rückerl Paletten. Brand and copy are fictional.</span>
      </a>
    </div>
  )
}
