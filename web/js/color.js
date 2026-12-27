// 颜色小工具：十六进制互转、混色、明暗判断、自动生成好看的配色。
const cache = new Map()
export function rgb(hex) {
  let v = cache.get(hex)
  if (!v) {
    let h = String(hex).replace('#', '')
    if (h.length === 3) h = [...h].map(c => c + c).join('')
    v = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) || 0)
    cache.set(hex, v)
  }
  return v
}
export const isHex = s => /^#[0-9a-f]{6}$/i.test(String(s))
const to2 = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
export const hex = a => '#' + a.map(to2).join('')
// t = 0 得到 a，t = 1 得到 b
export const mix = (a, b, t) => {
  const x = rgb(a), y = rgb(b)
  return hex(x.map((v, i) => v + (y[i] - v) * t))
}
export const alpha = (c, a) => `rgba(${rgb(c).join(',')},${a})`
export const lum = c => {
  const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 })
  return .2126 * r + .7152 * g + .0722 * b
}
export const contrast = (a, b) => {
  const x = lum(a), y = lum(b)
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05)
}
// 在底色上挑一个看得清的字色
export const readable = (bg, dark = '#17131f', light = '#ffffff') =>
  contrast(light, bg) >= 3 || contrast(light, bg) >= contrast(dark, bg) ? light : dark
// 把颜色往深或往浅推，直到在底色上看得清
export function legible(c, bg, want = 4.2) {
  const target = lum(bg) > .4 ? '#000000' : '#ffffff'
  let out = c
  for (let i = 0; i < 12 && contrast(out, bg) < want; i++) out = mix(out, target, .12)
  return out
}
// 亮度、鲜艳度、色相（OKLCH）转十六进制
export function oklch(L, C, H) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180)
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3
  const m = (L - .1055613458 * a - .0638541728 * b) ** 3
  const s = (L - .0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s
  ]
  return hex(lin.map(v => 255 * (v <= .0031308 ? 12.92 * Math.max(v, 0) : 1.055 * Math.min(v, 1) ** (1 / 2.4) - .055)))
}
// 随机生成八种互相拉得开的颜色
export function randomPalette(dark) {
  const start = Math.random() * 360, step = Math.random() < .5 ? 47 : 137.5
  const base = dark ? .78 : .63
  return Array.from({ length: 8 }, (_, i) =>
    oklch(base + (i % 3 - 1) * .06, .17 + Math.random() * .06, (start + i * step) % 360))
}

// 沿色环转一点，用来做鲜亮的渐变
export function spin(c, deg, dl = 0) {
  let [r, g, b] = rgb(c).map(v => v / 255)
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let l = (mx + mn) / 2, h = 0
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  if (d) h = 60 * (mx === r ? (g - b) / d + 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4)
  h = (h + deg + 720) % 360; l = Math.max(0, Math.min(1, l + dl))
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  return hex([0, 8, 4].map(n => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))))
}
