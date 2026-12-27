// 独立主题：不连着中心、想放哪就放哪的主题。
// 引擎只认一个中心，所以数据上它们仍是中心的下级，只是带着 free: {x, y}（离中心的距离，
// x 量到左边、y 量到竖直正中），排版时单独排、不画连线。别的功能（撤销、大纲、外框、AI、存盘）都不用另做一套。
import { LogicalStructure, MindMapNode } from '../vendor/mindmap-engine.js'
import { emptyLine } from './skin.js'
import { settle, makeRoom, route, dodge as step, spot, bound, blockRect, coreOf, pads } from './place.js'

const GAP = 14
export const isFree = d => !!d?.data?.free
const good = f => f && Number.isFinite(f.x) && Number.isFinite(f.y)

export function installFree(mm, { onDrop, onJoin, blocks = () => [], ring = () => null }) {
  const R = mm.renderer, inFree = new Set() // 独立主题和它下级的编号
  let side = null, drawing = false
  const has = n => !!n && inFree.has(n.uid)

  /* ---------- 数据保持整齐：独立主题都排在普通分支后面，进了分支的不再算独立 ---------- */
  const APPEND = new Set(['INSERT_CHILD_NODE', 'INSERT_MULTI_CHILD_NODE', 'MOVE_NODE_TO', 'PASTE_NODE'])
  function tidy(tree, name) {
    if (!tree?.children) return
    const old = (c, n) => { if (c.data.shift && (c.data.free || c.data.shift.p !== n.data.uid)) delete c.data.shift }
    const strip = n => n.children?.forEach(c => { if (c.data.free) delete c.data.free; old(c, n); strip(c) })
    let last = null
    tree.children.forEach(c => {
      if (c.data.free && !good(c.data.free)) delete c.data.free
      if (!c.data.free) {
        const inner = c.children?.length === 1 && c.children[0].data.free
        if (inner) c.data.free = { ...inner } // 在独立主题上面插了一级
        else if (last && name && !APPEND.has(name)) { // 独立主题的“同级”也是独立主题，标注的“同级”也是标注
          const cap = last.data.cap, h = last._node?._freeH || 44
          c.data.free = below(last)
          if (cap && Number.isFinite(cap.y)) { c.data.cap = { g: cap.g, x: cap.x, y: cap.y + h + 20 }; if (last.data.branchColor) c.data.branchColor = last.data.branchColor }
        }
      }
      if (c.data.free) last = c
      old(c, tree)
      strip(c)
    })
    // cap：这个独立主题是某个外框的标注。框没了、接进分支了，就只是普通主题
    const gids = new Set(), look = n => { const f = n.data.outerFrame; if (f?.wide) gids.add(f.groupId); n.children?.forEach(look) }
    if (tree.children.some(c => c.data.cap)) look(tree)
    const caps = (n, top) => { const c = n.data.cap; if (c) { if (!top || !n.data.free || !gids.has(c.g) || n.data.outerFrame?.groupId === c.g) delete n.data.cap } n.children?.forEach(k => caps(k, false)) }
    tree.children.forEach(c => caps(c, true))
    if (last) {
      const main = tree.children.filter(c => !c.data.free)
      if (main.some((c, i) => tree.children[i] !== c)) tree.children.splice(0, tree.children.length, ...main, ...tree.children.filter(c => c.data.free))
    }
  }
  function below(c) {
    const n = c._node, h = n?._freeH || n?.height || 44
    return { x: c.data.free.x, y: c.data.free.y + h / 2 + 46 }
  }
  // 左右分支只按普通分支来分，独立主题不占名额
  const pro = mm.mindMapLayoutPro
  if (pro) {
    for (const e of ['before_update_data', 'before_set_data']) mm.off(e, pro.updateNodeTree)
    pro.updateNodeTree = tree => {
      if (!pro.isMindMapLayout() || !tree?.children) return
      const main = tree.children.filter(c => !c.data.free), half = Math.ceil(main.length / 2)
      main.forEach((c, i) => { c.data.dir = i < half ? 'right' : 'left' })
    }
    for (const e of ['before_update_data', 'before_set_data']) mm.on(e, t => { tidy(t); pro.updateNodeTree(t) })
  }
  mm.on('afterExecCommand', name => { if (/^(INSERT|MOVE|PASTE|CUT|REMOVE|UP|DOWN|BACK|FORWARD)/.test(name)) { tidy(R.renderTree, name); pro?.updateNodeTree(R.renderTree) } })

  /* ---------- 排版 ---------- */
  function decorate(L) {
    if (L._freed) return
    L._freed = true
    const left = mm.opt.layout === 'logicalStructureLeft'
    side = new LogicalStructure(R, left ? 'logicalStructureLeft' : 'logicalStructure')
    side.lru = L.lru
    const base = L.computedBaseValue
    // 引擎分几步排版，中间会让出时间，所以只在这一步里临时把独立主题拿开，马上放回去
    L.computedBaseValue = function () {
      const tree = R.renderTree, all = tree.children
      tidy(tree)
      inFree.clear()
      const mark = n => { inFree.add(n.data.uid); n.children?.forEach(mark) }
      all.forEach(c => { if (c.data.free) mark(c) })
      if (!inFree.size) return base.call(this)
      tree.children = all.filter(c => !c.data.free)
      try { return base.call(this) } finally { tree.children = all }
    }
    const lay = L.doLayout
    L.doLayout = function (done) {
      drawing = false
      return lay.call(this, root => {
        const both = mm.opt.layout === 'mindMap', big = blocks()
        if (big.length) makeRoom(root, big, both)
        settle(root, { mirror: both, blocks: big })
        place(root, left, big)
        drawing = true
        done(root)
      })
    }
    const swap = (name, who, main) => {
      const old = L[name]
      L[name] = function (...a) { return has(who(a)) ? side[name](...a) : (main || (f => f()))(() => old?.apply(this, a), a) }
    }
    swap('renderExpandBtn', a => a[0])
    swap('renderExpandBtnRect', a => a[4])
    swap('renderGeneralization', a => a[0]?.[0]?.node)
    if (L.nodeIsRemoveAllLines) { const old = L.nodeIsRemoveAllLines; L.nodeIsRemoveAllLines = n => has(n) ? false : old.call(L, n) }
    const line = L.renderLine
    L.renderLine = function (node, lines, style, kind) {
      const draw = (...a) => has(node) ? side.renderLine(...a) : line.apply(this, a), kids = node.children
      const loose = c => node.isRoot && has(c)
      if (lines[0] && lines[0] === mm.drag?.placeHolderLine || !kids.some(c => loose(c) || c._base)) return draw(node, lines, style, kind)
      // 中心到独立主题不画线；自己摆过位置的，单独连一条过去
      const at = kids.map((_, i) => lines[i]), main = kids.filter(c => !loose(c) && !c._base)
      node.children = main
      try { draw(node, main.map(c => at[kids.indexOf(c)]).filter(Boolean), style, kind) } finally { node.children = kids }
      kids.forEach((c, i) => {
        if (loose(c)) { if (at[i]) emptyLine(at[i]); return }
        if (!c._base) return
        if (!at[i]) node._lines.push(at[i] = node.lineDraw.path()) // 鱼骨图的主干不给每个分支留线
        L.setLineStyle(style, at[i], route(node, c, kind, pts => L.createFoldLine(pts)), c)
      })
    }
  }
  function place(root, left, big) {
    const frees = R.renderTree.children.map((c, i) => [c, i]).filter(([c]) => c.data.free)
    if (!frees.length) return
    const cx = root.left + root.width / 2, cy = root.top + root.height / 2
    const taken = [], walk = (n, f) => { f(n); n.children.forEach(c => walk(c, f)) }
    walk(root, n => taken.push(spot(n)))
    big.forEach(b => { b.box = blockRect(b, root) })
    const make = (d, up, depth, i, line) => {
      const n = side.createNode(d, up, false, depth, i, line)
      n.dir = 'right'
      if (d.data.expand) d.children?.forEach((c, k) => make(c, d, depth + 1, k, [...line, d]))
      return n
    }
    // 一整块的高度：自己、下级加起来、小结，取最高的
    const tall = n => {
      const m = side.getMarginY(n.layerIndex + 1), kids = n.children
      n._kidsH = kids.length ? kids.reduce((a, c) => a + tall(c), 0) + m * (kids.length - 1) : 0
      return n._freeH = Math.max(n.height, n._kidsH, n.checkHasGeneralization() ? n._generalizationNodeHeight : 0)
    }
    const put = (n, x, y) => {
      n.left = x; n.top = y - n.height / 2
      const mx = side.getMarginX(n.layerIndex + 1), my = side.getMarginY(n.layerIndex + 1)
      let at = y - n._kidsH / 2
      n.children.forEach(c => { put(c, left ? x - mx - c.width : x + n.width + mx, at + c._freeH / 2); at += c._freeH + my })
    }
    const tops = [root]
    // 外框的标注最后放：它跟着框走，要等框里的节点都放好
    frees.sort((a, b) => !!a[0].data.cap - !!b[0].data.cap)
    for (const [d, i] of frees) {
      const n = make(d, R.renderTree, 1, i, [R.renderTree]), cap = d.data.cap, ids0 = cap && ring(cap.g), core = ids0 && coreOf(ids0, tops)
      tall(n)
      n._ghost = !!ids0 && !core // 框收起来了，标注也先藏起来
      if (n._ghost) { put(n, cx, cy); continue }
      if (core) {
        // 没记位置的（第六版的标题）放在框的上面
        const [x, y] = Number.isFinite(cap.x) ? [cap.x, cap.y] : [0, -pads(padOf(cap.g)).t - 36 - n._freeH / 2]
        d.data.free = { x: Math.round(core.l + x - cx), y: Math.round(core.t + y - cy) }
      }
      put(n, cx + d.data.free.x, cy + d.data.free.y)
      settle(n, { mirror: false })
      const list = [], ids = new Set()
      walk(n, x => { list.push(spot(x)); ids.add(x.uid) })
      // 拉大的外框也占地方：自己的框一起让，别人的框要躲开
      const rings = big.filter(b => b.ids.size && [...b.ids].every(id => ids.has(id))).map(b => blockRect(b, n)).filter(Boolean)
      const walls = big.filter(b => b.box && ![...ids].some(id => b.ids.has(id)) && !(core && [...ids0].some(id => b.ids.has(id)))).map(b => b.box)
      // 分支长大了压到它时，暂时往旁边让一让；存的位置不变，分支收回去它也回来
      const [dx, dy] = step([bound([...list, ...rings])], [...taken, ...walls], core ? 4 : GAP)
      if (dx || dy) { walk(n, x => { x.left += dx; x.top += dy; if (x._base) { x._base.x += dx; x._base.y += dy } }); list.forEach(b => { b.l += dx; b.r += dx; b.t += dy; b.b += dy }) }
      taken.push(...list)
      if (!cap) tops.push(n)
    }
  }
  const padOf = g => { let p; const go = n => { const f = n.data.outerFrame; if (f?.groupId === g) p = f.pad; else n.children?.some(c => (go(c), p)) }; go(R.renderTree); return p }
  const set = R.setLayout
  R.setLayout = function (...a) { const out = set.apply(this, a); decorate(this.layout); return out }
  decorate(R.layout)

  /* ---------- 拖动 ---------- */
  const drag = mm.drag, asLogical = f => { const keep = mm.opt.layout; mm.opt.layout = 'logicalStructure'; try { return f() } finally { mm.opt.layout = keep } }
  for (const name of Object.getOwnPropertyNames(Object.getPrototypeOf(drag)).filter(k => /^handle(LogicalStructure|MindMap|OrganizationStructure|CatalogOrganization|TimeLine2?|Fishbone)$/.test(k))) {
    const old = drag[name]
    drag[name] = function (node) {
      if (!has(node)) return old.call(this, node)
      if (node.layerIndex > 1) return asLogical(() => this.handleVerticalCheck(node, this.commonGetNodeCheckList(node)))
      // 独立主题没有“前一个后一个”，只能放进它里面
      const r = this.getNodeRect(node)
      if (!this.overlapNode && !this.prevNode && !this.nextNode && this.mouseMoveX >= r.left && this.mouseMoveX <= r.right && this.mouseMoveY >= r.top && this.mouseMoveY <= r.bottom) this.overlapNode = node
    }
  }
  const near = drag.handleVerticalCheck, wide = drag.handleHorizontalCheck
  const only = (node, list) => (node.layerIndex === 1 ? list.filter(c => has(c) === has(node)) : list).filter(c => !c._base)
  const inRect = (d, node) => { const r = d.getNodeRect(node); return d.mouseMoveX >= r.left && d.mouseMoveX <= r.right && d.mouseMoveY >= r.top && d.mouseMoveY <= r.bottom }
  const check = old => function (node, list, rev) {
    // 自己摆过位置的节点不排队，只能放进它里面
    if (node._base) { if (!this.overlapNode && !this.prevNode && !this.nextNode && inRect(this, node)) this.overlapNode = node; return }
    old.call(this, node, only(node, list), rev)
    // 放回原来的先后，等于没换顺序：当成挪位置
    const me = this.beingDragNodeList, a = this.prevNode, b = this.nextNode
    if (me.length !== 1 || !a && !b) return
    const kids = me[0].parent?.children || [], i = kids.indexOf(me[0])
    if (!me[0]._base && (a && kids[i - 1] === a || b && kids[i + 1] === b)) { this.prevNode = this.nextNode = null; this.placeholder.size(0, 0); this.placeHolderLine.hide(); this.removeExtraLines() }
  }
  drag.handleVerticalCheck = check(near)
  drag.handleHorizontalCheck = check(wide)
  const over = drag.handleOverlapNode
  drag.handleOverlapNode = function () {
    const o = this.overlapNode
    if (has(o)) return asLogical(() => over.call(this))
    if (!o.isRoot || !o.children.some(has)) return over.call(this)
    const kids = o.children
    o.children = kids.filter(c => !has(c))
    try { return over.call(this) } finally { o.children = kids }
  }
  /* 靠近就能接上：拖到别的节点后面一小段距离里，也算接到它下面。接得上的节点会亮起来 */
  const check0 = Object.getPrototypeOf(drag).checkOverlapNode, NEAR = 48
  let lit = null, alone = false
  const light = n => { if (lit === n) return; lit?.group?.node.classList.remove('willjoin'); lit = n; n?.group?.node.classList.add('willjoin') }
  addEventListener('mousemove', e => { alone = e.altKey }, true)
  const grows = n => {
    const l = mm.opt.layout
    if (n.isRoot) return 'lrtb'
    if (l === 'mindMap') return n.dir === 'left' ? 'l' : 'r'
    if (l === 'logicalStructureLeft') return 'l'
    return l === 'organizationStructure' && !has(n) ? 'b' : 'r'
  }
  function closest(d) {
    const k = d.drawTransform.scaleX, list = d.beingDragNodeList, first = list[0], one = list.length === 1
    const l = d.mouseMoveX - d.offsetX, t = d.mouseMoveY - d.offsetY, w = one ? first.width * k : 0, H = one ? first.height * k : 0
    let best = null
    for (const n of d.nodeList) {
      if (list.every(x => x.parent === n)) continue // 本来就接在它下面，算挪位置
      const r = d.getNodeRect(n), g = grows(n), e = s => n.nodeData.data.cap ? 4 : g.includes(s) ? (n.isRoot ? 26 : NEAR) : 10
      const tips = [[d.mouseMoveX, d.mouseMoveY]]
      if (g.includes('r')) tips.push([l, t + H / 2]); if (g.includes('l')) tips.push([l + w, t + H / 2]); if (g.includes('b')) tips.push([l + w / 2, t])
      for (const [x, y] of tips) {
        if (x < r.left - e('l') || x > r.right + e('r') || y < r.top - e('t') || y > r.bottom + e('b')) continue
        const far = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
        if (!best || far < best[1]) best = [n, far]
      }
    }
    return best?.[0]
  }
  drag.checkOverlapNode = function () {
    if (!this.clone || !this.drawTransform) return
    if (this.nodeList.some(n => n._ghost)) this.nodeList = this.nodeList.filter(n => !n._ghost)
    check0.call(this)
    // 外框的标注主要是换位置：要压在别的节点身上才接过去，靠近不算
    const me = this.beingDragNodeList
    if (!alone && me.length === 1 && me[0].nodeData.data.cap && !(this.overlapNode && inRect(this, this.overlapNode))) { this.overlapNode = this.prevNode = this.nextNode = null; this.placeholder.size(0, 0); this.placeHolderLine.hide(); this.removeExtraLines(); return light(null) }
    if (alone) { this.overlapNode = this.prevNode = this.nextNode = null; this.placeholder.size(0, 0); this.placeHolderLine.hide(); this.removeExtraLines(); return light(null) }
    if (!this.overlapNode && !this.prevNode && !this.nextNode) { const n = closest(this); if (n) { this.overlapNode = n; this.handleOverlapNode() } }
    light(this.overlapNode)
  }
  mm.on('mouseup', () => light(null)); mm.on('node_mouseup', () => light(null))

  mm.opt.beforeDragEnd = ({ overlapNodeUid: a, prevNodeUid: b, nextNodeUid: c, beingDragNodeList: list }) => {
    if (!drag.clone && !list.length) return false
    if (a || b || c) { list.forEach(n => { delete n.nodeData.data.free; delete n.nodeData.data.shift }); if (a) onJoin?.(R.findNodeByUid(a)); return false }
    const t = drag.drawTransform, x = (drag.mouseMoveX - drag.offsetX - t.translateX) / t.scaleX, y = (drag.mouseMoveY - drag.offsetY - t.translateY) / t.scaleY
    onDrop(list, x, y)
    return true
  }

  // 小结的括号只包住还在队里的下级
  const pos = R.root?.hasCustomPosition ? Object.getPrototypeOf(R.root) : null
  const guard = proto => { if (proto._shifty) return; proto._shifty = true; const old = proto.hasCustomPosition; proto.hasCustomPosition = function () { return drawing && this._base ? true : old.call(this) } }
  guard(pos || MindMapNode.prototype)

  // 藏起来的标注：框展开了再露面
  const hidden = new WeakSet()
  mm.on('node_tree_render_end', () => R.root?.children.forEach(n => {
    if (!n._ghost && !hidden.has(n)) return
    const go = x => { for (const e of [x.group, ...(x._lines || [])]) if (e) e.node.style.display = n._ghost ? 'none' : ''; x.children.forEach(go) }
    go(n); n._ghost ? hidden.add(n) : hidden.delete(n)
  }))

  const centre = () => { const r = R.root; return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
  return {
    has, tidy,
    /** 画布坐标（主题的左边、竖直正中）换成存的位置 */
    spotAt(x, y) { const c = centre(); return { x: Math.round(x - c.x), y: Math.round(y - c.y) } },
    list: () => R.renderTree.children.filter(c => c.data.free),
    /** 挂在这个外框上的标注（数据） */
    caps: g => (R.renderTree?.children || []).filter(c => c.data.free && c.data.cap?.g === g),
    /** 标注拖到了这里（左边、竖直正中）：记成离框里节点的左上角多远，框搬走它就跟着 */
    seat(n, x, y) { const cap = n.nodeData.data.cap, core = coreOf(ring(cap.g), [R.root]); if (core) n.nodeData.data.cap = { g: cap.g, x: Math.round(x - core.l), y: Math.round(y - core.t) } },
    /** 给新标注找个空地方：先上面，再下面、右边、左边 */
    room(g, w, h) {
      const core = coreOf(ring(g), [R.root]); if (!core) return null
      const p = pads(padOf(g)), taken = [], go = n => { if (!n._ghost) taken.push(spot(n)); n.children.forEach(go) }
      go(R.root)
      const far = 44, cy = (core.t + core.b) / 2, cx = (core.l + core.r) / 2
      const list = [[core.l, core.t - p.t - far - h / 2], [core.l, core.b + p.b + far + h / 2], [cx - w / 2, core.t - p.t - far - h / 2], [core.r + p.r + far, cy], [core.l - p.l - far - w, cy], [core.r + p.r + far, core.t], [core.l - p.l - far - w, core.t], [core.l, core.t - p.t - far * 2 - h * 1.5], [core.l, core.b + p.b + far * 2 + h * 1.5]]
      const free = ([x, y]) => !taken.some(o => o.l < x + w + 12 && o.r > x - 12 && o.t < y + h / 2 + 12 && o.b > y - h / 2 - 12)
      const [x, y] = list.find(free) || list[0]
      return { g, x: Math.round(x - core.l), y: Math.round(y - core.t) }
    },
    /** 让节点停在画布上的这个位置（左上角），线还连着上级 */
    park(n, x, y) {
      const d = n.nodeData.data, b = n._base || { x: n.left, y: n.top }, dx = Math.round(x - b.x), dy = Math.round(y - b.y)
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) delete d.shift
      else d.shift = { x: dx, y: dy, p: n.parent.uid, ...(n._dir0 || n.dir ? { d: n._dir0 || n.dir } : {}) }
    },
    /** 一批节点一起挪；没选中的下级留在原地 */
    push(ids, dx, dy) {
      const c = centre()
      const go = n => {
        const me = ids.has(n.uid) && !n.isRoot, up = n.parent && ids.has(n.parent.uid) && !n.parent.isRoot
        if (n.nodeData.data.free && me) n.nodeData.data.free = { x: Math.round(n.left + dx - c.x), y: Math.round(n.top + n.height / 2 + dy - c.y) }
        else if (me !== !!up && n.parent) { const k = me ? 1 : -1; this.park(n, n.left + (k > 0 ? dx : 0) - (k < 0 ? dx : 0), n.top + (k > 0 ? dy : 0) - (k < 0 ? dy : 0)) }
        n.children.forEach(go)
      }
      go(R.root)
    }
  }
}
