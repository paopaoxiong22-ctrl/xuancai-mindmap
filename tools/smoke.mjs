// 打包后真的装一遍、打开、画一笔、导出，再截图。只在 GitHub 的机器上跑。
import { _electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const mac = process.argv[2] === 'mac', T = path.resolve('smoke'), home = path.join(T, 'home')
for (const d of ['documents', 'downloads', 'userData']) fs.mkdirSync(path.join(home, d), { recursive: true })
let exe
if (mac) {
  execFileSync('hdiutil', ['attach', 'out/xuancai-mindmap-mac.dmg', '-nobrowse', '-mountpoint', '/tmp/xc'], { stdio: 'inherit' })
  execFileSync('cp', ['-R', '/tmp/xc/炫彩导图.app', '/Applications/'])
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=1', '/Applications/炫彩导图.app'], { stdio: 'inherit' })
  exe = '/Applications/炫彩导图.app/Contents/MacOS/炫彩导图'
  execFileSync('lipo', ['-archs', exe], { stdio: 'inherit' })
} else {
  const dir = path.join(process.env.RUNNER_TEMP, 'xuancai')
  execFileSync(path.resolve('out/xuancai-mindmap-windows.exe'), ['/S', '/D=' + dir], { stdio: 'inherit' })
  exe = path.join(dir, '炫彩导图.exe')
}
const app = await _electron.launch({ executablePath: exe, env: { ...process.env, XC_HOME: home } })
const p = await app.firstWindow(), w = ms => p.waitForTimeout(ms), errs = []
p.on('pageerror', e => errs.push(e.message))
await p.waitForFunction(() => window.__t?.mm?.renderer?.root?.children?.length, null, { timeout: 60000 }); await w(3000)
await p.screenshot({ path: path.join(T, '1.png') })
await p.click('#b-new'); await w(1500)
await p.evaluate(() => { const r = __t.mm.renderer; r.clearActiveNodeList(); r.addNodeToActiveList(r.root); r.emitNodeActiveEvent?.(r.root) }); await w(400)
await p.keyboard.press('Tab'); await w(600); await p.keyboard.type('打包后试一下'); await p.keyboard.press('Enter'); await w(1800)
await p.click('#b-out'); await w(400); await p.locator('#pop').getByText('导出 XMind', { exact: true }).click(); await w(3000)
await p.click('#b-help'); await w(600); await p.screenshot({ path: path.join(T, '2.png') })
const made = fs.readdirSync(path.join(home, 'downloads')), kept = fs.readdirSync(path.join(home, 'documents', '炫彩导图'))
console.log({ made, kept, errs })
// 小图写进日志，不用下载就能看
for (const i of [1, 2]) console.log(`SHOT${i} ` + (await p.evaluate(async b => { const im = new Image(); im.src = 'data:image/png;base64,' + b; await im.decode(); const c = document.createElement('canvas'); c.width = 900; c.height = Math.round(900 * im.height / im.width); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .6).split(',')[1] }, fs.readFileSync(path.join(T, i + '.png'), 'base64'))))
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {})
await w(500).catch(() => {}); await app.close().catch(() => {})
if (errs.length || !made.some(f => f.endsWith('.xmind')) || !kept.some(f => f.endsWith('.json'))) process.exit(1)
process.exit(0)
