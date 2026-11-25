// 流線を梳いた球 — 球面上のベクトル場を積分して折れ線にする（Day 123）
import * as THREE from 'three'

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randDir(r) {
  const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z)
  return new THREE.Vector3(s * Math.cos(a), z, s * Math.sin(a))
}

// 波の和のベクトル場（滑らか・決定的）
export function makeField(seed, opts = {}) {
  const r = rng(seed)
  const { waves = 9, amp = 0.55, zonal = 1.0, kmin = 1.4, kmax = 4.2, mode = 'zonal', axis2 = null, w2 = 0.8 } = opts
  const W = []
  for (let i = 0; i < waves; i++) {
    const k = randDir(r).multiplyScalar(kmin + (kmax - kmin) * r())
    const d = randDir(r)
    W.push({ k, d, ph: r() * Math.PI * 2, a: (0.5 + r()) / waves })
  }
  const up = new THREE.Vector3(0, 1, 0)
  const v = new THREE.Vector3(), e = new THREE.Vector3()
  return (p, out) => {
    v.set(0, 0, 0)
    for (const w of W) v.addScaledVector(w.d, w.a * Math.sin(w.k.dot(p) + w.ph))
    v.multiplyScalar(amp * 3)
    // 赤道方向の帯流（極に近いほど弱める）
    if (mode === 'meridian') {
      // 一定の向き up を接平面へ射影＝ −up の湧き口から +up の吸い込み口へ流れる子午線
      e.copy(up).addScaledVector(p, -p.y)
      v.addScaledVector(e, zonal * Math.min(1, Math.max(0, 0.3 - p.y)))  // 湧き口（−up）のまわりだけ
      if (axis2) { e.crossVectors(axis2, p); v.addScaledVector(e, w2) }
    } else {
      e.crossVectors(up, p)
      const el = e.length()
      e.multiplyScalar(zonal * el)  // |e| = sin(余緯度)＝極で 0
      v.add(e)
    }
    // 接平面へ射影
    v.addScaledVector(p, -v.dot(p))
    return out.copy(v)
  }
}

// 線の束を作る：position（単位球面上）・aT（線の中での位置 0..1）・aA（線の濃さ）・aS（線ごとの乱数）
export function buildStreamlines({ count = 5000, seed = 7, step = 0.011, minSteps = 24, maxSteps = 110, field, jitter = 0.3, seedBias = null }) {
  const r = rng(seed)
  const pos = [], tt = [], aa = [], ss = []
  const p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Vector3(), mid = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    p.copy(randDir(r))
    if (seedBias && r() < seedBias.frac) { p.copy(seedBias.pick(r)) }
    const ang = (r() * 2 - 1) * jitter, ca = Math.cos(ang), sa = Math.sin(ang)
    const rot = (pp, vv) => { // 接平面内で ang だけ回す
      const c = new THREE.Vector3().crossVectors(pp, vv)
      return vv.multiplyScalar(ca).addScaledVector(c, sa)
    }
    const n = Math.floor(minSteps + (maxSteps - minSteps) * Math.pow(r(), 1.4))
    const alpha = 0.14 + 0.56 * Math.pow(r(), 2.6)
    const sd = r()
    const pts = [p.clone()]
    for (let s = 0; s < n; s++) {
      // 中点法
      field(p, v)
      if (v.lengthSq() < 1e-8) break
      v.normalize(); rot(p, v)
      mid.copy(p).addScaledVector(v, step * 0.5).normalize()
      field(mid, q)
      if (q.lengthSq() < 1e-8) break
      q.normalize(); rot(mid, q)
      p.addScaledVector(q, step).normalize()
      pts.push(p.clone())
    }
    const m = pts.length - 1
    for (let s = 0; s < m; s++) {
      const a = pts[s], b = pts[s + 1]
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z)
      tt.push(s / m, (s + 1) / m)
      aa.push(alpha, alpha)
      ss.push(sd, sd)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aT', new THREE.Float32BufferAttribute(tt, 1))
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aa, 1))
  g.setAttribute('aS', new THREE.Float32BufferAttribute(ss, 1))
  return g
}

export function spherePoints({ count, seed, rmin = 1.0, rmax = 1.0 }) {
  const r = rng(seed)
  const pos = [], size = [], shade = []
  for (let i = 0; i < count; i++) {
    const d = randDir(r).multiplyScalar(rmin + (rmax - rmin) * r())
    pos.push(d.x, d.y, d.z)
    size.push(3 + 2 * Math.pow(r(), 1.5))
    shade.push(0.55 + 0.25 * r())
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1))
  return g
}

// 縁の鉤：画面の円の内側で、縁に沿って上り、右下の流れの向きへ巻き戻る毛（px・球の中心が原点）
export function buildHooks({ count = 700, seed = 41, R = 555, flowDeg = -27, a0 = 95, a1 = 215 }) {
  const r = rng(seed)
  const pos = [], tt = [], aa = [], ss = []
  const target = (flowDeg * Math.PI) / 180
  for (let i = 0; i < count; i++) {
    const th = ((a0 + (a1 - a0) * r()) * Math.PI) / 180
    const r0 = R * (0.955 + 0.04 * r())
    let x = r0 * Math.cos(th), y = r0 * Math.sin(th)
    let h = th - Math.PI / 2 // 縁に沿って時計回り（左の縁では上向き）
    const along = 6 + 50 * r(), rho = 10 + 18 * r(), tail = 50 + 130 * Math.pow(r(), 1.3)
    const wob = (r() - 0.5) * 0.004, ph = r() * 6.28
    const alpha = 0.16 + 0.5 * Math.pow(r(), 2.2), sd = r()
    const pts = []
    const ds = 3
    let s = 0, total = along + rho * 2.4 + tail
    while (s < total) {
      pts.push([x, y])
      if (s > along) {
        // 右回りに目標の向きまで曲がる
        let d = h - target
        while (d > Math.PI) d -= 2 * Math.PI
        while (d < -Math.PI) d += 2 * Math.PI
        if (d > 0.02) h -= Math.min(d, ds / rho)
        else h += wob * ds + 0.002 * Math.sin(s * 0.03 + ph)
      } else {
        // 縁に沿う（半径を保つ）
        const a = Math.atan2(y, x)
        h = a - Math.PI / 2
      }
      x += Math.cos(h) * ds; y += Math.sin(h) * ds
      if (x * x + y * y > (R * 0.997) ** 2) break
      s += ds
    }
    const m = pts.length - 1
    if (m < 4) continue
    const z = (px, py) => Math.sqrt(Math.max(0, R * R - px * px - py * py)) + 0.6
    for (let k = 0; k < m; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1]
      pos.push(ax, ay, z(ax, ay), bx, by, z(bx, by))
      tt.push(k / m, (k + 1) / m); aa.push(alpha, alpha); ss.push(sd, sd)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aT', new THREE.Float32BufferAttribute(tt, 1))
  g.setAttribute('aA', new THREE.Float32BufferAttribute(aa, 1))
  g.setAttribute('aS', new THREE.Float32BufferAttribute(ss, 1))
  return g
}
