# Browser Basics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make everyday browsing behave like Chrome/Edge where it doesn't yet, as picked by the user from the browser-basics check:
- Right-click menus for text boxes (with spelling fixes), links, images, and the page.
- A loading spinner with Stop.
- A message for crashed pages.
- The current tab kept visible.
- ← → greyed out when there's nowhere to go.
- Video fullscreen.
- Ctrl + mouse-wheel zoom.
- Ctrl+click opening links in a new tab.
- Tabs dragged to a new place, into a group or out of it (added by the user during Task 1).

**Architecture:**
- **Right-click:** the menus extend the app's HTML right-click menu (`renderer/context-menu.js`, built from the webview's `context-menu` params), so they stay inside the protected window. Actions use the `<webview>` methods (`cut`, `paste`, `replaceMisspelling`, `downloadURL` …). Copying an image and copying a link go through two small main-process IPC calls, since `copyImageAt` exists only on `webContents`.
- **Loading, crashes, ← →:** loading state, crashes and history state come from webview events in `renderer/tabs.js`, painted by `renderer/app.js`. Esc while a page loads is handled in the main process (`webContents.isLoading()`), so Esc keeps reaching pages that have finished loading.
- **Fullscreen and Ctrl+wheel:** both are handled from the main process's webview `webContents` events (`enter-/leave-html-full-screen`, `zoom-changed`).

**Tech Stack:** Electron ^44.8.0, plain JS (UMD renderer modules), `node:test` with jsdom 31.0.0. No new dependencies.

**Spec:** The user's pick from the browser-basics check (2026-12-01): items 2, 3, 4, 5, 6, 8, 9, 10, 11. Items 1 (unreachable-site page) and 7 (password prompt) were not picked. Added during Task 1: "drag and move the tabs, to put them inside a group, not just moving here and there".

## Global Constraints

- **Protected window:** every new menu is part of the host page (HTML), never a native Windows menu.
- **Copying:**
  - Clipboard writes happen only from a menu pick, in the main process, with a sender check.
  - A page can never trigger a copy itself.
- **Links:** "Open link in new tab" only for `http(s)` links. Other schemes (`mailto:` …) stay blocked as today.
- **Images:** "Save image" goes through the normal download path, which saves to `Downloads\Private Workspace` with no Save dialog.
- **Esc:** stops a page only while it is loading. Otherwise the page gets Esc as usual, so dialogs and video players keep working.
- **Pacing:** one task at a time, each committed when it's done and checked (never pushed: the user pushes at the end).

## Review Focus

1. **Right-click in a password field:**
   - Paste is allowed.
   - Copy and Cut follow Chromium's `editFlags`, so they are off for password fields.
   - Tested (`pageMenu` uses `editFlags`).
2. **Right-click on a link that is also an image:** both the link items and the image items appear. Tested.
3. **Esc in a page that has finished loading:** the page receives it, nothing is stopped. Tested (`shouldStopOnEsc`).
4. **A crashed tab that is reloaded:** the crash message goes away. Smoke-tested.
5. **Leaving fullscreen with Esc, and the page leaving fullscreen by itself:** the window and layout come back. Smoke-tested.

---

### Task 1: Right-click menus (text boxes, spelling, links, images, page)

**Files:**
- Modify:
  - `renderer/context-menu.js`: `pageMenu`, `disabled` items
  - `test/context-menu.test.js`
  - `renderer/app.js`: run the menu actions
  - `main.js`: `page:copy-image`, `page:copy-text` IPC
  - `preload.js`
  - `README.md`

**Interfaces:**
- Produces:
  - `PWContextMenu.pageMenu(params, { sideNote, recent, canGoBack, canGoForward }): Item[]`. `params` is Electron's `ContextMenuParams`.
  - `Item` gains `disabled?: true` (drawn greyed out, can't be picked).
  - Action names:
    - Spelling and text boxes: `spell` (with `word`), `undo`, `redo`, `cut`, `copy`, `paste`, `paste-plain`, `select-all`.
    - Links: `open-link`, `copy-link`.
    - Images: `open-image`, `copy-image`, `copy-image-url`, `save-image`.
    - Page: `back`, `forward`, `reload`.
    - Notes: `add` (as today).

- [ ] **Step 1: Write the failing tests.**
  - **Text box** (`isEditable`):
    - The items are Undo, Redo, —, Cut, Copy, Paste, Paste as plain text, —, Select all.
    - Each item is disabled when its `editFlags.canX` is false.
    - With selected text, "Add to note" items follow.
  - **Spelling:** with `misspelledWord: 'teh'` and `dictionarySuggestions: ['the', 'ten']`, the menu starts with `the`, `ten` (action `spell`), then a separator. With no suggestions it starts with a disabled `No spelling suggestions`.
  - **Link** `https://x.test/a`: "Open link in new tab" and "Copy link address". A `mailto:` link gives only "Copy link address".
  - **Image** (`mediaType: 'image'`, `srcURL`): "Open image in new tab", "Copy image", "Copy image address", "Save image". A link that is also an image gets both sets of items.
  - **Plain page** (nothing selected, not editable, no link or image): Back, Forward, Reload. Back and Forward are disabled when the page can't go back or forward.
  - **Selected text on the page:** unchanged (Copy, Add to …), as in Task 2 of the previous plan.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - **Menu:** `pageMenu` replaces `selectionMenu` at the call site; `selectionMenu` stays, used inside it. `createMenu` draws `disabled` buttons with `aria-disabled`, and they can't be picked.
  - **Actions in `app.js`:**
    - Text boxes and spelling: the webview's `undo`, `redo`, `cut`, `copy`, `paste`, `pasteAndMatchStyle`, `selectAll`, `replaceMisspelling(word)`.
    - Open in new tab: `tabs.open(url, { background: false })`.
    - Copy link address and copy image address: `workspace.copyText(url)`.
    - Copy image: `workspace.copyImage(webContentsId, x, y)`.
    - Save image: `webview.downloadURL(srcURL)`.
    - Page: back, forward and reload on the webview.
  - **Main process:**
    - `page:copy-text` and `page:copy-image` are accepted only from `mainWin.webContents`.
    - `page:copy-image` only acts on a `webview` `webContents` whose host is `mainWin.webContents`.
    - Texts are capped at 8 KB.
- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Smoke test in the real app** (scratchpad harness):
  - Right-click in an input: Paste puts clipboard text in, and Cut and Copy work on a selection.
  - A misspelled word shows suggestions, and picking one replaces it.
  - Right-click a link: Open in new tab opens it, and Copy link address puts it on the clipboard.
  - Right-click an image: Copy image puts an image on the clipboard, and Save image lands in `Downloads\Private Workspace` (deleted afterwards).
  - Right-click empty page: Back is disabled on the first page.
- [ ] **Step 6: User check, then commit.** `feat: right-click menus for text boxes, links, images and pages`

### Task 2: Loading spinner and Stop, crashed pages, ← → state, current tab visible

**Files:**
- Modify:
  - `renderer/tabs.js` and `test/tabs-groups-dom.test.js` (or a new `test/tabs-dom.test.js`)
  - `renderer/app.js`
  - `renderer/shortcuts.js` and its test (`shouldStopOnEsc`)
  - `main.js`: Esc while loading
  - `index.html`: spinner, crash overlay, disabled styles
  - `README.md`

**Interfaces:**
- Produces:
  - `tab.loading: boolean` and `tab.crashed: boolean`, set from `did-start-loading`, `did-stop-loading` and `render-process-gone`.
  - `crashed` is cleared on the next `did-start-loading`.
  - Changes are reported through `onChange` (when it's the active tab) and painted on the tab.
  - `PWShortcuts.shouldStopOnEsc(input, isLoading): boolean`: plain Esc on key-down, while loading.

- [ ] **Step 1: Write the failing tests.**
  - **`shouldStopOnEsc`:** Esc while loading → true. Esc when not loading → false. Shift+Esc → false. Key-up → false.
  - **jsdom, `tabs.js`:**
    - Firing `did-start-loading` on a tab's webview adds the `loading` class to its tab, and `did-stop-loading` removes it.
    - `render-process-gone` sets `crashed`, and the next `did-start-loading` clears it.
    - Activating the last of 30 tabs calls `scrollIntoView` on it (stubbed in jsdom).
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - **Tab:** a small spinner (CSS) replaces the tab's first 14 px while it loads.
  - **⟳ button:**
    - While the active tab loads, it shows ✕ (title "Stop (Esc)") and stops the page.
    - Otherwise it shows ⟳ and reloads.
  - **Esc:**
    - In the host page (not in the address bar or a text box), Esc stops a loading page.
    - In a page, the main process stops it when `shouldStopOnEsc` says so.
  - **← →:** `disabled` follows `canGoBack()` / `canGoForward()` of the active webview, updated on navigation, tab switch, and `did-stop-loading`.
  - **Crashed page:** an overlay over the webviews area for the active crashed tab reads "This page crashed. [Reload]", and the tab title gets "💥". Reload calls `webview.reload()`.
  - **Current tab visible:** `activate()` and `open()` call `el.scrollIntoView({ block: 'nearest', inline: 'nearest' })`.
- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Smoke test:**
  - A slow local page (the server waits 3 s) shows the spinner and ✕, and Esc in the page stops it.
  - Esc in a page that has finished loading reaches the page (key listener).
  - A forced renderer crash shows the overlay, and Reload brings the page back.
  - ← is disabled on a new tab's first page and enabled after one navigation.
  - With 30 tabs, the active tab is inside the strip.
- [ ] **Step 6: User check, then commit.** `feat: loading spinner and stop, crashed-page message, back/forward state`

### Task 3: Fullscreen video, Ctrl+wheel zoom, Ctrl+click

**Files:**
- Modify:
  - `main.js`: fullscreen and `zoom-changed`
  - `renderer/app.js`
  - `index.html`: `body.page-fullscreen` CSS
  - `README.md`

- [ ] **Step 1: Reproduce each with real input** (systematic-debugging): fullscreen from a click on a page button, Ctrl+wheel over a page, and Ctrl+click on a link. Record what Electron reports (`enter-html-full-screen`, `zoom-changed`, the `setWindowOpenHandler` disposition), and write the failing test the cause allows. A pure decision (for example the zoom step for `zoom-changed`) gets a unit test; window-level behaviour gets a smoke test.
- [ ] **Step 2: Implement.**
  - **Fullscreen:**
    - On the webview's `enter-html-full-screen`, the main window goes fullscreen.
    - The host page adds `body.page-fullscreen`, which hides everything but the active webview, laid out to fill the window.
    - On `leave-html-full-screen`, or Esc from the page, both are undone.
  - **Ctrl+wheel:** `zoom-changed` (`in`/`out`) on a webview runs the same `zoom-in` / `zoom-out` actions as Ctrl+= / Ctrl+-, so the zoom badge updates.
  - **Ctrl+click:** fixed only if step 1 shows it is broken with real input.
- [ ] **Step 3: Run** `npm test`. Expected: all PASS.
- [ ] **Step 4: Smoke test:**
  - Fullscreen fills the window, and Esc returns to the normal layout.
  - Ctrl+wheel up changes the zoom to 110 % and the badge shows it.
  - Ctrl+click opens a new background tab.
- [ ] **Step 5: User check, then commit.** `fix: video fullscreen, Ctrl+wheel zoom and Ctrl+click`

### Task 4: Drag tabs to reorder them, into a group and out of it

**Files:**
- Modify:
  - `renderer/tab-groups.js` and its test: `dropPlan`
  - `renderer/tabs.js`: drag and drop on the strip, `moveTab`
  - `test/tabs-groups-dom.test.js`
  - `index.html`: drop marker CSS
  - `README.md`

**Interfaces:**
- Produces:
  - `PWTabGroups.dropPlan(order: [{ id, group }], dragId, targetId, side: 'before'|'after'): { index, group }`. It gives the dragged tab's new position in the order without it, and the group it joins.
  - `tabs.moveTab(tabId, index, group)`
  - A dragged chip moves its whole group.

**Rules (as in Chrome):**
- **Into a group:** dropping between two tabs of the same group, or right after the group's chip, puts the tab in that group.
- **Next to a group:** dropping before the first tab of a group (left half), or after its last tab (right half), puts the tab outside the group, next to it.
- **On ungrouped tabs:** dropping among ungrouped tabs takes the tab out of its group.
- **Dragging a chip:** the group moves as one block and never lands inside another group; it snaps to that group's edge.
- **Collapsed group:** dropping on its chip puts the tab at the end of the group, which stays collapsed (the dragged tab is shown if it's the active one).
- **Contiguity:** a group's tabs always stay together.

- [ ] **Step 1: Write the failing tests** (`dropPlan`, pure):
  - An ungrouped tab dropped between two tabs of G joins G at that place.
  - A tab of G dropped on the left half of G's first tab, or the right half of G's last tab, leaves G and sits next to it.
  - A G tab dropped among ungrouped tabs leaves G.
  - A drop on a collapsed chip joins that group at its end.
  - Dropping a tab onto itself changes nothing.
  - jsdom: `moveTab` keeps both groups contiguous; dragging a chip moves all its tabs.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** HTML5 drag and drop on `.btab` and `.bgroup` (`draggable`), with a 2 px drop marker. The session save follows (`listChanged`), as do linked saved groups (`groupChanged` for the old and new group).
- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Smoke test** with real mouse drag events: reorder; into a group; out of a group; drag a chip; restart keeps the order and groups.
- [ ] **Step 6: Commit.** `feat: drag tabs to reorder them and move them into or out of groups`
