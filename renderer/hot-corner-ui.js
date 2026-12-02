// "Hide corner" in the status bar: pick a screen corner (or off). Throwing the mouse there
// hides everything like the panic key (main.js watchCorner, lib/hot-corner.js).
// UMD: window.PWHotCornerUI / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWHotCornerUI = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const CHOICES = [null, 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
  const ARROWS = { 'top-left': '↖', 'top-right': '↗', 'bottom-left': '↙', 'bottom-right': '↘' };

  // What Windows already has in each corner, so a corner that's clicked a lot isn't picked by surprise.
  const WINDOWS_USE = {
    'top-left': 'window menu of full-size windows',
    'top-right': 'close button of full-size windows',
    'bottom-left': 'Start button (Windows 10)',
    'bottom-right': 'Show desktop',
  };

  const cornerLabel = (corner) => (corner ? `${ARROWS[corner]} ${corner.replace('-', ' ')}` : 'off');
  const noStop = (s) => String(s || 'unknown error').replace(/[.\s]+$/, '');

  // api: window.workspace.corner ({ get, set }). notify(text): a notice.
  // Returns a promise that settles once the saved corner is shown.
  function createCornerSetting({ button, pop, api, notify }) {
    const doc = button.ownerDocument;
    let corner = null;

    function paint() {
      button.textContent = `◰ Hide corner: ${cornerLabel(corner)}`;
      button.setAttribute('aria-pressed', String(!!corner));
      button.title = corner
        ? `Move the mouse into the ${corner.replace('-', ' ')} corner of the screen to hide everything (Ctrl+Shift+H brings it back).`
        : 'Hide everything by moving the mouse into a screen corner. Off; click to choose a corner.';
    }
    function close({ refocus = false } = {}) {
      if (pop.hidden) return;
      pop.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (refocus) button.focus();
    }

    async function choose(next) {
      close();
      let r;
      try { r = await api.set(next); } catch (err) { r = { ok: false, error: err && err.message }; }
      if (!r || !r.ok) { notify(`Hide corner not changed: ${noStop(r && r.error)}.`); return; }
      corner = r.corner === undefined ? next : r.corner;
      paint();
      notify(corner
        ? `Hide corner on: rest the mouse in the ${corner.replace('-', ' ')} corner to hide everything. Ctrl+Shift+H brings it back.`
        : 'Hide corner off.');
    }

    function render() {
      const head = doc.createElement('b');
      head.textContent = 'Hide everything when the mouse goes into';
      const items = CHOICES.map((c) => {
        const b = doc.createElement('button');
        b.className = 'cl-row';
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(c === corner));
        b.textContent = c ? cornerLabel(c) : 'Off';
        if (c) {
          const use = doc.createElement('small');
          use.textContent = ` · ${WINDOWS_USE[c]}`;
          b.title = `Windows puts the ${WINDOWS_USE[c]} here: resting on it before a click would hide the workspace first.`;
          b.append(use);
        }
        b.addEventListener('click', () => choose(c));
        return b;
      });
      const sub = doc.createElement('span');
      sub.className = 'ab-sub';
      sub.textContent = 'Works in any app: rest the mouse there for a moment (not while a button is held). It only hides; Ctrl+Shift+H brings everything back.';
      pop.replaceChildren(head, ...items, sub);
      return items;
    }

    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!pop.hidden) { close(); return; }
      const items = render();
      pop.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      (items.find((b) => b.getAttribute('aria-checked') === 'true') || items[0]).focus();
    });
    pop.addEventListener('click', (e) => e.stopPropagation());
    // Arrow keys move between the choices (Enter or Space picks, as buttons do).
    pop.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = [...pop.querySelectorAll('button')];
      const i = items.indexOf(doc.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    });
    doc.addEventListener('click', () => close());
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') close({ refocus: true }); });
    // A click in a page (a <webview>) doesn't reach this document, but moves the focus.
    doc.addEventListener('focusin', (e) => { if (!pop.contains(e.target) && e.target !== button) close(); });
    if (doc.defaultView) doc.defaultView.addEventListener('blur', () => close());

    paint();
    return Promise.resolve().then(() => api.get()).then((c) => { corner = c || null; paint(); }, () => paint());
  }

  return { cornerLabel, createCornerSetting };
});
