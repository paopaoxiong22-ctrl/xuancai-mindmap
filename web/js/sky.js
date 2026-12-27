// 背景：底色、几团会漂的光、一层花纹。同一套画法也用在导出的图片上。
import { alpha } from './color.js'
import { pattern, svgUrl, BLOB_POS } from './themes.js'

let tile = 0, drift
export function buildSky(el, L) {
  const pat = pattern(L)
  tile = pat ? pat[0] : 0
  el.style.background = L.bg
  el.innerHTML = L.blobs.map((c, i) => {
    const [x, y, r] = BLOB_POS[i % 4]
    return `<i class="blob b${i}" style="left:${x * 100}%;top:${y * 100}%;width:${r * 150}vmax;height:${r * 150}vmax;background:radial-gradient(circle,${alpha(c, L.blobA)} 0,${alpha(c, L.blobA * .45)} 32%,${alpha(c, 0)} 68%)"></i>`
  }).join('') + (pat ? `<b class="pat"></b>` : '')
  drift = el.querySelector('.pat')
  if (drift) { drift.style.inset = -tile + 'px'; drift.style.backgroundImage = `url("${svgUrl(pat[1])}")`; drift.style.backgroundSize = tile + 'px' }
}
// 画布移动时花纹慢半拍跟着走，有一点纵深
export function parallax(x, y) {
  if (drift && tile) drift.style.transform = `translate3d(${(x * .22) % tile}px,${(y * .22) % tile}px,0)`
}
export async function paintSky(x, w, h, L, k = 2) {
  x.fillStyle = L.bg
  x.fillRect(0, 0, w, h)
  const m = Math.max(w, h)
  L.blobs.forEach((c, i) => {
    const [px, py, r] = BLOB_POS[i % 4], R = r * .75 * m
    const g = x.createRadialGradient(px * w, py * h, 0, px * w, py * h, R)
    g.addColorStop(0, alpha(c, L.blobA)); g.addColorStop(.32, alpha(c, L.blobA * .45)); g.addColorStop(.68, alpha(c, 0))
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
  })
  const pat = pattern(L)
  if (!pat) return
  const img = new Image()
  img.src = svgUrl(pat[1])
  try { await img.decode() } catch { return }
  const s = pat[0] * k
  for (let i = 0; i < w; i += s) for (let j = 0; j < h; j += s) x.drawImage(img, i, j, s, s)
}
