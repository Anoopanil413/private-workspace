const test = require('node:test');
const assert = require('node:assert/strict');
const { dragRect } = require('../renderer/snapshot');

const bounds = { width: 1000, height: 600 };

test('dragRect: the dragged rectangle, whichever way it was dragged', () => {
  assert.deepEqual(dragRect({ x: 100, y: 50 }, { x: 400, y: 200 }, bounds), { x: 100, y: 50, width: 300, height: 150 });
  assert.deepEqual(dragRect({ x: 400, y: 200 }, { x: 100, y: 50 }, bounds), { x: 100, y: 50, width: 300, height: 150 });
});

test('dragRect: kept inside the page', () => {
  assert.deepEqual(dragRect({ x: -20, y: 500 }, { x: 300, y: 900 }, bounds), { x: 0, y: 500, width: 300, height: 100 });
});

test('dragRect: a click or a tiny drag means the whole visible page (null)', () => {
  assert.equal(dragRect({ x: 100, y: 100 }, { x: 100, y: 100 }, bounds), null);
  assert.equal(dragRect({ x: 100, y: 100 }, { x: 105, y: 300 }, bounds), null);
});
