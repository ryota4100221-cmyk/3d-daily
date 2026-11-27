import * as THREE from 'three'

// ---- small deterministic noise --------------------------------------------
function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function noise1D(seed, n = 512) {
  const r = rng(seed)
  const v = Array.from({ length: n }, r)
  return (x) => {
    const i = Math.floor(x), f = x - i
    const a = v[((i % n) + n) % n], b = v[(((i + 1) % n) + n) % n]
    const u = f * f * (3 - 2 * f)
    return a + (b - a) * u
  }
}

// ---- pine board: long grain along x ----------------------------------------
// w×h px canvas. knots: [{x,y,r}] in px.
export function makeBoardTexture({ w = 1100, h = 132, seed = 1, knots = [], nails = [], endGrain = false }) {
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const ctx = cv.getContext('2d')
  const img = ctx.createImageData(w, h)
  const n1 = noise1D(seed * 7 + 1), n2 = noise1D(seed * 13 + 5), n3 = noise1D(seed * 31 + 9)
  const r = rng(seed * 101)
  const phase = r() * 100
  const bend = 0.6 + r() * 0.8
  const centreY = h * (0.2 + r() * 0.6)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // flat-sawn: rings are parabolic "cathedrals" around a slowly wandering centre line
      let dy = y - centreY - 10 * (n1(x * 0.0025 + phase) - 0.5) * h * 0.012
      let t = Math.abs(dy) * 0.5 + Math.pow(Math.max(0, (x - w * (0.3 + 0.4 * n2(phase))) / w), 2) * 0 + bend * 14 * n2(x * 0.0016 + phase) - (Math.abs(dy) < h * 0.5 ? 0 : 0)
      // knots twist the rings
      for (const k of knots) {
        const dx = x - k.x, dk = y - k.y
        const d = Math.sqrt(dx * dx * 0.35 + dk * dk)
        const wgt = Math.exp(-(d * d) / (k.r * k.r * 10))
        t = t * (1 - wgt * 0.6) + (d * 1.3 + 40) * wgt * 0.6
      }
      const ring = t / 16
      const f = ring - Math.floor(ring)
      // late wood: thin darker band
      // broad soft band (summer wood) + thin crisp late-wood edge, low contrast
      const band = 0.5 + 0.5 * Math.sin(f * Math.PI * 2)
      const edge = Math.pow(Math.max(0, Math.sin(f * Math.PI * 2 - 1.2)), 40)
      const streak = (n3(y * 2.1 + 40 + x * 0.002) - 0.5) * 0.07 + (n1(y * 0.45 + x * 0.003) - 0.5) * 0.05
      let R = 244, G = 224, B = 184
      const dark = 0.08 * band + 0.08 * edge + streak + 0.035 * n2(y * 0.05 + x * 0.001)
      R -= dark * 200; G -= dark * 290; B -= dark * 420
      const i = (y * w + x) * 4
      img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  // knots
  for (const k of knots) {
    const g = ctx.createRadialGradient(k.x, k.y, 0, k.x, k.y, k.r * 1.6)
    g.addColorStop(0, 'rgba(112,52,28,0.95)')
    g.addColorStop(0.55, 'rgba(140,72,38,0.92)')
    g.addColorStop(0.8, 'rgba(170,110,60,0.45)')
    g.addColorStop(1, 'rgba(190,140,90,0)')
    ctx.fillStyle = g
    ctx.beginPath(); ctx.ellipse(k.x, k.y, k.r * 1.6, k.r * 1.2, 0, 0, Math.PI * 2); ctx.fill()
  }
  // nails
  for (const n of nails) {
    ctx.fillStyle = 'rgba(40,30,24,0.9)'
    ctx.beginPath(); ctx.arc(n.x, n.y, 2.2, 0, Math.PI * 2); ctx.fill()
  }
  // soft edge shading on long edges
  const eg = ctx.createLinearGradient(0, 0, 0, h)
  eg.addColorStop(0, 'rgba(120,90,50,0.18)')
  eg.addColorStop(0.05, 'rgba(120,90,50,0)')
  eg.addColorStop(0.95, 'rgba(120,90,50,0)')
  eg.addColorStop(1, 'rgba(90,60,30,0.28)')
  ctx.fillStyle = eg; ctx.fillRect(0, 0, w, h)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.NoColorSpace
  tex.anisotropy = 8
  return tex
}

// ---- leaf shade mask: white = sun, black = leaf shadow -----------------------
export function makeLeafMask({ w = 1024, h = 640, seed = 3, blur = 14, leaves = 220, scale = 1, branches = 20 }) {
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const ctx = cv.getContext('2d')
  const r = rng(seed)
  const tmp = document.createElement('canvas')
  tmp.width = w; tmp.height = h
  const t = tmp.getContext('2d')
  t.fillStyle = '#fff'; t.fillRect(0, 0, w, h)
  t.fillStyle = '#000'
  // fronds: a curved rachis with narrow leaflets on both sides (fern / palm shade)
  for (let b = 0; b < branches; b++) {
    let x = r() * w * 1.2 - w * 0.1, y = r() * h * 1.1 - h * 0.1
    let a = Math.PI * (0.25 + r() * 0.6) * (r() < 0.5 ? 1 : -1)
    const segs = 9 + Math.floor(r() * 9)
    const curl = (r() - 0.5) * 0.12
    const step = 13 * scale
    t.lineWidth = 3 * scale; t.strokeStyle = '#000'
    for (let s2 = 0; s2 < segs; s2++) {
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step
      t.beginPath(); t.moveTo(x, y); t.lineTo(nx, ny); t.stroke()
      x = nx; y = ny; a += curl
      const k = 1 - Math.abs(s2 / segs - 0.4) * 1.1
      const L = (26 + r() * 14) * scale * Math.max(0.35, k), W = (5 + r() * 3) * scale
      for (const side of [-1, 1]) {
        const la = a + side * (0.95 + (r() - 0.5) * 0.3)
        const cx = x + Math.cos(la) * L * 0.9, cy = y + Math.sin(la) * L * 0.9
        t.beginPath(); t.ellipse(cx, cy, L, W, la, 0, Math.PI * 2); t.fill()
      }
    }
  }
  ctx.filter = `blur(${blur}px)`
  ctx.drawImage(tmp, 0, 0)
  ctx.filter = 'none'
  const tex = new THREE.CanvasTexture(cv)
  tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping
  return tex
}
