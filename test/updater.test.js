const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdater } = require('../lib/updater');

// Stand-in for electron-updater's autoUpdater.
function fakeAutoUpdater({ failChecks = false } = {}) {
  const au = new EventEmitter();
  au.checks = 0;
  au.installs = [];
  au.feed = null;
  au.checkForUpdates = async () => { au.checks++; if (failChecks) throw new Error('net::ERR_INTERNET_DISCONNECTED'); return null; };
  au.quitAndInstall = (silent, runAfter) => au.installs.push([silent, runAfter]);
  au.setFeedURL = (feed) => { au.feed = feed; };
  return au;
}

function fakeTimers() {
  const timers = [];
  return { timers, setInterval: (fn, ms) => { timers.push({ fn, ms }); return { unref() {} }; } };
}

const flush = () => new Promise((r) => setImmediate(r));

test('start does nothing in development (not packaged)', async () => {
  const au = fakeAutoUpdater();
  const t = fakeTimers();
  const started = createUpdater({ autoUpdater: au, isPackaged: false, onReady() {}, setInterval: t.setInterval }).start();
  await flush();
  assert.equal(started, false);
  assert.equal(au.checks, 0);
  assert.equal(t.timers.length, 0);
});

test('start enables background download and install-on-quit, checks now and every 6 hours', async () => {
  const au = fakeAutoUpdater();
  const t = fakeTimers();
  assert.equal(createUpdater({ autoUpdater: au, isPackaged: true, onReady() {}, setInterval: t.setInterval }).start(), true);
  await flush();
  assert.equal(au.autoDownload, true);
  assert.equal(au.autoInstallOnAppQuit, true);
  assert.equal(au.disableWebInstaller, true);
  assert.equal(au.allowDowngrade, false);
  assert.equal(au.checks, 1);
  assert.equal(t.timers.length, 1);
  assert.equal(t.timers[0].ms, 6 * 3600 * 1000);
  t.timers[0].fn();
  await flush();
  assert.equal(au.checks, 2);
});

test('a failed check (offline) is logged, not reported, and later checks still run', async () => {
  const au = fakeAutoUpdater({ failChecks: true });
  const t = fakeTimers();
  const logs = [];
  let ready = 0;
  createUpdater({ autoUpdater: au, isPackaged: true, onReady: () => ready++, log: (m) => logs.push(m), setInterval: t.setInterval }).start();
  await flush();
  au.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED')); // must not throw (unhandled 'error')
  t.timers[0].fn();
  await flush();
  assert.equal(au.checks, 2);
  assert.equal(ready, 0);
  assert.ok(logs.some((l) => /ERR_INTERNET_DISCONNECTED/.test(l)));
});

test('update-downloaded reports the version once', async () => {
  const au = fakeAutoUpdater();
  const versions = [];
  createUpdater({ autoUpdater: au, isPackaged: true, onReady: (v) => versions.push(v), setInterval: fakeTimers().setInterval }).start();
  au.emit('update-downloaded', { version: '1.2.0' });
  au.emit('update-downloaded', { version: '1.2.0' });
  au.emit('update-downloaded', { version: '1.3.0' });
  assert.deepEqual(versions, ['1.2.0', '1.3.0']);
});

test('install quits and installs silently, then starts the app again', () => {
  const au = fakeAutoUpdater();
  createUpdater({ autoUpdater: au, isPackaged: true, onReady() {}, setInterval: fakeTimers().setInterval }).install();
  assert.deepEqual(au.installs, [[true, true]]);
});

test('a test feed (development only) points the updater at that URL', async () => {
  const au = fakeAutoUpdater();
  const started = createUpdater({
    autoUpdater: au, isPackaged: false, testFeedUrl: 'http://127.0.0.1:9/feed', onReady() {}, setInterval: fakeTimers().setInterval,
  }).start();
  await flush();
  assert.equal(started, true);
  assert.equal(au.forceDevUpdateConfig, true);
  assert.deepEqual(au.feed, { provider: 'generic', url: 'http://127.0.0.1:9/feed' });
  assert.equal(au.checks, 1);
});

test('a test feed is ignored in the installed app', async () => {
  const au = fakeAutoUpdater();
  createUpdater({ autoUpdater: au, isPackaged: true, testFeedUrl: 'http://evil.test/', onReady() {}, setInterval: fakeTimers().setInterval }).start();
  await flush();
  assert.equal(au.feed, null);
});

const { shouldInstallNow, nextAttempt, planResume, IDLE_INSTALL_S } = require('../lib/updater');

test('shouldInstallNow: right after a hidden login start, or after 20 idle minutes away from the app; never while busy', () => {
  assert.equal(IDLE_INSTALL_S, 20 * 60);
  const base = { startedHidden: false, everShown: true, idleSeconds: 0, focused: true, busy: false };
  assert.equal(shouldInstallNow(base), null);
  assert.equal(shouldInstallNow({ ...base, startedHidden: true, everShown: false, focused: false }), 'login');
  assert.equal(shouldInstallNow({ ...base, startedHidden: true, everShown: true, focused: false }), null); // shown since
  assert.equal(shouldInstallNow({ ...base, idleSeconds: 1200, focused: false }), 'idle');
  assert.equal(shouldInstallNow({ ...base, idleSeconds: 1199, focused: false }), null);
  assert.equal(shouldInstallNow({ ...base, idleSeconds: 5000, focused: true }), null); // in front of the user
  // A video call or music: not even after a long idle time.
  assert.equal(shouldInstallNow({ ...base, idleSeconds: 5000, focused: false, busy: true }), null);
  assert.equal(shouldInstallNow({ ...base, startedHidden: true, everShown: false, focused: false, busy: true }), null);
});

test('nextAttempt: what is written before an automatic install; at most 2 tries per version', () => {
  const now = 1000;
  assert.deepEqual(nextAttempt(null, '1.3.0', { hidden: true, now }), { version: '1.3.0', hidden: true, at: now, tries: 1 });
  assert.deepEqual(nextAttempt({ version: '1.3.0', hidden: false, at: 1, tries: 1 }, '1.3.0', { hidden: false, now }),
    { version: '1.3.0', hidden: false, at: now, tries: 2 });
  assert.equal(nextAttempt({ version: '1.3.0', hidden: false, at: 1, tries: 2 }, '1.3.0', { hidden: false, now }), null);
  assert.equal(nextAttempt({ version: '1.2.9', hidden: false, at: 1, tries: 2 }, '1.3.0', { hidden: false, now }).tries, 1);
});

test('planResume: after the restart, hidden again if it was, and "updated" only when the version really changed', () => {
  const now = 100 * 60 * 1000;
  const saved = (o) => ({ version: '1.3.0', hidden: true, at: now - 60 * 1000, tries: 1, ...o });
  assert.deepEqual(planResume(saved(), { now, currentVersion: '1.3.0' }), { startHidden: true, updatedTo: '1.3.0', keep: false });
  assert.deepEqual(planResume(saved({ hidden: false }), { now, currentVersion: '1.3.0' }), { startHidden: false, updatedTo: '1.3.0', keep: false });
  // The install didn't happen: the tries are kept, nothing is said.
  assert.deepEqual(planResume(saved(), { now, currentVersion: '1.2.1' }), { startHidden: true, updatedTo: null, keep: true });
  // Old (the app was opened by hand much later): not hidden.
  assert.deepEqual(planResume(saved({ at: now - 60 * 60 * 1000 }), { now, currentVersion: '1.2.1' }), { startHidden: false, updatedTo: null, keep: true });
  assert.deepEqual(planResume(null, { now, currentVersion: '1.2.1' }), { startHidden: false, updatedTo: null, keep: false });
  assert.deepEqual(planResume({ version: 7 }, { now, currentVersion: '1.2.1' }), { startHidden: false, updatedTo: null, keep: false });
});
