const test = require('node:test');
const assert = require('node:assert/strict');
const { createFullscreenGuard } = require('../renderer/fullscreen');

function setup() {
  const classes = new Set();
  const body = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } };
  const asked = [];
  const guard = createFullscreenGuard({ body, exitPage: (tab) => asked.push(tab.id) });
  return { guard, on: () => classes.has('page-fullscreen'), asked };
}
const a = { id: 'a', crashed: false };
const b = { id: 'b', crashed: false };
const open = (...list) => (t) => list.includes(t);

test('a page entering fullscreen fills the window; leaving undoes it', () => {
  const { guard, on, asked } = setup();
  guard.enter(a);
  assert.equal(on(), true);
  guard.check(a, open(a, b)); // still the shown, open tab
  assert.equal(on(), true);
  guard.leave();
  assert.equal(on(), false);
  assert.deepEqual(asked, []);
});

test('switching to another tab (Ctrl+Tab, Ctrl+T, a click) ends fullscreen and asks the page to leave it', () => {
  const { guard, on, asked } = setup();
  guard.enter(a);
  guard.check(b, open(a, b));
  assert.equal(on(), false);
  assert.deepEqual(asked, ['a']);
});

test('closing or crashing the fullscreen tab ends fullscreen', () => {
  const closed = setup();
  closed.guard.enter(a);
  closed.guard.check(b, open(b)); // a was closed (Ctrl+W)
  assert.equal(closed.on(), false);
  const crashed = setup();
  const c = { id: 'c', crashed: false };
  crashed.guard.enter(c);
  c.crashed = true;
  crashed.guard.check(c, open(c));
  assert.equal(crashed.on(), false);
  assert.equal(crashed.guard.isOn(), false);
});
