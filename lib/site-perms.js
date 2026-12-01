// Camera and microphone, per site. Only "allowed" sites are stored (encrypted, in
// site-perms.enc); "Block" isn't remembered, so a blocked site asks again next time,
// and "Allow once" lives in memory for that tab only (main.js).
// Perms = { version: 1, sites: { [host]: 'allow' } }
const MAX_SITES = 500;
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;

const emptyPerms = () => ({ version: 1, sites: {} });
const isHost = (h) => typeof h === 'string' && h.length <= 253 && HOST.test(h);

function hostOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

function validatePerms(x) {
  if (!x || typeof x !== 'object' || x.version !== 1 || !x.sites || typeof x.sites !== 'object') return emptyPerms();
  const sites = {};
  let n = 0;
  for (const [host, value] of Object.entries(x.sites)) {
    if (n >= MAX_SITES) break;
    if (isHost(host) && value === 'allow') { sites[host.toLowerCase()] = 'allow'; n++; }
  }
  return { version: 1, sites };
}

const permFor = (prefs, host) => (host && prefs.sites[host]) || undefined;

// value 'allow' stores the site, null removes it. Bad hosts change nothing.
function setPerm(prefs, host, value) {
  if (!isHost(host)) return prefs;
  const sites = { ...prefs.sites };
  delete sites[host.toLowerCase()];
  if (value === 'allow') sites[host.toLowerCase()] = 'allow';
  return { version: 1, sites };
}

// What a 'media' permission request asks for, in words for the prompt. Only real camera
// ('video') and microphone ('audio') requests count: Electron reports a page's request to
// capture the whole screen and system audio as 'media' with no types, so [] means refuse.
function mediaKinds(details) {
  const types = details && Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
  if (!types.length || types.some((t) => t !== 'video' && t !== 'audio')) return [];
  const kinds = [];
  if (types.includes('video')) kinds.push('camera');
  if (types.includes('audio')) kinds.push('microphone');
  return kinds;
}

// The site of the frame that asks (an embedded frame is its own site), never the tab's.
function requestHost(details) {
  return hostOf(details && details.securityOrigin) || hostOf(details && details.requestingUrl);
}

// 'refuse' (not a camera/mic request, or not from a web site), 'allow' (allowed before),
// or 'ask'.
function mediaVerdict({ kinds, host, allowed }) {
  if (!kinds || !kinds.length || !host) return 'refuse';
  return allowed ? 'allow' : 'ask';
}

module.exports = { validatePerms, emptyPerms, permFor, setPerm, mediaKinds, requestHost, mediaVerdict, hostOf };
