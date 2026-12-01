// Preload for the quick-note window (sandboxed): save the text, or cancel.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quick', {
  save: (text) => ipcRenderer.send('quick:save', String(text).slice(0, 20000)),
  cancel: () => ipcRenderer.send('quick:cancel'),
});
