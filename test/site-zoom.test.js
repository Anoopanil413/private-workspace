const test = require('node:test');
const assert = require('node:assert/strict');
const { validateZoomPrefs, emptyZoomPrefs, zoomFor, setSiteZoom } = require('../lib/site-zoom');

test('validateZoomPrefs turns garbage into an empty list', () => {
  for (const bad of [null, 'x', {}, { version: 2, sites: {} }, { version: 1, sites: 'no' }]) {
    assert.deepEqual(validateZoomPrefs(bad), emptyZoomPrefs(), JSON.stringify(bad));
  }
});

test('validateZoomPrefs drops bad hosts and zooms outside 25-500 %, and keeps at most 1000 sites', () => {
  const v = validateZoomPrefs({ version: 1, sites: { 'Docs.Example.com': 1.25, 'bad host': 1.5, 'tiny.test': 0.1, 'huge.test': 9, 'nan.test': 'x', 'same.test': 1 } });
  assert.deepEqual(v, { version: 1, sites: { 'docs.example.com': 1.25 } });
  const many = Object.fromEntries(Array.from({ length: 1100 }, (_, i) => [`s${i}.test`, 1.1]));
  assert.equal(Object.keys(validateZoomPrefs({ version: 1, sites: many }).sites).length, 1000);
});

test('zoomFor uses the page\'s host; unknown hosts and non-web pages are 100 %', () => {
  const prefs = { version: 1, sites: { 'docs.example.com': 1.25 } };
  assert.equal(zoomFor(prefs, 'https://docs.example.com/a/b?c'), 1.25);
  assert.equal(zoomFor(prefs, 'http://DOCS.example.com:8080/'), 1.25);
  assert.equal(zoomFor(prefs, 'https://other.example.com/'), 1);
  assert.equal(zoomFor(prefs, 'about:blank'), 1);
  assert.equal(zoomFor(prefs, 'not a url'), 1);
});

test('setSiteZoom stores a zoom, 100 % removes it, and the input is left alone', () => {
  const before = emptyZoomPrefs();
  const a = setSiteZoom(before, 'https://docs.example.com/x', 1.25);
  assert.deepEqual(a.sites, { 'docs.example.com': 1.25 });
  assert.deepEqual(before.sites, {});
  const b = setSiteZoom(a, 'https://docs.example.com/y', 1);
  assert.deepEqual(b.sites, {});
  assert.equal(setSiteZoom(a, 'about:blank', 2), a, 'non-web pages change nothing');
  assert.equal(setSiteZoom(a, 'https://x.test/', 99), a, 'out of range changes nothing');
});

test('setSiteZoom keeps the 1000 most recently zoomed sites (the oldest is dropped)', () => {
  let prefs = emptyZoomPrefs();
  for (let i = 0; i < 1000; i++) prefs = setSiteZoom(prefs, `https://s${i}.test/`, 1.1);
  prefs = setSiteZoom(prefs, 'https://s0.test/', 1.25); // s0 zoomed again: now the newest
  prefs = setSiteZoom(prefs, 'https://new.test/', 1.5);
  assert.equal(Object.keys(prefs.sites).length, 1000);
  assert.equal(prefs.sites['new.test'], 1.5);
  assert.equal(prefs.sites['s0.test'], 1.25);
  assert.equal(prefs.sites['s1.test'], undefined, 'the oldest goes');
  assert.deepEqual(validateZoomPrefs(prefs), prefs, 'what is saved is what is kept');
});
