import React from 'react'
import Scene from './Scene.jsx'

const base = import.meta.env.BASE_URL
const fonts = `@font-face{font-family:'Inter';src:url(${base}Inter.ttf) format('truetype');font-weight:100 900}@font-face{font-family:'SerifJP';src:url(${base}SerifJP-sub.otf) format('opentype')}`

export default function App() {
  return (
    <>
      <style>{fonts}</style>
      <div className="stage"><Scene /></div>
      <div className="logo">Nuvel</div>
      <nav className="nav"><span>CONCEPT</span><span>PRODUCT＋</span><span>TOPICS</span><span>SHOP LIST</span><span>FAQ</span></nav>
      <div className="copy">
        <div className="l1">高密度<sup>※1</sup>うるおい封入で</div>
        <div className="l2">至高<sup>※2</sup>のツヤ髪へ</div>
      </div>
      <div className="dots"><i /><i /><i /></div>
      <a className="credit" href="../../">
        <b>3D Daily</b>
        <span className="t">Day 127 — The Gel That Wraps the Bottle</span>
        <span>A study after Qurap. Brand and copy are fictional.</span>
      </a>
    </>
  )
}
