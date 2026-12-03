// Panic key: hide every window of the app at once (hidden windows leave the taskbar
// and Alt+Tab too), and bring back exactly those windows on the next press.
// onHide / onShow: for what isn't one of the app's windows (a video's picture-in-picture).
function createPanic(getWindows, { onHide = () => {}, onShow = () => {} } = {}) {
  let hidden = false;
  const hiddenByUs = new Set();
  const alive = (win) => win && !win.isDestroyed();

  function hide(win) {
    hiddenByUs.add(win);
    win.hide();
  }

  function toggle() {
    if (!hidden) {
      hidden = true;
      for (const win of getWindows()) if (alive(win) && win.isVisible()) hide(win);
      onHide();
    } else if (getWindows().some((win) => alive(win) && win.isVisible())) {
      // A window opened on purpose while hidden (the quick note): this press hides it
      // too, and everything else stays hidden. The next press brings all of it back.
      for (const win of getWindows()) if (alive(win) && win.isVisible()) hide(win);
    } else {
      hidden = false;
      let last = null;
      for (const win of hiddenByUs) {
        if (!alive(win)) continue;
        win.show();
        last = win;
      }
      hiddenByUs.clear();
      onShow();
      if (last) last.focus();
    }
    return hidden;
  }

  // A window created while hidden (e.g. a page's pop-up) is hidden too. Pop-ups show
  // themselves right after creation, so undo that first show as well.
  function adopt(win) {
    if (!hidden || !alive(win)) return;
    hide(win);
    win.once('show', () => { if (hidden && alive(win)) win.hide(); });
  }

  // Hide only, never show (the mouse corner): like the panic key while shown; while
  // hidden, it hides only a window shown since (the quick note). Kept apart from toggle,
  // so nothing here can ever bring a window back.
  function hideAll() {
    const wasHidden = hidden;
    hidden = true;
    for (const win of getWindows()) if (alive(win) && win.isVisible()) hide(win);
    if (!wasHidden) onHide();
    return hidden;
  }

  // The app started hidden (Windows started it at login): as if the panic key had hidden
  // this window, so the panic key or opening the app again shows it.
  function startHidden(win) {
    hidden = true;
    if (alive(win)) hiddenByUs.add(win);
    onHide(); // native windows a page opens (alert, picture-in-picture) are held hidden too
  }

  // Bring everything back if it is hidden (e.g. the user launched the app again).
  function reveal() {
    if (hidden) toggle();
  }

  return { toggle, hide: hideAll, startHidden, adopt, reveal, isHidden: () => hidden };
}

module.exports = { createPanic };
