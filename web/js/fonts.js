// 这台电脑上有没有某种字体：画两个字，和“肯定没有的字体”画出来的比一比。
import { FONTS } from './themes.js'

const COMMON = /PingFang|Hiragino|YaHei|WenQuanYi/
let ctx = null
const draw = family => {
  if (!ctx) { const c = document.createElement('canvas'); c.width = 96; c.height = 48; ctx = c.getContext('2d', { willReadFrequently: true }) }
  ctx.clearRect(0, 0, 96, 48)
  ctx.font = `40px ${family}, "mm-none"`
  ctx.textBaseline = 'middle'
  ctx.fillText('永国', 6, 24)
  return ctx.getImageData(0, 0, 96, 48).data
}
const same = (a, b) => a.every((v, i) => v === b[i])
export function hasFont(id) {
  const f = FONTS.find(x => x.id === id)
  if (!f || id === 'ping') return true
  try {
    const none = draw('"mm-none-2"')
    return f.css.split(',').filter(n => n.startsWith('"') && !COMMON.test(n)).some(n => !same(draw(n), none))
  } catch { return true }
}
export const fontCss = id => FONTS.find(f => f.id === id)?.css
