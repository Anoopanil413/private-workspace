const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { selectionMenu, createMenu } = require('../renderer/context-menu');

const recent = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `n${n}`, title: `Note ${n}` }));
const real = (items) => items.filter((i) => !i.separator);

test('selectionMenu is empty without selected text', () => {
  assert.deepEqual(selectionMenu({ selectionText: '', sideNote: null, recent }), []);
  assert.deepEqual(selectionMenu({ selectionText: '   ', sideNote: null, recent }), []);
});

test('selectionMenu: Copy, then Add to note with the 5 newest notes and a new note', () => {
  const items = real(selectionMenu({ selectionText: 'hi', sideNote: null, recent }));
  assert.equal(items[0].label, 'Copy');
  assert.equal(items[0].action, 'copy');
  assert.equal(items[1].label, 'Add to note');
  const sub = real(items[1].items);
  assert.deepEqual(sub.map((i) => i.noteId), ['n1', 'n2', 'n3', 'n4', 'n5', null]);
  assert.equal(sub[5].label, '＋ New note');
  assert.ok(sub.every((i) => i.action === 'add'));
});

test('selectionMenu puts the note open beside the page first, and does not list it twice', () => {
  const items = real(selectionMenu({ selectionText: 'hi', sideNote: { id: 'n2', title: 'Note 2' }, recent }));
  assert.equal(items[1].label, 'Add to "Note 2"');
  assert.equal(items[1].noteId, 'n2');
  assert.equal(items[1].action, 'add');
  const sub = real(items[2].items);
  assert.deepEqual(sub.map((i) => i.noteId), ['n1', 'n3', 'n4', 'n5', 'n6', null]);
});

test('selectionMenu shortens long note titles', () => {
  const items = real(selectionMenu({ selectionText: 'hi', sideNote: { id: 'x', title: 'y'.repeat(80) }, recent: [] }));
  assert.ok(items[1].label.length <= 50);
  assert.ok(items[1].label.endsWith('…"'));
});

test('createMenu shows items, picks with a click or Enter, and closes with Escape', () => {
  const { window } = new JSDOM('<!doctype html><body><div id="m" hidden></div></body>');
  const root = window.document.getElementById('m');
  const menu = createMenu(root);
  const picked = [];
  const items = [{ label: 'Copy', action: 'copy' }, { separator: true }, { label: 'More', items: [{ label: 'Deep', action: 'deep' }] }];
  menu.show(items, 10, 20, (item) => picked.push(item.action));
  assert.equal(root.hidden, false);
  const buttons = [...root.querySelectorAll('button')];
  assert.deepEqual(buttons.map((b) => b.textContent.replace(/\s*▸$/, '')), ['Copy', 'More', 'Deep']);
  buttons[0].click();
  assert.deepEqual(picked, ['copy']);
  assert.equal(root.hidden, true, 'a pick closes the menu');

  menu.show(items, 10, 20, (item) => picked.push(item.action));
  root.querySelectorAll('button')[2].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepEqual(picked, ['copy', 'deep']);

  menu.show(items, 10, 20, () => picked.push('x'));
  root.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(root.hidden, true);
  assert.deepEqual(picked, ['copy', 'deep']);
});

// ---- pageMenu: every right-click on a page (Electron's ContextMenuParams) ----
const { pageMenu } = require('../renderer/context-menu');
const flags = (over = {}) => ({ canUndo: true, canRedo: true, canCut: true, canCopy: true, canPaste: true, canSelectAll: true, ...over });
const params = (over = {}) => ({
  x: 1, y: 1, linkURL: '', srcURL: '', mediaType: 'none', isEditable: false, selectionText: '',
  misspelledWord: '', dictionarySuggestions: [], editFlags: flags(), ...over,
});
const ctx = (over = {}) => ({ sideNote: null, recent: [], canGoBack: true, canGoForward: true, ...over });
const labels = (items) => items.filter((i) => !i.separator).map((i) => i.label);
const byLabel = (items, label) => items.find((i) => i.label === label);

test('pageMenu: a text box gets the editing items, off when the field says so', () => {
  const items = pageMenu(params({ isEditable: true, editFlags: flags({ canCut: false, canCopy: false, canUndo: false }) }), ctx());
  assert.deepEqual(labels(items), ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Paste as plain text', 'Select all']);
  assert.equal(byLabel(items, 'Cut').disabled, true);
  assert.equal(byLabel(items, 'Copy').disabled, true);
  assert.equal(byLabel(items, 'Undo').disabled, true);
  assert.equal(byLabel(items, 'Paste').disabled, undefined);
  assert.deepEqual(items.filter((i) => !i.separator).map((i) => i.action), ['undo', 'redo', 'cut', 'copy', 'paste', 'paste-plain', 'select-all']);
});

test('pageMenu: selected text in a text box can also go to a note', () => {
  const items = pageMenu(params({ isEditable: true, selectionText: 'hello' }), ctx());
  assert.ok(labels(items).includes('Add to note'));
  assert.equal(labels(items)[0], 'Undo');
});

test('pageMenu: a misspelled word starts with its suggestions, or says there are none', () => {
  const items = pageMenu(params({ isEditable: true, misspelledWord: 'teh', dictionarySuggestions: ['the', 'ten'] }), ctx());
  assert.deepEqual(items.slice(0, 3).map((i) => i.separator ? '—' : `${i.label}:${i.action}:${i.word}`), ['the:spell:the', 'ten:spell:ten', '—']);
  const none = pageMenu(params({ isEditable: true, misspelledWord: 'qzxv', dictionarySuggestions: [] }), ctx());
  assert.equal(none[0].label, 'No spelling suggestions');
  assert.equal(none[0].disabled, true);
});

test('pageMenu: a web link can open in a new tab and be copied; other links can only be copied', () => {
  const items = pageMenu(params({ linkURL: 'https://x.test/a' }), ctx());
  assert.deepEqual(labels(items), ['Open link in new tab', 'Copy link address']);
  assert.equal(byLabel(items, 'Open link in new tab').url, 'https://x.test/a');
  assert.equal(byLabel(items, 'Copy link address').action, 'copy-link');
  assert.deepEqual(labels(pageMenu(params({ linkURL: 'mailto:a@b.test' }), ctx())), ['Copy link address']);
});

test('pageMenu: an image gets open, copy, copy address and save; a linked image gets both sets', () => {
  const img = params({ mediaType: 'image', srcURL: 'https://x.test/p.png' });
  assert.deepEqual(labels(pageMenu(img, ctx())), ['Open image in new tab', 'Copy image', 'Copy image address', 'Save image', 'Add image to note']);
  const linked = pageMenu({ ...img, linkURL: 'https://x.test/a' }, ctx());
  assert.deepEqual(labels(linked), ['Open link in new tab', 'Copy link address', 'Open image in new tab', 'Copy image', 'Copy image address', 'Save image', 'Add image to note']);
  assert.deepEqual(labels(pageMenu(params({ mediaType: 'image', srcURL: 'data:image/png;base64,AAA' }), ctx())), ['Copy image', 'Add image to note'],
    'a data: image can only be copied');
});

test('pageMenu: empty page space gives Back, Forward, Reload; off when there is nowhere to go', () => {
  const items = pageMenu(params(), ctx({ canGoBack: false, canGoForward: true }));
  assert.deepEqual(labels(items), ['Back', 'Forward', 'Reload']);
  assert.equal(byLabel(items, 'Back').disabled, true);
  assert.equal(byLabel(items, 'Forward').disabled, undefined);
});

test('pageMenu: selected page text keeps Copy and Add to note, with no separator at either end', () => {
  const items = pageMenu(params({ selectionText: 'hi' }), ctx());
  assert.deepEqual(labels(items), ['Copy', 'Add to note']);
  assert.ok(!items[0].separator && !items.at(-1).separator);
});

test('createMenu draws disabled items greyed out and never picks them', () => {
  const { window } = new JSDOM('<!doctype html><body><div id="m" hidden></div></body>');
  const root = window.document.getElementById('m');
  const menu = createMenu(root);
  const picked = [];
  menu.show([{ label: 'Back', action: 'back', disabled: true }, { label: 'Reload', action: 'reload' }], 1, 1, (i) => picked.push(i.action));
  const [back, reload] = root.querySelectorAll('button');
  assert.equal(back.getAttribute('aria-disabled'), 'true');
  back.click();
  assert.deepEqual(picked, []);
  assert.equal(root.hidden, false);
  reload.click();
  assert.deepEqual(picked, ['reload']);
});

test('pageMenu: no "Add to note" in a password field', () => {
  const items = pageMenu(params({ isEditable: true, selectionText: 'secret', formControlType: 'input-password' }), ctx());
  assert.ok(!labels(items).includes('Add to note'));
  assert.ok(!items.some((i) => i.action === 'add'));
});

test('createMenu: the first enabled item gets focus, and arrow keys skip greyed-out items', () => {
  const { window } = new JSDOM('<!doctype html><body><div id="m" hidden></div></body>');
  const root = window.document.getElementById('m');
  const menu = createMenu(root);
  menu.show([
    { label: 'No spelling suggestions', disabled: true },
    { separator: true },
    { label: 'Undo', action: 'undo', disabled: true },
    { label: 'Cut', action: 'cut' },
    { label: 'Copy', action: 'copy', disabled: true },
    { label: 'Paste', action: 'paste' },
  ], 1, 1, () => {});
  const focused = () => window.document.activeElement.textContent;
  assert.equal(focused(), 'Cut');
  const press = (key) => window.document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
  press('ArrowDown');
  assert.equal(focused(), 'Paste');
  press('ArrowDown');
  assert.equal(focused(), 'Cut', 'wraps round, still skipping greyed-out items');
  press('ArrowUp');
  assert.equal(focused(), 'Paste');
});

test('pageMenu: a video offers picture-in-picture (or leaving it) and, for a web source, its address', () => {
  const video = params({ mediaType: 'video', srcURL: 'https://v.test/clip.mp4' });
  const items = pageMenu(video, ctx({ pipAllowed: true }));
  assert.deepEqual(labels(items), ['Picture in picture', 'Copy video address']);
  assert.equal(byLabel(items, 'Picture in picture').action, 'pip');
  assert.equal(byLabel(items, 'Copy video address').action, 'copy-link');
  assert.deepEqual(labels(pageMenu(video, ctx({ inPip: true, pipAllowed: true }))), ['Leave picture in picture', 'Copy video address']);
  assert.deepEqual(labels(pageMenu(params({ mediaType: 'video', srcURL: 'blob:https://v.test/123' }), ctx({ pipAllowed: true }))), ['Picture in picture']);
  // the floating window couldn't be protected from capture: not offered
  assert.deepEqual(labels(pageMenu(video, ctx({ pipAllowed: false }))), ['Copy video address']);
});

test('pageMenu: an image can be added to a note: the note beside the page, recent notes, or a new one', () => {
  const img = params({ mediaType: 'image', srcURL: 'https://x.test/p.png' });
  const items = pageMenu(img, ctx({ sideNote: { id: 'n2', title: 'Flat' }, recent: [{ id: 'n1', title: 'One' }, { id: 'n2', title: 'Flat' }] }));
  assert.deepEqual(labels(items), ['Open image in new tab', 'Copy image', 'Copy image address', 'Save image', 'Add image to "Flat"', 'Add image to note']);
  const sub = byLabel(items, 'Add image to note').items.filter((i) => !i.separator);
  assert.deepEqual(sub.map((i) => `${i.action}:${i.noteId}`), ['add-image:n1', 'add-image:null']);
  assert.equal(byLabel(items, 'Add image to "Flat"').action, 'add-image');
});

test('pageMenu: no "Add image to note" for blob: images (the app can\'t fetch those)', () => {
  const items = pageMenu(params({ mediaType: 'image', srcURL: 'blob:https://x.test/123' }), ctx());
  assert.deepEqual(labels(items), ['Copy image']);
});
