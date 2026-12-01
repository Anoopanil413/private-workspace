const test = require('node:test');
const assert = require('node:assert/strict');
const { faviconOk, audioLabel, FAVICON_MAX } = require('../renderer/tab-media');

test('faviconOk accepts small bitmap images only (no SVG: it can carry script)', () => {
  assert.equal(FAVICON_MAX, 64 * 1024);
  assert.equal(faviconOk({ contentType: 'image/png', size: 2048 }), true);
  assert.equal(faviconOk({ contentType: 'image/x-icon; charset=binary', size: 1150 }), true);
  assert.equal(faviconOk({ contentType: 'image/svg+xml', size: 300 }), false);
  assert.equal(faviconOk({ contentType: 'text/html', size: 300 }), false);
  assert.equal(faviconOk({ contentType: 'image/png', size: 70 * 1024 }), false);
  assert.equal(faviconOk({ contentType: '', size: 10 }), false);
  assert.equal(faviconOk({ contentType: 'image/png', size: 0 }), false);
});

test('audioLabel: 🔊 while playing, 🔇 when muted, nothing when silent', () => {
  assert.equal(audioLabel({ audible: true, muted: false }), '🔊');
  assert.equal(audioLabel({ audible: true, muted: true }), '🔇');
  assert.equal(audioLabel({ audible: false, muted: true }), '🔇');
  assert.equal(audioLabel({ audible: false, muted: false }), '');
});
