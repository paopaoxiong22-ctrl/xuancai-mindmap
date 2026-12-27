// 小烟花：新节点冒几颗火花，AI 画完时放一把。
let cv, x, bits = [], on = 0
export function burst(px, py, colors, many = 10, power = 3) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (!cv) { cv = document.getElementById('fx'); x = cv.getContext('2d') }
  for (let i = 0; i < many && bits.length < 400; i++) {
    const a = Math.random() * 6.283, v = power * (.35 + Math.random())
    bits.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * .25, c: colors[i % colors.length], r: 1.6 + Math.random() * 2.8, life: 1, spin: Math.random() * 6 })
  }
  if (!on) { on = 1; const k = devicePixelRatio; cv.width = innerWidth * k; cv.height = innerHeight * k; x.setTransform(k, 0, 0, k, 0, 0); requestAnimationFrame(step) }
}
function step() {
  x.clearRect(0, 0, innerWidth, innerHeight)
  bits = bits.filter(b => (b.life -= .022) > 0)
  for (const b of bits) {
    b.x += b.vx; b.y += b.vy; b.vx *= .965; b.vy = b.vy * .965 + .045; b.spin += .15
    x.globalAlpha = Math.min(1, b.life * 1.6)
    x.fillStyle = b.c
    x.save(); x.translate(b.x, b.y); x.rotate(b.spin); x.fillRect(-b.r, -b.r * .55, b.r * 2, b.r * 1.1); x.restore()
  }
  if (bits.length) requestAnimationFrame(step); else { x.clearRect(0, 0, innerWidth, innerHeight); on = 0 }
}
