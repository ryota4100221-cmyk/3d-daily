import * as THREE from 'three'

// ── 袋の厚み：正方形 (u,v) を角丸の超楕円へ写し、縁で 0・中央で最大の厚みを持たせる
// 表と裏を同じ格子から作るので、縁でぴったり閉じる
export function pouchShapePoint(u, v, W, H, taper = 0.3, n = 7) {
  const s = Math.max(Math.abs(u), Math.abs(v))
  let x = u, y = v
  if (s > 1e-6) {
    const r = Math.pow(Math.pow(Math.abs(u), n) + Math.pow(Math.abs(v), n), 1 / n)
    x = (u * s) / r
    y = (v * s) / r
  }
  // 上の肩をすぼめる（口の方へ）
  const t = THREE.MathUtils.smoothstep(y, 0.6, 1.0)
  x *= 1 - taper * t * t
  // 重さで下がふくらむ（下 1/3 がわずかに広い）＋左右の非対称
  x *= 1 + 0.07 * THREE.MathUtils.smoothstep(-y, -0.1, 0.85)
  x += 0.04 * y * y * (u > 0 ? 1 : 0.4)
  return [x * W * 0.5, y * H * 0.5, s]
}

export function makePouchGeometry({ W = 1.7, H = 2.5, T = 0.32, taper = 0.3, seg = 64 }) {
  const pos = [], uv = [], idx = [], edge = []
  const N = seg
  for (let side = 0; side < 2; side++) {
    const sgn = side === 0 ? 1 : -1
    const base = pos.length / 3
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1
        const v = (j / N) * 2 - 1
        const [x, y, s] = pouchShapePoint(u, v, W, H, taper)
        // 液は下に溜まる＝下ほど厚い、中央は丸く膨らむ
        const sag = 1 + 0.5 * Math.exp(-Math.pow((v + 0.45) / 0.5, 2)) - 0.15 * Math.max(0, v)
        const wr = 0.08 * Math.sin(x * 6.3 + y * 2.1 + side) * Math.sin(y * 4.7 - x * 1.3) + 0.05 * Math.sin(y * 11 + x * 3)
        const z = T * Math.pow(Math.max(0, 1 - Math.pow(s, 7)), 0.45) * (sag + wr * (1 - s * s))
        pos.push(x, y, sgn * z)
        uv.push(x / W + 0.5, y / H + 0.5)
        edge.push(THREE.MathUtils.smoothstep(s, 0.93, 1.0) * 0.8)
      }
    }
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1
        if (side === 0) idx.push(a, b, d, a, d, c)
        else idx.push(a, d, b, a, c, d)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// 透明の耳（液の無い縁）：袋の輪郭より一回り大きい板＋上の吊り耳
export function makeSeamShape({ W, H, taper, pad = 0.15, tabH = 0.55 }) {
  const shape = new THREE.Shape()
  const pts = []
  const M = 160
  for (let k = 0; k < M; k++) {
    const a = (k / M) * Math.PI * 2
    const u = Math.cos(a), v = Math.sin(a)
    const m = Math.max(Math.abs(u), Math.abs(v))
    const [x, y] = pouchShapePoint(u / m, v / m, W + pad * 2, H + pad * 2, taper)
    pts.push(new THREE.Vector2(x, y))
  }
  // 上辺を平らな耳で継ぐ
  const top = H * 0.5 + pad
  const neckW = W * (1 - taper) * 0.5 + pad * 0.6
  const out = pts.filter((p) => p.y < top - 0.02 || Math.abs(p.x) > neckW)
  out.sort((p, q) => Math.atan2(p.y, p.x) - Math.atan2(q.y, q.x))
  shape.moveTo(out[0].x, out[0].y)
  for (const p of out) shape.lineTo(p.x, p.y)
  shape.closePath()
  // 上の耳（口の付け根）
  const tab = new THREE.Shape()
  const tw = neckW * 0.95
  tab.moveTo(-tw, top - 0.15)
  tab.lineTo(tw, top - 0.15)
  tab.lineTo(tw * 0.92, top + tabH)
  tab.lineTo(-tw * 0.92, top + tabH)
  tab.closePath()
  const hole = new THREE.Path()
  hole.absellipse(0, top + tabH - 0.14, 0.09, 0.05, 0, Math.PI * 2, false)
  tab.holes.push(hole)
  return [shape, tab]
}

// ── ラベルと液の赤を1枚に描く（UV は袋の外接矩形に対して平面）
function rnd(seed) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

export function makePouchTexture({ W, H, label, seed = 7, light = 0.0, brand = 'veratek' }) {
  const cw = 1024
  const ch = Math.round((cw * H) / W)
  const c = document.createElement('canvas')
  c.width = cw
  c.height = ch
  const g = c.getContext('2d')
  const R = rnd(seed)
  // 透明のフィルム（液の無い上の部分）
  g.fillStyle = 'rgba(236,233,233,0.32)'
  g.fillRect(0, 0, cw, ch)
  // 液面：口の下で少し盛り上がる3つのこぶ
  g.save()
  g.beginPath()
  const lv = ch * 0.11
  g.moveTo(0, lv)
  for (let k = 0; k <= 60; k++) {
    const x = (k / 60) * cw
    const hump = [0.33, 0.5, 0.67].reduce((a, c) => a + Math.exp(-Math.pow((x / cw - c) / 0.07, 2)), 0)
    g.lineTo(x, lv - hump * ch * 0.006)
  }
  g.lineTo(cw, ch)
  g.lineTo(0, ch)
  g.closePath()
  g.clip()
  g.filter = 'blur(6px)'
  const grd = g.createRadialGradient(cw * 0.36, ch * 0.3, cw * 0.05, cw * 0.48, ch * 0.5, cw * 0.85)
  grd.addColorStop(0, `rgb(${214 + light * 20},${62 + light * 40},${60 + light * 40})`)
  grd.addColorStop(0.5, `rgb(${182 + light * 25},${30 + light * 25},${34 + light * 25})`)
  grd.addColorStop(0.8, '#6c0c10')
  grd.addColorStop(1, '#3e0608')
  g.fillStyle = grd
  g.fillRect(0, 0, cw, ch)
  const v = g.createLinearGradient(0, 0, 0, ch)
  v.addColorStop(0, 'rgba(255,190,180,0.25)')
  v.addColorStop(0.5, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(30,0,0,0.5)')
  g.fillStyle = v
  g.fillRect(0, 0, cw, ch)
  if (light < 0) {
    g.fillStyle = `rgba(70,0,6,${-light * 0.6})`
    g.fillRect(0, 0, cw, ch)
  }
  // フィルムの撓みの筋
  for (let k = 0; k < 9; k++) {
    g.strokeStyle = `rgba(255,220,215,${0.05 + R() * 0.07})`
    g.lineWidth = 6 + R() * 14
    g.beginPath()
    const x = R() * cw
    g.moveTo(x, ch * 0.1)
    g.bezierCurveTo(x + (R() - 0.5) * 120, ch * 0.4, x + (R() - 0.5) * 120, ch * 0.7, x + (R() - 0.5) * 80, ch)
    g.stroke()
  }
  g.restore()
  g.filter = 'none'

  if (label) {
    const [lx0, ly0, lx1, ly1] = label // 割合（上が0）
    const x0 = lx0 * cw, y0 = ly0 * ch, w = (lx1 - lx0) * cw, h = (ly1 - ly0) * ch
    g.fillStyle = '#f4f3f2'
    g.beginPath(); g.roundRect(x0, y0, w, h, w * 0.035); g.fill()
    g.strokeStyle = 'rgba(0,0,0,0.12)'
    g.lineWidth = 2
    g.stroke()
    const ink = '#2a2a2c'
    const u = w / 100 // ラベル幅の1%
    // ブランド
    g.fillStyle = ink
    g.font = `700 ${u * 7}px Sora, sans-serif`
    g.textBaseline = 'top'
    g.fillText(brand, x0 + u * 5, y0 + u * 5)
    g.font = `600 ${u * 2.6}px Archivo, sans-serif`
    g.fillText('SINGLE CARE POUCH  450 ML', x0 + u * 5, y0 + u * 15.5)
    // 右上の図の枠
    g.lineWidth = u * 0.4
    g.strokeStyle = ink
    g.strokeRect(x0 + u * 56, y0 + u * 4, u * 39, u * 16)
    g.beginPath()
    g.moveTo(x0 + u * 70, y0 + u * 4)
    g.lineTo(x0 + u * 70, y0 + u * 20)
    g.stroke()
    g.strokeRect(x0 + u * 59, y0 + u * 7, u * 8, u * 9)
    for (let k = 0; k < 3; k++) {
      g.fillRect(x0 + u * 73, y0 + u * (7 + k * 4.5), u * (12 + R() * 8), u * 1.2)
    }
    // 小さな文字の行
    const lines = (yy, n, x, wmax) => {
      for (let k = 0; k < n; k++) {
        g.fillStyle = `rgba(40,40,44,${0.45 + R() * 0.35})`
        g.fillRect(x, yy + k * u * 2.1, wmax * (0.4 + R() * 0.6), u * 0.8)
      }
    }
    lines(y0 + u * 21, 5, x0 + u * 5, u * 40)
    // 中央の罫
    g.fillStyle = 'rgba(40,40,44,0.6)'
    g.fillRect(x0 + u * 3, y0 + h * 0.36, w - u * 6, u * 0.35)
    g.fillRect(x0 + u * 55, y0 + h * 0.36, u * 0.35, h * 0.38)
    lines(y0 + h * 0.36 + u * 3, 9, x0 + u * 58, u * 36)
    // 記号の列
    for (let k = 0; k < 7; k++) {
      const cx = x0 + u * (7 + k * 6.6), cy = y0 + h * 0.36 + u * 14
      g.strokeStyle = ink
      g.lineWidth = u * 0.45
      if (k % 3 === 0) g.strokeRect(cx - u * 2.2, cy - u * 2.2, u * 4.4, u * 4.4)
      else if (k % 3 === 1) {
        g.beginPath(); g.arc(cx, cy, u * 2.3, 0, Math.PI * 2); g.stroke()
      } else {
        g.beginPath(); g.moveTo(cx, cy - u * 2.4); g.lineTo(cx + u * 2.5, cy + u * 2); g.lineTo(cx - u * 2.5, cy + u * 2); g.closePath(); g.stroke()
      }
    }
    g.fillStyle = ink
    g.font = `700 ${u * 4}px Archivo, sans-serif`
    g.fillText('CE', x0 + u * 5, y0 + h * 0.36 + u * 20)
    lines(y0 + h * 0.36 + u * 21, 3, x0 + u * 14, u * 38)
    // QR
    const qx = x0 + u * 62, qy = y0 + h * 0.56, qs = u * 12
    for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
      if (R() > 0.5 || (a < 3 && b < 3) || (a > 8 && b < 3) || (a < 3 && b > 8)) {
        g.fillStyle = ink
        g.fillRect(qx + (a * qs) / 12, qy + (b * qs) / 12, qs / 12 + 0.5, qs / 12 + 0.5)
      }
    }
    lines(y0 + h * 0.6, 2, x0 + u * 78, u * 16)
    // 下の罫とバーコード2本
    g.fillStyle = 'rgba(40,40,44,0.6)'
    g.fillRect(x0 + u * 3, y0 + h * 0.76, w - u * 6, u * 0.35)
    const bar = (bx, by, bw, bh) => {
      let xx = bx
      while (xx < bx + bw) {
        const t = 0.25 + R() * 1.2
        if (R() > 0.42) { g.fillStyle = ink; g.fillRect(xx, by, u * t * 0.55, bh) }
        xx += u * t * 0.7
      }
    }
    g.strokeStyle = ink
    g.lineWidth = u * 0.3
    g.strokeRect(x0 + u * 5, y0 + h * 0.79, u * 5, u * 3)
    g.strokeRect(x0 + u * 52, y0 + h * 0.79, u * 5, u * 3)
    lines(y0 + h * 0.79 + u * 0.6, 1, x0 + u * 12, u * 20)
    lines(y0 + h * 0.79 + u * 0.6, 1, x0 + u * 59, u * 20)
    bar(x0 + u * 5, y0 + h * 0.79 + u * 5, u * 40, h * 0.12)
    bar(x0 + u * 52, y0 + h * 0.79 + u * 5, u * 40, h * 0.12)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
