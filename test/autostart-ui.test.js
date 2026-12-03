const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { createAutostartToggle } = require('../renderer/autostart-ui');
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(state, setResult) {
  const { window } = new JSDOM('<!doctype html><body><button id="b"></button></body>');
  const button = window.document.getElementById('b');
  const calls = [];
  const notices = [];
  const ready = createAutostartToggle({
    button,
    api: { get: async () => state, set: async (on) => { calls.push(on); return setResult ? setResult(on) : { available: true, enabled: on }; } },
    notify: (t) => notices.push(t),
  });
  return { button, calls, notices, ready };
}

test('createAutostartToggle: shows on or off, and a click switches it', async () => {
  const s = setup({ available: true, enabled: true });
  await s.ready;
  assert.equal(s.button.getAttribute('aria-pressed'), 'true');
  assert.match(s.button.textContent, /Start with Windows/);
  s.button.click();
  await tick();
  assert.deepEqual(s.calls, [false]);
  assert.equal(s.button.getAttribute('aria-pressed'), 'false');
  assert.match(s.notices[0], /won't start/);
  s.button.click();
  await tick();
  assert.match(s.notices[1], /starts hidden when Windows starts/);
});

test('createAutostartToggle: not available when running from source', async () => {
  const s = setup({ available: false, enabled: false });
  await s.ready;
  assert.equal(s.button.disabled, true);
  assert.match(s.button.title, /installed app/);
});

test('createAutostartToggle: a refused change keeps the shown state and says so', async () => {
  const s = setup({ available: true, enabled: false }, () => ({ available: true, enabled: false }));
  await s.ready;
  s.button.click();
  await tick();
  assert.equal(s.button.getAttribute('aria-pressed'), 'false');
  assert.match(s.notices[0], /could not/);
});
