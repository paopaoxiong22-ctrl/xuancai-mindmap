// 流光：沿着连线跑的小光点。画在单独一张画布上，垫在导图下面，每秒最多三十帧，窗口不在前面就停。
import { mix } from './color.js'
const NS = 'http://www.w3.org/2000/svg', probe = document.createElementNS(NS, 'path')
const beads = new Map(), sprites = new Map()
let cv, x, view = { x: 0, y: 0, scale: 1 }, running = false, last = 0, dim = 1
export const look = view_ => { view = view_ }
export const setDim = v => { dim = v }

export function setBead(key, d, color, w, dark, seed) {
  const old = beads.get(key)
  if (old && old.d === d && old.color === color && old.w === w) return
  let pts = old?.d === d ? old.pts : null, len = old?.len
  if (!pts) {
    probe.setAttribute('d', d)
    len = probe.getTotalLength()
    if (!(len > 4) || len > 20000) { beads.delete(key); return }
    const n = Math.min(60, Math.max(4, Math.ceil(len / 12)))
    pts = Array.from({ length: n + 1 }, (_, i) => { const p = probe.getPointAtLength(len * i / n); return [p.x, p.y] })
  }
  beads.set(key, { d, color, w, pts, len, dark, seed })
  start()
}
export const dropBead = key => beads.delete(key)
function sprite(c, dark) {
  const k = c + dark
  if (!sprites.has(k)) {
    if (sprites.size > 60) sprites.clear()
    const s = document.createElement('canvas'); s.width = s.height = 48
    const g = s.getContext('2d'), r = g.createRadialGradient(24, 24, 0, 24, 24, 24)
    r.addColorStop(0, dark ? '#ffffff' : c); r.addColorStop(.35, dark ? mix(c, '#ffffff', .35) : c); r.addColorStop(1, c + '00')
    g.fillStyle = r; g.fillRect(0, 0, 48, 48)
    sprites.set(k, s)
  }
  return sprites.get(k)
}
const start = () => { if (!running) { running = true; requestAnimationFrame(tick) } }
function tick(now) {
  if (!beads.size) { running = false; x?.clearRect(0, 0, cv.width, cv.height); return }
  requestAnimationFrame(tick)
  if (now - last < 32 || document.documentElement.classList.contains('away')) return
  last = now
  if (!cv) { cv = document.getElementById('flow'); x = cv.getContext('2d') }
  const k = Math.min(devicePixelRatio, 1.5), W = Math.round(innerWidth * k), H = Math.round(innerHeight * k)
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  x.setTransform(1, 0, 0, 1, 0, 0)
  x.clearRect(0, 0, W, H)
  if (!dim) return
  const s = view.scale * k, ox = view.x * k, oy = view.y * k
  for (const b of beads.values()) {
    const img = sprite(b.color, b.dark), size = (b.w * 3.2 + 7) * s, span = b.len + 160
    const head = (now * .13 + b.seed * 97) % span
    for (let i = 0; i < 6; i++) { // 一个亮头带一小段尾巴
      const at = head - i * (b.w * .8 + 3)
      if (at < 0 || at > b.len) continue
      const f = at / b.len * (b.pts.length - 1), j = Math.min(b.pts.length - 2, f | 0), t = f - j
      const px = (b.pts[j][0] + (b.pts[j + 1][0] - b.pts[j][0]) * t) * s + ox, py = (b.pts[j][1] + (b.pts[j + 1][1] - b.pts[j][1]) * t) * s + oy
      if (px < -40 || py < -40 || px > W + 40 || py > H + 40) continue
      const q = size * (1 - i * .1)
      x.globalAlpha = (b.dark ? .95 : .7) * (1 - i / 6)
      x.drawImage(img, px - q / 2, py - q / 2, q, q)
    }
  }
  x.globalAlpha = 1
}
