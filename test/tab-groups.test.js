const test = require('node:test');
const assert = require('node:assert/strict');
const { GROUP_COLORS, nextColor, nextGroupName, cleanName, insertIndex, colorHex } = require('../renderer/tab-groups');

test('GROUP_COLORS are the 8 colours in order', () => {
  assert.deepEqual(GROUP_COLORS.map((c) => `${c.name} ${c.hex}`), [
    'blue #60a5fa', 'pink #f472b6', 'yellow #fbbf24', 'green #34d399',
    'purple #a78bfa', 'red #f87171', 'cyan #22d3ee', 'grey #9ca3af',
  ]);
  assert.equal(colorHex('green'), '#34d399');
  assert.equal(colorHex('nope'), '#60a5fa');
});

test('nextColor takes the first colour no open group uses', () => {
  assert.equal(nextColor([]), 'blue');
  assert.equal(nextColor(['blue', 'pink']), 'yellow');
  assert.equal(nextColor(GROUP_COLORS.map((c) => c.name)), 'blue');
});

test('nextGroupName uses the lowest free number', () => {
  assert.equal(nextGroupName([]), 'Group 1');
  assert.equal(nextGroupName(['Group 1', 'Group 3']), 'Group 2');
  assert.equal(nextGroupName(['Job hunt']), 'Group 1');
});

test('cleanName trims, refuses blanks and cuts at 40 characters', () => {
  assert.equal(cleanName('  Job hunt  '), 'Job hunt');
  assert.equal(cleanName('  '), null);
  assert.equal(cleanName(undefined), null);
  assert.equal(cleanName('x'.repeat(50)), 'x'.repeat(40));
});

test('insertIndex puts a tab joining a group after the group\'s last tab', () => {
  assert.equal(insertIndex([{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c', group: null }], 'g'), 2);
  assert.equal(insertIndex([{ id: 'a', group: null }, { id: 'b', group: 'g' }], 'g'), 2);
  assert.equal(insertIndex([{ id: 'a', group: null }], 'g'), 1, 'unknown group: at the end');
});

const { validateSaved, savedUpdateFor, findOpenGroup, MAX_SAVED } = require('../renderer/tab-groups');
const web = (n) => ({ url: `https://s${n}.test/`, title: `S${n}` });
const saved = (over = {}) => ({ id: 'sv1', name: 'Bills', color: 'pink', tabs: [web(1), web(2)], updated: 1, ...over });

test('validateSaved turns garbage into an empty list', () => {
  for (const bad of [null, 'x', {}, { version: 2, groups: [] }, { version: 1, groups: 'no' }]) {
    assert.deepEqual(validateSaved(bad), { version: 1, groups: [] }, JSON.stringify(bad));
  }
});

test('validateSaved keeps web tabs only, drops groups with none, fixes names and colours', () => {
  const v = validateSaved({ version: 1, groups: [
    saved({ name: '  Bills  ', color: 'mauve', tabs: [web(1), { url: 'about:blank', title: '' }, { url: 'javascript:alert(1)' }] }),
    saved({ id: 'sv2', tabs: [{ url: 'file:///C:/x', title: '' }] }),
    saved({ id: 'sv3', name: '', tabs: [web(3)] }),
    { id: 5, name: 'Bad id', color: 'blue', tabs: [web(4)], updated: 1 },
  ] });
  assert.deepEqual(v.groups.map((g) => g.id), ['sv1', 'sv3']);
  assert.deepEqual(v.groups[0], { id: 'sv1', name: 'Bills', color: 'blue', tabs: [web(1)], updated: 1 });
  assert.equal(v.groups[1].name, 'Group');
});

test('validateSaved keeps at most 50 groups of at most 50 tabs', () => {
  const many = Array.from({ length: 60 }, (_, i) => saved({ id: `g${i}`, tabs: Array.from({ length: 60 }, (_, k) => web(k)) }));
  const v = validateSaved({ version: 1, groups: many });
  assert.equal(MAX_SAVED, 50);
  assert.equal(v.groups.length, 50);
  assert.equal(v.groups[0].tabs.length, 50);
});

test('savedUpdateFor: an empty or blank-only group is never saved', () => {
  assert.equal(savedUpdateFor(saved(), { name: 'Bills', color: 'pink', tabs: [] }, 9), null);
  assert.equal(savedUpdateFor(saved(), { name: 'Bills', color: 'pink', tabs: [{ url: 'about:blank', title: '' }] }, 9), null);
});

test('savedUpdateFor: nothing changed means no write', () => {
  assert.equal(savedUpdateFor(saved(), { name: 'Bills', color: 'pink', tabs: [web(1), web(2)] }, 9), null);
});

test('savedUpdateFor follows the open group: tabs (blank ones dropped), name and colour', () => {
  const u = savedUpdateFor(saved(), { name: 'Bills 2', color: 'green', tabs: [web(2), { url: 'about:blank', title: '' }, web(3)] }, 9);
  assert.deepEqual(u, { id: 'sv1', name: 'Bills 2', color: 'green', tabs: [web(2), web(3)], updated: 9 });
});

test('findOpenGroup finds the open copy of a saved group', () => {
  const open = [{ id: 'g1', savedId: null }, { id: 'g2', savedId: 'sv1' }];
  assert.equal(findOpenGroup(open, 'sv1').id, 'g2');
  assert.equal(findOpenGroup(open, 'nope'), null);
  assert.equal(findOpenGroup(open, null), null);
});

// ---- dragging tabs (dropPlan) and groups (groupDropIndex) ----
const { dropPlan, groupDropIndex } = require('../renderer/tab-groups');
// a b [G: c d e] f g
const order = [
  { id: 'a', group: null }, { id: 'b', group: null },
  { id: 'c', group: 'G' }, { id: 'd', group: 'G' }, { id: 'e', group: 'G' },
  { id: 'f', group: null }, { id: 'g', group: null },
];
test('dropPlan: an ungrouped tab dropped between two tabs of a group joins it there', () => {
  assert.deepEqual(dropPlan(order, 'a', { tabId: 'd', side: 'before' }), { index: 2, group: 'G' });
  assert.deepEqual(dropPlan(order, 'a', { tabId: 'c', side: 'after' }), { index: 2, group: 'G' });
});

test('dropPlan: at the outer edge of a group the tab stays outside it', () => {
  assert.deepEqual(dropPlan(order, 'd', { tabId: 'c', side: 'before' }), { index: 2, group: null });
  assert.deepEqual(dropPlan(order, 'd', { tabId: 'e', side: 'after' }), { index: 4, group: null });
});

test('dropPlan: a group tab dropped among ungrouped tabs leaves the group', () => {
  assert.deepEqual(dropPlan(order, 'd', { tabId: 'f', side: 'after' }), { index: 5, group: null });
  assert.deepEqual(dropPlan(order, 'c', { tabId: 'a', side: 'before' }), { index: 0, group: null });
});

test('dropPlan: dropping on a group chip joins the group: at its start, or its end when collapsed', () => {
  assert.deepEqual(dropPlan(order, 'a', { groupId: 'G', collapsed: false }), { index: 1, group: 'G' });
  assert.deepEqual(dropPlan(order, 'a', { groupId: 'G', collapsed: true }), { index: 4, group: 'G' });
  assert.deepEqual(dropPlan(order, 'g', { groupId: 'G', collapsed: true }), { index: 5, group: 'G' });
});

test('dropPlan: dropping a tab on itself changes nothing', () => {
  assert.equal(dropPlan(order, 'd', { tabId: 'd', side: 'before' }), null);
});

test('groupDropIndex: a group moves as a block and never lands inside another group', () => {
  // [G: c d e] dragged before a → index 0 of the order without G
  assert.equal(groupDropIndex(order, 'G', { tabId: 'a', side: 'before' }), 0);
  assert.equal(groupDropIndex(order, 'G', { tabId: 'g', side: 'after' }), 4);
  const two = [{ id: 'x', group: 'H' }, { id: 'y', group: 'H' }, { id: 'c', group: 'G' }, { id: 'z', group: null }];
  // dropped between x and y (inside H): snaps to H's edge on the side it came from
  assert.equal(groupDropIndex(two, 'G', { tabId: 'y', side: 'before' }), 0);
  assert.equal(groupDropIndex(two, 'G', { tabId: 'x', side: 'after' }), 2);
  assert.equal(groupDropIndex(two, 'G', { groupId: 'H', side: 'before' }), 0);
});

test('dropPlan: the only tab of a group dropped on its own chip stays where it is', () => {
  const lone = [{ id: 'x', group: null }, { id: 'a', group: 'G' }, { id: 'b', group: null }, { id: 'c', group: null }];
  assert.equal(dropPlan(lone, 'a', { groupId: 'G', collapsed: false }), null);
  assert.equal(dropPlan(lone, 'a', { groupId: 'G', collapsed: true }), null);
});
