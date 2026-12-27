// 皮肤层：把主题画到引擎上。按分支上色、渐变连线、光晕、流光和平滑动画都在这里。
import { ribbon } from './taper.js'
import { MindMap, Style, MindMapNode, Base } from '../vendor/mindmap-engine.js'
import { mix, alpha, readable, legible, lum, spin, isHex } from './color.js'
import { FONTS } from './themes.js'
import { fontCss } from './fonts.js'
import { setBead, dropBead } from './flow.js'

export const skin = { look: null, motion: true, flow: true, still: 0 }
MindMap.extendNodeDataNoStylePropList(['branchColor', 'ci', 'branchLine', 'ownLine', 'shift', 'linkBends', 'linkEnds', 'associativeLineStyle'])

/* ---------- 每个分支用什么颜色 ---------- */
// 一级分支第一次出现时领一个颜色编号，之后排序或增删都不会串色
function branchIndex(node) {
  const d = node.nodeData.data
  if (Number.isInteger(d.ci)) return d.ci
  const sibs = node.parent ? node.parent.nodeData.children : []
  const n = skin.look.palette.length
  const used = Array(n).fill(0)
  sibs.forEach(s => { if (Number.isInteger(s.data.ci)) used[s.data.ci % n]++ })
  d.ci = used.indexOf(Math.min(...used))
  return d.ci
}
export function branchColor(node) {
  const L = skin.look
  if (node.isGeneralization) node = node.generalizationBelongNode || node
  let cur = node, top = node
  while (cur && cur.layerIndex > 0) {
    const own = cur.nodeData.data.branchColor
    if (own) return own
    top = cur
    cur = cur.parent
  }
  if (!top || top.layerIndex !== 1) return L.root[0]
  return L.palette[branchIndex(top) % L.palette.length]
}

const memo = new Map()
const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k) }

function paint(L, kind, c, depth) {
  const D = L.dark, bg = L.bg
  const flat = o => ({ gradientStyle: false, borderColor: 'transparent', ...o })
  switch (kind) {
    case 'gradient': {
      const to = spin(c, 34, D ? .02 : -.02)
      return { gradientStyle: true, startColor: c, endColor: to, fillColor: c, color: readable(mix(c, to, .4)), borderColor: 'transparent' }
    }
    case 'solid': return flat({ fillColor: c, color: readable(c) })
    case 'neon': return flat({ fillColor: mix(bg, c, .17), borderColor: c, color: mix(c, '#ffffff', .62) })
    case 'glass': return { gradientStyle: true, startColor: alpha(c, .62), endColor: alpha(spin(c, 40), .26), fillColor: alpha(c, .4), borderColor: mix(c, '#ffffff', .25), color: '#ffffff' }
    case 'pop': return depth < 2 ? flat({ fillColor: c, borderColor: '#141414', color: readable(c, '#141414') })
      : flat({ fillColor: depth === 2 ? '#ffffff' : mix(c, '#ffffff', .72), borderColor: '#141414', color: '#141414' })
    case 'ink': return flat({ fillColor: alpha(c, .13), borderColor: alpha(c, .5), color: legible(c, bg) })
    case 'milk': return flat({ fillColor: depth === 2 ? '#fffdf2' : alpha('#fffdf2', .72), color: legible(mix(L.ink, c, .5), '#fffdf2', 5) })
    case 'outline': return flat({ fillColor: mix(bg, c, D ? .1 : .04), borderColor: c, color: mix(L.ink, c, .25) })
    case 'soft': return flat({ fillColor: mix(bg, c, D ? .28 : .17), color: mix(L.ink, c, .2) })
    case 'bare': return flat({ fillColor: 'transparent', color: L.ink })
    case 'line': return flat({ fillColor: alpha(mix(bg, c, .12), .82), borderColor: alpha(c, depth === 2 ? .75 : .38), color: mix(L.ink, c, .16) })
    case 'text': return flat({ fillColor: depth === 2 ? alpha(c, D ? .2 : .1) : 'transparent', color: depth === 2 ? L.ink : mix(L.ink, c, .28) })
    default: return flat({ fillColor: alpha(mix(bg, c, (D ? .3 : .2) / (depth === 2 ? 1 : 1.7)), .88), borderColor: alpha(c, depth === 2 ? .6 : .3), color: mix(L.ink, c, .14) }) // tint
  }
}
const BRANCH_PROPS = new Set(['gradientStyle', 'startColor', 'endColor', 'fillColor', 'borderColor', 'color', 'hoverRectColor'])

function branchStyle(ctx, prop) {
  const L = skin.look
  if (!L) return undefined
  if (prop === 'hoverRectColor') return L.dark ? '#ffffff' : L.ink
  if (ctx.isGeneralization) {
    const c = branchColor(ctx)
    return once(`g|${c}`, () => ({ ...paint(L, 'line', c, 2), borderColor: c }))[prop]
  }
  const depth = ctx.layerIndex
  if (depth === 0) {
    return once('root', () => ({
      gradientStyle: true, startColor: L.root[0], endColor: L.root[1], fillColor: L.root[0], color: L.root[2],
      borderColor: L.second === 'pop' ? '#141414' : L.second === 'neon' ? mix(L.root[0], '#ffffff', .55) : 'transparent'
    }))[prop]
  }
  const c = branchColor(ctx)
  return once(`${depth > 3 ? 3 : depth}|${c}`, () => paint(L, depth === 1 ? L.second : L.leaf, c, depth))[prop]
}

const merge = Style.prototype.merge
Style.prototype.merge = function (prop, root) {
  const L = skin.look
  if (!L) return merge.call(this, prop, root)
  const own = this.getSelfStyle(prop)
  // 单个节点的字体存的是编号，画的时候再换成字体名
  if (prop === 'fontFamily' && own !== undefined) { const css = fontCss(own); if (css) return css; return merge.call({ ctx: this.ctx, getSelfStyle: () => undefined, addToEffectiveStyles() {} }, prop, root) }
  if (own !== undefined) return own
  if (root) {
    const depth = this.ctx.layerIndex
    if (prop === 'lineColor') return lineColor(this.ctx)
    if (prop === 'lineWidth' && depth > 0) return L.line.w[Math.min(depth, L.line.w.length) - 1] * headOf(L)
    if (prop === 'generalizationLineColor') return branchColor(this.ctx)
    return merge.call(this, prop, root)
  }
  if (BRANCH_PROPS.has(prop)) {
    // 只给这个节点换了底色时，不再叠渐变，字色也重新挑
    const fill = this.getSelfStyle('fillColor')
    if (fill && prop === 'gradientStyle') return false
    if (fill && prop === 'color') return readable(fill)
    const v = branchStyle(this.ctx, prop)
    if (v !== undefined) return v
  }
  return merge.call(this, prop, root)
}
const lineColor = n => skin.look.line.ink || (n.layerIndex > 0 || n.isGeneralization ? branchColor(n) : skin.look.root[0])

// 节点换了分支或颜色时重画
const createNode = Base.prototype.createNode
Base.prototype.createNode = function (...args) {
  const node = createNode.apply(this, args)
  if (skin.look) {
    const key = node.layerIndex + branchColor(node)
    if (node._skinKey && node._skinKey !== key) { node.getSize(); node.needLayout = true }
    node._skinKey = key
  }
  return node
}

/* ---------- 引擎用的静态主题 ---------- */
export function engineTheme(L) {
  memo.clear()
  const font = (FONTS.find(f => f.id === L.font) || FONTS[0]).css
  const k = L.space || 1, round = Math.max(L.radius, 0)
  const pop = L.second === 'pop', neon = L.second === 'neon'
  const common = { fontFamily: font, borderRadius: round, hoverRectRadius: round + 4, textAlign: 'left' }
  return {
    backgroundColor: 'transparent', paddingX: 16, paddingY: 9, imgMaxWidth: 260, imgMaxHeight: 200, iconSize: 20,
    lineStyle: L.line.style, lineRadius: 14, rootLineKeepSameInCurve: true, rootLineStartPositionKeepSameInCurve: false,
    lineWidth: L.line.w[0], lineColor: L.root[0], nodeUseLineStyle: false,
    generalizationLineWidth: 3, generalizationLineMargin: 6, generalizationNodeMargin: 24,
    associativeLineWidth: 2.5, associativeLineColor: L.dark ? '#ffffff' : L.ink, associativeLineActiveColor: L.palette[1], associativeLineActiveWidth: 6,
    associativeLineTextColor: L.ink, associativeLineTextFontFamily: font,
    root: { ...common, shape: L.rootShape || 'roundedRectangle', fontSize: 28, fontWeight: 'bold', paddingX: 34, paddingY: 20, borderWidth: pop ? 4 : neon ? 2 : 0, borderColor: 'transparent' },
    second: { ...common, shape: L.secondShape || 'rectangle', fontSize: 19, fontWeight: 'bold', marginX: 96 * k, marginY: 34 * k, paddingX: 20, paddingY: 12,
      borderWidth: pop ? 3 : { neon: 2.5, glass: 1.5, ink: 1.5, outline: 1.5 }[L.second] || 0, borderColor: 'transparent' },
    node: { ...common, shape: 'rectangle', fontSize: 15, fontWeight: 'normal', marginX: 56 * k, marginY: 12 * k, paddingX: 13, paddingY: 7,
      borderRadius: Math.min(round, 14), borderWidth: L.leaf === 'pop' ? 2.5 : L.leaf === 'line' || L.leaf === 'tint' ? 1.5 : 0, borderColor: 'transparent' },
    generalization: { ...common, shape: 'rectangle', fontSize: 15, fontWeight: 'normal', marginX: 60, marginY: 20, borderWidth: 2, borderColor: 'transparent' }
  }
}
// 随图一起导出的样式：影子和光晕
export function engineCss(L) {
  const base = '.smm-hover-node{stroke-width:2;stroke-dasharray:none}.smm-node.active .smm-hover-node{stroke-width:2.5}.smm-node.tdone .smm-text-node-wrap{opacity:.6}'
  const top = '.smm-node.lv0>.smm-node-shape,.smm-node.lv1>.smm-node-shape'
  if (L.second === 'pop') return base + `${top}{filter:drop-shadow(5px 5px 0 #141414)}.smm-node.lvn>.smm-node-shape{filter:drop-shadow(3px 3px 0 #141414)}`
  if (L.quiet) return base
  if (L.dark) return base + `${top}{filter:drop-shadow(0 0 14px var(--c))}`
  if (L.second === 'ink') return base
  return base + `${top}{filter:drop-shadow(0 7px 12px rgba(60,20,40,.24))}`
}

/* ---------- 连线：渐变、光晕、流光 ---------- */
const extras = new Map() // 连线 → 它的附属图形
let seq = 0
const NS = 'http://www.w3.org/2000/svg'
const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e }
const EASE = 'cubic-bezier(.2,.9,.25,1.08)'
const animating = () => skin.motion && !skin.still
const quietMotion = matchMedia('(prefers-reduced-motion: reduce)')

/* 连线的粗细和渐变：这一条自己的 → 往上找最近一条分支的 → 整张图的 */
export const THIN = .3 // 末尾是开头的几成，炫彩外观默认由粗到细
/** 开头放大几倍：炫彩外观没调过时，开头粗一些，变细才看得出来 */
export function headOf(L) { return L.lineScale || (L.quiet || L.lineEnd !== undefined ? 1 : 1.8) }
const inherit = (n, k) => {
  const own = n.nodeData.data.ownLine?.[k]
  if (own !== undefined) return own
  for (let c = n; c && c.layerIndex > 0; c = c.parent) { const v = c.nodeData.data.branchLine?.[k]; if (v !== undefined) return v }
}
const BASIC = d => skin.look.line.w[Math.min(Math.max(d, 1), skin.look.line.w.length) - 1]
/** 连到这个节点的线：现在多粗、什么渐变 */
export function lineOf(n) {
  const L = skin.look, w = inherit(n, 'w'), g = inherit(n, 'g'), e = inherit(n, 'e')
  return { base: BASIC(n.layerIndex), w: BASIC(n.layerIndex) * (w ?? headOf(L)), g: g || L.grad || { k: 'auto' }, e: e ?? L.lineEnd ?? (L.quiet ? 1 : THIN), own: w !== undefined || e !== undefined || !!g, mapwide: !g }
}
function stopsOf(n, c, first) {
  const L = skin.look, { g, mapwide } = lineOf(n)
  if (g.k === 'off') return null
  if (g.k === 'on') {
    if (mapwide && !g.all && !first) return null
    const b = isHex(g.b) ? g.b : c, a = isHex(g.a) ? g.a : L.root[1]
    return { ends: true, a: mix(b, a, g.s ?? 1), b }
  }
  return n.layerIndex === 1 && !L.quiet && !L.line.ink ? { a: L.root[1], b: c } : null
}
// 渐变从上级的边到节点的边
function span(p, n) {
  const px = p.left + p.width / 2, py = p.top + p.height / 2, nx = n.left + n.width / 2, ny = n.top + n.height / 2
  const side = (a, w, b, bw) => b >= a + w ? [a + w, b] : b + bw <= a ? [a, b + bw] : null
  const h = side(p.left, p.width, n.left, n.width), v = side(p.top, p.height, n.top, n.height)
  if (h) return { x1: h[0], y1: py, x2: h[1], y2: ny }
  return v ? { x1: px, y1: v[0], x2: nx, y2: v[1] } : { x1: px, y1: py, x2: nx, y2: ny }
}

function layers(mm) {
  if (!mm._halo || !mm._halo.isConnected) {
    const line = mm.lineDraw.node
    mm._halo = line.parentNode.insertBefore(el('g', { class: 'mm-halo' }), line)
  }
}
const styleLine = MindMapNode.prototype.styleLine
MindMapNode.prototype.styleLine = function (line, child, marker) {
  styleLine.call(this, line, child, marker)
  const L = skin.look
  if (!L || !child || !child.nodeData) return
  layers(this.mindMap)
  const node = line.node, d = node.getAttribute('d') || '', prev = line._d
  let x = extras.get(line)
  if (!x) extras.set(line, x = {})
  const own = inherit(child, 'w')
  if (own !== undefined) node.setAttribute('stroke-width', BASIC(child.layerIndex) * own)
  const c = lineColor(child), w = parseFloat(node.getAttribute('stroke-width')) || 2, first = child.layerIndex === 1 || child.layerIndex === 2 && !!this.nodeData.data.free
  const st = child.getSelfStyle('lineColor') ? null : stopsOf(child, c, first)
  node.setAttribute('stroke-linecap', 'round')
  if (st) {
    if (!x.grad) {
      x.grad = el('linearGradient', { id: 'mg' + ++seq, gradientUnits: 'userSpaceOnUse' })
      x.grad.append(el('stop'), el('stop'))
      this.mindMap.svg.defs().node.append(x.grad)
    }
    const a = st.ends ? span(this, child) : { x1: this.left + this.width / 2, y1: this.top + this.height / 2, x2: child.left + child.width / 2, y2: child.top + child.height / 2 }
    if (Math.hypot(a.x1 - a.x2, a.y1 - a.y2) < 1) a.x2 += 1
    for (const k in a) x.grad.setAttribute(k, a[k])
    ;[[st.a, st.ends ? 0 : .12], [st.b, st.ends ? 1 : .7]].forEach(([k, o], i) => { x.grad.children[i].setAttribute('stop-color', k); x.grad.children[i].setAttribute('offset', o) })
    node.setAttribute('stroke', `url(#${x.grad.id})`)
  } else if (x.grad) { x.grad.remove(); x.grad = null }
  const extra = (key, parent, on, attrs) => {
    if (!on) { x[key]?.remove(); x[key] = null; return }
    if (!x[key]) parent.append(x[key] = el('path', { fill: 'none', 'stroke-linecap': 'round' }))
    for (const k in attrs) x[key].setAttribute(k, attrs[k])
  }
  // 由粗到细：把线换成一条填色的带子
  const e = lineOf(child).e, slim = Math.abs(e - 1) > .02 && d, band = slim ? ribbon(d, w, w * e, this, child) : d, tone = st?.ends ? mix(st.a, st.b, .6) : c
  if (slim) { node.setAttribute('d', band); node.setAttribute('fill', node.getAttribute('stroke')); node.setAttribute('stroke', 'none') }
  extra('halo', this.mindMap._halo, L.line.halo, slim ? { d: ribbon(d, w * 3.4, w * e * 3.4, this, child), fill: tone, 'fill-opacity': .16, stroke: 'none' } : { d, fill: 'none', stroke: tone, 'stroke-width': w * 3.4, 'stroke-opacity': .16 })
  // 流光不画在这里：它一直在动，会带着整张图重画，所以交给单独的画布
  if (skin.flow && skin.motion && child.layerIndex <= 2) setBead(line, d, st?.ends ? st.b : c, slim ? w * (1 + e) / 2 : w, L.dark, child.layerIndex * 3 + branchHash(c) % 11 + childIndex(child)); else dropBead(line)
  if (animating() && !quietMotion.matches) {
    const all = [node, x.halo].filter(Boolean)
    if (prev && prev !== band) all.forEach(p => { const now = p === node ? band : p.getAttribute('d'), was = p === node ? prev : line._h; if (was) p.animate([{ d: `path("${was}")` }, { d: `path("${now}")` }], { duration: 380, easing: EASE }) })
    else if (!prev) all.forEach(p => p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380 }))
  }
  line._d = band; line._h = x.halo?.getAttribute('d')
}
// 不用画的线：连同它的光晕、渐变和流光一起收掉
export function emptyLine(line) {
  const x = extras.get(line)
  line.node.setAttribute('d', ''); line._d = ''
  if (x) { x.grad?.remove(); x.halo?.remove(); extras.delete(line) }
  dropBead(line)
}
const childIndex = n => n.parent ? n.parent.children.indexOf(n) : 0
const branchHash = c => [...c].reduce((a, ch) => a + ch.charCodeAt(0), 0)
export function tidyLines() {
  extras.forEach((x, line) => {
    if (line.node.isConnected) {
      const hidden = line.node.style.display || (line.node.getAttribute('display') || '')
      if (x.halo) x.halo.style.display = hidden
      if (hidden) dropBead(line)
      return
    }
    x.grad?.remove(); x.halo?.remove(); dropBead(line)
    extras.delete(line)
  })
}

/* ---------- 节点：移动时滑过去，新节点从上级长出来 ---------- */
const update = MindMapNode.prototype.update
MindMapNode.prototype.update = function (force) {
  if (!this.group) return
  const g = this.group.node, was = this._at, fresh = !was || !g.parentNode
  if (g.style.translate) g.style.translate = '' // 拖外框时临时挪的，正式排好就去掉
  const inserting = this.nodeData.inserting
  update.call(this, force)
  g.style.setProperty('--c', this.layerIndex ? branchColor(this) : skin.look?.root[0] || '#fff')
  g.classList.toggle('lv0', this.layerIndex === 0 && !this.isGeneralization)
  g.classList.toggle('lv1', this.layerIndex === 1 && !this.isGeneralization)
  g.classList.toggle('lvn', this.layerIndex > 1)
  const now = { x: this.left, y: this.top }
  this._at = now
  if (!animating() || quietMotion.matches) return
  const te = this.mindMap.renderer.textEdit
  if (te.showTextEdit && te.currentNode === this) return // 正在打字的节点要和输入框对齐，不能滑
  if (!fresh && (Math.abs(was.x - now.x) > .5 || Math.abs(was.y - now.y) > .5)) {
    g.animate([{ translate: `${was.x - now.x}px ${was.y - now.y}px` }, { translate: '0px 0px' }], { duration: 380, easing: EASE })
  } else if (fresh) {
    const p = this.parent
    const from = p && !inserting ? { opacity: 0, translate: `${(p.left + p.width / 2 - now.x - this.width / 2) * .5}px ${(p.top + p.height / 2 - now.y - this.height / 2) * .5}px` } : { opacity: 0 }
    g.animate([from, { opacity: 1, translate: '0px 0px' }], { duration: 420, easing: EASE })
    skin.onSprout?.(this)
  }
}
const destroy = MindMapNode.prototype.destroy
MindMapNode.prototype.destroy = function () { this._at = null; return destroy.call(this) }

// 打开一张图时，从中心一层层亮起来
export function playEntrance(root) {
  if (!skin.motion || quietMotion.matches || !root) return
  const go = (n, i) => {
    const delay = n.layerIndex * 110 + i * 16
    n.group?.node.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 460, delay, easing: EASE, fill: 'backwards' })
    n._lines.forEach(l => [l.node, extras.get(l)?.halo].forEach(p =>
      p?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 460, delay: delay + 90, fill: 'backwards' })))
    n.children.forEach(go)
  }
  go(root, 0)
}
export const isLight = c => lum(c) > .4
