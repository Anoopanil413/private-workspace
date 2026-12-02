// Where a page's request to open a window goes.
//  'tab'   - target=_blank, a named target (target="results") and Ctrl+click links, and
//            window.open(url) without a size: a tab in the workspace, as in Chrome.
//  'popup' - window.open() with features (sign-in pop-ups need window.opener) and
//            about:blank (its opener writes into it): a protected pop-up window.
//  'deny'  - anything else (mailto:, whatsapp:, file:, ...) would leave the workspace.
const WEB_URL = /^https?:\/\//i;
const BLOB_WEB_URL = /^blob:https?:\/\//i;
const TAB_DISPOSITIONS = new Set(['foreground-tab', 'background-tab']);

function routeWindowOpen({ url, disposition, frameName = '', postBody }) {
  if (url === 'about:blank') return 'popup';
  // Files a page made itself (PDF viewers, "open receipt", exports) are blob: URLs.
  // They only resolve in the same session and are tied to their opener, so a
  // protected pop-up (a <webview> tab only accepts http(s)).
  if (BLOB_WEB_URL.test(url)) return 'popup';
  if (!WEB_URL.test(url)) return 'deny';
  // A tab can't carry a POST body, so a form posted to a new window gets a real window.
  // A size (disposition 'new-window') means a pop-up, as sign-in windows are.
  if (postBody) return 'popup';
  return TAB_DISPOSITIONS.has(disposition) ? 'tab' : 'popup';
}

// The name a link opens its tab under (target="results"): the same name from the same
// page reuses that tab, as in Chrome. null for an unnamed one (_blank).
function tabName(frameName) {
  const name = String(frameName || '');
  return !name || name.toLowerCase() === '_blank' ? null : name;
}

module.exports = { routeWindowOpen, tabName };
