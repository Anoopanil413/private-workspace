const test = require('node:test');
const assert = require('node:assert/strict');
const { matchShortcut, nextZoom } = require('../renderer/shortcuts');

// Electron before-input-event style input.
const key = (k, mods = {}) => ({ type: 'keyDown', key: k, control: false, shift: false, alt: false, meta: false, ...mods });
const ctrl = (k, more = {}) => key(k, { control: true, ...more });

test('matchShortcut maps tab shortcuts', () => {
  assert.equal(matchShortcut(ctrl('t')), 'new-tab');
  assert.equal(matchShortcut(ctrl('w')), 'close-tab');
  assert.equal(matchShortcut(ctrl('F4')), 'close-tab');
  assert.equal(matchShortcut(ctrl('T', { shift: true })), 'reopen-tab');
  assert.equal(matchShortcut(ctrl('Tab')), 'next-tab');
  assert.equal(matchShortcut(ctrl('PageDown')), 'next-tab');
  assert.equal(matchShortcut(ctrl('Tab', { shift: true })), 'prev-tab');
  assert.equal(matchShortcut(ctrl('PageUp')), 'prev-tab');
  assert.equal(matchShortcut(ctrl('1')), 'tab-1');
  assert.equal(matchShortcut(ctrl('8')), 'tab-8');
  assert.equal(matchShortcut(ctrl('9')), 'last-tab');
});

test('matchShortcut maps navigation shortcuts', () => {
  assert.equal(matchShortcut(ctrl('l')), 'focus-url');
  assert.equal(matchShortcut(key('d', { alt: true })), 'focus-url');
  assert.equal(matchShortcut(key('F6')), 'focus-url');
  assert.equal(matchShortcut(ctrl('r')), 'reload');
  assert.equal(matchShortcut(key('F5')), 'reload');
  assert.equal(matchShortcut(ctrl('R', { shift: true })), 'hard-reload');
  assert.equal(matchShortcut(ctrl('F5')), 'hard-reload');
  assert.equal(matchShortcut(key('F5', { shift: true })), 'hard-reload');
  assert.equal(matchShortcut(key('ArrowLeft', { alt: true })), 'back');
  assert.equal(matchShortcut(key('ArrowRight', { alt: true })), 'forward');
});

test('matchShortcut maps find, zoom and bookmark', () => {
  assert.equal(matchShortcut(ctrl('f')), 'find');
  assert.equal(matchShortcut(key('F3')), 'find-next');
  assert.equal(matchShortcut(key('F3', { shift: true })), 'find-prev');
  assert.equal(matchShortcut(ctrl('g')), 'find-next');
  assert.equal(matchShortcut(ctrl('G', { shift: true })), 'find-prev');
  assert.equal(matchShortcut(ctrl('=')), 'zoom-in');
  assert.equal(matchShortcut(ctrl('+', { shift: true })), 'zoom-in');
  assert.equal(matchShortcut(ctrl('-')), 'zoom-out');
  assert.equal(matchShortcut(ctrl('0')), 'zoom-reset');
  assert.equal(matchShortcut(ctrl('d')), 'bookmark');
});

test('matchShortcut works with Caps Lock on (upper-case keys without Shift)', () => {
  assert.equal(matchShortcut(ctrl('T')), 'new-tab');
  assert.equal(matchShortcut(ctrl('W')), 'close-tab');
});

test('matchShortcut ignores typing and editing keys', () => {
  for (const input of [key('a'), key('T', { shift: true }), ctrl('c'), ctrl('v'), ctrl('x'), ctrl('z'), ctrl('a'),
    ctrl('Backspace'), ctrl('b'), ctrl('i'), ctrl('u'), key('Tab'), key('Enter'), key('ArrowLeft')]) {
    assert.equal(matchShortcut(input), null, JSON.stringify(input));
  }
});

test('matchShortcut ignores AltGr (Ctrl+Alt) and Windows-key combinations', () => {
  assert.equal(matchShortcut(ctrl('t', { alt: true })), null);
  assert.equal(matchShortcut(ctrl('q', { alt: true })), null);
  assert.equal(matchShortcut(ctrl('t', { meta: true })), null);
});

test('matchShortcut ignores key-up events', () => {
  assert.equal(matchShortcut({ ...ctrl('t'), type: 'keyUp' }), null);
});

test('nextZoom steps through browser zoom levels and stops at the ends', () => {
  assert.equal(nextZoom(1, 1), 1.1);
  assert.equal(nextZoom(1.1, 1), 1.25);
  assert.equal(nextZoom(1, -1), 0.9);
  assert.equal(nextZoom(5, 1), 5);
  assert.equal(nextZoom(0.25, -1), 0.25);
  assert.equal(nextZoom(1.17, 1), 1.25); // between levels: go to the next one up
  assert.equal(nextZoom(1.17, -1), 1.1);
});

test('Ctrl+Shift+N toggles the notes side panel; Ctrl+N alone does nothing', () => {
  assert.equal(matchShortcut(ctrl('N', { shift: true })), 'toggle-notes');
  assert.equal(matchShortcut(ctrl('n')), null);
});

test('shouldStopOnEsc: plain Esc stops a page only while it loads', () => {
  const { shouldStopOnEsc } = require('../renderer/shortcuts');
  assert.equal(shouldStopOnEsc(key('Escape'), true), true);
  assert.equal(shouldStopOnEsc(key('Escape'), false), false, 'a loaded page keeps its Esc');
  assert.equal(shouldStopOnEsc(key('Escape', { shift: true }), true), false);
  assert.equal(shouldStopOnEsc({ ...key('Escape'), type: 'keyUp' }, true), false);
  assert.equal(shouldStopOnEsc(key('x'), true), false);
});

test('zoomActionForWheel: Ctrl + wheel up zooms in, down zooms out (DOM deltaY)', () => {
  const { zoomActionForWheel } = require('../renderer/shortcuts');
  assert.equal(zoomActionForWheel(-120), 'zoom-in');
  assert.equal(zoomActionForWheel(120), 'zoom-out');
  assert.equal(zoomActionForWheel(0), null);
  assert.equal(zoomActionForWheel('x'), null);
});

test('hostEscStops: Esc in the app stops a loading page only when nothing else wants that Esc', () => {
  const { hostEscStops } = require('../renderer/shortcuts');
  const base = { browserShown: true, overlayOpen: false, typing: false, loadingMainFrame: true };
  assert.equal(hostEscStops(base), true);
  assert.equal(hostEscStops({ ...base, overlayOpen: true }), false, 'Esc closes the pop-over only');
  assert.equal(hostEscStops({ ...base, browserShown: false }), false, 'Notes screen: leave the hidden page alone');
  assert.equal(hostEscStops({ ...base, typing: true }), false);
  assert.equal(hostEscStops({ ...base, loadingMainFrame: false }), false);
});

test('createZoomAccumulator: one zoom step per mouse notch, and a touchpad has to travel as far', () => {
  const { createZoomAccumulator } = require('../renderer/shortcuts');
  const z = createZoomAccumulator(100);
  z.add(120); // a mouse notch
  assert.equal(z.take(), true);
  assert.equal(z.take(), false, 'Electron reports the notch twice: the second is ignored');
  for (let i = 0; i < 9; i++) z.add(10); // a touchpad: small steps
  assert.equal(z.take(), false);
  z.add(-15); // direction doesn't matter, distance does
  assert.equal(z.take(), true);
  assert.equal(z.take(), false);
});

test('Ctrl+Shift+S takes a snapshot of the page; Ctrl+S alone does nothing', () => {
  assert.equal(matchShortcut(ctrl('S', { shift: true })), 'snapshot');
  assert.equal(matchShortcut(ctrl('s')), null);
});
