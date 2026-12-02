// Automatic encrypted backup of the notes (main.js runBackup): once a calendar day,
// pw-backup-<PC>-YYYY-MM-DD.pwnotes (password-encrypted like Export) in a folder the user
// chose, the newest KEEP of this PC's kept. The pw-backup- prefix and the PC name keep them
// apart from Export files (notes-….pwnotes) and from another PC backing up to the same
// folder (OneDrive). Only this PC's backups are ever removed, never the one just written,
// never an anchor (the last backup before the notes dropped sharply), never a future date.
const path = require('path');

const KEEP = 7;
const MAX_ANCHORS = 10;
const MIN_PASSWORD = 8; // as lib/notes-export.js
const two = (n) => String(n).padStart(2, '0');
const ANY_BACKUP = /^pw-backup-[A-Za-z0-9]{1,24}-\d{4}-\d{2}-\d{2}(-\d{4})?\.pwnotes$/;
const ours = (machine) => new RegExp(`^pw-backup-${machine}-(\\d{4}-\\d{2}-\\d{2})(?:-(\\d{4}))?\\.pwnotes$`);

function machineTag(hostname) {
  return String(hostname || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || 'PC';
}

const dateOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

// withTime: a second backup the same day that must not replace the first (after a big drop).
function backupName(date, machine, { withTime = false } = {}) {
  const time = withTime ? `-${two(date.getHours())}${two(date.getMinutes())}` : '';
  return `pw-backup-${machine}-${dateOf(date)}${time}.pwnotes`;
}

// Due when the last one was made on another day (or never; or the clock went back).
function isDue(lastAt, now) {
  if (!lastAt || lastAt > now) return true;
  return dateOf(new Date(lastAt)) !== dateOf(new Date(now));
}

// Names in the folder -> this PC's backups to remove: beyond the newest `keep` (by the date
// and time in the name), not in `protect`, not dated after today.
function toPrune(names, { machine, now, keep = KEEP, protect = [] }) {
  const re = ours(machine);
  const today = dateOf(new Date(now));
  const dated = names
    .map((name) => ({ name, m: re.exec(name) }))
    .filter(({ m }) => m && m[1] <= today)
    .map(({ name, m }) => ({ name, key: `${m[1]} ${m[2] || '0000'}` }))
    .sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  return dated.slice(keep).map((d) => d.name).filter((n) => !protect.includes(n));
}

// A half-written backup of this PC (write failed, or the app quit mid-backup).
const isOurTemp = (name, machine) => new RegExp(`^pw-backup-${machine}-.*\\.pwnotes\\.tmp-\\d+$`).test(name);

// Far fewer notes than at the last backup: lost or mass-deleted notes. Then the last
// backup is kept for good (an anchor), so seven days of small backups can't push it out.
const shrank = (lastCount, count) => lastCount >= 4 && count * 2 <= lastCount;

// Plain words, without paths (a temporary file name changes every run, which would make
// every failure look new and repeat the notice).
function errorMessage(err) {
  switch (err && err.code) {
    case 'ENOSPC': return 'the drive is full';
    case 'EBUSY': return 'a backup file is open in another program';
    case 'EPERM':
    case 'EACCES': return 'Windows did not allow writing there (or a backup file is open in another program)';
    default:
      return err && err.code ? `the backup could not be written (${err.code})` : String((err && err.message) || err).replace(/[.\s]+$/, '');
  }
}

// The saved setting (backup.enc); the password is only ever kept here, DPAPI-encrypted.
function validateBackup(d) {
  const ok = d && d.version === 1;
  const str = (v) => (typeof v === 'string' && v ? v : null);
  const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
  const folder = ok && str(d.folder) && path.win32.isAbsolute(d.folder) ? d.folder : null;
  const password = ok && typeof d.password === 'string' && d.password.length >= MIN_PASSWORD ? d.password : null;
  const anchors = ok && Array.isArray(d.anchors) ? d.anchors.filter((n) => typeof n === 'string' && ANY_BACKUP.test(n)).slice(-MAX_ANCHORS) : [];
  return {
    version: 1,
    folder,
    password,
    lastAt: ok ? num(d.lastAt) : 0,
    lastFile: ok ? str(d.lastFile) : null,
    lastError: ok ? str(d.lastError) : null,
    errorAt: ok ? num(d.errorAt) : 0,
    lastCount: ok ? num(d.lastCount) : 0,
    anchors,
  };
}

module.exports = { machineTag, backupName, isDue, toPrune, isOurTemp, shrank, errorMessage, validateBackup, KEEP, MIN_PASSWORD, MAX_ANCHORS };
