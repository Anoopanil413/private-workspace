// Right-click menus drawn by the host page (HTML), so they stay inside the protected
// window: a native Windows menu is a separate window that screen capture could see.
// Item = { label, action?, noteId?, url?, word?, items?: Item[], separator?: true, disabled?: true, color? }
// UMD: window.PWContextMenu / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWContextMenu = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const RECENT = 5;
  const TITLE_MAX = 40;
  const short = (s) => (s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX)}…` : s);

  // "Add … to <note beside the page>" and "Add … to note ▸ recent notes / ＋ New note".
  function noteTargets({ sideNote, recent }, action, what) {
    const items = [];
    if (sideNote) items.push({ label: `Add ${what}to "${short(sideNote.title)}"`, action, noteId: sideNote.id });
    const others = (recent || []).filter((n) => !sideNote || n.id !== sideNote.id).slice(0, RECENT);
    items.push({
      label: `Add ${what}to note`,
      items: [
        ...others.map((n) => ({ label: short(n.title), action, noteId: n.id })),
        ...(others.length ? [{ separator: true }] : []),
        { label: '＋ New note', action, noteId: null },
      ],
    });
    return items;
  }

  // The menu for selected page text. sideNote: the note open beside the page, if any.
  function selectionMenu({ selectionText, sideNote, recent }) {
    if (!String(selectionText || '').trim()) return [];
    return [{ label: 'Copy', action: 'copy' }, { separator: true }, ...noteTargets({ sideNote, recent }, 'add', '')];
  }

  const isWeb = (u) => /^https?:\/\//i.test(String(u || ''));
  const off = (on) => (on ? {} : { disabled: true });

  // The menu for any right-click on a page, from Electron's ContextMenuParams:
  // spelling fixes, a link, an image, a text box, selected text, or the page itself.
  // ctx = { sideNote, recent, canGoBack, canGoForward }.
  function pageMenu(p, ctx) {
    const groups = [];
    const f = p.editFlags || {};
    if (p.isEditable && p.misspelledWord) {
      const words = (p.dictionarySuggestions || []).slice(0, 5);
      groups.push(words.length
        ? words.map((w) => ({ label: w, action: 'spell', word: w }))
        : [{ label: 'No spelling suggestions', disabled: true }]);
    }
    if (p.linkURL) {
      groups.push([
        ...(isWeb(p.linkURL) ? [{ label: 'Open link in new tab', action: 'open-link', url: p.linkURL }] : []),
        { label: 'Copy link address', action: 'copy-link', url: p.linkURL },
      ]);
    }
    if (p.mediaType === 'video') {
      groups.push([
        // Only while the floating window can be protected from capture (native-guard).
        ...(ctx.pipAllowed || ctx.inPip ? [{ label: ctx.inPip ? 'Leave picture in picture' : 'Picture in picture', action: 'pip' }] : []),
        ...(isWeb(p.srcURL) ? [{ label: 'Copy video address', action: 'copy-link', url: p.srcURL }] : []),
      ]);
    }
    if (p.mediaType === 'image' && p.srcURL) {
      const web = isWeb(p.srcURL);
      groups.push([
        ...(web ? [{ label: 'Open image in new tab', action: 'open-image', url: p.srcURL }] : []),
        { label: 'Copy image', action: 'copy-image' },
        ...(web ? [{ label: 'Copy image address', action: 'copy-image-url', url: p.srcURL },
          { label: 'Save image', action: 'save-image', url: p.srcURL }] : []),
      ]);
      // (Only images the app can fetch again: web addresses and data: images.)
      if (web || /^data:image\//i.test(p.srcURL)) groups.push(noteTargets(ctx, 'add-image', 'image '));
    }
    const selection = selectionMenu({ selectionText: p.selectionText, sideNote: ctx.sideNote, recent: ctx.recent });
    if (p.isEditable) {
      groups.push([{ label: 'Undo', action: 'undo', ...off(f.canUndo) }, { label: 'Redo', action: 'redo', ...off(f.canRedo) }]);
      groups.push([
        { label: 'Cut', action: 'cut', ...off(f.canCut) },
        { label: 'Copy', action: 'copy', ...off(f.canCopy) },
        { label: 'Paste', action: 'paste', ...off(f.canPaste) },
        { label: 'Paste as plain text', action: 'paste-plain', ...off(f.canPaste) },
      ]);
      groups.push([{ label: 'Select all', action: 'select-all', ...off(f.canSelectAll) }]);
      // (Never from a password field: its text doesn't go into notes.)
      if (selection.length && p.formControlType !== 'input-password') groups.push(selection.filter((i) => i.action !== 'copy' && !i.separator));
    } else if (selection.length) {
      groups.push(selection.filter((i) => !i.separator));
    }
    if (!groups.length) {
      groups.push([
        { label: 'Back', action: 'back', ...off(ctx.canGoBack) },
        { label: 'Forward', action: 'forward', ...off(ctx.canGoForward) },
        { label: 'Reload', action: 'reload' },
      ]);
    }
    const items = [];
    for (const g of groups.filter((x) => x.length)) {
      if (items.length) items.push({ separator: true });
      items.push(...g);
    }
    return items;
  }

  function createMenu(root) {
    const doc = root.ownerDocument;
    const win = doc.defaultView;
    let onPick = null;

    function hide() {
      if (root.hidden) return;
      root.hidden = true;
      root.replaceChildren();
      onPick = null;
    }

    function pick(item) {
      const fn = onPick;
      hide();
      if (fn) fn(item);
    }

    // Buttons the keyboard can reach: shown and not greyed out.
    const visibleButtons = () => [...root.querySelectorAll('button')]
      .filter((b) => !b.closest('.ctx-sub[hidden]') && b.getAttribute('aria-disabled') !== 'true');

    function openSub(wrap, focusFirst) {
      for (const s of root.querySelectorAll('.ctx-sub')) if (!wrap.contains(s)) s.hidden = true;
      const sub = wrap.querySelector('.ctx-sub');
      sub.hidden = false;
      sub.classList.remove('flip');
      const r = sub.getBoundingClientRect();
      if (r.right > (win.innerWidth || Infinity)) sub.classList.add('flip');
      if (focusFirst) sub.querySelector('button').focus();
    }

    function closeSub(wrap) {
      const sub = wrap.querySelector('.ctx-sub');
      if (sub) sub.hidden = true;
    }

    function render(items, into) {
      for (const item of items) {
        if (item.separator) { const hr = doc.createElement('div'); hr.className = 'ctx-sep'; into.append(hr); continue; }
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'menuitem');
        btn.textContent = item.label;
        if (item.disabled) btn.setAttribute('aria-disabled', 'true');
        if (item.color) { // a colour swatch before the label (tab group colours)
          const dot = doc.createElement('span');
          dot.className = 'ctx-dot';
          dot.style.background = item.color;
          btn.prepend(dot);
        }
        if (item.items) {
          const wrap = doc.createElement('div');
          wrap.className = 'ctx-wrap';
          btn.setAttribute('aria-haspopup', 'true');
          const arrow = doc.createElement('span');
          arrow.className = 'ctx-arrow';
          arrow.textContent = ' ▸';
          btn.append(arrow);
          const sub = doc.createElement('div');
          sub.className = 'ctx-sub';
          sub.setAttribute('role', 'menu');
          sub.hidden = true;
          render(item.items, sub);
          wrap.append(btn, sub);
          wrap.addEventListener('mouseenter', () => openSub(wrap, false));
          wrap.addEventListener('mouseleave', () => closeSub(wrap));
          btn.addEventListener('click', () => openSub(wrap, true));
          btn._open = () => openSub(wrap, true);
          into.append(wrap);
        } else {
          btn.addEventListener('click', () => { if (!item.disabled) pick(item); });
          btn._pick = () => { if (!item.disabled) pick(item); };
          btn.addEventListener('mouseenter', () => btn.focus());
          into.append(btn);
        }
      }
    }

    root.addEventListener('keydown', (e) => {
      const btn = e.target.closest && e.target.closest('button');
      if (e.key === 'Escape') { e.preventDefault(); hide(); return; }
      if (!btn) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (btn._pick) btn._pick(); else if (btn._open) btn._open(); return; }
      if (e.key === 'ArrowRight' && btn._open) { e.preventDefault(); btn._open(); return; }
      if (e.key === 'ArrowLeft') {
        const sub = btn.closest('.ctx-sub');
        if (sub) { e.preventDefault(); sub.hidden = true; sub.parentElement.querySelector('button').focus(); }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        // Move within the list the focused item is in.
        const list = btn.closest('.ctx-sub') || root;
        const own = visibleButtons().filter((b) => (b.closest('.ctx-sub') || root) === list);
        const i = own.indexOf(btn);
        own[(i + (e.key === 'ArrowDown' ? 1 : -1) + own.length) % own.length].focus();
      }
    });
    // Focus leaving the menu (a click on the page, another app) closes it.
    root.addEventListener('focusout', (e) => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) setTimeout(() => { if (!root.contains(doc.activeElement)) hide(); }, 0); });

    function show(items, x, y, pickFn) {
      root.replaceChildren();
      onPick = pickFn;
      render(items, root);
      root.hidden = false;
      // Keep it on screen.
      const w = root.offsetWidth || 0;
      const h = root.offsetHeight || 0;
      const maxX = (win.innerWidth || Infinity) - w - 4;
      const maxY = (win.innerHeight || Infinity) - h - 4;
      root.style.left = `${Math.max(4, Math.min(x, maxX))}px`;
      root.style.top = `${Math.max(4, Math.min(y, maxY))}px`;
      const first = root.querySelector('button:not([aria-disabled="true"])') || root.querySelector('button');
      if (first) first.focus();
    }

    return { show, hide, isOpen: () => !root.hidden };
  }

  return { selectionMenu, pageMenu, createMenu };
});
