// Address bar suggestions, from what's already in the app: open tabs, quick-open links
// and saved groups. Nothing is sent anywhere (no online suggestion service).
// Item = { kind: 'tab'|'bookmark'|'group'|'go'|'search', label, detail, url?, tabId?, groupId? }
// engine: the chosen search engine's id (renderer/search-engines.js).
// UMD: window.PWSuggest / module.exports. Needs PWSearch.
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./search-engines') : root.PWSearch);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWSuggest = api;
})(typeof self !== 'undefined' ? self : this, function (S) {
  const MAX_ITEMS = 8;
  const isWeb = (u) => /^https?:\/\//i.test(String(u || ''));
  // What people see and type: no scheme, no www.
  const bare = (u) => String(u || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');

  // The last line: go to what was typed, or search for it.
  function typedItem(typed, engine) {
    const r = S.resolve(typed, engine);
    if (!r) return null;
    if (!r.engine) return { kind: 'go', label: `Go to ${bare(r.url)}`, detail: '', url: r.url };
    const words = decodeURIComponent(r.url.slice(r.engine.search.length));
    return { kind: 'search', label: `Search ${r.engine.name} for "${words}"`, detail: '', url: r.url };
  }

  function suggest(query, { tabs = [], bookmarks = [], groups = [], activeId = null, engine = null } = {}) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const hit = (...texts) => texts.some((t) => String(t || '').toLowerCase().includes(q));
    const seen = new Set();
    const found = [];
    for (const t of tabs) {
      if (t.id === activeId || !isWeb(t.url) || seen.has(t.url) || !hit(t.title, bare(t.url))) continue;
      seen.add(t.url);
      found.push({ kind: 'tab', label: t.title || bare(t.url), detail: 'Switch to tab', url: t.url, tabId: t.id });
    }
    for (const b of bookmarks) {
      if (!isWeb(b.url) || seen.has(b.url) || !hit(b.title, bare(b.url))) continue;
      seen.add(b.url);
      found.push({ kind: 'bookmark', label: b.title || bare(b.url), detail: bare(b.url), url: b.url });
    }
    for (const g of groups) {
      if (!hit(g.name)) continue;
      const n = (g.tabs || []).length;
      found.push({ kind: 'group', label: g.name, detail: `Saved group · ${n} tab${n === 1 ? '' : 's'}`, groupId: g.id });
    }
    const last = typedItem(query, engine);
    return [...found.slice(0, last ? MAX_ITEMS - 1 : MAX_ITEMS), ...(last ? [last] : [])];
  }

  // Enter: the suggestion chosen with the arrow keys, else what is typed right now (the
  // list may still be from a moment ago).
  function pickOnEnter(items, selectedIndex, typed, engine = null) {
    if (selectedIndex >= 0 && items[selectedIndex]) return items[selectedIndex];
    return typedItem(typed, engine);
  }

  return { suggest, pickOnEnter, MAX_ITEMS };
});
