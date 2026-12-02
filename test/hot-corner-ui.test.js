const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { cornerLabel, createCornerSetting } = require('../renderer/hot-corner-ui');

test('cornerLabel names the corner, or off', () => {
  assert.equal(cornerLabel(null), 'off');
  assert.equal(cornerLabel('top-left'), '↖ top left');
  assert.equal(cornerLabel('top-right'), '↗ top right');
  assert.equal(cornerLabel('bottom-left'), '↙ bottom left');
  assert.equal(cornerLabel('bottom-right'), '↘ bottom right');
});

function setup({ saved = null, setResult } = {}) {
  const { window } = new JSDOM('<!doctype html><body><button id="b"></button><div id="p" hidden></div></body>');
  const document = window.document;
  const calls = [];
  const notices = [];
  const api = {
    get: async () => saved,
    set: async (c) => { calls.push(c); return setResult || { ok: true, corner: c }; },
  };
  const ready = createCornerSetting({ button: document.getElementById('b'), pop: document.getElementById('p'), api, notify: (t) => notices.push(t) });
  return { document, calls, notices, ready, button: document.getElementById('b'), pop: document.getElementById('p') };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('createCornerSetting: shows the saved corner and opens a menu of five choices', async () => {
  const s = setup({ saved: 'bottom-left' });
  await s.ready;
  assert.match(s.button.textContent, /Hide corner: ↙ bottom left/);
  assert.equal(s.button.getAttribute('aria-pressed'), 'true');
  s.button.click();
  assert.equal(s.pop.hidden, false);
  const items = [...s.pop.querySelectorAll('button')];
  assert.equal(items.length, 5);
  assert.ok(items.find((b) => b.getAttribute('aria-checked') === 'true').textContent.startsWith('↙ bottom left'));
});

test('createCornerSetting: picking a corner saves it, closes the menu and shows it', async () => {
  const s = setup();
  await s.ready;
  assert.match(s.button.textContent, /Hide corner: off/);
  assert.equal(s.button.getAttribute('aria-pressed'), 'false');
  s.button.click();
  [...s.pop.querySelectorAll('button')].find((b) => b.textContent.startsWith('↘ bottom right')).click();
  await tick();
  assert.deepEqual(s.calls, ['bottom-right']);
  assert.equal(s.pop.hidden, true);
  assert.match(s.button.textContent, /Hide corner: ↘ bottom right/);
  assert.match(s.notices[0], /bottom right/);
});

test('createCornerSetting: a failed save keeps the old choice and says why', async () => {
  const s = setup({ saved: 'top-left', setResult: { ok: false, error: 'disk full' } });
  await s.ready;
  s.button.click();
  [...s.pop.querySelectorAll('button')].find((b) => b.textContent === 'Off').click();
  await tick();
  assert.match(s.button.textContent, /↖ top left/);
  assert.match(s.notices[0], /disk full/);
});

test('createCornerSetting: the menu says what Windows puts in each corner', async () => {
  const s = setup();
  await s.ready;
  s.button.click();
  const text = s.pop.textContent;
  assert.match(text, /Start/);
  assert.match(text, /Show desktop/);
  assert.match(text, /close button/);
});

test('createCornerSetting: Esc closes the menu and focus goes back to the button', async () => {
  const s = setup();
  await s.ready;
  s.button.click();
  s.pop.querySelector('button').focus();
  s.document.dispatchEvent(new s.document.defaultView.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(s.pop.hidden, true);
  assert.equal(s.document.activeElement, s.button);
});

test('createCornerSetting: arrow keys move between the choices', async () => {
  const s = setup({ saved: 'top-left' });
  await s.ready;
  s.button.click();
  const items = [...s.pop.querySelectorAll('button')];
  assert.equal(s.document.activeElement, items[1]); // the chosen one
  s.pop.dispatchEvent(new s.document.defaultView.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(s.document.activeElement, items[2]);
  s.pop.dispatchEvent(new s.document.defaultView.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  s.pop.dispatchEvent(new s.document.defaultView.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  assert.equal(s.document.activeElement, items[0]);
});

test('createCornerSetting: focus moving elsewhere (a click in a page) closes the menu', async () => {
  const s = setup();
  await s.ready;
  s.button.click();
  const other = s.document.createElement('input');
  s.document.body.append(other);
  other.focus();
  assert.equal(s.pop.hidden, true);
});

test('createCornerSetting: a save that throws or a load that fails is handled, one full stop', async () => {
  const { window } = new JSDOM('<!doctype html><body><button id="b"></button><div id="p" hidden></div></body>');
  const d = window.document;
  const notices = [];
  const api = { get: async () => { throw new Error('nope'); }, set: async () => { throw new Error('Encryption unavailable: not saved.'); } };
  await createCornerSetting({ button: d.getElementById('b'), pop: d.getElementById('p'), api, notify: (t) => notices.push(t) });
  assert.match(d.getElementById('b').textContent, /off/);
  d.getElementById('b').click();
  [...d.getElementById('p').querySelectorAll('button')][1].click();
  await tick();
  assert.equal(notices[0], 'Hide corner not changed: Encryption unavailable: not saved.');
});
