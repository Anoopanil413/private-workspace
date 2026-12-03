// Host page script (was inline in index.html). Talks to the main process only through
// window.workspace (preload.js).
(function () {
  // ---- tabs ----
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    const p = t.dataset.panel;
    document.querySelectorAll('.panel').forEach(x => x.classList.toggle('active', x.id === 'panel-' + p));
    // The notes editor lives beside the page or on the Notes screen (renderer/side-notes.js).
    if (sideNotes) sideNotes.sync();
  }));
  let sideNotes = null;

  // ---- protection toggle ----
  const shield = document.getElementById('shield');
  const shieldText = document.getElementById('shield-text');
  const toggleBtn = document.getElementById('toggle');
  const banner = document.getElementById('banner');
  function paint(on) {
    shield.className = 'shield ' + (on ? 'on' : 'off');
    shieldText.textContent = on ? 'Hidden from screen capture' : 'Visible to screen capture';
    toggleBtn.textContent = on ? 'Turn off' : 'Turn on';
    banner.classList.toggle('show', !on);
  }
  toggleBtn.addEventListener('click', async () => paint(await window.workspace.toggleProtection()));
  window.workspace.getProtection().then(paint);

  // ---- notices from the main process (blocked links, downloads) ----
  // Stacked, so one message never hides another; warnings stay until dismissed.
  const notices = PWNotices.createNotices(document.getElementById('notice'));
  const showNotice = (text, opts) => notices.show(text, opts);
  window.workspace.onNotice(showNotice);

  // ---- blur when another app has focus (renderer/blur.js) ----
  PWBlur.createBlurGuard({
    body: document.body,
    button: document.getElementById('blur-toggle'),
    onWindowFocus: window.workspace.onWindowFocus,
  });

  // ---- hide with a mouse corner (renderer/hot-corner-ui.js) ----
  PWHotCornerUI.createCornerSetting({
    button: document.getElementById('corner-btn'),
    pop: document.getElementById('corner-pop'),
    api: window.workspace.corner,
    notify: (text) => showNotice(text),
  });

  // ---- start with Windows (renderer/autostart-ui.js) ----
  PWAutostartUI.createAutostartToggle({
    button: document.getElementById('autostart-btn'),
    api: window.workspace.autostart,
    notify: (text) => showNotice(text),
  });

  // ---- browser (tabs) ----
  const HOME = 'https://duckduckgo.com';
  const url = document.getElementById('url');
  const tabs = PWTabs.createTabs({
    strip: document.getElementById('browser-tabs'),
    host: document.getElementById('webviews'),
    homeUrl: HOME,
    onNewTab: () => newTab(),
    onTabMenu: (tab, x, y) => showTabMenu(tab, x, y),
    onGroupMenu: (group, x, y) => showGroupMenu(group, x, y),
  });
  const isBlank = (u) => !u || u === PWTabs.NEW_TAB_URL;
  // ---- search engine (renderer/search-engines.js): kept in localStorage, like the blur setting ----
  const ENGINE_KEY = 'search-engine';
  let savedEngine = null;
  try { savedEngine = localStorage.getItem(ENGINE_KEY); } catch {}
  const engineMenu = PWSearch.createEngineMenu({
    button: document.getElementById('engine-btn'),
    pop: document.getElementById('engine-pop'),
    engineId: savedEngine,
    onChoose: (id) => {
      try { localStorage.setItem(ENGINE_KEY, id); } catch {}
      showNotice(`Searches now use ${PWSearch.engineById(id).name}.`);
    },
  });
  const engineId = () => engineMenu.engineId();
  const toUrl = (s) => { const r = PWSearch.resolve(s, engineId()); return r ? r.url : null; };
  // Opens in the active tab (or a new one when there is none).
  const navigate = (s) => {
    const u = toUrl(s);
    if (!u) return;
    const tab = tabs.active();
    if (tab) {
      // loadURL rather than src: a stopped or replaced load then isn't logged as an error.
      try { tab.webview.loadURL(u).catch(() => {}); } catch { tab.webview.src = u; }
      // Record where the tab is going straight away, so closing the app before the
      // page starts loading still saves it in the session.
      tab.url = u;
      tabs.touched();
    } else {
      tabs.open(u);
    }
  };
  // Webview methods throw until the page has attached; ignore clicks that early.
  const onActive = (fn) => () => { const t = tabs.active(); if (t) { try { fn(t.webview); } catch {} } };
  // After going somewhere, typing goes to the page (as in Chrome).
  const navigateAndFocus = (s) => { navigate(s); const t = tabs.active(); if (t && toUrl(s)) t.webview.focus(); };
  document.getElementById('go').addEventListener('click', () => navigateAndFocus(url.value));
  url.addEventListener('keydown', e => {
    if (suggestKey(e)) return; // the suggestions list (below) takes ↑ ↓, Enter and Esc
    if (e.key === 'Enter') navigateAndFocus(url.value);
    if (e.key === 'Escape') { // undo what was typed
      const t = tabs.active();
      url.value = t && !isBlank(t.url) ? t.url : '';
      url.select();
    }
  });
  url.addEventListener('focus', () => url.select());
  document.getElementById('back').addEventListener('click', onActive(w => w.canGoBack() && w.goBack()));
  document.getElementById('fwd').addEventListener('click', onActive(w => w.canGoForward() && w.goForward()));
  // ⟳ turns into ✕ (Stop) while the shown page loads.
  const reloadBtn = document.getElementById('reload');
  reloadBtn.addEventListener('click', onActive(w => { if (tabs.active().loading) w.stop(); else w.reload(); }));
  const bookmarks = PWBookmarks.createBookmarksBar({
    bar: document.getElementById('bookmarks'),
    star: document.getElementById('star'),
    getCurrent: () => { const t = tabs.active(); return t ? { title: t.title, url: t.url } : null; },
    onOpen: (s) => {
      if (!PWTabs.opensInNewTab(tabs.active())) { navigateAndFocus(s); return; }
      const u = toUrl(s);
      if (u) { tabs.open(u); tabs.active().webview.focus(); }
    },
  });
  const darkButton = PWDarkUI.createDarkButton({
    button: document.getElementById('dark-btn'),
    pop: document.getElementById('dark-pop'),
    dark: window.workspace.dark,
    getActive: () => tabs.active(),
  });
  const shieldBadge = PWAdblockUI.createAdblockBadge({
    badge: document.getElementById('ab-badge'),
    countEl: document.getElementById('ab-count'),
    pop: document.getElementById('ab-pop'),
    adblock: window.workspace.adblock,
    getActive: () => tabs.active(),
  });
  tabs.onChange(t => {
    if (document.activeElement !== url) url.value = t && !isBlank(t.url) ? t.url : '';
    bookmarks.refresh();
    shieldBadge.refresh();
    darkButton.refresh();
    if (t !== findTab) closeFind();
    paintZoom();
    paintPageState(t);
  });

  // ---- ← → state, loading (⟳ / ✕), crashed page ----
  const backBtn = document.getElementById('back');
  const fwdBtn = document.getElementById('fwd');
  const crashBox = document.getElementById('crash');
  function paintPageState(t) {
    let back = false;
    let fwd = false;
    try { if (t) { back = t.webview.canGoBack(); fwd = t.webview.canGoForward(); } } catch { /* not attached yet */ }
    backBtn.disabled = !back;
    fwdBtn.disabled = !fwd;
    const loading = !!(t && t.loading);
    reloadBtn.textContent = loading ? '✕' : '⟳';
    reloadBtn.title = loading ? 'Stop (Esc)' : 'Reload (Ctrl+R)';
    crashBox.hidden = !(t && t.crashed);
  }
  document.getElementById('crash-reload').addEventListener('click', onActive(w => w.reload()));
  // A page in fullscreen (video): only that page shows, filling the window (the main
  // process makes the window fullscreen). Undone when the page leaves fullscreen.
  const webviewsEl = document.getElementById('webviews');
  const fullscreen = PWFullscreen.createFullscreenGuard({
    body: document.body,
    exitPage: (tab) => {
      try { tab.webview.executeJavaScript('document.fullscreenElement && document.exitFullscreen()').catch(() => {}); } catch {}
      window.workspace.leaveFullscreen();
    },
  });
  webviewsEl.addEventListener('enter-html-full-screen', (e) => {
    const tab = tabs.list().find((t) => t.webview === e.target);
    if (tab) fullscreen.enter(tab);
  }, true);
  webviewsEl.addEventListener('leave-html-full-screen', () => fullscreen.leave(), true);
  tabs.onChange((t) => fullscreen.check(t, (x) => tabs.list().includes(x)));

  // Esc in the app (not while typing) stops the shown page while it loads.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const t = tabs.active();
    let loadingMainFrame = false;
    try { loadingMainFrame = !!(t && t.webview.isLoadingMainFrame()); } catch {}
    const stops = PWShortcuts.hostEscStops({
      browserShown: browserShown(),
      overlayOpen: !!document.querySelector('.ab-pop:not([hidden]), #ctx-menu:not([hidden]), .side-notes.picker-open, dialog[open], #reader:not([hidden]), #snap:not([hidden])'),
      typing: !!(e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')),
      loadingMainFrame,
    });
    if (stops) { try { t.webview.stop(); } catch {} }
  }, true); // before pop-overs close themselves on Esc, so an open one is still seen

  // ---- keyboard shortcuts (renderer/shortcuts.js) ----
  const browserPanel = document.getElementById('panel-browser');
  const browserShown = () => browserPanel.classList.contains('active');

  // Ctrl+T / "+": a blank tab, with the cursor in the address bar ready to type.
  function newTab() {
    if (!browserShown()) document.querySelector('.tab[data-panel="browser"]').click();
    tabs.open(PWTabs.NEW_TAB_URL);
    url.value = '';
    focusUrl();
  }

  // Focus the address bar. When the key came from inside a page, that page still holds
  // focus for this turn, so focus again right after.
  function focusUrl() {
    url.focus();
    url.select();
    setTimeout(() => { url.focus(); url.select(); }, 0);
  }

  // After closing a tab, typing goes to the page now shown (as in Chrome).
  function focusPage() {
    const t = tabs.active();
    if (!t) return;
    url.value = isBlank(t.url) ? '' : t.url;
    if (isBlank(t.url)) focusUrl(); else t.webview.focus();
  }

  // Tabs hidden in a collapsed group are skipped.
  function switchBy(delta) {
    const list = tabs.visible();
    const i = list.indexOf(tabs.active());
    if (list.length > 1) tabs.activate(list[PWTabs.cycleIndex(list.length, i, delta)].id);
  }

  function switchTo(n) {
    const list = tabs.visible();
    const i = PWTabs.indexForNumber(list.length, n);
    if (i !== null) tabs.activate(list[i].id);
  }

  // Returns true when the action was handled (so the key press is consumed).
  function runAction(action) {
    if (action === 'new-tab') { newTab(); return true; }
    if (action === 'toggle-notes') { toggleSideNotes(); return true; }
    if (action === 'snapshot') { if (browserShown()) startSnapshot(); return browserShown(); }
    // Everything else only while the browser is shown; Notes keeps its own keys.
    if (!browserShown()) return false;
    const t = tabs.active();
    const w = t && t.webview;
    const safely = (fn) => { try { fn(); } catch { /* page not attached yet */ } };
    switch (action) {
      case 'close-tab': if (t) { tabs.close(t.id); focusPage(); } break;
      case 'reopen-tab': tabs.reopen(); break;
      case 'next-tab': switchBy(1); break;
      case 'prev-tab': switchBy(-1); break;
      case 'last-tab': switchTo(9); break;
      case 'focus-url': focusUrl(); break;
      case 'reload': safely(() => w.reload()); break;
      case 'hard-reload': safely(() => w.reloadIgnoringCache()); break;
      case 'back': safely(() => w.canGoBack() && w.goBack()); break;
      case 'forward': safely(() => w.canGoForward() && w.goForward()); break;
      case 'find': openFind(); break;
      case 'find-next': findStep(true); break;
      case 'find-prev': findStep(false); break;
      case 'zoom-in': safely(() => w.setZoomFactor(PWShortcuts.nextZoom(w.getZoomFactor(), 1))); zoomChanged(t); break;
      case 'zoom-out': safely(() => w.setZoomFactor(PWShortcuts.nextZoom(w.getZoomFactor(), -1))); zoomChanged(t); break;
      case 'zoom-reset': safely(() => w.setZoomFactor(1)); zoomChanged(t); break;
      case 'bookmark': document.getElementById('star').click(); break;
      default:
        if (/^tab-[1-8]$/.test(action)) { switchTo(Number(action.slice(4))); break; }
        return false;
    }
    return true;
  }

  // Keys pressed in the host page (address bar, tab strip, ...).
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return; // the notes editor already used this key (Ctrl+B …)
    const action = PWShortcuts.matchShortcut(PWShortcuts.fromKeyboardEvent(e));
    if (action && runAction(action)) e.preventDefault();
  });
  // Keys pressed inside a web page, forwarded by the main process; mouse back/forward.
  window.workspace.onShortcut(({ action }) => runAction(action));

  // ---- zoom indicator; the zoom is remembered for the site (lib/site-zoom.js) ----
  function zoomChanged(t) {
    paintZoom();
    if (!t) return;
    // The page actually shown (the address bar records where a tab is going early).
    try { window.workspace.zoom.set(t.shownUrl || t.url, t.webview.getZoomFactor()); } catch { /* not attached yet */ }
  }
  const zoomBadge = document.getElementById('zoom-badge');
  function paintZoom() {
    const t = tabs.active();
    let factor = 1;
    try { factor = t ? t.webview.getZoomFactor() : 1; } catch {}
    zoomBadge.hidden = Math.abs(factor - 1) < 0.001;
    zoomBadge.textContent = `${Math.round(factor * 100)}%`;
  }
  zoomBadge.addEventListener('click', () => runAction('zoom-reset'));

  // ---- find in page ----
  const findbar = document.getElementById('findbar');
  const findInput = document.getElementById('find-input');
  const findCount = document.getElementById('find-count');
  let findTab = null;
  const hooked = new WeakSet();

  function openFind() {
    const t = tabs.active();
    if (!t) return;
    findTab = t;
    if (!hooked.has(t.webview)) {
      hooked.add(t.webview);
      t.webview.addEventListener('found-in-page', (e) => {
        if (findTab && e.target === findTab.webview) findCount.textContent = `${e.result.activeMatchOrdinal || 0}/${e.result.matches || 0}`;
      });
    }
    findbar.hidden = false;
    findInput.focus();
    findInput.select();
  }

  function findStep(forward) {
    if (findbar.hidden) { openFind(); if (!findInput.value) return; }
    const text = findInput.value;
    if (!text || !findTab) return;
    try { findTab.webview.findInPage(text, { forward, findNext: false }); } catch {}
  }

  function closeFind() {
    if (findbar.hidden) return;
    findbar.hidden = true;
    findCount.textContent = '';
    try { findTab && findTab.webview.stopFindInPage('clearSelection'); } catch {}
    findTab = null;
  }

  findInput.addEventListener('input', () => {
    const text = findInput.value;
    if (!findTab) return;
    try {
      if (text) findTab.webview.findInPage(text, { findNext: true });
      else { findTab.webview.stopFindInPage('clearSelection'); findCount.textContent = ''; }
    } catch {}
  });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); findStep(!e.shiftKey); }
    if (e.key === 'Escape') { e.preventDefault(); const t = findTab; closeFind(); if (t) t.webview.focus(); }
  });
  document.getElementById('find-next').addEventListener('click', () => findStep(true));
  document.getElementById('find-prev').addEventListener('click', () => findStep(false));
  document.getElementById('find-close').addEventListener('click', closeFind);
  // target=_blank / Ctrl+click links from pages arrive here (see lib/window-routing.js).
  // A link with a named target (target="results") opens one tab under that name; the next
  // link to the same name from the same page loads in that tab, as in Chrome.
  const namedTabs = new Map(); // "opener id name" -> tab
  window.workspace.onOpenTab(({ url: u, background, name, openerId }) => {
    if (!/^https?:\/\//i.test(u)) return;
    const key = name ? `${openerId} ${name}` : null;
    const named = key && namedTabs.get(key);
    if (named && tabs.list().includes(named)) {
      named.webview.loadURL(u);
      if (!background) tabs.activate(named.id);
      return;
    }
    const tab = tabs.open(u, { background });
    if (key) namedTabs.set(key, tab);
  });
  tabs.onListChange(() => { for (const [k, t] of namedTabs) if (!tabs.list().includes(t)) namedTabs.delete(k); });
  // ---- restore last time's tabs; keep the saved list up to date (renderer/session.js) ----
  let restoring = true;
  let sessionTimer = null;
  function saveSessionNow() {
    clearTimeout(sessionTimer);
    sessionTimer = null;
    const { tabs: list, activeIndex, groups } = tabs.snapshot();
    window.workspace.session.save(PWSession.sessionFromTabs(list, activeIndex, groups));
  }
  tabs.onListChange(() => {
    if (restoring) return;
    clearTimeout(sessionTimer);
    sessionTimer = setTimeout(saveSessionNow, 1000);
  });
  // Closing right after a change: send it now (the main process waits for the write).
  window.addEventListener('beforeunload', () => { if (sessionTimer) saveSessionNow(); });

  // Settles when last time's tabs are back (saved groups wait for it: renderer/groups-ui.js).
  const restored = (async () => {
    let saved = PWSession.emptySession();
    try { saved = PWSession.validateSession(await window.workspace.session.load()); } catch {}
    if (saved.tabs.length) {
      // Only the active tab loads now; the others load when first clicked.
      const opened = saved.tabs.map((t) => tabs.open(t.url, { background: true, lazy: true, title: t.title }));
      saved.groups.forEach((g, i) => {
        const ids = opened.filter((_, k) => saved.tabs[k].group === i).map((t) => t.id);
        tabs.createGroup(ids, g);
      });
      tabs.activate(opened[saved.active].id);
      const n = saved.tabs.length;
      showNotice(`Restored ${n} tab${n === 1 ? '' : 's'} from last time.`);
    } else {
      tabs.open(PWSearch.engineById(engineId()).home);
    }
    restoring = false;
  })();

  // ---- notes (encrypted on disk by the main process) ----
  const notesUI = PWNotesUI.createNotesUI({
    root: document.getElementById('panel-notes'),
    store: window.workspace.notes,
    onNotice: showNotice,
  });

  // ---- notes beside the page (renderer/side-notes.js) ----
  const byId = (id) => document.getElementById(id);
  sideNotes = PWSideNotes.createSideNotes({
    area: byId('browser-area'),
    panel: byId('side-notes'),
    divider: byId('side-divider'),
    body: byId('side-body'),
    pickBtn: byId('side-pick'),
    titleEl: byId('side-title'),
    newBtn: byId('side-new'),
    closeBtn: byId('side-close'),
    button: byId('side-notes-btn'),
    shield: byId('drag-shield'),
    notesUI,
    isBrowserShown: () => browserShown(),
    onNotice: showNotice,
  });
  // ---- right-click on selected page text: copy, or add it to a note (renderer/clip.js) ----
  const ctxMenu = PWContextMenu.createMenu(byId('ctx-menu'));
  // Close it when another tab is shown (not when the shown page loads or retitles).
  let menuTabShown = null;
  tabs.onChange((t) => { if (t !== menuTabShown) ctxMenu.hide(); menuTabShown = t; });
  window.workspace.onPageScroll(() => ctxMenu.hide());
  document.addEventListener('wheel', () => ctxMenu.hide(), { passive: true });
  const noteBeside = () => (sideNotes.isShown() ? notesUI.activeNote() : null);
  // The page's selection, in full: Chromium shortens the menu's copy of long selections.
  // Falls back to that copy (text selected inside a frame isn't the page's selection).
  async function selectedText(tab, fromMenu) {
    let full = '';
    try { full = String(await tab.webview.executeJavaScript('String(getSelection())')); } catch {}
    return PWClip.pickSelection(full, fromMenu);
  }
  async function onMenuPick(item, tab, params) {
    const w = tab.webview;
    const safely = (fn) => { try { fn(); } catch { /* page gone */ } };
    switch (item.action) {
      case 'spell': safely(() => w.replaceMisspelling(item.word)); return;
      case 'undo': safely(() => w.undo()); return;
      case 'redo': safely(() => w.redo()); return;
      case 'cut': safely(() => w.cut()); return;
      case 'copy': safely(() => w.copy()); return;
      case 'paste': safely(() => w.paste()); return;
      case 'paste-plain': safely(() => w.pasteAndMatchStyle()); return;
      case 'select-all': safely(() => w.selectAll()); return;
      case 'open-link': case 'open-image': tabs.open(item.url, { background: true }); return;
      case 'copy-link': case 'copy-image-url':
        if (!(await window.workspace.copyText(item.url))) showNotice('Could not copy this address.');
        return;
      case 'copy-image': {
        let ok = false;
        try { ok = await window.workspace.copyImage(w.getWebContentsId(), 0, 0, params.srcURL); } catch {}
        if (!ok) showNotice('Could not copy this image (the site refused it, or the format can\'t be copied). Try Save image.');
        return;
      }
      case 'save-image': safely(() => w.downloadURL(item.url)); return;
      case 'add-image': {
        let data = null;
        try { data = await window.workspace.imageData(w.getWebContentsId(), params.srcURL); } catch {}
        const img = data ? await PWRichEditor.noteImage(PWRichEditor.dataUrlToBlob(data)) : { error: 'the site did not hand over the image' };
        if (img.error) { showNotice(`Could not add the image: ${img.error}.`); return; }
        const note = await notesUI.append(item.noteId, `<p>${img.html}</p>${PWClip.sourceHtml({ title: tab.title, url: tab.url })}`);
        if (!note.ok) { showNotice(`Could not add the image to a note: ${note.error || 'unknown error'}.`, { sticky: true }); return; }
        const shownNote = noteBeside();
        showNotice(`Image added to "${note.title}".`, shownNote && shownNote.id === note.id ? {} : {
          action: { label: 'Show', onClick: () => showNoteBeside(note.id) },
        });
        return;
      }
      case 'pip': {
        // Done by the main process (it reaches videos inside frames too).
        const r = w.getBoundingClientRect();
        let zoom = 1;
        try { zoom = w.getZoomFactor() || 1; } catch {}
        let result = 'err';
        try { result = await window.workspace.pip(w.getWebContentsId(), (params.x - r.left) / zoom, (params.y - r.top) / zoom); } catch {}
        if (result === 'none') showNotice('No video found here to play in picture-in-picture.');
        else if (result === 'off') showNotice('This site turned picture-in-picture off for its video.');
        else if (result === 'unprotected') showNotice('Picture-in-picture is off: its window could not be hidden from screen capture.');
        else if (result === 'err') showNotice('Could not start picture-in-picture for this video.');
        return;
      }
      case 'back': safely(() => w.goBack()); return;
      case 'forward': safely(() => w.goForward()); return;
      case 'reload': safely(() => w.reload()); return;
      default: break;
    }
    if (item.action !== 'add') return;
    const html = PWClip.clipHtml({ text: await selectedText(tab, params.selectionText), title: tab.title, url: tab.url });
    if (!html) return;
    const note = await notesUI.append(item.noteId, html);
    if (!note.ok) { showNotice(`Could not add the text to a note: ${note.error || 'unknown error'}.`, { sticky: true }); return; }
    const shown = noteBeside();
    showNotice(`Added to "${note.title}".`, shown && shown.id === note.id ? {} : {
      action: { label: 'Show', onClick: () => showNoteBeside(note.id) },
    });
  }
  function showNoteBeside(id) {
    notesUI.open(id);
    if (!sideNotes.isOpen()) sideNotes.toggle();
    if (!browserShown()) document.querySelector('.tab[data-panel="browser"]').click();
  }
  // <webview> events don't bubble: listen while they travel down (capture).
  byId('webviews').addEventListener('context-menu', async (e) => {
    const tab = tabs.list().find((t) => t.webview === e.target);
    const params = e.params;
    if (!tab || !params) return;
    if (document.body.classList.contains('page-fullscreen')) return; // the page covers the app
    let canGoBack = false;
    let canGoForward = false;
    try { canGoBack = tab.webview.canGoBack(); canGoForward = tab.webview.canGoForward(); } catch {}
    let inPip = false;
    let pipAllowed = false;
    if (params.mediaType === 'video') {
      try { ({ inPip, allowed: pipAllowed } = await window.workspace.pipState(tab.webview.getWebContentsId())); } catch {}
    }
    const items = PWContextMenu.pageMenu(params, { sideNote: noteBeside(), recent: notesUI.recent(6), canGoBack, canGoForward, inPip, pipAllowed });
    if (!items.length) return;
    // x, y are already in the window's coordinates (measured), not the page's.
    ctxMenu.show(items, params.x, params.y, (item) => {
      try { tab.webview.focus(); } catch {} // typing goes back to the page, as before the menu
      onMenuPick(item, tab, params);
    });
  }, true);

  // ---- site icons and sound on tabs (from the main process; renderer/tab-media.js) ----
  const tabByContents = (id) => tabs.list().find((t) => { try { return t.webview.getWebContentsId() === id; } catch { return false; } });
  window.workspace.onTabFavicon(({ webContentsId, dataUrl }) => {
    const t = tabByContents(webContentsId);
    if (t) tabs.setFavicon(t.id, dataUrl);
  });
  window.workspace.onTabAudio(({ webContentsId, audible }) => {
    const t = tabByContents(webContentsId);
    if (t) tabs.setAudible(t.id, audible);
  });

  // ---- tab groups (renderer/tab-groups.js): right-click a tab or a group's chip ----
  const G = PWTabGroups;
  const capital = (s) => s[0].toUpperCase() + s.slice(1);
  function showTabMenu(tab, x, y) {
    const others = tabs.groups().filter((g) => g.id !== tab.group);
    const list = tabs.list();
    const off = (on) => (on ? {} : { disabled: true });
    const items = [
      { label: 'Reload', action: 'reload' },
      { label: 'Duplicate', action: 'duplicate' },
      { label: tab.muted ? 'Unmute tab' : 'Mute tab', action: 'mute' },
      { separator: true },
      { label: 'Add to new group', action: 'new-group' },
    ];
    if (others.length) {
      items.push({ label: 'Add to group', items: others.map((g) => ({ label: g.name, action: 'to-group', groupId: g.id, color: G.colorHex(g.color) })) });
    }
    if (tab.group) items.push({ label: 'Remove from group', action: 'ungroup-tab' });
    items.push(
      { separator: true },
      { label: 'Close tab', action: 'close-tab' },
      { label: 'Close other tabs', action: 'close-others', ...off(list.length > 1) },
      { label: 'Close tabs to the right', action: 'close-right', ...off(list.indexOf(tab) < list.length - 1) },
    );
    ctxMenu.show(items, x, y, (item) => {
      if (item.action === 'reload') { try { if (tab.pending) tabs.activate(tab.id); else tab.webview.reload(); } catch {} }
      if (item.action === 'duplicate') tabs.duplicate(tab.id);
      if (item.action === 'mute') tabs.toggleMute(tab.id);
      if (item.action === 'new-group') { const g = tabs.createGroup([tab.id]); if (g) tabs.startRename(g.id); }
      if (item.action === 'to-group') tabs.addToGroup(tab.id, item.groupId);
      if (item.action === 'ungroup-tab') tabs.ungroupTab(tab.id);
      if (item.action === 'close-tab') tabs.close(tab.id);
      if (item.action === 'close-others') tabs.closeOthers(tab.id);
      if (item.action === 'close-right') tabs.closeRight(tab.id);
    });
  }
  // Saved groups: the 🗂 menu and linked groups (renderer/groups-ui.js).
  const savedGroups = PWGroupsUI.createSavedGroups({
    button: byId('groups-btn'),
    pop: byId('groups-pop'),
    tabs,
    store: window.workspace.groups,
    notify: showNotice,
    whenRestored: restored,
  });
  function showGroupMenu(group, x, y) {
    const items = [
      group.savedId ? { label: 'Saved ✓ · Stop saving', action: 'unsave' } : { label: 'Save group', action: 'save' },
      { separator: true },
      { label: 'Rename…', action: 'rename' },
      { label: 'Colour', items: G.GROUP_COLORS.map((c) => ({ label: capital(c.name) + (c.name === group.color ? ' ✓' : ''), action: 'color', value: c.name, color: c.hex })) },
      { label: group.collapsed ? 'Expand' : 'Collapse', action: 'toggle' },
      { separator: true },
      { label: 'Ungroup', action: 'ungroup' },
      { label: 'Close group', action: 'close-group' },
    ];
    ctxMenu.show(items, x, y, (item) => {
      if (item.action === 'save') savedGroups.saveGroup(group.id);
      if (item.action === 'unsave') savedGroups.stopSaving(group.id);
      if (item.action === 'rename') tabs.startRename(group.id);
      if (item.action === 'color') tabs.updateGroup(group.id, { color: item.value });
      if (item.action === 'toggle') tabs.updateGroup(group.id, { collapsed: !group.collapsed });
      if (item.action === 'ungroup') tabs.ungroup(group.id);
      if (item.action === 'close-group') tabs.closeGroup(group.id);
    });
  }

  // ---- address bar suggestions (renderer/suggest.js): open tabs, quick open, saved groups ----
  const suggestBox = byId('suggest');
  const SUGGEST_ICON = { tab: '⇥', bookmark: '⭐', group: '🗂', go: '🌐', search: '🔍' };
  let suggestions = [];
  let chosen = -1;
  function closeSuggest() {
    suggestBox.hidden = true;
    suggestBox.replaceChildren();
    suggestions = [];
    chosen = -1;
  }
  function paintSuggest() {
    suggestBox.replaceChildren(...suggestions.map((s, i) => {
      const row = document.createElement('div');
      row.className = 'sg-item' + (i === chosen ? ' on' : '');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === chosen));
      const icon = document.createElement('span');
      icon.className = 'sg-icon';
      icon.textContent = SUGGEST_ICON[s.kind] || '';
      const label = document.createElement('span');
      label.className = 'sg-label';
      label.textContent = s.label;
      const detail = document.createElement('small');
      detail.textContent = s.detail || '';
      row.append(icon, label, detail);
      // mousedown, so the address bar keeps focus until the pick is done
      row.addEventListener('mousedown', (e) => { e.preventDefault(); if (e.button === 0) runSuggestion(s); });
      return row;
    }));
    suggestBox.style.left = `${url.offsetLeft}px`;
    suggestBox.style.width = `${url.offsetWidth}px`;
    suggestBox.hidden = !suggestions.length;
  }
  function suggestSources() {
    const a = tabs.active();
    return {
      tabs: tabs.list().map((t) => ({ id: t.id, title: t.title, url: t.url })),
      bookmarks: bookmarks.list(),
      groups: savedGroups.list(),
      activeId: a && a.id,
      engine: engineId(),
    };
  }
  function runSuggestion(item) {
    closeSuggest();
    if (!item) return;
    if (item.kind === 'tab') { tabs.activate(item.tabId); focusPage(); return; }
    if (item.kind === 'group') { savedGroups.openSaved(item.groupId).then(focusPage); return; }
    navigateAndFocus(item.url);
  }
  // ↑ ↓ choose, Enter goes (to the chosen line, else to what's typed), Esc closes the
  // list first; the address bar's own Esc (restore the address) comes after.
  function suggestKey(e) {
    if (e.key === 'Enter') {
      const item = PWSuggest.pickOnEnter(suggestions, chosen, url.value, engineId());
      if (!item) return false;
      e.preventDefault();
      runSuggestion(item);
      return true;
    }
    if (suggestBox.hidden) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = suggestions.length;
      chosen = e.key === 'ArrowDown' ? (chosen + 1) % n : (chosen - 1 + n) % n;
      paintSuggest();
      return true;
    }
    if (e.key === 'Escape') { e.preventDefault(); closeSuggest(); return true; }
    return false;
  }
  url.addEventListener('input', () => {
    suggestions = PWSuggest.suggest(url.value, suggestSources());
    chosen = -1;
    paintSuggest();
  });
  url.addEventListener('blur', closeSuggest);

  // ---- camera and microphone per site (main.js askForMedia; lib/site-perms.js) ----
  const permBar = byId('perm-bar');
  const camBtn = byId('cam-btn');
  const camPop = byId('cam-pop');
  const permAsks = new Map(); // webContents id -> [{ id, host, kinds }]
  const wcIdOf = (t) => { try { return t ? t.webview.getWebContentsId() : null; } catch { return null; } };
  const kindsText = (kinds) => kinds.join(' and ');
  function paintPermBar() {
    const t = tabs.active();
    const ask = (permAsks.get(wcIdOf(t)) || [])[0];
    permBar.hidden = !ask;
    if (!ask) return;
    byId('perm-text').textContent = `${ask.host} wants to use your ${kindsText(ask.kinds)}.`;
    permBar.dataset.id = String(ask.id);
  }
  function dropAsk(id) {
    for (const [wcId, list] of permAsks) {
      const rest = list.filter((a) => a.id !== id);
      if (rest.length) permAsks.set(wcId, rest); else permAsks.delete(wcId);
    }
    paintPermBar();
  }
  window.workspace.perm.onAsk((ask) => {
    permAsks.set(ask.webContentsId, [...(permAsks.get(ask.webContentsId) || []), ask]);
    const asking = tabs.list().find((t) => wcIdOf(t) === ask.webContentsId);
    const showAsking = () => {
      const t = tabs.list().find((x) => wcIdOf(x) === ask.webContentsId);
      if (!t) return;
      if (!browserShown()) document.querySelector('.tab[data-panel="browser"]').click();
      tabs.activate(t.id);
    };
    if (asking && asking === tabs.active() && fullscreen.isOn()) {
      // The bar can't show over a fullscreen page: leave fullscreen so the question is seen.
      try { asking.webview.executeJavaScript('document.fullscreenElement && document.exitFullscreen()').catch(() => {}); } catch {}
      window.workspace.leaveFullscreen();
    }
    if (asking && (asking !== tabs.active() || !browserShown())) {
      showNotice(`${ask.host} (${asking === tabs.active() ? 'in the browser' : 'in another tab'}) wants to use your ${kindsText(ask.kinds)}.`, {
        action: { label: 'Show', onClick: showAsking },
      });
    }
    paintPermBar();
  });
  window.workspace.perm.onCancel(({ id }) => dropAsk(id));
  async function answerPerm(choice) {
    const id = Number(permBar.dataset.id);
    dropAsk(id);
    await window.workspace.perm.answer(id, choice);
    refreshCamBadge(true);
  }
  byId('perm-block').addEventListener('click', () => answerPerm('block'));
  byId('perm-once').addEventListener('click', () => answerPerm('once'));
  byId('perm-always').addEventListener('click', () => answerPerm('always'));
  window.workspace.onTabMedia(({ webContentsId, video, audio }) => {
    const t = tabs.list().find((x) => wcIdOf(x) === webContentsId);
    if (t) tabs.setMedia(t.id, { video, audio });
  });
  // 🎥 in the address bar: this site may use the camera/microphone (or is using them).
  let camState = null;
  let camKey = '';
  async function refreshCamBadge(force = false) {
    const t = tabs.active();
    if (!t) { camBtn.hidden = true; camKey = ''; return; }
    const key = `${t.id}|${t.url}|${t.media && t.media.video}|${t.media && t.media.audio}`;
    if (!force && key === camKey) return;
    camKey = key;
    try { camState = await window.workspace.perm.state(t.url); } catch { camState = null; }
    if (tabs.active() !== t) return;
    camBtn.hidden = !((camState && camState.always) || (t.media && (t.media.video || t.media.audio)));
  }
  function closeCamPop() { camPop.hidden = true; camBtn.setAttribute('aria-expanded', 'false'); }
  function renderCamPop() {
    const head = document.createElement('b');
    head.textContent = 'Camera and microphone';
    const parts = [head];
    const here = document.createElement('span');
    here.className = 'ab-sub';
    here.textContent = camState && camState.host
      ? (camState.always ? `Always allowed for ${camState.host}.` : `${camState.host} isn't allowed for good (it asks each time).`)
      : '';
    parts.push(here);
    if (camState && camState.always) {
      const block = document.createElement('button');
      block.textContent = 'Block from now on';
      block.addEventListener('click', async () => { await window.workspace.perm.revoke(camState.host); await refreshCamBadge(true); renderCamPop(); });
      parts.push(block);
    }
    const sites = (camState && camState.sites) || [];
    if (sites.length) {
      const title = document.createElement('span');
      title.className = 'ab-sub';
      title.textContent = 'Sites you allowed:';
      parts.push(title, ...sites.map((host) => {
        const row = document.createElement('div');
        row.className = 'cam-row';
        const name = document.createElement('span');
        name.textContent = host;
        const remove = document.createElement('button');
        remove.textContent = 'Remove';
        remove.addEventListener('click', async () => { await window.workspace.perm.revoke(host); await refreshCamBadge(true); renderCamPop(); });
        row.append(name, remove);
        return row;
      }));
    }
    camPop.replaceChildren(...parts);
  }
  camBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!camPop.hidden) { closeCamPop(); return; }
    await refreshCamBadge(true);
    renderCamPop();
    camPop.hidden = false;
    camBtn.setAttribute('aria-expanded', 'true');
  });
  camPop.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', closeCamPop);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCamPop(); });
  tabs.onChange(() => { paintPermBar(); refreshCamBadge(); });

  // ---- reading view (renderer/reader.js): the shown page's article as clean text ----
  const readerEl = byId('reader');
  const readerBtn = byId('reader-btn');
  const readerScroll = readerEl.querySelector('.reader-scroll');
  const READER_KEY = 'reader-prefs';
  let readerPrefs = { size: 18, theme: 'dark' };
  try { readerPrefs = { ...readerPrefs, ...JSON.parse(localStorage.getItem(READER_KEY) || '{}') }; } catch {}
  let readerTab = null;
  let readerUrl = null;
  function paintReaderPrefs() {
    readerPrefs.size = Math.min(28, Math.max(14, Number(readerPrefs.size) || 18));
    readerEl.style.setProperty('--reader-size', `${readerPrefs.size}px`);
    readerEl.dataset.theme = readerPrefs.theme === 'light' ? 'light' : 'dark';
    try { localStorage.setItem(READER_KEY, JSON.stringify(readerPrefs)); } catch {}
  }
  function closeReader() {
    if (readerEl.hidden) return;
    readerEl.hidden = true;
    readerTab = null;
    readerBtn.setAttribute('aria-pressed', 'false');
    byId('reader-body').replaceChildren();
  }
  async function openReader() {
    const t = tabs.active();
    if (!t) return;
    let html = null;
    // At most 5 MB leaves the page (checked there, before it's copied).
    try { html = await t.webview.executeJavaScript(`(() => { const h = document.documentElement.outerHTML; return h.length > ${PWReader.MAX_HTML} ? null : h; })()`); } catch {}
    const article = PWReader.extract(html, t.url, {
      Readability: window.Readability,
      isProbablyReaderable: window.isProbablyReaderable,
      DOMParser,
      sanitize: (h) => PWRichText.sanitizeHtml(h),
    });
    if (!article) { showNotice('No article found on this page.'); return; }
    if (tabs.active() !== t) return; // switched away while reading the page
    byId('reader-title').textContent = article.title || t.title;
    byId('reader-by').textContent = article.byline;
    byId('reader-body').innerHTML = article.html; // sanitized (PWRichText.sanitizeHtml)
    readerTab = t;
    readerUrl = t.url;
    paintReaderPrefs();
    readerEl.hidden = false;
    readerBtn.setAttribute('aria-pressed', 'true');
    readerScroll.scrollTop = 0;
    readerScroll.focus();
  }
  readerBtn.addEventListener('click', () => (readerEl.hidden ? openReader() : closeReader()));
  byId('reader-close').addEventListener('click', closeReader);
  byId('reader-smaller').addEventListener('click', () => { readerPrefs.size -= 2; paintReaderPrefs(); });
  byId('reader-bigger').addEventListener('click', () => { readerPrefs.size += 2; paintReaderPrefs(); });
  byId('reader-theme').addEventListener('click', () => { readerPrefs.theme = readerPrefs.theme === 'light' ? 'dark' : 'light'; paintReaderPrefs(); });
  byId('reader-note').addEventListener('click', async () => {
    const text = String(window.getSelection());
    if (!text.trim() || !readerTab) { showNotice('Select some text in the article first.'); return; }
    const html = PWClip.clipHtml({ text, title: readerTab.title, url: readerTab.url });
    const shown = noteBeside();
    const note = await notesUI.append(shown ? shown.id : null, html);
    if (!note.ok) { showNotice(`Could not add the text to a note: ${note.error || 'unknown error'}.`, { sticky: true }); return; }
    showNotice(`Added to "${note.title}".`, shown && shown.id === note.id ? {} : {
      action: { label: 'Show', onClick: () => showNoteBeside(note.id) },
    });
  });
  readerEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeReader(); } });
  // Another tab, or the page went elsewhere (an #anchor change doesn't count): reading view closes.
  const noHash = (u) => String(u || '').split('#')[0];
  tabs.onChange((t) => { if (readerTab && (t !== readerTab || noHash(t.url) !== noHash(readerUrl))) closeReader(); });

  // ---- automatic encrypted backup (renderer/backup-ui.js; main.js runBackup) ----
  const backupDialog = PWBackupUI.createBackupDialog({
    els: {
      dialog: byId('backup-dialog'), status: byId('bk-status'), folder: byId('bk-folder'), choose: byId('bk-choose'),
      pass: byId('bk-pass'), confirm: byId('bk-confirm'), error: byId('bk-error'), off: byId('bk-off'), now: byId('bk-now'),
      cancel: byId('bk-cancel'), save: byId('bk-save'),
    },
    api: window.workspace.backup,
    notify: (text) => showNotice(text),
  });
  byId('notes-backup').addEventListener('click', () => backupDialog.open());

  // ---- tab preview on hover (renderer/tab-peek.js) ----
  // A tab not on screen can't be captured, so each tab's picture is taken while it is:
  // 1 s after it's shown or finished loading, and when the mouse comes onto the tab bar
  // (just before another tab is picked). Kept here in memory only.
  const stripEl = byId('browser-tabs');
  const peekEl = byId('tab-peek');
  // Only while the page is really on screen (not the Notes screen, a minimized or hidden
  // window), one capture at a time, and at most every 5 s per tab unless the mouse just
  // came onto the tab bar.
  const thumbs = new Map(); // tab -> { pic: data: URL, url: the address it shows, at }
  let thumbTimer = null;
  let thumbBusy = false;
  async function takeThumb({ now = false } = {}) {
    const t = tabs.active();
    if (thumbBusy || !browserShown() || document.hidden) return;
    if (!t || isBlank(t.url) || t.loading || t.crashed || t.pending) return;
    const had = thumbs.get(t);
    if (!now && had && had.url === t.url && Date.now() - had.at < 5000) return;
    let id;
    try { id = t.webview.getWebContentsId(); } catch { return; }
    const url = t.url;
    let pic = null;
    thumbBusy = true;
    try { pic = await window.workspace.thumb(id); } catch {} finally { thumbBusy = false; }
    if (pic && tabs.list().includes(t) && t.url === url) thumbs.set(t, { pic, url, at: Date.now() });
  }
  tabs.onChange(() => { clearTimeout(thumbTimer); thumbTimer = setTimeout(takeThumb, 1000); });
  tabs.onListChange(() => { for (const t of thumbs.keys()) if (!tabs.list().includes(t)) thumbs.delete(t); });

  let peekTab = null;
  let peekTimer = null;
  let peekQuiet = null; // a tab clicked or dragged: no card until the mouse leaves it
  function hidePeek() { clearTimeout(peekTimer); peekTimer = null; peekEl.hidden = true; peekTab = null; }
  function showPeek(t) {
    if (!tabs.list().includes(t)) return;
    // Never over an open menu, list or dialog.
    if (document.querySelector('.ab-pop:not([hidden]), .engine-pop:not([hidden]), .corner-pop:not([hidden]), #ctx-menu:not([hidden]), #suggest:not([hidden]), dialog[open]')) return;
    // A picture of the page the tab showed then, not of where it has gone since.
    const shot = thumbs.get(t);
    const card = PWTabPeek.peekCard(t, { active: t === tabs.active(), thumb: shot && shot.url === t.url ? shot.pic : null });
    byId('peek-title').textContent = card.title;
    byId('peek-address').textContent = card.address;
    byId('peek-address').hidden = !card.address;
    byId('peek-note').textContent = card.note;
    byId('peek-note').hidden = !card.note;
    const img = byId('peek-img');
    img.hidden = !card.image;
    if (card.image) img.src = card.image; else img.removeAttribute('src');
    peekEl.hidden = false;
    const pos = PWTabPeek.peekPosition(t.el.getBoundingClientRect(), peekEl.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight });
    peekEl.style.left = `${pos.left}px`;
    peekEl.style.top = `${pos.top}px`;
    peekTab = t;
  }
  stripEl.addEventListener('mouseenter', () => takeThumb({ now: true }));
  stripEl.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest('.btab');
    const t = el && tabs.list().find((x) => x.el === el);
    if (!t) { hidePeek(); return; }
    if (t === peekTab || t === peekQuiet) return;
    peekQuiet = null;
    clearTimeout(peekTimer);
    // Once a card is up, moving to the next tab shows its card at once.
    if (!peekEl.hidden) { showPeek(t); return; }
    peekTimer = setTimeout(() => showPeek(t), PWTabPeek.HOVER_MS);
  });
  stripEl.addEventListener('mouseleave', () => { peekQuiet = null; hidePeek(); });
  for (const type of ['mousedown', 'contextmenu', 'dragstart', 'wheel']) {
    stripEl.addEventListener(type, (e) => {
      const el = e.target.closest && e.target.closest('.btab');
      peekQuiet = el ? tabs.list().find((x) => x.el === el) || null : null;
      hidePeek();
    }, true);
  }
  window.addEventListener('blur', hidePeek);
  tabs.onListChange(() => { if (peekTab && !tabs.list().includes(peekTab)) hidePeek(); });

  // ---- page snapshot into a note (renderer/snapshot.js) ----
  const snapEl = byId('snap');
  const snapRect = byId('snap-rect');
  let snapStart = null;
  let snapTab = null;
  // refocus: typing goes back to the page (not after switching tabs).
  function endSnapshot(refocus) {
    const wasShown = !snapEl.hidden;
    snapEl.hidden = true; snapRect.hidden = true; snapStart = null;
    if (refocus && wasShown) focusPage();
  }
  const snapNotice = (code) => showNotice(`No snapshot: ${PWSnapshot.snapshotError(code)}.`);
  function startSnapshot() {
    const t = tabs.active();
    if (!t || isBlank(t.url)) { showNotice('Open a page first, then take a snapshot of it.'); return; }
    if (document.body.classList.contains('page-fullscreen')) { snapNotice('fullscreen'); return; }
    if (t.crashed) { snapNotice('crashed'); return; }
    if (readerTab) { snapNotice('reader'); return; } // the overlay would show the article, not the page
    if (t.webview.isLoadingMainFrame()) { snapNotice('loading'); return; }
    snapTab = t;
    snapStart = null;
    snapRect.hidden = true;
    snapEl.hidden = false;
    // From a key pressed inside the page, the page keeps focus for this turn.
    snapEl.focus();
    setTimeout(() => { if (!snapEl.hidden) snapEl.focus(); }, 0);
  }
  const snapPoint = (e) => { const r = snapEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  snapEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return; // only the main button
    snapStart = snapPoint(e);
    snapEl.setPointerCapture(e.pointerId);
  });
  snapEl.addEventListener('pointermove', (e) => {
    if (!snapStart) return;
    const p = snapPoint(e);
    Object.assign(snapRect.style, {
      left: `${Math.min(snapStart.x, p.x)}px`, top: `${Math.min(snapStart.y, p.y)}px`,
      width: `${Math.abs(p.x - snapStart.x)}px`, height: `${Math.abs(p.y - snapStart.y)}px`,
    });
    snapRect.hidden = false;
  });
  snapEl.addEventListener('pointerup', async (e) => {
    if (!snapStart) return;
    const r = snapEl.getBoundingClientRect();
    const rect = PWSnapshot.dragRect(snapStart, snapPoint(e), { width: r.width, height: r.height });
    const tab = snapTab;
    endSnapshot(true);
    if (!tab || !tabs.list().includes(tab)) return;
    let res = null;
    try { res = await window.workspace.snapshot(tab.webview.getWebContentsId(), rect); } catch {}
    if (!res || !res.data) { snapNotice(res && res.error); return; }
    // Kept at its size on screen (a 150 % display captures 1.5x the pixels).
    const img = await PWRichEditor.noteImage(PWRichEditor.dataUrlToBlob(res.data), { maxWidth: rect ? rect.width : r.width });
    if (img.error) { showNotice(`No snapshot: ${img.error}.`); return; }
    const shown = noteBeside();
    const note = await notesUI.append(shown ? shown.id : null, `<p>${img.html}</p>${PWClip.sourceHtml({ title: tab.title, url: tab.url })}`);
    if (!note.ok) { showNotice(`Could not add the snapshot to a note: ${note.error || 'unknown error'}.`, { sticky: true }); return; }
    showNotice(`Snapshot added to "${note.title}".`, shown && shown.id === note.id ? {} : {
      action: { label: 'Show', onClick: () => showNoteBeside(note.id) },
    });
  });
  // Esc cancels wherever the focus went (a click on the toolbar moves it).
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !snapEl.hidden) { e.preventDefault(); e.stopPropagation(); endSnapshot(true); }
  }, true);
  byId('snap-btn').addEventListener('click', startSnapshot);
  tabs.onChange((t) => { if (!snapEl.hidden && t !== snapTab) endSnapshot(false); });

  // ---- new tab page (renderer/newtab.js): over a blank tab, from what's in the app ----
  const newTabEl = byId('newtab');
  function newTabButton(cls, children, onClick) {
    const b = document.createElement('button');
    b.className = cls;
    b.append(...children);
    b.addEventListener('click', onClick);
    return b;
  }
  const textEl = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  function renderNewTab() {
    const s = PWNewTab.sections({ bookmarks: bookmarks.list(), groups: savedGroups.list(), closed: tabs.closedList() });
    byId('nt-tiles').replaceChildren(...s.tiles.map((tile) => newTabButton('nt-tile', [
      textEl('span', (tile.title || '?').trim().charAt(0).toUpperCase(), 'nt-letter'), textEl('span', tile.title),
    ], () => navigateAndFocus(tile.url))));
    byId('nt-groups').replaceChildren(...s.groups.map((g) => {
      const dot = textEl('span', '', 'nt-dot');
      dot.style.background = G.colorHex(g.color);
      return newTabButton('nt-item', [dot, textEl('span', g.name), textEl('small', `${g.count} tab${g.count === 1 ? '' : 's'}`)],
        () => savedGroups.openSaved(g.id));
    }));
    byId('nt-closed').replaceChildren(...s.closed.map((c) => {
      const parts = [textEl('span', c.label), textEl('small', c.when)];
      if (c.color) { const dot = textEl('span', '', 'nt-dot'); dot.style.background = G.colorHex(c.color); parts.unshift(dot); }
      return newTabButton('nt-item', parts, () => { tabs.reopenClosed(c.id); focusPage(); });
    }));
    byId('nt-groups-sec').hidden = !s.groups.length;
    byId('nt-closed-sec').hidden = !s.closed.length;
    byId('nt-hint').hidden = !!(s.tiles.length || s.groups.length || s.closed.length);
  }
  // Shown while the shown tab is blank (a new tab), until it starts loading a page; drawn
  // again whenever what it lists may have changed (tabs closed, quick-open links, groups).
  function paintNewTab() {
    const t = tabs.active();
    const show = !!t && isBlank(t.url) && !t.loading && !t.crashed;
    if (show) renderNewTab();
    newTabEl.hidden = !show;
  }
  tabs.onChange(paintNewTab);
  tabs.onListChange(paintNewTab);
  savedGroups.ready.then(paintNewTab, () => {});
  new MutationObserver(paintNewTab).observe(byId('bookmarks'), { childList: true, subtree: true });

  // ---- recently closed tabs and groups (memory only; renderer/tabs.js closedList) ----
  const closedBtn = byId('closed-btn');
  const closedPop = byId('closed-pop');
  const ago = (t) => {
    const min = Math.floor((Date.now() - t) / 60000);
    if (min < 1) return 'just now';
    return min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ago`;
  };
  function closeClosedPop() { closedPop.hidden = true; closedBtn.setAttribute('aria-expanded', 'false'); }
  function renderClosed() {
    const head = document.createElement('b');
    head.textContent = 'Recently closed';
    const rows = tabs.closedList().map((entry) => {
      const row = document.createElement('button');
      row.className = 'cl-row';
      const dot = document.createElement('span');
      dot.className = 'cl-dot';
      if (entry.kind === 'group') dot.style.background = G.colorHex(entry.color);
      const label = document.createElement('span');
      label.className = 'cl-label';
      const n = entry.tabs ? entry.tabs.length : 0;
      label.textContent = entry.kind === 'group'
        ? `${entry.name} (${n} tab${n === 1 ? '' : 's'})`
        : entry.title || entry.url.replace(/^https?:\/\//i, '');
      const when = document.createElement('small');
      when.textContent = ago(entry.closedAt);
      row.append(dot, label, when);
      row.addEventListener('click', () => { closeClosedPop(); tabs.reopenClosed(entry.id); focusPage(); });
      return row;
    });
    const empty = document.createElement('span');
    empty.className = 'ab-sub';
    empty.textContent = 'Nothing closed yet. Tabs and groups you close show up here until the app closes.';
    closedPop.replaceChildren(head, ...(rows.length ? rows : [empty]));
  }
  closedBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!closedPop.hidden) { closeClosedPop(); return; }
    renderClosed();
    closedPop.hidden = false;
    closedBtn.setAttribute('aria-expanded', 'true');
  });
  closedPop.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', closeClosedPop);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeClosedPop(); });

  // Ctrl+Shift+N: from the Notes screen it goes to the browser with the note beside it.
  function toggleSideNotes() {
    if (!browserShown()) {
      if (!sideNotes.isOpen()) sideNotes.toggle();
      document.querySelector('.tab[data-panel="browser"]').click();
      notesUI.focus();
      return;
    }
    sideNotes.toggle();
  }

  // ---- quick note from any app (main.js openQuickNote; renderer/quicknote.js) ----
  // The quick note box shows a failure itself and keeps the text.
  window.workspace.onQuickNote(async ({ text }) => {
    const r = await notesUI.appendQuick(text);
    if (r.ok) showNotice('Quick note saved to "Quick notes".', { action: { label: 'Show', onClick: () => showNoteBeside(r.id) } });
    return r;
  });

  // ---- updates (lib/updater.js): a downloaded version installs on quit, or now ----
  // Installing on its own while nobody uses the workspace (main.js maybeAutoInstall):
  // the last note edit and the open tabs are saved first.
  window.workspace.onUpdateAutoInstall(async () => {
    await restored; // never save a half-restored tab list over the saved one
    await notesUI.flush();
    saveSessionNow();
  });
  window.workspace.onUpdateReady(({ version }) => {
    showNotice(`Version ${version} is ready. It installs by itself when you're away from the PC, or when you close the app.`, {
      sticky: true,
      action: {
        label: 'Restart now',
        onClick: async () => {
          // Save the last note edit and the open tabs before the installer closes the app.
          await notesUI.flush();
          saveSessionNow();
          const started = await window.workspace.installUpdate();
          if (!started) showNotice('Could not start the update. It will install when you close the app.');
        },
      },
    });
  });
})();
