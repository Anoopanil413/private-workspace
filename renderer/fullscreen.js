// A page in fullscreen (a video): body.page-fullscreen makes that page fill the window.
// Fullscreen ends when the page leaves it, and also when that tab stops being the one
// shown (another tab, closed, crashed): then the page is asked to leave fullscreen too,
// so the app's tab bar and address bar never stay hidden under another page.
// UMD: window.PWFullscreen / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWFullscreen = api;
})(typeof self !== 'undefined' ? self : this, function () {
  function createFullscreenGuard({ body, exitPage }) {
    let fsTab = null;
    function end(askPage) {
      const tab = fsTab;
      fsTab = null;
      body.classList.remove('page-fullscreen');
      if (askPage && tab) exitPage(tab);
    }
    return {
      enter(tab) { fsTab = tab; body.classList.add('page-fullscreen'); },
      leave: () => end(false),
      // After any tab change: is the fullscreen tab still open, shown and working?
      check(active, isOpen) {
        if (fsTab && (active !== fsTab || !isOpen(fsTab) || fsTab.crashed)) end(true);
      },
      isOn: () => !!fsTab,
    };
  }
  return { createFullscreenGuard };
});
