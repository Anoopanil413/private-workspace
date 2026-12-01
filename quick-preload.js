// Preload for the quick-note window (sandboxed): save the text (resolves to { ok, error }),
// cancel, and hear whether screen-capture protection is on.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quick', {
  save: (text) => ipcRenderer.invoke('quick:save', String(text).slice(0, 20000)),
  cancel: () => ipcRenderer.send('quick:cancel'),
  onState: (fn) => ipcRenderer.on('quick:state', (_e, s) => fn({ protected: !!(s && s.protected) })),
});
