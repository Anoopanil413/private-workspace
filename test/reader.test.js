const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { Readability, isProbablyReaderable } = require('@mozilla/readability');
const { sanitizeHtml } = require('../renderer/rich-text');
const { extract, MAX_HTML } = require('../renderer/reader');

const { window } = new JSDOM('<!doctype html><body></body>');
const deps = { Readability, isProbablyReaderable, DOMParser: window.DOMParser, sanitize: (h) => sanitizeHtml(h, window.document) };
const para = (n) => `<p>${'Paragraph ' + n + ' of the article talks about trains, timetables and the long ride north across the hills. '.repeat(4)}</p>`;
const ARTICLE = `<!doctype html><html><head><title>Night trains are back | News</title>
  <script>window.evil = 1</script></head><body>
  <header><nav><a href="/">Home</a> <a href="/sport">Sport</a></nav></header>
  <aside class="sidebar ad">BUY NOW special offer ad ad ad</aside>
  <article><h1>Night trains are back</h1><p class="byline">By Ana Ruiz</p>
  ${[1, 2, 3, 4, 5, 6].map(para).join('')}
  <p>Read the <a href="https://x.test/timetable">full timetable</a> here.</p></article>
  <footer>© News 2026 · Cookies · Privacy</footer></body></html>`;
const RESULTS = `<!doctype html><html><head><title>Search</title></head><body>
  ${Array.from({ length: 12 }, (_, i) => `<div class="r"><a href="https://r${i}.test/">Result ${i}</a><span>r${i}.test</span></div>`).join('')}</body></html>`;

test('extract gives the article: title, paragraphs, no script, no ads, links as plain text', () => {
  const r = extract(ARTICLE, 'https://news.test/trains', deps);
  assert.ok(r);
  assert.match(r.title, /Night trains are back/);
  assert.match(r.html, /Paragraph 3 of the article/);
  assert.doesNotMatch(r.html, /BUY NOW|<script|window\.evil|Cookies/);
  assert.doesNotMatch(r.html, /<a[\s>]/);
  assert.match(r.html, /full timetable/);
});

test('extract gives null for a page without an article (search results)', () => {
  assert.equal(extract(RESULTS, 'https://search.test/?q=x', deps), null);
});

test('extract refuses pages over 5 MB of HTML', () => {
  assert.equal(MAX_HTML, 5 * 1024 * 1024);
  assert.equal(extract(ARTICLE + ' '.repeat(MAX_HTML), 'https://news.test/', deps), null);
  assert.equal(extract(null, 'https://news.test/', deps), null);
});
