const test = require('node:test');
const assert = require('node:assert/strict');
const { ENGINES, engineById, resolve } = require('../renderer/search-engines');
const { addressUrl, addressToUrl } = require('../renderer/tabs');

test('ENGINES: five engines, each with whole-word keywords (as Chrome), a search address and a home page', () => {
  assert.deepEqual(ENGINES.map((e) => [e.id, e.keywords]), [
    ['duckduckgo', ['ddg', 'duckduckgo']], ['google', ['google']], ['bing', ['bing']], ['brave', ['brave']], ['startpage', ['startpage']],
  ]);
  for (const e of ENGINES) {
    assert.match(e.search, /^https:\/\/[^ ]+=$/);
    assert.match(e.home, /^https:\/\//);
  }
});

test('engineById: the engine, or DuckDuckGo for anything unknown', () => {
  assert.equal(engineById('google').name, 'Google');
  assert.equal(engineById('nope').id, 'duckduckgo');
  assert.equal(engineById(null).id, 'duckduckgo');
});

test('resolve: words search with the chosen engine', () => {
  assert.deepEqual(resolve('visa photo size', 'google'), {
    url: 'https://www.google.com/search?q=visa%20photo%20size', engine: engineById('google'),
  });
  assert.equal(resolve('visa', 'duckduckgo').url, 'https://duckduckgo.com/?q=visa');
  assert.equal(resolve('visa', 'startpage').url, 'https://www.startpage.com/sp/search?query=visa');
});

test('resolve: a keyword and a space search once with that engine', () => {
  assert.equal(resolve('google visa photo', 'duckduckgo').url, 'https://www.google.com/search?q=visa%20photo');
  assert.equal(resolve('Bing  weather ', 'google').url, 'https://www.bing.com/search?q=weather');
  assert.equal(resolve('brave cats', 'google').engine.id, 'brave');
  assert.equal(resolve('startpage cats', 'google').engine.id, 'startpage');
  assert.equal(resolve('ddg cats', 'google').engine.id, 'duckduckgo');
  assert.equal(resolve('duckduckgo cats', 'google').engine.id, 'duckduckgo');
  // Not a keyword: searched as typed with the chosen engine.
  assert.equal(resolve('googles cats', 'bing').url, 'https://www.bing.com/search?q=googles%20cats');
  assert.equal(resolve('google', 'bing').url, 'https://www.bing.com/search?q=google');
});

test('resolve: everyday searches that start with a letter or two are searched as typed', () => {
  assert.equal(resolve('d day', 'google').url, 'https://www.google.com/search?q=d%20day');
  assert.equal(resolve('sp 500', 'google').url, 'https://www.google.com/search?q=sp%20500');
  assert.equal(resolve('b movie', 'bing').url, 'https://www.bing.com/search?q=b%20movie');
  assert.equal(resolve('g string', 'duckduckgo').engine.id, 'duckduckgo');
});

test('resolve: addresses open as before, not searched', () => {
  assert.deepEqual(resolve('example.com', 'google'), { url: 'https://example.com', engine: null });
  assert.equal(resolve('localhost:3000', 'google').url, 'http://localhost:3000');
  assert.equal(resolve('https://www.google.com/search?q=x', 'bing').engine, null);
  assert.equal(resolve('   ', 'google'), null);
});

test('addressUrl: the address typed, or null when it is not one; addressToUrl still searches DuckDuckGo by default', () => {
  assert.equal(addressUrl('example.com'), 'https://example.com');
  assert.equal(addressUrl('two words'), null);
  assert.equal(addressToUrl('two words'), 'https://duckduckgo.com/?q=two%20words');
  assert.equal(addressToUrl('two words', 'https://www.bing.com/search?q='), 'https://www.bing.com/search?q=two%20words');
});

test('createEngineMenu: shows the engine, lists all five, and a pick is saved and shown', () => {
  const { JSDOM } = require('jsdom');
  const { createEngineMenu } = require('../renderer/search-engines');
  const { window } = new JSDOM('<!doctype html><body><button id="b"></button><div id="p" hidden></div></body>');
  const d = window.document;
  const picked = [];
  const menu = createEngineMenu({ button: d.getElementById('b'), pop: d.getElementById('p'), engineId: 'duckduckgo', onChoose: (id) => picked.push(id) });
  assert.match(d.getElementById('b').textContent, /DuckDuckGo/);
  d.getElementById('b').click();
  const items = [...d.querySelectorAll('#p button')];
  assert.equal(items.length, 5);
  assert.match(items[1].textContent, /Google/);
  assert.match(items[1].textContent, /google \+ space/); // the keyword is shown
  items[1].click();
  assert.deepEqual(picked, ['google']);
  assert.equal(menu.engineId(), 'google');
  assert.match(d.getElementById('b').textContent, /Google/);
  assert.equal(d.getElementById('p').hidden, true);
  d.getElementById('b').click();
  d.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(d.getElementById('p').hidden, true);
});
