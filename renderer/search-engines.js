// Search engines for the address bar: the one chosen (engine button), or a keyword and a
// space for one search ("google visa photo"). Keywords are whole names, as Chrome's are, so
// everyday searches like "d day" or "sp 500" are never taken for one. Addresses open as typed. Needs PWTabs.addressUrl.
// UMD: window.PWSearch / module.exports.
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./tabs') : root.PWTabs);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWSearch = api;
})(typeof self !== 'undefined' ? self : this, function (T) {
  const ENGINES = [
    { id: 'duckduckgo', name: 'DuckDuckGo', keywords: ['ddg', 'duckduckgo'], search: 'https://duckduckgo.com/?q=', home: 'https://duckduckgo.com' },
    { id: 'google', name: 'Google', keywords: ['google'], search: 'https://www.google.com/search?q=', home: 'https://www.google.com' },
    { id: 'bing', name: 'Bing', keywords: ['bing'], search: 'https://www.bing.com/search?q=', home: 'https://www.bing.com' },
    { id: 'brave', name: 'Brave Search', keywords: ['brave'], search: 'https://search.brave.com/search?q=', home: 'https://search.brave.com' },
    { id: 'startpage', name: 'Startpage', keywords: ['startpage'], search: 'https://www.startpage.com/sp/search?query=', home: 'https://www.startpage.com' },
  ];
  const engineById = (id) => ENGINES.find((e) => e.id === id) || ENGINES[0];

  // What was typed -> { url, engine } (engine null for an address), or null when empty.
  function resolve(input, engineId) {
    const text = String(input || '').trim();
    if (!text) return null;
    const m = /^(\S+)\s+(\S.*)$/.exec(text);
    const byKeyword = m && ENGINES.find((e) => e.keywords.includes(m[1].toLowerCase()));
    if (byKeyword) return { url: byKeyword.search + encodeURIComponent(m[2].trim()), engine: byKeyword };
    const address = T.addressUrl(text);
    if (address) return { url: address, engine: null };
    const engine = engineById(engineId);
    return { url: engine.search + encodeURIComponent(text), engine };
  }

  // The engine button left of the address bar and its menu. onChoose(id): save it.
  function createEngineMenu({ button, pop, engineId, onChoose }) {
    const doc = button.ownerDocument;
    let current = engineById(engineId).id;
    const paint = () => {
      const e = engineById(current);
      button.textContent = `🔍 ${e.name} ▾`;
      button.title = `Searches use ${e.name}. Type an engine's name and a space to use it once (google …, bing …, ddg …).`;
    };
    function close(refocus) {
      if (pop.hidden) return;
      pop.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (refocus) button.focus();
    }
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!pop.hidden) { close(); return; }
      const head = doc.createElement('b');
      head.textContent = 'Search with';
      const items = ENGINES.map((e) => {
        const b = doc.createElement('button');
        b.className = 'cl-row';
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(e.id === current));
        const key = doc.createElement('small');
        key.textContent = `${e.keywords[0]} + space`;
        b.append(`${e.id === current ? '✓ ' : ''}${e.name}`, key);
        b.addEventListener('click', () => { current = e.id; paint(); close(true); onChoose(e.id); });
        return b;
      });
      const sub = doc.createElement('span');
      sub.className = 'ab-sub';
      sub.textContent = 'Type an engine’s name and a space to search with it once, e.g. "google visa photo".';
      pop.replaceChildren(head, ...items, sub);
      pop.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      (items.find((b) => b.getAttribute('aria-checked') === 'true') || items[0]).focus();
    });
    pop.addEventListener('click', (ev) => ev.stopPropagation());
    pop.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      ev.preventDefault();
      const items = [...pop.querySelectorAll('button')];
      const i = items.indexOf(doc.activeElement);
      items[(i + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    });
    doc.addEventListener('click', () => close());
    doc.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(true); });
    doc.addEventListener('focusin', (ev) => { if (!pop.contains(ev.target) && ev.target !== button) close(); });
    paint();
    return { engineId: () => current };
  }

  return { ENGINES, engineById, resolve, createEngineMenu };
});
