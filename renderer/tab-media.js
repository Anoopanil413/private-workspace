// Rules for what tabs show about their page: the site icon and sound.
// UMD: window.PWTabMedia / module.exports (the main process uses faviconOk too).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWTabMedia = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const FAVICON_MAX = 64 * 1024;

  // Only small bitmap images: SVG can carry script, and anything else isn't an icon.
  function faviconOk({ contentType, size }) {
    const type = String(contentType || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/') || type === 'image/svg+xml') return false;
    return Number.isFinite(size) && size > 0 && size <= FAVICON_MAX;
  }

  // The tab's sound button: 🔇 whenever muted (so it can be unmuted), 🔊 while playing.
  function audioLabel({ audible, muted }) {
    if (muted) return '🔇';
    return audible ? '🔊' : '';
  }

  // Which of a page's icons to try, in its order: web or data: images, never SVG (many
  // sites list an SVG first and a PNG/ICO after it), at most 3.
  function faviconCandidates(urls) {
    const isSvg = (u) => /^data:image\/svg/i.test(u) || /\.svg(?:[?#]|$)/i.test(u);
    return (Array.isArray(urls) ? urls : [])
      .map(String)
      .filter((u) => /^(https?:|data:image\/)/i.test(u) && !isSvg(u))
      .slice(0, 3);
  }

  return { faviconOk, faviconCandidates, audioLabel, FAVICON_MAX };
});
