// Auto-update from GitHub Releases (electron-updater; feed set by electron-builder's
// `publish` config). The installed app checks at start and every 6 hours, downloads
// quietly, reports the new version once, and installs when the app quits or when the
// user chooses "Restart now". Failures (offline, GitHub down) are only logged.
const SIX_HOURS = 6 * 3600 * 1000;

function createUpdater({
  autoUpdater, isPackaged, onReady, log = () => {}, intervalMs = SIX_HOURS, setInterval = global.setInterval,
  testFeedUrl = null,
}) {
  let reported = null;

  function check() {
    Promise.resolve()
      .then(() => autoUpdater.checkForUpdates())
      .catch((err) => log(`update check failed: ${err && err.message}`));
  }

  function start() {
    // A test feed is for trying updates in development; the installed app ignores it.
    const testing = !isPackaged && !!testFeedUrl;
    if (!isPackaged && !testing) return false;
    if (testing) {
      autoUpdater.forceDevUpdateConfig = true;
      autoUpdater.setFeedURL({ provider: 'generic', url: testFeedUrl });
    }
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.disableWebInstaller = true; // releases ship the full installer
    autoUpdater.allowDowngrade = false; // never "update" to an older version
    autoUpdater.logger = { info: log, warn: log, error: log, debug() {} };
    autoUpdater.on('error', (err) => log(`updater error: ${err && err.message}`));
    autoUpdater.on('update-downloaded', (info) => {
      if (!info || info.version === reported) return;
      reported = info.version;
      onReady(info.version);
    });
    check();
    const timer = setInterval(check, intervalMs);
    if (timer && timer.unref) timer.unref();
    return true;
  }

  // Silent install, then start the new version.
  const install = () => autoUpdater.quitAndInstall(true, true);

  return { start, install };
}

// ---- installing without asking (main.js autoInstall) ----
// An app that starts with Windows rarely closes, so a downloaded update also installs when
// nobody is using the workspace: right after it started hidden at login (before it was
// ever shown), or after 20 idle minutes with none of its windows in front. Never during a
// call or while something plays (busy).
const IDLE_INSTALL_S = 20 * 60;
function shouldInstallNow({ startedHidden, everShown, idleSeconds, focused, busy }) {
  if (busy) return null;
  if (startedHidden && !everShown) return 'login';
  if (idleSeconds >= IDLE_INSTALL_S && !focused) return 'idle';
  return null;
}

// update-resume.json, written before an automatic install: whether the workspace was
// hidden (the new version starts hidden again) and how often this version was tried
// (twice at most, so a failing install can't restart the app over and over).
const MAX_TRIES = 2;
function nextAttempt(saved, version, { hidden, now }) {
  const tries = saved && saved.version === version ? saved.tries || 0 : 0;
  if (tries >= MAX_TRIES) return null;
  return { version, hidden: !!hidden, at: now, tries: tries + 1 };
}

// At start: the saved record -> { startHidden, updatedTo, keep (the file stays) }.
const RESUME_FRESH_MS = 30 * 60 * 1000;
function planResume(saved, { now, currentVersion }) {
  const ok = saved && typeof saved.version === 'string' && Number.isFinite(saved.at);
  if (!ok) return { startHidden: false, updatedTo: null, keep: false };
  const fresh = now - saved.at < RESUME_FRESH_MS && saved.at <= now;
  const updated = saved.version === currentVersion;
  return { startHidden: fresh && saved.hidden === true, updatedTo: updated ? saved.version : null, keep: !updated };
}

module.exports = { createUpdater, shouldInstallNow, nextAttempt, planResume, IDLE_INSTALL_S };
