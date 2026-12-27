// 安卓版：图存在应用自己的空间里；导出、分享和密钥交给外壳（XuanCai）。
import { ask, check, client, pickJson } from './ask.js'
const A = window.XuanCai
const err = c => Object.assign(new Error(c), { code: c })
const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob) })
const TYPES = { png: 'image/png', pdf: 'application/pdf', svg: 'image/svg+xml', md: 'text/markdown', txt: 'text/plain', json: 'application/json' }
const downloads = {
  async save({ filename, data }) {
    const mime = TYPES[filename.split('.').pop()] || 'application/octet-stream', id = A.begin(filename, mime)
    if (!id) throw new Error('“下载”现在写不进去')
    // 大文件分段过桥
    const all = await b64(data instanceof Blob ? data : new Blob([data]))
    for (let i = 0; i < all.length; i += 1 << 20) if (!A.append(id, all.slice(i, i + (1 << 20)))) throw new Error('没写完，可能是空间不够')
    const name = A.finish(id); if (!name) throw new Error('没写完，可能是空间不够')
    return { id, name }
  }
}
const make = key => client(key, { dangerouslyAllowBrowser: true }) // 用的是使用者自己填的密钥，只在自己的手机上
const sample = async (prompt, o) => { const k = A.getKey(); if (!k) throw err('bad_key'); return ask(make(k), prompt, o) }
sample.json = async (p, o) => pickJson((await sample(p, o)).text)
window.__host = {
  os: 'android', share: f => A.share(f.id),
  ai: { has: async () => !!A.getKey(), set: async k => { await check(make(k)); if (!A.setKey(k)) throw err('no_store') }, clear: async () => { A.setKey('') } },
  // 返回键：先收起开着的东西，都没有了才退出
  back() { const o = ['#dlg[open]', '#pop', '#seek', '#look', '#lib', '#outline'].map(q => document.querySelector(q)).find(e => e && !e.hidden); if (document.body.classList.contains('showing')) { document.getElementById('s-end').click(); return true } if (!o) return false; if (o.id === 'dlg') o.close(); else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), o.hidden = true; return true }
}
window.claude = { use: async k => k === 'downloads' ? downloads : k === 'sample' ? A.getKey() ? sample : null : null }
