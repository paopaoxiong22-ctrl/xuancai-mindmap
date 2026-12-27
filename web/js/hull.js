// 外框的形状：把选中的节点圈成一整块，没选中的节点绕开，不圈进去。
// 只算坐标，不碰页面。方块都是 {l, t, r, b}。
const hull = (a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) })
const grow = (a, k) => ({ l: a.l - k, t: a.t - k, r: a.r + k, b: a.b + k })
const meet = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t
const gap = (a, b) => Math.max(0, a.l - b.r, b.l - a.r) + Math.max(0, a.t - b.b, b.t - a.b)
export const around = list => list.reduce(hull)

// 能合成一个大方块、又不会带进别人的，就合起来
function gather(boxes, others, pad) {
  const list = boxes.map((b, i) => ({ ...b, id: i })), bad = new Set()
  let next = list.length
  for (;;) {
    let best = null
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const key = list[i].id + '-' + list[j].id
      if (bad.has(key)) continue
      const d = gap(list[i], list[j])
      if (best && d >= best.d) continue
      const h = hull(list[i], list[j]), wide = grow(h, pad)
      if (others.some(o => meet(wide, o))) { bad.add(key); continue }
      best = { i, j, d, h }
    }
    if (!best) return list
    list.splice(best.j, 1); list.splice(best.i, 1)
    list.push({ ...best.h, id: next++ })
  }
}

// 几块之间修一条过道，绕着没选中的节点走
function bridge(rooms, others, half) {
  const M = 70, area = grow(around([...rooms, ...others.filter(o => meet(o, grow(around(rooms), M)))]), M)
  const c = Math.max(6, Math.sqrt((area.r - area.l) * (area.b - area.t) / 90000))
  const W = Math.ceil((area.r - area.l) / c), H = Math.ceil((area.b - area.t) / c), N = W * H
  const wall = new Uint8Array(N), room = new Int16Array(N).fill(-1)
  const X = i => area.l + (i % W + .5) * c, Y = i => area.t + ((i / W | 0) + .5) * c
  const fill = (q, f) => { for (let y = Math.max(0, Math.ceil((q.t - area.t) / c - .5)); y < H && area.t + (y + .5) * c <= q.b; y++) for (let x = Math.max(0, Math.ceil((q.l - area.l) / c - .5)); x < W && area.l + (x + .5) * c <= q.r; x++) f(y * W + x) }
  others.forEach(o => fill(grow(o, half + 5), i => { wall[i] = 1 }))
  const halls = [], done = new Set([0]), seen = []
  rooms.forEach((q, k) => fill(q, i => { room[i] = k; wall[i] = 0 }))
  const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1]
  while (done.size < rooms.length) {
    const cost = new Float32Array(N * 4).fill(Infinity), from = new Int32Array(N * 4).fill(-1), heap = []
    const push = (k, v) => { let i = heap.push([v, k]) - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= v) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
    const pull = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[m][0] >= heap[i][0]) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return top }
    for (let i = 0; i < N; i++) if (room[i] >= 0 && done.has(room[i])) for (let d = 0; d < 4; d++) { cost[i * 4 + d] = 0; if (d === 0 || edge(i)) push(i * 4 + d, 0) }
    function edge(i) { return DX.some((dx, d) => { const j = i + dx + DY[d] * W; return j >= 0 && j < N && room[j] !== room[i] }) }
    let hit = -1
    while (heap.length) {
      const [v, k] = pull(), i = k >> 2, d = k & 3
      if (v > cost[k]) continue
      if (room[i] >= 0 && !done.has(room[i])) { hit = k; break }
      const x = i % W, y = i / W | 0
      for (let e = 0; e < 4; e++) {
        const nx = x + DX[e], ny = y + DY[e]
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
        const j = ny * W + nx
        if (wall[j]) continue
        const nv = v + 1 + (e === d || v === 0 ? 0 : 6), nk = j * 4 + e
        if (nv < cost[nk]) { cost[nk] = nv; from[nk] = k; push(nk, nv) }
      }
    }
    if (hit < 0) { // 四面被围住，走不出去：这一块单独画
      const rest = rooms.findIndex((_, k) => !done.has(k)); done.add(rest); seen.push(rest); continue
    }
    done.add(room[hit >> 2])
    const way = []
    for (let k = hit; k >= 0; k = from[k]) { const p = [X(k >> 2), Y(k >> 2)], n = way.length; if (n > 1 && (way[n - 1][0] === way[n - 2][0] && p[0] === way[n - 1][0] || way[n - 1][1] === way[n - 2][1] && p[1] === way[n - 1][1])) way[n - 1] = p; else way.push(p) }
    for (let i = 1; i < way.length; i++) halls.push({ l: Math.min(way[i - 1][0], way[i][0]) - half, r: Math.max(way[i - 1][0], way[i][0]) + half, t: Math.min(way[i - 1][1], way[i][1]) - half, b: Math.max(way[i - 1][1], way[i][1]) + half })
  }
  return halls
}

// 过道和方块只差一点点时拉齐，免得边上出现小台阶
function flush(rooms, halls, others) {
  const free = q => !others.some(o => meet(q, grow(o, 2))), out = rooms.map(q => ({ ...q }))
  for (const h of halls) for (const q of out) {
    if (!meet(h, grow(q, 16))) continue
    for (const [k, sign, u, v] of [['l', -1, 't', 'b'], ['r', 1, 't', 'b'], ['t', -1, 'l', 'r'], ['b', 1, 'l', 'r']]) {
      const d = (h[k] - q[k]) * sign, past = h[u] < q[u] - 1 || h[v] > q[v] + 1
      if (d > .1 && d < 20 && past) { const w = { ...q, [k]: h[k] }; if (free(w)) q[k] = h[k] }
      else if (d < -.1 && d > -20 && past) { const w = { ...h, [k]: q[k] }; if (free(w)) h[k] = q[k] }
    }
  }
  return out
}

// 一堆方块的外轮廓，拐角磨圆
function outline(rects, radius) {
  const snap = (vs, k) => { const out = []; for (const v of [...vs].sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1] > k) out.push(v); return out }
  const xs = snap(rects.flatMap(q => [q.l, q.r]), .01), ys = snap(rects.flatMap(q => [q.t, q.b]), .01), W = xs.length - 1, H = ys.length - 1
  const on = new Uint8Array(W * H), at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && on[y * W + x]
  for (const q of rects) for (let y = 0; y < H; y++) { const m = (ys[y] + ys[y + 1]) / 2; if (m < q.t || m > q.b) continue; for (let x = 0; x < W; x++) { const n = (xs[x] + xs[x + 1]) / 2; if (n > q.l && n < q.r) on[y * W + x] = 1 } }
  const next = new Map(), add = (a, b, c, d) => { const k = a + ',' + b; next.has(k) ? next.get(k).push([c, d]) : next.set(k, [[c, d]]) }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x, y)) {
    if (!at(x, y - 1)) add(x, y, x + 1, y)
    if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1)
    if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1)
    if (!at(x - 1, y)) add(x, y + 1, x, y)
  }
  let path = ''
  while (next.size) {
    const first = next.keys().next().value, loop = []
    let k = first, dir = null
    do {
      const outs = next.get(k), [a, b] = k.split(',').map(Number)
      let i = 0
      if (outs.length > 1 && dir) i = outs.findIndex(([c, d]) => Math.sign(c - a) * dir[1] - Math.sign(d - b) * dir[0] < 0), i = i < 0 ? 0 : i
      const [c, d] = outs.splice(i, 1)[0]
      if (!outs.length) next.delete(k)
      const nd = [Math.sign(c - a), Math.sign(d - b)]
      if (!dir || nd[0] !== dir[0] || nd[1] !== dir[1]) loop.push([xs[a], ys[b]])
      dir = nd; k = c + ',' + d
    } while (k !== first && next.size)
    const n = loop.length
    if (n > 2) { const [p, q, s] = [loop[n - 1], loop[0], loop[1]]; if (p[0] === q[0] && q[0] === s[0] || p[1] === q[1] && q[1] === s[1]) loop.shift() }
    path += round(loop, radius)
  }
  return path
}
const f = v => Math.round(v * 10) / 10
function round(p, R) {
  const n = p.length, len = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), to = (a, b, k) => { const L = len(a, b) || 1; return [f(a[0] + (b[0] - a[0]) * k / L), f(a[1] + (b[1] - a[1]) * k / L)] }
  let s = ''
  p.forEach((c, i) => {
    const a = p[(i + n - 1) % n], b = p[(i + 1) % n], r = Math.min(R, len(a, c) / 2, len(c, b) / 2), turn = (c[0] - a[0]) * (b[1] - c[1]) - (c[1] - a[1]) * (b[0] - c[0]) > 0 ? 1 : 0
    s += `${i ? 'L' : 'M'}${to(c, a, r)}A${f(r)} ${f(r)} 0 0 ${turn} ${to(c, b, r)}`
  })
  return s + 'Z'
}

const memo = new Map()
/** members：要圈的方块；others：没选中、要绕开的方块。返回 { d, box, top } */
export function shape(members, others, { pad = 10, room = null, radius = 18, stroke = 2.5, plain = false } = {}) {
  const key = JSON.stringify([members, others, pad, room, radius, stroke, plain], (k, v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v)
  if (memo.has(key)) return memo.get(key)
  const parts = plain ? [around(members)] : gather(members, others, 6)
  const core = around(members)
  // 自己拉过大小的：最外边那几块照着拉，碰到没选中的节点就停
  let rects = parts.map(q => {
    const r = grow(q, pad)
    if (!room) return r
    if (q.l <= core.l + 1) r.l = q.l - room.l
    if (q.t <= core.t + 1) r.t = q.t - room.t
    if (q.r >= core.r - 1) r.r = q.r + room.r
    if (q.b >= core.b - 1) r.b = q.b + room.b
    if (!plain) for (const o of others) {
      if (!meet(r, grow(o, 4))) continue
      const cut = [['b', o.t - 5, o.t >= q.b - 1], ['t', o.b + 5, o.b <= q.t + 1], ['r', o.l - 5, o.l >= q.r - 1], ['l', o.r + 5, o.r <= q.l + 1]].filter(c => c[2]).sort((a, b) => Math.abs(r[a[0]] - a[1]) - Math.abs(r[b[0]] - b[1]))[0]
      if (cut) r[cut[0]] = cut[0] === 'b' || cut[0] === 'r' ? Math.max(q[cut[0]] + 2, cut[1]) : Math.min(q[cut[0]] - 2, cut[1])
    }
    return r
  })
  if (parts.length > 1) {
    const half = Math.max(9, stroke / 2 + 6)
    const halls = bridge(rects.map(q => { const kx = Math.min(half + radius * .6, (q.r - q.l) / 2 - 3), ky = Math.min(half + radius * .6, (q.b - q.t) / 2 - 3); return { l: q.l + kx, r: q.r - kx, t: q.t + ky, b: q.b - ky } }), others, half)
    rects = [...flush(rects, halls, others), ...halls]
  }
  const first = rects.slice(0, parts.length).reduce((a, q) => q.t < a.t - 1 || Math.abs(q.t - a.t) <= 1 && q.l < a.l ? q : a)
  const out = { d: outline(rects, radius), box: around(rects), core, top: first, parts: parts.length }
  if (memo.size > 80) memo.clear()
  memo.set(key, out)
  return out
}

// 边线上密密取的点（画布上那条正在动画里，量出来是旧的，所以另外量一条）
const rims = new Map()
export function rimOf(d) {
  if (!d) return []
  if (!rims.has(d)) {
    if (rims.size > 60) rims.clear()
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d)
    const L = path.getTotalLength(), N = Math.min(600, Math.ceil(L / 4))
    rims.set(d, Array.from({ length: N }, (_, i) => { const q = path.getPointAtLength(L * i / N); return { x: q.x, y: q.y } }))
  }
  return rims.get(d)
}
export const nearest = (list, p) => list.reduce((a, q, i) => { const k = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; return k < a.k ? { k, i } : a }, { k: Infinity, i: 0 })
export const within = (l, p) => { let on = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i].y > p.y !== l[j].y > p.y && p.x < (l[j].x - l[i].x) * (p.y - l[i].y) / (l[j].y - l[i].y) + l[i].x) on = !on; return on }
