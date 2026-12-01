const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

// The tab bar in a DOM (jsdom: <webview> is just an element here).
function setup() {
  const { window } = new JSDOM('<!doctype html><body><div id="strip"></div><div id="host"></div></body>');
  global.document = window.document;
  global.self = { PWTabGroups: require('../renderer/tab-groups'), PWTabMedia: require('../renderer/tab-media') };
  const { createTabs } = require('../renderer/tabs');
  const tabs = createTabs({ strip: window.document.getElementById('strip'), host: window.document.getElementById('host'), homeUrl: 'https://home.test/' });
  const names = () => [...window.document.getElementById('strip').children].map((e) =>
    e.classList.contains('bgroup') ? `[${(e.querySelector('.bgroup-name') || e.querySelector('input')).textContent || 'input'}]`
      : e.classList.contains('btab') ? e.querySelector('.btab-title').textContent : '+');
  return { window, tabs, names };
}
test.afterEach(() => { delete global.document; delete global.self; });

test('renaming a group survives the tab bar being redrawn (a tab opening meanwhile)', () => {
  const { window, tabs, names } = setup();
  const a = tabs.open('https://a.test/');
  tabs.open('https://b.test/');
  const g = tabs.createGroup([a.id]);
  tabs.startRename(g.id);
  const input = window.document.querySelector('.bgroup-input');
  assert.equal(window.document.activeElement, input);
  tabs.open('https://c.test/'); // redraws the bar
  tabs.updateGroup(g.id, { savedId: 'sv1' }); // and again
  assert.equal(window.document.activeElement, input, 'still editing the name');
  assert.deepEqual(names(), ['[input]', 'a.test', 'b.test', 'c.test', '+']);
  input.value = 'Bills';
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.deepEqual(names(), ['[Bills]', 'a.test', 'b.test', 'c.test', '+']);
});

test('a group keeps its tabs together and a closed group leaves no chip behind', () => {
  const { tabs, names } = setup();
  const [a, b, c] = ['a', 'b', 'c'].map((x) => tabs.open(`https://${x}.test/`));
  const g = tabs.createGroup([a.id], { name: 'G' });
  tabs.addToGroup(c.id, g.id);
  assert.deepEqual(names(), ['[G]', 'a.test', 'c.test', 'b.test', '+']);
  tabs.closeGroup(g.id);
  assert.deepEqual(names(), ['b.test', '+']);
  assert.equal(tabs.active().id, b.id);
});

test('"Add to new group" on a tab in the middle of a group keeps both groups together', () => {
  const { tabs, names } = setup();
  const [a, b, c] = ['a', 'b', 'c'].map((x) => tabs.open(`https://${x}.test/`));
  tabs.createGroup([a.id, b.id, c.id], { name: 'G1' });
  tabs.createGroup([b.id], { name: 'G2' });
  assert.deepEqual(names(), ['[G1]', 'a.test', 'c.test', '[G2]', 'b.test', '+']);
});

test('adding the shown tab to a collapsed group opens the group, so the shown tab is never hidden', () => {
  const { tabs } = setup();
  const [a, b, x] = ['a', 'b', 'x'].map((n) => tabs.open(`https://${n}.test/`));
  const g = tabs.createGroup([a.id, b.id], { name: 'G' });
  tabs.activate(x.id);
  tabs.updateGroup(g.id, { collapsed: true });
  tabs.addToGroup(x.id, g.id);
  assert.equal(tabs.groups()[0].collapsed, false);
  assert.equal(x.el.hidden, false);
  assert.deepEqual(tabs.visible().map((t) => t.id), [a.id, b.id, x.id]);
});

test('a loading tab shows it, and a crashed tab is marked until it loads again', () => {
  const { window, tabs } = setup();
  const a = tabs.open('https://a.test/');
  const seen = [];
  tabs.onChange((t) => seen.push(t && `${t.loading}/${t.crashed}`));
  a.webview.dispatchEvent(new window.Event('did-start-loading'));
  assert.equal(a.el.classList.contains('loading'), true);
  assert.equal(a.loading, true);
  a.webview.dispatchEvent(new window.Event('did-stop-loading'));
  assert.equal(a.el.classList.contains('loading'), false);
  a.webview.dispatchEvent(new window.Event('render-process-gone'));
  assert.equal(a.crashed, true);
  assert.equal(a.el.classList.contains('crashed'), true);
  a.webview.dispatchEvent(new window.Event('did-start-loading'));
  assert.equal(a.crashed, false);
  assert.deepEqual(seen, ['true/false', 'false/false', 'false/true', 'true/false']);
});

test('the shown tab is scrolled into view in the tab bar', () => {
  const { window, tabs } = setup();
  const scrolled = [];
  window.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this); };
  const list = Array.from({ length: 30 }, (_, i) => tabs.open(`https://t${i}.test/`));
  scrolled.length = 0;
  tabs.activate(list[29].id);
  assert.ok(scrolled.includes(list[29].el));
});

test('reloading a page keeps its tab title; going to another page clears it until the new one arrives', () => {
  const { window, tabs } = setup();
  const a = tabs.open('https://a.test/x');
  const nav = (url) => { const e = new window.Event('did-navigate'); e.url = url; a.webview.dispatchEvent(e); };
  const title = (t) => { const e = new window.Event('page-title-updated'); e.title = t; a.webview.dispatchEvent(e); };
  nav('https://a.test/x');
  title('Inbox');
  nav('https://a.test/x'); // reload: Chromium doesn't send the same title again
  assert.equal(a.labelEl.textContent, 'Inbox');
  nav('https://a.test/y');
  assert.equal(a.labelEl.textContent, 'a.test');
  title('Y page');
  a.url = 'https://a.test/z'; // the address bar records where the tab is going first
  nav('https://a.test/z');
  assert.equal(a.labelEl.textContent, 'a.test', 'not the title of the page before');
});

test('moveTab drags a tab into a group, out of it, and an emptied group disappears', () => {
  const { tabs, names } = setup();
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((x) => tabs.open(`https://${x}.test/`));
  const g = tabs.createGroup([c.id, d.id], { name: 'G' });
  tabs.moveTab(a.id, 2, g.id); // between c and d (index in the order without a)
  assert.deepEqual(names(), ['b.test', '[G]', 'c.test', 'a.test', 'd.test', 'e.test', '+']);
  tabs.moveTab(c.id, 4, null); // after e, out of G
  assert.deepEqual(names(), ['b.test', '[G]', 'a.test', 'd.test', 'e.test', 'c.test', '+']);
  tabs.moveTab(a.id, 0, null);
  tabs.moveTab(d.id, 0, null);
  assert.equal(tabs.groups().length, 0);
  assert.deepEqual(names(), ['d.test', 'a.test', 'b.test', 'e.test', 'c.test', '+']);
});

test('moveGroup moves all its tabs as a block; the shown tab dragged into a collapsed group opens it', () => {
  const { tabs, names } = setup();
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => tabs.open(`https://${x}.test/`));
  const g = tabs.createGroup([a.id, b.id], { name: 'G' });
  tabs.moveGroup(g.id, 2); // after c and d
  assert.deepEqual(names(), ['c.test', 'd.test', '[G]', 'a.test', 'b.test', '+']);
  tabs.updateGroup(g.id, { collapsed: true });
  tabs.activate(c.id);
  tabs.moveTab(c.id, 3, g.id);
  assert.equal(tabs.groups()[0].collapsed, false);
  assert.equal(c.el.hidden, false);
});

test('a tab shows its site icon, and null removes it', () => {
  const { tabs } = setup();
  const a = tabs.open('https://a.test/');
  tabs.setFavicon(a.id, 'data:image/png;base64,AAAA');
  const img = a.el.querySelector('img.btab-icon');
  assert.ok(img);
  assert.equal(img.getAttribute('src'), 'data:image/png;base64,AAAA');
  tabs.setFavicon(a.id, null);
  assert.equal(a.el.querySelector('img.btab-icon'), null);
});

test('a tab playing sound shows 🔊; clicking it mutes the tab (🔇) without switching to it, and it stays muted', () => {
  const { window, tabs } = setup();
  const a = tabs.open('https://a.test/');
  const b = tabs.open('https://b.test/');
  const muted = [];
  a.webview.setAudioMuted = (m) => muted.push(m);
  const sound = () => a.el.querySelector('.btab-sound');
  assert.equal(sound().hidden, true);
  tabs.setAudible(a.id, true);
  assert.equal(sound().hidden, false);
  assert.equal(sound().textContent, '🔊');
  sound().click();
  assert.deepEqual(muted, [true]);
  assert.equal(sound().textContent, '🔇');
  assert.equal(tabs.active().id, b.id, 'the click did not switch tabs');
  tabs.setAudible(a.id, false);
  assert.equal(sound().hidden, false, 'a muted tab keeps showing 🔇');
  const e = new window.Event('did-navigate'); e.url = 'https://a.test/next'; a.webview.dispatchEvent(e);
  assert.equal(sound().textContent, '🔇');
  sound().click();
  assert.deepEqual(muted, [true, false]);
  assert.equal(sound().hidden, true);
});

test('duplicate opens the same page right after the tab, in its group, and shows it', () => {
  const { tabs, names } = setup();
  const [a, b, c] = ['a', 'b', 'c'].map((x) => tabs.open(`https://${x}.test/`));
  const g = tabs.createGroup([a.id, b.id], { name: 'G' });
  const d = tabs.duplicate(a.id);
  assert.equal(d.url, 'https://a.test/');
  assert.equal(d.group, g.id);
  assert.equal(tabs.active().id, d.id);
  assert.deepEqual(names(), ['[G]', 'a.test', 'a.test', 'b.test', 'c.test', '+']);
});

test('closeOthers leaves only that tab; closeRight closes the tabs after it; reopen goes newest first', () => {
  const { tabs, names } = setup();
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => tabs.open(`https://${x}.test/`));
  tabs.closeRight(b.id);
  assert.deepEqual(names(), ['a.test', 'b.test', '+']);
  assert.equal(tabs.reopen().url, 'https://d.test/');
  tabs.closeOthers(b.id);
  assert.deepEqual(names(), ['b.test', '+']);
  assert.equal(tabs.active().id, b.id);
});

test('closed tabs and whole groups are listed newest first, and a group comes back as a group', () => {
  const { tabs, names } = setup();
  const [a, b, c, x] = ['a', 'b', 'c', 'x'].map((n) => tabs.open(`https://${n}.test/`));
  tabs.open('about:blank');
  const g = tabs.createGroup([b.id, c.id], { name: 'Bills', color: 'pink' });
  tabs.close(a.id);
  tabs.closeGroup(g.id);
  const list = tabs.closedList();
  assert.deepEqual(list.map((e) => e.kind), ['group', 'tab'], 'one entry for the whole group');
  assert.equal(list[0].name, 'Bills');
  assert.deepEqual(list[0].tabs.map((t) => t.url), ['https://b.test/', 'https://c.test/']);
  assert.equal(list[1].url, 'https://a.test/');
  assert.ok(Number.isFinite(list[0].closedAt));
  tabs.reopenClosed(list[0].id);
  const back = tabs.groups().find((gr) => gr.name === 'Bills');
  assert.ok(back);
  assert.equal(back.color, 'pink');
  assert.deepEqual(tabs.groupTabs(back.id).map((t) => t.url), ['https://b.test/', 'https://c.test/']);
  assert.deepEqual(tabs.closedList().map((e) => e.kind), ['tab']);
  assert.equal(tabs.reopen().url, 'https://a.test/', 'Ctrl+Shift+T: the newest left');
  assert.deepEqual(tabs.closedList(), []);
  void x; void names;
});

test('the closed list keeps 25 entries and only web pages', () => {
  const { tabs } = setup();
  tabs.close(tabs.open('about:blank').id);
  for (let i = 0; i < 30; i++) tabs.close(tabs.open(`https://p${i}.test/`).id);
  const list = tabs.closedList();
  assert.equal(list.length, 25);
  assert.equal(list[0].url, 'https://p29.test/');
});

test('Close other tabs / Close tabs to the right close whole groups like Close group (one entry, no shrinking reports)', () => {
  const { tabs } = setup();
  const [x, a, b, c, y] = ['x', 'a', 'b', 'c', 'y'].map((n) => tabs.open(`https://${n}.test/`));
  const g = tabs.createGroup([a.id, b.id, c.id], { name: 'Bills', color: 'pink' });
  const reports = [];
  tabs.onGroupChange((group, list) => { if (group.id === g.id) reports.push(list.length); });
  tabs.closeOthers(x.id);
  assert.deepEqual(reports, [0], 'the group reports once, when it is gone');
  const list = tabs.closedList();
  assert.deepEqual(list.map((e) => e.kind).sort(), ['group', 'tab']);
  assert.equal(list.find((e) => e.kind === 'group').tabs.length, 3);
  void y;
});

test('reopenClosed takes the entry\'s id, so a list that changed meanwhile still reopens the right one', () => {
  const { tabs } = setup();
  const [a, b, c] = ['a', 'b', 'c'].map((n) => tabs.open(`https://${n}.test/`));
  tabs.close(a.id);
  const shown = tabs.closedList(); // the pop-over was drawn now: [a]
  tabs.close(b.id); // then another tab was closed: [b, a]
  const back = tabs.reopenClosed(shown[0].id);
  assert.equal(back.url, 'https://a.test/');
  assert.deepEqual(tabs.closedList().map((e) => e.url), ['https://b.test/']);
  void c;
});
