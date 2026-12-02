const test = require('node:test');
const assert = require('node:assert/strict');
const { routeWindowOpen } = require('../lib/window-routing');

test('routeWindowOpen sends target=_blank and Ctrl+click links to tabs', () => {
  assert.equal(routeWindowOpen({ url: 'https://example.com/a', disposition: 'foreground-tab' }), 'tab');
  assert.equal(routeWindowOpen({ url: 'https://example.com/a', disposition: 'background-tab' }), 'tab');
});

test('routeWindowOpen keeps window.open with features as a popup (sign-in windows need window.opener)', () => {
  assert.equal(routeWindowOpen({ url: 'https://accounts.google.com/o/oauth2/auth', disposition: 'new-window' }), 'popup');
  assert.equal(routeWindowOpen({ url: 'https://example.com', disposition: 'other' }), 'popup');
});

test('about:blank always opens as a popup, since its opener writes into it', () => {
  assert.equal(routeWindowOpen({ url: 'about:blank', disposition: 'foreground-tab' }), 'popup');
});

test('routeWindowOpen denies links that would open another app', () => {
  assert.equal(routeWindowOpen({ url: 'mailto:a@b.c', disposition: 'foreground-tab' }), 'deny');
  assert.equal(routeWindowOpen({ url: 'whatsapp://send?text=hi', disposition: 'new-window' }), 'deny');
  assert.equal(routeWindowOpen({ url: 'file:///C:/Windows/win.ini', disposition: 'foreground-tab' }), 'deny');
});

test('blob: files a page made (e.g. PDFs) open in a protected popup, not denied', () => {
  assert.equal(routeWindowOpen({ url: 'blob:https://app.example.com/1f2e-3d4c', disposition: 'foreground-tab' }), 'popup');
  assert.equal(routeWindowOpen({ url: 'blob:http://127.0.0.1:8080/abc', disposition: 'new-window' }), 'popup');
  assert.equal(routeWindowOpen({ url: 'blob:null/abc', disposition: 'foreground-tab' }), 'deny');
});

test('a form posting to a new window stays a popup so the POST body is kept', () => {
  assert.equal(routeWindowOpen({ url: 'https://bank.test/sso', disposition: 'foreground-tab', postBody: { data: [] } }), 'popup');
});

test('a link with a named target (target="results", the common target="blank") goes to a tab, as in Chrome', () => {
  assert.equal(routeWindowOpen({ url: 'https://shop.test/item', disposition: 'foreground-tab', frameName: 'results' }), 'tab');
  assert.equal(routeWindowOpen({ url: 'https://shop.test/item', disposition: 'foreground-tab', frameName: 'blank' }), 'tab');
  assert.equal(routeWindowOpen({ url: 'https://shop.test/item', disposition: 'background-tab', frameName: 'results' }), 'tab');
  // With a size it's a pop-up window, named or not (sign-in windows).
  assert.equal(routeWindowOpen({ url: 'https://idp.test/auth', disposition: 'new-window', frameName: 'auth' }), 'popup');
  assert.equal(routeWindowOpen({ url: 'https://example.com', disposition: 'foreground-tab', frameName: '_blank' }), 'tab');
  assert.equal(routeWindowOpen({ url: 'https://example.com', disposition: 'foreground-tab', frameName: '' }), 'tab');
});

test('tabName: the name a link opens its tab under, so the same name reuses that tab', () => {
  const { tabName } = require('../lib/window-routing');
  assert.equal(tabName('results'), 'results');
  assert.equal(tabName('blank'), 'blank');
  assert.equal(tabName(''), null);
  assert.equal(tabName('_blank'), null);
  assert.equal(tabName('_BLANK'), null);
  assert.equal(tabName(undefined), null);
});
