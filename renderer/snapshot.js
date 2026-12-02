// Page snapshot into a note: the rectangle dragged over the page (in the page's own
// coordinates), or null for the whole visible page. UMD: window.PWSnapshot / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWSnapshot = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MIN_DRAG = 8;
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));

  // start / end: { x, y } relative to the page area; bounds: { width, height } of it.
  function dragRect(start, end, bounds) {
    const x1 = clamp(Math.min(start.x, end.x), bounds.width);
    const y1 = clamp(Math.min(start.y, end.y), bounds.height);
    const x2 = clamp(Math.max(start.x, end.x), bounds.width);
    const y2 = clamp(Math.max(start.y, end.y), bounds.height);
    if (x2 - x1 < MIN_DRAG && y2 - y1 < MIN_DRAG) return null; // a click: the whole page
    // A thin strip keeps its length and gets at least MIN_DRAG the other way.
    const grow = (lo, hi, max) => (hi - lo >= MIN_DRAG ? [lo, hi - lo] : [Math.max(0, Math.min(lo, max - MIN_DRAG)), MIN_DRAG]);
    const [x, width] = grow(x1, x2, bounds.width);
    const [y, height] = grow(y1, y2, bounds.height);
    return { x, y, width, height };
  }

  // Why there is no snapshot, from a reason code (main.js page:snapshot, renderer/app.js).
  const ERRORS = {
    loading: 'this page is still loading; try again when it has loaded',
    crashed: 'this page crashed; reload it first',
    reader: 'close reading view first, then take the snapshot of the page',
    fullscreen: 'leave full screen first',
  };
  const snapshotError = (code) => ERRORS[code] || 'the page could not be captured';

  return { dragRect, snapshotError, MIN_DRAG };
});
