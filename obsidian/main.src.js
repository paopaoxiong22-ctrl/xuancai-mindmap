// 炫彩导图的 Obsidian 插件：每张导图是笔记库里的一个 .xcmap 文件，点开就是整个软件。
// 软件本身装在一个页面框里（和 Obsidian 的样式互不影响），这里负责文件、标签页、密钥和命令。
import { FileView, FuzzySuggestModal, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, TFolder, addIcon, normalizePath } from 'obsidian'
import { parseOutline, toData, oneRoot, uid } from '../web/js/outline-text.js'
import PAGE from 'xc:page'
import LICENSE from 'xc:license'

const VIEW = 'xuancai-mindmap', EXT = 'xcmap', DOCS = '~/Documents/炫彩导图/', DOWN = '~/Downloads/', KEY = 'xuancai-claude-key'
const ICON = '<g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M50 50Q68 18 88 20"/><path d="M50 50Q74 50 92 53"/><path d="M50 50Q68 84 85 84"/><path d="M50 50Q32 84 15 80"/><path d="M50 50Q26 47 8 47"/><path d="M50 50Q34 16 18 16"/></g><circle cx="50" cy="50" r="15" fill="currentColor"/>'
const missing = () => Object.assign(new Error('ENOENT 找不到这个文件'), { code: 'ENOENT' })

// 软件认的是“一个文件夹里的 名字.json”。这里把笔记库里各处的 .xcmap 都摆成那个样子
class Files {
  paths = new Map() // 软件里的名字 → 笔记库里的路径
  tmp = new Map()
  constructor(plugin) {
    this.plugin = plugin; this.vault = plugin.app.vault
    const bind = k => this[k].bind(this)
    this.fs = Object.fromEntries(['mkdir', 'readdir', 'stat', 'readFile', 'writeFile', 'rename', 'exists', 'rm'].map(k => [k, bind(k)]))
    this.shell = { trashItem: bind('trash'), showItemInFolder: p => this.plugin.app.showInFolder?.(this.real(p)) }
  }
  get home() { return this.plugin.home }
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
    return this.isMap(p) ? this.paths.get(n) || normalizePath(`${this.home}/${n.replace(/\.json$/, '')}.${EXT}`) : `${this.home}/${n}`
  }
  file(p) { return this.isMap(p) || p.startsWith(DOWN) ? this.vault.getFileByPath(this.real(p)) : null }
  async mkdir(p) { const d = this.real(p); if (!await this.vault.adapter.exists(d)) await this.vault.adapter.mkdir(d) }
  async readdir(p) {
    if (p + '/' === DOCS) {
      const all = this.vault.getFiles().filter(f => f.extension === EXT).sort((a, b) => (b.parent?.path === this.home) - (a.parent?.path === this.home) || a.path.length - b.path.length || (a.path < b.path ? -1 : 1))
      const live = new Set(all.map(f => f.path))
      for (const [n, at] of this.paths) if (!live.has(at)) this.paths.delete(n)
      return all.map(f => ({ name: this.name(f), isFile: true }))
    }
    const l = await this.vault.adapter.list(this.real(p)), last = s => s.slice(s.lastIndexOf('/') + 1)
    return [...l.files.map(f => ({ name: last(f), isFile: true })), ...l.folders.map(f => ({ name: last(f), isFile: false }))]
  }
  async stat(p) { const s = await this.vault.adapter.stat(this.real(p)); if (!s) throw missing(); return { mtimeMs: s.mtime } }
  async readFile(p) { const f = this.file(p); if (f) return this.vault.read(f); if (this.isMap(p) || !await this.vault.adapter.exists(this.real(p))) throw missing(); return this.vault.adapter.read(this.real(p)) }
  async folder(path) { const d = path.slice(0, path.lastIndexOf('/')); if (path.includes('/') && !await this.vault.adapter.exists(d)) await this.vault.createFolder(d).catch(() => {}) }
  async put(p, data) {
    const at = this.real(p), f = this.vault.getFileByPath(at)
    await this.folder(at)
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
    const dir = f.parent?.path, to = normalizePath(`${dir && dir !== '/' ? dir + '/' : ''}${b.slice(DOCS.length).replace(/\.json$/, '')}.${EXT}`)
    this.paths.delete(a.slice(DOCS.length)); this.paths.set(b.slice(DOCS.length), to)
    await this.plugin.app.fileManager.renameFile(f, to) // 笔记里指向它的链接会一起改
  }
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
      focus: () => this.onFocus?.()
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
  canAcceptExtension(e) { return e === EXT }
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
  onResize() { super.onResize?.() }
}

class PickMap extends FuzzySuggestModal {
  constructor(app, done) { super(app); this.done = done; this.setPlaceholder('选一张导图') }
  getItems() { return this.app.vault.getFiles().filter(f => f.extension === EXT).sort((a, b) => b.stat.mtime - a.stat.mtime) }
  getItemText(f) { return f.path.slice(0, -EXT.length - 1) }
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
    this.registerExtensions([EXT], VIEW)
    this.addSettingTab(new Tab(this.app, this))
    this.addRibbonIcon(VIEW, '炫彩导图：新建导图', () => this.create())
    this.addCommand({ id: 'new', name: '新建导图', callback: () => this.create() })
    this.addCommand({ id: 'open', name: '打开一张导图', callback: () => new PickMap(this.app, f => this.show(f)).open() })
    this.addCommand({ id: 'from-note', name: '把当前笔记变成导图', checkCallback: test => { const f = this.app.workspace.getActiveFile(); if (f?.extension !== 'md') return false; if (!test) this.fromNote(f); return true } })
    this.addCommand({ id: 'insert', name: '在笔记里放一张导图', editorCallback: (ed, ctx) => new PickMap(this.app, f => ed.replaceSelection('!' + this.app.fileManager.generateMarkdownLink(f, ctx.file?.path || '').replace(/^!/, '') + '\n')).open() })
    this.registerEvent(this.app.workspace.on('file-menu', (menu, f) => {
      if (f instanceof TFolder) menu.addItem(i => i.setTitle('新建炫彩导图').setIcon(VIEW).onClick(() => this.create({ dir: f.path })))
      if (f instanceof TFile && f.extension === 'md') menu.addItem(i => i.setTitle('变成炫彩导图').setIcon(VIEW).onClick(() => this.fromNote(f)))
    }))
    this.registerEvent(this.app.vault.on('rename', (f, old) => {
      if (!(f instanceof TFile) || f.extension !== EXT) return
      const r = this.files.renamed(f, old); if (r) for (const x of this.frames) x.host?.renamed?.(...r)
    }))
    this.registerEvent(this.app.vault.on('modify', f => { if (f instanceof TFile && f.extension === EXT) for (const x of this.frames) if (x.file === f) x.host?.outside?.(this.files.name(f)) }))
    this.registerEvent(this.app.vault.on('delete', f => { if (f instanceof TFile && f.extension === EXT) { const n = this.files.gone(f.path); for (const x of this.frames) if (n) x.host?.gone?.(n, x.file === f) } }))
    this.registerEvent(this.app.workspace.on('quit', tasks => { for (const x of this.frames) tasks.addPromise(x.flush()) }))
    // 笔记里写 ![[导图.xcmap]] 就把图显示出来
    const reg = this.app.embedRegistry
    if (reg?.registerExtension && !reg.isExtensionRegistered?.(EXT)) {
      const plugin = this
      reg.registerExtension(EXT, (ctx, file) => new Embed(plugin, ctx.containerEl, file))
      this.register(() => reg.unregisterExtension?.(EXT))
    }
  }
  get home() { return normalizePath(this.settings.home || '炫彩导图') }
  shared(text) { try { const s = JSON.parse(text); for (const x of this.frames) x.host?.settings?.(s) } catch { } }
  async show(file, where = 'tab') { await this.app.workspace.getLeaf(where).openFile(file) }
  free(dir, title) {
    const base = (title || '新的导图').replace(/[\/\\:*?"<>|#^[\]\s]+/g, ' ').replace(/^\.+/, '').trim().slice(0, 60) || '新的导图', at = n => normalizePath(`${dir === '/' ? '' : dir + '/'}${n}.${EXT}`)
    let n = base; for (let i = 2; this.app.vault.getAbstractFileByPath(at(n)); i++) n = `${base} ${i}`
    return [at(n), n]
  }
  async create({ dir = this.home, title, root } = {}) {
    try {
      if (!this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir)
      let own = {}; try { own = JSON.parse(await this.app.vault.adapter.read(this.home + '/.settings.json')) } catch { }
      const [path, name] = this.free(dir, title), now = Date.now()
      const doc = { app: 'xuancai-mindmap', v: 1, id: uid(), created: now, updated: now, view: null, title: name, look: own.look || { theme: 'jelly' }, layout: own.layout || 'mindMap', root: root || { data: { text: '中心主题', uid: uid(), expand: true }, children: [] } }
      await this.show(await this.app.vault.create(path, JSON.stringify(doc)))
    } catch (e) { console.error(e); new Notice('没建成导图：' + (e?.message || e)) }
  }
  async fromNote(file) {
    const text = (await this.app.vault.cachedRead(file)).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').replace(/%%[\s\S]*?%%/g, '').replace(/!\[\[[^\]]*\]\]/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]]*)\]\]/g, '$1').replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1').replace(/==(.+?)==/g, '$1').replace(/[ \t]\^[\w-]+$/gm, '')
    const roots = parseOutline(text)
    if (!roots.length) return new Notice('这篇笔记里还没有文字。')
    await this.create({ dir: file.parent?.path || '/', title: file.basename, root: toData(oneRoot(roots, file.basename)) })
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
    new Setting(el).setName('接上 AI').setDesc('打开任意一张导图，点右上角的问号，再点“AI 设置”。')
  }
}
