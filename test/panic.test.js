const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createPanic } = require('../lib/panic');

function fakeWindow({ visible = true, destroyed = false } = {}) {
  const win = new EventEmitter();
  win.visible = visible;
  win.focused = false;
  win.isDestroyed = () => destroyed;
  win.isVisible = () => win.visible;
  win.hide = () => { if (destroyed) throw new Error('destroyed'); win.visible = false; };
  win.show = () => { if (destroyed) throw new Error('destroyed'); win.visible = true; win.emit('show'); };
  win.focus = () => { win.focused = true; };
  return win;
}

test('toggle hides every visible window and returns true', () => {
  const a = fakeWindow();
  const b = fakeWindow();
  const panic = createPanic(() => [a, b]);
  assert.equal(panic.toggle(), true);
  assert.equal(panic.isHidden(), true);
  assert.equal(a.visible, false);
  assert.equal(b.visible, false);
});

test('second toggle shows only the windows it hid', () => {
  const shown = fakeWindow();
  const alreadyHidden = fakeWindow({ visible: false });
  const panic = createPanic(() => [shown, alreadyHidden]);
  panic.toggle();
  assert.equal(panic.toggle(), false);
  assert.equal(panic.isHidden(), false);
  assert.equal(shown.visible, true);
  assert.equal(shown.focused, true);
  assert.equal(alreadyHidden.visible, false);
});

test('destroyed windows are skipped', () => {
  const dead = fakeWindow({ destroyed: true });
  const live = fakeWindow();
  const panic = createPanic(() => [dead, live]);
  assert.doesNotThrow(() => panic.toggle());
  assert.equal(live.visible, false);
  assert.doesNotThrow(() => panic.toggle());
  assert.equal(live.visible, true);
});

test('adopt hides a window created while hidden and restores it on the next toggle', () => {
  const main = fakeWindow();
  const panic = createPanic(() => [main]);
  panic.toggle();
  const popup = fakeWindow();
  panic.adopt(popup);
  assert.equal(popup.visible, false);
  // Pop-ups show themselves after creation; that first show must be undone.
  popup.show();
  assert.equal(popup.visible, false);
  panic.toggle();
  assert.equal(popup.visible, true);
  assert.equal(main.visible, true);
});

test('adopt does nothing while not hidden', () => {
  const panic = createPanic(() => []);
  const popup = fakeWindow();
  panic.adopt(popup);
  assert.equal(popup.visible, true);
  popup.show();
  assert.equal(popup.visible, true);
});

test('reveal restores hidden windows and does nothing when not hidden', () => {
  const win = fakeWindow();
  const panic = createPanic(() => [win]);
  panic.reveal();
  assert.equal(win.visible, true);
  assert.equal(panic.isHidden(), false);
  panic.toggle();
  panic.reveal();
  assert.equal(win.visible, true);
  assert.equal(panic.isHidden(), false);
});

test('toggle runs onHide after hiding (picture-in-picture closes too), not when restoring', () => {
  const { createPanic } = require('../lib/panic');
  const win = { visible: true, isDestroyed: () => false, isVisible() { return this.visible; }, hide() { this.visible = false; }, show() { this.visible = true; }, focus() {}, setSkipTaskbar() {} };
  let hides = 0;
  const panic = createPanic(() => [win], { onHide: () => hides++ });
  panic.toggle();
  assert.equal(hides, 1);
  panic.toggle();
  assert.equal(hides, 1);
});

test('toggle runs onShow after bringing the windows back', () => {
  const { createPanic } = require('../lib/panic');
  const win = { visible: true, isDestroyed: () => false, isVisible() { return this.visible; }, hide() { this.visible = false; }, show() { this.visible = true; }, focus() {}, setSkipTaskbar() {} };
  const seen = [];
  const panic = createPanic(() => [win], { onHide: () => seen.push('hide'), onShow: () => seen.push('show') });
  panic.toggle();
  panic.toggle();
  assert.deepEqual(seen, ['hide', 'show']);
});

test('a window shown while hidden (the quick note) is hidden by the next press, which keeps the rest hidden', () => {
  const main = fakeWindow();
  const panic = createPanic(() => [main, quick]);
  const quick = fakeWindow({ visible: false });
  panic.toggle();
  quick.show(); // opened on purpose while everything is hidden
  assert.equal(panic.toggle(), true);
  assert.equal(panic.isHidden(), true);
  assert.equal(quick.visible, false);
  assert.equal(main.visible, false);
  // The press after that brings everything back, the quick note too.
  assert.equal(panic.toggle(), false);
  assert.equal(main.visible, true);
  assert.equal(quick.visible, true);
});

test('hide: hides like the panic key and never shows anything', () => {
  const main = fakeWindow();
  const panic = createPanic(() => [main, quick]);
  const quick = fakeWindow({ visible: false });
  assert.equal(panic.hide(), true);
  assert.equal(main.visible, false);
  assert.equal(panic.hide(), true); // already hidden: nothing comes back
  assert.equal(main.visible, false);
  quick.show(); // opened on purpose while hidden
  panic.hide();
  assert.equal(quick.visible, false);
  assert.equal(main.visible, false);
  // The panic key still brings everything back.
  assert.equal(panic.toggle(), false);
  assert.equal(main.visible, true);
  assert.equal(quick.visible, true);
});

test('hide never brings anything back and runs onHide only when it hides', () => {
  const main = fakeWindow();
  const seen = [];
  const panic = createPanic(() => [main], { onHide: () => seen.push('hide'), onShow: () => seen.push('show') });
  panic.hide();
  panic.hide();
  panic.hide();
  assert.deepEqual(seen, ['hide']);
  assert.equal(main.visible, false);
  assert.equal(panic.isHidden(), true);
});

test('startHidden: a window that starts hidden (login start) is shown by the panic key and by reveal', () => {
  const main = fakeWindow({ visible: false });
  const seen = [];
  const panic = createPanic(() => [main], { onShow: () => seen.push('show') });
  panic.startHidden(main);
  assert.equal(panic.isHidden(), true);
  assert.equal(main.visible, false);
  panic.hide(); // the corner while hidden: still nothing shown
  assert.equal(main.visible, false);
  assert.equal(panic.toggle(), false);
  assert.equal(main.visible, true);
  assert.deepEqual(seen, ['show']);
  const other = fakeWindow({ visible: false });
  const p2 = createPanic(() => [other]);
  p2.startHidden(other);
  p2.reveal();
  assert.equal(other.visible, true);
});

test('startHidden: native windows from pages are held hidden too (onHide), as after the panic key', () => {
  const main = fakeWindow({ visible: false });
  const seen = [];
  const panic = createPanic(() => [main], { onHide: () => seen.push('hide'), onShow: () => seen.push('show') });
  panic.startHidden(main);
  panic.toggle();
  assert.deepEqual(seen, ['hide', 'show']);
});
