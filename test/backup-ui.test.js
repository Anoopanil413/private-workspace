const test = require('node:test');
const assert = require('node:assert/strict');
const { backupStatus, checkForm } = require('../renderer/backup-ui');

const now = new Date(2026, 11, 2, 15, 0).getTime();

test('backupStatus: off, last backup today or another day, and a failure', () => {
  assert.equal(backupStatus({ enabled: false }, now), 'Off. Choose a folder and a password to back up your notes every day.');
  assert.equal(backupStatus({ enabled: true, lastAt: new Date(2026, 11, 2, 9, 5).getTime(), lastFile: 'notes-2026-12-02.pwnotes' }, now),
    'Last backup: today 09:05, notes-2026-12-02.pwnotes.');
  assert.equal(backupStatus({ enabled: true, lastAt: new Date(2026, 10, 30, 18, 0).getTime(), lastFile: 'notes-2026-11-30.pwnotes' }, now),
    'Last backup: 30 Nov 18:00, notes-2026-11-30.pwnotes.');
  assert.equal(backupStatus({ enabled: true, lastAt: 0 }, now), 'On. The first backup is made now.');
  assert.equal(backupStatus({ enabled: true, lastAt: 0, lastError: 'the folder E:\\B is not there' }, now),
    'Last backup failed: the folder E:\\B is not there. It is tried again every hour.');
});

test('checkForm: a folder, and a password of 8+ characters typed twice (or the saved one kept)', () => {
  assert.equal(checkForm({ folder: '', password: 'abcdefgh', confirm: 'abcdefgh', hasPassword: false }), 'Choose a folder for the backups.');
  assert.equal(checkForm({ folder: 'E:\\B', password: '', confirm: '', hasPassword: false }), 'Choose a password of at least 8 characters.');
  assert.equal(checkForm({ folder: 'E:\\B', password: 'short', confirm: 'short', hasPassword: false }), 'Choose a password of at least 8 characters.');
  assert.equal(checkForm({ folder: 'E:\\B', password: 'abcdefgh', confirm: 'abcdefgX', hasPassword: false }), 'The two passwords are different.');
  assert.equal(checkForm({ folder: 'E:\\B', password: 'abcdefgh', confirm: 'abcdefgh', hasPassword: false }), null);
  assert.equal(checkForm({ folder: 'E:\\B', password: '', confirm: '', hasPassword: true }), null); // keeps the saved one
});
