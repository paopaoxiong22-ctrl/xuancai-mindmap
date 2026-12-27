// 导入导出：XMind、Markdown、文字、图片、PDF。
import { xmind, JSZip } from '../vendor/mindmap-engine.js'
import { parseOutline, toData, oneRoot, toText, uid } from './outline-text.js'
import { paintSky } from './sky.js'
import { fontCss } from './fonts.js'

const plain = html => {
  if (!/[<&]/.test(html)) return html
  const d = new DOMParser().parseFromString(String(html).replace(/<\/(p|div|li)>|<br\s*\/?>/gi, '$&\n'), 'text/html')
  return d.body.textContent.replace(/\n{3,}/g, '\n\n').trim()
}
// 连到别处的线：节点和外框都用这些字段
function linkFields(d, out) {
  const hex = v => /^#[0-9a-f]{6}$/i.test(v)
  for (const k of ['associativeLineTargets', 'associativeLinePoint', 'associativeLineTargetControlOffsets']) if (Array.isArray(d[k])) out[k] = d[k]
  if (d.associativeLineText && typeof d.associativeLineText === 'object') out.associativeLineText = d.associativeLineText
  if (d.linkBends && typeof d.linkBends === 'object') { const b = {}; for (const [k, v] of Object.entries(d.linkBends)) if (Array.isArray(v)) { const l = v.filter(q => [q?.t, q?.x, q?.y].every(n => Math.abs(n) < 1e5)).slice(0, 60).map(q => ({ t: +q.t, x: +q.x, y: +q.y })); if (l.length) b[k] = l } if (Object.keys(b).length) out.linkBends = b }
  if (d.associativeLineStyle && typeof d.associativeLineStyle === 'object') { const b = {}; for (const [k, v] of Object.entries(d.associativeLineStyle)) if (v && typeof v === 'object') { const s = {}; if (hex(v.associativeLineColor)) s.associativeLineColor = v.associativeLineColor; if (v.associativeLineWidth > 0 && v.associativeLineWidth <= 40) s.associativeLineWidth = +v.associativeLineWidth; if (/^(none|[\d., ]{1,30})$/.test(v.associativeLineDasharray)) s.associativeLineDasharray = v.associativeLineDasharray; if (hex(v.associativeLineTextColor)) s.associativeLineTextColor = v.associativeLineTextColor; if (v.associativeLineTextFontSize >= 6 && v.associativeLineTextFontSize <= 200) s.associativeLineTextFontSize = +v.associativeLineTextFontSize; if (fontCss(v.textFont)) s.textFont = v.textFont; if (/^(normal|bold|[1-9]00)$/.test(v.textWeight)) s.textWeight = String(v.textWeight); for (const t of ['textX', 'textY']) if (Math.abs(v[t]) < 1e5) s[t] = +v[t]; if (Object.keys(s).length) b[k] = s } if (Object.keys(b).length) out.associativeLineStyle = b }
  if (d.linkEnds && typeof d.linkEnds === 'object') { const b = {}, ok = q => q && Math.abs(q.u) < 9 && Math.abs(q.v) < 9; for (const [k, v] of Object.entries(d.linkEnds)) { const e = {}; for (const t of 'ab') if (ok(v?.[t])) e[t] = { u: +v[t].u, v: +v[t].v }; if (Object.keys(e).length) b[k] = e } if (Object.keys(b).length) out.linkEnds = b }
}
function scrubFrame(f) {
  const out = { text: plain(String(f.text ?? '')).slice(0, 200) }, color = v => /^(#[0-9a-f]{3,8}|transparent|rgba?\([\d., ]+\))$/i.test(v)
  for (const k of ['strokeColor', 'fill', 'textFill', 'color']) if (color(f[k])) out[k] = f[k]
  if (/^[\w-]{1,60}$/.test(f.groupId)) out.groupId = f.groupId
  if (/^(none|[\d., ]{1,30})$/.test(f.strokeDasharray)) out.strokeDasharray = f.strokeDasharray
  for (const [k, max] of [['radius', 60], ['strokeWidth', 40]]) if (f[k] >= 0 && f[k] <= max) out[k] = +f[k]
  if (f.pad && typeof f.pad === 'object') { const p = {}; for (const k of 'ltrb') if (f.pad[k] >= 0 && f.pad[k] <= 2000) p[k] = +f.pad[k]; if (Object.keys(p).length) out.pad = p }
  if (f.wide && f.link && typeof f.link === 'object') { const l = {}; linkFields(f.link, l); if (l.associativeLineTargets) out.link = l }
  if (f.wide) { out.wide = true; if (f.only) out.only = true; out.groupId ||= uid() }
  return out
}
const hex6 = v => /^#[0-9a-f]{6}$/i.test(v)
export function scrubGrad(g) {
  if (!g || !['off', 'on'].includes(g.k)) return undefined
  return { k: g.k, ...(hex6(g.a) ? { a: g.a } : {}), ...(hex6(g.b) ? { b: g.b } : {}), ...(g.s >= 0 && g.s <= 1 ? { s: +g.s } : {}), ...(g.all ? { all: true } : {}) }
}
function scrubLine(l) {
  const out = {}, g = scrubGrad(l.g)
  if (l.w > 0 && l.w <= 30) out.w = +l.w
  if (g) out.g = g
  if (l.e > 0 && l.e <= 30) out.e = +l.e
  return Object.keys(out).length ? out : null
}
// 外来的文件只留认识的字段，链接只收网页地址，图片只收内嵌图片
export function scrub(node, depth = 0) {
  const d = node?.data || {}, out = { text: plain(String(d.text ?? '')).slice(0, 4000), uid: typeof d.uid === 'string' ? d.uid : uid(), expand: depth === 0 || d.expand !== false }
  if (depth === 1 && Math.abs(d.free?.x) < 1e5 && Math.abs(d.free?.y) < 1e5) out.free = { x: +d.free.x, y: +d.free.y }
  if (out.free && d.cap && /^[\w-]{1,60}$/.test(d.cap.g)) out.cap = { g: d.cap.g, ...(Math.abs(d.cap.x) < 1e5 && Math.abs(d.cap.y) < 1e5 ? { x: +d.cap.x, y: +d.cap.y } : {}) }
  if (depth && (d.todo === 0 || d.todo === 1)) out.todo = d.todo
  if (d.note) out.note = plain(String(d.note))
  if (/^https?:\/\//.test(d.hyperlink || '')) { out.hyperlink = d.hyperlink; out.hyperlinkTitle = String(d.hyperlinkTitle || '') }
  if (Array.isArray(d.tag) && d.tag.length) out.tag = d.tag.map(t => typeof t === 'object' ? { text: String(t.text) } : String(t))
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);/.test(d.image || '') && d.imageSize) {
    out.image = d.image; out.imageTitle = ''
    out.imageSize = { width: +d.imageSize.width || 200, height: +d.imageSize.height || 120, custom: !!d.imageSize.custom }
  }
  if (Array.isArray(d.generalization) && d.generalization.length) out.generalization = d.generalization.map(g => ({ ...(Array.isArray(g.range) ? { range: g.range.map(Number) } : {}), text: plain(String(g.text ?? '概要')), uid: uid(), expand: true }))
  const hex = v => /^#[0-9a-f]{6}$/i.test(v)
  for (const k of ['branchColor', 'fillColor', 'color', 'borderColor']) if (hex(d[k])) out[k] = d[k]
  for (const k of ['ci', 'customTextWidth']) if (Number.isFinite(d[k])) out[k] = d[k]
  if (depth && Math.abs(d.shift?.x) < 1e5 && Math.abs(d.shift?.y) < 1e5 && typeof d.shift.p === 'string') out.shift = { x: +d.shift.x, y: +d.shift.y, p: d.shift.p, ...(/^(left|right|top|bottom)$/.test(d.shift.d) ? { d: d.shift.d } : {}) }
  for (const k of ['branchLine', 'ownLine']) if (d[k] && typeof d[k] === 'object') { const l = scrubLine(d[k]); if (l) out[k] = l }
  if (d.fontSize >= 6 && d.fontSize <= 200) out.fontSize = +d.fontSize
  if (d.borderWidth >= 0 && d.borderWidth <= 40) out.borderWidth = +d.borderWidth
  if (fontCss(d.fontFamily)) out.fontFamily = d.fontFamily
  for (const k of ['fontWeight', 'fontStyle', 'textDecoration', 'shape', 'dir']) if (typeof d[k] === 'string' && /^[\w-]{1,40}$/.test(d[k])) out[k] = d[k]
  linkFields(d, out)
  if (d.outerFrame && typeof d.outerFrame === 'object') out.outerFrame = scrubFrame(d.outerFrame)
  return { data: out, children: (Array.isArray(node?.children) ? node.children : []).map(c => scrub(c, depth + 1)) }
}

// XMind 里不连着中心的“自由主题”，引擎不读，这里补上
async function openXmind(file) {
  const tree = await xmind.parseXmindFile(file)
  try {
    const zip = await JSZip.loadAsync(file), json = zip.files['content.json']
    const top = json ? JSON.parse(await json.async('string'))[0]?.rootTopic : null, loose = top?.children?.detached || []
    if (top) ticks(tree, top)
    for (const [i, t] of loose.entries()) {
      const n = await xmind.transformXmind(JSON.stringify([{ rootTopic: t }]), zip.files)
      ticks(n, t)
      n.data.free = { x: Math.round(Number(t.position?.x) || 260), y: Math.round(Number(t.position?.y) || 260 + i * 70) }
      tree.children.push(n)
    }
  } catch (e) { console.warn('自由主题没读全', e) }
  return tree
}
// 待办在 XMind 里是任务标记：0% 或完成
function ticks(n, t) {
  const m = (t.markers || []).map(x => x.markerId)
  if (m.includes('task-done')) n.data.todo = 1; else if (m.some(x => /^task-/.test(x))) n.data.todo = 0
  ;(t.children?.attached || []).forEach((c, i) => { if (n.children?.[i]) ticks(n.children[i], c) })
}
export async function zipOne(name, data) { const z = new JSZip(); z.file(name, data); return z.generateAsync({ type: 'uint8array' }) }
async function saveXmind(tree, title) {
  const walk = n => ({ data: { ...n.data, note: n.data.note || undefined }, children: (n.children || []).map(walk) })
  const blob = await xmind.transformToXmind(walk(tree), title), loose = new Map(tree.children.filter(c => c.data.free).map(c => [c.data.uid, c.data.free]))
  const marks = new Map(), look = n => { if (n.data.todo === 0 || n.data.todo === 1) marks.set(n.data.uid, n.data.todo); n.children?.forEach(look) }
  look(tree)
  if (!loose.size && !marks.size) return new Uint8Array(await blob.arrayBuffer())
  const zip = await JSZip.loadAsync(blob), sheets = JSON.parse(await zip.files['content.json'].async('string')), kids = sheets[0].rootTopic.children
  const mark = t => { if (marks.has(t.id)) t.markers = [{ markerId: marks.get(t.id) ? 'task-done' : 'task-start' }]; t.children?.attached?.forEach(mark) }
  mark(sheets[0].rootTopic)
  if (loose.size) kids.detached = kids.attached.filter(t => loose.has(t.id)).map(t => ({ ...t, position: loose.get(t.id) }))
  kids.attached = kids.attached.filter(t => !loose.has(t.id))
  zip.file('content.json', JSON.stringify(sheets))
  return zip.generateAsync({ type: 'uint8array' })
}

export async function readFile(file) {
  const name = file.name.replace(/\.[^.]+$/, ''), ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'xmind') return { title: name, root: scrub(await openXmind(file)) }
  const text = await file.text()
  if (ext === 'json' || ext === 'smm') {
    const j = JSON.parse(text)
    if (!j.root?.data && !j.data) throw new Error('这个文件里没有导图')
    const own = j.app === 'xuancai-mindmap'
    return { title: own && j.title || name, root: scrub(j.root || j), look: own ? j.look : undefined, layout: typeof j.layout === 'string' ? j.layout : undefined }
  }
  const roots = parseOutline(text)
  if (!roots.length) throw new Error('这个文件是空的')
  return { title: name, root: toData(oneRoot(roots, name)) }
}

const bytes = async url => new Uint8Array(await (await blobOf(url)).arrayBuffer())
async function blobOf(dataUrl) {
  const [head, body] = dataUrl.split(','), raw = /base64/.test(head) ? atob(body) : decodeURIComponent(body)
  const u8 = Uint8Array.from(raw, c => c.charCodeAt(0))
  return new Blob([u8], { type: head.slice(5).split(';')[0] })
}
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })

export async function picture(mm, look, transparent) {
  const png = await mm.doExport.png('map', true)
  if (transparent) return png
  const img = await load(png), c = document.createElement('canvas')
  c.width = img.width; c.height = img.height
  const x = c.getContext('2d')
  await paintSky(x, img.width, img.height, look, Math.max(devicePixelRatio, 2))
  x.drawImage(img, 0, 0)
  return c.toDataURL('image/png')
}
export async function exportAs(kind, mm, look, title) {
  const tree = mm.getData()
  switch (kind) {
    case 'png': return { name: title + '.png', data: await bytes(await picture(mm, look)) }
    case 'png-clear': return { name: title + ' 透明底.png', data: await bytes(await picture(mm, look, true)) }
    case 'pdf': return { name: title + '.pdf', data: await bytes(await mm.doExportPDF.pdf(await picture(mm, look))) }
    case 'svg': {
      const { node } = await mm.doExport.getSvgData()
      node.css('background-color', look.bg)
      return { name: title + '.svg', data: node.svg() }
    }
    case 'md': return { name: title + '.md', data: toText(tree, true) }
    case 'txt': return { name: title + '.txt', data: toText(tree) }
    case 'xmind': return { name: title + '.xmind', data: await saveXmind(tree, title) }
  }
}
// 图片放进节点前先缩小，免得文件太大
export async function shrink(file, max = 900) {
  const url = URL.createObjectURL(file)
  try {
    const img = await load(url), k = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k))
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    const type = /png|gif|webp|svg/.test(file.type) ? 'image/webp' : 'image/jpeg'
    return { url: c.toDataURL(type, .86), title: '', width: c.width, height: c.height }
  } finally { URL.revokeObjectURL(url) }
}
