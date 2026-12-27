// 连到别的节点的线（关联线）：中间可以加点，拖着点把线拉弯；每条线各有各的颜色和粗细。
// 线的两头可以是节点，也可以是外框的边线。外框在这里装成一个“节点”（编号 f:框的编号），它自己连出去的线记在外框数据的 link 里。
// linkEnds：{ 终点编号: {a, b} }，接在外框边线的哪个位置（占框宽高的几分之几）；不记就自动挑最近的地方。
// 线上的字：associativeLineText；位置、字体、粗细记在 associativeLineStyle 里（textX、textY 是离线中间多远）。
// 弯折点存在起点节点的 linkBends 里：{ 终点编号: [{t, x, y}] }，t 是在两头直线上的位置，x、y 是离直线多远，节点挪了线也跟着走。
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const f = v => Math.round(v * 10) / 10
const WORD = '关联'
import { fontCss } from './fonts.js'
import { rimOf, nearest, within } from './hull.js'
const good = b => b && [b.t, b.x, b.y].every(Number.isFinite)

export function installLinks(mm, { save, onPick, frames, tell }) {
  const al = mm.associativeLine, proto = Object.getPrototypeOf(al), NS = 'http://www.w3.org/2000/svg'
  let dots = null
  /* ---------- 外框当成线的一头 ---------- */
  function ring(gid) {
    const key = 'w' + gid, b = frames.box(key)
    if (!b || !frames.get(key)) return null
    const link = () => frames.get(key)?.data.link || {}
    const uid = 'f:' + gid
    return { gid, uid, left: b.l, top: b.t, width: b.r - b.l, height: b.b - b.t, getData: k => k === undefined ? link() : k === 'uid' ? uid : link()[k], getStyle: k => mm.renderer.root.getStyle(k), get nodeData() { return { data: link() } } }
  }
  // 改一头的数据；外框的数据每个成员都存了一份，一起换
  function edit(n, fn) {
    if (!n.gid) return fn(n.nodeData.data)
    const d = structuredClone(n.nodeData.data); fn(d)
    frames.style('w' + n.gid, { link: Object.keys(d).length ? d : undefined })
  }
  const rim = gid => rimOf(frames.group('w' + gid)?.querySelector('path')?.getAttribute('d')), near = nearest
  // 框上接线的点，带上朝外的方向
  function port(n, p, mark) {
    const at = mark ? { x: n.left + n.width * mark.u, y: n.top + n.height * mark.v } : p, list = rim(n.gid)
    if (!list.length) return { ...at, nx: 1, ny: 0 }
    const { i } = near(list, at), q = list[i], N = list.length, a = list[(i + N - 2) % N], b = list[(i + 2) % N], len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    // 边线按顺时针走，左手边是外面；另一头在框里时反过来
    let nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len
    if (inside(n, p)) { nx = -nx; ny = -ny }
    return { x: q.x, y: q.y, nx, ny }
  }
  const inside = (n, p) => within(rim(n.gid), p)
  const endsOf = (n, to) => n.nodeData.data.linkEnds?.[to.uid] || {}
  // 从节点或外框朝某个点出去的位置
  const leave = (n, p, mark) => n.gid ? port(n, p, mark) : edge(n, p)
  // 两头有外框、又没有弯折点时的线：四个控制点
  function sweep(n, to) {
    const e = endsOf(n, to), aim = (x, m) => x.gid && m ? { x: x.left + x.width * m.u, y: x.top + x.height * m.v } : mid(x)
    const s = leave(n, aim(to, e.b), e.a), z = leave(to, n.gid ? s : mid(n), e.b), far = Math.hypot(z.x - s.x, z.y - s.y), k = Math.min(160, far * .38)
    const out = (q, x, o) => { if (q.nx !== undefined) return q; const dx = Math.abs(o.x - mid(x).x) / x.width, dy = Math.abs(o.y - mid(x).y) / x.height; return dx > dy ? { nx: Math.sign(o.x - mid(x).x), ny: 0 } : { nx: 0, ny: Math.sign(o.y - mid(x).y) } }
    const a = out(s, n, s), b = out(z, to, z)
    return [s, { x: s.x + a.nx * k, y: s.y + a.ny * k }, { x: z.x + b.nx * k, y: z.y + b.ny * k }, z]
  }
  const bendsOf = (n, to) => (n.nodeData.data.linkBends?.[to.uid] || []).filter(good)
  const mid = n => ({ x: n.left + n.width / 2, y: n.top + n.height / 2 })
  // 从节点中间朝某个点画线，出边的位置
  function edge(n, p) {
    const c = mid(n), dx = p.x - c.x, dy = p.y - c.y, k = Math.max(Math.abs(dx) / (n.width / 2 + 3), Math.abs(dy) / (n.height / 2 + 3))
    return k > 1 ? { x: c.x + dx / k, y: c.y + dy / k } : { x: c.x, y: c.y + (dy < 0 ? -1 : 1) * n.height / 2 }
  }
  function points(n, to, bends) {
    const a = mid(n), b = mid(to), in_ = bends.map(q => { const p = lerp(a, b, q.t); return { x: p.x + q.x, y: p.y + q.y } })
    const e = endsOf(n, to)
    return [leave(n, in_[0], e.a), ...in_, leave(to, in_.at(-1), e.b)]
  }
  // 穿过每个点的顺滑曲线，一段一段给出来
  const pieces = p => p.slice(1).map((b, i) => {
    const a = p[i], o = p[i - 1] || a, z = p[i + 2] || b
    return [a, { x: a.x + (b.x - o.x) / 6, y: a.y + (b.y - o.y) / 6 }, { x: b.x - (z.x - a.x) / 6, y: b.y - (z.y - a.y) / 6 }, b]
  })
  const half = ([a, b, c, d]) => ({ x: (a.x + 3 * b.x + 3 * c.x + d.x) / 8, y: (a.y + 3 * b.y + 3 * c.y + d.y) / 8 })
  const pathOf = p => `M ${f(p[0].x)},${f(p[0].y)} ` + pieces(p).map(([, b, c, d]) => `C ${f(b.x)},${f(b.y)} ${f(c.x)},${f(c.y)} ${f(d.x)},${f(d.y)}`).join(' ')

  al.drawLine = function (s, e, n, to) {
    proto.drawLine.call(this, s, e, n, to)
    const [path, hit, text] = this.lineList.at(-1), bends = bendsOf(n, to)
    hit.node.style.cursor = 'pointer'
    hit.node.setAttribute('stroke-width', Math.max(14, hit.node.getAttribute('stroke-width'))) // 线细也点得中
    // 线加粗时，箭头不要跟着大得离谱
    const w = +path.node.getAttribute('stroke-width') || 2.5, tip = document.getElementById((/#([^)"]+)/.exec(path.node.getAttribute('marker-end')) || [])[1])
    if (tip && w > 3) for (const k of ['markerWidth', 'markerHeight']) tip.setAttribute(k, 10 * (3 + (w - 3) * .45) / w)
    if (!bends.length && !n.gid && !to.gid) return
    const d = bends.length ? pathOf(points(n, to, bends)) : curve(sweep(n, to))
    path.plot(d); hit.plot(d); al.updateTextPos(path, text)
  }
  const curve = ([a, b, c, d]) => `M ${f(a.x)},${f(a.y)} C ${f(b.x)},${f(b.y)} ${f(c.x)},${f(c.y)} ${f(d.x)},${f(d.y)}`

  /* 画出所有的线：引擎只认节点，这里把外框也算上 */
  for (const e of ['node_tree_render_end', 'data_change']) mm.off(e, al.renderAllLines)
  al.renderAllLines = function () {
    if (al.isNotRenderAllLines) { al.isNotRenderAllLines = false; return }
    al.removeAllLines(); al.removeControls(); al.clearActiveLine()
    if (!mm.renderer.root) return
    const at = new Map(), from = []
    const go = n => { if (n._ghost) return; at.set(n.uid, n); if (n.getData('associativeLineTargets')?.length) from.push(n); n.children.forEach(go) }
    go(mm.renderer.root)
    frames.all().forEach(g => { if (!g.data.wide) return; const r = ring(g.data.groupId); if (!r) return; at.set(r.uid, r); if (r.getData('associativeLineTargets')?.length) from.push(r) })
    for (const n of from) n.getData('associativeLineTargets').forEach((id, i) => {
      const to = at.get(id)
      if (!to || to === n) return
      const [s, e] = n.gid || to.gid ? sweep(n, to) .filter((_, k) => k % 3 === 0) : al.updateAllLinesPos(n, to, (n.getData('associativeLinePoint') || [])[i])
      al.drawLine(s, e, n, to)
    })
  }
  for (const e of ['node_tree_render_end', 'data_change']) mm.on(e, () => al.renderAllLines())
  const aimed = n => !!n && (!!n.data.associativeLineTargets?.some(id => id.startsWith('f:')) || !!n.children?.some(aimed))
  const framed = () => al.lineList.some(l => l[3].gid || l[4].gid)
  // 外框重画了（换粗细、拉大小、搬走），接在它上面的线跟上
  let busy = false
  function follow() {
    if (busy || !mm.renderer.root) return
    const any = framed() || [...frames.all().values()].some(g => g.data.link) || aimed(mm.renderer.renderTree)
    if (!any) return
    busy = true
    try { const a = al.activeLine; if (a) pick(a[3].uid, a[4].uid); else al.renderAllLines() } finally { busy = false }
  }

  /* ---------- 线上的字：能拖走，能改字体、粗细、颜色 ---------- */
  const owner = new WeakMap(), raw = (n, to) => n.getData('associativeLineStyle')?.[to.uid] || {}
  const E = { text: al.renderText, style: al.styleText, make: al.createText, hide: al.hideEditTextBox }
  al.styleText = function (t, n, to) {
    E.style(t, n, to)
    const s = raw(n, to)
    if (fontCss(s.textFont)) t.css('font-family', fontCss(s.textFont))
    if (s.textWeight) t.css('font-weight', s.textWeight)
  }
  const centre = path => path.pointAt(path.length() / 2)
  al.updateTextPos = function (path, text) {
    const [n, to] = owner.get(path.node) || [], s = n ? raw(n, to) : {}, c = centre(path), b = text.bbox()
    text.x(c.x - b.width / 2 + (s.textX || 0)); text.y(c.y - b.height / 2 + (s.textY || 0))
  }
  al.renderText = function (str, path, text, n, to) {
    owner.set(path.node, [n, to])
    if (!str) return
    E.text(str, path, text, n, to); al.updateTextPos(path, text)
  }
  al.createText = function (data) {
    const g = E.make(data)
    g.node.classList.add('mm-word')
    g.node.addEventListener('mousedown', ev => pullWord(ev, data, g))
    return g
  }
  function pullWord(ev, { path, node: n, toNode: to }, g) {
    if (ev.button || al.showTextEdit) return
    ev.preventDefault(); ev.stopPropagation()
    const s0 = al.getTransformedEventPos(ev), x = g.x(), y = g.y(), x0 = ev.clientX, y0 = ev.clientY
    let on = false
    const move = m => {
      m.preventDefault(); m.stopPropagation()
      if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return
      on = true
      const q = al.getTransformedEventPos(m); g.x(x + q.x - s0.x); g.y(y + q.y - s0.y)
    }
    const end = m => {
      removeEventListener('mousemove', move, true); removeEventListener('mouseup', end, true)
      m.stopPropagation()
      if (!on) return
      const c = centre(path), b = g.bbox()
      word(n, to, { textX: f(g.x() + b.width / 2 - c.x) || .1, textY: f(g.y() + b.height / 2 - c.y) }); swallow()
    }
    addEventListener('mousemove', move, true); addEventListener('mouseup', end, true)
  }
  // 松手的这一下不要当成点击
  function swallow() { const eat = c => { c.stopPropagation(); c.preventDefault() }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 40) }
  // 改字的样子。还没写过字的，就把“关联”两个字留下来
  function word(n, to, change) {
    save(() => edit(n, d => {
      if (!d.associativeLineText?.[to.uid]) d.associativeLineText = { ...d.associativeLineText, [to.uid]: WORD }
      dress(d, to, change)
    }))
    keep(n, to)
  }
  const dress = (d, to, change) => { const s = { ...d.associativeLineStyle?.[to.uid], ...change }; for (const k in s) if (s[k] === undefined) delete s[k]; d.associativeLineStyle = { ...d.associativeLineStyle, [to.uid]: s } }
  function write_(n, to, text) {
    save(() => edit(n, d => { const all = { ...d.associativeLineText }; if (text) all[to.uid] = text; else delete all[to.uid]; d.associativeLineText = all }))
    keep(n, to)
  }
  // 双击线写字：外框连出去的线，字存到外框里
  al.hideEditTextBox = function () {
    const n = al.showTextEdit && al.activeLine?.[3]
    if (!n?.gid) return E.hide()
    const run = mm.execCommand
    mm.execCommand = (name, who, data, ...r) => name === 'SET_NODE_DATA' && who === n ? save(() => edit(n, d => Object.assign(d, data))) : run.call(mm, name, who, data, ...r)
    try { E.hide() } finally { mm.execCommand = run }
  }

  /* ---------- 连上、换一头、删掉 ---------- */
  const KEYS = ['associativeLineText', 'associativeLineStyle', 'linkBends', 'linkEnds'], ROWS = ['associativeLineTargets', 'associativeLinePoint', 'associativeLineTargetControlOffsets']
  function cut(d, id) {
    const i = (d.associativeLineTargets || []).indexOf(id), got = {}
    for (const k of ROWS) if (d[k]) { const l = d[k].filter((_, j) => j !== i); if (l.length) d[k] = l; else delete d[k] }
    for (const k of KEYS) if (d[k]) { const { [id]: v, ...rest } = d[k]; if (v !== undefined) got[k] = v; if (Object.keys(rest).length) d[k] = rest; else delete d[k] }
    return got
  }
  function tie(d, id, got = {}) {
    const l = [...d.associativeLineTargets || [], id], i = l.length - 1
    d.associativeLineTargets = l
    for (const k of ROWS.slice(1)) { const r = Array.from({ length: l.length }, (_, j) => d[k]?.[j] ?? null); r[i] = null; d[k] = r }
    for (const k of KEYS) if (got[k] !== undefined) d[k] = { ...d[k], [id]: got[k] }
  }
  const tied = (n, to) => (n.getData('associativeLineTargets') || []).includes(to.uid)
  const markAt = (n, p) => { if (!n.gid) return undefined; const q = port(n, p, { u: (p.x - n.left) / n.width, v: (p.y - n.top) / n.height }); return { u: Math.round((q.x - n.left) / n.width * 1000) / 1000, v: Math.round((q.y - n.top) / n.height * 1000) / 1000 } }
  // 鼠标底下是哪个节点；没有节点就看外框
  function under(p) {
    const v = frames.visible().filter(v => !v.sum).reverse().find(({ box: b }) => p.x > b.l - 3 && p.x < b.r + 3 && p.y > b.t - 3 && p.y < b.b + 3)
    if (v) return v.node
    let best = null
    frames.all().forEach(g => { if (!g.data.wide) return; const k = near(rim(g.data.groupId), p).k; if (k < (14 / mm.view.scale) ** 2 && (!best || k < best.k)) best = { k, id: g.data.groupId } })
    const hit = best ? 'w' + best.id : frames.hit(p.x, p.y)
    return hit?.startsWith('w') ? ring(hit.slice(1)) : null
  }
  function rewire(n, to, side, goal, p) {
    const a = side === 'a' ? goal : n, b = side === 'a' ? to : goal, stay = a.uid === n.uid && b.uid === to.uid
    if (a.uid === b.uid) { tell('线的两头不能是同一个。'); return pick(n.uid, to.uid) }
    if (!stay && tied(a, b)) { tell('这两个已经连着了。'); return pick(n.uid, to.uid) }
    save(() => {
      let got
      edit(n, d => { got = cut(d, to.uid) })
      const ends = { ...got.linkEnds }; ends[side] = markAt(goal, p); if (!ends[side]) delete ends[side]
      got.linkEnds = Object.keys(ends).length ? ends : undefined
      edit(a.gid ? ring(a.gid) : a, d => tie(d, b.uid, got))
    })
    keep(a, b)
  }
  const make = al.completeCreateLine, begin = al.createLine, stop = al.cancelCreateLine
  al.createLine = function (n) { begin.call(al, n); document.body.classList.toggle('linking', !!al.isCreatingLine) }
  al.cancelCreateLine = function () { stop.call(al); document.body.classList.remove('linking') }
  al.completeCreateLine = function (to, p) {
    const n = al.creatingStartNode
    if (n.uid === to.uid) return
    if (!n.gid && !to.gid) return make.call(al, to)
    if (tied(n, to)) { tell('这两个已经连着了。'); return al.cancelCreateLine() }
    al.cancelCreateLine()
    save(() => edit(n, d => tie(d, to.uid, { linkEnds: to.gid && p ? { b: markAt(to, p) } : undefined })))
    keep(n, to)
  }


  /* 选中一条线：线上的实心点拖着走，带加号的点一拖就多一个弯，双击实心点拿掉 */
  // 引擎自带的两个手柄不在线上，不好懂，换成线上的点
  const engine = { clear: al.removeControls }
  const wipe = () => { if (!dots) return; dots.g.remove(); const { path, text } = dots; dots = null; if (path.node.isConnected && text.children().length) al.updateTextPos(path, text) }
  al.removeControls = function () { wipe(); engine.clear() }
  al.renderControls = function (s, e, c1, c2, n, to) {
    wipe()
    paint(n, to, { s, e, c1, c2 })
  }
  const el = (tag, a) => { const x = document.createElementNS(NS, tag); for (const k in a) x.setAttribute(k, a[k]); return x }
  function paint(n, to, plain) {
    const [path, hit, text] = al.activeLine, color = al.getStyleConfig(n, to).associativeLineActiveColor
    const g = el('g', { class: 'mm-dots' }), k = 1 / mm.view.scale, bends = bendsOf(n, to), r = 8 * Math.max(.7, Math.min(k, 3))
    wipe()
    hit.node.setAttribute('stroke-opacity', .32)
    dots = { g, path, text }
    const seg = bends.length ? pieces(points(n, to, bends)) : [n.gid || to.gid ? sweep(n, to) : [plain.s, plain.c1, plain.c2, plain.e]]
    const at = bends.length ? points(n, to, bends).slice(1, -1) : []
    const put = (p, plus, i) => {
      const q = el('g', { class: plus ? 'plus' : 'bend', transform: `translate(${f(p.x)},${f(p.y)})` })
      q.append(el('circle', { r: r * 1.9, fill: 'transparent' }), el('circle', { r: plus ? r * .85 : r, fill: plus ? color : '#ffffff', stroke: plus ? '#ffffff' : color, 'stroke-width': r * (plus ? .2 : .4) }))
      if (plus) q.append(el('path', { d: `M${-r * .42} 0H${r * .42}M0 ${-r * .42}V${r * .42}`, stroke: '#1a1020', 'stroke-width': r * .24, 'stroke-linecap': 'round' }))
      const tip = el('title', {}); tip.textContent = plus ? '拖一下，线就在这里弯' : '拖着走；双击拿掉这个点'; q.append(tip)
      q.addEventListener('mousedown', ev => grab(ev, n, to, i, plus, p))
      for (const t of ['click', 'dblclick']) q.addEventListener(t, ev => ev.stopPropagation())
      // 加号正好在线中间，双击它也当成双击线：写字
      if (plus) q.addEventListener('dblclick', () => al.showEditTextBox(al.activeLine[2]))
      else q.addEventListener('dblclick', () => write(n, to, bendsOf(n, to).filter((_, j) => j !== i)))
      g.append(q)
    }
    seg.forEach((q, i) => put(half(q), true, i)); at.forEach((p, i) => put(p, false, i))
    // 两头的空心点：拖到别的节点或外框上，这一头就换过去
    for (const [side, p] of [['a', seg[0][0]], ['b', seg.at(-1)[3]]]) {
      const q = el('g', { class: 'tail', transform: `translate(${f(p.x)},${f(p.y)})` }), tip = el('title', {})
      tip.textContent = '拖到别的节点或外框上，换一头'
      q.append(el('circle', { r: r * 1.7, fill: 'transparent' }), el('circle', { r: r * .8, fill: '#1a1020', stroke: '#ffffff', 'stroke-width': r * .4 }), tip)
      q.addEventListener('mousedown', ev => pullEnd(ev, n, to, side))
      for (const t of ['click', 'dblclick']) q.addEventListener(t, ev => ev.stopPropagation())
      g.append(q)
    }
    al.associativeLineDraw.node.append(g)
    if (text.children().length && !bends.length && !raw(n, to).textX) text.y(text.y() - r * 3)
  }
  const spotOf = (n, to, p) => {
    const a = mid(n), b = mid(to), dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)), q = lerp(a, b, t)
    return { t: Math.round(t * 1000) / 1000, x: f(p.x - q.x), y: f(p.y - q.y) }
  }
  function pullEnd(ev, n, to, side) {
    if (ev.button) return
    ev.preventDefault(); ev.stopPropagation()
    const [path, hit, text] = al.activeLine, other = side === 'a' ? to : n, mark = endsOf(n, to)[side === 'a' ? 'b' : 'a'], x0 = ev.clientX, y0 = ev.clientY
    let p = null, goal = null, lit = null
    const light = g => { const e = !g ? null : g.gid ? frames.group('w' + g.gid) : g.group.node; if (e === lit) return; lit?.classList.remove('willjoin'); lit = e; lit?.classList.add('willjoin') }
    const move = m => {
      m.preventDefault(); m.stopPropagation()
      if (!p && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return
      p = al.getTransformedEventPos(m); goal = under(p); if (goal?.uid === other.uid) goal = null
      light(goal)
      const q = leave(other, p, mark), d = pathOf(side === 'a' ? [p, q] : [q, p])
      path.plot(d); hit.plot(d); al.updateTextPos(path, text); dots?.g.replaceChildren()
    }
    const end = m => {
      removeEventListener('mousemove', move, true); removeEventListener('mouseup', end, true)
      m.stopPropagation(); light(null)
      if (!p) return
      swallow()
      if (goal) rewire(n, to, side, goal, p); else { tell('要放在节点或外框上，这一头才换得过去。'); pick(n.uid, to.uid) }
    }
    addEventListener('mousemove', move, true); addEventListener('mouseup', end, true)
  }
  function grab(ev, n, to, i, plus, from) {
    if (ev.button) return
    ev.preventDefault(); ev.stopPropagation()
    const [path, hit, text] = al.activeLine, list = bendsOf(n, to), start = al.getTransformedEventPos(ev), x0 = ev.clientX, y0 = ev.clientY
    let next = null
    const move = m => {
      m.preventDefault(); m.stopPropagation()
      if (!next && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return
      const q = al.getTransformedEventPos(m), p = { x: from.x + q.x - start.x, y: from.y + q.y - start.y }, me = spotOf(n, to, p)
      next = plus ? [...list.slice(0, i), me, ...list.slice(i)] : list.map((b, j) => j === i ? me : b)
      const d = pathOf(points(n, to, next))
      path.plot(d); hit.plot(d); al.updateTextPos(path, text)
      if (plus) engine.clear()
      dots?.g.replaceChildren(...points(n, to, next).slice(1, -1).map(p => el('circle', { cx: p.x, cy: p.y, r: 8 / mm.view.scale, fill: '#ffffff', stroke: hit.node.getAttribute('stroke'), 'stroke-width': 3 / mm.view.scale })))
    }
    const end = m => {
      removeEventListener('mousemove', move, true); removeEventListener('mouseup', end, true)
      m.stopPropagation()
      if (next) write(n, to, next)
      const eat = c => { c.stopPropagation(); c.preventDefault() }
      addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 40)
    }
    addEventListener('mousemove', move, true); addEventListener('mouseup', end, true)
  }
  // 改数据：一步撤销，改完这条线还选中着
  function write(n, to, bends) {
    save(() => edit(n, d => { const all = { ...d.linkBends }; if (bends.length) all[to.uid] = bends; else delete all[to.uid]; if (Object.keys(all).length) d.linkBends = all; else delete d.linkBends }))
    keep(n, to)
  }
  // 引擎晚一拍才报“有改动”，那时会把所有线重画一遍，选中的要再选回来
  let again = null
  const keep = (n, to) => { again = { a: n.uid, b: to.uid, t: Date.now() }; pick(n.uid, to.uid) }
  mm.on('data_change', () => { const g = again; again = null; if (g && Date.now() - g.t < 3000) pick(g.a, g.b) })
  for (const e of ['draw_click', 'node_click']) mm.on(e, () => { again = null })
  function pick(a, b) {
    al.renderAllLines()
    const it = al.lineList.find(l => l[3].uid === a && l[4].uid === b)
    it?.[1].fire('click')
  }
  al.removeLine = function () {
    if (!al.activeLine) return
    const [, , , n, to] = al.activeLine
    al.clearActiveLine(); save(() => edit(n, d => cut(d, to.uid))); al.renderAllLines()
  }
  mm.on('associative_line_click', (p, h, n, to) => onPick(n, to))
  mm.on('scale', () => { if (al.activeLine && dots) { const [, , , n, to] = al.activeLine; pick(n.uid, to.uid) } })
  return {
    active: () => al.activeLine && { from: al.activeLine[3], to: al.activeLine[4], path: al.activeLine[0] },
    style: (n, to) => al.getStyleConfig(n, to),
    paint(n, to, change) {
      save(() => edit(n, d => dress(d, to, change)))
      keep(n, to)
    },
    bends: bendsOf, reset: (n, to) => write(n, to, []), pick,
    word, say: write_, raw, follow,
    text: (n, to) => al.getText(n, to), box: () => al.activeLine?.[2].node.getBoundingClientRect(),
    linking: () => !!al.isCreatingLine,
    /** 从外框开始连一条线 */
    start: gid => { const r = ring(gid); if (r) al.createLine(r) },
    /** 正在连线时点了外框 */
    land(gid, e) { const r = ring(gid); if (r) al.completeCreateLine(r, al.getTransformedEventPos(e)) },
    /** 外框换了编号，或没了（新编号留空）：线跟着改 */
    rename(old, now) {
      const a = 'f:' + old, b = now && 'f:' + now, fix = d => {
        if (!d?.associativeLineTargets?.includes(a)) return
        if (b) { d.associativeLineTargets = d.associativeLineTargets.map(x => x === a ? b : x); for (const k of KEYS) if (d[k]?.[a] !== undefined) { const { [a]: v, ...rest } = d[k]; d[k] = { ...rest, [b]: v } } } else cut(d, a)
      }
      const go = n => { fix(n.data); fix(n.data.outerFrame?.link); n.children?.forEach(go) }
      go(mm.renderer.renderTree)
    },
    has: (a, b) => al.lineList.some(l => l[3].uid === a && l[4].uid === b)
  }
}
