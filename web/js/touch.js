// 手机上用手指：一指拖画布，两指放大缩小，点一下选中，点两下改字或放主题，
// 按住节点再拖是挪节点，按住不动松手是菜单。做法是把手指动作换成软件本来就认识的鼠标动作。
const HOLD = 380, SLOP = 9
export function installTouch(mm, { map, direct, editing, commit }) {
  let g = null, last = null, glide = 0
  const fire = (type, t, el, more) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: t.clientX, clientY: t.clientY, screenX: t.screenX, screenY: t.screenY, button: 0, buttons: type === 'mouseup' || type === 'click' ? 0 : 1, detail: 1, ...more }))
  const pan = (dx, dy) => mm.view.translateXY(dx, dy)
  const stopGlide = () => { cancelAnimationFrame(glide); glide = 0 }
  const node = el => el.closest?.('.smm-node')
  const live = el => { const n = node(el); return !!n && mm.renderer.activeNodeList.some(a => a.group?.node === n && !a.isRoot) }
  const pair = ts => { const [a, b] = ts; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } }
  // 连线上的圆点、线上的字、正在拉框或连线：手指直接当鼠标用
  const handle = el => direct() || !!el.closest?.('.mm-dots,.mm-word')
  const grab = () => { g.kind = 'drag'; navigator.vibrate?.(12); fire('mousedown', g.t0, g.el) }

  map.addEventListener('touchstart', e => {
    stopGlide()
    if (editing() && e.target.closest('.node-edit')) return
    e.preventDefault()
    if (editing()) commit()
    clearTimeout(g?.timer)
    if (e.touches.length === 2) {
      if (g?.kind === 'drag') { fire('mouseup', g.t, g.el) }
      g = { kind: 'pinch', p: pair(e.touches) }
      return
    }
    if (e.touches.length > 2) return
    const t = e.touches[0], el = e.target
    g = { kind: 'wait', t0: t, t, el, at: Date.now(), trail: [] }
    if (handle(el)) return grab()
    if (node(el) && !live(el)) g.timer = setTimeout(() => { if (g?.kind === 'wait') { g.held = true; fire('mousedown', g.t0, el); fire('mouseup', g.t0, el); fire('click', g.t0, el); navigator.vibrate?.(18) } }, HOLD)
    else g.timer = setTimeout(() => { if (g?.kind === 'wait') { g.held = true; navigator.vibrate?.(18) } }, HOLD)
  }, { passive: false })

  addEventListener('touchmove', e => {
    if (!g) return
    if (e.cancelable) e.preventDefault()
    if (g.kind === 'pinch') {
      if (e.touches.length < 2) return
      const p = pair(e.touches), v = mm.view
      pan(p.x - g.p.x, p.y - g.p.y)
      v.setScale(Math.min(4, Math.max(.1, v.scale * p.d / g.p.d)), p.x, p.y)
      g.p = p
      return
    }
    const t = e.touches[0], dx = t.clientX - g.t.clientX, dy = t.clientY - g.t.clientY
    if (g.kind === 'wait') {
      if (Math.hypot(t.clientX - g.t0.clientX, t.clientY - g.t0.clientY) < SLOP) return
      clearTimeout(g.timer)
      if (node(g.el) && (g.held || live(g.el))) grab(); else g.kind = 'pan'
    }
    if (g.kind === 'drag') fire('mousemove', t, document.elementFromPoint(t.clientX, t.clientY) || map)
    if (g.kind === 'pan') { pan(dx, dy); g.trail.push([Date.now(), dx, dy]); g.trail = g.trail.slice(-5) }
    g.t = t
  }, { passive: false })

  addEventListener('touchend', e => {
    if (!g) return
    clearTimeout(g.timer)
    const { kind, el, t, t0, held } = g
    if (kind === 'pinch') { if (!e.touches.length) g = null; return }
    if (e.touches.length) return
    if (kind === 'drag') { fire('mouseup', t, document.elementFromPoint(t.clientX, t.clientY) || el); if (Math.hypot(t.clientX - t0.clientX, t.clientY - t0.clientY) < SLOP) fire('click', t, el) }
    if (kind === 'pan') {
      const near = g.trail.filter(v => Date.now() - v[0] < 90); let vx = near.reduce((a, v) => a + v[1], 0) / 5, vy = near.reduce((a, v) => a + v[2], 0) / 5
      const run = () => { vx *= .93; vy *= .93; if (Math.hypot(vx, vy) < .4) { glide = 0; return } pan(vx, vy); glide = requestAnimationFrame(run) }
      if (near.length > 2) run()
    }
    if (kind === 'wait') {
      if (held) fire('contextmenu', t, el, { button: 2, buttons: 0 })
      else {
        fire('mousedown', t, el); fire('mouseup', t, el); fire('click', t, el)
        const two = last && Date.now() - last.at < 330 && Math.hypot(last.x - t.clientX, last.y - t.clientY) < 26
        last = two ? null : { at: Date.now(), x: t.clientX, y: t.clientY }
        if (two) fire('dblclick', t, document.elementFromPoint(t.clientX, t.clientY) || el, { detail: 2 })
      }
    }
    g = null
  })
  addEventListener('touchcancel', () => { if (!g) return; clearTimeout(g.timer); if (g.kind === 'drag') fire('mouseup', g.t, g.el); g = null })
}
