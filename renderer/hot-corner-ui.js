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

  const cornerLabel = (corner) => (corner ? `${ARROWS[corner]} ${corner.replace('-', ' ')}` : 'off');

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
    function close() { pop.hidden = true; button.setAttribute('aria-expanded', 'false'); }

    async function choose(next) {
      close();
      let r;
      try { r = await api.set(next); } catch (err) { r = { ok: false, error: err && err.message }; }
      if (!r || !r.ok) { notify(`Hide corner not changed: ${(r && r.error) || 'unknown error'}.`); return; }
      corner = r.corner === undefined ? next : r.corner;
      paint();
      notify(corner
        ? `Hide corner on: move the mouse into the ${corner.replace('-', ' ')} corner to hide everything. Ctrl+Shift+H brings it back.`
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
        b.addEventListener('click', () => choose(c));
        return b;
      });
      const sub = doc.createElement('span');
      sub.className = 'ab-sub';
      sub.textContent = 'Works in any app. It only hides; Ctrl+Shift+H brings everything back.';
      pop.replaceChildren(head, ...items, sub);
    }

    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!pop.hidden) { close(); return; }
      render();
      pop.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    });
    pop.addEventListener('click', (e) => e.stopPropagation());
    doc.addEventListener('click', close);
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

    paint();
    return Promise.resolve(api.get()).then((c) => { corner = c || null; paint(); }, () => paint());
  }

  return { cornerLabel, createCornerSetting };
});
