const test = require('node:test');
const assert = require('node:assert/strict');
const { machineTag, backupName, isDue, toPrune, isOurTemp, shrank, errorMessage, validateBackup, KEEP } = require('../lib/backup');

const at = (y, mo, d, h = 9) => new Date(y, mo - 1, d, h).getTime();
const day = (d) => `pw-backup-WORKPC-2026-11-${String(d).padStart(2, '0')}.pwnotes`;

test('machineTag: the PC name, letters and digits only (backups from two PCs never share a name)', () => {
  assert.equal(machineTag('087-24-WD-IT'), '08724WDIT');
  assert.equal(machineTag('Ashik’s Laptop!'), 'AshiksLaptop');
  assert.equal(machineTag(''), 'PC');
  assert.equal(machineTag('x'.repeat(40)).length, 24);
});

test('backupName: pw-backup-PC-YYYY-MM-DD.pwnotes on the local date, with the time when asked', () => {
  assert.equal(backupName(new Date(2026, 11, 2, 23, 59), 'WORKPC'), 'pw-backup-WORKPC-2026-12-02.pwnotes');
  assert.equal(backupName(new Date(2027, 0, 9, 7, 5), 'WORKPC', { withTime: true }), 'pw-backup-WORKPC-2027-01-09-0705.pwnotes');
});

test('isDue: once a calendar day; never backed up, or a clock gone back, is due', () => {
  assert.equal(isDue(0, at(2026, 12, 2)), true);
  assert.equal(isDue(at(2026, 12, 2, 9), at(2026, 12, 2, 23)), false);
  assert.equal(isDue(at(2026, 12, 1, 23), at(2026, 12, 2, 0)), true);
  assert.equal(isDue(at(2026, 12, 5), at(2026, 12, 2)), true);
});

test('toPrune: only this PC\'s backups, newest 7 kept; Export files, other PCs and other files never', () => {
  const ours = Array.from({ length: 9 }, (_, i) => day(20 + i));
  const others = [
    'notes-2026-11-01.pwnotes', // an Export
    'pw-backup-HOMEPC-2026-11-01.pwnotes', // another PC's backup
    'holiday.jpg', 'pw-backup-WORKPC-2026-11-02.pwnotes.tmp-123', 'PW-BACKUP-WORKPC-2026-11-03.pwnotes',
  ];
  const now = at(2026, 12, 2);
  assert.equal(KEEP, 7);
  assert.deepEqual(toPrune([...others, ...ours.slice().reverse()], { machine: 'WORKPC', now }), [day(21), day(20)]);
  assert.deepEqual(toPrune(ours.slice(0, 7), { machine: 'WORKPC', now }), []);
  assert.deepEqual(toPrune(others, { machine: 'WORKPC', now }), []);
});

test('toPrune: kept files (the one just written, anchors) and future-dated names are never removed nor counted', () => {
  const now = at(2026, 12, 2);
  const names = [...Array.from({ length: 9 }, (_, i) => day(20 + i)), 'pw-backup-WORKPC-9999-12-31.pwnotes', 'pw-backup-WORKPC-2027-05-01.pwnotes'];
  assert.deepEqual(toPrune(names, { machine: 'WORKPC', now, protect: [day(20)] }), [day(21)]);
  // A clock that was ahead: today's backup is still kept.
  const today = 'pw-backup-WORKPC-2026-12-02.pwnotes';
  assert.equal(toPrune([today, ...names], { machine: 'WORKPC', now, protect: [today] }).includes(today), false);
  // Several the same day (a time stamp after a big drop) count as that day, newest first.
  const same = ['pw-backup-WORKPC-2026-11-28.pwnotes', 'pw-backup-WORKPC-2026-11-28-1400.pwnotes'];
  assert.deepEqual(toPrune(same, { machine: 'WORKPC', now, keep: 1 }), ['pw-backup-WORKPC-2026-11-28.pwnotes']);
});

test('isOurTemp: a half-written backup of this PC left behind', () => {
  assert.equal(isOurTemp('pw-backup-WORKPC-2026-11-02.pwnotes.tmp-123', 'WORKPC'), true);
  assert.equal(isOurTemp('pw-backup-HOMEPC-2026-11-02.pwnotes.tmp-123', 'WORKPC'), false);
  assert.equal(isOurTemp('notes.tmp-1', 'WORKPC'), false);
});

test('shrank: far fewer notes than the last backup (lost or deleted notes)', () => {
  assert.equal(shrank(40, 1), true);
  assert.equal(shrank(10, 5), true);
  assert.equal(shrank(10, 6), false);
  assert.equal(shrank(3, 0), false); // too few to tell
  assert.equal(shrank(0, 0), false);
});

test('errorMessage: plain words for the usual problems, never a file path', () => {
  const e = (code) => Object.assign(new Error(`${code}: open 'E:\\B\\pw-backup-X.pwnotes.tmp-4242'`), { code });
  assert.equal(errorMessage(e('ENOSPC')), 'the drive is full');
  assert.equal(errorMessage(e('EBUSY')), 'a backup file is open in another program');
  assert.equal(errorMessage(e('EPERM')), 'Windows did not allow writing there (or a backup file is open in another program)');
  assert.equal(errorMessage(e('EACCES')), 'Windows did not allow writing there (or a backup file is open in another program)');
  assert.equal(errorMessage(e('EIO')), 'the backup could not be written (EIO)');
  assert.equal(errorMessage(new Error('your notes could not be read')), 'your notes could not be read');
});

test('validateBackup: a saved setting, anything odd falls back to off', () => {
  const ok = {
    version: 1, folder: 'E:\\Backups', password: 'long enough', lastAt: 5, lastFile: 'pw-backup-PC-2026-12-02.pwnotes',
    lastError: null, errorAt: 0, lastCount: 12, anchors: ['pw-backup-PC-2026-11-30.pwnotes'],
  };
  assert.deepEqual(validateBackup(ok), ok);
  const off = { version: 1, folder: null, password: null, lastAt: 0, lastFile: null, lastError: null, errorAt: 0, lastCount: 0, anchors: [] };
  assert.deepEqual(validateBackup(null), off);
  assert.deepEqual(validateBackup({ version: 2 }), off);
  assert.equal(validateBackup({ ...ok, folder: 'relative\\path' }).folder, null);
  assert.equal(validateBackup({ ...ok, password: 'short' }).password, null);
  assert.equal(validateBackup({ ...ok, lastAt: -1 }).lastAt, 0);
  assert.equal(validateBackup({ ...ok, lastError: 42 }).lastError, null);
  assert.deepEqual(validateBackup({ ...ok, anchors: ['..\\evil.txt', 'pw-backup-PC-2026-11-29.pwnotes', 7] }).anchors, ['pw-backup-PC-2026-11-29.pwnotes']);
  assert.equal(validateBackup({ ...ok, anchors: Array.from({ length: 30 }, (_, i) => `pw-backup-PC-2026-10-${String(i + 1).padStart(2, '0')}.pwnotes`) }).anchors.length, 10);
});
