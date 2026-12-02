const test = require('node:test');
const assert = require('node:assert/strict');
const { backupName, isDue, toPrune, validateBackup, KEEP } = require('../lib/backup');

const at = (y, mo, d, h = 9) => new Date(y, mo - 1, d, h).getTime();

test('backupName: notes-YYYY-MM-DD.pwnotes on the local date', () => {
  assert.equal(backupName(new Date(2026, 11, 2, 23, 59)), 'notes-2026-12-02.pwnotes');
  assert.equal(backupName(new Date(2027, 0, 9, 0, 1)), 'notes-2027-01-09.pwnotes');
});

test('isDue: once a calendar day; never backed up, or a clock gone back, is due', () => {
  assert.equal(isDue(0, at(2026, 12, 2)), true);
  assert.equal(isDue(at(2026, 12, 2, 9), at(2026, 12, 2, 23)), false);
  assert.equal(isDue(at(2026, 12, 1, 23), at(2026, 12, 2, 0)), true);
  assert.equal(isDue(at(2026, 12, 5), at(2026, 12, 2)), true);
});

test('toPrune: only our own backup names, the newest 7 kept', () => {
  const ours = Array.from({ length: 9 }, (_, i) => `notes-2026-11-${String(20 + i).padStart(2, '0')}.pwnotes`);
  const others = ['notes-2026-11-01.txt', 'holiday.jpg', 'notes-2026-11-02.pwnotes.tmp-123', 'NOTES-2026-11-03.pwnotes', 'my notes-2026-11-04.pwnotes'];
  assert.equal(KEEP, 7);
  assert.deepEqual(toPrune([...others, ...ours.slice().reverse()]), ['notes-2026-11-21.pwnotes', 'notes-2026-11-20.pwnotes']);
  assert.deepEqual(toPrune(ours.slice(0, 7)), []);
  assert.deepEqual(toPrune(others), []);
});

test('validateBackup: a saved setting, anything odd falls back to off', () => {
  const ok = { version: 1, folder: 'E:\\Backups', password: 'long enough', lastAt: 5, lastFile: 'notes-2026-12-02.pwnotes', lastError: null, errorAt: 0 };
  assert.deepEqual(validateBackup(ok), ok);
  const off = { version: 1, folder: null, password: null, lastAt: 0, lastFile: null, lastError: null, errorAt: 0 };
  assert.deepEqual(validateBackup(null), off);
  assert.deepEqual(validateBackup({ version: 2 }), off);
  assert.equal(validateBackup({ ...ok, folder: 'relative\\path' }).folder, null);
  assert.equal(validateBackup({ ...ok, password: 'short' }).password, null);
  assert.equal(validateBackup({ ...ok, lastAt: -1 }).lastAt, 0);
  assert.equal(validateBackup({ ...ok, lastError: 42 }).lastError, null);
});
