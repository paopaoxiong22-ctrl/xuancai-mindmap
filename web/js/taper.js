// 由粗到细的连线：沿着原来的线取点，按粗细往两边撑开，变成一条填色的带子。
const NS = 'http://www.w3.org/2000/svg', probe = document.createElementNS(NS, 'path'), N = 28
const r = v => Math.round(v * 10) / 10
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
// 一段线上均匀的点。单段曲线自己算，快；其他的量出来
function walk(d) {
  const w = d.trim().match(/^M\s*([-\d.e]+)[\s,]+([-\d.e]+)\s*([CQL])\s*([-\d.e\s,]+)$/)
  if (w) {
    const v = w[4].trim().split(/[\s,]+/).map(Number), p = [[+w[1], +w[2]]]
    if (v.length === { C: 6, Q: 4, L: 2 }[w[3]]) {
      for (let i = 0; i < v.length; i += 2) p.push([v[i], v[i + 1]])
      return Array.from({ length: N + 1 }, (_, i) => { let q = p; while (q.length > 1) q = q.slice(1).map((b, k) => lerp(q[k], b, i / N)); return q[0] })
    }
  }
  probe.setAttribute('d', d)
  const L = probe.getTotalLength(), n = 72
  return L > .5 ? Array.from({ length: n + 1 }, (_, i) => { const q = probe.getPointAtLength(L * i / n); return [q.x, q.y] }) : null
}
const inBox = (p, b) => b && p[0] > b.left && p[0] < b.left + b.width && p[1] > b.top && p[1] < b.top + b.height
const memo = new Map()
/** d：原来的线；a、b：开头和末尾多粗；from、to：两头的节点，藏在节点底下的那一截不算 */
export function ribbon(d, a, b, from, to) {
  const key = [d, a, b, from?.width, to?.width].join('|')
  if (memo.has(key)) return memo.get(key)
  let out = ''
  // 有的排法一条线分好几段，各段分开撑
  const parts = d.split(/(?=M)/).map(s => s.trim()).filter(s => s.length > 3).map(walk).filter(Boolean)
  const all = parts.map(p => { const at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return at })
  let start = Infinity, end = 0, total = 0
  parts.forEach((p, k) => { p.forEach((q, i) => { const s = total + all[k][i]; if (!inBox(q, from) && !inBox(q, to)) { start = Math.min(start, s); end = Math.max(end, s) } }); total += all[k].at(-1) })
  if (!(end > start)) { start = 0; end = total || 1 }
  let gone = 0
  parts.forEach((p, k) => {
    const l = [], m = []
    p.forEach((q, i) => {
      const s = p[Math.max(0, i - 1)], e = p[Math.min(p.length - 1, i + 1)], len = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1, t = Math.max(0, Math.min(1, (gone + all[k][i] - start) / (end - start)))
      const h = (a + (b - a) * t) / 2, nx = -(e[1] - s[1]) / len * h, ny = (e[0] - s[0]) / len * h
      l.push(`${r(q[0] + nx)} ${r(q[1] + ny)}`); m.push(`${r(q[0] - nx)} ${r(q[1] - ny)}`)
    })
    gone += all[k].at(-1)
    out += `M${l.join('L')}L${m.reverse().join('L')}Z`
  })
  if (memo.size > 3000) memo.clear()
  memo.set(key, out)
  return out
}
