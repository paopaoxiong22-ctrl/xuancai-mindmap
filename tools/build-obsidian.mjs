// 打包 Obsidian 插件：node tools/build-obsidian.mjs，成品在 obsidian/xuancai-mindmap/
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'obsidian/xuancai-mindmap')
const read = f => fs.readFileSync(path.join(root, f), 'utf8')
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true })

// 软件里的话换成 Obsidian 里的说法
const SAY = [
  ['都存在这台 Mac 的“文稿”里的“炫彩导图”文件夹，可以自己备份或拷走。', '都是笔记库里的文件，会跟着笔记库一起备份和同步。'],
  ['存进“下载”了。`, \'在访达里看\'', '存进笔记库的“导出”文件夹了。`, \'在访达里看\''],
  ['文件会放进废纸篓，还能找回来。', '文件会按 Obsidian 的设置放进回收站。'],
  ['已存到 Mac。', '已经存好了。'],
  ['单独安装的版本要用你自己的 Claude 密钥', '在 Obsidian 里要用你自己的 Claude 密钥'],
  ['密钥加密后只存在这台设备上，只会发给 Claude。', '密钥只存在这台电脑的 Obsidian 里，不进笔记库，只会发给 Claude。'],
  ['先用苹方代替。可以去“字体册”里找找，装好再重开应用。', '先用别的字体代替。']
]
const used = new Set()
const app = await build({
  stdin: { contents: "import '../host/obsidian.js'\nimport './js/main.js'", resolveDir: path.join(root, 'web'), sourcefile: 'page.js' },
  bundle: true, minify: true, write: false, format: 'iife', target: 'chrome110', charset: 'utf8', legalComments: 'none', logLevel: 'warning',
  plugins: [{ name: 'say', setup(b) { b.onLoad({ filter: /web\/js\/[\w-]+\.js$/ }, a => { let s = fs.readFileSync(a.path, 'utf8'); for (const [x, y] of SAY) if (s.includes(x)) { used.add(x); s = s.replaceAll(x, y) } return { contents: s.replaceAll('这台 Mac ', '这台电脑'), loader: 'js' } }) } }]
})
const lost = SAY.filter(x => !used.has(x[0])); if (lost.length) { console.error('这几句没对上：', lost.map(x => x[0])); process.exit(1) }
const js = app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')
const page = read('web/index.html').replace(/<meta name="claude:search"[^>]*>\n?/, '').replace(/<script type="application\/json" id="claude-artifacts-manifest">.*?<\/script>\n?/, '')
  .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob: https: http:; font-src data:; connect-src data: blob: https://api.anthropic.com; base-uri 'none'">`)
  .replace('新建导图 ⌘N', '新建导图')
  .replace('<link rel="stylesheet" href="css/app.css">', () => `<style>${read('web/css/app.css')}</style>`)
  .replace('<script type="module" src="js/main.js"></script>', () => `<script>${js}</script>`)
await build({
  entryPoints: [path.join(root, 'obsidian/main.src.js')], outfile: path.join(out, 'main.js'), bundle: true, minify: true, format: 'cjs', target: 'chrome110', charset: 'utf8', external: ['obsidian', 'electron'], logLevel: 'warning', legalComments: 'none',
  banner: { js: '/* 炫彩导图 Obsidian 插件。源码：https://github.com/paopaoxiong22-ctrl/xuancai-mindmap\n画图的底子是 SimpleMindMap（wanglin2/mind-map），MIT 许可证，全文见同一个文件夹里的 LICENSE-simple-mind-map.txt。 */' },
  plugins: [{ name: 'xc', setup(b) {
    b.onResolve({ filter: /^xc:/ }, a => ({ path: a.path, namespace: 'xc' }))
    b.onLoad({ filter: /./, namespace: 'xc' }, a => ({ contents: a.path === 'xc:page' ? page : read('web/vendor/LICENSE-simple-mind-map.txt'), loader: 'text' }))
  } }]
})
for (const f of ['manifest.json', 'styles.css']) fs.copyFileSync(path.join(root, 'obsidian', f), path.join(out, f))
fs.copyFileSync(path.join(root, 'web/vendor/LICENSE-simple-mind-map.txt'), path.join(out, 'LICENSE-simple-mind-map.txt'))
console.log('好了：' + out)
