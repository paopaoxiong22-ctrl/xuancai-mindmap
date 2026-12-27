// 节点打字：选中节点后直接打字就能改，中文输入法第一个字母也不会丢。
// 做法是让输入框一直待命在选中的节点上（看不见），一开始输入就显示出来。
export function installEditor(mm, hooks) {
  const te = mm.renderer.textEdit
  const box = document.createElement('div')
  box.className = 'smm-node-edit-wrap node-edit'
  box.setAttribute('contenteditable', 'plaintext-only')
  if (box.contentEditable !== 'plaintext-only') box.setAttribute('contenteditable', 'true')
  box.setAttribute('role', 'textbox')
  box.setAttribute('aria-label', '节点文字')
  box.spellcheck = false
  document.body.append(box)
  te.textEditNode = box

  let said = null // 正在打的字；输入法还没选好的拼音不算
  const only = () => { const l = mm.renderer.activeNodeList; return l.length === 1 ? l[0] : null }
  const place = r => {
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', minWidth: Math.max(r.width, 12) + 'px', minHeight: r.height + 'px' })
  }
  const textRect = n => n._textData.node.node.getBoundingClientRect()
  const hideText = n => { if (n._textData) n._textData.node.node.style.visibility = 'hidden' }

  te.getEditText = () => box.innerText.replace(/\u200b/g, '').replace(/\r/g, '').replace(/\n$/, '')
  te.registerTmpShortcut = () => {}
  te.removeTextEditEl = () => box.remove()
  te.updateTextEditNode = () => {
    const n = te.currentNode
    if (!te.showTextEdit || !n) return
    place(textRect(n))
    hideText(n)
  }
  te.showEditTextBox = ({ node, rect, isInserting, isFromKeyDown, isFromScale }) => {
    if (te.showTextEdit) return
    if (!isFromScale) mm.emit('before_show_text_edit')
    const scale = mm.view.scale
    node.style.domText(box, scale)
    if (!isFromKeyDown) box.textContent = te.cacheEditingText || node.getData('text') || ''
    box.style.display = 'block'
    box.style.maxWidth = mm.opt.textAutoWrapWidth * scale + 4 + 'px'
    box.classList.add('on')
    place(rect)
    te.setIsShowTextEdit(true)
    if (!isFromKeyDown) {
      box.focus({ preventScroll: true })
      const sel = getSelection(), range = document.createRange()
      range.selectNodeContents(box)
      if (!isInserting) range.collapse(false)
      sel.removeAllRanges(); sel.addRange(range)
      hideText(node)
    }
    te.cacheEditingText = ''
    said = null
  }

  function arm() {
    if (te.showTextEdit) return
    // 手机上不待命，不然键盘会一直弹出来；点两下或按“改字”才打字
    const n = mm.opt.readonly || hooks.phone ? null : only(), at = document.activeElement
    const words = at && at !== document.body && at !== box && at.matches('input,textarea,select,[contenteditable]')
    if (!n || !n._textData) {
      box.classList.remove('on'); box.style.display = 'none'
      // 点过的按钮会一直占着键盘，松开它，按键才回到导图
      if (at && at !== document.body && !words && !at.closest('dialog')) at.blur()
      return
    }
    if (words) return
    box.classList.remove('on')
    box.textContent = ''
    box.style.display = 'block'
    place(textRect(n))
    box.focus({ preventScroll: true })
  }
  const edit = () => { const n = only(); if (n && !te.showTextEdit) te.show({ node: n }) }
  const begin = () => { const n = only(); if (n && !te.showTextEdit) te.show({ node: n, isFromKeyDown: true }) }
  // 引擎收起输入框时会隐藏它，这里再让它回去待命
  mm.on('node_active', () => setTimeout(arm, 0))
  mm.on('hide_text_edit', (el, list, node) => {
    said = null
    if (node?._textData) node._textData.node.node.style.visibility = ''
    box.classList.remove('on')
    setTimeout(arm, 0)
  })
  mm.on('draw_click', () => setTimeout(arm, 0))
  mm.on('node_click', () => setTimeout(arm, 0))

  box.addEventListener('compositionstart', begin)
  // 菜单里的“删除”，或者输入法吞掉了按键：没在打字就是删节点
  box.addEventListener('beforeinput', e => { if (!te.showTextEdit && /^delete/.test(e.inputType) && !e.isComposing) { e.preventDefault(); hooks.remove() } })
  box.addEventListener('beforeinput', e => { if (/^insert/.test(e.inputType) && !/Paste|Drop/.test(e.inputType)) begin() })
  box.addEventListener('input', () => { if (te.showTextEdit) { te.emitTextChangeEvent(); if (te.currentNode) hideText(te.currentNode) } })
  const note = e => { if (te.showTextEdit && te.currentNode && !e.isComposing) { said = { id: te.currentNode.uid, text: te.getEditText() }; hooks.typing?.() } }
  box.addEventListener('input', note)
  box.addEventListener('compositionend', () => setTimeout(() => note({}), 0))
  box.addEventListener('mousedown', e => e.stopPropagation())
  box.addEventListener('click', e => e.stopPropagation())
  box.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) { e.stopPropagation(); return }
    if (!te.showTextEdit) {
      if (e.key === ' ' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); e.stopPropagation(); const n = only(); if (n) te.show({ node: n }) }
      return
    }
    const done = e.key === 'Enter' && !e.shiftKey || e.key === 'Tab' || e.key === 'Escape'
    if (done) {
      e.preventDefault(); e.stopPropagation()
      te.hideEditTextBox()
      if (e.key === 'Tab') mm.execCommand(e.shiftKey ? 'INSERT_PARENT_NODE' : 'INSERT_CHILD_NODE')
      return
    }
    if (!(e.metaKey || e.ctrlKey)) e.stopPropagation()
  })
  box.addEventListener('paste', e => {
    e.stopPropagation()
    if (te.showTextEdit) {
      if (box.contentEditable !== 'plaintext-only') { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }
      return
    }
    e.preventDefault()
    hooks.paste(e.clipboardData)
  })
  return { arm, box, edit, editing: () => te.showTextEdit, words: () => te.getEditText(), typed: () => te.showTextEdit ? said : null, commit: () => te.hideEditTextBox() }
}
