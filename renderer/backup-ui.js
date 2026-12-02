// "Backups…" on the Notes screen: set up the daily encrypted backup (main.js runBackup,
// lib/backup.js) and see how the last one went. The password goes to the main process
// and is never sent back. UMD: window.PWBackupUI / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWBackupUI = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MIN_PASSWORD = 8;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const two = (n) => String(n).padStart(2, '0');
  function when(t, now) {
    const d = new Date(t);
    const n = new Date(now);
    const time = `${two(d.getHours())}:${two(d.getMinutes())}`;
    const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    return sameDay ? `today ${time}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${time}`;
  }

  // info: what main.js backup:get gives ({ enabled, lastAt, lastFile, lastError }).
  function backupStatus(info, now) {
    if (!info || !info.enabled) return 'Off. Choose a folder and a password to back up your notes every day.';
    if (info.lastError) return `Last backup failed: ${String(info.lastError).replace(/[.\s]+$/, '')}. It is tried again every hour.`;
    if (!info.lastAt) return 'On. The first backup is made now.';
    return `Last backup: ${when(info.lastAt, now)}, ${info.lastFile}.`;
  }

  // The form's problem, or null when it can be saved.
  function checkForm({ folder, password, confirm, hasPassword }) {
    if (!folder) return 'Choose a folder for the backups.';
    if (!password && hasPassword) return null;
    if (!password || password.length < MIN_PASSWORD) return `Choose a password of at least ${MIN_PASSWORD} characters.`;
    if (password !== confirm) return 'The two passwords are different.';
    return null;
  }

  // els: { dialog, status, folder, choose, pass, confirm, error, off, now, cancel, save }.
  // api: window.workspace.backup. notify(text): a notice.
  function createBackupDialog({ els, api, notify }) {
    let info = null;
    let folder = '';
    const say = (text) => { els.error.textContent = text || ''; };
    function paint() {
      els.status.textContent = backupStatus(info, Date.now());
      els.folder.textContent = folder || 'No folder chosen';
      els.folder.title = folder || '';
      els.pass.placeholder = info && info.hasPassword ? 'Leave empty to keep the current password' : 'At least 8 characters';
      els.confirm.placeholder = els.pass.placeholder;
      els.off.hidden = !(info && info.enabled);
      els.now.hidden = !(info && info.enabled);
    }
    async function refresh() {
      info = await api.get();
      folder = info.folder || folder;
      paint();
    }
    async function open() {
      folder = '';
      els.pass.value = '';
      els.confirm.value = '';
      say('');
      await refresh();
      els.dialog.showModal();
    }
    els.choose.addEventListener('click', async () => {
      const picked = await api.chooseFolder();
      if (picked) { folder = picked; paint(); }
    });
    els.cancel.addEventListener('click', () => els.dialog.close());
    els.save.addEventListener('click', async () => {
      const problem = checkForm({ folder, password: els.pass.value, confirm: els.confirm.value, hasPassword: !!(info && info.hasPassword) });
      if (problem) { say(problem); return; }
      say('Saving and making a backup…');
      els.save.disabled = true;
      const r = await api.set({ folder, password: els.pass.value || null });
      els.save.disabled = false;
      els.pass.value = '';
      els.confirm.value = '';
      if (!r.ok) { say(r.error); await refresh(); return; }
      els.dialog.close();
      notify(r.backup && r.backup.ok
        ? `Backups on. Saved ${r.backup.file} in ${folder}. Keep the password: you need it to restore (Import) a backup.`
        : `Backups on, but the first one failed: ${(r.backup && r.backup.error) || 'unknown error'}.`);
    });
    els.now.addEventListener('click', async () => {
      say('Backing up…');
      const r = await api.now();
      await refresh();
      say(r.ok ? `Saved ${r.file}.` : r.error);
    });
    els.off.addEventListener('click', async () => {
      const r = await api.off();
      if (!r.ok) { say(r.error); return; }
      els.dialog.close();
      notify('Automatic backups off. Backups already made stay in the folder.');
    });
    return { open };
  }

  return { backupStatus, checkForm, createBackupDialog };
});
