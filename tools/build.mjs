// 把 web/ 里的软件配上外壳：node tools/build.mjs mac | win | android（Obsidian 插件用 tools/build-obsidian.mjs）
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), os = process.argv[2]
if (!['mac', 'win', 'android'].includes(os)) { console.error('用法：node tools/build.mjs mac | win | android'); process.exit(1) }
const out = os === 'android' ? path.join(root, 'android/web') : path.join(root, 'desktop/web')
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true })
for (const d of ['css', 'js', 'vendor', 'index.html']) fs.cpSync(path.join(root, 'web', d), path.join(out, d), { recursive: true })

// 软件里的话是照着 Mac 写的，别的系统换成那边的说法。只改源文件里写死的字，不碰导图内容。
const KEYS = [[/⇧⌘/g, 'Ctrl+Shift+'], [/⌘ 点/g, 'Ctrl 点'], [/⌘/g, 'Ctrl+'], [/⇧ ?拖动/g, 'Shift 拖动'], [/⇧/g, 'Shift+'], [/按住 ⌥/g, '按住 Alt'], [/⌥/g, 'Alt+'], [/⌫/g, 'Delete']]
const SAY = {
  win: [...KEYS, [/双指滑动移动画布/g, '拖空白处移动画布'], [/双指捏合放大缩小/g, '按住 Ctrl 转滚轮放大缩小'], [/访达/g, '文件夹'], [/废纸篓/g, '回收站'], [/“文稿”/g, '“文档”'], [/这台 Mac 上/g, '这台电脑上'], [/这台 Mac /g, '这台电脑'], [/已存到 Mac/g, '已存好']],
  android: [...KEYS, [/这台 Mac 上/g, '这台手机上'], [/鼠标移到节点的小图标上就能看到/g, '点节点的小图标就能看到'], [/双击空白处/g, '双击空白处'], [/，也可以点右键/g, '']],
  mac: []
}[os]
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : path.join(d, e.name))
for (const f of [path.join(out, 'index.html'), ...walk(path.join(out, 'js'))]) {
  let s = fs.readFileSync(f, 'utf8')
  for (const [a, b] of SAY) s = s.replace(a, b)
  if (f.endsWith('index.html')) {
    s = s.replace(/<meta name="claude:search"[^>]*>\n?/, '').replace(/<script type="application\/json" id="claude-artifacts-manifest">.*?<\/script>\n?/, '')
      .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; font-src 'self' data:; connect-src 'self' data: blob:${os === 'android' ? ' https://api.anthropic.com' : ''}; object-src 'none'; base-uri 'none'">`)
      .replace('<script type="module" src="js/main.js">', '<script src="host.js"></script>\n<script type="module" src="js/main.js">')
  }
  fs.writeFileSync(f, s)
}
const common = { bundle: true, minify: true, legalComments: 'eof', logLevel: 'warning' }
await build({ ...common, entryPoints: [path.join(root, 'host', os === 'android' ? 'android.js' : 'desktop.js')], outfile: path.join(out, 'host.js'), format: 'iife', platform: 'browser', target: 'chrome100' })
if (os !== 'android') await build({ ...common, entryPoints: [path.join(root, 'desktop/main.src.js')], outfile: path.join(root, 'desktop/main.js'), format: 'cjs', platform: 'node', target: 'node22', external: ['electron'] })
console.log('好了：' + out)
