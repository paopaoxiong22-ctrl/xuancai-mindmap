// 桌面版：把外壳给的能力接成页面认识的样子（window.claude.use）。
import { pickJson } from './ask.js'
const x = window.xcShell
const err = c => Object.assign(new Error(c), { code: c })
// 主进程的错误过桥后只剩文字，这里还原
const call = async (ch, ...a) => { const r = await x.call(ch, ...a); if (r.ok) return r.v; throw Object.assign(new Error(r.message), { code: r.code }) }
const fs = Object.fromEntries(['mkdir', 'readdir', 'stat', 'readFile', 'writeFile', 'rename', 'exists', 'rm'].map(k => [k, (...a) => call('fs', k, ...a)]))
const write = fs.writeFile
fs.writeFile = async (p, d, ...a) => write(p, d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d, ...a) // Blob 过不了桥
const clicks = []
const strip = list => list.map(m => m.submenu ? { ...m, submenu: strip(m.submenu) } : m.click ? { ...m, click: clicks.push(m.click) - 1 } : m)
x.on('menu', i => clicks[i]?.())
let n = 0
const live = new Map()
x.on('ai-text', ({ id, text }) => live.get(id)?.({ text }))
async function sample(prompt, { signal, onText } = {}) {
  const id = ++n
  if (signal?.aborted) throw err('cancelled')
  const stop = () => x.call('ai-stop', id)
  signal?.addEventListener('abort', stop)
  if (onText) live.set(id, onText)
  try { return await call('ai-ask', id, prompt) } finally { live.delete(id); signal?.removeEventListener('abort', stop) }
}
sample.json = async (p, o) => pickJson((await sample(p, o)).text)
const desktop = {
  fs, shell: { trashItem: p => call('trash', p), showItemInFolder: p => call('reveal', p) },
  permissions: { state: async () => 'granted', request: async () => {}, manage: async () => {} },
  ...(x.os === 'mac' && { Menu: { setApplicationMenu: async t => { clicks.length = 0; await call('menu', strip(t)) } } })
}
const ai = { has: () => call('ai-has'), set: k => call('ai-set', k), clear: () => call('ai-clear') }
window.__host = { os: x.os, ai }
window.claude = { use: async k => k === 'desktop' ? desktop : k === 'sample' ? await ai.has() ? sample : null : null }
x.on('flush', async () => { try { await window.__host.flush?.() } finally { x.call('flushed') } })
