// 待办：节点前面的勾选框（data.todo：0 没做，1 做完），上级后面显示做完几条。
import { MindMap, MindMapNode } from '../vendor/mindmap-engine.js'
import { alpha, readable } from './color.js'

MindMap.extendNodeDataNoStylePropList(['todo'])
export const isTodo = d => d?.todo === 0 || d?.todo === 1
// 下级里有几条待办、做完几条；独立主题和标注不算进中心主题
export function tally(n) {
  let all = 0, done = 0
  const walk = k => k.children?.forEach(c => { if (c.data.free) return; if (isTodo(c.data)) { all++; done += c.data.todo } walk(c) })
  walk(n)
  return all ? [done, all] : null
}
const NS = 'http://www.w3.org/2000/svg'
const el = (t, a, up) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); up?.append(e); return e }

export function installTodo(mm, { onTick }) {
  // 单独一小块画布，位置由引擎来放
  const nest = (w, h) => { const s = mm.svg.nested().size(w, h); s.remove(); s.node.setAttribute('overflow', 'visible'); return s }
  const ink = n => { const c = n.getStyle('color'); return /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888' }
  mm.nodeInnerPrefixList.push({
    name: 'todo',
    createContent: n => {
      if (n.isGeneralization || !isTodo(n.nodeData.data)) return null
      const s = Math.round(Math.max(13, n.getStyle('fontSize') * 1.02)), on = n.nodeData.data.todo === 1, c = ink(n), g = nest(s + 6, s), w = Math.max(1.6, s * .11)
      g.node.setAttribute('class', 'mm-tick'); g.node.setAttribute('role', 'checkbox'); g.node.setAttribute('aria-checked', on)
      el('rect', { x: -6, y: -6, width: s + 12, height: s + 12, fill: 'transparent' }, g.node) // 好点中一些
      el('rect', { x: w / 2, y: w / 2, width: s - w, height: s - w, rx: s * .28, fill: on ? c : 'transparent', stroke: c, 'stroke-width': w }, g.node)
      if (on) el('path', { d: `M${s * .26} ${s * .53}L${s * .44} ${s * .71}L${s * .75} ${s * .31}`, fill: 'none', stroke: readable(c), 'stroke-width': w * 1.25, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g.node)
      const stop = e => e.stopPropagation()
      for (const t of ['mousedown', 'mouseup', 'dblclick', 'pointerdown']) g.node.addEventListener(t, stop)
      g.node.addEventListener('click', e => { e.stopPropagation(); onTick(n) })
      return { node: g, width: s + 6, height: s }
    }
  })
  mm.nodeInnerPostfixList.push({
    name: 'tally',
    createNodeData: ({ data }) => ['tally', data.data.free && data.data.cap ? '' : (tally(data) || []).join('/')],
    updateNodeData: (n, d) => (n._tally || '') !== d.tally,
    createContent: n => {
      const t = n.isGeneralization ? null : tally(n.nodeData)
      n._tally = t ? t.join('/') : ''
      if (!t) return null
      const [a, b] = t, fs = Math.max(11, Math.min(20, n.getStyle('fontSize') * .72)), c = ink(n), w = n._tally.length * fs * .6 + fs * 1.1, H = fs * 1.55, g = nest(w + 6, H), x = 6, full = a === b
      g.node.setAttribute('class', 'mm-tally')
      el('rect', { x, y: 0, width: w, height: H, rx: H / 2, fill: full ? c : alpha(c, .16) }, g.node)
      if (a && !full) el('rect', { x, y: 0, width: Math.max(H, w * a / b), height: H, rx: H / 2, fill: alpha(c, .22) }, g.node)
      const txt = el('text', { x: x + w / 2, y: H / 2, dy: '.35em', 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 600, 'font-family': 'system-ui,sans-serif', fill: full ? readable(c) : c }, g.node)
      txt.textContent = n._tally
      return { node: g, width: w + 6, height: H }
    }
  })
  // 在待办旁边加的同级，也是待办；下级都是待办的，再加下级也是待办
  for (const [name, like] of [['INSERT_NODE', n => isTodo(n.nodeData.data)], ['INSERT_CHILD_NODE', n => isTodo(n.nodeData.children?.filter(c => !c.data.free).at(-1)?.data)]]) {
    const list = mm.command.commands[name], run = list[0]
    list[0] = (open = true, nodes = [], data = null, kids = []) => {
      const on = [].concat(nodes || []), to = on.length ? on : mm.renderer.activeNodeList
      return run(open, nodes, to.length && to.every(like) ? { todo: 0, ...data } : data, kids)
    }
  }
}
// 做完的变淡（不加删除线：横线压在汉字上认不清）
const update = MindMapNode.prototype.update
MindMapNode.prototype.update = function (force) { const r = update.call(this, force); this.group?.node.classList.toggle('tdone', this.nodeData?.data?.todo === 1); return r }
