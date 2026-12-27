// 找东西：⌘F 打开，先找这张图，再找别的导图；回车就跳过去。
export const bare = s => String(s ?? '').replace(/\s+/g, ' ').trim()
const strip = v => typeof v === 'object' && v ? v.text : v
export function scan(root, q, max = 40) {
  const hits = [], notes = [], walk = (n, path) => {
    if (hits.length + notes.length > 400) return
    const d = n.data, t = bare(d.text), row = { uid: d.uid, text: t, path: d.free ? [] : path }
    if (t.toLowerCase().includes(q)) hits.push(row)
    else {
      const more = [d.note, d.hyperlink, ...(d.tag || []).map(strip), ...[].concat(d.generalization || []).map(g => g?.text)].map(bare).find(s => s.toLowerCase().includes(q))
      if (more) notes.push({ ...row, more })
    }
    n.children?.forEach(c => walk(c, [...row.path, t]))
  }
  walk(root, [])
  return [...hits, ...notes].slice(0, max)
}
export function installSeek(box, h, icon, hooks) {
  let rows = [], at = 0, docs = null, job = 0
  const input = h('input', { className: 'in', type: 'search', id: 'seek-q', placeholder: '找一找，所有导图里的字都能找', autocomplete: 'off', spellcheck: false, 'aria-label': '找一找' })
  const list = h('div', { className: 'hits', role: 'listbox' }), tip = h('p', { className: 'note' }, '')
  box.append(h('div', { className: 'seekbar' }, h('span', { html: icon('find') }), input, h('button', { type: 'button', 'aria-label': '关上', html: icon('close'), onclick: () => shut() })), list, tip)
  const mark = (s, q) => { const i = s.toLowerCase().indexOf(q); if (i < 0) return [s.slice(0, 80)]; const a = Math.max(0, i - 24); return [(a ? '…' : '') + s.slice(a, i), h('mark', {}, s.slice(i, i + q.length)), s.slice(i + q.length, i + q.length + 60)] }
  function draw() {
    const q = bare(input.value).toLowerCase(), here = hooks.here()
    rows = []; const kids = []
    if (q) {
      const add = (title, id, hits) => {
        if (!hits.length) return
        kids.push(h('h4', {}, title))
        for (const r of hits) {
          const i = rows.length
          rows.push({ ...r, doc: id })
          kids.push(h('button', { type: 'button', className: 'hit', role: 'option', onclick: () => go(i), onmousemove: () => { if (at !== i) pick(i, true) } }, h('b', {}, mark(r.text, q)), r.more ? h('small', {}, mark(r.more, q)) : null, r.path.length ? h('small', { className: 'path' }, r.path.slice(-3).map(s => s.slice(0, 16)).join(' › ')) : null))
        }
      }
      add('这张图', null, scan(here.root, q))
      let left = 60
      for (const d of docs || []) if (d.id !== here.id && left > 0) {
        const hits = scan(d.root, q, 8)
        if (!hits.length && bare(d.title).toLowerCase().includes(q)) hits.push({ uid: d.root.data.uid, text: d.title, path: [] })
        left -= hits.length
        add(d.title, d.id, hits)
      }
    }
    list.replaceChildren(...kids)
    tip.textContent = !q ? '↑↓ 选，回车跳过去，Esc 关上。' : rows.length ? '' : docs ? '哪张图里都没有找到。换个词试试。' : '正在找别的导图…'
    tip.hidden = !tip.textContent
    pick(0, true)
  }
  function pick(i, still) {
    if (!rows.length) return hooks.peek(null)
    at = (i + rows.length) % rows.length
    const all = list.querySelectorAll('.hit')
    all.forEach((e, k) => { e.classList.toggle('sel', k === at); e.setAttribute('aria-selected', k === at) })
    if (!still) { all[at].scrollIntoView({ block: 'nearest' }); hooks.peek(rows[at].doc ? null : rows[at].uid) }
  }
  function go(i) { const r = rows[i]; if (!r) return; shut(true); hooks.go(r.doc, r.uid) }
  input.addEventListener('input', e => { if (!e.isComposing) draw() })
  input.addEventListener('compositionend', draw)
  box.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) return e.stopPropagation()
    const f = { ArrowDown: () => pick(at + 1), ArrowUp: () => pick(at - 1), Enter: () => go(at), Escape: () => shut() }[e.key]
    if (f) { e.preventDefault(); f() }
    if (f || !(e.metaKey || e.ctrlKey)) e.stopPropagation()
  })
  function shut(gone) { if (box.hidden) return; box.hidden = true; job++; hooks.peek(null); if (!gone) hooks.back() }
  async function open() {
    if (!box.hidden) { input.select(); input.focus(); return }
    box.hidden = false; docs = null; at = 0
    draw(); input.focus(); input.select()
    const mine = ++job, all = await hooks.docs().catch(() => [])
    if (mine === job) { docs = all; const keep = at; draw(); if (keep < rows.length) pick(keep, true) }
  }
  return { open, shut }
}
