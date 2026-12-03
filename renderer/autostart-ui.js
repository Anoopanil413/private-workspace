// "⏻ Start with Windows" in the top bar (main.js autostart:get / autostart:set,
// lib/autostart.js). UMD: window.PWAutostartUI / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWAutostartUI = api;
})(typeof self !== 'undefined' ? self : this, function () {
  // api: window.workspace.autostart. Returns a promise that settles once it's shown.
  function createAutostartToggle({ button, api, notify }) {
    let state = { available: false, enabled: false };
    function paint() {
      button.textContent = '⏻ Start with Windows';
      button.setAttribute('aria-pressed', String(state.enabled));
      button.disabled = !state.available;
      button.title = !state.available
        ? 'Only in the installed app (not when running from source).'
        : state.enabled
          ? 'On: the workspace starts hidden when Windows starts; Ctrl+Shift+H shows it. Click to turn off.'
          : 'Off. Click to start the workspace (hidden) when Windows starts.';
    }
    button.addEventListener('click', async () => {
      const want = !state.enabled;
      let r;
      try { r = await api.set(want); } catch { r = null; }
      if (!r || r.enabled !== want) {
        notify('Start with Windows could not be changed.');
        if (r) state = r;
        paint();
        return;
      }
      state = r;
      paint();
      notify(want
        ? 'The workspace now starts hidden when Windows starts. Ctrl+Shift+H (or opening the app) shows it.'
        : "The workspace won't start with Windows any more.");
    });
    paint();
    return Promise.resolve().then(() => api.get()).then((s) => { if (s) state = s; paint(); }, () => paint());
  }

  return { createAutostartToggle };
});
