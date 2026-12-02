// Search engines for the address bar: the one chosen (engine button), or a keyword and a
// space for one search ("g visa photo"). Addresses open as typed. Needs PWTabs.addressUrl.
// UMD: window.PWSearch / module.exports.
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./tabs') : root.PWTabs);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWSearch = api;
})(typeof self !== 'undefined' ? self : this, function (T) {
  const ENGINES = [
    { id: 'duckduckgo', name: 'DuckDuckGo', keyword: 'd', search: 'https://duckduckgo.com/?q=', home: 'https://duckduckgo.com' },
    { id: 'google', name: 'Google', keyword: 'g', search: 'https://www.google.com/search?q=', home: 'https://www.google.com' },
    { id: 'bing', name: 'Bing', keyword: 'b', search: 'https://www.bing.com/search?q=', home: 'https://www.bing.com' },
    { id: 'brave', name: 'Brave Search', keyword: 'br', search: 'https://search.brave.com/search?q=', home: 'https://search.brave.com' },
    { id: 'startpage', name: 'Startpage', keyword: 'sp', search: 'https://www.startpage.com/sp/search?query=', home: 'https://www.startpage.com' },
  ];
  const engineById = (id) => ENGINES.find((e) => e.id === id) || ENGINES[0];

  // What was typed -> { url, engine } (engine null for an address), or null when empty.
  function resolve(input, engineId) {
    const text = String(input || '').trim();
    if (!text) return null;
    const m = /^(\S+)\s+(\S.*)$/.exec(text);
    const byKeyword = m && ENGINES.find((e) => e.keyword === m[1].toLowerCase());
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
      button.title = `Searches use ${e.name}. Type a keyword and a space to use another once (g for Google, b for Bing…).`;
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
        key.textContent = `${e.keyword} + space`;
        b.append(`${e.id === current ? '✓ ' : ''}${e.name}`, key);
        b.addEventListener('click', () => { current = e.id; paint(); close(true); onChoose(e.id); });
        return b;
      });
      const sub = doc.createElement('span');
      sub.className = 'ab-sub';
      sub.textContent = 'A keyword and a space searches once with another engine, e.g. "g visa photo".';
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
