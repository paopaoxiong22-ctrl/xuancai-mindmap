// 炫彩导图的 Obsidian 插件：每张导图是笔记库里的一份 MD 文档（格式见 md.js），点开就是整个软件。
// 1.0 版存的 .xcmap 文件也照样能打开。
// 软件本身装在一个页面框里（和 Obsidian 的样式互不影响），这里负责文件、标签页、密钥和命令。
import { FileView, FuzzySuggestModal, MarkdownView, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, TFolder, WorkspaceLeaf, addIcon, normalizePath } from 'obsidian'
import { parseOutline, toData, oneRoot, uid } from '../web/js/outline-text.js'
import { KEY as MARK, encode, decode, split, join, count } from './md.js'
import PAGE from 'xc:page'
import LICENSE from 'xc:license'

const VIEW = 'xuancai-mindmap', OLD = 'xcmap', KEPT = '转换前的原文件', DOCS = '~/Documents/炫彩导图/', DOWN = '~/Downloads/', KEY = 'xuancai-claude-key'
const ICON = '<g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M50 50Q68 18 88 20"/><path d="M50 50Q74 50 92 53"/><path d="M50 50Q68 84 85 84"/><path d="M50 50Q32 84 15 80"/><path d="M50 50Q26 47 8 47"/><path d="M50 50Q34 16 18 16"/></g><circle cx="50" cy="50" r="15" fill="currentColor"/>'
const missing = () => Object.assign(new Error('ENOENT 找不到这个文件'), { code: 'ENOENT' })

// 软件认的是“一个文件夹里的 名字.json”。这里把笔记库里各处的导图都摆成那个样子，读写时在 MD 和 JSON 之间换
class Files {
  paths = new Map() // 软件里的名字 → 笔记库里的路径
  tmp = new Map()
  born = new Set() // 刚写好、Obsidian 还没来得及认出来的 MD 导图
  seen = new Map() // 路径 → { text: 文件里最后的样子, doc: 软件上次读到的样子 }
  told = new Set()
  constructor(plugin) {
    this.plugin = plugin; this.vault = plugin.app.vault
    const bind = k => this[k].bind(this)
    this.fs = Object.fromEntries(['mkdir', 'readdir', 'stat', 'readFile', 'writeFile', 'rename', 'exists', 'rm'].map(k => [k, bind(k)]))
    this.shell = { trashItem: bind('trash'), showItemInFolder: p => this.plugin.app.showInFolder?.(this.real(p)) }
  }
  get home() { return this.plugin.home }
  // 这个文件是不是导图：.xcmap，或者开头属性里有 xcmap 的 MD
  is(f) {
    if (!(f instanceof TFile)) return false
    if (f.extension === OLD) return true
    if (f.extension !== 'md') return false
    const c = this.plugin.app.metadataCache.getFileCache(f)
    return c?.frontmatter?.[MARK] !== undefined || this.born.has(f.path)
  }
  all() { return this.vault.getFiles().filter(f => this.is(f)) }
  name(file) {
    for (const [n, p] of this.paths) if (p === file.path) return n
    const dir = file.parent?.path || '', tries = [file.basename, `${file.basename} (${file.parent?.name || '笔记库'})`]
    let n = (dir === this.home ? tries : tries).find(t => !this.paths.has(t + '.json'))
    for (let i = 2; !n; i++) if (!this.paths.has(`${tries[1]} ${i}.json`)) n = `${tries[1]} ${i}`
    this.paths.set(n + '.json', file.path)
    return n + '.json'
  }
  renamed(file, old) {
    for (const [n, p] of this.paths) if (p === old) {
      const want = file.basename + '.json'
      if (n === want || file.path.replace(/.*\//, '') === old.replace(/.*\//, '')) { this.paths.set(n, file.path); return null }
      this.paths.delete(n)
      return [n, this.name(file)]
    }
  }
  gone(path) { for (const [n, p] of this.paths) if (p === path) { this.paths.delete(n); return n } }
  isMap(p) { const n = p.slice(DOCS.length); return p.startsWith(DOCS) && !n.includes('/') && !n.startsWith('.') }
  real(p) {
    if (p + '/' === DOCS) return this.home
    if (p.startsWith(DOWN)) return normalizePath(`${this.home}/导出/${p.slice(DOWN.length)}`)
    if (!p.startsWith(DOCS)) throw new Error('不能打开这个位置')
    const n = p.slice(DOCS.length)
    return this.isMap(p) ? this.paths.get(n) || normalizePath(`${this.home}/${n.replace(/\.json$/, '')}.md`) : `${this.home}/${n}`
  }
  file(p) { return this.isMap(p) || p.startsWith(DOWN) ? this.vault.getFileByPath(this.real(p)) : null }
  async mkdir(p) { const d = this.real(p); if (!await this.vault.adapter.exists(d)) await this.vault.adapter.mkdir(d) }
  async readdir(p) {
    if (p + '/' === DOCS) {
      const all = this.all().filter(f => f.parent?.name !== KEPT || [...this.paths.values()].includes(f.path)).sort((a, b) => (b.parent?.path === this.home) - (a.parent?.path === this.home) || a.path.length - b.path.length || (a.path < b.path ? -1 : 1))
      const live = new Set(all.map(f => f.path))
      for (const [n, at] of this.paths) if (!live.has(at)) this.paths.delete(n)
      return all.map(f => ({ name: this.name(f), isFile: true }))
    }
    const l = await this.vault.adapter.list(this.real(p)), last = s => s.slice(s.lastIndexOf('/') + 1)
    return [...l.files.map(f => ({ name: last(f), isFile: true })), ...l.folders.map(f => ({ name: last(f), isFile: false }))]
  }
  async stat(p) { const s = await this.vault.adapter.stat(this.real(p)); if (!s) throw missing(); return { mtimeMs: s.mtime } }
  async readFile(p) { const f = this.file(p); if (f) return this.load(f); if (this.isMap(p) || !await this.vault.adapter.exists(this.real(p))) throw missing(); return this.vault.adapter.read(this.real(p)) }
  // 读一张图，换成软件认的 JSON。大纲在外面改过的，改动并进来；数据坏了的，按文字重画
  async load(f) {
    const text = await this.vault.read(f)
    let r
    try { r = await decode(text, { title: f.basename, at: f.stat.mtime, spare: id => this.newest(id) }) } catch (e) { if (f.extension === OLD || !text.trim()) throw e; throw new Error('这个文件里没有能读的导图') }
    if (r.how === 'edited' && r.lost) await this.keep(r.before, f.stat.mtime) // 外面删掉的节点，历史版本里还能找到
    if (r.how === 'broken') await this.damaged(f, text, r)
    this.seen.set(f.path, { text, doc: r.doc })
    return JSON.stringify(r.doc)
  }
  past(id) { return `${this.home}/.旧版本/${String(id).replace(/[^\w-]/g, '')}` }
  async keep(doc, at) {
    const d = this.past(doc.id), p = `${d}/${Math.floor(at)}-${count(doc.root)}-c.json`, a = this.vault.adapter
    try { if (!await a.exists(p)) { if (!await a.exists(d)) await a.mkdir(d); await a.write(p, JSON.stringify(doc)) } } catch (e) { console.warn(e) }
  }
  async newest(id) {
    const d = this.past(id), a = this.vault.adapter
    if (!id || !await a.exists(d)) return null
    const l = (await a.list(d)).files.filter(x => /\/\d+-\d+-\w\.json$/.test(x)).sort((x, y) => +/(\d+)-\d+-\w\.json$/.exec(y)[1] - +/(\d+)-\d+-\w\.json$/.exec(x)[1])
    for (const p of l) try { return JSON.parse(await a.read(p)) } catch { }
    return null
  }
  // 数据坏了：先把坏的原样留一份，再告诉使用者
  async damaged(f, text, r) {
    const k = f.path + f.stat.mtime
    if (this.told.has(k)) return
    this.told.add(k)
    const a = this.vault.adapter, d = this.past(r.doc.id)
    try { if (!await a.exists(d)) await a.mkdir(d); await a.write(`${d}/坏掉的原样-${Math.floor(f.stat.mtime)}.txt`, text) } catch (e) { console.warn(e) }
    new Notice(`“${f.basename}”里的导图数据被改坏了。文字都在，已经按文字重新画好，${r.styled ? '颜色和位置用的是最近的历史版本' : '颜色和位置恢复成默认的'}。`, 12000)
  }
  // 写一张图。文件在外面也改过的话，先把两边合起来
  async save(at, f, json) {
    let doc = JSON.parse(json), was = ''
    if (f) {
      was = await this.vault.read(f)
      const s = this.seen.get(at)
      if (s && was !== s.text) try {
        const r = await decode(was, { title: f.basename, at: f.stat.mtime }), j = r.how !== 'broken' && r.doc.id === doc.id && join(doc, s.doc, r.doc)
        if (j) { doc = { ...j, updated: Date.now() + 1 }; s.stale = true }
      } catch (e) { console.warn(e) }
    }
    const text = at.endsWith('.md') ? await encode(doc, was) : JSON.stringify(doc), old = this.seen.get(at)
    this.seen.set(at, { text, doc: old?.stale ? old.doc : doc, stale: old?.stale }) // 合过的，等软件重新读一次才算它看到了
    this.born.add(at)
    return f ? this.vault.modify(f, text) : this.vault.create(at, text)
  }
  async folder(path) { const d = path.slice(0, path.lastIndexOf('/')); if (path.includes('/') && !await this.vault.adapter.exists(d)) await this.vault.createFolder(d).catch(() => {}) }
  async put(p, data) {
    const at = this.real(p), f = this.vault.getFileByPath(at)
    await this.folder(at)
    if (this.isMap(p)) return this.save(at, f, data)
    if (typeof data === 'string') return f ? this.vault.modify(f, data) : this.vault.create(at, data)
    return f ? this.vault.modifyBinary(f, data) : this.vault.createBinary(at, data)
  }
  async writeFile(p, data) {
    if (p.endsWith('.tmp')) { this.tmp.set(p, data); return } // 先攒着，等改名那一步一次写进去
    if (this.isMap(p) || p.startsWith(DOWN)) { await this.put(p, data); return }
    await this.vault.adapter.write(this.real(p), data)
    if (p === DOCS + '.settings.json') this.plugin.shared(data)
  }
  async rename(a, b) {
    if (this.tmp.has(a)) { const d = this.tmp.get(a); this.tmp.delete(a); await this.put(b, d); return }
    const f = this.file(a); if (!f) throw missing()
    const dir = f.parent?.path, to = normalizePath(`${dir && dir !== '/' ? dir + '/' : ''}${b.slice(DOCS.length).replace(/\.json$/, '')}.${f.extension}`)
    this.moved(f.path, to)
    this.paths.delete(a.slice(DOCS.length)); this.paths.set(b.slice(DOCS.length), to)
    await this.plugin.app.fileManager.renameFile(f, to) // 笔记里指向它的链接会一起改
  }
  moved(a, b) { const s = this.seen.get(a); if (s) { this.seen.delete(a); this.seen.set(b, s) } if (this.born.delete(a)) this.born.add(b) }
  async exists(p) { return this.file(p) ? true : this.vault.adapter.exists(this.real(p)) }
  async rm(p) { await this.vault.adapter.remove(this.real(p)) }
  async trash(p) {
    const f = this.file(p)
    if (f) { await this.plugin.app.fileManager.trashFile(f); return }
    const at = this.real(p); if (!await this.vault.adapter.trashSystem(at)) await this.vault.adapter.trashLocal(at)
  }
}

// 放软件的框。file 是要打开的导图；embed 为真时只看不改
class Frame {
  host = null
  constructor(plugin, el, file, { embed = false, at, focus } = {}) {
    this.plugin = plugin; this.el = el; this.file = file; this.embed = embed; this.onAt = at; this.onFocus = focus
    plugin.frames.add(this)
    this.build()
  }
  build() {
    const p = this.plugin
    this.el.empty(); this.host = null
    const f = this.frame = this.el.createEl('iframe', { cls: 'xuancai-frame', attr: { allow: 'fullscreen; clipboard-read; clipboard-write', title: '炫彩导图', ...(this.embed && { tabindex: '-1' }) } })
    f.xcBridge = {
      os: Platform.isMacOS ? 'mac' : 'win', vault: p.app.appId || p.app.vault.getName(), embed: this.embed, license: LICENSE,
      fs: p.files.fs, shell: p.files.shell, key: p.key,
      first: () => this.file && p.files.name(this.file), recover: () => { const yes = !this.embed && !p.recovered; if (yes) p.recovered = true; return yes },
      ready: h => { this.host = h }, broken: why => this.bad(why),
      at: name => { const t = p.app.vault.getFileByPath(p.files.paths.get(name) || p.files.real(DOCS + name)); if (t && t !== this.file) { this.file = t; this.onAt?.(t) } },
      keydown: e => { const k = new KeyboardEvent('keydown', { key: e.key, code: e.code, keyCode: e.keyCode, which: e.which, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey, bubbles: true, cancelable: true }); return !f.ownerDocument.body.dispatchEvent(k) },
      focus: () => this.onFocus?.(),
      // 节点里的双链
      openNote: name => p.app.workspace.openLinkText(name, this.file?.path || '', 'tab'),
      pickNote: done => new PickNote(p.app, this.file, f => done(`[[${p.app.metadataCache.fileToLinktext(f, this.file?.path || '', true)}]]`)).open()
    }
    f.srcdoc = p.page
  }
  bad(why) { this.el.empty(); this.host = null; this.el.createDiv({ cls: 'xuancai-bad', text: why }) }
  async open(file) { if (this.file === file && this.host) return; this.file = file; if (this.host?.open) await this.host.open(this.plugin.files.name(file)); else this.build() }
  async flush() { if (this.embed || this.file && !this.plugin.app.vault.getFileByPath(this.file.path)) return; try { await this.host?.flush?.() } catch (e) { console.error(e) } }
  close() { this.plugin.frames.delete(this); this.el.empty(); this.host = null }
}

class MapView extends FileView {
  allowNoFile = false
  navigation = true
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin }
  getViewType() { return VIEW }
  getIcon() { return VIEW }
  getDisplayText() { return this.file?.basename || '炫彩导图' }
  canAcceptExtension(e) { return e === OLD || e === 'md' }
  async onOpen() { await super.onOpen(); this.contentEl.addClass('xuancai-view') }
  async onLoadFile(file) {
    await super.onLoadFile(file)
    if (this.box) return this.box.open(file)
    this.box = new Frame(this.plugin, this.contentEl, file, {
      at: f => { if (this.file !== f) this.leaf.openFile(f, { active: false }) },
      focus: () => { if (this.app.workspace.activeLeaf !== this.leaf) this.app.workspace.setActiveLeaf(this.leaf, { focus: false }) }
    })
  }
  async onUnloadFile(file) { await this.box?.flush(); await super.onUnloadFile(file) }
  async onClose() { await this.box?.flush(); this.box?.close(); this.box = null; await super.onClose() }
  onPaneMenu(menu, from) {
    super.onPaneMenu(menu, from)
    if (this.file?.extension === 'md') menu.addItem(i => i.setTitle('当成文字打开').setIcon('file-text').onClick(() => this.plugin.asText(this.leaf)))
    else if (this.file) menu.addItem(i => i.setTitle('换成 MD 文档').setIcon('file-text').onClick(() => this.plugin.convert([this.file])))
  }
}

class PickMap extends FuzzySuggestModal {
  constructor(plugin, done) { super(plugin.app); this.plugin = plugin; this.done = done; this.setPlaceholder('选一张导图') }
  getItems() { return this.plugin.files.all().filter(f => f.parent?.name !== KEPT).sort((a, b) => b.stat.mtime - a.stat.mtime) }
  getItemText(f) { return f.path.slice(0, -f.extension.length - 1) }
  onChooseItem(f) { this.done(f) }
}

class PickNote extends FuzzySuggestModal {
  constructor(app, skip, done) { super(app); this.skip = skip; this.done = done; this.setPlaceholder('选一篇笔记，连到这个节点') }
  getItems() { return this.app.vault.getMarkdownFiles().filter(f => f !== this.skip).sort((a, b) => b.stat.mtime - a.stat.mtime) }
  getItemText(f) { return f.path.slice(0, -3) }
  onChooseItem(f) { this.done(f) }
}

export default class XuanCai extends Plugin {
  frames = new Set()
  recovered = false
  async onload() {
    this.settings = { home: '炫彩导图', ...await this.loadData() }
    this.files = new Files(this)
    // 软件里的快捷键是照着 Mac 写的，别的系统换个说法
    this.page = Platform.isMacOS ? PAGE : [[/⇧⌘/g, 'Ctrl+Shift+'], [/⌘ 点/g, 'Ctrl 点'], [/⌘/g, 'Ctrl+'], [/⇧ ?拖动/g, 'Shift 拖动'], [/⇧/g, 'Shift+'], [/按住 ⌥/g, '按住 Alt'], [/⌥/g, 'Alt+'], [/⌫/g, 'Delete'], [/双指滑动移动画布/g, '拖空白处移动画布'], [/双指捏合放大缩小/g, '按住 Ctrl 转滚轮放大缩小'], [/访达/g, '文件夹']].reduce((s, [a, b]) => s.replace(a, b), PAGE)
    // 密钥：新版 Obsidian 有专门放密钥的地方；都只存在这台电脑，不进笔记库，不会被同步
    const safe = this.app.secretStorage
    this.key = {
      get: () => (safe ? safe.getSecret(KEY) : this.app.loadLocalStorage(KEY)) || '',
      set: v => { safe ? safe.setSecret(KEY, v) : this.app.saveLocalStorage(KEY, v || null) }
    }
    addIcon(VIEW, ICON)
    this.registerView(VIEW, leaf => new MapView(leaf, this))
    this.registerExtensions([OLD], VIEW)
    this.takeOver()
    this.addSettingTab(new Tab(this.app, this))
    this.addRibbonIcon(VIEW, '炫彩导图：新建导图', () => this.create())
    this.addCommand({ id: 'new', name: '新建导图', callback: () => this.create() })
    this.addCommand({ id: 'open', name: '打开一张导图', callback: () => new PickMap(this, f => this.show(f)).open() })
    this.addCommand({ id: 'from-note', name: '把当前笔记变成导图', checkCallback: test => { const f = this.app.workspace.getActiveFile(); if (f?.extension !== 'md' || this.files.is(f)) return false; if (!test) this.fromNote(f); return true } })
    this.addCommand({ id: 'insert', name: '在笔记里放一张导图', editorCallback: (ed, ctx) => new PickMap(this, f => ed.replaceSelection('!' + this.app.fileManager.generateMarkdownLink(f, ctx.file?.path || '').replace(/^!/, '') + '\n')).open() })
    this.registerEvent(this.app.workspace.on('file-menu', (menu, f) => {
      if (f instanceof TFolder) menu.addItem(i => i.setTitle('新建炫彩导图').setIcon(VIEW).onClick(() => this.create({ dir: f.path })))
      if (!(f instanceof TFile)) return
      if (f.extension === OLD) menu.addItem(i => i.setTitle('换成 MD 文档').setIcon(VIEW).onClick(() => this.convert([f])))
      else if (this.files.is(f)) { if (this.app.workspace.getActiveViewOfType(MarkdownView)?.file === f) menu.addItem(i => i.setTitle('用导图打开').setIcon(VIEW).onClick(() => this.asMap(f))) }
      else if (f.extension === 'md') menu.addItem(i => i.setTitle('变成炫彩导图').setIcon(VIEW).onClick(() => this.fromNote(f)))
    }))
    this.registerEvent(this.app.vault.on('rename', (f, old) => {
      if (!(f instanceof TFile)) return
      this.files.moved(old, f.path)
      const r = this.files.renamed(f, old); if (r) for (const x of this.frames) x.host?.renamed?.(...r)
    }))
    this.registerEvent(this.app.vault.on('modify', f => { if (f instanceof TFile) for (const x of this.frames) if (x.file === f) x.host?.outside?.(this.files.name(f)) }))
    this.registerEvent(this.app.vault.on('delete', f => { if (f instanceof TFile) { this.files.born.delete(f.path); this.files.seen.delete(f.path); const n = this.files.gone(f.path); for (const x of this.frames) if (n) x.host?.gone?.(n, x.file === f) } }))
    this.registerEvent(this.app.metadataCache.on('changed', f => this.files.born.delete(f.path)))
    this.registerEvent(this.app.workspace.on('quit', tasks => { for (const x of this.frames) tasks.addPromise(x.flush()) }))
    // 笔记里写 ![[导图]] 就把图显示出来：MD 导图借用笔记的嵌入，是导图才换成我们的
    const by = this.app.embedRegistry?.embedByExtension, note = by?.md
    if (note) {
      const mine = (ctx, file, sub) => this.files.is(file) && !sub ? new Embed(this, ctx.containerEl, file) : note(ctx, file, sub)
      by.md = mine
      this.register(() => { if (by.md === mine) by.md = note })
    }
    this.addCommand({ id: 'convert', name: '把旧的导图（xcmap）都换成 MD 文档', callback: () => this.convert() })
    this.addCommand({ id: 'as-text', name: '当成文字打开这张导图', checkCallback: test => { const v = this.app.workspace.getActiveViewOfType(MapView); if (v?.file?.extension !== 'md') return false; if (!test) this.asText(v.leaf); return true } })
    this.addCommand({ id: 'as-map', name: '用导图打开这份文档', checkCallback: test => { const v = this.app.workspace.getActiveViewOfType(MarkdownView); if (!this.files.is(v?.file)) return false; if (!test) this.asMap(v.file); return true } })
    const reg = this.app.embedRegistry
    if (reg?.registerExtension && !reg.isExtensionRegistered?.(OLD)) {
      const plugin = this
      reg.registerExtension(OLD, (ctx, file) => new Embed(plugin, ctx.containerEl, file))
      this.register(() => reg.unregisterExtension?.(OLD))
    }
  }
  // Obsidian 要用笔记的样子打开一份 MD 时，如果它是导图，就换成导图的样子；点了“当成文字打开”的除外
  takeOver() {
    const plugin = this, P = WorkspaceLeaf.prototype, was = P.setViewState
    const mine = function (s, ...a) {
      if (s?.type === 'markdown' && s.state?.file) {
        const f = plugin.app.vault.getFileByPath(s.state.file)
        if (plugin.text.get(this) === f?.path && f) return was.call(this, s, ...a)
        plugin.text.delete(this)
        if (plugin.files.is(f)) s = { ...s, type: VIEW, state: { file: s.state.file } }
      }
      return was.call(this, s, ...a)
    }
    P.setViewState = mine
    this.register(() => { if (P.setViewState === mine) P.setViewState = was })
  }
  text = new WeakMap() // 标签页 → 当成文字打开的文件
  async asText(leaf) {
    const f = leaf.view?.file; if (!f) return
    this.text.set(leaf, f.path)
    await leaf.setViewState({ type: 'markdown', state: { file: f.path, mode: 'source', source: false }, active: true })
  }
  async asMap(f) {
    const leaf = this.app.workspace.getLeaf(false)
    this.text.delete(leaf)
    if (leaf.view?.save) await leaf.view.save()
    await leaf.setViewState({ type: VIEW, state: { file: f.path }, active: true })
  }
  // 旧的 .xcmap 换成 MD：原文件先留一份，再原地换，这样笔记里指向它的链接和嵌入也跟着变
  async convert(list) {
    const all = (list || this.files.all()).filter(f => f.extension === OLD && f.parent?.name !== KEPT)
    if (!all.length) return new Notice('没有要换的导图，现在都是 MD 文档。')
    let n = 0; const bad = []
    for (const f of all) try {
      for (const x of this.frames) if (x.file === f) await x.flush()
      const text = await this.app.vault.read(f), { doc } = await decode(text)
      if (doc?.app !== 'xuancai-mindmap' || !doc.root?.data) throw new Error('里面不是导图')
      const dir = normalizePath(`${this.home}/${KEPT}`); if (!await this.app.vault.adapter.exists(dir)) await this.app.vault.createFolder(dir)
      let kept = `${dir}/${f.name}`; for (let i = 2; this.app.vault.getAbstractFileByPath(kept); i++) kept = `${dir}/${f.basename} ${i}.${OLD}`
      const copy = await this.app.vault.create(kept, text)
      if (await this.app.vault.read(copy) !== text) throw new Error('原文件没留成')
      const md = await encode(doc), back = await decode(md)
      if (back.how !== 'same' || JSON.stringify(back.doc) !== JSON.stringify(doc)) throw new Error('换完对不上')
      const base = f.path.slice(0, -OLD.length - 1); let to = base + '.md'
      for (let i = 1; this.app.vault.getAbstractFileByPath(to); i++) to = `${base} 导图${i > 1 ? ' ' + i : ''}.md`
      this.files.born.add(to); this.files.seen.set(f.path, { text: md, doc })
      const from = f.path
      await this.app.fileManager.renameFile(f, to)
      try { await this.app.vault.modify(f, md) } catch (e) { await this.app.fileManager.renameFile(f, from); throw e }
      n++
    } catch (e) { console.error(e); bad.push(f.basename) }
    new Notice((n ? `${n} 张导图换成了 MD 文档，原文件留在“${this.home}/${KEPT}”。` : '') + (bad.length ? `没换成：${bad.join('、')}。原来的文件没有动。` : ''), 9000)
  }
  get home() { return normalizePath(this.settings.home || '炫彩导图') }
  shared(text) { try { const s = JSON.parse(text); for (const x of this.frames) x.host?.settings?.(s) } catch { } }
  async show(file, where = 'tab') { await this.app.workspace.getLeaf(where).openFile(file) }
  free(dir, title) {
    const base = (title || '新的导图').replace(/[\/\\:*?"<>|#^[\]\s]+/g, ' ').replace(/^\.+/, '').trim().slice(0, 60) || '新的导图', at = n => normalizePath(`${dir === '/' ? '' : dir + '/'}${n}.md`)
    let n = base; for (let i = 2; this.app.vault.getAbstractFileByPath(at(n)); i++) n = `${base} ${i}`
    return [at(n), n]
  }
  async create({ dir = this.home, title, root } = {}) {
    try {
      if (!this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir)
      let own = {}; try { own = JSON.parse(await this.app.vault.adapter.read(this.home + '/.settings.json')) } catch { }
      const [path, name] = this.free(dir, title), now = Date.now()
      const doc = { app: 'xuancai-mindmap', v: 1, id: uid(), created: now, updated: now, view: null, title: name, look: own.look || { theme: 'jelly' }, layout: own.layout || 'mindMap', root: root || { data: { text: '中心主题', uid: uid(), expand: true }, children: [] } }
      this.files.born.add(path)
      await this.show(await this.app.vault.create(path, await encode(doc)))
    } catch (e) { console.error(e); new Notice('没建成导图：' + (e?.message || e)) }
  }
  async fromNote(file) {
    const raw = await this.app.vault.cachedRead(file)
    // 本来就是导图，只是开头的属性被删了：把属性补回去
    if (split(raw).data) { this.files.born.add(file.path); const { doc } = await decode(raw, { title: file.basename, at: file.stat.mtime }); await this.app.vault.modify(file, await encode(doc, raw)); return this.show(file) }
    const text = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').replace(/%%[\s\S]*?%%/g, '').replace(/!\[\[[^\]]*\]\]/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1').replace(/==(.+?)==/g, '$1').replace(/[ \t]\^[\w-]+$/gm, '')
    const roots = parseOutline(text)
    if (!roots.length) return new Notice('这篇笔记里还没有文字。')
    await this.create({ dir: file.parent?.path || '/', title: file.basename + ' 导图', root: toData(oneRoot(roots, file.basename)) })
  }
  onunload() { for (const x of [...this.frames]) { x.flush(); } }
}
class Embed {
  constructor(plugin, el, file) { this.plugin = plugin; this.el = el; this.file = file; this.subs = [] }
  load() { this.loaded = true; this.draw() } unload() { this.loaded = false; this.box?.close(); this.box = null }
  onload() {} onunload() {} loadFile() { this.draw() }
  addChild(c) { return c } removeChild(c) { return c } register() {} registerEvent() {}
  draw() {
    if (this.box || !this.file) return
    this.el.empty(); this.el.addClass('xuancai-host')
    const wrap = this.el.createDiv({ cls: 'xuancai-embed', attr: { tabindex: '0', role: 'button' } })
    this.box = new Frame(this.plugin, wrap.createDiv({ attr: { style: 'height:100%' } }), this.file, { embed: true })
    wrap.createEl('button', { cls: 'xuancai-open', text: '打开导图' })
    const go = e => { e.preventDefault(); e.stopPropagation(); this.plugin.show(this.file) }
    wrap.addEventListener('click', go); wrap.addEventListener('keydown', e => { if (e.key === 'Enter') go(e) })
  }
}
class Tab extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin }
  display() {
    const el = this.containerEl, p = this.plugin
    el.empty()
    new Setting(el).setName('新导图放在哪个文件夹').setDesc('改了以后，原来的导图留在原处，照样能打开。').addText(t => t.setPlaceholder('炫彩导图').setValue(p.settings.home).onChange(async v => { p.settings.home = v.trim().replace(/^\/+|\/+$/g, '') || '炫彩导图'; await p.saveData(p.settings) }))
    const old = p.files.all().filter(f => f.extension === OLD && f.parent?.name !== KEPT).length
    if (old) new Setting(el).setName('把旧的导图换成 MD 文档').setDesc(`有 ${old} 张旧的 xcmap 导图。换了以后，节点里的双链、反向链接和搜索都能用。原文件会留着。`).addButton(b => b.setButtonText('都换成 MD').setCta().onClick(async () => { b.setDisabled(true); await p.convert(); this.display() }))
    new Setting(el).setName('接上 AI').setDesc('打开任意一张导图，点右上角的问号，再点“AI 设置”。')
  }
}
