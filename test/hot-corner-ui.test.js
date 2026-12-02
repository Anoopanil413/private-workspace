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
  assert.equal(items.find((b) => b.getAttribute('aria-checked') === 'true').textContent, '↙ bottom left');
});

test('createCornerSetting: picking a corner saves it, closes the menu and shows it', async () => {
  const s = setup();
  await s.ready;
  assert.match(s.button.textContent, /Hide corner: off/);
  assert.equal(s.button.getAttribute('aria-pressed'), 'false');
  s.button.click();
  [...s.pop.querySelectorAll('button')].find((b) => b.textContent === '↘ bottom right').click();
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
