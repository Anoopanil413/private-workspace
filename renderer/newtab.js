// The new tab page: what's already in the app (quick-open links, saved groups, recently
// closed), drawn by the host page over a blank tab. Nothing is loaded from the web.
// UMD: window.PWNewTab / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWNewTab = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_TILES = 8;
  const MAX_GROUPS = 6;
  const MAX_CLOSED = 5;
  const bare = (u) => String(u || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');

  function ago(t, now) {
    const min = Math.floor((now - t) / 60000);
    if (min < 1) return 'just now';
    return min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ago`;
  }

  function sections({ bookmarks = [], groups = [], closed = [], now = Date.now() }) {
    return {
      tiles: bookmarks.slice(0, MAX_TILES).map((b) => ({ title: b.title || bare(b.url), url: b.url })),
      groups: groups.slice(0, MAX_GROUPS).map((g) => ({ id: g.id, name: g.name, color: g.color, count: (g.tabs || []).length })),
      closed: closed.slice(0, MAX_CLOSED).map((e) => {
        const n = (e.tabs || []).length;
        return {
          id: e.id,
          label: e.kind === 'group' ? `${e.name} (${n} tab${n === 1 ? '' : 's'})` : e.title || bare(e.url),
          when: ago(e.closedAt, now),
          color: e.kind === 'group' ? e.color : null,
        };
      }),
    };
  }

  return { sections };
});
