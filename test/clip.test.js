const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { clipHtml, MAX_CLIP } = require('../renderer/clip');
const { sanitizeHtml } = require('../renderer/rich-text');

const doc = new JSDOM('<!doctype html><body></body>').window.document;

test('clipHtml quotes the text and names the page it came from', () => {
  assert.equal(
    clipHtml({ text: 'Interviews are on 3 Dec.', title: 'Jobs', url: 'https://careers.example.com/a' }),
    '<blockquote>Interviews are on 3 Dec.</blockquote><div>— Jobs · careers.example.com/a</div>',
  );
});

test('clipHtml shows only the host for a home page, drops query and hash, and skips a missing title', () => {
  assert.equal(
    clipHtml({ text: 'x', title: '', url: 'https://example.com/?utm=1#top' }),
    '<blockquote>x</blockquote><div>— example.com</div>',
  );
  assert.equal(clipHtml({ text: 'x', title: 'T', url: 'not a url' }), '<blockquote>x</blockquote><div>— T</div>');
});

test('clipHtml keeps line breaks', () => {
  assert.equal(clipHtml({ text: 'one\r\ntwo\nthree', title: 'T', url: 'https://e.com/' }),
    '<blockquote>one<br>two<br>three</blockquote><div>— T · e.com</div>');
});

test('clipHtml escapes text that looks like HTML, and the sanitizer keeps it as is', () => {
  const html = clipHtml({ text: '<img src=x onerror=alert(1)> & "q"', title: '<b>T</b>', url: 'https://e.com/p' });
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; '));
  assert.equal(sanitizeHtml(html, doc), html);
});

test('clipHtml cuts very long selections', () => {
  const html = clipHtml({ text: 'a'.repeat(25000), title: 'T', url: 'https://e.com/' });
  assert.equal(MAX_CLIP, 20000);
  assert.ok(html.startsWith(`<blockquote>${'a'.repeat(20000)}…</blockquote>`));
});

test('pickSelection uses the page\'s full selection only when it is the text that was right-clicked', () => {
  const { pickSelection } = require('../renderer/clip');
  // Chromium shortened the menu's copy: the full text starts with it.
  assert.equal(pickSelection('one two three four', 'one two'), 'one two three four');
  // Same text with different line breaks / spacing still counts.
  assert.equal(pickSelection('one\n\ntwo  three', 'one two three'), 'one\n\ntwo  three');
  // Text selected inside a frame: the page's own selection is something else.
  assert.equal(pickSelection('a long paragraph on the main page', 'phrase'), 'phrase');
  // Nothing selected on the page itself.
  assert.equal(pickSelection('', 'phrase'), 'phrase');
});

test('clipHtml gives nothing for an empty selection', () => {
  assert.equal(clipHtml({ text: '', title: 'T', url: 'https://e.com/' }), '');
  assert.equal(clipHtml({ text: '  \n ', title: 'T', url: 'https://e.com/' }), '');
});

test('sourceHtml: the "— title · address" line on its own', () => {
  const { sourceHtml } = require('../renderer/clip');
  assert.equal(sourceHtml({ title: 'Flat <b>', url: 'https://homes.test/a?x=1' }), '<div>— Flat &lt;b&gt; · homes.test/a</div>');
  assert.equal(sourceHtml({ title: '', url: 'about:blank' }), '');
});
