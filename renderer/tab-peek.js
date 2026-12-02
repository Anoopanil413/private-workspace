// Tab preview on hover: the card shown when the mouse rests on a tab: its title, address
// and, for a tab that isn't on screen, a picture taken while it last was (renderer/app.js
// keeps those in memory only). UMD: window.PWTabPeek / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWTabPeek = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const HOVER_MS = 500;
  const MARGIN = 8;
  const isWeb = (u) => /^https?:\/\//i.test(String(u || ''));
  const bare = (u) => String(u || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');

  // tab: { title, url, pending, crashed }. active: it's the tab on screen. thumb: its picture.
  function peekCard(tab, { active = false, thumb = null } = {}) {
    const address = isWeb(tab.url) ? bare(tab.url) : '';
    const title = tab.title || address || 'New tab';
    let note = '';
    if (tab.crashed) note = 'This page crashed';
    else if (tab.pending && !thumb) note = 'Not loaded yet: it loads when you open it';
    const image = !active && !tab.crashed && thumb ? thumb : null;
    return { title, address, image, note };
  }

  // Under the tab, moved left or right to stay inside the window.
  function peekPosition(tabRect, card, view) {
    const left = Math.max(MARGIN, Math.min(tabRect.left, view.width - card.width - MARGIN));
    return { left: Math.round(left), top: Math.round(tabRect.bottom + 6) };
  }

  return { peekCard, peekPosition, HOVER_MS };
});
