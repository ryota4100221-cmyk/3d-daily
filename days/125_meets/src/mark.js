// 架空の印（Crit Circle）：3つの塊を中央の節でつないだ形。
// SDF の smooth union を格子で評価し、marching squares で輪郭を取り出して THREE.Shape にする
// （塊を別々に押し出すと継ぎ目に面取りの溝が出ない＝ref の内側の丸いすみが作れない）。
import * as THREE from 'three'

const box = (px, py, cx, cy, hx, hy, r) => {
  const dx = Math.abs(px - cx) - hx + r, dy = Math.abs(py - cy) - hy + r
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r
}
const circ = (px, py, cx, cy, r) => Math.hypot(px - cx, py - cy) - r
const seg = (px, py, ax, ay, bx, by, r) => {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay) / (bax * bax + bay * bay)))
  return Math.hypot(pax - bax * h, pay - bay * h) - r
}
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

export function markSdf(x, y) {
  const A = box(x, y, -0.9, 0.52, 0.64, 0.46, 0.3)      // 奥左：大きな角丸
  const B = circ(x, y, 0.98, 0.56, 0.5)                    // 奥右：丸
  const C = box(x, y, 0.58, -0.78, 0.46, 0.36, 0.2)       // 手前右：小さな角丸
  const hub = circ(x, y, 0.02, -0.06, 0.19)
  const b1 = seg(x, y, 0.02, -0.06, -0.5, 0.32, 0.11)
  const b2 = seg(x, y, 0.02, -0.06, 0.6, 0.38, 0.11)
  const b3 = seg(x, y, 0.02, -0.06, 0.4, -0.5, 0.11)
  let d = smin(hub, b1, 0.08)
  d = smin(d, b2, 0.08); d = smin(d, b3, 0.08)
  d = smin(d, A, 0.12); d = smin(d, B, 0.12); d = smin(d, C, 0.12)
  return d
}

export function markShape(N = 260, ext = 2.0) {
  const step = (2 * ext) / N
  const v = new Float32Array((N + 1) * (N + 1))
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) v[j * (N + 1) + i] = markSdf(-ext + i * step, -ext + j * step)
  const P = (i, j) => [-ext + i * step, -ext + j * step]
  const lerp = (a, b, va, vb) => { const t = va / (va - vb); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
  // 各セルの辺上の交点を辺キーで持ち、セグメントで結ぶ
  const segs = []
  const key = (i, j, e) => `${i},${j},${e}` // e: 0=下辺(水平) 1=左辺(垂直)
  const edgePt = {}
  const ept = (k, a, b, va, vb) => (edgePt[k] ||= lerp(a, b, va, vb))
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v0 = v[j * (N + 1) + i], v1 = v[j * (N + 1) + i + 1], v2 = v[(j + 1) * (N + 1) + i + 1], v3 = v[(j + 1) * (N + 1) + i]
    const c = (v0 < 0 ? 1 : 0) | (v1 < 0 ? 2 : 0) | (v2 < 0 ? 4 : 0) | (v3 < 0 ? 8 : 0)
    if (c === 0 || c === 15) continue
    const eB = key(i, j, 0), eR = key(i + 1, j, 1), eT = key(i, j + 1, 0), eL = key(i, j, 1)
    const pts = {
      [eB]: () => ept(eB, P(i, j), P(i + 1, j), v0, v1),
      [eR]: () => ept(eR, P(i + 1, j), P(i + 1, j + 1), v1, v2),
      [eT]: () => ept(eT, P(i, j + 1), P(i + 1, j + 1), v3, v2),
      [eL]: () => ept(eL, P(i, j), P(i, j + 1), v0, v3),
    }
    const add = (a, b) => { pts[a](); pts[b](); segs.push([a, b]) }
    switch (c) {
      case 1: case 14: add(eL, eB); break
      case 2: case 13: add(eB, eR); break
      case 3: case 12: add(eL, eR); break
      case 4: case 11: add(eR, eT); break
      case 6: case 9: add(eB, eT); break
      case 7: case 8: add(eL, eT); break
      case 5: add(eL, eT); add(eB, eR); break
      case 10: add(eL, eB); add(eR, eT); break
    }
  }
  const adj = {}
  for (const [a, b] of segs) { (adj[a] ||= []).push(b); (adj[b] ||= []).push(a) }
  const seen = new Set()
  let best = []
  for (const s of Object.keys(adj)) {
    if (seen.has(s)) continue
    const loop = [s]; seen.add(s)
    let cur = s, prev = null
    for (;;) {
      const nx = adj[cur].find((n) => n !== prev && !seen.has(n))
      if (!nx) break
      loop.push(nx); seen.add(nx); prev = cur; cur = nx
    }
    if (loop.length > best.length) best = loop
  }
  let pts = best.map((k) => new THREE.Vector2(...edgePt[k]))
  // 格子由来の小さなギザを均す（面取りの法線が波打ち、天面の縁がのこぎり状に光るため）
  for (let it = 0; it < 12; it++) {
    pts = pts.map((p, i) => {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length]
      return new THREE.Vector2((a.x + 2 * p.x + b.x) / 4, (a.y + 2 * p.y + b.y) / 4)
    })
  }
  pts = pts.filter((p, i) => i % 3 === 0)
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse()
  return new THREE.Shape(pts)
}
