// Private Workspace — windows whose contents are excluded from screen capture.
// setContentProtection(true) calls SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE),
// so screenshots, screen-share and tracker captures do not see these windows.
const { app, BrowserWindow, ClipboardItem, Menu, clipboard, dialog, globalShortcut, ipcMain, nativeImage, powerMonitor, safeStorage, screen, session, webContents } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const nativeGuard = require('./native-guard');
const { lockTitle, popupOptions: privatePopupOptions } = require('./lib/window-privacy');
const { createPanic } = require('./lib/panic');
const { cornerAt, createCornerTrigger, validateCorner } = require('./lib/hot-corner');
const cursor = require('./lib/cursor');
const { HIDDEN_ARG, loginItem, isEnabled, startsHidden, shouldTurnOnFirstRun } = require('./lib/autostart');
const { createNotesStore } = require('./lib/notes-store');
const { createSecureStore } = require('./lib/secure-store');
const { validateSession, emptySession } = require('./renderer/session');
const {
  validateDarkPrefs, darkModeFor, cdpCommandsFor, setSiteMode, setDefaultMode, emptyDarkPrefs, hostOf: darkHostOf,
} = require('./lib/dark-mode');
const { userDataToUse } = require('./lib/paths');
const { createUpdater, shouldInstallNow, nextAttempt, planResume, UPDATED_ARG } = require('./lib/updater');

// Keep the data in %APPDATA%\private-workspace (see lib/paths.js), before anything
// reads it: notes, tabs, settings and the single-instance lock.
{
  const current = app.getPath('userData');
  const folder = userDataToUse({ current, appData: app.getPath('appData'), appName: app.getName() });
  if (folder) {
    app.setPath('userData', folder);
    // Electron creates the display-name folder before this code runs; remove it again
    // if it's still empty (rmdir refuses non-empty folders, so nothing can be lost).
    try { fs.rmdirSync(current); } catch { /* not empty, or already gone */ }
  }
}
const notesExport = require('./lib/notes-export');
const { notesToMarkdown } = require('./lib/notes-markdown');
const { machineTag, backupName, isDue, toPrune, isOurTemp, shrank, errorMessage, validateBackup, MAX_ANCHORS } = require('./lib/backup');
const { routeWindowOpen, tabName } = require('./lib/window-routing');
const { createAdblock } = require('./lib/adblock');
const { matchShortcut, shouldStopOnEsc, zoomActionForWheel, createZoomAccumulator } = require('./renderer/shortcuts');
const { validateSaved, emptySaved } = require('./renderer/tab-groups');
const { readCapped } = require('./lib/fetch-capped');
const { validatePerms, emptyPerms, permFor, setPerm, mediaKinds, requestHost, mediaVerdict, hostOf: permHostOf } = require('./lib/site-perms');
const { validateZoomPrefs, emptyZoomPrefs, zoomFor, setSiteZoom, hostOf: zoomHostOf } = require('./lib/site-zoom');
const { faviconOk, faviconCandidates, FAVICON_MAX } = require('./renderer/tab-media');

// Global shortcut that hides (and restores) every window of the app, even when
// another app has focus.
const PANIC_ACCELERATOR = 'CommandOrControl+Shift+H';
const QUICK_NOTE_ACCELERATOR = 'CommandOrControl+Shift+Space';
// Windows that aren't the app's own (a video's picture-in-picture, a page's dialog) are
// hidden natively by the panic key, kept hidden while it's active (also ones that show
// themselves meanwhile), and brought back with the rest. Native, so a hung page or a
// video inside a frame can't keep its window on screen.
const EXIT_PIP = 'document.pictureInPictureElement ? document.exitPictureInPicture().then(() => 1, () => 0) : 0';
const panic = createPanic(() => BrowserWindow.getAllWindows(), {
  onHide: () => nativeGuard.hideStrayWindows(BrowserWindow.getAllWindows().map((w) => w.getNativeWindowHandle())),
  onShow: () => nativeGuard.showStrayWindows(),
});

const PARTITION = 'persist:private';
const WEB_URL = /^https?:\/\//i;
const PAGE_PRELOAD = path.join(__dirname, 'webview-preload.js');
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
const MIME = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.txt': 'text/plain',
  '.csv': 'text/csv', '.json': 'application/json', '.zip': 'application/zip', '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg', '.doc': 'application/msword', '.xls': 'application/vnd.ms-excel',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
// Website permissions we allow. Everything else (camera, mic, location, notifications —
// which would pop up OUTSIDE the protected window — etc.) is denied.
const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write']);

let mainWin;
let protectedOn = true;

// Every BrowserWindow this app creates (main window, pages' pop-ups) gets protected,
// and keeps a neutral title so page titles never reach the (captured) taskbar.
let openingQuickNote = false;
app.on('browser-window-created', (_e, win) => {
  win.setContentProtection(protectedOn);
  lockTitle(win);
  // A pop-up opened while the panic key is active stays hidden; the quick note was asked
  // for on purpose, so it shows.
  if (!openingQuickNote) panic.adopt(win);
});

// ---- quick note from any app (quick.html, renderer/quicknote.js) ----
// A small protected window: Enter sends the text to the host page, which adds it to the
// "Quick notes" note; nothing else keeps it.
// Made on the first press, then hidden and shown again, so it opens at once. It is not a
// page: none of the page hooks (pop-ups, browser keys, dark mode) and it never navigates.
let quickWin = null;
const QUICK_SIZE = { width: 520, height: 170 };
function quickPosition() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  return { x: Math.round(area.x + (area.width - QUICK_SIZE.width) / 2), y: Math.round(area.y + (area.height - QUICK_SIZE.height) / 3) };
}
function showQuickNote() {
  if (!quickWin || quickWin.isDestroyed()) return;
  const { x, y } = quickPosition();
  if (!quickWin.isVisible()) quickWin.setBounds({ x, y, ...QUICK_SIZE });
  nativeGuard.keepShown(quickWin.getNativeWindowHandle()); // shows even while the panic key is active
  quickWin.setAlwaysOnTop(true, 'floating');
  quickWin.webContents.send('quick:state', { protected: protectedOn });
  quickWin.show();
  quickWin.focus();
}
function openQuickNote() {
  if (quickWin && !quickWin.isDestroyed()) { showQuickNote(); return; }
  openingQuickNote = true;
  try {
    quickWin = new BrowserWindow({
      ...QUICK_SIZE, ...quickPosition(),
      frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
      alwaysOnTop: true, skipTaskbar: true, show: false, backgroundColor: '#1b1b22', title: 'Private Workspace',
      webPreferences: { preload: path.join(__dirname, 'quick-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
  } finally {
    openingQuickNote = false;
  }
  const contents = quickWin.webContents;
  // A dropped file or link would otherwise load in the window.
  contents.on('will-navigate', (e) => e.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Clicked away: it stops floating over other apps (the key brings it back).
  // (A blur can arrive late, after the box was hidden and shown again: then it's ignored.)
  quickWin.on('blur', () => {
    if (quickWin && !quickWin.isDestroyed() && quickWin.isVisible() && !quickWin.isFocused()) quickWin.setAlwaysOnTop(false);
  });
  quickWin.loadFile(path.join(__dirname, 'quick.html'));
  quickWin.once('ready-to-show', showQuickNote);
  quickWin.on('closed', () => { quickWin = null; });
}
// Enter in the quick note: the host page adds it to "Quick notes" and says how that went;
// the box hides only once it's saved, so nothing typed is lost when saving fails.
const quickSaves = new Map();
let quickSaveId = 0;
ipcMain.handle('quick:save', (event, text) => {
  if (!quickWin || event.sender !== quickWin.webContents || typeof text !== 'string' || !text.trim()) return { ok: false, error: 'nothing to save' };
  if (!mainWin || mainWin.isDestroyed()) return { ok: false, error: 'the workspace is not open' };
  const id = ++quickSaveId;
  return new Promise((resolve) => {
    const timer = setTimeout(() => { quickSaves.delete(id); resolve({ ok: false, error: 'the workspace did not answer' }); }, 10000);
    quickSaves.set(id, (r) => { clearTimeout(timer); resolve(r); });
    mainWin.webContents.send('quick-note:add', { id, text: text.slice(0, 20000) });
  }).then((r) => {
    if (r.ok && quickWin && !quickWin.isDestroyed()) quickWin.hide();
    return r;
  });
});
ipcMain.on('quick-note:done', (event, { id, ok, error } = {}) => {
  const done = event.sender === mainWin?.webContents && quickSaves.get(id);
  if (!done) return;
  quickSaves.delete(id);
  done({ ok: ok === true, error: ok === true ? undefined : String(error || 'unknown error').slice(0, 300) });
});
ipcMain.on('quick:cancel', (event) => {
  if (quickWin && event.sender === quickWin.webContents) quickWin.hide();
});

// Sticky notices (warnings) stay until the user dismisses them.
function notifyHost(message, { sticky = false } = {}) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('workspace-notice', { text: message, sticky });
}

// Pop-ups stay inside the workspace instead of the default browser, which would be
// visible to capture.
const popupOptions = () => privatePopupOptions({ partition: PARTITION, preload: PAGE_PRELOAD });

function guardPageWindows(contents) {
  contents.setWindowOpenHandler(({ url, disposition, frameName, postBody }) => {
    const route = routeWindowOpen({ url, disposition, frameName, postBody });
    if (route === 'popup') {
      return { action: 'allow', overrideBrowserWindowOptions: popupOptions() };
    }
    if (route === 'tab' && mainWin && !mainWin.isDestroyed()) {
      // name + opener: a second link to the same named target reuses that tab (renderer/app.js).
      mainWin.webContents.send('workspace-open-tab', { url, background: disposition === 'background-tab', name: tabName(frameName), openerId: contents.id });
      return { action: 'deny' };
    }
    if (route === 'tab') return { action: 'allow', overrideBrowserWindowOptions: popupOptions() };
    // mailto:, whatsapp:, etc. would open another app outside the protected window.
    notifyHost(`Blocked opening "${url.split(':')[0]}:" link — it would open outside the protected workspace.`);
    return { action: 'deny' };
  });
}

app.on('web-contents-created', (_e, contents) => {
  if (openingQuickNote) return; // the quick note window (openQuickNote) is not a page
  const type = contents.getType();

  // The <webview> is attached to the host window's webContents, so this check
  // belongs there (not on the webview itself).
  if (type === 'window') {
    contents.on('will-attach-webview', (event, webPreferences, params) => {
      // Only our own trusted preload (file-picker redirect), in every frame.
      webPreferences.preload = PAGE_PRELOAD;
      webPreferences.nodeIntegrationInSubFrames = true;
      webPreferences.nodeIntegration = false;
      webPreferences.contextIsolation = true;
      webPreferences.sandbox = true;
      if (params.partition !== PARTITION || !(WEB_URL.test(params.src) || params.src === 'about:blank')) {
        event.preventDefault();
      }
    });
  }

  if (type === 'webview' || (type === 'window' && contents !== mainWin?.webContents)) {
    guardPageWindows(contents);
    forwardBrowserShortcuts(contents, type);
    if (type === 'webview') {
      // A restored page can't play sound from a workspace nobody has seen yet.
      if (startedHidden && !everShown) { contents.setAudioMuted(true); mutedAtStart.add(contents); }
      tellScrolls(contents);
      watchTabMedia(contents);
      watchTabPerms(contents);
      // Each new page opens at its site's remembered zoom (100 % when none).
      contents.on('did-navigate', (_event, url) => applySiteZoom(contents, url));
    }
    // Dark mode for websites: each new page gets its site's setting.
    contents.on('did-start-navigation', (details, url, isInPlace, isMainFrame) => {
      if ((details?.isMainFrame ?? isMainFrame) && !(details?.isSameDocument ?? isInPlace)) applyDark(contents, details?.url ?? url);
    });
    contents.on('dom-ready', () => applyDark(contents, contents.getURL()));
    // A new page starts its own blocked-request count.
    contents.on('did-start-navigation', (details, _url, isInPlace, isMainFrame) => {
      const mainFrame = details?.isMainFrame ?? isMainFrame;
      const sameDocument = details?.isSameDocument ?? isInPlace;
      if (mainFrame && !sameDocument) resetBlocked(contents.id);
    });
  }
});

// ---- browser keyboard shortcuts (renderer/shortcuts.js) ----
// Keys pressed inside a web page never reach the host page, so browser shortcuts are
// caught here and forwarded. In a page's pop-up window, Ctrl+W closes it and Ctrl+R
// reloads it; other shortcuts are left to the page.
// Scrolling inside a page doesn't reach the host page, which closes its right-click
// menu on scroll: tell it (at most every 250 ms).
function tellScrolls(contents) {
  let last = 0;
  contents.on('input-event', (_event, input) => {
    if (input.type !== 'mouseWheel') return;
    const now = Date.now();
    if (now - last < 250) return;
    last = now;
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('workspace-page-scroll');
  });
}

// Site icon and sound for the tab bar. The icon is fetched through the page's own session
// (its partition, cookies, ad blocking) and handed to the host page as a data: URL, so
// the host page never contacts sites itself. Small bitmaps only (renderer/tab-media.js).
const FAVICON_TIMEOUT_MS = 5000;
async function faviconDataUrl(contents, url) {
  const dataUrl = /^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(url);
  if (dataUrl) {
    const size = Buffer.byteLength(dataUrl[2], 'base64');
    return faviconOk({ contentType: dataUrl[1], size }) ? url : null;
  }
  if (!WEB_URL.test(url)) return null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), FAVICON_TIMEOUT_MS);
  try {
    // No cookies (the icon needs none) and no disk cache (icons are never stored).
    const res = await contents.session.fetch(url, { signal: stop.signal, credentials: 'omit', cache: 'no-store' });
    if (!res.ok) return null;
    const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const bytes = await readCapped(res, FAVICON_MAX);
    if (!bytes || !faviconOk({ contentType: type, size: bytes.length })) return null;
    return `data:${type};base64,${bytes.toString('base64')}`;
  } finally {
    clearTimeout(timer);
  }
}
function watchTabMedia(contents) {
  const tell = (channel, data) => {
    if (mainWin && !mainWin.isDestroyed() && !contents.isDestroyed()) mainWin.webContents.send(channel, { webContentsId: contents.id, ...data });
  };
  let latest = 0;
  // A new page: an icon still being fetched for the old one is dropped.
  contents.on('did-start-navigation', (details, _url, isInPlace, isMainFrame) => {
    if ((details?.isMainFrame ?? isMainFrame) && !(details?.isSameDocument ?? isInPlace)) latest++;
  });
  contents.on('page-favicon-updated', async (_event, favicons) => {
    const seq = ++latest;
    const started = Date.now();
    let dataUrl = null;
    // The page's icons in its order, skipping SVGs; the first usable one wins.
    for (const url of faviconCandidates(favicons)) {
      if (seq !== latest || Date.now() - started > FAVICON_TIMEOUT_MS) break;
      try { dataUrl = await faviconDataUrl(contents, url); } catch { dataUrl = null; }
      if (dataUrl) break;
    }
    if (seq === latest) tell('tab:favicon', { dataUrl });
  });
  contents.on('audio-state-changed', (event) => {
    const audible = typeof event?.audible === 'boolean' ? event.audible : contents.isCurrentlyAudible();
    tell('tab:audio', { audible });
  });
}

function forwardBrowserShortcuts(contents, type) {
  contents.on('before-input-event', (event, input) => {
    // The main window's own page is created before mainWin is set, so it can land
    // here too: its keys are handled by the host page, never by this handler.
    if (contents === mainWin?.webContents) return;
    // Only a loading page stops, not a loaded one whose ad frames reload (Esc is theirs).
    if (type === 'webview' && shouldStopOnEsc(input, contents.isLoadingMainFrame())) {
      event.preventDefault();
      contents.stop();
      return;
    }
    const action = matchShortcut(input);
    if (!action) return;
    if (type === 'webview') {
      event.preventDefault();
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('workspace-shortcut', { action });
      return;
    }
    const win = BrowserWindow.fromWebContents(contents);
    if (action === 'close-tab' && win) { event.preventDefault(); win.close(); }
    if (action === 'reload') { event.preventDefault(); contents.reload(); }
    if (action === 'hard-reload') { event.preventDefault(); contents.reloadIgnoringCache(); }
  });
}

// ---- ad & tracker blocking (lib/adblock.js) ----
const adblock = createAdblock({
  cacheFile: path.join(app.getPath('userData'), 'adblock-engine.bin'),
  allowFile: path.join(app.getPath('userData'), 'adblock-allow.json'),
  fetch: (...args) => fetch(...args),
});
const blockedCounts = new Map(); // webContents id -> requests blocked on its current page
const countTimers = new Map();

function sendBlocked(id) {
  countTimers.delete(id);
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('adblock:count', { webContentsId: id, count: blockedCounts.get(id) || 0 });
  }
}

function onBlocked(id) {
  blockedCounts.set(id, (blockedCounts.get(id) || 0) + 1);
  if (!countTimers.has(id)) countTimers.set(id, setTimeout(() => sendBlocked(id), 250));
}

function resetBlocked(id) {
  blockedCounts.set(id, 0);
  clearTimeout(countTimers.get(id));
  sendBlocked(id);
}

// ---- dark mode for websites (lib/dark-mode.js) ----
// Choices are per site and reveal browsing, so they're stored encrypted.
let darkPrefs = emptyDarkPrefs();
let darkStore = null; // created once the app is ready (safeStorage needs that)
// Zoom per site (lib/site-zoom.js), encrypted like the dark-mode choices.
let zoomStore = null;
let zoomPrefs = emptyZoomPrefs();
const appTabs = () => webContents.getAllWebContents()
  .filter((c) => !c.isDestroyed() && c.getType() === 'webview' && mainWin && c.hostWebContents === mainWin.webContents);
function applySiteZoom(contents, url) {
  if (!contents.isDestroyed()) contents.setZoomFactor(zoomFor(zoomPrefs, url)); // 100 % for non-web pages
}
ipcMain.handle('zoom:set', async (event, { url, factor } = {}) => {
  if (event.sender !== mainWin?.webContents || !zoomStore) return false;
  const next = setSiteZoom(zoomPrefs, String(url), Number(factor));
  if (next === zoomPrefs) return false;
  zoomPrefs = next;
  // Other open tabs on the same site follow, as in Chrome.
  const host = zoomHostOf(String(url));
  for (const c of appTabs()) if (zoomHostOf(c.getURL()) === host) applySiteZoom(c, c.getURL());
  try { await zoomStore.save(zoomPrefs); return true; } catch { return false; }
});

// Send the DevTools-protocol commands for this page's mode. Fails quietly if another
// debugger is attached or the page is gone.
async function applyDark(contents, url) {
  if (!contents || contents.isDestroyed()) return;
  try {
    const dbg = contents.debugger;
    if (!dbg.isAttached()) dbg.attach('1.3');
    for (const [method, params] of cdpCommandsFor(darkModeFor(darkPrefs, url))) await dbg.sendCommand(method, params);
  } catch { /* leave this page as it is */ }
}

// Pages that dark mode applies to: tabs and the pop-up windows pages open.
function darkTargets() {
  return webContents.getAllWebContents().filter((wc) => !wc.isDestroyed()
    && (wc.getType() === 'webview' || (wc.getType() === 'window' && wc !== mainWin?.webContents)));
}
const applyDarkAll = () => darkTargets().forEach((wc) => applyDark(wc, wc.getURL()));

function darkState(url) {
  const host = darkHostOf(url);
  return {
    host,
    mode: darkModeFor(darkPrefs, url),
    siteMode: host ? darkPrefs.sites[host] || null : null,
    defaultMode: darkPrefs.default,
  };
}

async function updateDark(next) {
  darkPrefs = next;
  applyDarkAll();
  try { await darkStore?.save(darkPrefs); } catch { /* still applied for this session */ }
}

ipcMain.handle('dark:get', (event, url) => {
  if (event.sender !== mainWin?.webContents) return null;
  return darkState(String(url));
});

ipcMain.handle('dark:set', async (event, { host, mode, url } = {}) => {
  if (event.sender !== mainWin?.webContents) return null;
  await updateDark(setSiteMode(darkPrefs, String(host), mode));
  return darkState(String(url));
});

ipcMain.handle('dark:set-default', async (event, { mode, url } = {}) => {
  if (event.sender !== mainWin?.webContents) return null;
  await updateDark(setDefaultMode(darkPrefs, mode));
  return darkState(String(url));
});

ipcMain.handle('adblock:get-site', (event, host) => {
  if (event.sender !== mainWin?.webContents) return null;
  return { running: adblock.isRunning(), allowed: adblock.isAllowed(String(host)) };
});

ipcMain.handle('adblock:set-site', async (event, { host, allowed } = {}) => {
  if (event.sender !== mainWin?.webContents || typeof host !== 'string' || !host) return null;
  await adblock.setAllowed(host, !!allowed);
  return { running: adblock.isRunning(), allowed: adblock.isAllowed(host) };
});

// Shows a notice once the host page can display it.
function notifyWhenReady(message) {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.webContents.isLoading()) mainWin.webContents.once('did-finish-load', () => notifyHost(message));
  else notifyHost(message);
}

// ---- camera and microphone, per site (lib/site-perms.js) ----
// A site's request waits for an answer in the app's own bar (renderer/app.js): Block,
// Allow once (this tab, until it leaves the site) or Always (stored encrypted).
// Only real camera/microphone requests are ever asked about: screen and system-audio
// capture (which Electron reports as 'media' with no types) and display-capture are
// refused outright, also for allowed sites. The site is the frame's own origin, never
// the tab's, so an embedded frame can't borrow the page's permission.
let permStore = null;
let permPrefs = emptyPerms();
const allowedOnce = new Map(); // webContents id -> Set of hosts allowed once in that tab
const pendingPerms = new Map(); // request id -> { callbacks: [fn], wcId, host }
let permSeq = 0;
const isAppTab = (wc) => !!wc && !wc.isDestroyed() && wc.getType() === 'webview' && !!mainWin && wc.hostWebContents === mainWin.webContents;
function mediaAllowed(wc, host) {
  return !!host && (permFor(permPrefs, host) === 'allow' || !!(wc && allowedOnce.get(wc.id)?.has(host)));
}
function settlePending(match, granted) {
  for (const [id, p] of pendingPerms) {
    if (!match(p)) continue;
    pendingPerms.delete(id);
    for (const cb of p.callbacks) cb(granted);
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('perm:cancel', { id });
  }
}
// Camera / microphone live in a tab, per frame (webview-preload.js reports them); the
// tab shows 🎥 🎙 while any frame has a live track.
const mediaLive = new Map(); // webContents id -> Map(frame key -> { video, audio })
function tellMedia(contents) {
  if (!mainWin || mainWin.isDestroyed() || contents.isDestroyed()) return;
  let video = false;
  let audio = false;
  for (const s of (mediaLive.get(contents.id) || new Map()).values()) { video = video || s.video; audio = audio || s.audio; }
  mainWin.webContents.send('tab:media', { webContentsId: contents.id, video, audio });
}
// A tab that loads a new page refuses its open questions; leaving the site (or closing)
// also ends "Allow once"; live camera/mic marks are reset with the page that had them.
function watchTabPerms(contents) {
  contents.on('did-navigate', (_event, url) => {
    const host = permHostOf(url);
    const once = allowedOnce.get(contents.id);
    if (once && !once.has(host)) allowedOnce.delete(contents.id);
    settlePending((p) => p.wcId === contents.id, false);
    mediaLive.delete(contents.id);
    tellMedia(contents);
  });
  contents.on('did-frame-navigate', (_event, _url, _code, _status, isMainFrame, processId, routingId) => {
    if (isMainFrame) return;
    mediaLive.get(contents.id)?.delete(`${processId}:${routingId}`);
    tellMedia(contents);
  });
  contents.on('render-process-gone', () => { mediaLive.delete(contents.id); tellMedia(contents); });
  contents.once('destroyed', () => {
    allowedOnce.delete(contents.id);
    mediaLive.delete(contents.id);
    settlePending((p) => p.wcId === contents.id, false);
  });
}
function askForMedia(wc, permission, callback, details) {
  if (ALLOWED_PERMISSIONS.has(permission)) { callback(true); return; }
  if (permission !== 'media' || !isAppTab(wc)) { callback(false); return; }
  const kinds = mediaKinds(details);
  const host = requestHost(details);
  const verdict = mediaVerdict({ kinds, host, allowed: mediaAllowed(wc, host) });
  if (verdict !== 'ask') { callback(verdict === 'allow'); return; }
  // One question per tab and site: repeated requests wait for the same answer.
  for (const p of pendingPerms.values()) {
    if (p.wcId === wc.id && p.host === host) { p.callbacks.push(callback); return; }
  }
  const id = ++permSeq;
  pendingPerms.set(id, { callbacks: [callback], wcId: wc.id, host });
  mainWin.webContents.send('perm:ask', { id, webContentsId: wc.id, host, kinds });
}
ipcMain.handle('perm:answer', async (event, { id, choice } = {}) => {
  if (event.sender !== mainWin?.webContents) return false;
  const p = pendingPerms.get(id);
  if (!p) return false;
  pendingPerms.delete(id);
  const granted = choice === 'always' || choice === 'once';
  if (choice === 'always' && permStore) {
    permPrefs = setPerm(permPrefs, p.host, 'allow');
    permStore.save(permPrefs).catch(() => {});
  } else if (choice === 'once') {
    if (!allowedOnce.has(p.wcId)) allowedOnce.set(p.wcId, new Set());
    allowedOnce.get(p.wcId).add(p.host);
  }
  for (const cb of p.callbacks) cb(granted);
  return true;
});
ipcMain.handle('perm:state', (event, url) => {
  if (event.sender !== mainWin?.webContents) return null;
  const host = permHostOf(String(url));
  return { host, always: permFor(permPrefs, host) === 'allow', sites: Object.keys(permPrefs.sites).sort() };
});
ipcMain.handle('perm:revoke', async (event, host) => {
  if (event.sender !== mainWin?.webContents || typeof host !== 'string') return false;
  permPrefs = setPerm(permPrefs, host, null);
  for (const hosts of allowedOnce.values()) hosts.delete(host);
  try { await permStore?.save(permPrefs); return true; } catch { return false; }
});
ipcMain.on('media:live', (event, { video, audio } = {}) => {
  const contents = event.sender;
  if (!isAppTab(contents)) return;
  const frame = event.senderFrame;
  const key = frame ? `${frame.processId}:${frame.routingId}` : 'main';
  if (!mediaLive.has(contents.id)) mediaLive.set(contents.id, new Map());
  if (video || audio) mediaLive.get(contents.id).set(key, { video: !!video, audio: !!audio });
  else mediaLive.get(contents.id).delete(key);
  tellMedia(contents);
});

function setupSession() {
  const ses = session.fromPartition(PARTITION);
  ses.setPermissionRequestHandler(askForMedia);
  ses.setPermissionCheckHandler((wc, permission, origin, details) => {
    if (ALLOWED_PERMISSIONS.has(permission)) return true;
    if (permission !== 'media' || !isAppTab(wc)) return false;
    // Only camera or microphone checks, for the asking frame's own site.
    if (details && details.mediaType && details.mediaType !== 'video' && details.mediaType !== 'audio') return false;
    return mediaAllowed(wc, permHostOf(origin) || requestHost(details));
  });
  permStore = createSecureStore({
    file: path.join(app.getPath('userData'), 'site-perms.enc'),
    cipher: dpapi,
    validate: validatePerms,
    empty: emptyPerms,
  });
  permStore.load().then((prefs) => { permPrefs = prefs; });
  ses.setDevicePermissionHandler(() => false);

  // Save downloads straight to a folder instead of showing a native Save dialog.
  ses.on('will-download', (_e, item) => {
    const dir = path.join(app.getPath('downloads'), 'Private Workspace');
    item.setSavePath(path.join(dir, item.getFilename()));
    item.once('done', (_ev, state) => {
      notifyHost(state === 'completed'
        ? `Downloaded ${item.getFilename()} to Downloads\\Private Workspace. Opening it in another app will be visible to capture.`
        : `Download of ${item.getFilename()} ${state}.`);
    });
  });

  darkStore = createSecureStore({
    file: path.join(app.getPath('userData'), 'dark-sites.enc'),
    cipher: dpapi,
    validate: validateDarkPrefs,
    empty: emptyDarkPrefs,
  });
  darkStore.load().then((prefs) => { darkPrefs = prefs; applyDarkAll(); });
  zoomStore = createSecureStore({
    file: path.join(app.getPath('userData'), 'zoom-sites.enc'),
    cipher: dpapi,
    validate: validateZoomPrefs,
    empty: emptyZoomPrefs,
  });
  zoomStore.load().then((prefs) => { zoomPrefs = prefs; for (const c of appTabs()) applySiteZoom(c, c.getURL()); });

  adblock.start(ses, onBlocked).then((running) => {
    if (!running) notifyWhenReady('Ad blocking is off: the block list could not be downloaded. Pages still load normally.');
  }, (err) => notifyWhenReady(`Ad blocking is off: ${err.message}`));
}

// Started by Windows at login (lib/autostart.js): the window starts hidden, as after the
// panic key. Only the first window; a window made later (macOS activate) shows.
let launchHidden = startsHidden(process.argv);
let launchMinimized = false; // restarted by an update while it was minimized
let startedHidden = false; // this run began hidden (login start, or resuming after an update)
let everShown = false; // the workspace has been on screen in this run
const mutedAtStart = new Set(); // pages muted while a hidden start was never shown (autoplay)
function createWindow() {
  const hiddenStart = launchHidden || launchMinimized;
  const minimizedStart = launchMinimized && !launchHidden;
  launchHidden = false;
  launchMinimized = false;
  if (!mainWin) startedHidden = hiddenStart;
  if (!hiddenStart) everShown = true;
  mainWin = new BrowserWindow({
    show: !hiddenStart,
    width: 1100,
    height: 760,
    minWidth: 640,
    minHeight: 420,
    backgroundColor: '#14141a',
    title: 'Private Workspace',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (hiddenStart && !minimizedStart) panic.startHidden(mainWin);
  if (minimizedStart) mainWin.minimize(); // in the taskbar, not in front
  mainWin.on('show', () => {
    everShown = true;
    for (const c of mutedAtStart) if (!c.isDestroyed()) c.setAudioMuted(false);
    mutedAtStart.clear();
  });
  // `npm run preview` shows the feature-preview mock-ups instead of the workspace.
  const page = process.argv.includes('--preview') ? 'preview.html' : 'index.html';
  mainWin.loadFile(path.join(__dirname, page));
  // The host page itself never opens windows.
  mainWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWin.webContents.on('will-navigate', (e) => e.preventDefault());
  mainWin.on('closed', () => {
    mainWin = null;
    if (quickWin && !quickWin.isDestroyed()) quickWin.destroy(); // hidden, it would keep the app running
  });
  // Blur when away (renderer/blur.js): tell the page whether the window has focus.
  const sendFocus = () => {
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('workspace-focus', { focused: mainWin.isFocused() });
  };
  mainWin.on('blur', sendFocus);
  mainWin.on('focus', sendFocus);
  mainWin.webContents.on('did-finish-load', sendFocus);
  // Mouse side buttons (back / forward) arrive as Windows app commands.
  mainWin.on('app-command', (_e, command) => {
    const action = { 'browser-backward': 'back', 'browser-forward': 'forward' }[command];
    if (action) mainWin.webContents.send('workspace-shortcut', { action });
  });
}

ipcMain.handle('toggle-protection', (event) => {
  if (event.sender !== mainWin?.webContents) return protectedOn;
  protectedOn = !protectedOn;
  for (const w of BrowserWindow.getAllWindows()) w.setContentProtection(protectedOn);
  nativeGuard.setEnabled(protectedOn);
  if (quickWin && !quickWin.isDestroyed()) quickWin.webContents.send('quick:state', { protected: protectedOn });
  return protectedOn;
});

ipcMain.handle('get-protection', () => protectedOn);

// Windows DPAPI (safeStorage) for everything saved that is private.
const dpapi = {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  encrypt: (s) => safeStorage.encryptString(s),
  decrypt: (b) => safeStorage.decryptString(b),
};

// Notes: encrypted, only the host page may use them.
const notesStore = createNotesStore({ file: path.join(app.getPath('userData'), 'notes.enc'), cipher: dpapi });

// Open tabs, restored on the next start (renderer/session.js has the rules).
const sessionStore = createSecureStore({
  file: path.join(app.getPath('userData'), 'session.enc'),
  cipher: dpapi,
  validate: validateSession,
  empty: emptySession,
});

ipcMain.handle('session:load', (event) => {
  if (event.sender !== mainWin?.webContents) return emptySession();
  return sessionStore.load();
});

ipcMain.handle('session:save', async (event, session) => {
  if (event.sender !== mainWin?.webContents) return { ok: false };
  try {
    await sessionStore.save(session);
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

// Ctrl + mouse wheel in a page (webview-preload.js sends how far): one zoom step per
// 100 px of wheel, through the same action as Ctrl+= / Ctrl+-. Only from the app's tabs.
const zoomWheels = new WeakMap();
ipcMain.on('page:zoom-wheel', (event, deltaY) => {
  const page = event.sender;
  if (!mainWin || mainWin.isDestroyed() || page.getType() !== 'webview' || page.hostWebContents !== mainWin.webContents) return;
  const action = zoomActionForWheel(deltaY);
  if (!action) return;
  let wheel = zoomWheels.get(page);
  if (!wheel || wheel.action !== action) { wheel = { action, steps: createZoomAccumulator(100) }; zoomWheels.set(page, wheel); }
  wheel.steps.add(deltaY);
  if (wheel.steps.take()) mainWin.webContents.send('workspace-shortcut', { action });
});

// Picture-in-picture from the right-click menu (renderer/context-menu.js). Done here, so
// a video inside a frame is reached too; only offered while native-guard runs, since
// that is what protects the floating window from capture.
const pipPage = (event, webContentsId) => {
  if (event.sender !== mainWin?.webContents || !Number.isInteger(webContentsId)) return null;
  const page = webContents.fromId(webContentsId);
  if (!page || page.isDestroyed() || page.getType() !== 'webview' || page.hostWebContents !== mainWin.webContents) return null;
  return page;
};
const withinMs = (promise, ms, fallback) => Promise.race([promise.catch(() => fallback), new Promise((r) => setTimeout(() => r(fallback), ms))]);
const framesOf = (page) => page.mainFrame.framesInSubtree.filter((f) => !f.detached);
async function framesInPip(page) {
  const answers = await Promise.all(framesOf(page).map((f) => withinMs(f.executeJavaScript('!!document.pictureInPictureElement'), 300, false)));
  return framesOf(page).filter((_f, i) => answers[i] === true);
}
// "Add image to note": the image fetched again through the page's own session (like
// Copy image), at most 20 MB in 10 s, bitmap types only; the host page shrinks it.
ipcMain.handle('page:image-data', async (event, { webContentsId, src } = {}) => {
  const page = pipPage(event, webContentsId);
  if (!page || typeof src !== 'string') return null;
  if (/^data:image\/(png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(src)) return src.length <= MAX_IMAGE_BYTES * 1.4 ? src : null;
  if (!WEB_URL.test(src)) return null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), IMAGE_TIMEOUT_MS);
  try {
    const res = await page.session.fetch(src, { signal: stop.signal });
    if (!res.ok) return null;
    const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(png|jpeg|gif|webp|bmp)$/.test(type)) return null;
    const bytes = await readCapped(res, MAX_IMAGE_BYTES);
    return bytes && bytes.length ? `data:${type};base64,${bytes.toString('base64')}` : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
});

// Page snapshot into a note: a picture of the tab's own page (not of the screen), of the
// dragged rectangle or the whole visible page, as a PNG data: URL for the host to shrink.
// Returns { data } or { error: 'loading' | 'crashed' | 'empty' } (renderer/snapshot.js words it).
ipcMain.handle('page:snapshot', async (event, { webContentsId, rect } = {}) => {
  const page = pipPage(event, webContentsId);
  if (!page) return { error: 'empty' };
  if (page.isCrashed()) return { error: 'crashed' };
  if (page.isLoadingMainFrame()) return { error: 'loading' };
  const ok = (n) => Number.isFinite(n) && n >= 0 && n <= 20000;
  const area = rect && ['x', 'y', 'width', 'height'].every((k) => ok(rect[k])) && rect.width > 0 && rect.height > 0
    ? { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }
    : undefined;
  try {
    const img = await page.capturePage(area);
    return img.isEmpty() ? { error: 'empty' } : { data: img.toDataURL() };
  } catch {
    return { error: 'empty' };
  }
});

// Tab preview on hover (renderer/tab-peek.js): a small picture of the tab on screen, kept
// by the host page in memory. A tab that isn't on screen can't be captured (capturePage
// never returns), hence the time limit.
ipcMain.handle('page:thumb', async (event, webContentsId) => {
  const page = pipPage(event, webContentsId);
  if (!page || page.isCrashed() || page.isLoadingMainFrame() || !mainWin.isVisible() || mainWin.isMinimized()) return null;
  // stayHidden: a page told it's visible could, for example, send chat read receipts.
  const img = await withinMs(page.capturePage(undefined, { stayHidden: true }), 1500, null);
  if (!img || img.isEmpty()) return null;
  const { width } = img.getSize();
  const small = width > 320 ? img.resize({ width: 320, quality: 'good' }) : img;
  return `data:image/jpeg;base64,${small.toJPEG(70).toString('base64')}`;
});

ipcMain.handle('page:pip-state', async (event, webContentsId) => {
  const page = pipPage(event, webContentsId);
  if (!page) return { allowed: false, inPip: false };
  return { allowed: nativeGuard.status().running, inPip: (await framesInPip(page)).length > 0 };
});
const PIP_LARGEST_AREA = `[...document.querySelectorAll('video')].filter((v) => !v.disablePictureInPicture)
  .reduce((m, v) => Math.max(m, v.clientWidth * v.clientHeight), 0)`;
const PIP_LARGEST_START = `(() => {
  const v = [...document.querySelectorAll('video')].filter((x) => !x.disablePictureInPicture)
    .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  return v ? v.requestPictureInPicture().then(() => 'ok', () => 'err') : 'none';
})()`;
ipcMain.handle('page:pip', async (event, { webContentsId, x, y } = {}) => {
  const page = pipPage(event, webContentsId);
  if (!page) return 'err';
  const inPip = await framesInPip(page);
  if (inPip.length) {
    await Promise.all(inPip.map((f) => withinMs(f.executeJavaScript(EXIT_PIP), 1000, 0)));
    return 'left';
  }
  if (!nativeGuard.status().running) return 'unprotected';
  // The video under the click (main frame), else the biggest video in any frame
  // (players cover their <video> with controls, and embeds sit in frames).
  const px = Number.isFinite(x) ? Math.round(x) : -1;
  const py = Number.isFinite(y) ? Math.round(y) : -1;
  const atPoint = await withinMs(page.mainFrame.executeJavaScript(`(() => {
    const hit = document.elementFromPoint(${px}, ${py});
    const v = hit && hit.closest && hit.closest('video');
    if (!v) return 'none';
    if (v.disablePictureInPicture) return 'off';
    return v.requestPictureInPicture().then(() => 'ok', () => 'err');
  })()`, true), 3000, 'err');
  if (atPoint !== 'none') return atPoint;
  const frames = framesOf(page);
  const areas = await Promise.all(frames.map((f) => withinMs(f.executeJavaScript(PIP_LARGEST_AREA), 500, 0)));
  const best = areas.indexOf(Math.max(0, ...areas));
  if (best === -1 || !(areas[best] > 0)) return 'none';
  return withinMs(frames[best].executeJavaScript(PIP_LARGEST_START, true), 3000, 'err');
});

// Right-click menu picks (renderer/context-menu.js). Only the host page may ask, and an
// image is only copied from one of its own tabs.
const MAX_COPY_TEXT = 2 * 1024 * 1024; // Chromium's longest URL
ipcMain.handle('page:copy-text', async (event, text) => {
  if (event.sender !== mainWin?.webContents || typeof text !== 'string') return false;
  if (text.length > MAX_COPY_TEXT) return false; // never a cut-off (broken) link
  try { await clipboard.writeText(text); return true; } catch { return false; }
});
// The image is fetched again through the page's own session (its cookies) and put on
// the clipboard as PNG: copyImageAt leaves the clipboard empty in Electron 44. At most
// 20 MB and 10 s, so a page can't make the app read an endless response.
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 10 * 1000;
async function imageAsPng(page, src) {
  let bytes = null;
  if (/^data:image\/[\w.+-]+;base64,/i.test(src)) {
    bytes = Buffer.from(src.slice(src.indexOf(',') + 1), 'base64');
  } else if (WEB_URL.test(src)) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), IMAGE_TIMEOUT_MS);
    try {
      const res = await page.session.fetch(src, { signal: stop.signal });
      if (!res.ok) return null;
      bytes = await readCapped(res, MAX_IMAGE_BYTES);
    } finally {
      clearTimeout(timer);
    }
  }
  if (!bytes || !bytes.length || bytes.length > MAX_IMAGE_BYTES) return null;
  const img = nativeImage.createFromBuffer(bytes);
  return img.isEmpty() ? null : img.toPNG();
}
ipcMain.handle('page:copy-image', async (event, { webContentsId, x, y, src } = {}) => {
  if (event.sender !== mainWin?.webContents || !Number.isInteger(webContentsId)) return false;
  const page = webContents.fromId(webContentsId);
  if (!page || page.isDestroyed() || page.getType() !== 'webview' || page.hostWebContents !== mainWin.webContents) return false;
  try {
    const png = typeof src === 'string' ? await imageAsPng(page, src) : null;
    if (!png) return false; // not an image Windows can read (WebP, SVG ...), refused, or too big
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    return true;
  } catch {
    return false;
  }
});

// The host ends a page's fullscreen when that tab is closed, crashed or switched away
// from (renderer/fullscreen.js); the window leaves fullscreen with it.
ipcMain.handle('page:leave-fullscreen', (event) => {
  if (event.sender !== mainWin?.webContents) return false;
  if (mainWin.isFullScreen()) mainWin.setFullScreen(false);
  return true;
});

// Saved tab groups, reopened from the 🗂 menu (renderer/tab-groups.js has the rules).
const groupsStore = createSecureStore({
  file: path.join(app.getPath('userData'), 'groups.enc'),
  cipher: dpapi,
  validate: validateSaved,
  empty: emptySaved,
});

ipcMain.handle('groups:load', (event) => {
  if (event.sender !== mainWin?.webContents) return emptySaved();
  return groupsStore.load();
});

ipcMain.handle('groups:save', async (event, data) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, error: 'Not allowed' };
  try {
    await groupsStore.save(data);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ---- hide with a mouse corner (lib/hot-corner.js) ----
// While a corner is chosen, the cursor is read every 50 ms (in any app). Resting 300 ms in
// that corner, with no mouse button held, hides everything like the panic key; it never
// shows anything. Worked out in physical pixels, which follow the real display layout.
// Paused while the screen is locked or the PC sleeps, and while Ctrl+Shift+H isn't ours
// (nothing could bring the workspace back).
const CORNER_DWELL_MS = 300;
const cornerStore = createSecureStore({
  file: path.join(app.getPath('userData'), 'hot-corner.enc'),
  cipher: dpapi,
  validate: validateCorner,
  empty: () => validateCorner(null),
});
let hotCorner = null;
let cornerTimer = null;
let cornerPaused = false; // screen locked or asleep
let cornerDisplays = null; // physical display bounds, until the layout changes
const physicalDisplays = () => cornerDisplays
  || (cornerDisplays = screen.getAllDisplays().map((d) => ({ bounds: screen.dipToScreenRect(null, d.bounds) })));
function cursorNow() {
  const c = cursor.read();
  if (c || cursor.available()) return c; // null: Windows won't say (lock screen, UAC)
  return { ...screen.dipToScreenPoint(screen.getCursorScreenPoint()), buttonDown: false };
}
function inCorner(corner) {
  const c = cursorNow();
  return !!c && !c.buttonDown && cornerAt(c, physicalDisplays(), corner);
}
const panicKeyOurs = () => globalShortcut.isRegistered(PANIC_ACCELERATOR);
let toldNoPanicKey = false;
function watchCorner(corner) {
  hotCorner = corner;
  clearInterval(cornerTimer);
  cornerTimer = null;
  if (!corner || cornerPaused) return;
  const trigger = createCornerTrigger({ dwellMs: CORNER_DWELL_MS, inCornerNow: inCorner(corner) });
  cornerTimer = setInterval(() => {
    try {
      if (!trigger.update(inCorner(hotCorner), performance.now())) return;
      if (!panicKeyOurs()) {
        if (!toldNoPanicKey) notifyHost('Hide corner is paused: Ctrl+Shift+H is used by another app, so nothing could bring the workspace back.', { sticky: true });
        toldNoPanicKey = true;
        return;
      }
      panic.hide();
    } catch (err) {
      console.error('hide corner:', err);
    }
  }, 50);
}
const cornerReady = app.whenReady()
  .then(() => {
    if (!isFirstInstance) return validateCorner(null); // this copy is about to quit
    for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => { cornerDisplays = null; });
    const pause = (paused) => () => { cornerPaused = paused; watchCorner(hotCorner); };
    for (const ev of ['lock-screen', 'suspend']) powerMonitor.on(ev, pause(true));
    for (const ev of ['unlock-screen', 'resume']) powerMonitor.on(ev, pause(false));
    return cornerStore.load();
  })
  .then((data) => watchCorner(data.corner), () => watchCorner(null));
app.on('will-quit', () => { cornerPaused = true; watchCorner(hotCorner); });

ipcMain.handle('corner:get', async (event) => {
  if (event.sender !== mainWin?.webContents) return null;
  await cornerReady;
  return hotCorner;
});
ipcMain.handle('corner:set', async (event, corner) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, error: 'Not allowed' };
  const data = validateCorner({ version: 1, corner });
  if (data.corner !== corner && corner !== null) return { ok: false, error: 'Unknown corner' };
  await cornerReady; // the saved setting is loaded first, so it can't overwrite this one
  if (data.corner && !panicKeyOurs()) {
    return { ok: false, error: 'Ctrl+Shift+H is used by another app, so nothing could bring the workspace back' };
  }
  try {
    await cornerStore.save(data);
  } catch (err) {
    return { ok: false, error: err.message };
  }
  watchCorner(data.corner);
  return { ok: true, corner: data.corner };
});

ipcMain.handle('notes:load', (event) => {
  if (event.sender !== mainWin?.webContents) return null;
  return notesStore.load();
});

ipcMain.handle('notes:save', async (event, data) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, error: 'Not allowed' };
  try {
    await notesStore.save(data);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Export: written straight to Downloads\Private Workspace (a Save dialog is hosted
// outside this process and would be visible to capture).
ipcMain.handle('notes:export', async (event, { kind, password } = {}) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, code: 'NOT_ALLOWED' };
  if (kind !== 'pwnotes' && kind !== 'txt' && kind !== 'md') return { ok: false, code: 'BAD_KIND' };
  try {
    await notesStore.whenIdle();
    // read() throws when the notes can't be read (load() would move the file aside and
    // hand back an empty list, which would export as "0 notes").
    const data = await notesStore.read();
    if (kind === 'md') return await exportMarkdown(data);
    const bytes = kind === 'pwnotes'
      ? await notesExport.encryptExport(data, password)
      : Buffer.from(notesExport.toText(data), 'utf8');
    const dir = path.join(app.getPath('downloads'), 'Private Workspace');
    await fs.promises.mkdir(dir, { recursive: true });
    const file = await notesExport.uniqueFile(dir, `notes-${new Date().toISOString().slice(0, 10)}`, kind);
    await fs.promises.writeFile(file, bytes);
    notifyHost(`Exported ${data.notes.length} notes to Downloads\\Private Workspace\\${path.basename(file)}.`
      + (kind === 'txt' ? ' This file is NOT encrypted, and opening it in another app is visible to capture.' : ''));
    return { ok: true, file };
  } catch (err) {
    return { ok: false, code: err.code || 'FAILED', error: err.message };
  }
});

// ---- automatic encrypted backup of the notes (lib/backup.js, renderer/backup-ui.js) ----
// Once a calendar day, notes-YYYY-MM-DD.pwnotes (the user's password, like Export) in the
// folder they chose; the newest 7 kept. Checked an hour after the last check (and a
// minute after start); a failure is retried hourly and told at most once a day.
const DAY_MS = 24 * 60 * 60 * 1000;
const backupStore = createSecureStore({
  file: path.join(app.getPath('userData'), 'backup.enc'),
  cipher: dpapi,
  validate: validateBackup,
  empty: () => validateBackup(null),
});
let backupRunning = null;
let pickedBackupFolder = null; // only a folder picked in the dialog (or the saved one) is accepted
async function folderThere(folder) {
  const st = await fs.promises.stat(folder).catch(() => null);
  return !!(st && st.isDirectory());
}
const BACKUP_MACHINE = machineTag(require('os').hostname());
// The result is saved unless the setting changed meanwhile (turned off, another folder).
async function saveBackupState(folder, fields) {
  const latest = await backupStore.load();
  if (latest.folder !== folder) return;
  await backupStore.save({ ...latest, ...fields });
}
function runBackup({ manual = false } = {}) {
  if (backupRunning) return backupRunning;
  backupRunning = (async () => {
    const s = await backupStore.load();
    if (!s.folder || !s.password) return { ok: false, error: 'backups are off' };
    const { folder } = s;
    let tmp = null;
    try {
      if (!(await folderThere(folder))) throw new Error(`the folder ${folder} is not there (a USB stick or drive unplugged?)`);
      for (const n of await fs.promises.readdir(folder)) { // half-written ones left by an earlier run
        if (isOurTemp(n, BACKUP_MACHINE)) await fs.promises.unlink(path.join(folder, n)).catch(() => {});
      }
      await notesStore.whenIdle();
      // Never an unreadable file (read() throws, and never moves it aside), and never an
      // empty list, which would push good older backups out.
      const data = await notesStore.read();
      if (!data.notes.length) {
        await saveBackupState(folder, { lastError: null, errorAt: 0 });
        return { ok: true, skipped: true, file: null };
      }
      const count = data.notes.length;
      const now = new Date();
      // Far fewer notes than last time (lost or mass-deleted): the last backup before
      // that is kept for good, and today's isn't replaced.
      const dropped = shrank(s.lastCount, count);
      const anchors = [...s.anchors];
      let name = backupName(now, BACKUP_MACHINE);
      if (dropped) {
        if (s.lastFile && !anchors.includes(s.lastFile)) anchors.push(s.lastFile);
        if (await fs.promises.stat(path.join(folder, name)).then(() => true, () => false)) name = backupName(now, BACKUP_MACHINE, { withTime: true });
      }
      const bytes = await notesExport.encryptExport(data, s.password);
      const file = path.join(folder, name);
      tmp = `${file}.tmp-${process.pid}`;
      await fs.promises.writeFile(tmp, bytes);
      await fs.promises.rename(tmp, file); // whole file or nothing
      tmp = null;
      const keptAnchors = anchors.slice(-MAX_ANCHORS);
      const prune = toPrune(await fs.promises.readdir(folder), { machine: BACKUP_MACHINE, now: now.getTime(), protect: [name, ...keptAnchors] });
      for (const old of prune) await fs.promises.unlink(path.join(folder, old)).catch(() => {});
      await saveBackupState(folder, { lastAt: Date.now(), lastFile: name, lastError: null, errorAt: 0, lastCount: count, anchors: keptAnchors });
      if (dropped) {
        notifyHost(`Your notes went from ${s.lastCount} to ${count} since the last backup, so that backup (${s.lastFile}) is kept for good: `
          + 'the daily backups will not remove it. If notes were lost, bring them back with Import… and the backup password.', { sticky: true });
      }
      return { ok: true, file: name, count };
    } catch (err) {
      if (tmp) await fs.promises.unlink(tmp).catch(() => {});
      const error = errorMessage(err);
      const latest = await backupStore.load();
      const tell = !manual && latest.folder === folder && (error !== latest.lastError || Date.now() - latest.errorAt > DAY_MS);
      await saveBackupState(folder, { lastError: error, errorAt: tell ? Date.now() : latest.errorAt }).catch(() => {});
      if (tell) notifyHost(`The automatic backup of your notes failed: ${error}. It is tried again every hour.`, { sticky: true });
      return { ok: false, error };
    }
  })().finally(() => { backupRunning = null; });
  return backupRunning;
}
async function backupIfDue() {
  try {
    const s = await backupStore.load();
    if (s.folder && s.password && (isDue(s.lastAt, Date.now()) || s.lastError)) await runBackup();
  } catch (err) {
    console.error('backup check:', err);
  }
}
app.whenReady().then(() => {
  if (!isFirstInstance) return;
  setTimeout(backupIfDue, 60 * 1000);
  setInterval(backupIfDue, 60 * 60 * 1000).unref?.();
});

ipcMain.handle('backup:get', async (event) => {
  if (event.sender !== mainWin?.webContents) return null;
  const s = await backupStore.load();
  // Never the password itself.
  return { enabled: !!(s.folder && s.password), folder: s.folder, hasPassword: !!s.password, lastAt: s.lastAt, lastFile: s.lastFile, lastError: s.lastError };
});
ipcMain.handle('backup:choose-folder', async (event) => {
  if (event.sender !== mainWin?.webContents) return null;
  const r = await dialog.showOpenDialog(mainWin, { title: 'Folder for the note backups', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  pickedBackupFolder = r.filePaths[0];
  return pickedBackupFolder;
});
ipcMain.handle('backup:set', async (event, { folder, password } = {}) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, error: 'Not allowed' };
  const s = await backupStore.load();
  if (typeof folder !== 'string' || (folder !== pickedBackupFolder && folder !== s.folder)) return { ok: false, error: 'Choose the folder again.' };
  if (!(await folderThere(folder))) return { ok: false, error: `The folder ${folder} is not there.` };
  const pass = typeof password === 'string' && password ? password : s.password;
  if (backupRunning) await backupRunning.catch(() => {}); // a daily backup with the old setting finishes first
  if (!pass || pass.length < notesExport.MIN_PASSWORD) return { ok: false, error: `Choose a password of at least ${notesExport.MIN_PASSWORD} characters.` };
  try {
    await backupStore.save({ ...s, folder, password: pass, lastError: null, errorAt: 0 });
  } catch (err) {
    return { ok: false, error: `The setting could not be saved: ${err.message}` };
  }
  return { ok: true, backup: await runBackup({ manual: true }) };
});
ipcMain.handle('backup:now', async (event) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, error: 'Not allowed' };
  const r = await runBackup({ manual: true });
  return r.skipped ? { ok: false, error: 'There are no notes to back up yet' } : r;
});
ipcMain.handle('backup:off', async (event) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, error: 'Not allowed' };
  try {
    await backupStore.save(validateBackup(null));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Markdown: a folder with one .md per note (lib/notes-markdown.js) and images/, for use in
// other apps. Each file's modified time is its note's last change.
let markdownExporting = false;
async function exportMarkdown(data) {
  if (markdownExporting) return { ok: false, error: 'An export is already running.' };
  markdownExporting = true;
  const dir = path.join(app.getPath('downloads'), 'Private Workspace');
  const d = new Date();
  const stem = `notes-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-markdown`;
  let folder = path.join(dir, stem);
  try {
    for (let k = 2; await fs.promises.stat(folder).then(() => true, () => false); k++) folder = path.join(dir, `${stem} (${k})`);
    const { files, images } = notesToMarkdown(data);
    await fs.promises.mkdir(folder, { recursive: true });
    try {
      for (const f of files) {
        const file = path.join(folder, f.name);
        await fs.promises.writeFile(file, f.text, 'utf8');
        const when = new Date(f.updated);
        if (Number.isFinite(when.getTime())) await fs.promises.utimes(file, when, when).catch(() => {});
      }
      if (images.length) {
        await fs.promises.mkdir(path.join(folder, 'images'), { recursive: true });
        for (const img of images) await fs.promises.writeFile(path.join(folder, 'images', img.name), img.bytes);
      }
    } catch (err) {
      await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => {}); // no half export left behind
      throw err;
    }
    data = { notes: files }; // for the count below
  } finally {
    markdownExporting = false;
  }
  notifyHost(`Exported ${data.notes.length} notes as Markdown to Downloads\\Private Workspace\\${path.basename(folder)}. `
    + 'These files are NOT encrypted, and opening them in another app is visible to capture.');
  return { ok: true, file: folder };
}

// Import: the Open dialog is shown from this process, so native-guard protects it.
// Picked files wait here (by token) for the password, for at most 5 minutes.
// Notes may hold images (up to 15 MB a note), and .pwnotes is about 1.4x the notes' size.
const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
const pendingImports = new Map();

ipcMain.handle('notes:pick-import', async (event) => {
  if (event.sender !== mainWin?.webContents) return null;
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Notes', extensions: ['pwnotes', 'txt', 'md'] }],
  });
  if (canceled || !filePaths.length) return null;
  const encrypted = filePaths.filter((p) => path.extname(p).toLowerCase() === '.pwnotes');
  if (encrypted.length && filePaths.length > 1) {
    notifyHost('Import one .pwnotes file at a time, or only text files.');
    return null;
  }
  const sizes = await Promise.all(filePaths.map(async (p) => (await fs.promises.stat(p)).size));
  if (sizes.reduce((a, b) => a + b, 0) > MAX_IMPORT_BYTES) {
    notifyHost('Those files are too large to import (limit 200 MB).');
    return null;
  }
  const files = await Promise.all(filePaths.map(async (p) => ({ name: path.basename(p), bytes: await fs.promises.readFile(p) })));
  const token = crypto.randomUUID();
  const kind = encrypted.length ? 'pwnotes' : 'text';
  pendingImports.set(token, { kind, files });
  setTimeout(() => pendingImports.delete(token), 5 * 60 * 1000).unref();
  return { token, kind, name: files.length === 1 ? files[0].name : `${files.length} files` };
});

ipcMain.handle('notes:import', async (event, { token, password } = {}) => {
  if (event.sender !== mainWin?.webContents) return { ok: false, code: 'NOT_ALLOWED' };
  const pending = pendingImports.get(token);
  if (!pending) return { ok: false, code: 'EXPIRED', error: 'Pick the file again.' };
  try {
    const incoming = pending.kind === 'pwnotes'
      ? (await notesExport.decryptExport(pending.files[0].bytes, password)).notes
      : notesExport.textToNotes(pending.files.map((f) => ({ name: f.name, text: f.bytes.toString('utf8') })),
        Date.now(), () => crypto.randomUUID());
    await notesStore.whenIdle();
    const { data: current } = await notesStore.load();
    const { data, added } = notesExport.mergeNotes(current, incoming, () => crypto.randomUUID());
    await notesStore.save(data);
    pendingImports.delete(token);
    return { ok: true, data, added };
  } catch (err) {
    // Keep the picked file on a wrong password so the user can try again.
    if (err.code !== 'BAD_PASSWORD') pendingImports.delete(token);
    return { ok: false, code: err.code || 'FAILED', error: err.message };
  }
});

// window.print() -> PDF in Downloads\Private Workspace (the system print dialog is
// hosted by explorer.exe and would be visible to capture). Rate-limited per page.
const lastPrint = new WeakMap();
ipcMain.handle('workspace-print', async (event) => {
  const wc = event.sender;
  if (wc === mainWin?.webContents || wc.session !== session.fromPartition(PARTITION)) return false;
  const now = Date.now();
  if (now - (lastPrint.get(wc) || 0) < 5000) return false;
  lastPrint.set(wc, now);
  const title = (wc.getTitle() || 'page').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80);
  const dir = path.join(app.getPath('downloads'), 'Private Workspace');
  const file = path.join(dir, `${title} ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.pdf`);
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(file, await wc.printToPDF({ printBackground: true }));
    notifyHost(`Saved a PDF instead of printing: Downloads\\Private Workspace\\${path.basename(file)}. Printing it later will be visible to capture.`);
    return true;
  } catch (err) {
    notifyHost(`Could not save PDF: ${err.message}`);
    return false;
  }
});

// File picker for pages, shown from this process so native-guard can protect it
// (Chromium's own picker runs in a helper process we cannot protect).
ipcMain.handle('workspace-pick-files', async (event, opts = {}) => {
  const sender = event.sender;
  if (sender === mainWin?.webContents || sender.session !== session.fromPartition(PARTITION)) return [];
  if (opts.directory) {
    notifyHost('Folder uploads are not supported in the Private Workspace. Select files instead.');
    return [];
  }
  const exts = String(opts.accept || '').split(',').map((s) => s.trim().toLowerCase())
    .filter((s) => /^\.[\w-]+$/.test(s)).map((s) => s.slice(1));
  const parent = BrowserWindow.fromWebContents(sender.hostWebContents || sender) || mainWin;
  const { canceled, filePaths } = await dialog.showOpenDialog(parent, {
    properties: opts.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: exts.length ? [{ name: 'Allowed files', extensions: exts }, { name: 'All files', extensions: ['*'] }] : [],
  });
  if (canceled || !filePaths.length) return [];

  const stats = await Promise.all(filePaths.map((p) => fs.promises.stat(p)));
  const total = stats.reduce((n, s) => n + s.size, 0);
  if (total > MAX_UPLOAD_BYTES) {
    notifyHost(`Selected files are too large (${Math.round(total / 1048576)} MB; limit ${MAX_UPLOAD_BYTES / 1048576} MB).`);
    return [];
  }
  return Promise.all(filePaths.map(async (p, i) => ({
    name: path.basename(p),
    type: MIME[path.extname(p).toLowerCase()] || '',
    lastModified: stats[i].mtimeMs,
    data: await fs.promises.readFile(p),
  })));
});

// One copy of the app at a time: two copies would each save their own list of notes
// over the other's. Launching it again brings the running copy back (also after the
// panic key hid it, when it has no taskbar entry).
const isFirstInstance = app.requestSingleInstanceLock();
if (!isFirstInstance) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    // The login entry firing while the app already runs (started by hand) changes nothing.
    if (startsHidden(argv)) return;
    panic.reveal();
    if (!mainWin || mainWin.isDestroyed()) return;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
  });
}

app.whenReady().then(() => {
  if (!isFirstInstance) return;
  // No default menu: it only adds shortcuts this app doesn't need (DevTools, reload).
  Menu.setApplicationMenu(null);
  setupSession();
  const guarded = nativeGuard.start();
  const resumed = startResume();
  createWindow();
  if (resumed.updatedTo) {
    // Said when the workspace is on screen (it may have restarted hidden).
    const tell = () => notifyHost(`Updated to version ${resumed.updatedTo}.`);
    if (mainWin.isVisible()) mainWin.webContents.once('did-finish-load', tell);
    else mainWin.once('show', () => setTimeout(tell, 300));
  }
  setupAutostart();
  if (!guarded && process.platform === 'win32') {
    mainWin.webContents.once('did-finish-load', () => notifyHost(
      'Warning: pop-up protection failed to start. Dropdowns, dialogs and file pickers may be visible to screen capture.',
      { sticky: true }));
  }
  if (!globalShortcut.register(PANIC_ACCELERATOR, () => panic.toggle())) {
    mainWin.webContents.once('did-finish-load', () => notifyHost(
      'Panic key Ctrl+Shift+H is used by another app, so it is unavailable.'));
  }
  if (!globalShortcut.register(QUICK_NOTE_ACCELERATOR, openQuickNote)) {
    mainWin.webContents.once('did-finish-load', () => notifyHost(
      'Quick note key Ctrl+Shift+Space is used by another app, so it is unavailable.'));
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  startUpdater();
});

// ---- start with Windows (lib/autostart.js, renderer/autostart-ui.js) ----
// Installed app only: a development run would register electron.exe.
const AUTOSTART_MARKER = () => path.join(app.getPath('userData'), 'autostart-default-set');
function autostartState() {
  if (!app.isPackaged) return { available: false, enabled: false };
  return { available: true, enabled: isEnabled(app.getLoginItemSettings({ path: process.execPath, args: [HIDDEN_ARG] })) };
}
function setAutostart(on) {
  app.setLoginItemSettings(loginItem(on, process.execPath));
  try { fs.writeFileSync(AUTOSTART_MARKER(), ''); } catch {} // the user's choice from now on
}
function setupAutostart() {
  if (!shouldTurnOnFirstRun({ isPackaged: app.isPackaged, markerExists: fs.existsSync(AUTOSTART_MARKER()) })) return;
  try {
    setAutostart(true);
    mainWin?.webContents.once('did-finish-load', () => notifyHost(
      'Start with Windows is on: the workspace starts hidden with Windows (Ctrl+Shift+H shows it). Turn it off with ⏻ in the top bar.'));
  } catch (err) {
    console.error('start with Windows:', err);
  }
}
ipcMain.handle('autostart:get', (event) => (event.sender === mainWin?.webContents ? autostartState() : null));
ipcMain.handle('autostart:set', (event, on) => {
  if (event.sender !== mainWin?.webContents || typeof on !== 'boolean') return null;
  if (!app.isPackaged) return autostartState();
  try { setAutostart(on); } catch (err) { console.error('start with Windows:', err); }
  return autostartState();
});

// ---- auto-update (lib/updater.js) ----
// The installed app updates from GitHub Releases. PW_UPDATE_TEST_FEED lets a
// development run try it against a local feed; the installed app ignores it.
let updater = null;
let readyVersion = null;
function startUpdater() {
  const { autoUpdater } = require('electron-updater');
  updater = createUpdater({
    autoUpdater,
    isPackaged: app.isPackaged,
    testFeedUrl: process.env.PW_UPDATE_TEST_FEED || null,
    log: (msg) => console.log(`[updater] ${msg}`),
    onReady: (version) => { readyVersion = version; sendUpdateReady(); watchForQuietMoment(); },
  });
  updater.start();
  // Tell the page again after it reloads.
  mainWin?.webContents.on('did-finish-load', () => { if (readyVersion) sendUpdateReady(); });
}
function sendUpdateReady() {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('update:ready', { version: readyVersion });
}

// update-resume.json (lib/updater.js nextAttempt / planResume): written just before an
// update installs; read at the next start.
const RESUME_FILE = () => path.join(app.getPath('userData'), 'update-resume.json');
function readResumeFile() {
  try { return JSON.parse(fs.readFileSync(RESUME_FILE(), 'utf8')); } catch { return null; }
}
function startResume() {
  const plan = planResume(readResumeFile(), { currentVersion: app.getVersion(), relaunched: process.argv.includes(UPDATED_ARG) });
  if (!plan.keep) fs.promises.unlink(RESUME_FILE()).catch(() => {});
  if (plan.startHidden) launchHidden = true; // it was hidden when the update installed
  if (plan.startMinimized) launchMinimized = true;
  return plan;
}

// Installing without asking when nobody is using the workspace (lib/updater.js
// shouldInstallNow): checked every minute once an update is downloaded.
let quietTimer = null;
let autoInstalling = false;
function watchForQuietMoment() {
  if (quietTimer) return;
  const tick = () => { maybeAutoInstall().catch((err) => console.error('automatic update:', err)); };
  quietTimer = setInterval(tick, 60 * 1000);
  if (quietTimer.unref) quietTimer.unref();
  setTimeout(tick, 5000); // straight away after a hidden login start
}
// Sound playing, a camera or microphone in use, or a quick note being typed.
function busyNow() {
  const audible = webContents.getAllWebContents().some((w) => !w.isDestroyed() && w.isCurrentlyAudible());
  const media = [...mediaLive.values()].some((frames) => frames.size > 0);
  return audible || media || !!(quickWin && !quickWin.isDestroyed() && quickWin.isVisible());
}
function shownAndFocused() {
  const w = BrowserWindow.getFocusedWindow();
  return !!w && !w.isDestroyed() && w.isVisible() && !w.isMinimized();
}
function quietMoment() {
  const state = {
    startedHidden, everShown, busy: busyNow(),
    // A minimized window can still report focus until another app is activated.
    idleSeconds: powerMonitor.getSystemIdleTime(), focused: shownAndFocused(),
    onScreen: mainWin.isVisible() && !mainWin.isMinimized(),
  };
  return { when: shouldInstallNow(state), hidden: panic.isHidden() || !everShown, minimized: mainWin.isMinimized() };
}
// The page saves its last note edit and the open tabs (as for "Restart now") and says when
// it's done; at most 15 s for a page that doesn't answer.
let flushSeq = 0;
const flushWaits = new Map();
ipcMain.on('update:flushed', (event, id) => {
  const done = event.sender === mainWin?.webContents && flushWaits.get(id);
  if (done) { flushWaits.delete(id); done(); }
});
function pageSaved() {
  const id = ++flushSeq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => { flushWaits.delete(id); resolve(); }, 15000);
    flushWaits.set(id, () => { clearTimeout(timer); resolve(); });
    mainWin.webContents.send('update:auto-install', id);
  });
}
async function maybeAutoInstall() {
  if (autoInstalling || !updater || !readyVersion || !mainWin || mainWin.isDestroyed()) return;
  const before = quietMoment();
  if (!before.when) return;
  const record = nextAttempt(readResumeFile(), readyVersion, { hidden: before.hidden, minimized: before.minimized, now: Date.now() });
  if (!record) return; // tried twice already: it installs when the app closes
  autoInstalling = true;
  try {
    await pageSaved();
    await waitForSaves();
    // Still nobody there, and still hidden or minimized as recorded? Else not now.
    const now = mainWin && !mainWin.isDestroyed() ? quietMoment() : null;
    if (!now || !now.when || now.hidden !== before.hidden || now.minimized !== before.minimized) {
      autoInstalling = false;
      return;
    }
    await fs.promises.writeFile(RESUME_FILE(), JSON.stringify(record));
    console.log(`[updater] installing ${readyVersion} (${before.when})`);
    updater.install();
    // Still running a minute later: the install didn't start; a later quiet moment tries
    // again (twice at most), else it installs when the app closes.
    setTimeout(() => { autoInstalling = false; }, 60 * 1000).unref?.();
  } catch (err) {
    autoInstalling = false;
    console.error('automatic update:', err);
  }
}

// "Restart now": the installer closes this app, so everything is saved first. The page
// has already sent its pending note and tab changes before asking.
ipcMain.handle('update:install', async (event) => {
  if (event.sender !== mainWin?.webContents || !updater || !readyVersion) return false;
  const saved = readResumeFile();
  const tries = saved && saved.version === readyVersion ? saved.tries || 0 : 0;
  await fs.promises.writeFile(RESUME_FILE(), JSON.stringify({ version: readyVersion, hidden: false, at: Date.now(), tries })).catch(() => {});
  await waitForSaves();
  updater.install();
  return true;
});

app.on('will-quit', () => globalShortcut.unregisterAll());

// Pending notes, session and dark-mode saves, waiting at most 5 s (a stuck disk).
const SAVE_WAIT_MS = 5000;
function waitForSaves() {
  const saves = Promise.allSettled([notesStore.whenIdle(), sessionStore.whenIdle(), groupsStore.whenIdle(), darkStore?.whenIdle(), zoomStore?.whenIdle(), permStore?.whenIdle(), cornerStore.whenIdle(), backupStore.whenIdle(), backupRunning]);
  return Promise.race([saves, new Promise((r) => setTimeout(r, SAVE_WAIT_MS))]);
}

// Don't exit while a save is still being written (e.g. the last edit, sent as the window
// closed). Then exit directly: calling app.quit() again from here can be ignored while
// the first quit is still in progress, which left the process running with no window
// (and the single-instance lock then stopped the app from opening again).
let savesSettled = false;
app.on('will-quit', (e) => {
  if (savesSettled) return;
  e.preventDefault();
  savesSettled = true;
  waitForSaves().finally(() => app.exit(0));
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

module.exports = { getMainWindow: () => mainWin, nativeGuard, togglePanic: () => panic.toggle(), openQuickNote, getQuickWindow: () => quickWin };
