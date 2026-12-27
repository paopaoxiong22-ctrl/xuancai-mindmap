const { contextBridge, ipcRenderer } = require('electron')
const CALLS = ['fs', 'trash', 'reveal', 'menu', 'ai-has', 'ai-set', 'ai-clear', 'ai-ask', 'ai-stop', 'flushed'], EVENTS = ['menu', 'ai-text', 'flush']
contextBridge.exposeInMainWorld('xcShell', {
  os: process.platform === 'darwin' ? 'mac' : 'win',
  call: (ch, ...a) => { if (!CALLS.includes(ch)) throw new Error(ch); return ipcRenderer.invoke(ch, ...a) },
  on: (ch, f) => { if (EVENTS.includes(ch)) ipcRenderer.on(ch, (_, v) => f(v)) }
})
