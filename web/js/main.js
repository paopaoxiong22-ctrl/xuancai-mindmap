import { MindMap } from '../vendor/mindmap-engine.js'
import { THEMES, FONTS, LAYOUTS, LINES, SHAPES } from './themes.js'
import { skin, engineTheme, engineCss, tidyLines, playEntrance, branchColor, lineOf, headOf, THIN } from './skin.js'
import { pads, DEFAULT_PAD, dodge } from './place.js'
import { randomPalette, readable, isHex, contrast, legible, mix, spin } from './color.js'
import { buildSky, parallax } from './sky.js'
import { installEditor } from './editor.js'
import { DiskStore, BrowserStore, DIR } from './store.js'
import { readFile, exportAs, shrink, scrub, zipOne } from './io.js'
import { parseOutline, toData, oneRoot, toText, count, uid } from './outline-text.js'
import { installTouch } from './touch.js'
import { initAI, aiReady, mapPrompt, growPrompt, paintPrompt, askOutline, askJson, explain, MODES } from './ai.js'
import { burst } from './fx.js'
import * as flow from './flow.js'
import { icon } from './icons.js'
import { hasFont } from './fonts.js'
import { installFrames } from './frames.js'
import { installFree } from './free.js'
import { installLinks } from './links.js'
import { putDraft, dropDraft, drafts, refill, same as sameDoc } from './keep.js'
import { installTodo, isTodo } from './todo.js'
import { installSeek } from './seek.js'

const $ = id => document.getElementById(id)
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const k in props) {
    if (k === 'html') e.innerHTML = props[k]
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), props[k])
    else if (k === 'style') e.style.cssText = props[k]
    else if (k in e && k !== 'list') e[k] = props[k]
    else e.setAttribute(k, props[k])
  }
  e.append(...kids.flat().filter(x => x != null && x !== false))
  return e
}
const btn = (label, on, cls = '') => h('button', { type: 'button', className: cls, onclick: on }, label)
// 停手 ms 毫秒后才做；给了 max，就算一直不停手，最多也只等这么久
const later = (f, ms, max) => { let t, first = 0; const g = (...a) => { clearTimeout(t); first ||= Date.now(); t = setTimeout(() => { first = 0; f(...a) }, max ? Math.min(ms, Math.max(0, first + max - Date.now())) : ms) }; g.now = (...a) => { clearTimeout(t); first = 0; return f(...a) }; g.stop = () => { clearTimeout(t); first = 0 }; return g }

// 单独安装的版本（Windows、Mac、安卓）由外壳给出 __host；在 Claude 里打开的页面没有它
const HOST = window.__host || null, PHONE = HOST?.os === 'android'
// 一次选几个按的键：Mac 是 ⌘，Windows 是 Ctrl（Mac 上 Ctrl 加点是右键）
const plusKey = e => e.metaKey || HOST?.os === 'win' && e.ctrlKey
let store = new BrowserStore(), desktop = null, mm = null, editor = null, frames = null, free = null, links = null, doc = null, downloads = null
let settings = { motion: true, flow: true, drift: true, ribbon: true, mine: [], tabs: [], look: { theme: 'jelly' }, layout: 'mindMap', last: null }
let busy = null // 正在跑的 AI
let held = '' // 上次选中的节点
let loading = false, dirty = false, moving = false

/* ================= 外观 ================= */
const allThemes = () => [...settings.mine, ...THEMES]
function resolve(look = {}) {
  const base = look.custom || allThemes().find(t => t.id === look.theme) || THEMES[2]
  const L = { ...base, ...look.over, line: { ...base.line, ...(look.over?.line || {}) } }
  L.palette = [...(look.over?.palette || base.palette)]
  return L
}
const root = document.documentElement
function dress(L) {
  skin.look = L
  buildSky($('sky'), L)
  root.classList.toggle('light', !L.dark)
  const acc = L.palette[0], set = (k, v) => root.style.setProperty(k, v)
  L.palette.slice(0, 8).forEach((c, i) => set('--p' + i, c))
  set('--r0', L.root[0]); set('--acc', acc); set('--acc2', L.dark ? L.palette[1] : legible(L.palette[1], '#ffffff', 3))
  set('--ink', L.dark ? mix(L.ink, '#ffffff', .4) : mix(L.ink, '#1a1020', .5)); set('--back', L.dark ? '#160d20' : '#ffffff')
  set('--ui', L.dark ? `color-mix(in srgb, ${mix(L.bg, '#000000', .15)} 80%, transparent)` : 'rgba(255,255,255,.88)')
  set('--solid', L.dark ? `color-mix(in srgb, ${mix(L.bg, '#000000', .1)} 95%, transparent)` : 'rgba(255,255,255,.96)')
  feel()
  set('--on', readable(mix(L.root[0], acc, .5))); set('--onacc', readable(acc))
  drawSwatches(L)
}
function engineLook(L) {
  Object.assign(mm.opt, {
    expandBtnStyle: { color: L.dark ? '#ffffff' : L.ink, fill: L.dark ? mix(L.bg, '#ffffff', .16) : '#ffffff', fontSize: 12, strokeColor: L.dark ? '#ffffff' : L.ink },
    hoverRectColor: L.ink, dragPlaceholderRectFill: L.palette[1], dragPlaceholderLineConfig: { color: L.palette[1], width: 3 }
  })
  mm.appendCss('skin', engineCss(L))
  mm.setThemeConfig(engineTheme(L), true)
}
function applyLook({ enter = false } = {}) {
  const L = resolve(doc.look)
  dress(L)
  if (!mm) return
  engineLook(L)
  const keep = mm.renderer.activeNodeList.map(n => n.uid)
  redraw(() => {
    keep.forEach(id => { const n = mm.renderer.findNodeByUid(id); if (n) mm.renderer.addNodeToActiveList(n) })
    mm.renderer.emitNodeActiveEvent()
    if (enter) playEntrance(mm.renderer.root)
  })
}
// 整张重画，期间不播放滑动动画
function redraw(done) {
  skin.still++
  mm.reRender(() => { skin.still--; done?.() })
}
function setLook(over, reset) {
  doc.look = reset ? over : { ...doc.look, over: { ...doc.look.over, ...over } }
  settings.look = structuredClone(doc.look)
  applyLook({ enter: !!reset })
  touched(); saveSettings()
  if (!$('look').hidden) drawLook()
}
// 底部颜色条：点哪个颜色，选中的就换成哪个颜色；最后一个打开调色板自己挑
function drawSwatches(L) {
  const box = $('swatches'), n = L.palette.length
  if (box.children.length !== n + 1) {
    box.replaceChildren(...L.palette.map((_, i) => h('button', { type: 'button', className: 'sw', title: '把选中的换成这个颜色', 'aria-label': `换成第 ${i + 1} 种颜色`, onclick: () => paintPicked(skin.look.palette[i]) })),
      h('label', { className: 'sw cust', title: '打开调色板，自己挑颜色' }, h('input', { type: 'color', 'aria-label': '打开调色板，自己挑颜色', oninput: later(e => paintPicked(e.target.value), 160) })))
  }
  L.palette.forEach((c, i) => box.children[i].style.setProperty('--c', c))
  $('b-theme').textContent = doc.look.custom?.name || L.name
}
function paintPicked(c) {
  const link = links?.active()
  if (link) return links.paint(link.from, link.to, { associativeLineColor: c })
  if (panel?.key) return hueFrame([panel.key], c)
  const list = picked()
  if (!list.length) return toast('先选中一个节点、外框或连线，再点颜色。')
  // 普通节点连同下级一起换；中心主题只换自己
  const top = list.filter(n => n.isRoot).map(n => n.uid), rest = list.filter(n => !n.isRoot).map(n => n.uid)
  dressNodes([...top, ...rest], n => n.isRoot ? { fillColor: c } : { branchColor: c, fillColor: undefined }, true)
}
function shuffle() {
  const L = resolve(doc.look), p = randomPalette(L.dark)
  if (L.quiet) p.forEach((c, i) => { p[i] = mix(c, L.dark ? '#b0b4ba' : '#5a606a', .45) })
  if (!L.dark) p.forEach((c, i) => { if (contrast(c, L.bg) < 2.2) p[i] = legible(c, L.bg, 2.6) })
  setLook({ palette: p, root: L.second === 'pop' || L.quiet ? L.root : [p[0], p[3], readable(mix(p[0], p[3], .5))] })
}

/* ================= 画布 ================= */
function startEngine() {
  const L = resolve(doc.look)
  dress(L)
  mm = new MindMap({
    el: $('map'), data: null, layout: doc.layout || 'mindMap', theme: 'default', themeConfig: engineTheme(L),
    enableShortcutOnlyWhenMouseInSvg: false, disabledClipboard: true, openRealtimeRenderOnNodeTextEdit: true,
    textAutoWrapWidth: 340, defaultInsertSecondLevelNodeText: '新分支', defaultInsertBelowSecondLevelNodeText: '新想法', defaultGeneralizationText: '小结',
    maxZoomRatio: 400, minZoomRatio: 10, mousedownEventPreventDefault: false, hoverRectPadding: 5, expandBtnSize: PHONE ? 28 : 22, fitPadding: PHONE ? 24 : 90, alwaysShowExpandBtn: PHONE,
    exportPaddingX: 70, exportPaddingY: 70, minExportImgCanvasScale: 2, addHistoryOnInit: false, isShowCreateChildBtnIcon: !PHONE, dragOpacityConfig: { cloneNodeOpacity: .75, beingDragNodeOpacity: .3 },
    defaultAssociativeLineText: '关联\u200b', // 多一个看不见的字符，好分清是没写字，还是真写了“关联”
    maxHistoryCount: 200,
    customHandleMousewheel: wheel,
    customHyperlinkJump: link => { if (/^https?:\/\//.test(link)) h('a', { href: link, target: '_blank', rel: 'noopener' }).click() },
    customNoteContentShow: { show: (t, x, y) => { const p = $('tip'); p.textContent = t; p.hidden = false; float(p, { left: x, right: x, top: y - 4, bottom: y }) }, hide: () => { $('tip').hidden = true } },
    handleBeingExportSvg: svg => { svg.node.querySelectorAll('.smm-hover-node').forEach(n => n.remove()); return svg },
    errorHandler: (c, e) => console.error(c, e)
  })
  if (PHONE) phoneUI()
  free = installFree(mm, { onDrop: dropLoose, onJoin: joined, blocks: () => frames?.big() || [], ring: g => frames?.ring(g) })
  installTodo(mm, { onTick: n => tickTodo([n.uid]) })
  engineLook(L)
  for (const k of ['Control+c', 'Control+x', 'Control+v', '/', 'Control+y', 'Shift+Backspace', 'Control+l', 'Control+Enter']) mm.keyCommand.removeShortcut(k)
  editor = installEditor(mm, { phone: PHONE, paste, remove: () => removePicked(), typing: () => { if (loading) return; dirty = true; jotSoon(); saveSoon() } })
  mm.on('back_forward', dropUndo)
  mm.on('data_change', () => { if (!loading && changed()) touched(); syncPanels() })
  mm.on('back_forward', (i, n) => { $('b-undo').disabled = i <= 0; $('b-redo').disabled = i >= n - 1 })
  frames = installFrames(mm, { onClick: (key, e) => links.linking() ? landOn(key, e) : openFrame(key), onDraw: () => { if (frames) trackFrame(); links?.follow() }, onGrab: grabFrame, moving: () => skin.motion && !skin.still && !loading && !matchMedia('(prefers-reduced-motion: reduce)').matches })
  mm.on('node_tree_render_end', () => { tidyLines(); placeBar(); frames.draw() })
  links = installLinks(mm, { save: batch, frames, tell: t => toast(t), onPick: (n, to) => { if (panel?.link?.join() === [n.uid, to.uid].join() && !$('pop').hidden) return refreshPanel(); closePop(); panel = { kind: 'link', ids: [], link: [n.uid, to.uid] }; $('pop').className = 'pop panel'; $('pop').hidden = false; refreshPanel(); seatPanel() } })
  // 连线刚连好时，引擎还会晚一拍去找目标节点，这里拦掉
  const al = mm.associativeLine, seek = Object.getPrototypeOf(al).checkOverlapNode
  al.checkOverlapNode = (x, y) => { if (al.creatingStartNode) seek.call(al, x, y) }
  mm.on('view_data_change', () => { flow.look(mm.view); parallax(mm.view.x, mm.view.y); placeBar(); seatFrameBox(); $('b-zoom').textContent = Math.round(mm.view.scale * 100) + '%'; if (!loading) saveSoon() })
  mm.on('node_active', () => { const now = active().map(n => n.uid).join(); if (now !== held) { held = now; closePop() } placeBar(); markRow() })
  mm.on('node_contextmenu', (e, node) => nodeMenu({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, node))
  mm.on('contextmenu', e => canvasMenu(e))
  mm.on('before_show_text_edit', () => { $('nodebar').hidden = true; closePop() })
  mm.on('hide_text_edit', () => setTimeout(placeBar, 0))
  mm.on('mousedown', () => { closePop(); if (document.activeElement?.matches('input,textarea')) document.activeElement.blur() })
  mm.on('node_dragging', () => {
    $('nodebar').hidden = true
    // 拖着标注走时，指着框的线也跟着
    const m = mm.drag, n = m.beingDragNodeList[0], t = m.drawTransform
    if (!n?.nodeData.data.cap || !t || m.beingDragNodeList.length > 1) return
    const x = (m.mouseMoveX - m.offsetX - t.translateX) / t.scaleX, y = (m.mouseMoveY - m.offsetY - t.translateY) / t.scaleY
    frames.tug(n.uid, { l: x, t: y, r: x + n.width, b: y + n.height })
  })
  mm.on('node_dragend', () => frames.draw())
  mm.on('node_note_click', n => noteEditor(n))
  skin.onSprout = n => { if (!loading && !busy && n.layerIndex) sparkle(n, 9, 2.4) }
  new ResizeObserver(() => { if ($('map').clientWidth && $('map').clientHeight) mm.resize() }).observe($('map'))
}
// 刚打开时引擎会晚一拍报一次“有改动”，内容没变就不算
let fresh = null
const sign = () => JSON.stringify(mm.getData(), (k, v) => k === 'ci' || k === 'isActive' ? undefined : v)
const changed = () => { if (fresh !== null && sign() === fresh) return false; fresh = null; return true }
const active = () => mm.renderer.activeNodeList
// 画布正在重画的一瞬间节点会找不到：要数据就去数据树里找，要节点就等它出来
const dataOf = (id, t = mm.renderer.renderTree) => !t ? null : t.data.uid === id ? t : t.children?.reduce((hit, c) => hit || dataOf(id, c), null) || null
const whenNode = (id, f, n = 0) => { const m = mm.renderer.findNodeByUid(id); if (m) f(m); else if (n < 25) setTimeout(() => whenNode(id, f, n + 1), 40) }
const one = () => active().length === 1 ? active()[0] : null
const screenRect = n => {
  const v = mm.view, x = n.left * v.scale + v.x, y = n.top * v.scale + v.y
  return { left: x, top: y, right: x + n.width * v.scale, bottom: y + n.height * v.scale }
}
function sparkle(n, many, power) {
  if (!n || skin.look.quiet) return
  const r = screenRect(n)
  burst((r.left + r.right) / 2, (r.top + r.bottom) / 2, [branchColor(n), ...skin.look.palette.slice(0, 3)], many, power)
}
function wheel(e) {
  const v = mm.view
  if (e.ctrlKey || e.metaKey) {
    const s = Math.min(4, Math.max(.1, v.scale * Math.exp(-e.deltaY * (Math.abs(e.deltaY) > 40 ? .003 : .011))))
    v.setScale(s, e.clientX, e.clientY)
  } else {
    if (editor.editing()) editor.commit()
    const k = e.deltaMode === 1 ? 28 : 1
    v.translateXY(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k, -(e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k)
  }
}
// 镜头：算好范围后平滑飞过去
const spread = (list, out = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 }) => {
  list.forEach(n => {
    out.l = Math.min(out.l, n.left); out.t = Math.min(out.t, n.top); out.r = Math.max(out.r, n.left + n.width); out.b = Math.max(out.b, n.top + n.height)
    n._generalizationList?.forEach(g => spread([g.generalizationNode], out))
    if (n.nodeData.data.expand !== false) spread(n.children, out)
  })
  return out
}
let flight = 0, acts = null // acts：演示时的站点
function fly(box, { ms = 520, max = 1.25, pad = [84, 60, 88, 60] } = {}) {
  if (HOST?.embed) pad = [18, 18, 18, 18]
  else if (!acts && innerWidth > 1000) pad = [pad[0], pad[1] + ($('look').hidden ? 0 : 340), pad[2], pad[3] + ($('lib').hidden && $('outline').hidden ? 0 : 340)]
  if (box.r < box.l) return
  const W = innerWidth - pad[1] - pad[3], H = innerHeight - pad[0] - pad[2]
  const s = Math.min(max, W / (box.r - box.l), H / (box.b - box.t)), v = mm.view
  const to = { s, x: pad[3] + W / 2 - (box.l + box.r) / 2 * s, y: pad[0] + H / 2 - (box.t + box.b) / 2 * s }
  const from = { s: v.scale, x: v.x, y: v.y }, t0 = performance.now(), id = ++flight
  const put = k => { v.scale = from.s + (to.s - from.s) * k; v.x = from.x + (to.x - from.x) * k; v.y = from.y + (to.y - from.y) * k; v.transform() }
  if (!ms || !skin.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return put(1)
  const step = now => { if (id !== flight) return; const p = Math.min(1, (now - t0) / ms); put(1 - (1 - p) ** 3); if (p < 1) requestAnimationFrame(step) }
  requestAnimationFrame(step)
}
const fitAll = ms => {
  if (!mm.renderer.root) return
  const b = spread([mm.renderer.root])
  frames?.all().forEach((f, k) => { const q = frames.box(k); if (q) { b.l = Math.min(b.l, q.l); b.t = Math.min(b.t, q.t); b.r = Math.max(b.r, q.r); b.b = Math.max(b.b, q.b) } })
  fly(b, { ms })
}
// 手机屏幕窄，大图缩到看得全就看不清字：打开时最小缩到六成五，从中心主题看起
function readable1() {
  if (mm.view.scale >= .65) return
  mm.view.setScale(.65)
  const r = screenRect(mm.renderer.root), right = mm.getLayout() === 'logicalStructure'
  mm.view.translateXY((right ? 16 : innerWidth / 2 - (r.right - r.left) / 2) - r.left, innerHeight / 2 - (r.top + r.bottom) / 2)
}
const reveal = n => { const r = screenRect(n); if (r.left < 40 || r.top < 80 || r.right > innerWidth - 40 || r.bottom > innerHeight - 90) mm.renderer.moveNodeToCenter(n) }

/* ================= 一张图的打开和保存 ================= */
const T = (text, children = [], extra = {}) => ({ data: { text, uid: uid(), expand: true, ...extra }, children })
const welcome = () => ({
  title: '从这里开始', look: { theme: 'jelly' }, layout: 'mindMap', root: T('炫彩导图', [
    T('🎹 用键盘记想法', [T('Tab 加下级'), T('回车加同级'), T('选中后直接打字就能改'), T('⌘Z 撤销')]),
    T('🎨 换颜色', [T('选中节点，点底部的颜色'), T('骰子随机配一组颜色'), T('右上角调色盘有八套场景')]),
    T('✨ 让 AI 帮忙', [T('一句话生成整张图'), T('选中节点，点“AI 往下想”'), T('让它追问你')]),
    T('🖱️ 用鼠标', [T('拖节点换位置'), T('双指滑动移动画布'), T('双指捏合放大缩小')]),
    T('📦 带进带出', [T('把 XMind 文件拖进来'), T('导出图片、PDF、XMind')]),
    T('🎬 演示', [T('一个分支一个分支地讲')])
  ])
})
// 手机上第一张图：竖着排，说的是手指怎么用
const phoneWelcome = () => ({
  title: '从这里开始', look: { theme: 'jelly' }, layout: 'logicalStructure', root: T('炫彩导图', [
    T('👆 点一点', [T('点一下选中'), T('点两下改字'), T('点两下空白处放新主题')]),
    T('✋ 拖一拖', [T('一指移动画布'), T('两指放大缩小'), T('按住节点再拖，能挪能接')]),
    T('🎨 换样子', [T('底部调色盘换外观'), T('按住不动，松手有菜单')]),
    T('✨ 用 AI', [T('右上角一句话画图')])
  ])
})
const blank = title => ({ title: title || '新的导图', look: structuredClone(settings.look), layout: PHONE && settings.layout === 'mindMap' ? 'logicalStructure' : settings.layout, root: T('中心主题') })
const make = part => { const now = Date.now(); return { app: 'xuancai-mindmap', v: 1, id: uid(), created: now, updated: now, view: null, ...part } }

function capture() {
  if (!mm || !doc) return
  doc.root = mm.getData()
  // 正在打、还没按回车的字也算上
  const now = editor?.typed(), at = now && dataOf(now.id, doc.root)
  if (at) at.data.text = now.text
  doc.layout = mm.getLayout()
  doc.view = { scale: mm.view.scale, x: mm.view.x, y: mm.view.y, w: innerWidth, h: innerHeight }
}
async function saveNow() {
  if (!doc || moving || HOST?.embed) return
  if (loading) { if (dirty) saveSoon(); return }
  capture()
  if (HOST?.obsidian && !dirty) { if (doc.gone || !mark || sameDoc(doc) === mark.sig) return; dirty = true } // 没改过就不写文件，免得同步软件忙
  const was = doc, to = store, news = dirty
  if (dirty) doc.updated = Date.now()
  dirty = false
  try {
    if (news) await keepOld(was, to)
    await to.save(was)
    if (doc === was) tellHost(was)
    if (!dirty && to.kind !== 'memory') dropDraft(was.id)
    unsaved(false)
  } catch (e) {
    console.error(e); dirty = true
    unsaved(true)
    toast('这次没存上：' + (e.message || e), '再试一次', () => saveNow())
  }
}
const saveSoon = later(saveNow, 900, 3000)
const touched = () => { dirty = true; jotSoon(); saveSoon() }
// 草稿：每次改动后马上记一份，写得很快，应用突然关掉也还在
function jot() {
  if (!doc || !mm || !dirty || loading || moving) return
  capture()
  putDraft({ ...doc, kind: store.kind, at: Date.now() })
}
const jotSoon = later(jot, 120, 400)
// 关窗口、退出、切走：先把草稿当场写下，再正式存
function leave() { if (!doc) return; if ($('title') === document.activeElement) $('title').dispatchEvent(new Event('change')); jotSoon.now(); saveSoon.now() }
// 上次没来得及存的，打开时找回来
async function recover(st) {
  let n = 0
  for (const d of drafts().filter(d => d.kind === st.kind)) {
    const { kind, at, ...rest } = d
    try {
      const twin = await st.load(d.id)
      if (!twin || at > (twin.updated || 0) && sameDoc(twin) !== sameDoc(refill(rest.root, twin.root) && rest)) {
        if (!twin) refill(rest.root)
        await st.save({ ...rest, title: twin && rest.title === twin.title ? twin.title : rest.title, updated: at }); n++
      }
      if (st.kind !== 'memory') dropDraft(d.id)
    } catch (e) { console.warn('草稿没找回', e) }
  }
  return n
}
const backAgain = () => toast('上次没来得及存的内容，找回来了。')

/* 旧版本：打开后第一次改之前、每隔十分钟、一下子删掉很多时，把原来的样子留一份 */
let mark = null // 上次存好的样子 {id, sig, doc, n, kept}
const marked = (d, isNew) => { mark = { id: d.id, sig: isNew ? null : sameDoc(d), text: isNew ? null : JSON.stringify(d), n: count(d.root), kept: isNew ? Date.now() : 0 } }
async function keepOld(d, st) {
  const m = mark
  if (!m || m.id !== d.id) return
  const sig = sameDoc(d), n = count(d.root)
  if (sig === m.sig) return
  const old = m.text
  const due = Date.now() - m.kept > 6e5 || m.n - n >= 5 && n < m.n * .75
  m.sig = sig; m.text = JSON.stringify(d); m.n = n
  if (!old || !due) return
  m.kept = Date.now()
  try { await st.keep(JSON.parse(old)) } catch (e) { console.warn('旧版本没留成', e) }
}
const saveSettings = later(() => HOST?.embed || store.saveSettings(settings).catch(console.warn), 500)

// 存不上才说话；没存进 Mac 的文件夹时，“我的导图”上有个小点
function unsaved(bad) {
  $('saved').textContent = bad ? '没存上' : ''
  $('b-lib').classList.toggle('dot', store.kind !== 'disk' && !PHONE)
  $('b-lib').title = store.kind === 'disk' || PHONE ? '我的导图' : '我的导图：还没存到 Mac'
}

/* 打开的导图并排放在“我的导图”后面 */
const titleBox = h('input', { id: 'title', 'aria-label': '导图名字，点一下可以改', maxLength: 60, spellcheck: false })
let tabSig = ''
function drawTabs() {
  if (!doc) return
  if (HOST?.obsidian) settings.tabs = [{ id: doc.id, title: doc.title }] // 标签页由 Obsidian 管
  const at = settings.tabs.find(t => t.id === doc.id)
  if (at) at.title = doc.title; else settings.tabs.push({ id: doc.id, title: doc.title })
  const sig = JSON.stringify([doc.id, settings.tabs])
  if (sig === tabSig) return
  tabSig = sig
  const many = settings.tabs.length > 1
  $('tabs').replaceChildren(...settings.tabs.map(t => {
    const on = t.id === doc.id, shut = many && h('button', { type: 'button', className: 'x', title: '收起这张图，不会删除', 'aria-label': '收起 ' + t.title, html: icon('close'), onclick: e => { e.stopPropagation(); closeTab(t.id) } })
    if (on) { titleBox.value = t.title; return h('div', { className: 'tab on', role: 'tab', 'aria-selected': 'true' }, titleBox, shut) }
    return h('div', { className: 'tab', role: 'tab', tabIndex: 0, 'aria-selected': 'false', title: t.title, onclick: () => goTab(t.id), onauxclick: e => { if (e.button === 1) closeTab(t.id) }, onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) goTab(t.id) } }, h('span', {}, t.title), shut)
  }))
  tabRoom()
  $('tabs').querySelector('.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  saveSettings()
}
// 标签放不下时，旁边多一个小箭头，点开能看到全部
function tabRoom() { const t = $('tabs'), more = t.scrollWidth > t.clientWidth + 3; if ($('b-tabs').hidden === more) $('b-tabs').hidden = !more }
async function goTab(id) {
  if (busy) return toast('AI 还在画这张图，等它画完，或先点“停下”。')
  if (id === doc.id) return
  if (editor.editing()) editor.commit()
  await openDoc(id)
}
async function closeTab(id) {
  if (busy) return toast('AI 还在画这张图，等它画完，或先点“停下”。')
  const i = settings.tabs.findIndex(t => t.id === id), next = settings.tabs[i + 1] || settings.tabs[i - 1]
  if (i < 0 || !next) return
  if (id === doc.id) { await goTab(next.id); if (doc.id === id) return }
  settings.tabs = settings.tabs.filter(t => t.id !== id); past.delete(id)
  drawTabs()
}
// 文件被改名、删掉或移走的，标签也跟着变
async function cleanTabs() {
  const all = new Map((await store.list().catch(() => [])).map(d => [d.id, d.title]))
  settings.tabs = settings.tabs.filter(t => all.has(t.id) || t.id === doc?.id).map(t => ({ id: t.id, title: all.get(t.id) || t.title }))
  tabSig = ''; drawTabs()
}
// 每张图各记各的撤销，换回来还能接着撤销
const past = new Map(), plainStep = s => JSON.stringify(JSON.parse(s), (k, v) => k === 'ci' ? undefined : v)

function show(d, { enter = true, fit = false } = {}) {
  if (doc && mm && doc.id !== d.id && !loading) { past.delete(doc.id); past.set(doc.id, { h: mm.command.history, i: mm.command.activeHistoryIndex }); if (past.size > 8) past.delete(past.keys().next().value) }
  loading = true
  flight++
  doc = d
  marked(d, d.fresh); delete d.fresh
  settings.last = d.id
  drawTabs(); unsaved(false)
  document.body.classList.remove('dropping')
  if (!mm) startEngine()
  else { dress(resolve(d.look)); engineLook(resolve(d.look)) }
  mm.opt.layout = d.layout || 'mindMap'
  mm.renderer.setLayout()
  skin.still++
  const after = () => {
    skin.still--
    const v = d.view
    if (v && !fit && Math.abs(v.w - innerWidth) < 80 && Math.abs(v.h - innerHeight) < 80) { mm.view.scale = v.scale; mm.view.x = v.x; mm.view.y = v.y; mm.view.transform() } else { fitAll(0); if (PHONE) readable1() }
    if (enter) playEntrance(mm.renderer.root)
    loading = false
    fresh = sign()
    syncPanels()
    $('b-undo').disabled = $('b-redo').disabled = true
    // 接回这张图之前的撤销记录。引擎会晚一拍才记下刚打开的样子，等它记好再比
    const c = mm.command, old = past.get(d.id)
    const rejoin = n => {
      if (doc !== d || !old?.h[old.i]) return
      const cur = c.history[c.activeHistoryIndex]
      if (!cur) { if (n < 25) setTimeout(() => rejoin(n + 1), 40); return }
      if (c.history.length > 1) return // 已经又改过了，用新的
      if (plainStep(old.h[old.i]) === plainStep(cur)) { c.history = old.h; c.activeHistoryIndex = old.i; mm.emit('back_forward', old.i, old.h.length) }
    }
    rejoin(0)
  }
  mm.setData(d.root)
  mm.render(after)
  saveSettings()
  tellHost(d)
}
// 在 Obsidian 里：告诉插件现在开的是哪个文件，标签页的名字跟着变
const tellHost = d => { const n = HOST?.at && store.files?.get(d.id); if (n) HOST.at(n) }
async function openDoc(id) {
  await saveSoon.now()
  const d = await store.load(id).catch(() => null)
  if (!d) { toast('这张图打不开，文件可能被移走了。'); await cleanTabs(); return drawLib() }
  show(d)
}
async function newDoc(part, opt) {
  if (editor?.editing()) editor.commit()
  if (doc) await saveSoon.now()
  const d = make(part || blank()); d.fresh = true
  show(d, opt)
  touched()
  return d
}

/* ================= 小部件 ================= */
let toastT, undoAt = 0 // undoAt：提示里有“撤销”时记下时间，之后又改了东西就收起，免得撤错
const dropUndo = () => { if (undoAt && Date.now() - undoAt > 250) { $('toast').hidden = true; undoAt = 0 } }
function toast(msg, act, fn, act2, fn2) {
  const t = $('toast'), b = (l, f) => btn(l, () => { t.hidden = true; f() })
  t.replaceChildren(msg, ...(act ? [b(act, fn)] : []), ...(act2 ? [b(act2, fn2)] : []))
  t.hidden = false; undoAt = act === '撤销' || act === '接回去' ? Date.now() : 0
  clearTimeout(toastT)
  toastT = setTimeout(() => { t.hidden = true }, act ? 8000 : 3800)
}
// 左右面板打开时，中间还空着的范围
function roomX() {
  let L = 0, R = innerWidth
  for (const d of drawers) if (!$(d).hidden) { const b = $(d).getBoundingClientRect(); if ($(d).classList.contains('left')) L = Math.max(L, b.width + 14); else R = Math.min(R, innerWidth - b.width - 14) }
  return R - L > 200 ? [L, R] : [0, innerWidth]
}
const LOW = HOST?.obsidian ? 90 : 70 // 底部颜色条占的高度
function float(p, r, above) {
  p.style.left = '0'; p.style.top = '0'
  const w = p.offsetWidth, H = p.offsetHeight
  let y = above ? r.top - H - 12 : r.bottom + 10
  if (above && y < 74) y = r.bottom + 14
  if (y + H > innerHeight - (above ? LOW : 8)) y = r.top - H - 10
  y = Math.max(above ? 74 : 8, Math.min(innerHeight - (above ? LOW : 8) - H, y))
  const [L, R] = above ? roomX() : [0, innerWidth]
  p.style.left = Math.max(L + 10, Math.min(R - w - 10, (r.left + r.right) / 2 - w / 2)) + 'px'
  p.style.top = y + 'px'
}
const closePop = () => { $('pop').hidden = true; panel = null; $('framebox').hidden = true }
// 弹窗比窗口高时，下边缘淡出，提示还能往下滚
const cut = () => { const p = $('pop'); p.classList.toggle('cut', p.scrollHeight - p.scrollTop - p.clientHeight > 6) }
// 从节点小条上打开的弹窗：不盖住节点和小条，也不压到底部的颜色条；实在放不下就变矮，在里面滚
function floatBeside(p, keep) {
  p.style.left = p.style.top = '0'; p.style.maxHeight = ''
  const w = p.offsetWidth, H = p.offsetHeight, G = 10, floor = innerHeight - 8, foot = $('foot').offsetHeight && !acts ? innerHeight - LOW : floor
  const k = { l: Math.max(keep.left, 0), r: Math.min(keep.right, innerWidth), t: Math.max(keep.top, 8), b: Math.min(keep.bottom, floor) }
  const midX = Math.max(8, Math.min(innerWidth - w - 8, (k.l + k.r) / 2 - w / 2)), midY = b => Math.max(8, Math.min(b - H, (k.t + k.b) / 2 - H / 2))
  const put = (x, y, max) => { p.style.left = x + 'px'; p.style.top = y + 'px'; if (max) p.style.maxHeight = max + 'px' }
  if (k.b + G + H <= foot) return put(midX, k.b + G)
  if (k.t - G - H >= 8) return put(midX, k.t - G - H)
  for (const b of [foot, floor]) if (H <= b - 8) {
    if (k.r + G + w <= innerWidth - 8) return put(k.r + G, midY(b))
    if (k.l - G - w >= 8) return put(k.l - G - w, midY(b))
  }
  if (k.b + G + H <= floor) return put(midX, k.b + G)
  // 四面都不够高：挑最宽松的一面，矮一点，里面能滚
  const below = floor - k.b - G, above = k.t - G - 8
  if (k.r + G + w <= innerWidth - 8) return put(k.r + G, 8, floor - 8)
  if (k.l - G - w >= 8) return put(k.l - G - w, 8, floor - 8)
  if (Math.max(below, above) >= 170) return below >= above ? put(midX, k.b + G, below) : put(midX, 8, above)
  put(innerWidth - w - 8, Math.max(8, floor - H), floor - 8)
}
function pop(rect, kids, cls = '') {
  const p = $('pop')
  p.className = 'pop ' + cls
  p.replaceChildren(...kids.flat().filter(Boolean))
  p.hidden = false
  p.style.maxHeight = ''
  panel = null
  $('framebox').hidden = true
  float(p, rect)
  p.scrollTop = 0; cut()
}
const menu = items => items.filter(Boolean).map(i => i === '-' ? h('hr') : i && h('button', { type: 'button', disabled: i[3] === false, onclick: () => { closePop(); i[1]() } }, h('span', {}, i[0]), i[2] ? h('kbd', {}, i[2]) : ''))
function dialog(...kids) {
  const d = $('dlg')
  d.replaceChildren(...kids.flat().filter(Boolean))
  if (!d.open) d.showModal()
  return d
}
const closeDialog = () => $('dlg').close()
const ask = (title, text, yes) => new Promise(ok => {
  let v = false
  dialog(h('h2', {}, title), h('p', {}, text), h('div', { className: 'act' }, btn('先不要', closeDialog), btn(yes, () => { v = true; closeDialog() }, 'pri')))
  $('dlg').addEventListener('close', () => ok(v), { once: true })
})

/* ================= 节点工具条 ================= */
const picked = () => active().filter(n => n.group)
const union = list => list.map(screenRect).reduce((a, r) => ({ left: Math.min(a.left, r.left), top: Math.min(a.top, r.top), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom) }))
// 加一个节点。手机上加完就打开键盘，直接写
function sprout(cmd) {
  const was = one()?.uid
  mm.execCommand(cmd)
  if (PHONE) setTimeout(() => { if (one() && one().uid !== was) editor.edit() }, 160)
}
// Obsidian 里：节点文字或备注里的第一个双链
const linkIn = n => HOST?.openNote && n && /\[\[([^\]|]+)/.exec(n.getData('text') + '\n' + (n.getData('note') || ''))?.[1].trim()
function placeBar() {
  const bar = $('nodebar'), list = picked(), n = list[0], many = list.length > 1
  if (!n || editor?.editing() || busy || document.body.classList.contains('showing')) { bar.hidden = true; return }
  const r = union(list), [L, R] = roomX()
  if (!PHONE && (r.right < L + 12 || r.left > R - 12 || r.bottom < 60 || r.top > innerHeight - 40)) { bar.hidden = true; return }
  const kind = many ? 'many' : n.isRoot ? 'root' : n.isGeneralization ? 'sum' : 'one', look = kind + (many || !linkIn(n) ? '' : '+')
  if (bar.hidden || bar.dataset.kind !== look) {
    bar.dataset.kind = look
    bar.replaceChildren(...[
      many ? h('button', { type: 'button', className: 'glow', onclick: () => ringUp() }, '框在一起') : h('button', { type: 'button', className: 'glow', onclick: e => aiMenu(e.currentTarget) }, 'AI 往下想'),
      PHONE && !many && btn('改字', () => editor.edit()),
      !many && h('button', { type: 'button', title: '加下级 Tab', html: icon('child') + (PHONE ? '下级' : ''), onclick: () => sprout('INSERT_CHILD_NODE') }),
      kind === 'one' && h('button', { type: 'button', title: '加同级 回车', html: icon('sib') + (PHONE ? '同级' : ''), onclick: () => sprout('INSERT_NODE') }),
      PHONE && kind !== 'root' && h('button', { type: 'button', title: '删除', html: icon('del'), onclick: () => removePicked() }),
      h('button', { type: 'button', id: 'n-bold', title: '加粗 ⌘B', onclick: () => run.bold() }, 'B'),
      kind === 'one' || many ? h('button', { type: 'button', id: 'n-todo', title: '待办 ⌘D', html: icon('todo'), onclick: () => flipTodo() }) : null,
      ...[['text', '文字'], ['color', '颜色'], kind !== 'sum' && ['line', '连线'], ['frame', '外框']].filter(Boolean).map(([k, t]) => btn(t, () => panel?.kind === k ? closePop() : openPanel(k))),
      !many && btn('表情', e => emojiPop(e.currentTarget)),
      !many && linkIn(n) && btn('打开笔记', () => HOST.openNote(linkIn(one()))),
      !many && h('button', { type: 'button', title: '备注', html: icon('note'), onclick: () => noteEditor(one()) }),
      h('button', { type: 'button', title: '更多', html: icon('more'), onclick: e => nodeMenu(e.currentTarget.getBoundingClientRect(), picked()[0]) })
    ].filter(Boolean))
    bar.querySelectorAll('button').forEach(b => { if (b.title) b.setAttribute('aria-label', b.title) })
    bar.hidden = false
  }
  $('n-bold').classList.toggle('on', list.every(isBold))
  $('n-todo')?.classList.toggle('on', list.every(n => isTodo(n.nodeData.data)))
  bar.style.maxWidth = R - L - 20 + 'px'
  bar.classList.toggle('tight', R - L < 640)
  float(bar, r, true)
}
const isBold = n => n.getStyle('fontWeight') === 'bold'
const swatch = (c, on, sel) => h('button', { type: 'button', className: 'sw' + (sel ? ' sel' : ''), style: `--c:${c}`, 'aria-label': '颜色 ' + c, onclick: on })
const custom = (v, on) => h('label', { className: 'sw cust', title: '自己挑颜色' }, h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff', 'aria-label': '自己挑颜色', onchange: e => on(e.target.value) }))
const clear = (label, on) => h('button', { type: 'button', className: 'sw none', title: '恢复', 'aria-label': label, onclick: on })
const byId = ids => ids.map(id => mm.renderer.findNodeByUid(id)).filter(Boolean)
// 一次改几个节点，撤销时也是一步
function batch(f) {
  mm.command.pause()
  try { f() } finally { mm.command.recovery(); mm.command.addHistory() }
}
// 改节点自己的样子。whole：分支颜色会带着下级一起变，要整张重画
function dressNodes(ids, data, whole) {
  if (editor.editing()) editor.commit()
  batch(() => ids.forEach(id => {
    const n = mm.renderer.findNodeByUid(id)
    if (n) return mm.execCommand('SET_NODE_DATA', n, typeof data === 'function' ? data(n) : data)
    const d = dataOf(id)?.data // 收起来的下级，屏幕上没有，直接改数据
    if (d) Object.assign(d, typeof data === 'function' ? data({ getStyle: k => d[k] ?? { fontSize: 15, fontWeight: 'normal' }[k], getData: k => d[k] }) : data)
  }))
  const after = () => { refreshPanel(); placeBar(); editor.arm() }
  if (whole) { const on = active().map(n => n.uid); redraw(() => { byId(on).forEach(m => mm.renderer.addNodeToActiveList(m)); mm.renderer.emitNodeActiveEvent(); after() }) } else mm.render(after)
}

/* 待办：加上或去掉勾选框、打勾 */
const setTodo = (ids, v) => dressNodes(ids, { todo: v })
function flipTodo() {
  const l = picked().filter(n => !n.isRoot && !n.isGeneralization)
  if (!l.length) return toast('先选中一个节点，再加待办。')
  const all = l.every(n => isTodo(n.nodeData.data))
  setTodo(all ? l.map(n => n.uid) : l.filter(n => !isTodo(n.nodeData.data)).map(n => n.uid), all ? undefined : 0)
}
function tickTodo(ids) {
  if (busy) return toast('AI 还在画这张图，等它画完再打勾。')
  const on = ids.some(id => dataOf(id)?.data.todo !== 1)
  setTodo(ids, on ? 1 : 0)
  if (on) ids.slice(0, 3).forEach(id => setTimeout(() => whenNode(id, n => sparkle(n, 16, 3)), 60))
}
// ⌘D：没有框就加上，有框就打勾或取消
function todoKey() {
  const l = picked().filter(n => !n.isRoot && !n.isGeneralization)
  if (l.length && l.every(n => isTodo(n.nodeData.data))) tickTodo(l.map(n => n.uid)); else flipTodo()
}

/* 弹窗：文字、颜色、外框。改完不收起，可以接着调 */
let panel = null
function openPanel(kind, ids = picked().map(n => n.uid), key) {
  if (!ids.length && !key) return
  if (editor.editing()) editor.commit()
  closePop()
  panel = { kind, ids, key }
  const p = $('pop')
  p.className = 'pop panel'
  p.hidden = false
  refreshPanel()
  p.scrollTop = 0
  seatPanel()
}
function refreshPanel() {
  if (!panel || $('pop').hidden) return
  const list = byId(panel.ids), p = $('pop'), top = p.scrollTop
  if (panel.link ? !links.active() : panel.key ? !frames.get(panel.key) : !list.length) return closePop()
  panel.sig = panelSig()
  // 正在字号框里打字时不要换掉它
  const at = document.activeElement, keep = at?.type === 'range' && p.contains(at) ? at.id : ''
  if (['n-size', 'l-word'].includes(at?.id) && p.contains(at)) return
  p.replaceChildren(...PANELS[panel.kind](list).flat(3).filter(Boolean))
  if (keep) $(keep)?.focus({ preventScroll: true })
  p.scrollTop = top
  cut()
  settlePanel()
}
// 线的面板：挑一个最少挡住线和字的位置
function seatByLine(p) {
  const a = links.active(); if (!a) return
  const q = a.path.node, m = q.getScreenCTM(), L = q.getTotalLength(), b = links.box(), pts = Array.from({ length: 41 }, (_, i) => { const c = q.getPointAtLength(L * i / 40).matrixTransform(m); return [c.x, c.y, 1] })
  if (b?.width) pts.push([(b.left + b.right) / 2, (b.top + b.bottom) / 2, 12], [b.left, b.top, 6], [b.right, b.bottom, 6])
  for (const n of [a.from, a.to]) { const v = mm.view; if (!n.gid) pts.push([(n.left + n.width / 2) * v.scale + v.x, (n.top + n.height / 2) * v.scale + v.y, 4], [n.left * v.scale + v.x, n.top * v.scale + v.y, 2], [(n.left + n.width) * v.scale + v.x, (n.top + n.height) * v.scale + v.y, 2]) }
  p.style.left = p.style.top = '0'; p.style.maxHeight = ''
  const w = p.offsetWidth, H = Math.min(p.offsetHeight, innerHeight - 140), xs = pts.map(c => c[0]), ys = pts.map(c => c[1]), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), z = Math.max(...ys), cx = (l + r) / 2, cy = (t + z) / 2
  const fx = x => Math.max(8, Math.min(innerWidth - w - 8, x)), fy = y => Math.max(64, Math.min(innerHeight - 70 - H, y))
  const spots = [[cx - w / 2, z + 22], [cx - w / 2, t - H - 22], [r + 22, cy - H / 2], [l - w - 22, cy - H / 2], [8, 64], [innerWidth, 64], [8, innerHeight], [innerWidth, innerHeight]].map(([x, y]) => [fx(x), fy(y)])
  const cost = ([x, y]) => pts.reduce((s, [a, b, k]) => s + (a > x - 16 && a < x + w + 16 && b > y - 16 && b < y + H + 16 ? k : 0), 0) + Math.hypot(x + w / 2 - cx, y + H / 2 - cy) / 4000
  const [x, y] = spots.reduce((a, b) => cost(b) < cost(a) ? b : a)
  p.style.left = x + 'px'; p.style.top = y + 'px'; p.style.maxHeight = H + 'px'
}
function seatPanel() {
  if (!panel) return
  const p = $('pop'), top = p.scrollTop, bar = $('nodebar')
  if (panel.link) seatByLine(p); else if (panel.key) { const r = frameRect(panel.key); floatBeside(p, { left: r.left - 22, right: r.right + 22, top: r.top - 22, bottom: r.bottom + 50 }) } else {
    const list = byId(panel.ids)
    if (!list.length) return
    const r = union(list)
    if (!bar.hidden) { const b = bar.getBoundingClientRect(); r.left = Math.min(r.left, b.left); r.right = Math.max(r.right, b.right); r.top = Math.min(r.top, b.top); r.bottom = Math.max(r.bottom, b.bottom) }
    floatBeside(p, r)
  }
  p.scrollTop = top
  cut()
}
// 字变大后节点可能钻到弹窗下面：等手停下来再挪开
const settlePanel = later(() => {
  if (!panel || panel.key || panel.link || $('pop').hidden) return
  const p = $('pop').getBoundingClientRect(), hit = r => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top
  if (byId(panel.ids).some(n => hit(screenRect(n))) || hit($('nodebar').getBoundingClientRect()) || p.bottom > innerHeight - 4 || p.right > innerWidth - 4) seatPanel()
}, 700)
addEventListener('resize', () => { if (panel) setTimeout(() => { placeBar(); seatPanel() }, 60) })

const choose = (opts, cur, on, cls = '') => h('div', { className: 'seg ' + cls }, opts.map(([v, t]) => btn(t, () => on(v), v === cur ? 'sel' : '')))
const same = (list, f) => { if (!list.length) return; const v = f(list[0]); return list.every(n => f(n) === v) ? v : undefined }
const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 60, 80]
const fontButtons = (cur, on) => h('div', { className: 'seg fonts' }, FONTS.map(f => {
  const here = hasFont(f.id), b = btn(f.name, () => { on(f.id); if (!here) toast(`这台 Mac 上没有${f.name}，先用苹方代替。可以去“字体册”里找找，装好再重开应用。`) }, f.id === cur ? 'sel' : '')
  b.style.fontFamily = f.css.replace(/"/g, "'")
  if (!here) b.append(h('small', {}, '没装'))
  return b
}))
const FRAME_W = [[2.5, '细'], [5, '适中'], [8, '粗'], [12, '特粗']]
const dash = w => `${w * 2.4 + 1},${w * 1.8 + 1.5}`
const frameStyle = c => ({ strokeColor: c, textFill: c, color: readable(c), strokeWidth: 2.5, strokeDasharray: dash(2.5) })
const ownFrame = id => { for (const f of frames.all().values()) if (f.marks.some(m => m.data.uid === id)) return f }
const framesOn = ids => [...new Map(ids.map(ownFrame).filter(Boolean).map(f => [f.key, f])).values()]
// 改外框都走这里：一步撤销，马上重画
function editFrames(f) {
  let out
  batch(() => { out = f() })
  frames.draw(); refreshPanel(); editor.arm()
  return out
}
// 把选中的节点圈成一个框，不管它们挨不挨着
function ringUp(list = picked()) {
  const nodes = list.filter(n => !n.isGeneralization)
  if (!nodes.length) return toast('小结不能单独加外框，选普通节点。')
  const old = framesOn(nodes.map(n => n.uid)), color = old[0]?.data.strokeColor || branchColor(nodes.find(n => !n.isRoot) || nodes[0])
  const key = editFrames(() => {
    const k = frames.add(nodes.map(n => n.uid), old[0] ? { ...frameStyle(color), ...old[0].data, text: old[0].data.text || '' } : frameStyle(color)), g = frames.get(k).data.groupId
    // 原来的框并进来了，标注也跟过来
    for (const f of old) { if (!frames.get(f.key)) { links.rename(f.data.groupId, g); free.caps(f.data.groupId).forEach(t => { t.data.cap = { ...t.data.cap, g } }) } }
    return k
  })
  openFrame(key)
}
function openFrame(key) {
  if (!frames.get(key) || mode) return
  if (editor.editing()) editor.commit()
  mm.execCommand('CLEAR_ACTIVE_NODE'); held = ''
  openPanel('frame', [], key)
  seatFrameBox(); seatPanel()
}
const setFrame = (keys, change) => editFrames(() => keys.forEach(k => frames.style(k, change)))
// 框换颜色，标注跟着换；标注自己另挑过颜色的不动
function hueFrame(keys, c) {
  let any = false
  editFrames(() => keys.forEach(k => {
    const f = frames.get(k)
    capsOf(k).forEach(t => { if (t.data.branchColor === f.data.strokeColor) { t.data.branchColor = c; any = true } })
    frames.style(k, { strokeColor: c, textFill: c, color: readable(c) })
  }))
  if (any) redraw(() => { trackFrame(); editor.arm() })
}
function dropFrame(keys) {
  let any = false
  editFrames(() => keys.forEach(k => {
    // 标注跟着框一起删；标注下面还记了东西的，留下来当独立主题
    capsOf(k).forEach(t => { any = true; if (t.children?.length) delete t.data.cap; else { const l = mm.renderer.renderTree.children; l.splice(l.indexOf(t), 1) } })
    links.rename(frames.get(k).data.groupId); frames.drop(k)
  }))
  if (panel?.key) closePop()
  if (any) mm.render()
}
/* 外框的标注：挂在框外面的小节点，有一条线指着框。能拖走、改样子、加下级，框搬家它也跟着 */
const capsOf = key => { const f = frames.get(key); return f?.data.wide ? free.caps(f.data.groupId) : [] }
function addNote(key, text) {
  key = wideKey(key)
  const f = frames.get(key), g = f.data.groupId, id = uid(), cap = free.room(g, text ? 40 + text.length * 16 : 96, 44)
  if (!cap) return toast('框里的节点收起来了，先展开，再加标注。')
  closePop()
  mm.renderer.clearActiveNodeList()
  batch(() => {
    if (text) frames.style(key, { text: '' })
    mm.renderer.renderTree.children.push({ ...(text ? {} : { inserting: true }), data: { text: text || '标注', uid: id, expand: true, branchColor: hex6(f.data.strokeColor), fontSize: 15, free: { x: 0, y: 0 }, cap }, children: [] })
  })
  mm.render()
}
// 外框也能连线：从框连出去，或者连到框的边线上。老式的框先换成新式
function wideKey(key) { const f = frames.get(key); if (!f || f.data.wide) return key; return editFrames(() => frames.refill(key, frames.inside(f))) }
const landOn = (key, e) => { key = wideKey(key); links.land(key.slice(1), e) }
const LINKTIP = '再点一下要连到的节点，或者点外框的边线。'
function linkFrom(key) { key = wideKey(key); closePop(); links.start(key.slice(1)); toast(LINKTIP) }
const hex6 = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#0984e3'
// 从框里拿出来，或放进去
function moveIn(key, ids, put) {
  const f = frames.get(key), set = frames.inside(f)
  ids.forEach(id => put ? set.add(id) : set.delete(id))
  if (!set.size) { toast('框里至少要留一个节点。不要这个框，就点“删掉外框”。'); return key }
  const next = editFrames(() => frames.refill(key, set))
  if (panel?.key === key) panel.key = next
  refreshPanel(); trackFrame()
  return next
}

/* 选中的外框：四周有八个圆点，拖着能把更多节点圈进来，或让出去 */
const layoutRect = b => { const v = mm.view; return { left: b.l * v.scale + v.x, top: b.t * v.scale + v.y, right: b.r * v.scale + v.x, bottom: b.b * v.scale + v.y } }
const frameRect = key => { const b = frames.box(key); return b ? layoutRect(b) : { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 2, bottom: innerHeight / 2 } }
const putBox = (e, r) => Object.assign(e.style, { left: r.left + 'px', top: r.top + 'px', width: r.right - r.left + 'px', height: r.bottom - r.top + 'px' })
let pulling = false
function seatFrameBox() {
  const b = $('framebox')
  if (pulling) return
  if (!panel?.key || !frames?.box(panel.key)) { b.hidden = true; return }
  seatBoxAt(frameRect(panel.key)); b.hidden = false
}
// 圆点放在框外面一点，不挡住框里靠边的节点
const seatBoxAt = r => {
  const b = $('framebox'), q = { left: r.left - 11, top: r.top - 11, right: r.right + 11, bottom: r.bottom + 11 }, fit = (v, a, z) => Math.max(a, Math.min(z, v))
  putBox(b, q)
  // 框比窗口还大时，搬动钮留在看得见的地方
  Object.assign(b.lastElementChild.style, { left: fit((Math.max(q.left, 0) + Math.min(q.right, innerWidth)) / 2, 30, innerWidth - 30) - q.left + 'px', top: fit(q.bottom, 70, innerHeight - 120) - q.top + 'px' })
}
const panelSig = () => { const f = panel?.key && frames.get(panel.key); return f ? JSON.stringify([f.data, f.marks.length]) : '' }
// 撤销、移动节点之后，框和弹窗跟上
function trackFrame() {
  if (!panel?.key) return
  if (!frames.get(panel.key) || !frames.box(panel.key)) return closePop() // 没了，或跟着分支收起来了
  if (panel.sig !== panelSig()) refreshPanel()
  seatFrameBox()
}
const midIn = (r, q) => { const x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2; return x > r.left && x < r.right && y > r.top && y < r.bottom }
const glow = f => frames.visible().forEach(v => { if (!v.sum) v.node.group.node.classList.toggle('willin', !!f && f(v)) })
// 拖圆点：盖住的节点收进来，让出去的放掉；没碰到节点就只是变大变小
function pullFrame(e) {
  const dir = e.target.closest?.('[data-d]')?.dataset.d
  if (!dir || e.button) return
  e.preventDefault(); e.stopPropagation()
  if (dir === 'move') return dragFrame(panel.key, e)
  const key = panel.key, was = frameRect(key), core = layoutRect(frames.core(key)), k = mm.view.scale, r = { ...was }, x0 = e.clientX, y0 = e.clientY, box = $('framebox'), set = frames.inside(frames.get(key))
  pulling = true
  $('pop').hidden = true; box.classList.add('live')
  const least = 4 * k
  // 挂在这个框上的标注不算框里的内容
  const mine = new Set()
  capsOf(key).forEach(c => frames.branch(c.data.uid).forEach(id => mine.add(id)))
  // 只看圆点拖过的那一片：新盖住的收进来，让出去的放掉，原来绕开的照旧绕开
  const will = v => { if (mine.has(v.id)) return false; const q = layoutRect(v.box), now = midIn(r, q), before = midIn(was, q); return now && !before ? true : !now && before ? false : set.has(v.id) }
  const move = m => {
    const dx = m.clientX - x0, dy = m.clientY - y0
    if (dir.includes('w')) r.left = Math.min(was.left + dx, r.right - 20)
    if (dir.includes('e')) r.right = Math.max(was.right + dx, r.left + 20)
    if (dir.includes('n')) r.top = Math.min(was.top + dy, r.bottom - 20)
    if (dir.includes('s')) r.bottom = Math.max(was.bottom + dy, r.top + 20)
    seatBoxAt(r); glow(will)
  }
  const end = m => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true)
    pulling = false; box.classList.remove('live'); glow()
    $('pop').hidden = false
    if (m.type !== 'pointerup' || Math.hypot(m.clientX - x0, m.clientY - y0) < 3) { seatFrameBox(); return seatPanel() }
    const next = new Set(set), old = pads(frames.get(key).data.pad), n = v => Math.round(Math.max(v, least) / k * 10) / 10
    let got = 0, lost = 0
    frames.visible().forEach(v => {
      if (v.sum) return
      const w = will(v)
      if (w === set.has(v.id)) return
      w ? got++ : lost++
      // 收起来的节点，看不见的下级跟着它走
      const ids = v.node.getData('expand') === false ? frames.branch(v.id) : [v.id]
      ids.forEach(id => w ? next.add(id) : next.delete(id))
    })
    if (!next.size) { toast('框里至少要留一个节点。不要这个框，就点“删掉外框”。'); seatFrameBox(); return seatPanel() }
    // 收了新节点或放掉几个：拖的那几边重新贴着节点。没碰到节点：就是把框拉大拉小
    if (got || lost) {
      const pad = { ...old }
      for (const [d, side] of [['w', 'l'], ['e', 'r'], ['n', 't'], ['s', 'b']]) if (dir.includes(d)) pad[side] = DEFAULT_PAD
      padFrame(pad, seatPanel, next)
      return toast(got && lost ? `放进 ${got} 个，拿出 ${lost} 个。` : got ? `放进 ${got} 个节点。` : `拿出 ${lost} 个节点。`, '撤销', () => run.undo())
    }
    padFrame({ l: dir.includes('w') ? n(core.left - r.left) : old.l, r: dir.includes('e') ? n(r.right - core.right) : old.r, t: dir.includes('n') ? n(core.top - r.top) : old.t, b: dir.includes('s') ? n(r.bottom - core.bottom) : old.b }, seatPanel)
  }
  addEventListener('pointermove', move, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true)
}
function padFrame(pad, done, set) {
  let key = panel.key
  const f = frames.get(key), plain = !pad || 'ltrb'.split('').every(s => Math.abs(pad[s] - DEFAULT_PAD) < 1)
  batch(() => {
    if (set || !f.data.wide) key = frames.refill(key, set || frames.inside(f)) // 老式的框换成新式，才拉得动
    frames.style(key, { pad: plain ? undefined : pad })
  })
  panel.key = key
  mm.render(() => { frames.draw(); refreshPanel(); seatFrameBox(); done?.(); editor.arm() })
}
// 按住外框的边线或搬动钮拖：里面的节点一起走
let pressed = null
function grabFrame(key, e, edge) {
  if (e.button || mode || acts || busy || links.linking() || e.shiftKey || plusKey(e)) return
  if (!edge && pressed !== key) return
  e.preventDefault(); e.stopPropagation()
  dragFrame(key, e, true)
}
function dragFrame(key, e, fromLine) {
  const f = frames.get(key), ids = frames.inside(f), x0 = e.clientX, y0 = e.clientY, k = mm.view.scale
  if (editor.editing()) editor.commit()
  const list = frames.visible().filter(v => ids.has(v.id) && !v.node.isRoot), nodes = list.map(v => v.node)
  if (nodes.length) byId(capsOf(key).map(c => c.data.uid)).forEach(c => { const go = n => { if (!nodes.includes(n)) nodes.push(n); n.children.forEach(go) }; if (!c._ghost) go(c) })
  const was = nodes.map(n => [n.left, n.top])
  const redo = new Set(nodes.flatMap(n => [n, n.parent]).filter(n => n && !n.isGeneralization))
  let dx = 0, dy = 0, on = false
  const inner = [...frames.all().values()].filter(g => g.key === key || [...frames.inside(g)].every(id => ids.has(id))).map(g => frames.group(g.key)).filter(Boolean)
  const paint = () => {
    nodes.forEach((n, i) => { n.group.node.style.translate = `${dx}px ${dy}px`; n.left = was[i][0] + dx; n.top = was[i][1] + dy })
    skin.still++; redo.forEach(n => n.renderLine()); skin.still--
    nodes.forEach((n, i) => { n.left = was[i][0]; n.top = was[i][1] })
    inner.forEach(g => { g.style.translate = `${dx}px ${dy}px` })
  }
  let raf = 0
  const move = m => {
    m.preventDefault()
    if (!on) {
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return
      if (!nodes.length) return stop()
      on = pulling = true; $('pop').hidden = true; $('framebox').hidden = true; $('nodebar').hidden = true
      nodes.forEach(n => n.group.node.getAnimations().forEach(a => a.finish()))
      document.body.classList.add('moving'); mm.associativeLine.onNodeDragging()
    }
    dx = (m.clientX - x0) / k; dy = (m.clientY - y0) / k
    raf ||= requestAnimationFrame(() => { raf = 0; if (on) paint() })
  }
  const stop = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true); document.body.classList.remove('moving'); mm.associativeLine.onNodeDragend() }
  const end = m => {
    stop(); cancelAnimationFrame(raf)
    if (!on) return
    pulling = false; on = false
    if (m.type !== 'pointerup') { dx = dy = 0; paint(); return openFrame(key) }
    // 松手的这一下不要当成点击
    const eat = c => { c.stopPropagation(); c.preventDefault() }
    addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 50)
    // 整组一起避开别的节点，里面的相对位置不变
    const mine = new Set(nodes), own = nodes.map((n, i) => ({ l: was[i][0] + dx, t: was[i][1] + dy, r: was[i][0] + dx + n.width, b: was[i][1] + dy + n.height }))
    const rest = frames.visible().filter(v => !mine.has(v.node)).map(v => v.box), q = frames.box(key)
    // 框的边线也别压到旁边的节点（本来就绕着别人走的框，只看节点）
    if (q && !rest.some(o => o.l < q.r && o.r > q.l && o.t < q.b && o.b > q.t)) own.push({ l: q.l + dx, t: q.t + dy, r: q.r + dx, b: q.b + dy })
    const [ax, ay] = dodge(own, rest, 7)
    batch(() => free.push(ids, dx + ax, dy + ay))
    skin.still++
    mm.render(() => { skin.still--; frames.draw(); openFrame(key) })
  }
  addEventListener('pointermove', move, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true)
}

/* 删除：选中的节点、外框或关联线，都用同一个键 */
function removePicked() {
  if (busy) return
  const al = mm.associativeLine, list = active()
  if (!list.length) { if (panel?.key) dropFrame([panel.key]); else if (al.activeLine) { al.removeLine(); closePop() } return }
  const top = list.find(n => n.isRoot)
  if (top) {
    if (list.length === 1) return toast('中心主题删不掉。想从头来，就新建一张图。')
    mm.renderer.removeNodeFromActiveList(top)
  }
  closePop()
  mm.execCommand('REMOVE_NODE')
}
// 在能打字的地方按删除键，是删字
const wording = t => t?.matches?.('textarea,select,[contenteditable]:not(.node-edit),input:not([type=color]):not([type=checkbox]):not([type=range])')
function deleteKey(e) {
  if ($('dlg').open || wording(e.target)) return false
  if (editor.editing()) {
    // 字已经删空了，再按一下就删掉这个节点（有下级的不删）
    const n = one()
    if (e.repeat || !n || n.isRoot || n.nodeData.children?.length || editor.words()) return false
    editor.commit(); removePicked(); toast('空的节点删掉了。', '撤销', () => run.undo())
    return true
  }
  if (!e.repeat) removePicked()
  return true
}

/* 独立主题：念头先放在旁边，之后再拖进分支 */
const toLayout = (x, y) => { const v = mm.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale] }
// 在屏幕上这一点放主题；没给内容就放个新的，直接打字
function addLoose(x, y, list) {
  if (editor.editing()) editor.commit()
  closePop()
  const [lx, ly] = toLayout(x, y), fresh = !list
  list ||= [{ inserting: true, data: { text: '新想法', uid: uid(), expand: true }, children: [] }]
  mm.renderer.clearActiveNodeList()
  batch(() => list.forEach((d, i) => { d.data.free = free.spotAt(lx - (fresh ? 24 : 0), ly + i * 74); mm.renderer.renderTree.children.push(d) }))
  mm.render()
  if (!fresh) whenNode(list[0].data.uid, n => { mm.renderer.addNodeToActiveList(n); mm.renderer.emitNodeActiveEvent(n) })
}
// 拖到空白处松手：独立主题换个地方；分支里的节点停在那里，线还连着上级
function dropLoose(list, x, y) {
  list = list.filter(n => !n.isRoot)
  const first = list[0], v = mm.view, m = mm.drag
  if (!first) return
  const top = n => free.has(n) && n.layerIndex === 1, dx = x - first.left, dy = y - first.top
  if (Math.hypot(dx, dy) * v.scale < 8) return mm.render()
  // 松手的地方在某个外框里，就顺便放进那个框
  const t = m.drawTransform, key = frames.hit((m.mouseMoveX - t.translateX) / t.scaleX, (m.mouseMoveY - t.translateY) / t.scaleY), f = key && frames.get(key)
  const inside = f && frames.inside(f), join = f ? list.filter(n => !inside.has(n.uid) && !n.nodeData.data.cap) : [], ids = list.map(n => n.uid)
  batch(() => {
    list.forEach(n => {
      if (top(n) && n.nodeData.data.cap) free.seat(n, n.left + dx, n.top + dy + n.height / 2)
      else if (top(n)) n.nodeData.data.free = free.spotAt(n.left + dx, n.top + dy + n.height / 2)
      else free.park(n, n.left + dx, n.top + dy)
    })
    if (join.length) { join.forEach(n => frames.branch(n.uid).forEach(id => inside.add(id))); frames.refill(key, inside) }
  })
  const parked = list.filter(n => !top(n) && n.nodeData.data.shift)
  mm.render(() => { mm.renderer.clearActiveNodeList(); byId(ids).forEach(n => mm.renderer.addNodeToActiveList(n)); mm.renderer.emitNodeActiveEvent() })
  if (join.length) toast('放进这个外框了。', '拿出来', () => { if (frames.get(key) || frames.all().size) { const k = framesHolding(join[0].uid, f.data.groupId); if (k) moveIn(k, join.flatMap(n => [...frames.branch(n.uid)]), false) } })
  else if (parked.length) toast('停在这里了，线还连着。', '放回原位', () => putBack(parked.map(n => n.uid)), '拆成独立主题', () => { const l = byId(parked.map(n => n.uid)); if (l.length) moveLoose(l, n => [n.left, n.top + n.height / 2]) })
}
const joined = n => { const t = String(n?.getData('text') || '').replace(/\s+/g, ' ').slice(0, 12); setTimeout(() => toast(`接到“${t}”后面了。`, '撤销', () => run.undo()), 80) }
const framesHolding = (id, gid) => [...frames.all().values()].find(f => frames.inside(f).has(id) && (!gid || f.data.groupId === gid))?.key || frames.around(id)[0]?.key
// 挪过的节点回到自动排的位置；不给名单就是整张图
const anyParked = (t = mm.renderer.renderTree) => !!t.children?.some(c => c.data.shift || anyParked(c))
function putBack(ids) {
  const set = ids && new Set(ids), go = n => { if (n.data.shift && (!set || set.has(n.data.uid))) delete n.data.shift; n.children?.forEach(go) }
  batch(() => go(mm.renderer.renderTree))
  mm.render(() => { refreshPanel(); placeBar(); editor.arm() })
}
function moveLoose(list, at) {
  const root = mm.renderer.renderTree, split = list.some(n => !(free.has(n) && n.layerIndex === 1)), ids = list.map(n => n.uid)
  batch(() => list.forEach((n, i) => {
    const d = n.nodeData, up = n.parent.nodeData.children, k = up.indexOf(d)
    if (k >= 0 && n.parent.nodeData !== root) up.splice(k, 1)
    if (n.parent.nodeData !== root || k < 0) root.children.push(d)
    d.data.free = free.spotAt(...at(n, i)); delete d.data.shift
    if (n.parent.nodeData !== root) delete d.data.dir
  }))
  free.tidy(root); mm.mindMapLayoutPro?.updateNodeTree(root)
  mm.render(() => { mm.renderer.clearActiveNodeList(); byId(ids).forEach(n => mm.renderer.addNodeToActiveList(n)); mm.renderer.emitNodeActiveEvent() })
  if (split) toast(list.length > 1 ? '拆成独立主题了。' : `“${String(first(list).getData('text')).replace(/\s+/g, ' ').slice(0, 12)}”拆成独立主题了。`, '接回去', run.undo)
}
const first = l => l[0]
const splitOff = n => moveLoose([n], () => { const b = spread([mm.renderer.root]); return [n.left, b.b + 70] })
function joinCentre(n) {
  const root = mm.renderer.renderTree
  batch(() => { delete n.nodeData.data.free; delete n.nodeData.data.shift })
  free.tidy(root); mm.mindMapLayoutPro?.updateNodeTree(root)
  mm.render()
}

/* 临时状态：拉一个框选节点 */
let mode = null
function setMode(m) {
  mode = m
  document.body.classList.toggle('aiming', !!m)
  $('hint').hidden = !m
  $('b-box').classList.toggle('on', m?.type === 'box')
  if (!m) return glow()
  if (editor.editing()) editor.commit()
  closePop(); mm.execCommand('CLEAR_ACTIVE_NODE'); held = ''
  $('hint').replaceChildren(h('span', {}, '按住鼠标，拉一个框，碰到的节点都会选中。'), btn('取消', endMode))
}
const endMode = () => setMode(null)
function marquee(e) {
  const m = $('marquee'), x0 = e.clientX, y0 = e.clientY, plus = plusKey(e) ? picked().map(n => n.uid) : []
  let r = null
  const touch = v => { const q = layoutRect(v.box); return plus.includes(v.id) || !!r && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top }
  const move = t => {
    if (!r && Math.hypot(t.clientX - x0, t.clientY - y0) < 6) return
    r = { left: Math.min(x0, t.clientX), right: Math.max(x0, t.clientX), top: Math.min(y0, t.clientY), bottom: Math.max(y0, t.clientY) }
    putBox(m, r); m.hidden = false; glow(touch)
  }
  const end = () => {
    removeEventListener('mousemove', move, true); removeEventListener('mouseup', end, true)
    m.hidden = true
    if (!r) return
    let hit = frames.visible().filter(v => !v.sum && touch(v)).map(v => v.node)
    if (hit.length > 1) hit = hit.filter(n => !n.isRoot) // 中心主题不跟着选，免得误删整张图
    setMode(null)
    mm.renderer.clearActiveNodeList(); hit.forEach(n => mm.renderer.addNodeToActiveList(n)); mm.renderer.emitNodeActiveEvent()
    if (!hit.length) toast('这个框没碰到节点，再拉一次。')
  }
  addEventListener('mousemove', move, true); addEventListener('mouseup', end, true)
}
let shutAt = 0
// 面板开着时，点别处就收回。“我的导图”点哪里都收；外观和大纲点空白处才收，免得改东西时老是关掉
addEventListener('click', e => {
  const t = e.target
  if (mode || !t.closest || !drawers.some(d => !$(d).hidden)) return
  if (t.closest('.drawer')) { if (!$('lib').hidden && t.closest('#lib') && !t.closest('button,.doc')) shutDrawers(); return }
  if (t.closest('#pop,dialog,#toast,#framebox,#nodebar,#ask-disk,#b-look,#b-theme,#b-outline,#b-lib,#map') || t.type === 'file') return
  if (!$('lib').hidden || !t.closest('button,input,label,a,.tab')) shutDrawers()
}, true)
function shutDrawers() { if (drawers.some(d => !$(d).hidden)) { drawers.forEach(d => { $(d).hidden = true }); calm = null; shutAt = Date.now() } }
function aim() {
  const map = $('map'), stop = e => { e.preventDefault(); e.stopImmediatePropagation() }
  let eat = false, from = null
  map.addEventListener('mousedown', e => {
    if (e.button) return
    from = [e.clientX, e.clientY]
    if (acts || busy) return
    if (wording(document.activeElement)) document.activeElement.blur()
    eat = false
    if (mode?.type === 'box' || (e.shiftKey || plusKey(e)) && !e.target.closest('.smm-node')) { stop(e); eat = true; if (editor.editing()) editor.commit(); closePop(); marquee(e) }
  }, true)
  for (const t of ['mouseup', 'dblclick']) map.addEventListener(t, e => { if (mode || eat) stop(e) }, true)
  map.addEventListener('click', e => {
    // 点一下空白处，把打开的面板收回；拖动画布不算
    if (!eat && !mode && from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5 && (!$('lib').hidden || !e.target.closest('.smm-node,.mm-frame'))) shutDrawers()
    if (!eat && !mode) return
    stop(e); eat = false
  }, true)
  $('framebox').addEventListener('pointerdown', pullFrame); $('framebox').querySelector('b').innerHTML = icon('move')
  // 双击空白处放一个独立主题；刚用来收面板的那一下不算
  map.addEventListener('dblclick', e => {
    if (mode || acts || busy || e.target.closest('.smm-node,.mm-frame,.smm-associative-line-container') || Date.now() - shutAt < 700) return
    e.preventDefault(); addLoose(e.clientX, e.clientY)
  })
}
// 滑杆：拖的时候先看效果（live），松手才存（done）
function slider(id, { min, max, step, value, unit = '', live, done, label }) {
  const out = h('output', {}, value + unit), i = h('input', { type: 'range', id, min, max, step, value, 'aria-label': label })
  const fill = () => { i.style.setProperty('--v', (i.value - min) / (max - min) * 100 + '%'); out.textContent = i.value + unit }
  i.addEventListener('input', () => { fill(); live?.(+i.value) })
  i.addEventListener('change', () => done(+i.value))
  i.addEventListener('keydown', e => { if (/^Arrow|Home|End|Page/.test(e.key)) e.stopPropagation() })
  fill()
  return h('div', { className: 'slide' }, i, out)
}
const relines = () => { if (!mm.renderer.root) return; skin.still++; mm.renderer.root.renderLine(true); skin.still--; tidyLines() }
const r1 = v => Math.round(v * 10) / 10
// 开头多粗、末尾多粗：整张图、一条分支、一条线共用。w：开头粗细，e：末尾是开头的几成；set(改了什么, 是不是只预览)
const TAPERS = [[1, '一样粗'], [.6, '稍微变细'], [THIN, '由粗到细'], [.1, '很尖']]
function taper(key, w, e, base, set) {
  const L = skin.look, near = TAPERS.find(([v]) => Math.abs(v - e) < .015)
  return [
    choose(TAPERS, near?.[0], v => set({ e: v, w: v === 1 && Math.abs(w - base * 1.8) < .1 ? base : e === 1 && Math.abs(w - base) < .1 && !L.quiet ? base * 1.8 : w }), 'two'),
    h('div', { className: 'lab' }, '开头粗细，靠中心这头'), slider(key + 'w', { min: 1, max: 30, step: .5, value: r1(w), label: '开头粗细', live: v => set({ w: v }, true), done: v => set({ w: v }) }),
    h('div', { className: 'lab' }, '末尾粗细'), slider(key + 'e', { min: .5, max: 30, step: .5, value: r1(w * e), label: '末尾粗细', live: v => set({ e: v / w }, true), done: v => set({ e: v / w }) })
  ]
}
// 整张图的连线
function mapLines(key) {
  const L = resolve(doc.look), base = L.line.w[0], w = base * headOf(L), e = L.lineEnd ?? (L.quiet ? 1 : THIN)
  return [
    h('h4', {}, '连线粗细，整张图'),
    taper(key + '-', w, e, base, (c, soft) => {
      const next = { lineScale: (c.w || w) / base, lineEnd: c.e || e }
      if (soft) { Object.assign(skin.look, next); relines() } else setLook(next)
    }),
    L.grad && btn('去掉以前调的颜色渐变', () => setLook({ grad: undefined }), 'full')
  ]
}
const WEIGHTS = [['300', '细'], ['normal', '正常'], ['500', '中等'], ['bold', '粗'], ['900', '特粗']]
const weightOf = n => { const w = String(n.getStyle('fontWeight')); return { 400: 'normal', 700: 'bold' }[w] || w }
// 文字的颜色和粗细，单个节点和框里的一起改都用它
const wordStyle = (ids, list, tag) => {
  const L = skin.look, c = same(list, n => n.getData('color') || ''), put = v => dressNodes(ids, { color: v })
  return [
    h('h4', {}, '文字颜色' + tag), h('div', { className: 'sws' }, [...L.palette, '#ffffff', '#1a1a1a'].map(k => swatch(k, () => put(k), c === k)), custom(c || list[0].getStyle('color'), put), clear('文字颜色恢复原样', () => put(undefined))),
    h('h4', {}, '文字粗细' + tag), choose(WEIGHTS, same(list, weightOf), v => dressNodes(ids, { fontWeight: v }), 'five'), h('p', { className: 'tipline' }, '有的字体没有这么多档，会用最接近的。')
  ]
}
const PANELS = {
  link: () => {
    const { from, to } = links.active(), L = skin.look, s = links.style(from, to), put = c => links.paint(from, to, c), line = L.dark ? '#ffffff' : L.ink, w = +s.associativeLineWidth || 2.5, solid = s.associativeLineDasharray === 'none'
    const tabs = h('div', { className: 'seg tabs' }, [['line', '线'], ['word', '线上的字']].map(([v, t]) => btn(t, () => { panel.tab = v; refreshPanel(); $('pop').scrollTop = 0; seatPanel() }, (panel.tab || 'line') === v ? 'sel' : '')))
    if (panel.tab === 'word') {
      const raw = links.raw(from, to), text = links.text(from, to), say = c => links.word(from, to, c), size = +s.associativeLineTextFontSize || 14, ink = raw.associativeLineTextColor
      const box = h('input', { id: 'l-word', className: 'in', maxLength: 60, placeholder: '写点什么，比如“导致”', value: text, 'aria-label': '线上的字' })
      box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing || e.key === 'Escape') box.blur() })
      box.addEventListener('change', () => { const v = box.value.trim(); box.blur(); links.say(from, to, v) })
      const put = v => { if (v >= 6 && v <= 200) say({ associativeLineTextFontSize: v }) }
      return [
        tabs, box, h('p', { className: 'tipline' }, '按住线上的字，就能拖到别的位置。'),
        raw.textX !== undefined && btn('字放回线中间', () => say({ textX: undefined, textY: undefined }), 'full'),
        h('h4', {}, '字号'), h('div', { className: 'seg' }, btn('小一点', () => put(size - 2)), btn('大一点', () => put(size + 2))), choose(SIZES.map(v => [v, String(v)]), size, put, 'nums'),
        h('h4', {}, '颜色'), h('div', { className: 'sws' }, [...L.palette, '#ffffff', '#1a1a1a'].map(c => swatch(c, () => say({ associativeLineTextColor: c }), ink === c)), custom(ink || s.associativeLineTextColor, c => say({ associativeLineTextColor: c })), clear('颜色恢复原样', () => say({ associativeLineTextColor: undefined }))),
        h('h4', {}, '粗细'), choose(WEIGHTS, raw.textWeight || 'normal', v => say({ textWeight: v }), 'five'),
        h('h4', {}, '字体'), fontButtons(raw.textFont || '', v => say({ textFont: v })),
        h('div', { className: 'seg', style: 'margin-top:6px' }, btn('跟整张图一样', () => say({ textFont: undefined }), raw.textFont ? '' : 'sel'))
      ]
    }
    return [
      tabs, h('p', { className: 'tipline' }, '拖加号，线就弯；双击圆点拿掉它。拖两头的圆点，可以改接到别的节点或外框的边线上。'),
      h('h4', {}, '粗细'), slider('n-link', { min: 1, max: 16, step: .5, value: w, label: '这条线的粗细', live: v => links.active()?.path.node.setAttribute('stroke-width', v), done: v => put({ associativeLineWidth: v }) }),
      choose([[false, '虚线'], [true, '实线']], solid, v => put({ associativeLineDasharray: v ? 'none' : '6,4' })),
      h('h4', {}, '颜色'), h('div', { className: 'sws' }, [...L.palette, line].map(c => swatch(c, () => put({ associativeLineColor: c }), s.associativeLineColor === c)), custom(s.associativeLineColor, c => put({ associativeLineColor: c }))),
      links.bends(from, to).length > 0 && btn('拿掉所有弯折点', () => links.reset(from, to), 'full'),
      btn('删掉这条线', () => removePicked(), 'full bad')
    ]
  },
  line: list => {
    const L = skin.look, n = list.find(x => !x.isGeneralization)
    if (!n) return [h('p', { className: 'tipline' }, '小结没有自己的连线。')]
    if (list.some(x => x.isRoot)) return [h('p', { className: 'tipline' }, '选中的是中心主题，改的是整张图的连线。'), mapLines('n-line')]
    const top = x => free.has(x) && x.layerIndex === 1, lone = list.every(x => top(x) || !x.nodeData.children?.length), force = list.every(top)
    const scope = force ? 'branchLine' : lone ? 'ownLine' : panel.scope || (list.some(x => x.nodeData.data.ownLine) ? 'ownLine' : 'branchLine')
    if (force && lone) return [h('p', { className: 'tipline' }, '独立主题没有连线。给它加了下级，再来调。')]
    const probe = force ? n.children[0] || n : n, now = lineOf(probe), ids = panel.ids
    const write = (change, soft) => {
      const go = () => Object.entries(change).forEach(([k, v]) => ids.forEach(id => {
        const d = dataOf(id)?.data
        if (!d) return
        // 改整条分支时，下面单独调过的也跟着变；只改一条时不动别的
        const next = { ...d[scope], [k]: v }
        if (v === undefined) delete next[k]
        if (Object.keys(next).length) d[scope] = next; else delete d[scope]
        if (scope === 'branchLine') { const clean = x => { for (const f of ['ownLine', 'branchLine']) if (x.data[f] && !(x.data.uid === id && f === scope)) { const { [k]: _, ...rest } = x.data[f]; if (Object.keys(rest).length) x.data[f] = rest; else delete x.data[f] } x.children?.forEach(clean) }; clean(dataOf(id)) }
      }))
      if (soft) { go(); return relines() }
      batch(go); relines(); refreshPanel(); touched(); editor.arm()
    }
    const mine = ids.some(id => { const d = dataOf(id)?.data; return d?.branchLine || d?.ownLine })
    return [
      !lone && !force && choose([['branchLine', '整条分支'], ['ownLine', '只这一条']], scope, v => { panel.scope = v; refreshPanel() }),
      h('h4', {}, '连线粗细'), taper('n-l', now.w, now.e, now.base, (c, soft) => write({ ...(c.w ? { w: c.w / now.base } : {}), ...(c.e ? { e: c.e } : {}) }, soft)),
      ids.some(id => { const d = dataOf(id)?.data; return d?.branchLine?.g || d?.ownLine?.g }) && btn('去掉以前调的颜色渐变', () => write({ g: undefined }), 'full'),
      mine && btn('连线恢复原样', () => { batch(() => ids.forEach(id => { const d = dataOf(id)?.data; if (d) { delete d.branchLine; delete d.ownLine } })); relines(); refreshPanel(); touched(); editor.arm() }, 'full')
    ]
  },
  text: list => {
    const ids = panel.ids, size = same(list, n => n.getStyle('fontSize')), font = same(list, n => n.getData('fontFamily') || '')
    const put = v => { v = Math.round(v); if (v >= 6 && v <= 200) dressNodes(ids, { fontSize: v }) }
    const step = d => dressNodes(ids, n => ({ fontSize: Math.max(6, Math.min(200, n.getStyle('fontSize') + d)) }))
    const box = h('input', { id: 'n-size', type: 'number', min: 6, max: 200, value: size ?? '', placeholder: '不一样', 'aria-label': '字号' })
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') box.blur(); if (e.key === 'Escape') { box.value = size ?? ''; closePop(); editor.arm() } })
    box.addEventListener('change', () => { const v = +box.value; box.blur(); if (v >= 6 && v <= 200) put(v); else { toast('字号填 6 到 200。'); refreshPanel() } })
    return [
      h('h4', {}, '字号'),
      h('div', { className: 'stepper' }, h('button', { type: 'button', 'aria-label': '小一点', onclick: () => step(-2) }, '−'), box, h('button', { type: 'button', 'aria-label': '大一点', onclick: () => step(2) }, '+')),
      choose(SIZES.map(v => [v, String(v)]), size, put, 'nums'),
      wordStyle(ids, list, ''),
      h('h4', {}, list.length > 1 ? `字体，只改选中的 ${list.length} 个` : '字体，只改这一个'),
      fontButtons(font, v => dressNodes(ids, { fontFamily: v })),
      h('div', { className: 'seg', style: 'margin-top:6px' }, btn('跟整张图一样', () => dressNodes(ids, { fontFamily: undefined }), font === '' ? 'sel' : '')),
      ['fontSize', 'fontFamily', 'fontWeight', 'color'].some(k => list.some(n => n.getData(k) !== undefined)) && btn('文字恢复原样', () => dressNodes(ids, { fontSize: undefined, fontFamily: undefined, fontWeight: undefined, color: undefined }), 'full')
    ]
  },
  color: list => {
    const ids = panel.ids, L = skin.look, n = list[0], branch = list.some(x => !x.isRoot)
    const whole = c => dressNodes(ids.filter((_, i) => !list[i]?.isRoot), { branchColor: c }, true), self = c => dressNodes(ids, { fillColor: c }, true)
    const b = same(list, x => x.getData('branchColor')), f = same(list, x => x.getData('fillColor'))
    return [
      branch && [h('h4', {}, '整条分支'), h('div', { className: 'sws' }, L.palette.map(c => swatch(c, () => whole(c), b === c)), custom(branchColor(n), whole), clear('恢复分支颜色', () => whole(undefined)))],
      h('h4', {}, list.length > 1 ? '只改选中的节点' : '只改这个节点'), h('div', { className: 'sws' }, L.palette.map(c => swatch(c, () => self(c), f === c)), custom(f || branchColor(n), self), clear('恢复节点颜色', () => self(undefined))),
      h('h4', {}, '形状'), choose(SHAPES, same(list, x => x.getStyle('shape')), v => dressNodes(ids, { shape: v }), 'wide')
    ]
  },
  frame: list => {
    const ids = panel.ids, L = skin.look, line = L.dark ? '#ffffff' : L.ink, plain = list.filter(n => !n.isGeneralization)
    const on = panel.key ? [frames.get(panel.key)] : framesOn(plain.map(n => n.uid)), keys = on.map(f => f.key), d = on[0]?.data
    const one = plain.length === 1 && !plain[0].isRoot ? plain[0] : null, round = one ? frames.around(one.uid) : [], outer = round.find(f => !keys.includes(f.key))
    const bw = same(list, n => n.getStyle('borderWidth')), bc = same(list, n => n.getData('borderColor'))
    const edge = w => dressNodes(ids, n => ({ borderWidth: w, ...(w && !n.getData('borderColor') ? { borderColor: line } : {}) }))
    const paint = c => dressNodes(ids, n => ({ borderColor: c, ...(n.getStyle('borderWidth') ? {} : { borderWidth: 3 }) }))
    const hue = c => hueFrame(keys, c), notes = panel.key ? capsOf(panel.key).length : 0, mine = one?.nodeData.data.cap && 'w' + one.nodeData.data.cap.g
    const together = plain.length > 1 && !(on.length === 1 && plain.every(n => frames.inside(on[0]).has(n.uid)))
    if (panel.key && panel.tab === 'words') {
      const all = [...frames.inside(on[0])], seen = byId(all)
      const step = v => dressNodes(all, n => ({ fontSize: Math.max(6, Math.min(200, n.getStyle('fontSize') + v)) })), size = same(seen, n => n.getStyle('fontSize'))
      return [
        frameTabs(),
        seen.length ? [
          h('h4', {}, `字号，框里 ${all.length} 个一起改`),
          h('div', { className: 'seg' }, btn('都小一点', () => step(-2)), btn('都大一点', () => step(2))),
          choose(SIZES.map(v => [v, String(v)]), size, v => dressNodes(all, { fontSize: v }), 'nums'),
          wordStyle(all, seen, ''),
          btn('文字恢复原样', () => dressNodes(all, { fontSize: undefined, fontFamily: undefined, fontWeight: undefined, color: undefined }), 'full')
        ] : h('p', { className: 'tipline' }, '框里的节点收起来了，先展开。')
      ]
    }
    return [
      panel.key ? frameTabs() : (d || together || one) && h('h4', {}, '外框'),
      mine && frames.get(mine) && h('p', { className: 'tipline' }, '这是外框的标注，拖到哪都行，线一直指着框。'), mine && frames.get(mine) && btn('改它的外框', () => openFrame(mine), 'full'),
      together && btn(`把这 ${plain.length} 个框在一起`, () => ringUp(plain), 'full'),
      !d && one && !mine && btn('加外框', () => ringUp([one]), 'full'),
      d && [
        panel.key && [h('p', { className: 'tipline' }, '拖圆点盖住别的节点，松手就都放进框里；往回拉就放出来。拖边线搬走整个框。'),
          btn(notes ? '再加一个标注' : '加标注', () => addNote(panel.key), 'full'), d.text && h('div', { className: 'seg' }, btn('标题变成标注', () => addNote(panel.key, d.text)), btn('去掉标题', () => setFrame(keys, { text: '' }))),
          h('div', { className: 'lab' }, '里面留多宽'), slider('f-pad', { min: 4, max: 160, step: 2, value: Math.round(same(Object.values(pads(d.pad)), v => v) ?? Math.max(...Object.values(pads(d.pad)))), label: '外框里面留多宽', done: v => padFrame({ l: v, t: v, r: v, b: v }, seatPanel) }),
          [...frames.inside(on[0])].some(id => dataOf(id)?.data.shift) && btn('框里的节点放回原位', () => putBack([...frames.inside(frames.get(panel.key))]), 'full')],
        h('div', { style: 'height:8px' }), choose(FRAME_W, d.strokeWidth, w => setFrame(keys, { strokeWidth: w, ...(d.strokeDasharray === 'none' ? {} : { strokeDasharray: dash(w) }) })),
        h('div', { style: 'height:6px' }), choose([[false, '虚线'], [true, '实线']], d.strokeDasharray === 'none', v => setFrame(keys, { strokeDasharray: v ? 'none' : dash(d.strokeWidth || 2.5) })),
        h('div', { className: 'sws', style: 'margin-top:8px' }, [...L.palette, line].map(c => swatch(c, () => hue(c), d.strokeColor === c)), custom(d.strokeColor, hue)),
        panel.key && btn('从外框连一条线', () => linkFrom(panel.key), 'full'),
        btn('删掉外框', () => dropFrame(keys), 'full bad')
      ],
      !panel.key && outer && [btn('从外面的框里拿出来', () => moveIn(outer.key, frames.branch(one.uid), false), 'full'), btn('删掉外面的框', () => dropFrame([outer.key]), 'full bad')],
      !panel.key && list.length && [
        h('h4', {}, '节点自己的边'),
        choose([[0, '没有'], [2, '细'], [4, '适中'], [7, '粗']], bw, edge),
        h('div', { className: 'sws', style: 'margin-top:8px' }, [...L.palette, line].map(c => swatch(c, () => paint(c), bc === c)), custom(bc || line, paint), clear('边恢复原样', () => dressNodes(ids, { borderWidth: undefined, borderColor: undefined })))
      ]
    ]
  }
}
const frameTabs = () => h('div', { className: 'seg tabs' }, [['box', '框'], ['words', '框里的文字']].map(([v, t]) => btn(t, () => { panel.tab = v; refreshPanel(); $('pop').scrollTop = 0; seatPanel() }, (panel.tab || 'box') === v ? 'sel' : '')))
const EMOJI = ['💡', '🔥', '⭐', '❤️', '✅', '❌', '❓', '❗', '🎯', '🚀', '📌', '⏰', '📅', '💰', '📈', '📉', '🧠', '💬', '📷', '🎬', '🎵', '🎨', '🛠️', '⚙️', '📦', '🚚', '🏭', '🖥️', '🐟', '🎣', '🌊', '🌴', '🍜', '☕', '🏠', '✈️', '👍', '👀', '🤝', '👨‍👩‍👧', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '🟢', '🟡', '🔴']
const LEAD = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9]\ufe0f?\u20e3)(?:[\ufe0f\u20e3\u{1f3fb}-\u{1f3ff}]|\u200d\p{Extended_Pictographic})*\s*/u
function emojiPop(at) {
  const n = one(), bare = String(n.getData('text')).replace(LEAD, '')
  const put = e => { mm.execCommand('SET_NODE_TEXT', n, e ? e + ' ' + bare : bare); mm.render(); closePop() }
  pop(at.getBoundingClientRect(), [h('div', { className: 'emo' }, EMOJI.map(e => btn(e, () => put(e)))), btn('去掉表情', () => put(''), 'full')])
}
function noteEditor(n) {
  if (!n) return
  const r = screenRect(n), box = h('textarea', { rows: 6, placeholder: '写点备注，鼠标移到节点的小图标上就能看到', value: n.getData('note') || '', style: 'width:290px' })
  const save = () => { mm.execCommand('SET_NODE_NOTE', n, box.value.trim()); closePop() }
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save() })
  pop(r, [h('h4', {}, '备注'), box, h('div', { className: 'act', style: 'display:flex;justify-content:flex-end;margin-top:8px' }, btn('存好', save, 'pri'))])
  box.focus()
}
function linkEditor(n) {
  const box = h('input', { className: 'in', type: 'url', placeholder: 'https://', value: n.getData('hyperlink') || '', style: 'width:290px' })
  const save = () => {
    const v = box.value.trim(), url = v && !/^https?:\/\//.test(v) ? 'https://' + v : v
    mm.execCommand('SET_NODE_HYPERLINK', n, url, ''); closePop()
  }
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') save(); if (e.key === 'Escape') closePop() })
  pop(screenRect(n), [h('h4', {}, '网页链接'), box, h('div', { style: 'display:flex;justify-content:flex-end;margin-top:8px' }, btn('存好', save, 'pri'))])
  box.focus()
}
function pickPicture(n) {
  $('pic').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await putPicture(n, f) }
  $('pic').click()
}
async function putPicture(n, file) {
  try { mm.execCommand('SET_NODE_IMAGE', n, await shrink(file)) } catch { toast('这张图片读不了，换一张试试。') }
}
function nodeMenu(rect, n) {
  if (!n) return
  const g = n.isGeneralization, many = active().length > 1
  pop(rect, menu([
    ['复制', () => copy(), '⌘C'], ['剪切', () => copy(true), '⌘X', !n.isRoot], '-',
    HOST?.pickNote && !g && !many && ['连到一篇笔记', () => HOST.pickNote(l => { const m = mm.renderer.findNodeByUid(n.uid), t = m && m.getData('text'); if (m) { mm.execCommand('SET_NODE_TEXT', m, /^(\s*|新想法|新分支|中心主题)$/.test(t) ? l : t + ' ' + l); mm.render(() => placeBar()) } })],
    ['加网页链接', () => linkEditor(n)], ['放图片', () => pickPicture(n)], n.getData('image') && ['去掉图片', () => mm.execCommand('SET_NODE_IMAGE', n, { url: '', title: '', width: 0, height: 0 })],
    ['连一条线到别处', () => { mm.associativeLine.createLineFromActiveNode(); toast(LINKTIP) }, '', !g],
    !g && picked().some(x => !x.isRoot) && [picked().every(x => x.isRoot || isTodo(x.nodeData.data)) ? '去掉待办框' : '加待办框', () => flipTodo()],
    ['加小结括号', () => mm.execCommand('ADD_GENERALIZATION'), '⌘G', !n.isRoot && !g],
    ...(framesOn(picked().map(x => x.uid)).length ? [many && ['框在一起', () => ringUp()], ['改外框', () => openFrame(framesOn(picked().map(x => x.uid))[0].key)], ['删掉外框', () => dropFrame(framesOn(picked().map(x => x.uid)).map(f => f.key))]] : [[many ? '框在一起' : '加外框', () => ringUp(), '', !g && (many || !n.isRoot)]]), '-',
    picked().some(x => x._base) && ['放回原位', () => putBack(picked().map(x => x.uid))],
    free.has(n) && n.layerIndex === 1 ? ['接回中心主题', () => joinCentre(n)] : !n.isRoot && !g && !many && ['拆出来单独放', () => splitOff(n)],
    ['往前移', () => mm.execCommand('UP_NODE'), '⌘↑', !n.isRoot && !g && !many], ['往后移', () => mm.execCommand('DOWN_NODE'), '⌘↓', !n.isRoot && !g && !many],
    n.nodeData.children?.length && !n.isRoot ? [n.getData('expand') === false ? '展开下级' : '收起下级', () => mm.execCommand('SET_NODE_EXPAND', n, n.getData('expand') === false), '⌘/'] : null,
    ['恢复默认样子', () => dressNodes(picked().map(x => x.uid), Object.fromEntries(['branchColor', 'fillColor', 'color', 'branchLine', 'ownLine', 'borderColor', 'borderWidth', 'fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'textDecoration', 'shape'].map(k => [k, undefined])), true)], '-',
    ['删除', () => removePicked(), '⌫', !n.isRoot || many]
  ].filter(Boolean)), 'menu')
}
function canvasMenu(e) {
  pop({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, menu([
    ['在这里放独立主题', () => addLoose(e.clientX, e.clientY), '双击'], ['拉框选节点', () => setMode({ type: 'box' }), '⇧拖动'], ['看全图', () => fitAll(), '⌘0'], ['全部展开', () => mm.execCommand('EXPAND_ALL')], ['只看主干', () => mm.execCommand('UNEXPAND_TO_LEVEL', 1)], anyParked() && ['挪过的节点都放回原位', () => putBack()], '-',
    ['换个配色', shuffle], ['新建导图', () => newDoc(), '']
  ]), 'menu')
}

/* ================= 复制粘贴 ================= */
let clip = null
function copy(cut) {
  if (!active().length) return
  let nodes
  if (cut) mm.execCommand('CUT_NODE', d => { nodes = d }); else nodes = mm.renderer.copyNode()
  if (!nodes?.length) return
  clip = { nodes, text: nodes.map(n => toText(n)).join('') }
  navigator.clipboard?.writeText(clip.text).catch(() => {})
}
async function paste(data) {
  const n = active()[0]
  const img = [...data.items].find(i => i.type.startsWith('image/')), text = data.getData('text/plain')
  const tidy = s => s.replace(/\r/g, '').trim()
  if (img && !text) return n ? putPicture(n, img.getAsFile()) : toast('先选中一个节点，再粘贴图片。')
  const land = list => n ? mm.execCommand('INSERT_MULTI_CHILD_NODE', [], list) : addLoose(innerWidth / 2 - 60, innerHeight / 2, list)
  if (clip && (!text || tidy(text) === tidy(clip.text))) {
    const rings = {}, ring = f => f && { ...f, link: undefined, groupId: rings[f.groupId] ??= uid() }
    const fresh = (x, up) => {
      const id = uid(), s = x.data.shift
      return { data: { ...x.data, uid: id, isActive: false, ci: undefined, shift: s && up ? { ...s, p: up } : undefined, ...(x.data.outerFrame ? { outerFrame: ring(x.data.outerFrame) } : {}) }, children: (x.children || []).map(c => fresh(c, id)) }
    }
    const copies = clip.nodes.map(x => fresh(x))
    copies.forEach(c => { delete c.data.free })
    return n ? mm.execCommand('PASTE_NODE', copies) : land(copies)
  }
  const roots = parseOutline(text)
  if (roots.length) land(roots.map(r => toData(r)))
}

/* ================= 抽屉：我的导图、外观、大纲 ================= */
const drawers = ['lib', 'look', 'outline']
function toggle(id, force) {
  const open = force ?? $(id).hidden
  if (id === 'look') calm = null
  drawers.forEach(d => { if (d === id) $(d).hidden = !open; else if (open && $(d).classList.contains('left') === $(id).classList.contains('left')) $(d).hidden = true })
  if (open) ({ lib: drawLib, look: drawLook, outline: drawOutline })[id]()
  if (id !== 'lib' && innerWidth > 1000) fitAll()
  if (mm) placeBar()
}
const head = (t, id) => h('div', { className: 'head' }, h('h2', {}, t), h('button', { type: 'button', 'aria-label': '关上', html: icon('close'), onclick: () => toggle(id, false) }))
const when = t => {
  const d = new Date(t), now = new Date(), day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  return d >= day ? '今天 ' + hm : d >= day - 864e5 ? '昨天 ' + hm : d.toLocaleDateString('zh-CN', { year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric', month: 'long', day: 'numeric' })
}
const mini = (L, w = 150, ht = 84) => {
  const c = L.palette, leaf = (x, y, i) => {
    const s = L.second, f = { neon: mix(L.bg, c[i], .2), glass: mix(L.bg, c[i], .5), ink: mix(L.bg, c[i], .16), outline: mix(L.bg, c[i], .06), soft: mix(L.bg, c[i], .22) }[s] || c[i]
    const st = s === 'pop' ? '#141414' : s === 'neon' || s === 'ink' || s === 'outline' ? c[i] : 'none'
    return `<path d="M75 42Q${(75 + x) / 2} ${y} ${x} ${y}" fill="none" stroke="${L.line.ink || c[i]}" stroke-width="2.6"/><rect x="${x < 75 ? x - 32 : x}" y="${y - 7}" width="32" height="14" rx="${Math.min(L.radius / 2.6, 7)}" fill="${f}" stroke="${st}" stroke-width="1.6"/>`
  }
  const id = 'g' + Math.random().toString(36).slice(2, 8)
  return `<svg viewBox="0 0 150 84" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${L.blobs.map((b, i) => `<radialGradient id="${id}${i}"><stop offset="0" stop-color="${b}" stop-opacity="${L.blobA}"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient>`).join('')}<linearGradient id="${id}r"><stop offset="0" stop-color="${L.root[0]}"/><stop offset="1" stop-color="${L.root[1]}"/></linearGradient></defs><rect width="150" height="84" fill="${L.bg}"/>${[[12, 6], [140, 8], [130, 82], [18, 82]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="62" fill="url(#${id}${i})"/>`).join('')}${[[112, 15, 0], [116, 42, 1], [112, 69, 2], [38, 15, 3], [34, 42, 4], [38, 69, 5]].map(a => leaf(...a)).join('')}<rect x="54" y="32" width="42" height="20" rx="${Math.min(L.radius / 2, 10)}" fill="url(#${id}r)" stroke="${L.second === 'pop' ? '#141414' : 'none'}" stroke-width="2"/></svg>`
}
async function drawLib() {
  const el = $('lib')
  const list = h('div', { className: 'docs' })
  el.replaceChildren(head('我的导图', 'lib'), h('div', { className: 'row2' }, btn('新建', () => { newDoc(); toggle('lib', false) }, 'pri'), btn('打开文件', () => $('file').click(), 'full')), list,
    h('p', { className: 'note' }, store.kind === 'disk' ? '都存在这台 Mac 的“文稿”里的“炫彩导图”文件夹，可以自己备份或拷走。' : PHONE ? '图存在这台手机的应用里，卸载应用就没了。重要的图，请用下面的按钮存一份，电脑版也能打开那个文件。' : '这些图还没存进 Mac 的文件夹。重要的图，请用右上角的导出存一份。'),
    ...(store.kind !== 'disk' && desktop?.fs ? [btn('存到“文稿”', async () => { const s = await desktop.permissions.state('full-access').catch(() => 'unavailable'); if (s === 'unavailable') return toast('现在还问不到权限，过几秒再点一次。'); askDisk(s); $('ask-disk').querySelector('button')?.click(); toggle('lib', false) }, 'full')] : []),
    ...(store.kind !== 'disk' && !desktop?.fs && downloads ? [PHONE ? btn('全部导图存成一个文件', () => packAll().then(n => toast(`${n} 张导图都存进“下载”了。`)).catch(e => toast('没存成：' + (e?.message || e))), 'full') : btn('带到 Mac 应用', macWay, 'full')] : []),
    ...(store.kind === 'disk' ? [btn('在访达里看', () => store.reveal(doc.id), 'full')] : []))
  capture()
  let docs = []
  try { docs = await store.list() } catch (e) { toast('列表读不出来：' + e.message) }
  if (doc && !docs.some(d => d.id === doc.id)) docs.unshift(doc)
  if (store.bad?.length) list.after(h('p', { className: 'note bad' }, `有 ${store.bad.length} 个文件读不了：${store.bad.slice(0, 3).join('、')}`), btn('在访达里看看', () => store.folder(), 'full'))
  list.replaceChildren(...docs.map(d => h('div', { className: 'doc' + (d.id === doc.id ? ' on' : ''), role: 'button', tabIndex: 0, onclick: () => { if (d.id !== doc.id) openDoc(d.id); toggle('lib', false) }, onkeydown: e => { if (e.key === 'Enter') e.currentTarget.click() } },
    h('span', { className: 'thumb', html: mini(resolve(d.look)) }), h('span', {}, h('b', {}, d.title), h('small', {}, `${count(d.root)} 个节点，${when(d.updated)}`)),
    h('button', { type: 'button', title: '历史版本', 'aria-label': '历史版本 ' + d.title, html: icon('past'), onclick: e => { e.stopPropagation(); pastOf(d) } }),
    h('button', { type: 'button', title: '删除', 'aria-label': '删除 ' + d.title, html: icon('del'), onclick: async e => {
      e.stopPropagation()
      if (!await ask(`删除“${d.title}”？`, store.kind === 'disk' ? '文件会放进废纸篓，还能找回来。' : '删了就找不回来了。', '删除')) return
      const cur = d.id === doc.id
      if (cur) { saveSoon.stop(); jotSoon.stop(); dirty = false }
      try { await store.remove(d.id); dropDraft(d.id) } catch (err) { toast('没删掉：' + err.message); return }
      settings.tabs = settings.tabs.filter(t => t.id !== d.id)
      if (cur) { doc = mark = null; const all = await store.list(), tab = settings.tabs.at(-1)?.id, rest = [all.find(x => x.id === tab) || all[0]]; rest[0] ? show(await store.load(rest[0].id)) : await newDoc() }
      drawTabs(); drawLib()
    } }))))
}
const BACKS = [['#ffffff', '白'], ['#f8f1e2', '米白'], ['#e9eef5', '浅灰蓝'], ['#e3f3e6', '浅绿'], ['#fde8ec', '浅粉'], ['#0b2447', '深蓝'], ['#04312c', '墨绿'], ['#2a1248', '深紫'], ['#45101f', '酒红'], ['#26292e', '石墨'], ['#0a0a0c', '黑']]
const baseLook = () => resolve({ ...doc.look, over: undefined })
// 换背景：底色和那几团光一起换，整个背景才真的变成这个颜色
function setBack(c) {
  const base = baseLook()
  if (!c) return setLook({ bg: base.bg, blobs: base.blobs, blobA: base.blobA, dark: base.dark, ink: base.ink })
  const dark = contrast('#ffffff', c) > 4, up = dark ? '#ffffff' : '#000000'
  const glow = [spin(c, 22), spin(c, -22), spin(c, 10), c].map((k, i) => mix(k, up, dark ? [.2, .13, .16, .1][i] : [.07, .04, .06, .03][i]))
  setLook({ bg: c, dark, ink: legible(dark === base.dark ? base.ink : dark ? '#f7f0ff' : '#1a1020', c, 7), ...(base.quiet ? {} : { blobs: glow }) })
}
let calm = null // 外观里正在看哪一组，不点就跟着当前主题
function drawLook() {
  const group = calm ?? !!resolve(doc.look).quiet
  const L = resolve(doc.look), over = doc.look.over || {}, el = $('look'), top = el.scrollTop
  const seg = (opts, cur, on) => h('div', { className: 'seg' }, opts.map(([v, t]) => btn(t, () => on(v), v === cur ? 'sel' : '')))
  const tog = (t, k) => h('label', { className: 'tog' }, t, h('input', { type: 'checkbox', checked: settings[k], onchange: e => { settings[k] = e.target.checked; feel(); saveSettings(); redraw() } }))
  const words = h('input', { id: 'paint-words', placeholder: '比如：清迈夜市、热带鱼缸', maxLength: 60 })
  const go = () => words.value.trim() && aiPaint(words.value.trim())
  words.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) go() })
  el.replaceChildren(...[head('外观', 'look'),
    h('div', { className: 'seg tabs' }, [[false, '炫彩'], [true, '简洁']].map(([v, t]) => btn(t, () => { calm = v; drawLook() }, v === group ? 'sel' : ''))),
    h('div', { className: 'themes' }, allThemes().filter(t => !!t.quiet === group).map(t => h('div', { className: 'theme' + ((doc.look.custom?.id || doc.look.theme) === t.id ? ' sel' : ''), role: 'button', tabIndex: 0, onclick: () => { calm = null; setLook({ theme: t.id, ...(settings.mine.includes(t) ? { custom: t } : {}) }, true) }, onkeydown: e => { if (e.key === 'Enter') e.currentTarget.click() } },
      h('i', { html: mini(t), style: 'display:block' }), h('span', {}, t.name),
      settings.mine.includes(t) && h('button', { type: 'button', className: 'x', 'aria-label': '删掉 ' + t.name, onclick: e => { e.stopPropagation(); settings.mine = settings.mine.filter(x => x !== t); saveSettings(); drawLook() } }, '×')))),
    aiReady() && [h('h3', {}, '说一句话，让 AI 配色'), h('div', { className: 'field' }, words, btn('配色', go, 'pri'))],
    h('h3', {}, '分支颜色'), h('div', { className: 'sws' }, L.palette.map((c, i) => h('label', { className: 'sw', style: `--c:${c}` , title: '换这个颜色' }, h('input', { type: 'color', value: c, 'aria-label': `第 ${i + 1} 种颜色`, style: 'opacity:0;width:100%;height:100%', onchange: e => { const p = [...L.palette]; p[i] = e.target.value; setLook({ palette: p }) } })))),
    h('div', { className: 'seg', style: 'margin-top:8px' }, btn('随机一组', shuffle), btn('存成我的主题', () => {
      const name = `我的主题 ${settings.mine.length + 1}`, t = { ...structuredClone(L), id: 'my' + uid(), name }
      settings.mine.unshift(t); setLook({ theme: t.id, custom: t }, true); toast(`存好了，叫“${name}”。`)
    }), Object.keys(over).length ? btn('恢复这套主题', () => setLook({ theme: doc.look.theme, custom: doc.look.custom }, true)) : null),
    h('h3', {}, '背景颜色'), h('div', { className: 'sws' }, BACKS.map(([c, t]) => { const b = swatch(c, () => setBack(c), L.bg.toLowerCase() === c); b.title = t; b.setAttribute('aria-label', '背景换成' + t); return b }), custom(L.bg, setBack)),
    L.bg !== baseLook().bg && h('div', { className: 'seg', style: 'margin-top:8px' }, btn('背景恢复原样', () => setBack())),
    !L.quiet && [h('h3', {}, '背景里的光'), h('div', { className: 'seg' }, [[0, '不要'], [.5, '淡'], [1, '原来那样']].map(([k, t]) => btn(t, () => setLook({ blobA: k * baseLook().blobA }), Math.abs((L.blobA || 0) - k * baseLook().blobA) < .01 ? 'sel' : '')))],
    h('h3', {}, '展开方向'), seg(LAYOUTS, mm.getLayout(), v => { settings.layout = v; saveSettings(); skin.still++; mm.setLayout(v); mm.render(() => { skin.still--; fitAll(0); playEntrance(mm.renderer.root) }); touched(); setTimeout(drawLook) }),
    h('h3', {}, '主分支样子'), seg([['gradient', '渐变'], ['solid', '实心'], ['neon', '霓虹'], ['glass', '玻璃'], ['pop', '黑边'], ['ink', '水彩'], ['outline', '描边'], ['soft', '淡底']], L.second, v => setLook({ second: v, leaf: { neon: 'line', pop: 'pop', ink: 'text', gradient: 'tint', solid: 'tint', glass: 'line', outline: 'bare', soft: 'bare' }[v], line: { ...L.line, ink: v === 'pop' ? '#141414' : undefined } })),
    h('h3', {}, '连线'), seg(LINES, L.line.style, v => setLook({ line: { ...L.line, style: v } })), ...mapLines('l-line').flat(4), h('p', { className: 'note' }, '只想改一条分支：选中节点，点小条上的“连线”。'),
    h('h3', {}, '字体，改整张图'), fontButtons(L.font || 'ping', v => setLook({ font: v })), h('p', { className: 'note' }, '只想改一个节点：选中它，点小条上的“文字”。'),
    h('h3', {}, '疏密'), seg([[.62, '紧凑'], [1, '适中'], [1.5, '宽松']], L.space || 1, v => setLook({ space: v })),
    h('h3', {}, '动效'), !L.quiet && tog('连线流光', 'flow'), tog(L.quiet ? '节点滑动' : '节点滑动和火花', 'motion'), !L.quiet && tog('背景慢慢漂', 'drift'), L.quiet && h('p', { className: 'note' }, '简洁外观没有流光、火花和飘动，换回炫彩就恢复。'), h('h3', {}, '界面'), tog('显示底部颜色条', 'ribbon')].flat().filter(Boolean))
  el.scrollTop = top
}
// 简洁的外观自己是静的；开关记着原来的，换回炫彩就恢复
function feel() { const q = !!skin.look?.quiet; skin.motion = settings.motion; skin.flow = settings.flow && !q; $('sky').classList.toggle('drift', settings.drift && !q); document.querySelector('.ribbon').hidden = settings.ribbon === false }

/* 大纲：像记笔记一样改同一张图 */
const outOpen = () => !$('outline').hidden
let rowBusy = false
function drawOutline() {
  const el = $('outline')
  if (!el.firstChild) {
    el.append(head('大纲', 'outline'), h('input', { className: 'in', id: 'find', type: 'search', placeholder: '在大纲里找一找', oninput: filterRows, onkeydown: e => { if (e.key !== 'Enter' || e.isComposing) return; const r = [...$('rows').children].find(r => !r.classList.contains('dim')); if (r && $('find').value.trim()) r.firstChild.focus() } }), h('div', { id: 'rows' }))
  }
  const rows = $('rows'), old = new Map([...rows.children].map(r => [r.dataset.id, r])), next = []
  let looseSeen = false
  const walk = (n, d, c, loose) => {
    if (n.data.free) { d = 0; loose = true }
    const id = n.data.uid, color = n.data.branchColor || c || (d === 0 && !n.data.free ? skin.look.root[0] : skin.look.palette[(n.data.ci || 0) % skin.look.palette.length])
    let r = old.get(id)
    if (!r) {
      r = h('div', { className: 'o' }, h('textarea', { rows: 1, 'aria-label': '大纲里的一行' }))
      r.dataset.id = id
      const t = r.firstChild
      // 刚加的一行，画布上的节点要晚一点才出来，等它
      const node = f => whenNode(id, f)
      t.addEventListener('focus', () => node(m => { if (document.activeElement === t && one() !== m) { mm.renderer.clearActiveNodeList(); mm.renderer.addNodeToActiveList(m); mm.renderer.emitNodeActiveEvent(m); reveal(m) } }))
      t.addEventListener('input', () => node(m => { rowBusy = true; mm.execCommand('SET_NODE_TEXT', m, t.value); mm.render(); rowBusy = false }))
      t.addEventListener('keydown', e => rowKey(e, id, t))
    }
    r.style.setProperty('--d', d); r.style.setProperty('--c', color)
    r.classList.toggle('loose', !!n.data.free && !looseSeen); if (n.data.free) looseSeen = true
    const has = isTodo(n.data), tk = r.querySelector('.tk')
    if (has && !tk) r.append(h('button', { type: 'button', className: 'tk', role: 'checkbox', 'aria-label': '打勾', style: 'order:-1', onclick: () => tickTodo([id]) }, '✓')); else if (!has && tk) tk.remove()
    if (has) r.querySelector('.tk').setAttribute('aria-checked', n.data.todo === 1)
    r.classList.toggle('todo', has); r.classList.toggle('did', n.data.todo === 1)
    const v = String(n.data.text ?? '')
    if (r.firstChild.value !== v && document.activeElement !== r.firstChild) r.firstChild.value = v
    next.push(r)
    n.children?.forEach(k => walk(k, d + 1, d === 0 && !loose ? null : color, loose))
  }
  walk(mm.getData(), 0)
  next.forEach((r, i) => { if (rows.children[i] !== r) rows.insertBefore(r, rows.children[i] || null) })
  while (rows.children.length > next.length) rows.lastChild.remove()
  filterRows()
}
function filterRows() {
  const q = $('find').value.trim().toLowerCase()
  for (const r of $('rows').children) r.classList.toggle('dim', !!q && !r.firstChild.value.toLowerCase().includes(q))
}
const focusRow = (id, end) => { const t = $('rows').querySelector(`[data-id="${CSS.escape(id)}"] textarea`); if (t) { t.focus(); if (end) t.setSelectionRange(t.value.length, t.value.length) } }
function rowKey(e, id, t) {
  if (e.isComposing) return
  const m = mm.renderer.findNodeByUid(id), rows = [...$('rows').children].filter(r => !r.classList.contains('dim')), i = rows.findIndex(r => r.dataset.id === id)
  if (!m) { if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); whenNode(id, () => rowKey(e, id, t)) } return }
  const go = j => { if (rows[j]) { e.preventDefault(); rows[j].firstChild.focus() } }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    const nid = uid(), kid = m.isRoot || m.nodeData.children.length && m.getData('expand') !== false
    if (kid) mm.execCommand('INSERT_CHILD_NODE', false, [m], { uid: nid, text: '', isActive: false })
    else mm.execCommand('INSERT_NODE', false, [m], { uid: nid, text: '', isActive: false })
    drawOutline(); focusRow(nid)
  } else if (e.key === 'Tab') {
    e.preventDefault()
    if (m.isRoot) return
    if (e.shiftKey) { if (!m.parent.isRoot) mm.execCommand('MOVE_UP_ONE_LEVEL', m) } else { const k = m.getIndexInBrothers(); if (k > 0 && !(free.has(m) && m.layerIndex === 1)) mm.execCommand('MOVE_NODE_TO', m, m.parent.children[k - 1]) }
    const at = t.selectionStart
    drawOutline(); focusRow(id); t.setSelectionRange(at, at)
  } else if (e.key === 'Backspace' && !t.value && !m.isRoot && !m.nodeData.children.length) {
    e.preventDefault()
    const prev = rows[i - 1]?.dataset.id
    mm.execCommand('REMOVE_NODE', [m]); drawOutline(); if (prev) focusRow(prev, true)
  } else if (e.key === 'ArrowUp' && t.selectionStart === 0) go(i - 1)
  else if (e.key === 'ArrowDown' && t.selectionStart === t.value.length) go(i + 1)
}
function markRow() { }
const syncPanels = later(() => {
  if (!mm?.renderer.renderTree) return
  $('count').textContent = count(mm.getData()) + ' 个节点'
  if (outOpen() && !rowBusy) drawOutline()
}, 90)

/* ================= 历史版本 ================= */
const WHY = { a: '', b: '换回旧版本之前的样子', c: '另一个窗口存的' }
const fresher = l => l.reduce((n, v) => Math.max(n, v.at), 0)
async function pastOf(d) {
  if (d.id === doc?.id) await saveSoon.now()
  const list = await store.olds(d.id).catch(() => []), now = d.id === doc?.id ? count(mm.getData()) : count(d.root)
  const box = h('div', { className: 'pasts' })
  const rows = list.map(v => {
    const diff = v.n - now, r = h('div', { className: 'past' })
    r.append(h('button', { type: 'button', className: 'past-h', 'aria-expanded': 'false', onclick: async () => {
      const open = r.classList.contains('open')
      box.querySelectorAll('.past.open').forEach(o => { o.classList.remove('open'); o.querySelector('.past-b')?.remove(); o.firstChild.setAttribute('aria-expanded', 'false') })
      if (open) return
      const old = await store.loadOld(d.id, v.key).catch(() => null)
      if (!old) return toast('这一份读不出来了。')
      r.classList.add('open'); r.firstChild.setAttribute('aria-expanded', 'true')
      const lines = toText(old.root).trimEnd().split('\n')
      r.append(h('div', { className: 'past-b' }, h('pre', {}, lines.slice(0, 200).join('\n') + (lines.length > 200 ? '\n……' : '')), h('div', { className: 'act' }, btn('另存成一张新图', () => { closeDialog(); newDoc({ title: (old.title + ' ' + when(v.at)).slice(0, 60), look: old.look, layout: old.layout, root: old.root }, { fit: true }); toggle('lib', false) }), btn('换回这个样子', () => goBack(d.id, old, v.at), 'pri'))))
      r.scrollIntoView({ block: 'nearest' })
    } }, h('span', {}, h('b', {}, when(v.at)), h('small', {}, [`${v.n} 个节点`, diff ? `比现在${diff > 0 ? '多' : '少'} ${Math.abs(diff)} 个` : '', WHY[v.why]].filter(Boolean).join('，')))))
    return r
  })
  box.append(...rows)
  dialog(h('h2', {}, '历史版本'), h('p', {}, list.length ? `“${d.title}”改动时自动留下的。点开看内容，换回去之前，现在的样子也会留一份。` : `“${d.title}”还没有旧版本。以后每次打开后改它，都会先把原来的样子留一份。`), box, h('div', { className: 'act' }, btn('关上', closeDialog)))
}
async function goBack(id, old, at) {
  if (busy) return toast('AI 还在画这张图，等它画完，或先点“停下”。')
  closeDialog(); toggle('lib', false)
  if (id !== doc.id) { await openDoc(id); if (doc.id !== id) return }
  await settle()
  if (editor.editing()) editor.commit()
  await saveSoon.now()
  try { await store.keep(structuredClone(doc), 'b') } catch (e) { return toast('没换：现在的样子留不下来。' + (e.message || '')) }
  show({ ...doc, look: old.look || doc.look, layout: old.layout || doc.layout, root: old.root }, { fit: true })
  mark.kept = Date.now()
  touched()
  toast(`换回了${when(at)}的样子，刚才的也留着。`)
}

/* ================= 找东西 ================= */
let seek = null
function wireSeek() {
  let lit = null
  const glow = n => { lit?.group?.node.classList.remove('willjoin'); lit = n; n?.group?.node.classList.add('willjoin') }
  const jump = id => {
    const land = () => whenNode(id, n => {
      mm.renderer.clearActiveNodeList(); mm.renderer.addNodeToActiveList(n); mm.renderer.emitNodeActiveEvent(n)
      fly({ l: n.left, t: n.top, r: n.left + n.width, b: n.top + n.height }, { max: Math.max(.85, Math.min(mm.view.scale, 1.3)) })
      setTimeout(() => whenNode(id, x => sparkle(x, 18, 3)), 420)
      editor.arm()
    })
    // 收起来的分支先展开
    mm.renderer.findNodeByUid(id) ? land() : mm.renderer.expandToNodeUid(id, () => setTimeout(land, 60))
  }
  seek = installSeek($('seek'), h, icon, {
    here: () => ({ id: doc.id, root: mm.getData() }),
    docs: () => store.list(),
    peek: id => { const n = id && mm.renderer.findNodeByUid(id); glow(n || null); if (n) reveal(n) },
    back: () => editor.arm(),
    go: async (id, node) => {
      if (id && id !== doc.id) { if (busy) return toast('AI 还在画这张图，等它画完，或先点“停下”。'); await openDoc(id); if (doc.id !== id) return; await settle() }
      jump(node)
    }
  })
}

/* ================= AI ================= */
function working(text) {
  busy = new AbortController()
  $('busy').querySelector('span').textContent = text
  $('busy').hidden = false
  // AI 画的时候也隔几秒存一次
  clearInterval(pulse); let was = sign(); pulse = setInterval(() => { if (loading) return; const now = sign(); if (now === was) return; was = now; dirty = true; jot(); saveNow() }, 2500)
  $('busy').querySelector('button').onclick = () => busy?.abort()
  $('nodebar').hidden = true
  $('b-ai').disabled = true
  return busy.signal
}
let pulse = 0
function rested() { busy = null; clearInterval(pulse); $('busy').hidden = true; $('b-ai').disabled = false; placeBar() }
const say = t => { $('busy').querySelector('span').textContent = t }
// 大纲一行行到，导图就一点点长；最多每 280 毫秒画一次
function grower(draw) {
  let last = '', t = 0, wait
  const run = (text, end) => { const ready = end ? text : text.slice(0, text.lastIndexOf('\n') + 1); if (ready !== last && draw(parseOutline(ready), end) !== false) last = ready }
  return { feed: text => { const now = Date.now(); clearTimeout(wait); if (now - t > 280) { t = now; run(text) } else wait = setTimeout(() => { t = Date.now(); run(text) }, 280) }, end: text => { clearTimeout(wait); run(text, true) } }
}
function aiDialog() {
  if (!aiReady()) return noAI()
  const box = h('textarea', { id: 'ai-text', rows: 5, placeholder: '写一句话，或者把一大段零散的想法贴进来', maxLength: 30000 })
  let level = 'normal'
  const seg = h('div', { className: 'seg' })
  const draw = () => seg.replaceChildren(...[['brief', '简洁'], ['normal', '适中'], ['deep', '详细']].map(([v, t]) => btn(t, () => { level = v; draw() }, v === level ? 'sel' : '')))
  draw()
  const go = () => { const t = box.value.trim(); if (!t) return box.focus(); closeDialog(); aiMap(t, level) }
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) go() })
  dialog(h('h2', {}, '一句话，长出一张图'), h('p', {}, '会另开一张新导图，不动现在这张。'), box, h('h3', {}, '画多细'), seg,
    h('div', { className: 'act' }, btn('取消', closeDialog), btn('开始画', go, 'pri')))
  box.focus()
}
const noAI = () => HOST?.ai ? aiKey() : dialog(h('h2', {}, 'AI 还没接上'), h('p', {}, 'AI 用的是你的 Claude 账号，要在 Claude 里打开，或者用装好的 Mac 应用打开才能用。其他功能不受影响。'), h('div', { className: 'act' }, btn('知道了', closeDialog, 'pri')))
// 单独安装的版本没有登录 Claude 账号，AI 要用自己的密钥。密钥只交给外壳加密存着，页面读不回来
async function aiKey() {
  const has = await HOST.ai.has().catch(() => false)
  const box = h('input', { className: 'in', type: 'password', placeholder: has ? '已经存好一个，粘贴新的就会换掉' : '把密钥粘贴在这里', autocomplete: 'off', spellcheck: false, 'aria-label': 'AI 密钥', style: 'width:100%' })
  const note = h('p', { className: 'note', role: 'status' }, '')
  const go = async () => {
    const v = box.value.trim(); if (!v) return box.focus()
    note.textContent = '正在试这个密钥'; ok.disabled = true
    try { await HOST.ai.set(v); box.value = ''; await initAI(); closeDialog(); toast('AI 接上了。'); if (!$('look').hidden) drawLook() } catch (e) { note.textContent = explain(e) } finally { ok.disabled = false }
  }
  const ok = btn('接上', go, 'pri')
  box.addEventListener('keydown', e => { if (e.key === 'Enter') go() })
  dialog(h('h2', {}, has ? 'AI 设置' : '接上 AI'), h('p', {}, '单独安装的版本要用你自己的 Claude 密钥，在 platform.claude.com 的 API keys 里生成。它和 Claude 会员分开，按用量另外收费。不接 AI，其他功能照样能用。'), box, note,
    h('p', { className: 'note' }, '密钥加密后只存在这台设备上，只会发给 Claude。用 AI 时，会把相关的导图文字发过去。'),
    h('div', { className: 'act' }, has && btn('删掉密钥', async () => { await HOST.ai.clear(); await initAI(); closeDialog(); toast('密钥删掉了，AI 已经断开。') }), btn('取消', closeDialog), ok))
  box.focus()
}
async function aiMap(input, level) {
  const before = doc.id
  const signal = working('Claude 正在想')
  const title = input.split('\n')[0].slice(0, 24)
  let got = 0, made = false, stem = 'a' + uid()
  const draw = roots => {
    if (!roots.length) return
    const tree = toData(oneRoot(roots, title), stem)
    got = count(tree)
    if (!made) { made = true; show(make({ ...blank(tree.data.text), root: tree }), { fit: true }); mm.command.pause(); return }
    if (loading) return false
    mm.renderer.setData(mm.handleData(tree)); mm.mindMapLayoutPro?.updateNodeTree(mm.renderer.renderTree)
    mm.render(() => fitAll(420))
    say(`已经长出 ${got} 个节点`)
  }
  const g = grower(draw)
  await saveSoon.now()
  let err = null, text = ''
  try {
    const r = await askOutline(mapPrompt(input, level), { signal, onText: t => { text = t; g.feed(t) } })
    text = r.text
    if (r.truncated) err = { note: '内容太长，后面的没写完。可以选中节点继续往下想。' }
  } catch (e) { err = e; text = e.text || (e.code === 'refused' ? '' : text) }
  await settle()
  g.end(text)
  await settle()
  if (made) {
    mm.command.recovery(); mm.command.clearHistory(); mm.command.addHistory()
    doc.title = String(mm.getData().data.text).replace(LEAD, '').slice(0, 40) || title
    $('title').value = doc.title
    touched()
  } else if (doc.id !== before) await openDoc(before)
  rested()
  if (err?.code === 'refused' && made) toast(explain(err))
  else if (err) toast(err.note || explain(err) + (made ? ' 已经画出来的部分留着了。' : ''))
  else { setTimeout(() => fitAll(), 80); setTimeout(() => sparkle(mm.renderer.root, 90, 9), 700) }
}
const settle = () => new Promise(r => { const t = () => loading || mm.renderer.isRendering ? setTimeout(t, 40) : setTimeout(r, 30); t() })
function aiMenu(at) {
  if (!aiReady()) return noAI()
  pop(at.getBoundingClientRect(), menu(MODES.map(([m, t]) => [t, () => aiGrow(m)])), 'menu')
}
async function aiGrow(mode) {
  const n = one()
  if (!n || !aiReady()) return n ? noAI() : toast('先选中一个节点。')
  if (n.isGeneralization) return toast('小结上不能往下想，选一个普通节点。')
  const id = n.uid, data = n.nodeData, base = [...data.children], path = [...n.getAncestorNodes(), n].filter(x => !free.has(n) || !x.isRoot).map(x => String(x.getData('text')))
  const signal = working('Claude 正在想'), stem = 'g' + uid(), g = grower(draw)
  let made = 0
  function draw(roots) {
    const m = dataOf(id)
    if (!m || !roots.length) return
    const c = { i: 0 }
    const kids = roots.map(r => toData(r, stem, c))
    made = kids.reduce((a, k) => a + count(k), 0)
    m.children = [...base, ...kids]
    m.data.expand = true
    if (n.isRoot) mm.mindMapLayoutPro?.updateNodeTree(mm.renderer.renderTree)
    mm.render(); say(`多了 ${made} 个想法`)
  }
  mm.command.pause()
  let err = null, text = ''
  try {
    const r = await askOutline(growPrompt({ map: toText(mm.getData()), path, existing: base.map(b => String(b.data.text)) }, mode), { signal, onText: t => { text = t; g.feed(t) } })
    text = r.text
    if (r.truncated) err = { note: '太长了，后面的没写完。可以选中节点，再往下想一次。' }
  } catch (e) {
    err = e; text = e.text || (e.code === 'refused' ? '' : text)
    if (e.code === 'refused') { const m = dataOf(id); if (m) { m.children = base; mm.render() } }
  }
  g.end(text)
  await settle()
  mm.command.recovery(); mm.command.addHistory()
  rested()
  if (err) toast(err.note || explain(err))
  if (made) whenNode(id, m => {
    fly(spread([m, ...(m.parent ? [m.parent] : [])]), { max: Math.max(.8, Math.min(mm.view.scale, 1.1)) })
    if (!err) setTimeout(() => whenNode(id, x => sparkle(x, 40, 6)), 600)
  })
}
async function aiPaint(words) {
  const signal = working('Claude 正在调色')
  try {
    const r = await askJson(paintPrompt(words), signal)
    const list = (v, n) => Array.isArray(v) && v.length >= n && v.slice(0, n).every(isHex)
    if (!isHex(r?.bg) || !list(r.blobs, 4) || !list(r.root, 3) || !list(r.palette, 8)) throw { code: 'invalid_json' }
    const dark = contrast('#ffffff', r.bg) > 4, cur = resolve(doc.look), base = cur.quiet ? resolve({ theme: dark ? 'jelly' : 'candy' }) : cur
    const t = { ...structuredClone(base), id: 'my' + uid(), name: String(r.name || words).slice(0, 8), dark, bg: r.bg, blobs: r.blobs.slice(0, 4), blobA: dark ? .45 : .7,
      ink: legible(isHex(r.ink) ? r.ink : dark ? '#ffffff' : '#1a1020', r.bg, 7), root: [r.root[0], r.root[1], contrast(r.root[2], mix(r.root[0], r.root[1], .5)) > 3 ? r.root[2] : readable(mix(r.root[0], r.root[1], .5))],
      palette: r.palette.slice(0, 8).map(c => contrast(c, r.bg) < 2 ? legible(c, r.bg, 2.4) : c) }
    if (base.second === 'glass' && !dark) t.second = 'gradient', t.leaf = 'tint'
    settings.mine.unshift(t)
    setLook({ theme: t.id, custom: t }, true)
    toast(`配好了，叫“${t.name}”，已经放进外观里。`)
    setTimeout(() => sparkle(mm.renderer.root, 70, 8), 200)
  } catch (e) { toast(explain(e)) }
  rested()
}

/* ================= 导入导出 ================= */
async function openFile(file) {
  try {
    if (/\.json$/i.test(file.name)) { const j = JSON.parse(await file.text()); if (j?.app === 'xuancai-mindmap-all') { if (busy) return toast('AI 还在画这张图，等它画完，或先点“停下”。'); return await unpack(j) } }
    const r = await readFile(file)
    const known = LAYOUTS.some(l => l[0] === r.layout)
    await newDoc({ ...blank(r.title), root: r.root, ...(r.look ? { look: safeLook(r.look) } : {}), ...(known ? { layout: r.layout } : {}) }, { fit: true })
    toast(`打开了“${r.title}”，${count(r.root)} 个节点。`)
    drawers.forEach(d => { if (d === 'lib') $(d).hidden = true })
  } catch (e) { console.error(e); toast(`“${file.name}”打不开。能打开的是 XMind、Markdown、纯文字和这里存的文件。`) }
}
// 别处来的外观只收颜色和认识的选项
function safeLook(k) {
  const bad = o => !o || typeof o !== 'object', ok = t => !bad(t) && isHex(t.bg) && isHex(t.ink) && [t.blobs, t.root, t.palette].every(a => Array.isArray(a) && a.length > 2 && a.every(isHex)) && Array.isArray(t.line?.w)
  const over = {}
  for (const [key, v] of Object.entries(bad(k.over) ? {} : k.over)) if ((key === 'palette' || key === 'root' || key === 'blobs') && Array.isArray(v) && v.length > 2 && v.every(isHex) || (key === 'bg' || key === 'ink') && isHex(v) || (key === 'space' || key === 'lineScale') && v > .1 && v < 16 || key === 'lineEnd' && v > 0 && v <= 30 || key === 'dark' && typeof v === 'boolean' || (key === 'font' || key === 'second' || key === 'leaf') && /^[a-z]{2,10}$/.test(v)) over[key] = v
  if (LINES.some(l => l[0] === k.over?.line?.style)) over.line = { style: k.over.line.style }
  return ok(k.custom) ? { theme: k.theme, custom: { ...k.custom, name: String(k.custom.name).slice(0, 12), radius: +k.custom.radius || 12, blobA: +k.custom.blobA || .4 }, over } : { theme: THEMES.some(t => t.id === k.theme) ? k.theme : 'jelly', over }
}
// 页面里画的图存在页面里，Mac 应用看不到：打包成一个文件带过去
async function packAll() {
  if (editor.editing()) editor.commit()
  await saveSoon.now()
  const docs = await store.list()
  await downloads.save({ filename: '炫彩导图 全部.json', data: JSON.stringify({ app: 'xuancai-mindmap-all', v: 1, docs }) })
  return docs.length
}
async function macWay() {
  const st = await Promise.resolve(desktop?.install?.state()).catch(() => ''), have = st === 'installed' && desktop.install.open
  const go = () => desktop.install[have ? 'open' : 'request']().then(r => { if (r === 'failed' || r === 'unavailable') toast('没打开。可以自己从“应用程序”里打开炫彩导图。') }).catch(e => toast('没成功：' + e.message))
  const note = h('small', {}, '')
  dialog(h('h2', {}, '把图带到 Mac 应用'), h('p', {}, '页面里的图和 Mac 应用里的图是分开存的，带过去一次就行。'),
    h('ol', { className: 'steps' },
      h('li', {}, h('span', {}, '把页面里的图存成一个文件。', note), btn('下载全部导图', () => packAll().then(n => { note.textContent = `存好了，一共 ${n} 张。` }).catch(e => { note.textContent = e?.code === 'declined' ? '没有下载。' : '没下载成功：' + (e?.message || e) }), 'pri')),
      h('li', {}, h('span', {}, have ? '打开 Mac 应用。' : st === 'available' ? '装上 Mac 应用，再打开它。' : '打开装好的炫彩导图应用。'), have || st === 'available' ? btn(have ? '打开应用' : '安装', go, 'pri') : null),
      h('li', {}, h('span', {}, '在应用里点“我的导图”，再点“打开文件”，选刚下载的“炫彩导图 全部”。之后导出 XMind，就是不压缩的原文件。'))),
    h('div', { className: 'act' }, btn('关上', closeDialog)))
}
async function unpack(j) {
  const all = new Map((await store.list()).map(d => [d.id, d]))
  let n = 0, had = 0, last = null
  for (const d of (Array.isArray(j.docs) ? j.docs : []).slice(0, 2000)) {
    if (!d?.root?.data) continue
    const now = Date.now(), at = v => Number.isFinite(v) && v > 0 && v <= now ? v : now
    const one = make({ ...blank(String(d.title || '导图').slice(0, 60)), root: scrub(d.root), ...(d.look ? { look: safeLook(d.look) } : {}), ...(LAYOUTS.some(l => l[0] === d.layout) ? { layout: d.layout } : {}) })
    if (/^[\w-]{1,60}$/.test(d.id)) one.id = d.id
    one.created = at(d.created); one.updated = at(d.updated)
    const twin = all.get(one.id)
    if (twin) {
      if (JSON.stringify(scrub(twin.root)) === JSON.stringify(one.root)) { had++; continue }
      one.id = uid(); one.title = (one.title + ' 页面里的').slice(0, 60)
    }
    await store.save(one); all.set(one.id, one); n++
    if (!last || one.updated > last.updated) last = one
  }
  if (last) await openDoc(last.id)
  toggle('lib', true)
  toast(n ? `带进来 ${n} 张图。` + (had ? `另外 ${had} 张本来就有。` : '') : had ? '这些图这里都有了。' : '这个文件里没有导图。')
}
const cleanName = s => s.replace(/[\/\\:*?"<>|\s]+/g, ' ').trim() || '导图'
async function exportFile(kind, zipped) {
  if (kind === 'xmind' && !HOST && !desktop?.fs && downloads && !zipped) return dialog(h('h2', {}, '导出 XMind'),
    h('p', {}, '不压缩的 XMind 原文件，要在 Mac 应用里导出，会直接存进“下载”。这个页面只能下载压缩包，双击打开，里面是同一个文件。'),
    h('div', { className: 'act' }, btn('下载压缩包', () => { closeDialog(); exportFile('xmind', true) }), btn('去 Mac 应用导出', macWay, 'pri')))
  toast('正在导出')
  mm.execCommand('CLEAR_ACTIVE_NODE')
  editor.arm()
  await new Promise(r => setTimeout(r, 80))
  try {
    const f = await exportAs(kind, mm, resolve(doc.look), cleanName(doc.title))
    let disk = desktop?.fs && store.kind === 'disk'
    // 在 Mac 应用里还没允许存文件：XMind 文件只能直接写进“下载”，先问一次
    if (kind === 'xmind' && desktop?.fs && !disk) {
      const get = () => desktop.permissions.state('full-access').catch(() => '')
      if (await get() === 'prompt') await desktop.permissions.request(['full-access']).catch(console.warn)
      disk = await get() === 'granted'
    }
    if (disk) {
      const dot = f.name.lastIndexOf('.'), dir = '~/Downloads/'
      let name = f.name
      for (let i = 2; await desktop.fs.exists(dir + name); i++) name = `${f.name.slice(0, dot)} ${i}${f.name.slice(dot)}`
      await desktop.fs.writeFile(dir + name, f.data)
      toast(`“${name}”存进“下载”了。`, '在访达里看', () => desktop.shell.showItemInFolder(dir + name))
    } else if (downloads && kind === 'xmind' && !HOST) {
      // 页面里能下载的文件类型没有 .xmind，所以装在压缩包里
      await downloads.save({ filename: f.name.replace(/\.xmind$/, '') + ' XMind.zip', data: await zipOne(f.name, f.data) })
      toast('导出好了，是一个压缩包。双击打开，里面就是 XMind 文件。', '知道了', () => {})
    } else if (downloads) {
      const got = await downloads.save({ filename: f.name, data: f.data })
      HOST?.share ? toast(`“${got?.name || f.name}”存进“下载”了。`, '发给别人', () => HOST.share(got)) : toast('导出好了。')
    } else {
      const u = URL.createObjectURL(new Blob([f.data]))
      h('a', { href: u, download: f.name }).click()
      setTimeout(() => URL.revokeObjectURL(u), 5000)
      toast('导出好了。')
    }
  } catch (e) {
    if (e?.code === 'declined') return toast('没有导出。')
    console.error(e); toast('没导出成功：' + (e?.message || e))
  }
}
const outMenu = at => pop(at.getBoundingClientRect(), menu([
  ['打开 XMind、Markdown 文件', () => $('file').click(), '⌘O'], '-',
  ['导出图片', () => exportFile('png'), '⌘E'], ['导出透明底图片', () => exportFile('png-clear')], ['导出 PDF', () => exportFile('pdf')], ['导出矢量图 SVG', () => exportFile('svg')], '-',
  ['导出 XMind', () => exportFile('xmind')], ['导出 Markdown', () => exportFile('md')], ['导出纯文字', () => exportFile('txt')]
]), 'menu')

/* ================= 演示 ================= */
function present() {
  if (mode) setMode(null)
  closePop()
  const r = mm.renderer.root
  if (!r) return
  const stops = [{ t: '全图', n: null }]
  r.children.forEach(b => { stops.push({ t: b.getData('text'), n: b }); if (b.getData('expand') !== false) b.children.forEach(k => { if (k.children.length && k.getData('expand') !== false) stops.push({ t: k.getData('text'), n: k }) }) })
  stops.push({ t: '全图', n: null })
  mm.execCommand('CLEAR_ACTIVE_NODE')
  mm.setMode('readonly')
  editor.arm()
  acts = { stops, i: 0, view: { s: mm.view.scale, x: mm.view.x, y: mm.view.y } }
  document.body.classList.add('showing')
  $('show').hidden = false
  root.requestFullscreen?.().catch(() => {})
  stage(0)
}
function stage(i) {
  if (!acts || i < 0 || i >= acts.stops.length) return
  acts.i = i
  const { t, n } = acts.stops[i], lit = new Set()
  if (n) { const add = x => { lit.add(x); x.children.forEach(add) }; add(n); for (let p = n.parent; p; p = p.parent) lit.add(p) }
  const each = x => {
    const off = n && !lit.has(x)
    x.group?.node.classList.toggle('faded', !!off)
    x.children.forEach((c, k) => { const o = n && !(lit.has(c)); x._lines[k]?.node.classList.toggle('faded', !!o) })
    x.children.forEach(each)
  }
  each(mm.renderer.root)
  for (const g of document.querySelectorAll('.mm-halo')) g.style.opacity = n ? 0 : 1
  flow.setDim(n ? 0 : 1)
  fly(spread([n || mm.renderer.root]), { ms: 900, max: n ? 1.9 : 1.25, pad: [70, 90, 96, 90] })
  $('s-at').textContent = `${i + 1} / ${acts.stops.length}　${t}`
  $('s-prev').disabled = !i
  $('s-next').disabled = i === acts.stops.length - 1
}
function endShow() {
  if (!acts) return
  acts = null
  document.body.classList.remove('showing')
  $('show').hidden = true
  document.querySelectorAll('.faded').forEach(e => e.classList.remove('faded'))
  for (const g of document.querySelectorAll('.mm-halo')) g.style.opacity = ''
  flow.setDim(1)
  mm.setMode('edit')
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  setTimeout(() => fitAll(), 150)
}

/* ================= 帮助和关于 ================= */
const KEYS = [['Tab', '加下级'], ['回车', '加同级'], ['⇧Tab', '在上面插一级'], ['直接打字', '改写节点'], ['空格 / F2', '接着改文字'], ['⇧回车', '节点里换行'], ['⌫', '删除选中的（可多选）'], ['拖节点到空白处', '停在那里，线还连着'], ['方向键', '换节点'], ['⌘/', '收起或展开'], ['⌘B', '加粗'], ['双击空白处', '放一个独立主题'], ['拖到节点后面', '接上去；按住 ⌥ 只挪位置'], ['⌘ 点节点', '一次选几个'], ['⇧ 拖动', '拉框选几个'], ['⌘G', '加小结'], ['⌘Z / ⇧⌘Z', '撤销 / 重做'], ['⌘C ⌘X ⌘V', '复制 剪切 粘贴'], ['⌘J', 'AI 往下想'], ['⌘K', 'AI 画新图'], ['⌘0', '看全图'], ['⌘+ / ⌘-', '放大 / 缩小'], ['⌘O', '打开文件'], ['⌘E', '导出图片'], ['⌘F', '找节点，所有导图都能找'], ['⌘D', '加待办框 / 打勾'], ['⌘S', '马上保存']]
const FINGERS = [['点一下', '选中'], ['点两下节点', '改字'], ['点两下空白处', '放一个独立主题'], ['一指拖', '移动画布'], ['两指', '放大缩小'], ['按住节点再拖', '挪位置；靠近别的节点就接上'], ['按住再松手', '打开菜单']]
async function help() {
  const lic = h('pre', { className: 'lic' }, '')
  dialog(h('h2', {}, '炫彩导图'), h('div', { className: 'keys' }, (PHONE ? FINGERS : KEYS).map(([k, t]) => h('div', {}, h('span', {}, t), h('kbd', {}, k)))),
    h('h3', {}, '关于'), h('p', {}, '画图的底子来自开源项目 ', h('a', { href: 'https://github.com/wanglin2/mind-map', target: '_blank', rel: 'noopener' }, 'SimpleMindMap（思绪思维导图，wanglin2/mind-map）'), '，按 MIT 许可证使用。配色、动效、AI 和文件管理是自己做的。'), lic,
    h('div', { className: 'act' }, HOST?.ai && btn('AI 设置', aiKey), btn('看入门导图', () => { closeDialog(); newDoc(PHONE ? phoneWelcome() : welcome(), { fit: true }) }), btn('关上', closeDialog, 'pri')))
  lic.textContent = HOST?.license || await fetch('vendor/LICENSE-simple-mind-map.txt').then(r => r.ok ? r.text() : Promise.reject()).catch(() => 'The MIT License (MIT)\nCopyright (c) 2021-2023 The MindMap Team')
}

/* ================= 按键和按钮 ================= */
const run = {
  bold: () => { const l = picked(); if (l.length) dressNodes(l.map(n => n.uid), { fontWeight: l.every(isBold) ? 'normal' : 'bold' }) },
  undo: () => { if (editor.editing()) return; mm.execCommand('BACK') }, redo: () => { if (editor.editing()) return; mm.execCommand('FORWARD') },
  open: () => $('file').click(), save: () => { if (editor.editing()) editor.commit(); saveSoon.now().then(() => toast(store.kind === 'disk' ? '已存到 Mac。' : '暂存好了。')) },
  png: () => exportFile('png'), grow: () => aiGrow('more'), map: aiDialog, fit: () => fitAll(), find: () => { if (editor.editing()) editor.commit(); closePop(); seek.open() },
  zoom: k => mm.view.setScale(Math.min(4, Math.max(.1, k ? mm.view.scale * k : 1)), innerWidth / 2, innerHeight / 2),
  fold: () => { const n = one(); if (n && !n.isRoot && n.nodeData.children.length) mm.execCommand('SET_NODE_EXPAND', n, n.getData('expand') === false) }
}
addEventListener('keydown', e => {
  if (acts) {
    if (['ArrowRight', 'ArrowDown', ' ', 'Enter', 'PageDown'].includes(e.key)) stage(acts.i + 1)
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) stage(acts.i - 1)
    else if (e.key === 'Escape') endShow()
    else return
    e.preventDefault(); e.stopImmediatePropagation(); return
  }
  if (!mm || e.isComposing) return
  // 不管刚才点过哪个按钮，只要没在打字，删除键就删选中的
  if ((e.key === 'Backspace' || e.key === 'Delete') && deleteKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); return }
  if (mode && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); e.stopImmediatePropagation(); endMode(); return }
  if (e.key === 'Escape') { if (!$('pop').hidden) closePop(); else drawers.forEach(d => { $(d).hidden = true }); return }
  if (!(e.metaKey || e.ctrlKey) || $('dlg').open) return
  const typing = e.target.matches('input,textarea') || editor.editing(), k = e.key.toLowerCase()
  const map = { s: run.save, o: run.open, e: run.png, j: run.grow, k: run.map, d: todoKey, f: run.find, b: run.bold, 0: run.fit, '=': () => run.zoom(1.2), '+': () => run.zoom(1.2), '-': () => run.zoom(1 / 1.2), ...(HOST?.os === 'win' && !HOST.obsidian && { n: () => newDoc(), l: () => toggle('lib'), enter: present }) }
  const edit = { z: e.shiftKey ? run.redo : run.undo, y: run.redo, c: () => copy(), x: () => copy(true), '/': run.fold }
  const f = map[k] || (!typing && edit[k])
  if (f) { e.preventDefault(); e.stopImmediatePropagation(); f() }
}, true)
addEventListener('paste', e => { if (e.target.matches('input,textarea') || e.defaultPrevented) return; e.preventDefault(); paste(e.clipboardData) })
// 用鼠标点过按钮后，把键盘还给选中的节点
addEventListener('click', e => { if (e.detail && mm && !acts && e.target.closest?.('button') && !e.target.closest('dialog')) setTimeout(() => editor.arm(), 0) })
addEventListener('mousedown', () => { pressed = panel?.key || null }, true)
addEventListener('mousedown', e => { if (!$('seek').hidden && !e.target.closest('#seek,#b-find')) seek.shut(true) }, true)
addEventListener('mousedown', e => { if (!$('pop').hidden && !e.target.closest('#pop,#nodebar,#framebox,#swatches')) closePop() }, true)
addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('dropping') } })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping') })
addEventListener('drop', async e => {
  document.body.classList.remove('dropping')
  const f = e.dataTransfer.files[0]
  if (!f) return
  e.preventDefault()
  if (f.type.startsWith('image/')) { const n = one(); n ? putPicture(n, f) : toast('先选中一个节点，再把图片拖进来。') } else openFile(f)
})
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && acts) endShow() })
document.addEventListener('visibilitychange', () => { if (document.hidden) leave() })
addEventListener('blur', () => { if (!document.hasFocus()) root.classList.add('away') })
addEventListener('focus', () => root.classList.remove('away'))
addEventListener('pagehide', leave)
addEventListener('beforeunload', leave)

function wire() {
  for (const [id, i] of [['b-undo', 'undo'], ['b-redo', 'redo'], ['b-look', 'look'], ['b-play', 'play'], ['b-out', 'out'], ['b-help', 'help'], ['b-outline', 'outline'], ['b-dice', 'dice'], ['b-fit', 'fit'], ['b-box', 'box'], ['b-new', 'plus'], ['b-find', 'find'], ['b-tabs', 'down']]) { $(id).innerHTML = icon(i); $(id).setAttribute('aria-label', $(id).title) }
  const on = (id, f) => $(id).addEventListener('click', f)
  on('b-new', () => { if (busy) return toast('AI 还在画这张图，等它画完，或先点“停下”。'); newDoc() })
  $('tabs').addEventListener('wheel', e => { if (!e.deltaX) { $('tabs').scrollLeft += e.deltaY; e.preventDefault() } }, { passive: false })
  on('b-lib', () => toggle('lib')); on('b-look', () => toggle('look')); on('b-theme', () => toggle('look')); on('b-outline', () => toggle('outline'))
  wireSeek(); on('b-find', run.find)
  on('b-tabs', e => pop(e.currentTarget.getBoundingClientRect(), [h('h4', {}, `打开了 ${settings.tabs.length} 张`), ...menu(settings.tabs.map(t => [(t.id === doc.id ? '● ' : '') + t.title, () => goTab(t.id)]))], 'menu tabmenu'))
  new ResizeObserver(tabRoom).observe($('tabs')); addEventListener('resize', () => { tabRoom(); if (mm) placeBar() })
  on('b-undo', run.undo); on('b-redo', run.redo); on('b-ai', aiDialog); on('b-play', present); on('b-help', help); on('b-dice', shuffle)
  $('pop').addEventListener('scroll', cut)
  on('b-box', () => setMode(mode?.type === 'box' ? null : { type: 'box' }))
  aim()
  on('b-out', e => outMenu(e.currentTarget)); on('b-fit', run.fit); on('b-zoom', () => run.zoom()); on('b-in-z', () => run.zoom(1.2)); on('b-out-z', () => run.zoom(1 / 1.2))
  on('s-prev', () => stage(acts.i - 1)); on('s-next', () => stage(acts.i + 1)); on('s-end', endShow)
  titleBox.addEventListener('change', e => { doc.title = e.target.value.trim() || '未命名'; e.target.value = doc.title; touched(); drawTabs() })
  titleBox.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur() })
  $('file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f) })
  $('dlg').addEventListener('mousedown', e => { if (e.target === $('dlg')) { const r = $('dlg').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog() } })
}

/* ================= 手机 ================= */
function phoneUI() {
  document.body.classList.add('phone')
  // 顶上只留导图和 AI，其他按钮放到手指够得着的底部
  const bar = h('div', { className: 'isle tools', id: 'dock' }, ['b-undo', 'b-redo', 'b-find', 'b-outline', 'b-box', 'b-fit', 'b-look', 'b-play', 'b-out', 'b-help'].map($))
  $('foot').append(bar)
  installTouch(mm, { map: $('map'), direct: () => !!mode || !!links?.linking(), editing: () => editor.editing(), commit: () => editor.commit() })
  // 键盘或弹窗挡住正在改的节点时，把画布往上挪
  const clear = later(() => {
    const n = mm.renderer.activeNodeList[0]; if (!n || acts || $('pop').hidden && !editor.editing()) return
    const r = editor.editing() ? editor.box.getBoundingClientRect() : screenRect(n), p = $('pop'), low = p.hidden ? innerHeight - 24 : p.getBoundingClientRect().top - 16
    const dy = r.bottom > low ? low - r.bottom : r.top < 70 ? 80 - r.top : 0, dx = r.left < 8 ? 24 - r.left : r.right > innerWidth - 8 && r.right - r.left < innerWidth - 40 ? innerWidth - 24 - r.right : 0
    if (dx || dy) { mm.view.translateXY(dx, dy); mm.renderer.textEdit.updateTextEditNode() }
  }, 120)
  addEventListener('resize', () => { mm.resize(); clear() })
  mm.on('before_show_text_edit', () => setTimeout(clear, 260))
  new MutationObserver(clear).observe($('pop'), { attributes: true, attributeFilter: ['hidden'] })
}

/* ================= Mac 应用 ================= */
function appIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const x = c.getContext('2d')
  x.beginPath(); x.roundRect(14, 14, 228, 228, 54); x.clip()
  const g = x.createLinearGradient(0, 0, 256, 256)
  g.addColorStop(0, '#0b3a4d'); g.addColorStop(1, '#12071f'); x.fillStyle = g; x.fillRect(0, 0, 256, 256)
  x.lineCap = 'round'; x.lineWidth = 19
  ;[['#ff3d92', 176, 50, 212, 58], ['#ffd83d', 190, 128, 218, 132], ['#5cff8a', 176, 206, 210, 200], ['#19e3ff', 80, 206, 46, 200], ['#ff8a2b', 66, 128, 38, 126], ['#b58bff', 80, 50, 46, 56]].forEach(([k, a, b, e, f]) => { x.strokeStyle = k; x.beginPath(); x.moveTo(128, 128); x.quadraticCurveTo(a, b, e, f); x.stroke() })
  x.fillStyle = '#fff'; x.beginPath(); x.arc(128, 128, 34, 0, 7); x.fill()
  return c.toDataURL('image/png')
}
function macMenu() {
  const sep = { type: 'separator' }
  desktop.Menu?.setApplicationMenu([
    { label: '文件', submenu: [{ label: '新建导图', accelerator: 'CmdOrCtrl+N', click: () => newDoc() }, { label: '打开文件', accelerator: 'CmdOrCtrl+O', click: run.open }, { label: '我的导图', accelerator: 'CmdOrCtrl+L', click: () => toggle('lib', true) }, sep, { label: '保存', accelerator: 'CmdOrCtrl+S', click: run.save }, { label: '历史版本', click: () => pastOf(doc) }, { label: '找一找', accelerator: 'CmdOrCtrl+F', click: run.find }, sep, { label: '导出图片', accelerator: 'CmdOrCtrl+E', click: run.png }, { label: '导出 PDF', click: () => exportFile('pdf') }, { label: '导出 XMind', click: () => exportFile('xmind') }] },
    { role: 'editMenu' },
    { label: 'AI', submenu: [{ label: '一句话画图', accelerator: 'CmdOrCtrl+K', click: aiDialog }, { label: '从选中的节点往下想', accelerator: 'CmdOrCtrl+J', click: run.grow }] },
    { label: '显示', submenu: [{ label: '看全图', accelerator: 'CmdOrCtrl+0', click: run.fit }, { label: '大纲', click: () => toggle('outline') }, { label: '外观', click: () => toggle('look') }, sep, { label: '开始演示', accelerator: 'CmdOrCtrl+Return', click: present }] },
    { role: 'windowMenu' }
  ]).catch(console.warn)
}
// 换到“文稿”文件夹。每次更新后，应用要等用户再允许一次才能读文件夹，
// 这之前屏幕上可能是一份旧的暂存。文件夹里的永远不被它盖掉：
// 暂存里没有新内容就丢开，有新内容就另存一份。
async function useDisk() {
  const disk = new DiskStore(desktop)
  await disk.open()
  disk.onClash = () => toast('这张图在另一个窗口也改过。那一份留在“历史版本”里了。')
  const got = await recover(disk)
  const s = await disk.settings(), old = store
  try { localStorage.setItem('xc-disk', '1') } catch { }
  if (s) settings = { ...settings, ...s }
  if (!doc) { store = disk; found = got; return }
  if (editor?.editing()) editor.commit()
  capture()
  if (dirty) doc.updated = Date.now()
  saveSoon.stop(); moving = true
  let keep = false
  try {
    const onDisk = new Map((await disk.list()).map(d => [d.id, d])), had = onDisk.size > 0
    const drafts = [doc, ...(await old.list().catch(() => [])).filter(d => d.id !== doc.id)]
    for (const d of drafts) {
      const twin = onDisk.get(d.id), mine = d === doc
      const idle = d.updated === d.created && had && !twin // 没动过的入门图
      const news = !twin || d.updated > twin.updated && JSON.stringify(d.root) !== JSON.stringify(twin.root)
      if (!idle && news) {
        const was = d.id
        if (twin) { d.id = uid(); d.title = (d.title + ' 暂存的改动').slice(0, 60) }
        await disk.save(d)
        if (mine) { keep = true; settings.last = d.id }
        await old.remove(was).catch(() => {}); dropDraft(was)
      } else { await old.remove(d.id).catch(() => {}); dropDraft(d.id) }
    }
    store = disk; dirty = false
  } finally { moving = false }
  if (!keep) { const all = await disk.list(), d = all.find(x => x.id === settings.last) || all[0]; if (d) show(await disk.load(d.id)) }
  feel(); saveSettings()
  await cleanTabs(); unsaved(false)
  if (got) backAgain(); else if (disk.bad.length) toast(`有 ${disk.bad.length} 个导图文件读不了，在“我的导图”里能看到是哪个。`)
  return got || disk.bad.length
}
async function initDesktop() {
  try { desktop = await window.claude?.use?.('desktop') || null } catch { desktop = null }
  if (!desktop) return
  if (!desktop.fs) return offerInstall()
  desktop.app?.dock.setIcon(appIcon()).catch(console.warn)
  macMenu()
  let st = 'unavailable'
  try { st = await desktop.permissions.state('full-access') } catch { }
  await askDisk(st)
}
function askDisk(st, tries = 0) {
  const bar = $('ask-disk')
  let again = false
  try { again = !!localStorage.getItem('xc-disk') } catch { }
  // 应用刚打开时，权限可能要过一会儿才查得到：隔几秒再问，查到已经允许就直接打开文件夹
  if (st === 'unavailable') { if (tries < 40) setTimeout(async () => { const s = await desktop.permissions.state('full-access').catch(() => st); if (store.kind !== 'disk') askDisk(s, tries + 1) }, 3000); return }
  if (st === 'granted') return useDisk().then(() => { bar.hidden = true }).catch(e => { console.error(e); toast('读不了“炫彩导图”文件夹：' + e.message, '再试一次', () => askDisk('granted')) })
  bar.replaceChildren(h('span', {}, st === 'denied' ? '还不能存到 Mac，图只暂存在这里。' : again ? '更新好了，再允许一次就能打开你的导图。' : '允许后，图会存进“文稿”，以前存的也会出来。'), btn(st === 'denied' ? '去允许' : again ? '打开我的导图' : '存到“文稿”', async () => {
    try {
      if (st === 'denied') await desktop.permissions.manage(); else await desktop.permissions.request(['full-access'])
      const s = await desktop.permissions.state('full-access')
      if (s !== 'granted') return askDisk(s)
      const got = await useDisk(); bar.hidden = true; if (!got) toast('以后都会自动存到“文稿”里的“炫彩导图”。')
    } catch (e) { toast('没成功：' + e.message) }
  }), h('button', { type: 'button', 'aria-label': '以后再说', style: 'background:none;color:inherit', html: icon('close'), onclick: () => { bar.hidden = true } }))
  bar.hidden = false
}
async function offerInstall() {
  const s = await desktop.install?.state().catch(() => 'unavailable'), bar = $('ask-disk')
  if (s !== 'available' && !(s === 'installed' && desktop.install.open)) return
  const have = s === 'installed'
  bar.replaceChildren(h('span', {}, have ? '这台 Mac 已经装好了。' : '装成 Mac 应用，图就能存成文件。'), btn(have ? '打开应用' : '安装', () => desktop.install[have ? 'open' : 'request']().then(r => { if (r === 'installed' || r === 'opened') bar.hidden = true }).catch(e => toast('没装上：' + e.message))), h('button', { type: 'button', 'aria-label': '以后再说', style: 'background:none;color:inherit', html: icon('close'), onclick: () => { bar.hidden = true } }))
  bar.hidden = false
}

/* ================= 开场 ================= */
let found = 0
async function boot(kept) {
  if (HOST?.obsidian) return bootNote()
  wire()
  await store.open()
  found = await recover(store).catch(() => 0)
  const s = await store.settings().catch(() => null)
  if (s) settings = { ...settings, ...s }
  if (store.kind === 'memory') store.kind = 'memory'
  const wait = window.claude?.use ? initDesktop() : Promise.resolve()
  await Promise.race([wait, new Promise(r => setTimeout(r, 2600))])
  feel()
  let first = kept?.doc?.root ? kept.doc : null
  const docs = await store.list().catch(() => [])
  if (!first) { const d = docs.find(x => x.id === settings.last) || docs[0]; if (d) first = await store.load(d.id).catch(() => null) }
  if (first) show(first); else show(make(PHONE ? phoneWelcome() : welcome()), { fit: true })
  if (PHONE) await cleanTabs() // 手机可能刚打开就被系统重开一次，留下没有图的标签
  if (found) setTimeout(backAgain, 700); else if (store.bad?.length) toast(`有 ${store.bad.length} 个导图文件读不了，在“我的导图”里能看到是哪个。`)
  window.claude?.use?.('downloads').then(d => { downloads = d }).catch(() => {})
  initAI().then(ok => { if (ok && !$('look').hidden) drawLook() })
  if (HOST) HOST.flush = () => { if (editor.editing()) editor.commit(); return saveSoon.now() }
  window.claude?.hot?.snapshot?.(() => { capture(); return { doc } })
}
// Obsidian 插件里：一个标签页开一张图，文件都在笔记库里
async function bootNote() {
  document.body.classList.add('obsidian'); if (HOST.embed) document.body.classList.add('embed')
  wire()
  desktop = await window.claude.use('desktop')
  store = new DiskStore(desktop)
  store.onClash = () => toast('这张图在别处也改过。那一份留在“历史版本”里了。')
  await store.open()
  if (HOST.recover()) found = await recover(store).catch(() => 0)
  const s = await store.settings().catch(() => null)
  if (s) settings = { ...settings, ...s }
  if (HOST.embed) settings = { ...settings, motion: false, flow: false, drift: false }
  feel()
  const name = HOST.first(), at = async n => { let id = store.idOf(n); if (!id) { await store.list(); id = store.idOf(n) } return id && await store.load(id).catch(() => null) }
  const d = await at(name)
  if (!d) return HOST.broken('这个文件读不了，里面不是炫彩导图的内容，或者已经损坏。')
  show(d, HOST.embed ? { enter: false, fit: true } : {})
  if (found) setTimeout(backAgain, 700)
  initAI().then(ok => { if (ok && !$('look').hidden) drawLook() })
  HOST.flush = () => { if (editor.editing()) editor.commit(); return saveSoon.now() }
  HOST.open = async n => {
    if (doc && store.files.get(doc.id) === n) return
    busy?.abort()
    await HOST.flush()
    const d = await at(n); if (d) show(d); else HOST.broken('这个文件读不了，里面不是炫彩导图的内容，或者已经损坏。')
  }
  HOST.renamed = (a, b) => { if (store.renamed(a, b) === doc?.id) { doc.title = b.slice(0, -5); if (mark) { mark.sig = sameDoc(doc) } drawTabs() } }
  HOST.settings = s => { const { last, tabs, ...rest } = s; settings = { ...settings, ...rest, ...(HOST.embed && { motion: false, flow: false, drift: false }) }; feel(); if (!$('look').hidden) drawLook() }
  // 文件在外面被删掉：不再往回存，免得又冒出来
  HOST.gone = (n, here) => { const id = store.idOf(n); store.files.delete(id); store.cache.delete(n); if (here || id === doc?.id) { saveSoon.stop(); jotSoon.stop(); dirty = false; if (doc) doc.gone = true; dropDraft(id) } if (!$('lib').hidden) drawLib() }
  // 文件在外面变了（同步过来的，或另一个标签页改的）：这边没有没存的改动，就换成新的
  HOST.outside = later(async n => {
    if (!doc || store.files.get(doc.id) !== n || dirty || loading || busy || editor.editing()) return
    const was = store.seen.get(doc.id), d = await store.load(doc.id).catch(() => null)
    if (!d || dirty || d.updated === doc.updated) { if (d && dirty && was) store.seen.set(doc.id, was); return }
    d.view = { scale: mm.view.scale, x: mm.view.x, y: mm.view.y, w: innerWidth, h: innerHeight }
    show(d, { enter: false, fit: HOST.embed })
  }, 500)
  // 标签页藏着时大小是零，露出来再摆正
  let had = innerWidth > 0
  addEventListener('resize', () => { const now = innerWidth > 0; if (now && (!had || HOST.embed)) setTimeout(() => fitAll(0), 60); had = now })
}
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data)
if (location.hash === '#test') window.__t = { get mm() { return mm }, get doc() { return doc }, get store() { return store }, get settings() { return settings }, show, newDoc, setLook, exportAs, openFile, aiMap, aiGrow, aiPaint, resolve, skin, fitAll, initAI, scrub, THEMES, openPanel, closePop, hasFont, get frames() { return frames }, get free() { return free }, addLoose, splitOff, joinCentre, ringUp, openFrame, get links() { return links }, drawTabs, removePicked, putBack, lineOf, get panel() { return panel }, get seek() { return seek }, pastOf, saveNow, tickTodo, flipTodo }
