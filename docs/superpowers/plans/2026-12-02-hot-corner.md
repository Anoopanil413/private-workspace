# Hide With a Mouse Corner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Throwing the mouse into a chosen screen corner hides everything, exactly like the panic key (Ctrl+Shift+H). The panic key brings it back. Off until the user picks a corner.

**Architecture:**
- **Watching the cursor:** the main process reads `screen.getCursorScreenPoint()` every 50 ms, only while a corner is chosen. It works in every app, because the cursor is read, not caught by our windows.
- **Which corner counts:** the chosen corner of every display where that corner is an *outer* corner of the desktop (the cursor stops there). A corner that touches another display can't be "thrown at", so it's skipped. A hit is within 2 px of the corner.
- **Firing:** the cursor must stay in the corner for 100 ms (a flick lands and stops there; passing through doesn't count). It fires once, and arms again only after the cursor has left the corner.
- **Hiding:** a new `panic.hide()` in `lib/panic.js` hides like the panic key, but never brings anything back: a corner hit while hidden only hides a window shown since (the quick note).
- **Setting:** `{ version: 1, corner: null | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' }`, saved encrypted in `hot-corner.enc` (`lib/secure-store.js`, like the other settings).
- **UI:** a button in the top status bar, next to "Blur when away": "◰ Hide corner: off". It opens a small menu: Off and the four corners.

**Tech Stack:** Electron ^44.8.0, plain JS (UMD renderer modules, CommonJS in `lib/`), `node:test`. No new dependencies.

**Spec:** The preview card `hot-corner` in `preview.html`.

## Global Constraints

- **Safety first:** a corner only ever hides. It never shows anything, so a stray mouse move can't reveal the workspace.
- **Off by default.** Nothing is polled while it's off.
- **No accidental hides:** passing through a corner, or a corner that's on the edge between two displays, doesn't fire. A corner hit fires once until the cursor leaves the corner.
- **Pacing:** one task at a time, committed when it's done and checked. Never pushed.

## Review Focus

1. **Multiple displays** (side by side, stacked, different sizes and scaling): only outer corners fire.
2. **Corner hit while already hidden:** nothing is shown; a quick note opened meanwhile is hidden.
3. **The setting:** only the host page can change it; a bad or tampered file means "off".
4. **Cost:** no timer while off; the timer stops when the app quits.

---

### Task 1: Corner logic and `panic.hide()`

**Files:**
- Create: `lib/hot-corner.js`, `test/hot-corner.test.js`
- Modify: `lib/panic.js`, `test/panic.test.js`

- [ ] Failing tests first:
  - `cornerAt(point, displays, corner, size = 2)`: true inside the zone of an outer corner of any display; false elsewhere, for an unknown corner, and for a corner that touches another display (side by side, stacked).
  - `createCornerTrigger({ dwellMs: 100 })`: `update(inCorner, now)` returns true once after 100 ms in the corner, not again until it has left; leaving early resets.
  - `validateCorner(data)`: the stored setting, else `{ version: 1, corner: null }`.
  - `panic.hide()`: hides when shown; while hidden, hides only windows shown since; never shows anything.
- [ ] Implement, `npm test` green, commit.

### Task 2: Main process watcher and setting

**Files:**
- Modify: `main.js`, `preload.js`

- [ ] `hot-corner.enc` store; IPC `corner:get` and `corner:set` (sender must be the host page, value validated).
- [ ] A 50 ms timer only while a corner is chosen; a hit calls `panic.hide()`. Stopped on quit and when set to off.
- [ ] Smoke test: set a corner, move the cursor there (`SetCursorPos` via koffi), check everything hides and the panic key brings it back; a corner while hidden shows nothing; off stops the timer. Commit.

### Task 3: Status bar setting and docs

**Files:**
- Create: `renderer/hot-corner-ui.js`, `test/hot-corner-ui.test.js`
- Modify: `index.html`, `renderer/app.js`, `README.md`, `preview.html`

- [ ] Failing test for `cornerLabel(corner)` ("off", "↖ top left"…).
- [ ] Button + menu in the status bar; the choice is saved through `window.workspace.corner`; a notice on save failure.
- [ ] Smoke test: pick a corner in the menu, restart, it's still chosen and works.
- [ ] README (panic key section) and preview `BUILT`. Commit.
