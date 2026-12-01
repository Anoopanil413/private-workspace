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

test('faviconCandidates: web or data: bitmap icons, in order, skipping SVGs, at most 3', () => {
  const { faviconCandidates } = require('../renderer/tab-media');
  assert.deepEqual(faviconCandidates([
    'https://github.com/favicon.svg', 'data:image/svg+xml;base64,AAA', 'chrome://x', 'https://github.com/favicon.png',
    'data:image/png;base64,AAA', 'https://x.test/a.ico', 'https://x.test/b.ico',
  ]), ['https://github.com/favicon.png', 'data:image/png;base64,AAA', 'https://x.test/a.ico']);
  assert.deepEqual(faviconCandidates(['https://x.test/icon.SVG?v=2']), []);
  assert.deepEqual(faviconCandidates(null), []);
});
