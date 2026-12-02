const test = require('node:test');
const assert = require('node:assert/strict');
const { cornerAt, createCornerTrigger, validateCorner, CORNERS } = require('../lib/hot-corner');

const one = [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }];
// Two displays side by side, the right one smaller and lower: 1920x1080 then 1280x1024 at x 1920, y 200.
const two = [
  { bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
  { bounds: { x: 1920, y: 200, width: 1280, height: 1024 } },
];

test('cornerAt: each corner of a single display, within 2 px', () => {
  assert.equal(cornerAt({ x: 0, y: 0 }, one, 'top-left'), true);
  assert.equal(cornerAt({ x: 1, y: 1 }, one, 'top-left'), true);
  assert.equal(cornerAt({ x: 1919, y: 0 }, one, 'top-right'), true);
  assert.equal(cornerAt({ x: 0, y: 1079 }, one, 'bottom-left'), true);
  assert.equal(cornerAt({ x: 1919, y: 1079 }, one, 'bottom-right'), true);
  assert.equal(cornerAt({ x: 1917, y: 1077 }, one, 'bottom-right'), true);
});

test('cornerAt: not near the corner, or another corner, or unknown', () => {
  assert.equal(cornerAt({ x: 3, y: 0 }, one, 'top-left'), false);
  assert.equal(cornerAt({ x: 500, y: 500 }, one, 'top-left'), false);
  assert.equal(cornerAt({ x: 0, y: 0 }, one, 'bottom-right'), false);
  assert.equal(cornerAt({ x: 0, y: 0 }, one, 'middle'), false);
  assert.equal(cornerAt({ x: 0, y: 0 }, one, null), false);
});

test('cornerAt: a corner that touches another display does not count', () => {
  // Left display's top-right corner (1919, 0): nothing to its right at y 0 (the right one starts at y 200), so it's outer.
  assert.equal(cornerAt({ x: 1919, y: 0 }, two, 'top-right'), true);
  // Left display's bottom-right (1919, 1079): the right display is next to it, the cursor moves on.
  assert.equal(cornerAt({ x: 1919, y: 1079 }, two, 'bottom-right'), false);
  // Right display's bottom-right and top-left.
  assert.equal(cornerAt({ x: 3199, y: 1223 }, two, 'bottom-right'), true);
  assert.equal(cornerAt({ x: 1920, y: 200 }, two, 'top-left'), false); // the left display is beside it
  // Stacked: the top display's bottom-left touches the one below.
  const stacked = [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { bounds: { x: 0, y: 1080, width: 1920, height: 1080 } }];
  assert.equal(cornerAt({ x: 0, y: 1079 }, stacked, 'bottom-left'), false);
  assert.equal(cornerAt({ x: 0, y: 2159 }, stacked, 'bottom-left'), true);
});

test('createCornerTrigger: fires once after staying 100 ms, again only after leaving', () => {
  const t = createCornerTrigger({ dwellMs: 100 });
  assert.equal(t.update(true, 0), false);
  assert.equal(t.update(true, 50), false);
  assert.equal(t.update(true, 100), true);
  assert.equal(t.update(true, 200), false);
  assert.equal(t.update(true, 900), false);
  assert.equal(t.update(false, 950), false);
  assert.equal(t.update(true, 1000), false);
  assert.equal(t.update(true, 1100), true);
});

test('createCornerTrigger: passing through the corner does not fire', () => {
  const t = createCornerTrigger({ dwellMs: 100 });
  assert.equal(t.update(true, 0), false);
  assert.equal(t.update(true, 60), false);
  assert.equal(t.update(false, 90), false);
  assert.equal(t.update(true, 120), false);
  assert.equal(t.update(true, 200), false);
  assert.equal(t.update(true, 220), true);
});

test('validateCorner: the saved corner, anything else is off', () => {
  assert.deepEqual(validateCorner({ version: 1, corner: 'bottom-left' }), { version: 1, corner: 'bottom-left' });
  assert.deepEqual(validateCorner({ version: 1, corner: null }), { version: 1, corner: null });
  assert.deepEqual(validateCorner({ version: 1, corner: 'middle' }), { version: 1, corner: null });
  assert.deepEqual(validateCorner({ version: 2, corner: 'top-left' }), { version: 1, corner: null });
  assert.deepEqual(validateCorner(null), { version: 1, corner: null });
  assert.deepEqual(CORNERS, ['top-left', 'top-right', 'bottom-left', 'bottom-right']);
});

test('createCornerTrigger: already in the corner when turned on, it must leave first', () => {
  const t = createCornerTrigger({ dwellMs: 100, inCornerNow: true });
  assert.equal(t.update(true, 0), false);
  assert.equal(t.update(true, 500), false);
  assert.equal(t.update(false, 600), false);
  assert.equal(t.update(true, 700), false);
  assert.equal(t.update(true, 800), true);
});

test('cornerAt: a display that starts a pixel or two past the corner still makes it not outer', () => {
  // Right display begins 1 px below the left one's top edge: from (1919, 1) the cursor moves on.
  const near = [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { bounds: { x: 1920, y: 1, width: 1920, height: 1080 } }];
  assert.equal(cornerAt({ x: 1919, y: 0 }, near, 'top-right'), false);
  assert.equal(cornerAt({ x: 1919, y: 1 }, near, 'top-right'), false);
  // Starting 10 px down is far enough: the corner is outer.
  const far = [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { bounds: { x: 1920, y: 10, width: 1920, height: 1080 } }];
  assert.equal(cornerAt({ x: 1919, y: 0 }, far, 'top-right'), true);
});

test('cornerAt: negative coordinates and three displays', () => {
  // A display left of the primary, one above the primary (smaller, centred), and the primary.
  const three = [
    { bounds: { x: -1280, y: 0, width: 1280, height: 1024 } },
    { bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
    { bounds: { x: 320, y: -1080, width: 1280, height: 1080 } },
  ];
  assert.equal(cornerAt({ x: -1280, y: 0 }, three, 'top-left'), true);
  assert.equal(cornerAt({ x: -1280, y: 1023 }, three, 'bottom-left'), true);
  assert.equal(cornerAt({ x: 0, y: 0 }, three, 'top-left'), false); // the left display is beside it
  assert.equal(cornerAt({ x: 1919, y: 0 }, three, 'top-right'), true); // the top one ends at x 1600
  assert.equal(cornerAt({ x: 320, y: -1080 }, three, 'top-left'), true);
  assert.equal(cornerAt({ x: 1599, y: -1 }, three, 'bottom-right'), false); // the primary is below it
});
