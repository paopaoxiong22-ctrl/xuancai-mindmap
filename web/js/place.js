// 自己摆位置：节点可以拖到任何地方停下，线还连着上级。
// 数据里记 shift: {x, y, p, d}：离自动排的位置偏了多少；p 是当时的上级，换了上级就不算数；d 是当时朝哪边长。
// 这里也管“拉大的外框”：旁边的节点往外让出地方。
const GAP = 5
export const walk = (n, f) => { f(n); n.children.forEach(c => walk(c, f)) }
const num = v => Number.isFinite(v)
export const shiftOf = n => { const s = n.nodeData?.data.shift; return s && n.parent && num(s.x) && num(s.y) && s.p === n.parent.uid ? s : null }
export const spot = n => {
  const g = n.checkHasGeneralization() ? n._generalizationNodeWidth + 60 : 0, left = n.dir === 'left'
  return { l: n.left - (left ? g : 0), t: n.top, r: n.left + n.width + (left ? 0 : g), b: n.top + n.height }
}
export const bound = list => list.reduce((a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) }))

/** 一组方块要挪多少才不压到别人：四个方向里挑最近的 */
export function dodge(list, taken, gap) {
  const hits = (dx, dy) => { const out = []; for (const b of list) for (const o of taken) if (b.l + dx - gap < o.r && b.r + dx + gap > o.l && b.t + dy - gap < o.b && b.b + dy + gap > o.t) out.push([b, o]); return out }
  if (!hits(0, 0).length) return [0, 0]
  let best = null
  for (const [ux, uy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    let dx = 0, dy = 0
    for (let i = 0; i < 400; i++) {
      const h = hits(dx, dy)
      if (!h.length) { const far = Math.abs(dx) + Math.abs(dy); if (!best || far < best[2]) best = [dx, dy, far]; break }
      if (uy > 0) dy = Math.max(...h.map(([b, o]) => o.b - b.t)) + gap + .5
      if (uy < 0) dy = Math.min(...h.map(([b, o]) => o.t - b.b)) - gap - .5
      if (ux > 0) dx = Math.max(...h.map(([b, o]) => o.r - b.l)) + gap + .5
      if (ux < 0) dx = Math.min(...h.map(([b, o]) => o.l - b.r)) - gap - .5
    }
  }
  return best || [0, 0]
}
const slide = (n, dx, dy) => walk(n, x => { x.left += dx; x.top += dy; if (x._base && x !== n) { x._base.x += dx; x._base.y += dy } })

/** 把一棵树里挪过的节点放到位。mirror：左右展开时，拖到上级另一边，下级也朝那边长 */
export function settle(top, { mirror, blocks = [], avoid = true }) {
  const moved = []
  walk(top, n => { n._base = null; n._dir0 = null })
  const go = n => {
    const s = n === top ? null : shiftOf(n)
    if (s) {
      n._base = { x: n.left, y: n.top }; n._dir0 = n.dir
      slide(n, s.d && n.dir && s.d !== n.dir ? -s.x : s.x, s.y)
      if (mirror) turn(n)
      moved.push(n)
    }
    n.children.forEach(go)
  }
  go(top)
  if (avoid) for (const n of moved) {
    const mine = new Set(), own = [], taken = []
    walk(n, x => { mine.add(x); own.push(spot(x)) })
    walk(top, x => { if (!mine.has(x)) taken.push(spot(x)) })
    for (const b of blocks) if (!b.ids.has(n.uid) && ![...mine].some(x => b.ids.has(x.uid))) { const r = blockRect(b, top); if (r) taken.push(r) }
    const [dx, dy] = dodge(own, taken, GAP)
    if (dx || dy) slide(n, dx, dy)
  }
  return moved.length
}
function turn(n) {
  const c = n.left + n.width / 2, p = n.parent, want = c < p.left ? 'left' : c > p.left + p.width ? 'right' : n.dir
  if (want === n.dir) return
  walk(n, x => { if (x !== n) x.left = 2 * c - x.left - x.width; x.dir = want })
}
export const DEFAULT_PAD = 10
export const pads = p => ({ l: DEFAULT_PAD, t: DEFAULT_PAD, r: DEFAULT_PAD, b: DEFAULT_PAD, ...p })
export const coreOf = (ids, tops) => { const list = []; tops.forEach(t => walk(t, x => { if (ids.has(x.uid)) list.push(spot(x)) })); return list.length ? bound(list) : null }
function blockRect(b, ...tops) {
  const c = coreOf(b.ids, tops)
  if (!c) return null
  const p = pads(b.pad)
  return { l: c.l - p.l, t: c.t - p.t, r: c.r + p.r, b: c.b + p.b }
}
export { blockRect }

/** 外框拉大后，把挡路的节点往外推：按上下、左右整排让开，谁也不会撞到谁，中心不动 */
export function makeRoom(root, blocks, twoSided) {
  for (const b of [...blocks].sort((x, y) => x.ids.size - y.ids.size)) {
    const mine = [], rest = [], all = []
    let own = false
    walk(root, n => { all.push(n); if (b.ids.has(n.uid)) { mine.push(n); for (let p = n; p; p = p.parent) if (shiftOf(p)) own = true } else rest.push(n) })
    if (own || !mine.length || mine.some(n => n.isRoot)) continue
    const c = bound(mine.map(spot)), p = pads(b.pad), side = twoSided && mine.every(n => n.dir === mine[0].dir) ? mine[0].dir : null
    const cx = n => n.left + n.width / 2, cy = n => n.top + n.height / 2
    if (rest.some(n => cx(n) > c.l && cx(n) < c.r && cy(n) > c.t && cy(n) < c.b)) continue // 中间夹着别人，外框会绕，不推
    const r = { l: c.l - p.l - 6, t: c.t - p.t - 6, r: c.r + p.r + 6, b: c.b + p.b + 6 }, d = { l: 0, t: 0, r: 0, b: 0 }
    for (const n of rest) {
      if (side && !n.isRoot && n.dir !== side) continue
      const o = spot(n)
      if (o.l >= r.r || o.r <= r.l || o.t >= r.b || o.b <= r.t) continue
      const flat = side && n.isRoot
      if (!flat && o.t >= c.b - 1) d.b = Math.max(d.b, r.b - o.t)
      else if (!flat && o.b <= c.t + 1) d.t = Math.max(d.t, o.b - r.t)
      else if (o.l >= c.r - 1) d.r = Math.max(d.r, r.r - o.l)
      else if (o.r <= c.l + 1) d.l = Math.max(d.l, o.r - r.l)
    }
    if (!(d.l || d.t || d.r || d.b)) continue
    const f = n => [cx(n) >= c.r ? d.r : cx(n) <= c.l ? -d.l : 0, side && n.isRoot ? 0 : cy(n) >= c.b ? d.b : cy(n) <= c.t ? -d.t : 0]
    const [rx, ry] = f(root), by = all.filter(n => !n.isRoot && (!side || n.dir === side)).map(n => [n, f(n)])
    by.forEach(([n, [x, y]]) => { n.left += x - rx; n.top += y - ry })
  }
}

/** 挪过的节点自己画连线：看它在上级的哪一边，就从哪一边连过去 */
export function route(a, b, style, fold) {
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2
  const right = b.left >= a.left + a.width + 6, left = b.left + b.width <= a.left - 6, flat = right || left
  const mid = a.isRoot && style === 'curve'
  const p = flat ? [mid ? ax : right ? a.left + a.width : a.left, ay] : [ax, mid ? ay : by > ay ? a.top + a.height : a.top]
  const q = flat ? [right ? b.left : b.left + b.width, by] : [bx, by > ay ? b.top : b.top + b.height]
  if (style === 'direct') return `M ${p} L ${q}`
  const m = flat ? (p[0] + q[0]) / 2 : (p[1] + q[1]) / 2, u = flat ? [m, p[1]] : [p[0], m], v = flat ? [m, q[1]] : [q[0], m]
  return style === 'curve' ? `M ${p} C ${u} ${v} ${q}` : fold([p, u, v, q])
}
