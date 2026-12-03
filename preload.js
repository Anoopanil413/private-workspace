const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workspace', {
  toggleProtection: () => ipcRenderer.invoke('toggle-protection'),
  getProtection: () => ipcRenderer.invoke('get-protection'),
  autostart: {
    get: () => ipcRenderer.invoke('autostart:get'),
    set: (on) => ipcRenderer.invoke('autostart:set', !!on),
  },
  // Hide with a mouse corner: null (off) or 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'.
  corner: {
    get: () => ipcRenderer.invoke('corner:get'),
    set: (corner) => ipcRenderer.invoke('corner:set', corner === null ? null : String(corner)),
  },
  onNotice: (fn) => ipcRenderer.on('workspace-notice', (_e, msg) =>
    fn(String(msg && msg.text), { sticky: Boolean(msg && msg.sticky) })),
  onUpdateReady: (fn) => ipcRenderer.on('update:ready', (_e, msg) => fn({ version: String(msg && msg.version) })),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  // fn saves; then the main process is told (it waits before installing).
  onUpdateAutoInstall: (fn) => ipcRenderer.on('update:auto-install', async (_e, id) => {
    try { await fn(); } finally { ipcRenderer.send('update:flushed', id); }
  }),
  // Right-click menu picks: copy a link/image address, or an image from a page.
  copyText: (text) => ipcRenderer.invoke('page:copy-text', String(text)),
  copyImage: (webContentsId, x, y, src) => ipcRenderer.invoke('page:copy-image', { webContentsId, x, y, src: String(src || '') }),
  leaveFullscreen: () => ipcRenderer.invoke('page:leave-fullscreen'),
  imageData: (webContentsId, src) => ipcRenderer.invoke('page:image-data', { webContentsId: Number(webContentsId), src: String(src || '') }),
  thumb: (webContentsId) => ipcRenderer.invoke('page:thumb', Number(webContentsId)),
  // Daily encrypted backup of the notes (renderer/backup-ui.js).
  backup: {
    get: () => ipcRenderer.invoke('backup:get'),
    chooseFolder: () => ipcRenderer.invoke('backup:choose-folder'),
    set: ({ folder, password }) => ipcRenderer.invoke('backup:set', { folder: String(folder || ''), password: password ? String(password) : null }),
    now: () => ipcRenderer.invoke('backup:now'),
    off: () => ipcRenderer.invoke('backup:off'),
  },
  snapshot: (webContentsId, rect) => ipcRenderer.invoke('page:snapshot', {
    webContentsId: Number(webContentsId),
    rect: rect ? { x: Number(rect.x), y: Number(rect.y), width: Number(rect.width), height: Number(rect.height) } : null,
  }),
  pipState: (webContentsId) => ipcRenderer.invoke('page:pip-state', Number(webContentsId)),
  pip: (webContentsId, x, y) => ipcRenderer.invoke('page:pip', { webContentsId: Number(webContentsId), x: Number(x), y: Number(y) }),
  onTabFavicon: (fn) => ipcRenderer.on('tab:favicon', (_e, msg) => fn({
    webContentsId: Number(msg && msg.webContentsId),
    dataUrl: msg && typeof msg.dataUrl === 'string' && msg.dataUrl.startsWith('data:image/') ? msg.dataUrl : null,
  })),
  onTabAudio: (fn) => ipcRenderer.on('tab:audio', (_e, msg) => fn({ webContentsId: Number(msg && msg.webContentsId), audible: Boolean(msg && msg.audible) })),
  // Camera and microphone per site (main.js askForMedia).
  perm: {
    onAsk: (fn) => ipcRenderer.on('perm:ask', (_e, m) => fn({
      id: Number(m && m.id), webContentsId: Number(m && m.webContentsId), host: String(m && m.host),
      kinds: Array.isArray(m && m.kinds) ? m.kinds.map(String) : [],
    })),
    onCancel: (fn) => ipcRenderer.on('perm:cancel', (_e, m) => fn({ id: Number(m && m.id) })),
    answer: (id, choice) => ipcRenderer.invoke('perm:answer', { id: Number(id), choice: String(choice) }),
    state: (url) => ipcRenderer.invoke('perm:state', String(url)),
    revoke: (host) => ipcRenderer.invoke('perm:revoke', String(host)),
  },
  onTabMedia: (fn) => ipcRenderer.on('tab:media', (_e, m) => fn({ webContentsId: Number(m && m.webContentsId), video: Boolean(m && m.video), audio: Boolean(m && m.audio) })),
  // fn returns { ok, error }; the quick note box waits for it.
  onQuickNote: (fn) => ipcRenderer.on('quick-note:add', async (_e, m) => {
    let r;
    try { r = await fn({ text: String((m && m.text) || '') }); } catch (err) { r = { ok: false, error: err && err.message }; }
    ipcRenderer.send('quick-note:done', { id: m && m.id, ok: !!(r && r.ok), error: r && r.error ? String(r.error) : undefined });
  }),
  onPageScroll: (fn) => ipcRenderer.on('workspace-page-scroll', () => fn()),
  onWindowFocus: (fn) => ipcRenderer.on('workspace-focus', (_e, msg) => fn({ focused: Boolean(msg && msg.focused) })),
  onShortcut: (fn) => ipcRenderer.on('workspace-shortcut', (_e, msg) => fn({ action: String(msg && msg.action) })),
  onOpenTab: (fn) => ipcRenderer.on('workspace-open-tab', (_e, msg) =>
    fn({
      url: String(msg && msg.url), background: Boolean(msg && msg.background),
      name: msg && typeof msg.name === 'string' ? msg.name : null, openerId: Number(msg && msg.openerId) || 0,
    })),
  adblock: {
    onCount: (fn) => ipcRenderer.on('adblock:count', (_e, msg) =>
      fn({ webContentsId: Number(msg && msg.webContentsId), count: Number(msg && msg.count) || 0 })),
    getSite: (host) => ipcRenderer.invoke('adblock:get-site', host),
    setSite: (host, allowed) => ipcRenderer.invoke('adblock:set-site', { host, allowed }),
  },
  dark: {
    get: (url) => ipcRenderer.invoke('dark:get', url),
    set: (host, mode, url) => ipcRenderer.invoke('dark:set', { host, mode, url }),
    setDefault: (mode, url) => ipcRenderer.invoke('dark:set-default', { mode, url }),
  },
  groups: {
    load: () => ipcRenderer.invoke('groups:load'),
    save: (data) => ipcRenderer.invoke('groups:save', data),
  },
  zoom: {
    set: (url, factor) => ipcRenderer.invoke('zoom:set', { url: String(url), factor: Number(factor) }),
  },
  session: {
    load: () => ipcRenderer.invoke('session:load'),
    save: (session) => ipcRenderer.invoke('session:save', session),
  },
  notes: {
    load: () => ipcRenderer.invoke('notes:load'),
    save: (data) => ipcRenderer.invoke('notes:save', data),
    exportNotes: (opts) => ipcRenderer.invoke('notes:export', opts),
    pickImport: () => ipcRenderer.invoke('notes:pick-import'),
    importNotes: (opts) => ipcRenderer.invoke('notes:import', opts),
  },
});
