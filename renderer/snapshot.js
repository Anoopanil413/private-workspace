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
    if (x2 - x1 < MIN_DRAG || y2 - y1 < MIN_DRAG) return null;
    return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  }

  return { dragRect, MIN_DRAG };
});
