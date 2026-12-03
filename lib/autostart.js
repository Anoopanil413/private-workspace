// Start with Windows: a login entry that starts the installed app hidden (as after the
// panic key; Ctrl+Shift+H or opening the app shows it). On by default the first time the
// installed app runs; a marker file in userData remembers that, so turning it off stays off.
const HIDDEN_ARG = '--hidden';

// What app.setLoginItemSettings / getLoginItemSettings take (the same path and args, or
// Windows reads another entry).
// A fixed entry name, so "off" always finds the entry it made.
const NAME = 'Private Workspace';
const loginItem = (enabled, exePath) => ({ openAtLogin: !!enabled, path: exePath, args: [HIDDEN_ARG], name: NAME });

// What getLoginItemSettings says -> on? Off when Windows (Task Manager, Settings → Startup)
// disabled it, even though the entry is still there.
const isEnabled = (s) => !!s.openAtLogin && s.executableWillLaunchAtLogin !== false;

const startsHidden = (argv) => argv.includes(HIDDEN_ARG);

const shouldTurnOnFirstRun = ({ isPackaged, markerExists }) => isPackaged && !markerExists;

module.exports = { HIDDEN_ARG, NAME, loginItem, isEnabled, startsHidden, shouldTurnOnFirstRun };
