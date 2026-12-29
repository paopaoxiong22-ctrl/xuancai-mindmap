// Obsidian 插件里的页面这一头：把插件给的桥（frameElement.xcBridge）接成页面认识的样子。
import { ask, check, client, pickJson } from './ask.js'
const B = window.frameElement.xcBridge
const err = c => Object.assign(new Error(c), { code: c })
// 同一台电脑上几个笔记库共用一份 localStorage，草稿和设置各归各的
const real = window.localStorage, pre = 'xuancai:' + B.vault + ':'
const mine = () => { const out = []; for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k.startsWith(pre)) out.push(k.slice(pre.length)) } return out }
const box = { getItem: k => real.getItem(pre + k), setItem: (k, v) => real.setItem(pre + k, v), removeItem: k => real.removeItem(pre + k) }
Object.defineProperty(window, 'localStorage', { value: new Proxy(box, { ownKeys: mine, getOwnPropertyDescriptor: (_, k) => ({ value: real.getItem(pre + String(k)), enumerable: true, configurable: true, writable: true }) }) })

const make = key => client(key, { dangerouslyAllowBrowser: true }) // 用的是使用者自己填的密钥，只在自己的电脑上
const sample = async (prompt, o) => { const k = B.key.get(); if (!k) throw err('bad_key'); return ask(make(k), prompt, o) }
sample.json = async (p, o) => pickJson((await sample(p, o)).text)
const fs = { ...B.fs, writeFile: async (p, d, ...a) => B.fs.writeFile(p, typeof d === 'string' ? d : d instanceof Blob ? await d.arrayBuffer() : ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d, ...a) }
const desktop = { fs, shell: B.shell, permissions: { state: async () => 'granted', request: async () => {}, manage: async () => {} } }
window.__host = {
  os: B.os, obsidian: true, embed: B.embed, first: B.first, recover: B.recover, license: B.license,
  openNote: n => B.openNote(n), pickNote: f => B.pickNote(f),
  at: name => B.at(name), broken: why => B.broken(why),
  ai: { has: async () => !!B.key.get(), set: async k => { await check(make(k)); B.key.set(k) }, clear: async () => B.key.set('') }
}
window.claude = { use: async k => k === 'desktop' ? desktop : k === 'sample' ? B.key.get() ? sample : null : null }
B.ready(window.__host)
// 页面用不到的快捷键（换标签、命令面板这些）还给 Obsidian
addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || !(e.metaKey || e.ctrlKey) || ['Meta', 'Control', 'Shift', 'Alt'].includes(e.key)) return
  if ('acvxz'.includes(e.key.toLowerCase())) return
  if (B.keydown(e)) e.preventDefault()
})
addEventListener('mousedown', () => B.focus(), true)
