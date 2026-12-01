const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePerms, emptyPerms, permFor, setPerm, mediaKinds, hostOf } = require('../lib/site-perms');

test('validatePerms keeps allowed sites only, with good host names', () => {
  for (const bad of [null, 'x', {}, { version: 2, sites: {} }]) assert.deepEqual(validatePerms(bad), emptyPerms());
  const v = validatePerms({ version: 1, sites: { 'Meet.Example.com': 'allow', 'bad host': 'allow', 'x.test': 'deny', 'y.test': true } });
  assert.deepEqual(v, { version: 1, sites: { 'meet.example.com': 'allow' } });
});

test('permFor and setPerm: allow a site, and null takes it back; the input is left alone', () => {
  const before = emptyPerms();
  const a = setPerm(before, 'meet.example.com', 'allow');
  assert.equal(permFor(a, 'meet.example.com'), 'allow');
  assert.equal(permFor(before, 'meet.example.com'), undefined);
  const b = setPerm(a, 'meet.example.com', null);
  assert.equal(permFor(b, 'meet.example.com'), undefined);
  assert.equal(setPerm(a, 'bad host', 'allow'), a);
});

test('mediaKinds: what a media request asks for (camera, microphone, or both when unsaid)', () => {
  assert.deepEqual(mediaKinds({ mediaTypes: ['video', 'audio'] }), ['camera', 'microphone']);
  assert.deepEqual(mediaKinds({ mediaTypes: ['audio'] }), ['microphone']);
  assert.deepEqual(mediaKinds({ mediaTypes: [] }), ['camera', 'microphone']);
  assert.deepEqual(mediaKinds(undefined), ['camera', 'microphone']);
});

test('hostOf: web pages only', () => {
  assert.equal(hostOf('https://Meet.example.com/abc'), 'meet.example.com');
  assert.equal(hostOf('http://localhost:3000/'), 'localhost');
  assert.equal(hostOf('file:///C:/x'), null);
  assert.equal(hostOf(''), null);
});
