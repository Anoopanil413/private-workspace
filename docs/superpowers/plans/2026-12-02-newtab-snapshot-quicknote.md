# New Tab Page, Page Snapshot, Quick Note Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the three features picked on the preview page:
1. A new tab page (quick-open tiles, saved groups, recently closed).
2. A snapshot of the page (or a dragged part of it) into a note.
3. A quick note from any app with Ctrl+Shift+Space.

**Architecture:**
- **New tab page:** an overlay in the host page, shown over a tab whose page is blank (`about:blank`), built only from what the app already has: `bookmarks.list()`, `savedGroups.list()` and `tabs.closedList()`. Nothing is loaded from the web.
- **Page snapshot:**
  - The **📸** button or Ctrl+Shift+S puts a drag overlay over the page. A click snaps the visible page; a drag snaps the dragged rectangle.
  - The main process captures it from the tab's own `webContents.capturePage(rect)` (a picture of the page itself, not of the screen).
  - The host shrinks it with `PWRichEditor.noteImage` and adds it with a source line through `notesUI.append`: to the note beside the page, else to a new note.
- **Quick note:**
  - A global shortcut opens a small frameless, always-on-top window, protected from capture (`setContentProtection` and native-guard), with its own sandboxed preload.
  - **Enter** sends the text to the host page, which adds it with a time stamp to a note called "Quick notes" (created when missing). **Shift+Enter** adds a new line, **Esc** cancels.
  - The text is never written anywhere else.

**Tech Stack:** Electron ^44.8.0, plain JS (UMD renderer modules), `node:test` with jsdom 31.0.0. No new dependencies.

**Spec:** The preview cards `new-tab-page`, `page-snapshot` and `quick-note` in `preview.html`.

## Global Constraints

- **Privacy:**
  - A snapshot is never written as a file; it goes into the encrypted notes only.
  - The quick-note window is excluded from capture and never shows in the taskbar.
  - The new tab page contacts nothing.
- **Shortcuts:**
  - Ctrl+Shift+S takes a snapshot (also from inside a page).
  - Ctrl+Shift+Space opens the quick note from any app; if another app holds it, a notice says so.
- **Limits:** a snapshot goes through the same shrink step and limits as other note images (1600 px, 3 MB, the 15 MB note limit).
- **Pacing:** one task at a time, committed when it's done and checked. Never pushed.

## Review Focus

1. **A new tab, then typing an address:** the new tab page goes away as the page starts loading, and the address bar keeps focus while you type.
2. **A snapshot of a page that's still loading, or of a crashed page:** it gives a notice, not an empty image.
3. **The quick note while the panic key has everything hidden:** it still opens (you pressed its key on purpose), and it's still protected.
4. **Quick notes over many days:** they collect in one "Quick notes" note (newest last), and that note stays under the note size limit. If it's full, a new "Quick notes" note is started.
5. **The snapshot drag when the side note panel is open, or the page is zoomed:** the rectangle captured is the one dragged.

---

### Task 1: New tab page

**Files:**
- Create: `renderer/newtab.js`, `test/newtab.test.js`
- Modify:
  - `renderer/app.js`
  - `index.html`: overlay and CSS
  - `README.md`

**Interfaces:**
- Produces `PWNewTab.sections({ bookmarks, groups, closed, now }): { tiles: [{ title, url }], groups: [{ id, name, color, count }], closed: [{ id, label, when }] }`. It returns at most 8 tiles, 6 groups and 5 closed entries, and the entries are labelled.
- The overlay shows when the active tab's URL is blank and it isn't loading.

- [ ] **Step 1: Write the failing tests:**
  - The limits.
  - A closed group's label is "Bills (3 tabs)".
  - `when` is "just now" / "N min ago".
  - Empty lists give empty sections.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - A tile click navigates the blank tab.
  - A saved group opens through `savedGroups.openSaved`.
  - A closed entry reopens through `tabs.reopenClosed(id)`.
  - Empty sections are hidden, and when everything is empty a short hint shows ("Type an address above").
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test:**
  - Ctrl+T shows the page, and the address bar has focus.
  - A tile loads in the same tab, and the page goes away.
  - Typing an address and pressing Enter makes it go away.
- [ ] **Step 6: Commit.** `feat: new tab page`

### Task 2: Snapshot a page into a note

**Files:**
- Create: `renderer/snapshot.js`, `test/snapshot.test.js`
- Modify:
  - `main.js`: `page:snapshot`
  - `preload.js`
  - `renderer/shortcuts.js` and its test: Ctrl+Shift+S → `snapshot`
  - `renderer/app.js`
  - `index.html`: 📸 button and drag overlay
  - `README.md`

**Interfaces:**
- Produces `PWSnapshot.dragRect(start, end, bounds): { x, y, width, height } | null`. A drag under 8 px means the whole visible page (`null`), and the result is clamped to `bounds`.
- `workspace.snapshot(webContentsId, rect|null): Promise<dataUrl|null>`. Main checks the sender and that the target is an app tab; it returns `null` for a crashed tab or an empty capture.

- [ ] **Step 1: Write the failing tests:**
  - `dragRect` with the drag in either direction.
  - Clamping.
  - A tiny drag → `null`.
  - The Ctrl+Shift+S mapping.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The overlay covers the page area: a crosshair cursor, the hint "Drag over part of the page, or click to snap all of it · Esc cancels", and a dashed rectangle while dragging.
  - The snapshot is shrunk to WebP and added as `<p><img></p>` plus a source line.
  - A notice with Show follows.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test:**
  - Snap the full page: the note gets an image whose size matches the page area (shrunk if needed).
  - A dragged area of about 300×150 gives an image of about that size.
  - A crashed tab gives a notice.
- [ ] **Step 6: Commit.** `feat: snapshot a page into a note`

### Task 3: Quick note from anywhere

**Files:**
- Create: `quick.html`, `quick-preload.js`, `renderer/quicknote.js`, `test/quicknote.test.js`
- Modify:
  - `main.js`: shortcut, window, IPC `quick:save` / `quick:cancel`, forwarding to the host
  - `preload.js`: `onQuickNote`
  - `renderer/notes-ui.js`: `appendQuick`
  - `renderer/app.js`
  - `README.md`
  - `package.json` build files (`quick.html`, `quick-preload.js` included)

**Interfaces:**
- Produces `PWQuickNote.entryHtml(text, now): string`. It escapes the text, keeps line breaks, and puts a "HH:MM, D Mon" time stamp in front.
- `notesUI.appendQuick(text): Promise<{ ok, id, title }>` adds to the newest note titled "Quick notes", or creates one when there is none or it would pass the size limit.

- [ ] **Step 1: Write the failing tests:**
  - `entryHtml` escapes `<script>`.
  - It keeps lines.
  - It stamps the time.
  - Empty or whitespace-only text gives `''`.
  - jsdom notes-ui: `appendQuick` creates "Quick notes", then adds to it; with that note near the limit, it starts a new one.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Window:** 520×170, frameless, always on top, centred on the screen with the mouse, `skipTaskbar`, content protection, title lock. It's created on the shortcut, then reused.
  - **Keys:** Enter saves and closes, Shift+Enter adds a line, Esc closes.
  - **After saving:** a notice in the main window, "Saved to Quick notes".
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test:**
  - Trigger the shortcut handler, type, press Enter: the "Quick notes" note has the text, and it survives a restart.
  - The window is excluded from capture (display affinity `0x11`).
  - Esc saves nothing.
  - With the panic key active, it still opens.
- [ ] **Step 6: Commit.** `feat: quick note from anywhere`
