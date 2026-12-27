// 文字大纲和导图互转：给 AI 输出、粘贴、Markdown 导入导出共用。
let n = 0
export const uid = () => 'n' + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 7)

const clean = s => s.replace(/^\[[ xX]\]\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/`([^`]+)`/g, '$1').trim()

// 支持 # 标题、- 列表、1. 编号，以及只靠缩进的普通文字
export function parseOutline(text) {
  const roots = [], stack = []
  let fence = false
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    if (/^\s*```/.test(raw)) { fence = !fence; continue }
    if (!raw.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(raw)) continue
    const quote = raw.match(/^\s*>\s?(.*)$/) // 引用行当成上一个节点的备注
    if (quote && stack.length) { const n = stack[stack.length - 1].node; n.note = n.note ? n.note + '\n' + quote[1] : quote[1]; continue }
    let key, body
    const head = raw.match(/^(#{1,6})\s+(.*)$/)
    if (head) { key = head[1].length; body = head[2] } else {
      const m = raw.match(/^([\s\u3000]*)(?:[-*+•·]\s+|\d{1,3}[.)、]\s*)?(.*)$/)
      key = 10 + m[1].replace(/\t/g, '  ').replace(/\u3000/g, '  ').length
      body = m[2]
    }
    const tick = /^(?:\[([ xX])\]\s+|([☐☑])\s*)/.exec(body)
    if (tick) body = body.slice(tick[0].length)
    body = clean(body)
    if (!body) continue
    const node = { text: body, children: [], ...(tick ? { todo: /[xX]/.test(tick[1] || '') || tick[2] === '☑' ? 1 : 0 } : {}) }
    while (stack.length && stack[stack.length - 1].key >= key) stack.pop()
    ;(stack.length ? stack[stack.length - 1].node.children : roots).push(node)
    stack.push({ key, node })
  }
  return roots
}
// 固定编号能让边生成边长的时候，已有节点不重画
export function toData(node, prefix, counter = { i: 0 }) {
  const id = prefix ? prefix + counter.i++ : uid()
  return { data: { text: node.text, uid: id, expand: true, ...(node.note ? { note: node.note } : {}), ...(node.todo >= 0 ? { todo: node.todo } : {}) }, children: node.children.map(c => toData(c, prefix, counter)) }
}
export const oneRoot = (roots, title) => roots.length === 1 ? roots[0] : { text: title || '中心主题', children: roots }

const flat = s => String(s ?? '').replace(/\s*\n\s*/g, ' ').trim()
export function toText(tree, md = false) {
  const out = []
  const walk = (n, d) => {
    const k = n.data.todo, t = (k === 0 || k === 1 ? md ? k ? '[x] ' : '[ ] ' : k ? '☑ ' : '☐ ' : '') + flat(n.data.text)
    if (md && d < 2) { if (out.length) out.push(''); out.push('#'.repeat(d + 1) + ' ' + t, '') } else out.push('  '.repeat(md ? d - 2 : d) + (md || d ? '- ' : '') + t)
    if (md && n.data.note) out.push('', ...String(n.data.note).split('\n').map(l => '  '.repeat(Math.max(0, d - 1)) + '> ' + l), '')
    ;(n.children || []).forEach(c => { if (d || !c.data.free) walk(c, d + 1) })
  }
  walk(tree, 0)
  // 独立主题另起一段
  ;(tree.children || []).forEach(c => { if (c.data.free) { out.push(''); walk(c, 0) } })
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}
export const count = t => 1 + (t.children || []).reduce((a, c) => a + count(c), 0)
