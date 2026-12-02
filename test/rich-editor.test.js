const test = require('node:test');
const assert = require('node:assert/strict');
const { editorShortcut } = require('../renderer/rich-editor');

// KeyboardEvent-like: `code` is the physical key, so Ctrl+Shift+7 works on any layout.
const k = (code, mods = {}) => ({ code, key: '', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
const ctrl = (code, more = {}) => k(code, { ctrlKey: true, ...more });

test('editorShortcut maps the formatting shortcuts', () => {
  assert.equal(editorShortcut(ctrl('KeyB')), 'bold');
  assert.equal(editorShortcut(ctrl('KeyI')), 'italic');
  assert.equal(editorShortcut(ctrl('KeyU')), 'underline');
  assert.equal(editorShortcut(ctrl('KeyX', { shiftKey: true })), 'strikeThrough');
  assert.equal(editorShortcut(ctrl('Digit7', { shiftKey: true })), 'insertOrderedList');
  assert.equal(editorShortcut(ctrl('Digit8', { shiftKey: true })), 'insertUnorderedList');
  assert.equal(editorShortcut(ctrl('Digit9', { shiftKey: true })), 'checklist');
  assert.equal(editorShortcut(ctrl('KeyE')), 'code');
  assert.equal(editorShortcut(k('Tab', { key: 'Tab' })), 'indent');
  assert.equal(editorShortcut(k('Tab', { key: 'Tab', shiftKey: true })), 'outdent');
});

test('editorShortcut leaves other keys alone', () => {
  for (const e of [ctrl('KeyC'), ctrl('KeyV'), ctrl('KeyZ'), ctrl('KeyX'), ctrl('KeyB', { shiftKey: true }),
    k('KeyB'), ctrl('Digit7'), ctrl('Tab', { key: 'Tab' }), ctrl('KeyB', { altKey: true }), ctrl('KeyB', { metaKey: true })]) {
    assert.equal(editorShortcut(e), null, JSON.stringify(e));
  }
});

test('imageScale: longest side at most maxSide, and no wider than maxWidth when given', () => {
  const { imageScale } = require('../renderer/rich-editor');
  assert.equal(imageScale(800, 400), 1);
  assert.equal(imageScale(3200, 1000), 0.5);
  // A snapshot on a 150 % screen comes back 1.5x as many pixels as the area dragged.
  assert.equal(imageScale(450, 225, { maxWidth: 300 }), 300 / 450);
  assert.equal(imageScale(300, 150, { maxWidth: 300 }), 1);
});
