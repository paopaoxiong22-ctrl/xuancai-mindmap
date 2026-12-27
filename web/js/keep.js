// 防丢：边打边记的草稿，和每张图的旧版本。
// 草稿放在 localStorage，是当场写完的，所以应用突然关掉也还在；正式存好以后就删。
const KEY = 'xc-draft:'
const PIC = '?pic'
const eachNode = (n, f) => { f(n); n.children?.forEach(c => eachNode(c, f)) }

export function putDraft(d) {
  try { localStorage.setItem(KEY + d.id, JSON.stringify(d)); return true } catch { }
  // 图片太大放不下时，先只记文字和样子，图片从存好的文件里补
  try { localStorage.setItem(KEY + d.id, JSON.stringify(d, (k, v) => k === 'image' && typeof v === 'string' && v.length > 200 ? PIC : v)); return true } catch { return false }
}
export const dropDraft = id => { try { localStorage.removeItem(KEY + id) } catch { } }
export function drafts() {
  const out = []
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(KEY)) {
      try { const d = JSON.parse(localStorage.getItem(k)); if (d?.id && d.root?.data) out.push(d) } catch { }
    }
  } catch { }
  return out
}
export function refill(root, twin) {
  const pics = new Map()
  if (twin) eachNode(twin, n => { if (n.data.image) pics.set(n.data.uid, n.data.image) })
  eachNode(root, n => { if (n.data.image === PIC) { const p = pics.get(n.data.uid); if (p) n.data.image = p; else { delete n.data.image; delete n.data.imageSize } } })
  return root
}

/* 旧版本留哪些：最近 15 份都留，更早的一天留一份，一张图最多 40 份 */
export function spare(list) {
  const days = new Set(), out = []
  let kept = 0
  ;[...list].sort((a, b) => b.at - a.at).forEach((v, i) => {
    const day = new Date(v.at).toDateString()
    if (kept < 40 && (i < 15 || !days.has(day))) { kept++; days.add(day) } else out.push(v)
  })
  return out
}
// 比较内容时不算镜头位置、选中状态这些
export const same = d => JSON.stringify({ t: d.title, k: d.look, l: d.layout, r: d.root }, (k, v) => k === 'ci' || k === 'isActive' || k === 'inserting' ? undefined : v)
