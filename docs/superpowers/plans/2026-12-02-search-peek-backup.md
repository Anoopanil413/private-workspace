# Search Engine, Tab Preview, Automatic Backup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the three features picked on the preview page:
1. Choose the search engine used by the address bar.
2. A tab preview when the mouse rests on a tab.
3. An automatic encrypted backup of the notes.

**Architecture:**
- **Search engine:** `renderer/search-engines.js` lists the engines and turns what was typed into an address: the chosen engine, or a keyword for one search (`g visa photo`).
  - `PWTabs.addressToUrl` takes the search prefix.
  - Suggestions say which engine searches.
  - The choice is kept in the host page's `localStorage`, like "Blur when away". It isn't private, and the page needs it at once on start.
  - A small engine button left of the address bar opens a menu. New tabs' home page follows the choice.
- **Tab preview:** `renderer/tab-peek.js` builds the card: title, address, and a picture for a tab that isn't the one shown.
  - A tab that's not on screen can't be captured: `capturePage` on a hidden `<webview>` never returns (checked in Electron 44). So each tab's picture is taken while it's on screen: after it loads, 1 s after it's shown, and when the mouse comes onto the tab bar.
  - The main process captures it, with a 1.5 s limit, as a 320 px JPEG. It's kept in the host page's memory only and dropped when the tab closes.
- **Automatic backup:** `lib/backup.js` holds the rules: the file name, when one is due, and which old copies go.
  - Once a day the main process writes `notes-YYYY-MM-DD.pwnotes` (encrypted like Export: the user's password, scrypt + AES-256-GCM) into a folder the user chose, and keeps the newest 7.
  - The folder and password are saved in `backup.enc` (DPAPI, like the other settings).
  - A "Backups…" dialog on the Notes screen sets it up and shows the last result. "Back up now" runs one.
  - Restoring is the existing Import (with that password).

**Tech Stack:** Electron ^44.8.0, plain JS (UMD renderer modules, CommonJS `lib/`), `node:test` with jsdom. No new dependencies.

**Spec:** The preview cards `search-engine`, `tab-hover-preview` and `auto-backup` in `preview.html`.

## Global Constraints

- **Privacy:**
  - Tab pictures are never written anywhere.
  - Backups are always password-encrypted; there is no plain-text backup.
  - The backup password is never sent to the page after it's set.
- **Backups never delete anything they didn't make:** only `notes-YYYY-MM-DD.pwnotes` files in the chosen folder, beyond the newest 7.
- **A failed backup** (folder gone, USB stick unplugged, disk full) is reported, at most once a day for the same error, and retried every hour.
- **Search keywords** apply only as `keyword + space + words`. Everything else works as before.
- **Pacing:** one task at a time, committed when it's done and checked. Never pushed.

## Review Focus

1. **Backup:**
   - Pruning can never remove another file.
   - A backup during a note save can't write half a file (temporary file, then rename).
   - The password can't leak to the page.
   - The folder dialog is protected from capture.
2. **Tab preview:**
   - The capture can't hang the main process or the page.
   - The card never shows over a menu or while dragging.
   - Closed tabs' pictures are dropped.
3. **Search engine:** what was typed maps to the same addresses as before for non-searches. Suggestions and Enter agree.

---

### Task 1: Choose your search engine

**Files:** Create `renderer/search-engines.js`, `test/search-engines.test.js`. Modify `renderer/tabs.js`, `renderer/suggest.js`, `renderer/app.js`, `index.html`, tests of tabs/suggest.

- [ ] Failing tests first:
  - `resolve(input, engineId)` returns `{ url, engine }`: the chosen engine searches; keywords `d g b br sp` search once; addresses are unchanged.
  - `engineById` falls back to DuckDuckGo.
  - `typedItem` says "Search Google for …".
- [ ] Engine button + menu; choice saved; home page of new tabs follows it.
- [ ] Smoke test: pick Google, type words → google.com/search; `b words` → Bing; an address still opens; after a restart, still Google. Commit.

### Task 2: Tab preview on hover

**Files:** Create `renderer/tab-peek.js`, `test/tab-peek.test.js`. Modify `main.js` (IPC `page:thumb`), `preload.js`, `renderer/app.js`, `index.html`.

- [ ] Failing tests: `peekCard(tab, { active, thumb })` (title, bare address, picture only for other tabs, "Not loaded yet" for a restored tab), `peekPosition` (kept inside the window).
- [ ] Capture moments as above; card after 500 ms rest; hidden on leave, mouse down, drag, scroll, menu, window blur; the tab's native tooltip is not shown with it.
- [ ] Smoke test: hover a background tab → card with its picture; active tab → no picture; closed tab's picture dropped. Commit.

### Task 3: Automatic encrypted backup

**Files:** Create `lib/backup.js`, `test/backup.test.js`, `renderer/backup-ui.js`, `test/backup-ui.test.js`. Modify `main.js`, `preload.js`, `renderer/app.js`, `index.html`, `README.md`, `preview.html`.

- [ ] Failing tests: `backupName`, `isDue`, `toPrune` (only our names, newest 7 kept), `validateBackup`, `backupStatus` text.
- [ ] Main: store, IPC `backup:get` / `backup:choose-folder` / `backup:set` / `backup:now`, hourly check, write temp + rename, prune, notices.
- [ ] Dialog on the Notes screen.
- [ ] Smoke test: set folder + password → a file appears and Import with that password restores it; 9 days of files → 7 kept, other files untouched; folder removed → error shown; restart keeps the setting. Commit.
- [ ] README and preview `BUILT`. Commit.
