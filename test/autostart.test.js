const test = require('node:test');
const assert = require('node:assert/strict');
const { HIDDEN_ARG, loginItem, startsHidden, shouldTurnOnFirstRun } = require('../lib/autostart');

test('loginItem: the Windows login entry starts this exe hidden', () => {
  assert.equal(HIDDEN_ARG, '--hidden');
  assert.deepEqual(loginItem(true, 'C:\\Apps\\PW\\Private Workspace.exe'),
    { openAtLogin: true, path: 'C:\\Apps\\PW\\Private Workspace.exe', args: ['--hidden'], name: 'Private Workspace' });
  assert.equal(loginItem(false, 'x.exe').openAtLogin, false);
});

test('startsHidden: only when Windows started it at login', () => {
  assert.equal(startsHidden(['C:\PW.exe', '--hidden']), true);
  assert.equal(startsHidden(['C:\PW.exe']), false);
  assert.equal(startsHidden(['C:\PW.exe', '--hiddenx']), false);
});

test('shouldTurnOnFirstRun: on by default once, in the installed app only', () => {
  assert.equal(shouldTurnOnFirstRun({ isPackaged: true, markerExists: false }), true);
  assert.equal(shouldTurnOnFirstRun({ isPackaged: true, markerExists: true }), false); // turned off later: stays off
  assert.equal(shouldTurnOnFirstRun({ isPackaged: false, markerExists: false }), false); // npm start
});

test('loginItem: a fixed entry name, so turning it off always finds the entry', () => {
  assert.equal(loginItem(true, 'x.exe').name, 'Private Workspace');
});

test('isEnabled: off when Windows (Task Manager) disabled it, even with the entry there', () => {
  const { isEnabled } = require('../lib/autostart');
  assert.equal(isEnabled({ openAtLogin: true, executableWillLaunchAtLogin: true }), true);
  assert.equal(isEnabled({ openAtLogin: true, executableWillLaunchAtLogin: false }), false);
  assert.equal(isEnabled({ openAtLogin: true }), true); // older Electron without the field
  assert.equal(isEnabled({ openAtLogin: false }), false);
});
