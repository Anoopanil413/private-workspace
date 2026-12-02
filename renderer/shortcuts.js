// Browser keyboard shortcuts: key press -> action name. Shared by the main process
// (keys pressed inside a web page) and the host page. UMD: window.PWShortcuts.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWShortcuts = api;
})(typeof self !== 'undefined' ? self : this, function () {
  // Ctrl + key. Entries with `shift` need Shift exactly as given; others ignore Shift
  // only where noted ('+' needs Shift on most layouts).
  const CTRL = [
    { key: 't', shift: false, action: 'new-tab' },
    { key: 't', shift: true, action: 'reopen-tab' },
    { key: 'w', shift: false, action: 'close-tab' },
    { key: 'F4', shift: false, action: 'close-tab' },
    { key: 'Tab', shift: false, action: 'next-tab' },
    { key: 'Tab', shift: true, action: 'prev-tab' },
    { key: 'PageDown', shift: false, action: 'next-tab' },
    { key: 'PageUp', shift: false, action: 'prev-tab' },
    { key: 'l', shift: false, action: 'focus-url' },
    { key: 'r', shift: false, action: 'reload' },
    { key: 'r', shift: true, action: 'hard-reload' },
    { key: 'F5', shift: false, action: 'hard-reload' },
    { key: 'f', shift: false, action: 'find' },
    { key: 'g', shift: false, action: 'find-next' },
    { key: 'g', shift: true, action: 'find-prev' },
    { key: '=', shift: false, action: 'zoom-in' },
    { key: '+', action: 'zoom-in' },
    { key: '-', shift: false, action: 'zoom-out' },
    { key: '0', shift: false, action: 'zoom-reset' },
    { key: 'd', shift: false, action: 'bookmark' },
    { key: 'n', shift: true, action: 'toggle-notes' },
    { key: 's', shift: true, action: 'snapshot' },
  ];
  const ALT = { d: 'focus-url', ArrowLeft: 'back', ArrowRight: 'forward' };
  const PLAIN = { F6: 'focus-url', F5: 'reload', F3: 'find-next' };
  const SHIFT = { F5: 'hard-reload', F3: 'find-prev' };

  function matchShortcut(input) {
    if (!input || (input.type && input.type !== 'keyDown')) return null;
    const { control, shift, alt, meta } = input;
    if (meta) return null;
    // Letters compare case-insensitively (Caps Lock); named keys as they are.
    const key = input.key && input.key.length === 1 ? input.key.toLowerCase() : input.key;

    if (control) {
      if (alt) return null; // Ctrl+Alt is AltGr: typing a character, not a shortcut
      if (/^[1-8]$/.test(key) && !shift) return `tab-${key}`;
      if (key === '9' && !shift) return 'last-tab';
      const hit = CTRL.find((s) => s.key === key && (s.shift === undefined || s.shift === shift));
      return hit ? hit.action : null;
    }
    if (alt) return !shift ? ALT[key] || null : null;
    if (shift) return SHIFT[key] || null;
    return PLAIN[key] || null;
  }

  // Chrome's zoom levels. Small float error (1.0999…) counts as being on a level.
  const ZOOM_LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
  function nextZoom(current, direction) {
    const eps = 0.001;
    if (direction > 0) return ZOOM_LEVELS.find((z) => z > current + eps) ?? ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
    return [...ZOOM_LEVELS].reverse().find((z) => z < current - eps) ?? ZOOM_LEVELS[0];
  }

  const fromKeyboardEvent = (e) => ({
    type: 'keyDown', key: e.key, control: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey,
  });

  // Esc stops a page that is still loading (as in Chrome); once loaded, the page gets
  // its Esc (dialogs, video players).
  function shouldStopOnEsc(input, isLoading) {
    if (!input || (input.type && input.type !== 'keyDown')) return false;
    if (input.key !== 'Escape' || input.control || input.shift || input.alt || input.meta) return false;
    return !!isLoading;
  }

  // Ctrl + mouse wheel over a page (measured in the page: webview-preload.js), by the
  // DOM's deltaY: up (negative) zooms in, down zooms out.
  const zoomActionForWheel = (deltaY) => {
    const d = Number(deltaY);
    if (!Number.isFinite(d) || d === 0) return null;
    return d < 0 ? 'zoom-in' : 'zoom-out';
  };

  // Esc pressed in the app (not in a page): it stops the shown page while it loads, but
  // not when it's closing a pop-over or menu, while typing, or on the Notes screen.
  const hostEscStops = ({ browserShown, overlayOpen, typing, loadingMainFrame }) =>
    !!(browserShown && !overlayOpen && !typing && loadingMainFrame);

  // Ctrl + mouse wheel: one zoom step per wheel notch (100 units of scrolling), as in
  // Chrome. A precision touchpad sends many small amounts; they add up to a step.
  // Electron reports a notch's zoom request twice; the second finds nothing left.
  function createZoomAccumulator(stepSize = 100) {
    let total = 0;
    return {
      add(delta) { total = Math.min(total + Math.abs(Number(delta) || 0), stepSize); },
      take() {
        if (total < stepSize) return false;
        total = 0; // what's left of a notch never adds up to an extra step
        return true;
      },
    };
  }

  return { matchShortcut, shouldStopOnEsc, zoomActionForWheel, hostEscStops, createZoomAccumulator, fromKeyboardEvent, nextZoom };
});
