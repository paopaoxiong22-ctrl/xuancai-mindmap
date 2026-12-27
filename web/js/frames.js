// 外框：一个框可以圈住任意几个节点，不用挨着，也不用在同一个分支。
// 数据记在节点的 outerFrame 里，编号相同的就是同一个框：
//   wide 是新式的框（全图通用编号）；only 表示只圈这个节点，不带下级。
// 第一、二版存下的框没有 wide，只在同一个上级里算一组，照旧画成一个方框。
import { shape, around, rimOf, nearest, within } from './hull.js'
import { alpha, isHex } from './color.js'
import { uid } from './outline-text.js'
import { pads } from './place.js'

const NS = 'http://www.w3.org/2000/svg'
const el = (n, a = {}) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e }
const PLAIN = { radius: 5, strokeWidth: 2, strokeColor: '#0984e3', strokeDasharray: '5,5', fill: 'rgba(9,132,227,0.05)', color: '#ffffff', textFill: '#0984e3', text: '' }
const box = n => ({ l: n.left, t: n.top, r: n.left + n.width, b: n.top + n.height })

export function installFrames(mm, { onClick, onDraw, moving, onGrab }) {
  // 引擎自带的外框只能框挨着的同级，换成自己画
  const of = mm.outerFrame
  for (const e of ['node_tree_render_end', 'data_change']) mm.off(e, of.renderOuterFrames)
  const layer = of.draw.node, drawn = new Map() // 编号 → { g, path, label, box }

  const tree = () => mm.renderer.renderTree
  const keyOf = (d, parent) => { const f = d.data.outerFrame; return !f ? null : f.wide ? 'w' + f.groupId : `p${parent?.data.uid}-${f.groupId || d.data.uid}` }
  // 数据里所有的框，收起来的节点也算
  function all() {
    const out = new Map()
    const go = (n, parent) => {
      const k = keyOf(n, parent)
      if (k) { if (!out.has(k)) out.set(k, { key: k, data: n.data.outerFrame, marks: [] }); out.get(k).marks.push(n) }
      n.children?.forEach(c => go(c, n))
    }
    if (tree()) go(tree())
    return out
  }
  const under = (n, f) => { f(n); n.children?.forEach(c => under(c, f)) }
  function inside(frame) {
    const s = new Set()
    frame.marks.forEach(m => m.data.outerFrame.only ? s.add(m.data.uid) : under(m, x => s.add(x.data.uid)))
    return s
  }
  // 屏幕上看得到的节点；小结跟着它概括的节点走
  function visible() {
    const out = []
    const go = n => {
      if (!n.group || n._ghost) return
      out.push({ id: n.uid, node: n, box: box(n) })
      n._generalizationList?.forEach(g => { if (g.generalizationNode?.group) out.push({ id: n.uid, node: g.generalizationNode, box: box(g.generalizationNode), sum: true }) })
      if (n.isRoot || n.getData('expand') !== false) n.children.forEach(go)
    }
    if (mm.renderer.root) go(mm.renderer.root)
    return out
  }

  // 标注：挂在框上的节点。框的编号 → 数据
  function caps() { const out = new Map(); tree()?.children.forEach(c => { if (c.data.free && c.data.cap) out.has(c.data.cap.g) ? out.get(c.data.cap.g).push(c) : out.set(c.data.cap.g, [c]) }); return out }
  // 标注到框的那条线：从标注的边，连到边线上离它最近的地方
  function tether(d, uid, b) {
    const t = d.ties.get(uid), rim = rimOf(d.d), c = { x: (b.l + b.r) / 2, y: (b.t + b.b) / 2 }
    if (!t || !rim.length) return
    const q = rim[nearest(rim.map(q => ({ x: q.x - Math.max(b.l, Math.min(b.r, q.x)), y: q.y - Math.max(b.t, Math.min(b.b, q.y)) })), { x: 0, y: 0 }).i]
    const dx = q.x - c.x, dy = q.y - c.y, k = Math.max(Math.abs(dx) / ((b.r - b.l) / 2), Math.abs(dy) / ((b.b - b.t) / 2)), hide = within(rim, c) || k <= 1.02
    t.style.display = hide ? 'none' : ''
    if (hide) return
    t.children[0].setAttribute('d', `M${c.x + dx / k} ${c.y + dy / k}L${q.x} ${q.y}`)
    t.children[1].setAttribute('cx', q.x); t.children[1].setAttribute('cy', q.y)
  }

  function draw() {
    if (tree() && !mm.renderer.root) return // 正在排版，排完会再画
    const titles = caps()
    const list = [...all().values()], seen = visible(), at = new Map(seen.filter(v => !v.sum).map(v => [v.id, v])), of = new Map()
    seen.forEach(v => of.has(v.id) ? of.get(v.id).push(v) : of.set(v.id, [v]))
    const live = new Set()
    for (const f of list) {
      const s = { ...PLAIN, ...f.data }, w = +s.strokeWidth || 2, notes = f.data.wide && titles.get(f.data.groupId) || [], room = f.data.pad ? pads(f.data.pad) : null
      let geo
      if (f.data.wide) {
        const set = inside(f), skip = new Set(), mine = []
        // 自己的标注、里面小框的标注，都不用绕开
        titles.forEach((l, g) => { if (l === notes || list.some(q => q.data.wide && q.data.groupId === g && [...inside(q)].every(id => set.has(id)))) l.forEach(c => under(c, x => skip.add(x.data.uid))) })
        const others = seen.filter(v => !set.has(v.id) && !skip.has(v.id)).map(v => v.box)
        f.marks.forEach(m => {
          if (!at.has(m.data.uid)) return
          const own = []
          if (m.data.outerFrame.only) own.push(...of.get(m.data.uid)); else under(m, x => own.push(...of.get(x.data.uid) || []))
          // 一整支能放进一个方框就按一整支算，不然拆成一个个节点
          const whole = around(own.map(v => v.box))
          if (others.some(o => o.l < whole.r && o.r > whole.l && o.t < whole.b && o.b > whole.t)) mine.push(...own.map(v => v.box)); else mine.push(whole)
        })
        if (!mine.length) continue
        geo = shape(mine, others, { radius: +s.radius || 0, stroke: w, room })
      } else {
        const mine = f.marks.flatMap(m => { const a = []; if (at.has(m.data.uid)) under(m, x => { const v = at.get(x.data.uid); if (v) a.push(v.box) }); return a })
        if (!mine.length) continue
        geo = shape(mine, [], { radius: +s.radius || 0, stroke: w, plain: true, room })
      }
      live.add(f.key)
      let d = drawn.get(f.key)
      if (!d) {
        const g = el('g', { class: 'mm-frame' }), path = el('path', { 'fill-rule': 'evenodd', 'stroke-linejoin': 'round' })
        g.append(path); layer.append(g)
        let from = null
        g.addEventListener('mousedown', e => { from = [e.clientX, e.clientY]; onGrab?.(f.key, e, onEdge(path, e) || e.target !== path) })
        // 拖动画布时松手也算点击，挪动过的不算
        g.addEventListener('click', e => { e.stopPropagation(); if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5) onClick(f.key, e) })
        drawn.set(f.key, d = { g, path, ties: new Map() })
        if (moving()) g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 })
      } else if (!d.g.isConnected) layer.append(d.g)
      if (d.d && d.d !== geo.d && moving()) d.path.animate([{ d: `path("${d.d}")` }, { d: `path("${geo.d}")` }], { duration: 380, easing: 'cubic-bezier(.2,.9,.25,1.08)' })
      d.d = geo.d; d.box = geo.box; d.core = geo.core; d.g.style.translate = ''
      const tint = geo.parts > 1 && s.fill === 'transparent' && isHex(s.strokeColor) ? alpha(s.strokeColor, .1) : s.fill
      const attrs = { d: geo.d, stroke: s.strokeColor, 'stroke-width': w, 'stroke-dasharray': s.strokeDasharray, fill: tint }
      for (const k in attrs) d.path.setAttribute(k, attrs[k])
      title(d, s, geo.top)
      const have = new Set()
      notes.forEach(c => {
        const v = at.get(c.data.uid)
        if (!v) return
        have.add(c.data.uid)
        let t = d.ties.get(c.data.uid)
        if (!t) { t = el('g', { class: 'tie' }); t.append(el('path', { fill: 'none', 'stroke-width': 2.5, 'stroke-linecap': 'round' }), el('circle', { r: 5 })); d.ties.set(c.data.uid, t); d.g.append(t) }
        const ink = isHex(c.data.branchColor) ? c.data.branchColor : s.strokeColor
        t.children[0].setAttribute('stroke', ink); t.children[1].setAttribute('fill', ink)
        tether(d, c.data.uid, v.box)
      })
      d.ties.forEach((t, id) => { if (!have.has(id)) { t.remove(); d.ties.delete(id) } })
    }
    drawn.forEach((d, k) => { if (!live.has(k)) { d.g.remove(); drawn.delete(k) } })
    // 大框垫在小框下面，里面的小框才点得到
    const area = d => (d.box.r - d.box.l) * (d.box.b - d.box.t), order = [...drawn.values()].sort((a, b) => area(b) - area(a))
    order.forEach((d, i) => { if (layer.children[i] !== d.g) layer.insertBefore(d.g, layer.children[i] || null) })
    onDraw?.()
  }
  function title(d, s, at) {
    const sig = JSON.stringify([s.text, s.textFill, s.color, at])
    if (d.sig === sig) return
    d.sig = sig; d.label?.remove(); d.label = null
    if (!s.text) return
    // 标题骑在框的上边线上：上下两边的节点都不会挡住它
    const t = el('text', { x: at.l + 26, y: at.t + 4.5, 'font-size': 12.5, 'font-family': '"PingFang SC","Microsoft YaHei",sans-serif', 'font-weight': 600, fill: s.color }), r = el('rect', { x: at.l + 16, y: at.t - 10, height: 20, rx: 10, fill: s.textFill })
    t.textContent = s.text
    d.g.append(d.label = el('g')); d.label.append(r, t)
    r.setAttribute('width', t.getBBox().width + 20)
  }

  // 点在边线上（手指宽一点也算）
  function onEdge(path, e) {
    const m = path.getScreenCTM(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()), q = path.cloneNode()
    q.setAttribute('stroke-width', Math.max(+path.getAttribute('stroke-width'), 14 / m.a)); q.setAttribute('stroke-dasharray', 'none')
    q.style.visibility = 'hidden'; path.parentNode.append(q)
    try { return q.isPointInStroke(p) } finally { q.remove() }
  }

  /* 改数据。都直接改数据树，收起来的节点也改得到；存进撤销记录由外面负责 */
  function put(set, style) {
    const whole = new Map(), look = n => { const kids = (n.children || []).map(look).every(Boolean), v = set.has(n.data.uid) && kids; whole.set(n, v); return v }
    look(tree())
    const go = n => {
      if (whole.get(n)) { n.data.outerFrame = { ...style }; return }
      if (set.has(n.data.uid)) n.data.outerFrame = { ...style, only: true }
      n.children?.forEach(go)
    }
    go(tree())
  }
  const wipe = f => f.marks.forEach(m => { delete m.data.outerFrame })
  return {
    draw, all, inside, visible,
    get: key => all().get(key),
    box: key => drawn.get(key)?.box,
    core: key => drawn.get(key)?.core,
    /** 正在拖标注：线跟着走 */
    tug(uid, b) { drawn.forEach(d => tether(d, uid, b)) },
    group: key => drawn.get(key)?.g,
    /** 画布上这一点落在哪个框里，最小的优先 */
    hit(x, y) {
      const p = new DOMPoint(x, y)
      return [...drawn].filter(([, d]) => d.path.isPointInFill(p)).sort(([, a], [, b]) => (a.box.r - a.box.l) * (a.box.b - a.box.t) - (b.box.r - b.box.l) * (b.box.b - b.box.t))[0]?.[0]
    },
    /** 拉大过的框，排版时要给它让地方 */
    big: () => [...all().values()].filter(f => f.data.wide && f.data.pad).map(f => ({ ids: inside(f), pad: f.data.pad })),
    /** 编号对应的框里有哪些节点 */
    ring(g) { const f = all().get('w' + g); return f && inside(f) },
    // 圈住这个节点的框：先看它自己的，再往上找
    around(id) {
      const hit = []
      all().forEach(f => { if (inside(f).has(id)) hit.push(f) })
      return hit.sort((a, b) => inside(a).size - inside(b).size)
    },
    /** 选中的节点圈成一个框。选中的节点没有选中的下级时，下级一起带上 */
    add(ids, style) {
      const pick = new Set(ids), set = new Set()
      const go = n => {
        const has = (n.children || []).map(go).some(Boolean), me = pick.has(n.data.uid)
        if (me) has ? set.add(n.data.uid) : under(n, x => set.add(x.data.uid))
        return me || has
      }
      go(tree())
      const f = { text: '', fill: 'transparent', radius: 18, ...style, groupId: uid(), wide: true }
      delete f.only
      put(set, f)
      return 'w' + f.groupId
    },
    /** 换掉框里的节点，框的样子不变 */
    refill(key, set) {
      const f = all().get(key)
      if (!f || !set.size) return key
      const { only, ...style } = f.data, gid = f.data.wide ? f.data.groupId : uid()
      wipe(f); put(set, { ...style, wide: true, groupId: gid })
      return 'w' + gid
    },
    /** 一个节点连同下级的全部编号 */
    branch(id) { const s = new Set(), go = n => { if (n.data.uid === id) under(n, x => s.add(x.data.uid)); else n.children?.forEach(go) }; go(tree()); return s },
    style(key, change) { all().get(key)?.marks.forEach(m => { m.data.outerFrame = { ...m.data.outerFrame, ...change } }) },
    drop(key) { const f = all().get(key); if (f) wipe(f) }
  }
}
