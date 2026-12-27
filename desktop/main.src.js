// 炫彩导图桌面版的外壳：开窗口、读写“文稿/炫彩导图”和“下载”、存密钥、问 Claude。
import { app, BrowserWindow, Menu, ipcMain, net, protocol, safeStorage, session, shell } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ask, check, client, code } from '../host/ask.js'

const MAC = process.platform === 'darwin', ORIGIN = 'app://xuancai'
app.setName('炫彩导图')
if (process.env.XC_HOME) for (const k of ['documents', 'downloads', 'userData']) app.setPath(k, path.join(process.env.XC_HOME, k)) // 测试时换个地方
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])
if (!app.requestSingleInstanceLock()) app.quit()

let win = null
const web = path.join(__dirname, 'web'), keyFile = () => path.join(app.getPath('userData'), 'ai-key')

// 页面只能碰两个文件夹：文稿里的“炫彩导图”，和“下载”
function real(p) {
  const s = String(p)
  const full = s.startsWith('~/Documents/') ? path.join(app.getPath('documents'), s.slice(12)) : s.startsWith('~/Downloads/') ? path.join(app.getPath('downloads'), s.slice(12)) : ''
  const homes = [path.join(app.getPath('documents'), '炫彩导图'), app.getPath('downloads')]
  if (!full || !homes.some(h => full === h || full.startsWith(h + path.sep))) throw new Error('不能打开这个位置')
  return full
}
const FS = {
  mkdir: async p => { await fs.mkdir(real(p), { recursive: true }) },
  readdir: async p => (await fs.readdir(real(p), { withFileTypes: true })).map(e => ({ name: e.name, isFile: e.isFile() })),
  stat: async p => ({ mtimeMs: (await fs.stat(real(p))).mtimeMs }),
  readFile: p => fs.readFile(real(p), 'utf8'),
  writeFile: async (p, d) => { await fs.writeFile(real(p), typeof d === 'string' ? d : d instanceof ArrayBuffer ? Buffer.from(d) : ArrayBuffer.isView(d) ? Buffer.from(d.buffer, d.byteOffset, d.byteLength) : Buffer.from(await d.arrayBuffer())) },
  rename: async (a, b) => { await fs.rename(real(a), real(b)) },
  exists: p => fs.access(real(p)).then(() => true, () => false),
  rm: async p => { await fs.rm(real(p)) }
}
const handle = (ch, f) => ipcMain.handle(ch, async (e, ...a) => {
  if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) return { ok: false, message: '不认识的页面' }
  try { return { ok: true, v: await f(...a) } } catch (err) { return { ok: false, message: String(err?.message || err), code: err?.code } }
})
handle('fs', (k, ...a) => { if (!Object.hasOwn(FS, k)) throw new Error(k); return FS[k](...a) })
handle('trash', p => shell.trashItem(real(p)))
handle('reveal', p => shell.showItemInFolder(real(p)))

const ROLES = ['editMenu', 'windowMenu']
const tidy = m => m.type === 'separator' ? { type: 'separator' } : ROLES.includes(m.role) ? { role: m.role } : {
  label: String(m.label), ...(m.accelerator && { accelerator: String(m.accelerator) }), ...(m.submenu ? { submenu: m.submenu.map(tidy) } : { click: () => win?.webContents.send('menu', m.click) })
}
handle('menu', list => { if (MAC) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, ...list.map(tidy)])) })

const make = k => client(k, process.env.XC_API && !app.isPackaged && { baseURL: process.env.XC_API })
// 密钥：用系统自带的加密（Mac 钥匙串 / Windows 账户）锁住再存；系统不能加密就只留在内存里
let key = null
async function getKey() {
  if (key) return key
  try { key = safeStorage.decryptString(await fs.readFile(keyFile())) } catch { key = null }
  return key
}
handle('ai-has', async () => !!await getKey())
handle('ai-set', async k => {
  k = String(k).trim(); await check(make(k)); key = k
  if (safeStorage.isEncryptionAvailable()) { await fs.mkdir(app.getPath('userData'), { recursive: true }); await fs.writeFile(keyFile(), safeStorage.encryptString(k), { mode: 0o600 }) }
})
handle('ai-clear', async () => { key = null; await fs.rm(keyFile(), { force: true }) })
const asking = new Map()
handle('ai-ask', async (id, prompt) => {
  const k = await getKey(); if (!k) throw Object.assign(new Error('bad_key'), { code: 'bad_key' })
  const c = new AbortController(); asking.set(id, c)
  try { return await ask(make(k), String(prompt), { signal: c.signal, onText: ({ text }) => win?.webContents.send('ai-text', { id, text }) }) }
  catch (e) { throw Object.assign(new Error(code(e)), { code: code(e) }) } finally { asking.delete(id) }
})
handle('ai-stop', id => { asking.get(id)?.abort() })

let saved = null
handle('flushed', () => saved?.())
function open() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 560, minHeight: 460, title: '炫彩导图', backgroundColor: '#12071f', autoHideMenuBar: true,
    ...(!app.isPackaged && { icon: path.join(__dirname, 'build', 'icon.png') }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  })
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url) } })
  // 关窗口前先让页面存好，最多等两秒
  let ready = false
  win.on('close', e => {
    if (ready || win.webContents.isCrashed()) return
    e.preventDefault()
    const go = () => { if (ready) return; ready = true; win?.close(); if (quitting) app.quit() }
    saved = go; setTimeout(go, 2000); win.webContents.send('flush')
  })
  win.on('closed', () => { win = null })
  win.loadURL(ORIGIN + '/index.html' + (process.env.XC_HOME ? '#test' : ''))
}
let quitting = false
app.on('before-quit', () => { quitting = true })
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
app.on('activate', () => { quitting = false; if (!win) open() })
app.on('window-all-closed', () => { if (!MAC || quitting) app.quit() })
app.whenReady().then(() => {
  protocol.handle('app', req => {
    const u = new URL(req.url), f = path.normalize(path.join(web, decodeURIComponent(u.pathname)))
    if (u.host !== 'xuancai' || !f.startsWith(web + path.sep)) return new Response('', { status: 404 })
    return net.fetch(pathToFileURL(f).href)
  })
  session.defaultSession.setSpellCheckerEnabled(false)
  session.defaultSession.setPermissionRequestHandler((_, what, done) => done(['clipboard-sanitized-write', 'fullscreen'].includes(what)))
  if (!MAC) Menu.setApplicationMenu(null)
  open()
})
