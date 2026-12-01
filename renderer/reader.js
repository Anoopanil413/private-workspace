// Reading view: the page's article as clean text. The page's HTML is parsed into an
// inert document (DOMParser: no script runs, nothing loads), the article is found with
// Mozilla Readability, and the result goes through the notes sanitizer (no scripts,
// styles, links or remote images). Nothing is sent anywhere.
// UMD: window.PWReader / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWReader = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_HTML = 5 * 1024 * 1024;
  const MIN_TEXT = 200;

  // deps: { Readability, isProbablyReaderable, DOMParser, sanitize }
  // Returns { title, byline, html } or null when the page has no article.
  function extract(html, url, { Readability, isProbablyReaderable, DOMParser, sanitize }) {
    if (typeof html !== 'string' || !html || html.length > MAX_HTML) return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const base = doc.createElement('base');
    base.setAttribute('href', String(url || ''));
    if (doc.head) doc.head.prepend(base);
    if (isProbablyReaderable && !isProbablyReaderable(doc)) return null;
    let article = null;
    // A huge page is refused rather than freezing the app while it's parsed.
    try { article = new Readability(doc, { maxElemsToParse: 20000 }).parse(); } catch { return null; }
    if (!article || !article.content || String(article.textContent || '').trim().length < MIN_TEXT) return null;
    return {
      title: String(article.title || '').trim(),
      byline: String(article.byline || '').trim(),
      html: sanitize(article.content),
    };
  }

  return { extract, MAX_HTML };
});
