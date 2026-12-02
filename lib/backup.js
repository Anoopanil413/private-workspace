// Automatic encrypted backup of the notes (main.js runBackup): once a calendar day,
// notes-YYYY-MM-DD.pwnotes (password-encrypted like Export) in a folder the user chose,
// the newest KEEP kept. Only files with exactly that name are ever removed.
const path = require('path');

const KEEP = 7;
const NAME = /^notes-\d{4}-\d{2}-\d{2}\.pwnotes$/;
const MIN_PASSWORD = 8; // as lib/notes-export.js
const two = (n) => String(n).padStart(2, '0');

function backupName(date) {
  return `notes-${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}.pwnotes`;
}

// Due when the last one was made on another day (or never; or the clock went back).
function isDue(lastAt, now) {
  if (!lastAt || lastAt > now) return true;
  return backupName(new Date(lastAt)) !== backupName(new Date(now));
}

// Names in the folder -> our backups beyond the newest KEEP (the date in the name sorts).
function toPrune(names, keep = KEEP) {
  return names.filter((n) => NAME.test(n)).sort().reverse().slice(keep);
}

// The saved setting (backup.enc); the password is only ever kept here, DPAPI-encrypted.
function validateBackup(d) {
  const ok = d && d.version === 1;
  const str = (v) => (typeof v === 'string' && v ? v : null);
  const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
  const folder = ok && str(d.folder) && path.win32.isAbsolute(d.folder) ? d.folder : null;
  const password = ok && typeof d.password === 'string' && d.password.length >= MIN_PASSWORD ? d.password : null;
  return {
    version: 1,
    folder,
    password,
    lastAt: ok ? num(d.lastAt) : 0,
    lastFile: ok ? str(d.lastFile) : null,
    lastError: ok ? str(d.lastError) : null,
    errorAt: ok ? num(d.errorAt) : 0,
  };
}

module.exports = { backupName, isDue, toPrune, validateBackup, KEEP, MIN_PASSWORD };
