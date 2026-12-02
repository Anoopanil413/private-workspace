const test = require('node:test');
const assert = require('node:assert/strict');
const { sections } = require('../renderer/newtab');

const now = 1_000_000_000_000;
const bm = (n) => ({ title: `Site ${n}`, url: `https://s${n}.test/` });

test('sections: at most 8 tiles, 6 saved groups and 5 recently closed', () => {
  const s = sections({
    bookmarks: Array.from({ length: 12 }, (_, i) => bm(i)),
    groups: Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, name: `G${i}`, color: 'blue', tabs: [{ url: 'https://a.test/' }] })),
    closed: Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, kind: 'tab', url: `https://c${i}.test/`, title: `C${i}`, closedAt: now })),
    now,
  });
  assert.equal(s.tiles.length, 8);
  assert.equal(s.groups.length, 6);
  assert.equal(s.closed.length, 5);
  assert.deepEqual(s.tiles[0], { title: 'Site 0', url: 'https://s0.test/' });
  assert.deepEqual(s.groups[0], { id: 'g0', name: 'G0', color: 'blue', count: 1 });
});

test('sections: closed entries are labelled, with how long ago', () => {
  const s = sections({
    bookmarks: [], groups: [], now,
    closed: [
      { id: 'c1', kind: 'group', name: 'Bills', color: 'pink', tabs: [{}, {}, {}], closedAt: now - 30_000 },
      { id: 'c2', kind: 'tab', url: 'https://www.visa.test/rules', title: '', closedAt: now - 5 * 60_000 },
      { id: 'c3', kind: 'tab', url: 'https://x.test/', title: 'Inbox', closedAt: now - 3 * 3600_000 },
    ],
  });
  assert.deepEqual(s.closed.map((c) => `${c.id}|${c.label}|${c.when}`), [
    'c1|Bills (3 tabs)|just now', 'c2|www.visa.test/rules|5 min ago', 'c3|Inbox|3 h ago',
  ]);
});

test('sections: empty lists give empty sections', () => {
  assert.deepEqual(sections({ bookmarks: [], groups: [], closed: [], now }), { tiles: [], groups: [], closed: [] });
});
