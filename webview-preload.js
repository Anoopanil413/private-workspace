// Trusted preload for pages inside the workspace (sandboxed: no Node access).
//
// Chromium shows <input type="file"> pickers from a separate helper process, whose window
// this app cannot protect from screen capture. So we cancel that picker and ask the main
// process to show its own Open dialog (in-process, protected by native-guard), then hand
// the chosen files to the page exactly as a normal pick would.
const { ipcRenderer, contextBridge } = require('electron');

// The File System Access pickers use the same unprotectable helper; hide them so sites
// fall back to <input type="file">. showPicker() is routed through click() below.
contextBridge.executeInMainWorld({
  func: () => {
    for (const k of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
      try { delete window[k]; } catch {}
      try { Object.defineProperty(window, k, { value: undefined, configurable: false, writable: false }); } catch {}
    }
    // window.print() opens the Windows print dialog, which is hosted by explorer.exe and
    // cannot be protected. Ask the preload (via a DOM event) to save a PDF instead.
    window.print = function print() { window.dispatchEvent(new CustomEvent('__workspace-print')); };
    // A plain window.open() would become a workspace tab, and a tab can't hand the page a
    // window handle (window.open returns null). Same-site scripts often need that handle
    // (e.g. to postMessage a PDF's address to the viewer they opened), so ask for a
    // protected pop-up instead. Links and cross-site opens still go to tabs.
    const open = window.open;
    window.open = function (url, target, features) {
      let sameSite = false;
      try { sameSite = url != null && url !== '' && new URL(String(url), location.href).origin === location.origin; } catch {}
      if (sameSite && !features) features = 'popup';
      return open.call(this, url, target, features);
    };
    const proto = HTMLInputElement.prototype;
    if (proto.showPicker) {
      const orig = proto.showPicker;
      proto.showPicker = function showPicker() {
        if (this.type === 'file') { this.click(); return; }
        return orig.call(this);
      };
    }
    // Camera / microphone in use: count the live tracks this page got, and tell the
    // preload (by event name, which crosses worlds) so the tab can show 🎥 🎙.
    const md = navigator.mediaDevices;
    if (md && typeof md.getUserMedia === 'function') {
      const getUserMedia = md.getUserMedia.bind(md);
      const live = new Set();
      const report = () => {
        let video = false;
        let audio = false;
        for (const t of live) {
          if (t.readyState !== 'live') { live.delete(t); continue; }
          if (t.kind === 'video') video = true; else audio = true;
        }
        window.dispatchEvent(new Event(`__workspace-media-${video ? 1 : 0}${audio ? 1 : 0}`));
      };
      md.getUserMedia = function (constraints) {
        return getUserMedia(constraints).then((stream) => {
          for (const t of stream.getTracks()) {
            live.add(t);
            t.addEventListener('ended', report);
            const stop = t.stop.bind(t);
            t.stop = () => { stop(); report(); };
          }
          report();
          return stream;
        });
      };
    }
  },
});

window.addEventListener('__workspace-print', () => ipcRenderer.invoke('workspace-print'));
for (const v of [0, 1]) {
  for (const a of [0, 1]) {
    window.addEventListener(`__workspace-media-${v}${a}`, () => ipcRenderer.send('media:live', { video: !!v, audio: !!a }));
  }
}

// Ctrl + mouse wheel zooms the page (Electron itself doesn't). Measured here because only
// the page sees how far the wheel moved. Real input only, and not when the page uses
// Ctrl+wheel itself (maps cancel it); checked after the page's own handlers have run.
window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || !e.isTrusted) return;
  const lines = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1; // lines / pages to pixels
  const deltaY = e.deltaY * lines;
  setTimeout(() => { if (!e.defaultPrevented) ipcRenderer.send('page:zoom-wheel', deltaY); }, 0);
}, { passive: true });

let picking = false;

window.addEventListener('click', async (e) => {
  const input = e.target;
  if (!(input instanceof HTMLInputElement) || input.type !== 'file' || input.disabled) return;
  e.preventDefault(); // cancels Chromium's own (unprotected) picker
  if (picking) return;
  picking = true;
  try {
    const files = await ipcRenderer.invoke('workspace-pick-files', {
      multiple: input.multiple,
      directory: input.webkitdirectory,
      accept: input.accept || '',
    });
    if (!files || !files.length) {
      input.dispatchEvent(new Event('cancel', { bubbles: false }));
      return;
    }
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(new File([f.data], f.name, { type: f.type, lastModified: f.lastModified }));
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } finally {
    picking = false;
  }
}, true);
