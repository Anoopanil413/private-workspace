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

test('mediaKinds: what a media request asks for', () => {
  assert.deepEqual(mediaKinds({ mediaTypes: ['video', 'audio'] }), ['camera', 'microphone']);
  assert.deepEqual(mediaKinds({ mediaTypes: ['audio'] }), ['microphone']);

});

test('hostOf: web pages only', () => {
  assert.equal(hostOf('https://Meet.example.com/abc'), 'meet.example.com');
  assert.equal(hostOf('http://localhost:3000/'), 'localhost');
  assert.equal(hostOf('file:///C:/x'), null);
  assert.equal(hostOf(''), null);
});

test('mediaKinds: only real camera/microphone requests; empty or unknown types (screen capture) give nothing', () => {
  assert.deepEqual(mediaKinds({ mediaTypes: [] }), [], 'desktop capture arrives with no media types');
  assert.deepEqual(mediaKinds(undefined), []);
  assert.deepEqual(mediaKinds({ mediaTypes: ['video', 'screen'] }), []);
});

test('requestHost: the frame that asks (securityOrigin), never the tab around it', () => {
  const { requestHost } = require('../lib/site-perms');
  assert.equal(requestHost({ requestingUrl: 'about:blank', securityOrigin: 'http://localhost:64180/' }), 'localhost');
  assert.equal(requestHost({ requestingUrl: 'blob:http://ads.test/1', securityOrigin: 'http://ads.test/' }), 'ads.test');
  assert.equal(requestHost({ requestingUrl: 'https://meet.example.com/x', securityOrigin: 'https://meet.example.com/' }), 'meet.example.com');
  assert.equal(requestHost({ requestingUrl: 'https://meet.example.com/x' }), 'meet.example.com');
  assert.equal(requestHost({ requestingUrl: 'about:blank' }), null);
  assert.equal(requestHost({ securityOrigin: 'null' }), null);
});

test('mediaVerdict: refuse anything but camera/mic from a web origin; allow what was allowed; otherwise ask', () => {
  const { mediaVerdict } = require('../lib/site-perms');
  assert.equal(mediaVerdict({ kinds: [], host: 'meet.test', allowed: true }), 'refuse', 'screen capture, even on an allowed site');
  assert.equal(mediaVerdict({ kinds: ['camera'], host: null, allowed: false }), 'refuse');
  assert.equal(mediaVerdict({ kinds: ['camera', 'microphone'], host: 'meet.test', allowed: true }), 'allow');
  assert.equal(mediaVerdict({ kinds: ['microphone'], host: 'meet.test', allowed: false }), 'ask');
});
