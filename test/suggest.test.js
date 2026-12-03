const test = require('node:test');
const assert = require('node:assert/strict');
const { suggest, pickOnEnter, MAX_ITEMS } = require('../renderer/suggest');

const sources = {
  activeId: 't1',
  tabs: [
    { id: 't1', title: 'Mail – current', url: 'https://mail.example.com/inbox' },
    { id: 't2', title: 'Main docs', url: 'https://docs.example.com/main' },
    { id: 't3', title: 'New tab', url: 'about:blank' },
  ],
  bookmarks: [
    { title: 'Gmail', url: 'https://mail.google.com/' },
    { title: 'Main docs (bookmark)', url: 'https://docs.example.com/main' },
    { title: 'Drive', url: 'https://drive.google.com/' },
  ],
  groups: [{ id: 'g1', name: 'Mail and bills', tabs: [{ url: 'https://a.test/' }, { url: 'https://b.test/' }] }],
};
const kinds = (items) => items.map((i) => `${i.kind}:${i.label}`);

test('suggest: nothing for an empty query', () => {
  assert.deepEqual(suggest('', sources), []);
  assert.deepEqual(suggest('   ', sources), []);
});

test('suggest: open tabs first (never the one shown), then quick open, then saved groups, then search', () => {
  assert.deepEqual(kinds(suggest('mai', sources)), [
    'tab:Main docs',
    'bookmark:Gmail',
    'group:Mail and bills',
    'search:Search DuckDuckGo for "mai"',
  ]);
  const tab = suggest('mai', sources)[0];
  assert.equal(tab.detail, 'Switch to tab');
  assert.equal(tab.tabId, 't2');
  assert.equal(suggest('mai', sources)[2].groupId, 'g1');
});

test('suggest: matches the title or the address without https:// and www., ignoring case', () => {
  assert.deepEqual(kinds(suggest('DRIVE.google', sources)).slice(0, 1), ['bookmark:Drive']);
  assert.deepEqual(kinds(suggest('docs.example', sources)).slice(0, 1), ['tab:Main docs']);
});

test('suggest: an address gives "Go to", and the same page is offered once (the open tab wins)', () => {
  const items = suggest('docs.example.com/main', sources);
  assert.deepEqual(kinds(items), ['tab:Main docs', 'go:Go to docs.example.com/main']);
  assert.equal(items.at(-1).url, 'https://docs.example.com/main');
});

test('suggest: at most 8, and the go/search line is always last', () => {
  const many = { activeId: null, tabs: Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, title: `Page ${i}`, url: `https://p${i}.test/` })), bookmarks: [], groups: [] };
  const items = suggest('page', many);
  assert.equal(MAX_ITEMS, 8);
  assert.equal(items.length, 8);
  assert.equal(items.at(-1).kind, 'search');
});

test('pickOnEnter: what was typed, unless a suggestion was chosen with the arrow keys', () => {
  const items = suggest('mai', sources);
  assert.equal(pickOnEnter(items, 1, 'mai').label, 'Gmail');
  // nothing chosen, and the list is from older typing: Enter goes to what is typed now
  const typed = pickOnEnter(items, -1, 'example.org');
  assert.equal(typed.kind, 'go');
  assert.equal(typed.url, 'https://example.org');
  assert.equal(pickOnEnter([], -1, '  '), null);
});

test('suggest and pickOnEnter: the search line names the engine that will search', () => {
  const last = (items) => items[items.length - 1];
  assert.equal(last(suggest('visa photo', { engine: 'google' })).label, 'Search Google for "visa photo"');
  assert.equal(last(suggest('visa photo', { engine: 'google' })).url, 'https://www.google.com/search?q=visa%20photo');
  assert.equal(last(suggest('bing weather', { engine: 'google' })).label, 'Search Bing for "weather"');
  assert.equal(last(suggest('visa photo')).label, 'Search DuckDuckGo for "visa photo"');
  assert.equal(pickOnEnter([], -1, 'google cats', 'duckduckgo').url, 'https://www.google.com/search?q=cats');
  assert.equal(pickOnEnter([], -1, 'example.org', 'google').label, 'Go to example.org');
});
