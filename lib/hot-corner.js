// Hide with a mouse corner: throwing the cursor into the chosen screen corner hides
// everything, like the panic key. main.js reads the cursor; this decides when it counts.
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const ZONE = 2; // px from the corner

const inside = (p, b) => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;

// The corner pixel of a display, and which way is "beyond" it.
function cornerOf(b, corner) {
  const right = corner.endsWith('right');
  const bottom = corner.startsWith('bottom');
  return {
    x: right ? b.x + b.width - 1 : b.x,
    y: bottom ? b.y + b.height - 1 : b.y,
    dx: right ? 1 : -1,
    dy: bottom ? 1 : -1,
  };
}

// True when point is within `size` px of the chosen corner of a display, and that corner
// is an outer corner of the desktop (the cursor stops there instead of moving on to
// another display).
function cornerAt(point, displays, corner, size = ZONE) {
  if (!CORNERS.includes(corner) || !point) return false;
  return displays.some(({ bounds: b }) => {
    const c = cornerOf(b, corner);
    if (Math.abs(point.x - c.x) > size || Math.abs(point.y - c.y) > size || !inside(point, b)) return false;
    // Just past either edge, anywhere along the corner zone: another display there means
    // the cursor would move on instead of stopping.
    const beyond = [{ x: c.x + c.dx, y: c.y + c.dy }];
    for (let k = 0; k <= size; k++) {
      beyond.push({ x: c.x + c.dx, y: c.y - c.dy * k }, { x: c.x - c.dx * k, y: c.y + c.dy });
    }
    return !displays.some((d) => d.bounds !== b && beyond.some((p) => inside(p, d.bounds)));
  });
}

// update(inCorner, now) is true once the cursor has stayed dwellMs in the corner; it
// fires again only after the cursor has left it. inCornerNow: the cursor is already there
// when it's turned on, so it must leave first.
function createCornerTrigger({ dwellMs = 100, inCornerNow = false } = {}) {
  let since = null;
  let fired = inCornerNow;
  return {
    update(inCorner, now) {
      if (!inCorner) { since = null; fired = false; return false; }
      if (since === null) since = now;
      if (fired || now - since < dwellMs) return false;
      fired = true;
      return true;
    },
  };
}

// The saved setting (hot-corner.enc); anything unexpected means off.
function validateCorner(data) {
  const corner = data && data.version === 1 && CORNERS.includes(data.corner) ? data.corner : null;
  return { version: 1, corner };
}

module.exports = { cornerAt, createCornerTrigger, validateCorner, CORNERS };
