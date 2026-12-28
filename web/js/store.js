// 存东西的地方。装成 Mac 应用并获准后，每张图是“文稿/炫彩导图”里的一个文件；
// 否则先放在浏览器里（IndexedDB），连浏览器都不让存时就只放内存。
import { spare } from './keep.js'
export const DIR = '~/Documents/炫彩导图'
const size = n => 1 + (n.children || []).reduce((a, c) => a + size(c), 0)
const safe = s => (s || '未命名').replace(/[\/\\:*?"<>|\s]+/g, ' ').replace(/^\.+/, '').trim().slice(0, 60) || '未命名'

export class DiskStore {
  kind = 'disk'
  files = new Map() // id → 文件名
  cache = new Map() // 文件名 → {mtime, doc}
  queue = Promise.resolve()
  bad = [] // 读不了的文件
  seen = new Map() // id → 上次读到或存下时的 {m: 文件时间, u: 改动时间}，用来发现别的窗口也改过
  constructor(desktop) { this.fs = desktop.fs; this.shell = desktop.shell }
  async open() { await this.fs.mkdir(DIR, { recursive: true }); await this.list() }
  path(name) { return DIR + '/' + name }
  async list() {
    const out = [], seen = new Set(), bad = []
    // 复制出来的文件里编号相同：已经打开过的那个文件留着原来的编号，不然存的时候会写错文件
    const all = (await this.fs.readdir(DIR)).sort((a, b) => a.name.length - b.name.length), names = new Set(all.map(e => e.name))
    for (const e of all) {
      if (!e.isFile || e.name.startsWith('.') || !e.name.endsWith('.json')) continue
      try {
        const st = await this.fs.stat(this.path(e.name))
        let hit = this.cache.get(e.name)
        if (!hit || hit.mtime !== st.mtimeMs) {
          const doc = JSON.parse(await this.fs.readFile(this.path(e.name), 'utf8'))
          if (doc?.app !== 'xuancai-mindmap' || !doc.root) continue
          hit = { mtime: st.mtimeMs, doc }
          this.cache.set(e.name, hit)
        }
        let doc = hit.doc
        const own = this.files.get(doc.id)
        if (seen.has(doc.id) || own && own !== e.name && names.has(own)) doc = hit.doc = { ...doc, id: doc.id + '-' + e.name } // 在访达里复制出来的文件
        doc.title = e.name.slice(0, -5)
        seen.add(doc.id)
        this.files.set(doc.id, e.name)
        out.push(doc)
      } catch (err) { if (!/^ENOENT/.test(err?.message)) bad.push(e.name); console.warn('读不了', e.name, err) }
    }
    this.bad = bad
    return out.sort((a, b) => b.updated - a.updated)
  }
  async load(id) {
    const f = this.files.get(id)
    if (!f) return null
    const m = await this.#time(f), d = JSON.parse(await this.fs.readFile(this.path(f), 'utf8'))
    d.id = id; d.title = f.slice(0, -5)
    this.seen.set(id, { m, u: d.updated })
    return d
  }
  // 外面（同步、别的窗口、笔记软件里）改名或改内容时用
  idOf(name) { for (const [id, n] of this.files) if (n === name) return id }
  renamed(a, b) { const id = this.idOf(a); if (id) this.files.set(id, b); this.cache.delete(a); return id }
  async #time(f) { try { return (await this.fs.stat(this.path(f))).mtimeMs } catch { return 0 } }
  save(doc) { return this.queue = this.queue.catch(() => {}).then(() => this.#write(doc)) }
  async #write(doc) {
    const old = this.files.get(doc.id), base = safe(doc.title)
    // 上次读过以后，别的窗口又存过这张图：先把那一份留成旧版本，再存自己的
    const was = this.seen.get(doc.id)
    if (old && was) try {
      const m = await this.#time(old)
      if (m && m !== was.m) { const d = JSON.parse(await this.fs.readFile(this.path(old), 'utf8')); if (d.updated !== was.u && d.root) { await this.keep({ ...d, id: doc.id }, 'c'); this.onClash?.() } }
    } catch (e) { console.warn(e) }
    let name = base + '.json'
    if (name !== old) {
      for (let i = 2; await this.fs.exists(this.path(name)); i++) { name = `${base} ${i}.json`; if (name === old) break }
      if (old && name !== old && await this.fs.exists(this.path(old))) await this.fs.rename(this.path(old), this.path(name))
    }
    const tmp = this.path('.正在保存-' + doc.id.replace(/[^\w-]/g, '') + '.tmp')
    await this.fs.writeFile(tmp, JSON.stringify(doc), 'utf8')
    await this.fs.rename(tmp, this.path(name))
    this.files.set(doc.id, name)
    this.cache.delete(old); this.cache.delete(name)
    this.seen.set(doc.id, { m: await this.#time(name), u: doc.updated })
  }
  async remove(id) {
    const f = this.files.get(id)
    if (!f) return
    await this.shell.trashItem(this.path(f)); this.files.delete(id); this.cache.delete(f); this.seen.delete(id)
    try { if (await this.fs.exists(this.#past(id))) await this.shell.trashItem(this.#past(id)) } catch (e) { console.warn(e) }
  }
  /* 旧版本：放在同一个文件夹里看不见的“.旧版本”里，一张图一个文件夹 */
  #past(id) { return this.path('.旧版本/' + id.replace(/[^\w-]/g, '')) }
  async keep(d, why = 'a') {
    const dir = this.#past(d.id)
    await this.fs.mkdir(dir, { recursive: true })
    await this.fs.writeFile(`${dir}/${Date.now()}-${size(d.root)}-${why}.json`, JSON.stringify(d), 'utf8')
    for (const v of spare(await this.olds(d.id))) await this.fs.rm(v.key).catch(() => {})
  }
  async olds(id) {
    const dir = this.#past(id)
    if (!await this.fs.exists(dir)) return []
    return (await this.fs.readdir(dir)).map(e => [e.name, /^(\d+)-(\d+)-(\w)\.json$/.exec(e.name)]).filter(x => x[1]).map(([n, m]) => ({ key: dir + '/' + n, at: +m[1], n: +m[2], why: m[3] })).sort((a, b) => b.at - a.at)
  }
  async loadOld(id, key) { return JSON.parse(await this.fs.readFile(key, 'utf8')) }
  async settings() { try { return JSON.parse(await this.fs.readFile(this.path('.settings.json'), 'utf8')) } catch { return null } }
  async saveSettings(s) { await this.fs.writeFile(this.path('.settings.json'), JSON.stringify(s), 'utf8') }
  async folder() { const f = this.bad[0] || [...this.files.values()][0]; return f && this.shell.showItemInFolder(this.path(f)) }
  reveal(id) { const f = this.files.get(id); return f && this.shell.showItemInFolder(this.path(f)) }
}

export class BrowserStore {
  kind = 'browser'
  mem = new Map()
  async open() {
    try {
      this.db = await new Promise((ok, no) => {
        const r = indexedDB.open('xuancai-mindmap', 1)
        r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('kv') }
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error)
      })
    } catch { this.kind = 'memory' }
  }
  #do(store, mode, fn) {
    return new Promise((ok, no) => {
      const t = this.db.transaction(store, mode), r = fn(t.objectStore(store))
      t.oncomplete = () => ok(r?.result)
      t.onerror = t.onabort = () => no(t.error)
    })
  }
  async list() {
    const all = this.db ? await this.#do('docs', 'readonly', s => s.getAll()) : [...this.mem.values()]
    return all.sort((a, b) => b.updated - a.updated)
  }
  async load(id) { return this.db ? this.#do('docs', 'readonly', s => s.get(id)) : structuredClone(this.mem.get(id)) }
  async save(doc) { const d = structuredClone(doc); this.db ? await this.#do('docs', 'readwrite', s => s.put(d)) : this.mem.set(d.id, d) }
  async remove(id) { if (!this.db) return this.mem.delete(id); await this.#do('docs', 'readwrite', s => s.delete(id)); await this.#do('kv', 'readwrite', s => s.delete('old:' + id)) }
  async #past(id) { return this.db ? await this.#do('kv', 'readonly', s => s.get('old:' + id)) || [] : [] }
  async keep(d, why = 'a') {
    if (!this.db) return
    let list = [{ at: Date.now(), n: size(d.root), why, doc: structuredClone(d) }, ...await this.#past(d.id)]
    const out = new Set(spare(list)); list = list.filter(v => !out.has(v))
    await this.#do('kv', 'readwrite', s => s.put(list, 'old:' + d.id))
  }
  async olds(id) { return (await this.#past(id)).map(({ at, n, why }) => ({ key: at, at, n, why })) }
  async loadOld(id, key) { return (await this.#past(id)).find(v => v.at === key)?.doc }
  async settings() { return this.db ? this.#do('kv', 'readonly', s => s.get('settings')) : null }
  async saveSettings(v) { if (this.db) await this.#do('kv', 'readwrite', s => s.put(structuredClone(v), 'settings')) }
}
