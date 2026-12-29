// 导图和 MD 文档互转。一份 MD 有三段：
//   开头的属性（xcmap 后面是这张图的编号，标签、别名这些由使用者自己加）
//   看得见的大纲：Obsidian 靠它认双链、反向链接和搜索，文字以这里为准
//   藏起来的数据：颜色、位置、图片这些，压缩后放在 xcmap 代码块里
const FENCE = /(?:^|\n)%%[^\n]*\n(?:(?!```)[^\n]*\n)*```xcmap[ \t]*\n([\s\S]*?)(?:\n```[ \t]*(?:\n%%[ \t]*)?|$)/
const HINT = '下面这段存着导图的颜色和位置，请不要改。上面的文字可以改。'
export const KEY = 'xcmap'
const uid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
const walk = (n, f, up = null) => { f(n, up); (n.children || []).forEach(c => walk(c, f, n)) }
export const count = n => { let k = 0; walk(n, () => k++); return k }

/* 一行文字 */
const enc = s => String(s ?? '').replace(/\r/g, '').trim().replace(/%%/g, '%\\%').replace(/[ \t]*\n[ \t]*/g, '<br>')
const dec = s => s.replace(/<br\s*\/?>/gi, '\n').replace(/%\\%/g, '%%').trim()
const lineOf = d => (d.todo === 0 ? '[ ] ' : d.todo === 1 ? '[x] ' : '') + (enc(d.text) || (d.image ? '（图片）' : '（空白）'))
const noteOf = d => d.note ? enc(d.note) : ''
const sums = d => (Array.isArray(d.generalization) ? d.generalization : d.generalization ? [d.generalization] : []).filter(g => g && typeof g === 'object')
const SUM = '小结：'

/* 导图 → 大纲 */
export function outline(root) {
  const out = []
  const go = (n, depth) => {
    const d = n.data, head = depth < 2, pad = head ? '' : '\t'.repeat(depth - 2)
    if (head && out.length) out.push('')
    out.push(head ? '#'.repeat(depth + 1) + ' ' + lineOf(d) : pad + '- ' + lineOf(d))
    const more = [...(noteOf(d) ? [noteOf(d)] : []), ...sums(d).map(g => SUM + enc(g.text))]
    for (const t of more) out.push((head ? '' : pad + '\t') + '> ' + t, ...(head ? [''] : []))
    if (head && out.at(-1) !== '') out.push('')
    ;(n.children || []).forEach(c => { if (depth || !c.data.free) go(c, depth + 1) })
  }
  go(root, 0)
  ;(root.children || []).forEach(c => { if (c.data.free) go(c, 0) }) // 独立主题各占一个一级标题
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/* 大纲 → 一棵只有文字的树。手改过的也尽量读：缩进、编号、普通段落都行 */
export function parse(text) {
  const tops = [], stack = []
  let code = false
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    if (/^\s*(```|~~~)/.test(raw)) { code = !code; continue }
    if (!raw.trim()) continue
    const last = stack.at(-1)?.t, q = /^\s*>\s?(.*)$/.exec(raw)
    if (q && last) { last.more.push(q[1].trim()); continue }
    const head = /^(#{1,6})\s+(.*)$/.exec(raw)
    let key, line
    if (head) { key = head[1].length; line = head[2] } else {
      const m = /^(\s*)(?:[-*+]\s+|\d{1,4}[.)]\s+)?(.*)$/.exec(raw)
      key = 10 + m[1].replace(/ {4}/g, '\t').replace(/ {2}/g, '\t').length; line = m[2]
    }
    line = line.trim(); if (!line) continue
    const t = { line, more: [], kids: [] }
    while (stack.length && stack.at(-1).key >= key) stack.pop()
    ;(stack.length ? stack.at(-1).t.kids : tops).push(t)
    stack.push({ key, t })
  }
  return tops
}
function put(d, t) {
  const m = /^\[([ xX])\]\s*(.*)$/.exec(t.line)
  if (m) d.todo = m[1] === ' ' ? 0 : 1; else delete d.todo
  const s = m ? m[2] : t.line
  if (!((s === '（图片）' && d.image || s === '（空白）') && !d.text)) d.text = dec(s)
}
function putMore(d, t) {
  const g = sums(d), said = t.more.filter(x => x.startsWith(SUM)), rest = t.more.filter(x => !x.startsWith(SUM))
  g.forEach((x, i) => { if (said[i] !== undefined && said[i] !== SUM + enc(x.text)) x.text = dec(said[i].slice(SUM.length)) })
  if (g.length < said.length) rest.push(...said.slice(g.length))
  const note = rest.join('<br>')
  if (note !== noteOf(d)) { if (note) d.note = dec(note); else delete d.note }
}
const fresh = t => { const d = { text: '', uid: uid(), expand: true }; put(d, t); putMore(d, t); return { data: d, children: t.kids.map(fresh) } }
// 没有数据可用时，只凭大纲重画一张
export function rebuild(tops, title) {
  if (!tops.length) return null
  if (tops.length === 1) return fresh(tops[0])
  const [a, ...rest] = tops, r = tops.every(t => !t.kids.length) ? { data: { text: title || '中心主题', uid: uid(), expand: true }, children: tops.map(fresh) } : fresh(a)
  if (r.data.text !== (title || '中心主题') || r.children.length !== tops.length) r.children.push(...rest.map(fresh))
  return r
}

/* 大纲在外面改过：把改动并进原来的图，没动到的节点保留全部样子。返回 { root, lost }，lost 是少掉的节点数 */
export function merge(root, tops) {
  root = structuredClone(root)
  const frees = root.children.filter(c => c.data.free), old = new Map(), now = new Map(), used = new Set(), before = count(root)
  const add = (m, k, v) => { const l = m.get(k); l ? l.push(v) : m.set(k, [v]) }
  walk(root, n => add(old, lineOf(n.data), n))
  const seen = t => { add(now, t.line, t); t.kids.forEach(seen) }
  tops.forEach(seen)
  const pair = (n, t) => {
    used.add(n)
    if (lineOf(n.data) !== t.line) put(n.data, t)
    putMore(n.data, t)
    n.children = kids(n === root ? n.children.filter(c => !c.data.free) : n.children || [], t.kids)
  }
  const take = t => { // 别处搬来的认原来那个，认不到就是新的
    const n = (old.get(t.line) || []).find(x => !used.has(x) && x !== root)
    if (!n) { const d = { text: '', uid: uid(), expand: true }; put(d, t); const made = { data: d, children: [] }; putMore(d, t); made.children = kids([], t.kids); return made }
    delete n.data.free; delete n.data.cap; delete n.data.shift
    pair(n, t); return n
  }
  function kids(a, b) {
    a = a.filter(n => !used.has(n))
    // 先对上一字不差的（最长公共部分），中间空着的再按次序对
    const w = b.length + 1, L = new Uint32Array((a.length + 1) * w), eq = (i, j) => lineOf(a[i].data) === b[j].line
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i * w + j] = eq(i, j) ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1])
    const to = new Array(b.length)
    const gap = (i0, i1, j0, j1) => {
      const x = a.slice(i0, i1).filter(n => !now.has(lineOf(n.data))), y = []
      for (let j = j0; j < j1; j++) if (!old.has(b[j].line)) y.push(j)
      for (let k = 0; k < Math.min(x.length, y.length); k++) to[y[k]] = x[k]
    }
    let i = 0, j = 0, gi = 0, gj = 0
    while (i < a.length && j < b.length) {
      if (eq(i, j)) { gap(gi, i, gj, j); to[j] = a[i]; gi = ++i; gj = ++j } else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++; else j++
    }
    gap(gi, a.length, gj, b.length)
    to.forEach(n => n && used.add(n))
    return b.map((t, k) => { const n = to[k]; if (!n) return take(t); pair(n, t); return n })
  }
  if (!tops.length) return { root, lost: 0 }
  // 第一个一级标题是中心，后面的是独立主题
  const [first, ...rest] = tops, tail = []
  const w = new Map(rest.map(t => [t, null])), left = [...frees]
  for (const t of rest) { const k = left.findIndex(n => lineOf(n.data) === t.line); if (k >= 0) w.set(t, left.splice(k, 1)[0]) }
  for (const t of rest) if (!w.get(t) && !old.has(t.line)) { const k = left.findIndex(n => !now.has(lineOf(n.data))); if (k >= 0) w.set(t, left.splice(k, 1)[0]) }
  for (const n of w.values()) if (n) used.add(n)
  pair(root, first)
  for (const t of rest) { const n = w.get(t); if (n) { pair(n, t); tail.push(n) } else root.children.push(take(t)) }
  root.children.push(...tail)
  const ids = new Set(); walk(root, n => ids.add(n.data.uid))
  let kept = 0; const had = new Set(); used.forEach(n => had.add(n)); walk(root, n => { if (had.has(n)) kept++ })
  return { root, lost: before - kept }
}

/* 压缩 */
const pipe = async (bytes, s) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(s)).arrayBuffer())
async function pack(s) {
  const b = await pipe(new TextEncoder().encode(s), new CompressionStream('gzip'))
  let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(t).replace(/.{160}(?=.)/g, '$&\n')
}
async function unpack(s) {
  const t = atob(s.replace(/\s+/g, '')), b = new Uint8Array(t.length)
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i)
  return new TextDecoder().decode(await pipe(b, new DecompressionStream('gzip')))
}

/* 拆开一份 MD */
export function split(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const f = /^---\n([\s\S]*?)\n?---[ \t]*(?:\n|$)/.exec(text), front = f ? f[1] : null
  let body = f ? text.slice(f[0].length) : text
  const m = FENCE.exec(body), data = m ? m[1] : null, after = m ? body.slice(m.index + m[0].length) : ''
  if (m) body = body.slice(0, m.index) + (after.trim() ? '\n' + after : '')
  const id = front && /^xcmap:[ \t]*["']?([\w-]+)["']?[ \t]*$/m.exec(front)?.[1]
  return { front, body: body.trim(), data, id }
}
export const isMapText = t => { const s = split(t); return !!(s.id || s.data) }

// 写：was 是文件现在的内容，里面使用者自己加的属性要留着
export async function encode(doc, was = '') {
  const s = was && was[0] !== '{' ? split(was) : {}, mine = (s.front || '').split('\n').filter(l => l.trim() && !/^xcmap:/.test(l))
  return `---\n${KEY}: ${doc.id}\n${mine.length ? mine.join('\n') + '\n' : ''}---\n\n${outline(doc.root)}\n\n%%\n${HINT}\n\`\`\`xcmap\n${await pack(JSON.stringify(doc))}\n\`\`\`\n%%\n`
}
// 读：how 是 same（原样）、edited（大纲在外面改过）、broken（数据坏了，按文字重画）
// spare 在数据坏了时给出最近的旧版本，借它的样子
export async function decode(text, { title, at = Date.now(), spare } = {}) {
  if (/^\s*\{/.test(text)) { const doc = JSON.parse(text); return { doc, how: 'same' } }
  const s = split(text), tops = parse(s.body)
  let doc = null
  if (s.data) try { const d = JSON.parse(await unpack(s.data)); if (d?.app === 'xuancai-mindmap' && d.root?.data) doc = d } catch { }
  if (doc) {
    if (s.id && s.id !== doc.id) doc.id = s.id
    const flat = t => t.replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim()
    if (!tops.length || flat(outline(doc.root)) === flat(s.body)) return { doc, how: 'same' }
    const { root, lost } = merge(doc.root, tops)
    return { doc: { ...doc, root, updated: Math.max(at, doc.updated + 1) }, how: 'edited', lost, before: doc }
  }
  const old = await spare?.(s.id).catch(() => null)
  if (old?.root?.data) return { doc: { ...old, id: s.id || old.id, root: tops.length ? merge(old.root, tops).root : old.root, updated: at }, how: 'broken', styled: true }
  const root = rebuild(tops, title)
  if (!root) throw new Error('这个文件里没有能读的导图')
  return { doc: { app: 'xuancai-mindmap', v: 1, id: s.id || uid(), created: at, updated: at, view: null, title, look: { theme: 'jelly' }, layout: 'mindMap', root }, how: 'broken' }
}

// 软件里还没存的改动，和文件在外面的改动合起来。base 是软件上次读到的样子
export function join(ours, base, theirs) {
  const B = new Map(), O = new Map(), out = structuredClone(ours)
  walk(base.root, n => B.set(n.data.uid, n)); walk(out.root, n => O.set(n.data.uid, n))
  let hit = 0
  walk(theirs.root, (n, up) => {
    const id = n.data.uid, b = B.get(id), o = O.get(id)
    if (o && b) for (const k of ['text', 'note', 'todo']) if (n.data[k] !== b.data[k] && o.data[k] === b.data[k]) { if (n.data[k] === undefined) delete o.data[k]; else o.data[k] = n.data[k]; hit++ }
    if (!o && !b && up && O.has(up.data.uid)) { const c = { data: { ...n.data }, children: [] }; (O.get(up.data.uid).children ||= []).push(c); O.set(id, c); hit++ }
  })
  return hit ? out : null
}
