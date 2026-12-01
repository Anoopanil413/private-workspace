# Tab Actions, Recently Closed, Reading View, Images in Notes, Camera & Mic Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the five features picked on the preview page:
1. More tab actions.
2. A recently closed list (tabs and whole groups).
3. Reading view.
4. Images in notes.
5. Camera and microphone per site.

**Architecture:**
- **Tab actions and recently closed:** extend `renderer/tabs.js` (duplicate, close others/right, closed-entry stack) and the tab right-click menu in `renderer/app.js`. The closed list stays in memory only.
- **Reading view:**
  - The host page reads the page's HTML through `webview.executeJavaScript`, parses it with `DOMParser` (an inert document, so no script runs), extracts the article with Mozilla Readability (`@mozilla/readability` 0.6.0, Apache-2.0, no dependencies), and cleans it with the notes sanitizer.
  - It is shown as an overlay over the page in the host page, so it is protected like the rest.
- **Images in notes:**
  - The sanitizer allows `<img>` with a bitmap `data:` URL only (PNG/JPEG/GIF/WebP, no SVG, no remote URLs).
  - Images are pasted, dropped, or added from a page; they are shrunk (longest side 1600 px, WebP) before they go into the note, which is stored encrypted as today.
  - Note size limits rise to fit.
- **Camera and microphone:**
  - The session's permission handler asks the host page, which shows an in-app bar. Stored "always" choices go into an encrypted `site-perms.enc`.
  - "Allow once" lasts until the tab leaves the site.
  - A small page-world wrapper reports live camera/mic tracks so the tab can show 🎥 🎙.
  - Screen sharing (`display-capture`) stays refused, because its picker can't be protected.

**Tech Stack:** Electron ^44.8.0, plain JS (UMD renderer modules), `node:test` with jsdom 31.0.0. New dependency: `@mozilla/readability` 0.6.0 (pinned exactly).

**Spec:** The preview cards `tab-actions`, `recently-closed`, `site-permissions`, `note-images` and `reading-view` in `preview.html`.

## Global Constraints

- **Privacy:**
  - Camera and microphone are never granted without a choice in the app.
  - The "always" choices are encrypted; Block is not remembered, so the site asks again next time.
  - The recently closed list is never written to disk.
  - Reading view sends nothing anywhere.
- **Images:**
  - Only `data:image/(png|jpeg|gif|webp);base64,…` survives the sanitizer, never SVG or remote images.
  - At most 3 MB per image after shrinking.
  - A note's body may be at most 15 MB; the old limit was 1 MB.
- **Limits:**
  - The closed list keeps 25 entries.
  - Reading view reads at most 5 MB of page HTML.
- **Pacing:** one task at a time, committed when it's done and checked. Never pushed.

## Review Focus

1. **A note with images exported as `.txt`:** each image becomes `[image]`. In `.pwnotes` the images are kept.
2. **A page that asks for the camera while you're on another tab:** the request waits for that tab's bar, and is refused if the tab closes or navigates.
3. **Reading view on a page with no article** (search results, an app): it says "No article found on this page" and the page stays as it is.
4. **Close group, then the closed list:** reopening the group brings back all its tabs, as a group with the same name and colour.
5. **Pasting a huge photo (6000×4000) into a note:** it's shrunk, and the note still saves.

---

### Task 1: More tab actions

**Files:**
- Modify:
  - `renderer/tabs.js`: `duplicate`, `closeOthers`, `closeRight`
  - `test/tabs-groups-dom.test.js`
  - `renderer/app.js`: tab menu
  - `README.md`

- [ ] **Step 1: Write the failing tests** (jsdom):
  - `duplicate(id)` opens the same URL right after the tab, in the same group, and makes it active.
  - `closeOthers(id)` leaves only that tab.
  - `closeRight(id)` closes the tabs after it (collapsed groups included).
  - Closed tabs go on the reopen stack in order.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** The tab menu becomes:
  - Reload
  - Duplicate
  - Mute tab / Unmute tab
  - —
  - the group items
  - —
  - Close tab
  - Close other tabs (off when it's the only tab)
  - Close tabs to the right (off when there are none)
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test.** Use each item on real tabs.
- [ ] **Step 6: Commit.** `feat: more tab actions (duplicate, mute, close others/right)`

### Task 2: Recently closed tabs and groups

**Files:**
- Modify:
  - `renderer/tabs.js`: the closed stack holds entries
  - `test/tabs-groups-dom.test.js`
  - `renderer/app.js`: ↺ pop-over
  - `index.html`
  - `README.md`

**Interfaces:**
- **Closed entries:**
  - A tab: `{ kind: 'tab', url, title, closedAt }`.
  - A group: `{ kind: 'group', name, color, tabs: [{ url, title }], closedAt }`.
- **API:**
  - `tabs.closedList()`, newest first.
  - `tabs.reopenClosed(index)`.
  - `reopen()` (Ctrl+Shift+T) reopens the newest entry: a whole group if that was the last thing closed.

- [ ] **Step 1: Write the failing tests:**
  - Closing a tab adds one entry.
  - Close group adds one group entry, not one per tab.
  - `reopenClosed` on a group entry brings back its tabs as a group with the same name and colour.
  - At most 25 entries.
  - Only web pages are recorded.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - A **↺** button sits next to 🗂 (left side).
  - Its pop-over lists the entries (dot, title, "N min ago"); a click reopens one.
  - The list is empty after a restart (memory only).
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test:**
  - Close two tabs and a group.
  - ↺ lists three entries.
  - Reopening the group restores it.
  - Ctrl+Shift+T reopens the newest.
- [ ] **Step 6: Commit.** `feat: recently closed tabs and groups`

### Task 3: Reading view

**Files:**
- Create: `renderer/reader.js`, `test/reader.test.js`
- Modify:
  - `package.json` and lock: `@mozilla/readability` 0.6.0
  - `index.html`: 📖 button (left side), overlay, script tag
  - `renderer/app.js`
  - `README.md`

**Interfaces:**
- Produces `PWReader.extract(html, url, { Readability, sanitize, DOMParser }) → { title, byline, html } | null`. It returns `null` when there's no article.

- [ ] **Step 1: Write the failing tests** (jsdom):
  - An article page with ads, sidebars and a `<script>` gives its title, and paragraphs without the script or the ad text.
  - A search-results-like page gives `null`.
  - Links come out as plain text (sanitizer).
  - More than 5 MB of HTML gives `null`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Overlay toolbar:** A−, A+, light/dark, "Add selection to note", Close (Esc).
  - **Lifetime:** it's per tab; switching tabs closes it.
  - **No article:** the notice "No article found on this page".
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test:**
  - A local article page opens in reading view, with no ad text; Esc closes it.
  - A results page shows the notice.
- [ ] **Step 6: Commit.** `feat: reading view`

### Task 4: Images in notes

**Files:**
- Modify:
  - `renderer/rich-text.js` and its test: the `img` rule; `htmlToText` → `[image]`
  - `lib/notes-store.js` and its test: limits
  - `renderer/rich-editor.js`: paste and drop of image files, shrinking
  - `renderer/context-menu.js` and `renderer/app.js`: "Add image to note"
  - `main.js`: `page:image-data` (fetch through the page session, capped)
  - `preload.js`
  - `index.html`: CSS
  - `README.md`

**Interfaces:**
- Produces:
  - `PWRichText.isSafeImageSrc(src): boolean`
  - `PWRichEditor.shrinkImage(blob, { maxSide: 1600, type: 'image/webp', quality: 0.85 }): Promise<dataUrl>`
  - `workspace.imageData(webContentsId, src): Promise<dataUrl|null>`

- [ ] **Step 1: Write the failing tests:**
  - **The sanitizer keeps:**
    - `<img src="data:image/png;base64,…">`, with its `alt`, and nothing else on the tag.
  - **The sanitizer drops:**
    - `src="https://…"`
    - `data:image/svg+xml`
    - `javascript:`
    - an `onerror` attribute
  - **`htmlToText`:** it gives `[image]` for an image.
  - **The notes store:**
    - It accepts a 10 MB body and refuses one over 15 MB.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Paste or drop:**
    - Image files are shrunk and inserted at the caret as `<img>`.
    - Images over 3 MB after shrinking are refused, with a notice.
  - **Right-click an image on a page** → "Add image to note ▸" (the same targets as text). It's fetched in main (20 MB cap, 10 s), shrunk in the host, and appended with a source line.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test:**
  - Paste a 3000×2000 PNG: it ends up ≤ 1600 px wide, and the note saves.
  - Restart: the image is still there, and `notes.enc` isn't readable.
  - Add an image from a page.
  - Export `.txt`: `[image]`.
- [ ] **Step 6: Commit.** `feat: images in notes`

### Task 5: Camera and microphone per site

**Files:**
- Create: `lib/site-perms.js`, `test/site-perms.test.js`
- Modify:
  - `main.js`: permission handlers, pending requests, `perm:*` IPC, `site-perms.enc`
  - `webview-preload.js`: live-track reporting
  - `preload.js`
  - `renderer/app.js`: request bar, tab indicator, nav badge and pop-over
  - `renderer/tabs.js`: indicator
  - `index.html`
  - `README.md`

**Interfaces:**
- Produces:
  - `validatePerms(x)`
  - `permFor(prefs, host): 'allow'|undefined`
  - `setPerm(prefs, host, 'allow'|null)`
  - `mediaKinds(details): ['camera'|'microphone']`
- Messages:
  - Main → host: `perm:ask { id, webContentsId, host, kinds }`.
  - Host → main: `perm:answer { id, choice: 'block'|'once'|'always' }`.
  - `perm:list` and `perm:revoke`.
  - Page → main: `media:live { video, audio }`.

- [ ] **Step 1: Write the failing tests:**
  - `validatePerms` drops bad hosts and values.
  - `setPerm` with null removes a site.
  - `mediaKinds` maps `mediaTypes: ['video', 'audio']` → `['camera', 'microphone']`, and empty → both.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Permission requests:** `media` requests from the app's tabs ask the host page. They are refused straight away when:
    - the host page is gone;
    - the request isn't from a web page;
    - it's `display-capture`.
  - **The check handler** allows `media` for sites with "always", or "once" on that tab for the same host.
  - **"Allow once"** ends when the tab goes to another host or closes.
  - **Pending requests** are refused if the tab closes or navigates first.
  - **The bar** sits above the page of the requesting tab and appears when that tab is shown.
  - **🎥 / 🎙 on the tab** comes from live tracks (`media:live`).
  - **The nav badge 🎥** shows for an allowed site; its pop-over offers "Block from now on" and lists all allowed sites with Remove.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test** (Chromium fake devices: `--use-fake-device-for-media-stream`, no auto-grant):
  - `getUserMedia` shows the bar; Block → the page gets `NotAllowedError`.
  - Allow once → the stream works and 🎥 🎙 show on the tab.
  - Reload → it asks again after navigating away; Always → no bar after a restart.
  - Remove the site from the list → it asks again.
  - `site-perms.enc` isn't readable.
- [ ] **Step 6: Commit.** `feat: camera and microphone per site`
