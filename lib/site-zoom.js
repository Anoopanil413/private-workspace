// Zoom remembered per site (host name), as in Chrome. Stored encrypted by the main
// process (zoom-sites.enc) and applied after each main-frame navigation.
// ZoomPrefs = { version: 1, sites: { [host]: factor } }; 100 % is never stored.
const MAX_SITES = 1000;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 5;
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;

const emptyZoomPrefs = () => ({ version: 1, sites: {} });
const isHost = (h) => typeof h === 'string' && h.length <= 253 && HOST.test(h);
const isZoom = (z) => typeof z === 'number' && Number.isFinite(z) && z >= MIN_ZOOM && z <= MAX_ZOOM;
const isDefault = (z) => Math.abs(z - 1) < 0.001;

function hostOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

function validateZoomPrefs(x) {
  if (!x || typeof x !== 'object' || x.version !== 1 || !x.sites || typeof x.sites !== 'object') return emptyZoomPrefs();
  const sites = {};
  let count = 0;
  for (const [host, zoom] of Object.entries(x.sites)) {
    if (count >= MAX_SITES) break;
    if (!isHost(host) || !isZoom(zoom) || isDefault(zoom)) continue;
    sites[host.toLowerCase()] = zoom;
    count++;
  }
  return { version: 1, sites };
}

function zoomFor(prefs, url) {
  const host = hostOf(url);
  return (host && prefs.sites[host]) || 1;
}

// The prefs with this page's site at `zoom` (100 % removes it). Returns the same
// object when nothing applies (not a web page, zoom out of range).
function setSiteZoom(prefs, url, zoom) {
  const host = hostOf(url);
  if (!host || !isZoom(zoom)) return prefs;
  // Most recently zoomed last; past the limit the oldest site is forgotten.
  const sites = { ...prefs.sites };
  delete sites[host];
  if (!isDefault(zoom)) sites[host] = zoom;
  const hosts = Object.keys(sites);
  for (const old of hosts.slice(0, Math.max(0, hosts.length - MAX_SITES))) delete sites[old];
  return { version: 1, sites };
}

module.exports = { validateZoomPrefs, emptyZoomPrefs, zoomFor, setSiteZoom, hostOf };
