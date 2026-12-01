# Tab Icons, Site Zoom, Address Suggestions, Picture-in-Picture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the four features picked on the preview page:
1. Site icons on tabs, a 🔊 on tabs playing sound, and click-to-mute.
2. Zoom remembered per site.
3. Suggestions under the address bar.
4. Picture-in-picture video.

**Architecture:**
- **Tab icons:** the main process fetches a page's favicon through that page's own session, so it uses the page's partition, cookies and ad blocking. The fetch is size- and time-capped (`lib/fetch-capped.js`). The icon reaches the host page as a `data:` URL; its CSP already allows `img-src data:`, so the host page never contacts sites itself.
- **Sound:** comes from `audio-state-changed` / `isCurrentlyAudible()`. Mute uses the webview's `setAudioMuted`.
- **Zoom per site:** a new encrypted store `zoom-sites.enc` (`lib/secure-store.js`, like `dark-sites.enc`). The main process applies a site's zoom after each main-frame navigation. The host page saves a site's zoom whenever it changes the zoom.
- **Address suggestions:** a pure ranking module, `renderer/suggest.js`, works over the open tabs, quick-open links and saved groups. It is drawn as an HTML drop-down under the address bar (protected like the rest).
- **Picture-in-picture:** Chromium's own video PiP, started from the right-click menu on a video (`executeJavaScript(…, userGesture=true)`). `native-guard.js` already protects every window this process creates; PiP is checked against it.

**Tech Stack:** Electron ^44.8.0, plain JS (UMD renderer modules), `node:test` with jsdom 31.0.0. No new dependencies.

**Spec:** The preview cards `tab-icons`, `url-suggest`, `site-zoom` and `pip` in `preview.html`.

## Global Constraints

- **Privacy:**
  - Per-site zoom (host names are browsing history) is stored encrypted. An unreadable file means a fresh start, never an error.
  - Favicons are never fetched by the host page, and never stored on disk.
- **Limits:**
  - **Favicon:** at most 64 KB, fetched within 5 s, and only `image/*` that isn't SVG (an SVG can carry script).
  - **Zoom:** at most 1000 sites, with factors between 0.25 and 5.
  - **Suggestions:** at most 8.
- **Zoom:** 100 % is the default and isn't stored. Zoom resets to the site's value on every new page of that site, as in Chrome.
- **Suggestions:**
  - Never sent anywhere: there's no online search-suggestion service.
  - ↑ ↓ choose, Enter goes, Esc closes the list (a second Esc restores the address, as today).
  - An open tab is offered as "Switch to tab".
- **PiP:** the floating window must be capture-protected (`SetWindowDisplayAffinity`, checked in a smoke test). If it can't be protected, PiP isn't offered.
- **Pacing:** one task at a time, committed when done and checked. Never pushed.

## Review Focus

1. **A site whose favicon is huge, slow or SVG:** no icon is shown (the default dot), and nothing hangs. Tested (`faviconOk`).
2. **Zoom on a site, then a link to another site:** the other site opens at its own zoom (or 100 %). Tested (`zoomFor`) and smoke-tested.
3. **Typing quickly, then Enter before suggestions update:** Enter goes to what was typed, unless a suggestion was chosen with the arrow keys. Tested (`pickOnEnter`).
4. **A muted tab that navigates:** it stays muted (as in Chrome). Smoke-tested.
5. **PiP while the main window is hidden by the panic key:** the PiP window hides too. `panic.js` hides every window of the process. Smoke-tested.

---

### Task 1: Site icons on tabs, sound indicator, mute

**Files:**
- Create: `renderer/tab-media.js`, `test/tab-media.test.js`
- Modify:
  - `main.js`: favicon fetch, `tab:favicon` / `tab:audio` messages to the host
  - `preload.js`
  - `renderer/tabs.js`: icon and sound elements, mute
  - `renderer/app.js`
  - `index.html`: CSS
  - `README.md`

**Interfaces:**
- Produces:
  - `PWTabMedia.faviconOk({ contentType, size }): boolean`
  - `PWTabMedia.audioLabel({ audible, muted }): '' | '🔊' | '🔇'`
  - Main → host messages `tab:favicon { webContentsId, dataUrl }` and `tab:audio { webContentsId, audible }`. `workspace.onTabFavicon(fn)` and `workspace.onTabAudio(fn)`.
  - `tabs.setFavicon(tabId, dataUrl|null)`, `tabs.setAudible(tabId, bool)`, `tabs.toggleMute(tabId)`.
  - The tab's `muted` state survives navigation.

- [ ] **Step 1: Write the failing tests.**
  - **`faviconOk`:**
    - `image/png` 2 KB → true.
    - `image/svg+xml` → false.
    - `text/html` → false.
    - 70 KB → false.
    - A missing type → false.
  - **`audioLabel`:**
    - audible, not muted → 🔊.
    - Muted → 🔇 (whether audible or not).
    - Silent → ''.
  - **jsdom, `tabs.js`:**
    - `setFavicon` puts an `<img>` with that `src` in the tab, and `null` removes it.
    - `setAudible(true)` shows the 🔊 button.
    - Clicking it calls `webview.setAudioMuted(true)` and shows 🔇, and doesn't activate the tab.
    - After a `did-navigate` the tab is still muted.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use the first `favicons[]` URL that is `http(s)` or `data:`. Clear the icon on main-frame navigation to another host, until the new icon arrives.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test.**
  - A local site serving `/favicon.png` shows it on its tab.
  - An SVG favicon shows none.
  - A page playing an `<audio>` shows 🔊, a click mutes it (`isAudioMuted()` is true), and it stays muted after navigating.
- [ ] **Step 6: Commit.** `feat: site icons on tabs, sound indicator and mute`

### Task 2: Remember zoom per site

**Files:**
- Create: `lib/site-zoom.js`, `test/site-zoom.test.js`
- Modify:
  - `main.js`: store, `zoom:set` IPC, apply after navigation
  - `preload.js`
  - `renderer/app.js`: save after each zoom action
  - `README.md`

**Interfaces:**
- Produces:
  - `validateZoomPrefs(x): { version: 1, sites: { [host]: factor } }`
  - `zoomFor(prefs, url): number`. It returns 1 for unknown hosts and non-web pages.
  - `setSiteZoom(prefs, host, factor): prefs`. A factor of 1 removes the entry, and the function never changes its input.
  - `workspace.zoom.set(url, factor)`

- [ ] **Step 1: Write the failing tests.**
  - **`validateZoomPrefs`:**
    - Garbage → empty.
    - A bad host or a factor outside 0.25–5 is dropped.
    - At most 1000 sites are kept.
  - **`zoomFor`:**
    - It matches the URL's host.
    - `about:blank` → 1.
  - **`setSiteZoom`:**
    - 1.25 stores the site.
    - 1 removes it.
    - The input is left unchanged.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Store:** created in `setupSession`, next to `darkStore`, and added to `waitForSaves`.
  - **Applying:** on a webview `did-navigate` (main frame), `contents.setZoomFactor(zoomFor(prefs, url))`.
  - **Saving:** the host page's zoom actions (keys, Ctrl+wheel, badge reset) call `workspace.zoom.set(tab.url, factor)`.
  - **IPC:** accepted only from `mainWin.webContents`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test.**
  - Zoom site A to 125 %, open site B: B is at 100 %.
  - Back to A: 125 %.
  - Restart, open A: 125 %, and the badge shows it.
  - `zoom-sites.enc` isn't plain text.
- [ ] **Step 6: Commit.** `feat: remember zoom per site`

### Task 3: Address bar suggestions

**Files:**
- Create: `renderer/suggest.js`, `test/suggest.test.js`
- Modify:
  - `renderer/app.js`: drop-down under `#url`
  - `renderer/bookmarks.js`: `list()`
  - `renderer/groups-ui.js`: `list()`
  - `index.html`
  - `README.md`

**Interfaces:**
- Produces:
  - `PWSuggest.suggest(query, { tabs: [{id,title,url}], bookmarks: [{title,url}], groups: [{id,name,tabs}], activeId }): Item[]`, where `Item = { kind: 'tab'|'bookmark'|'group'|'go'|'search', label, detail, url?, tabId?, groupId? }`.
  - `PWSuggest.pickOnEnter(items, selectedIndex, typed): Item`
  - `bookmarks.list()` and `savedGroups.list()`

- [ ] **Step 1: Write the failing tests.**
  - **`suggest`:**
    - An empty query → [].
    - `'mai'` puts open tabs first ("Switch to tab"; the active tab is never offered), then quick-open links, then saved groups, then one last item:
      - "Go to <url>" when the text is an address (`PWTabs.addressToUrl` is not a search);
      - "Search DuckDuckGo for …" otherwise.
    - Matching ignores case, and matches the title or the address without `https://` / `www.`.
    - At most 8 items. The same URL appears only once (a tab beats a bookmark).
  - **`pickOnEnter`:**
    - With no selection it gives the `go` or `search` item for what was typed.
    - With a selection it gives that item.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Drop-down:** under `#url`, redrawn on `input`.
  - **Keys:**
    - ↑ ↓ move the highlight (wrapping).
    - Enter: a tab → activate it; a group → `savedGroups.openSaved`; otherwise navigate.
    - Esc closes the list first; a second Esc restores the address.
  - **Mouse:** a click picks.
  - **Closing:** blur closes the list; a click on it still counts.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test.**
  - Type "loc": an open tab on localhost is offered first, ↓ then Enter switches to it.
  - Type "exa": a quick-open link appears.
  - A saved group's name opens it.
  - Esc, Esc restores the address.
- [ ] **Step 6: Commit.** `feat: address bar suggestions`

### Task 4: Picture-in-picture video

**Files:**
- Modify:
  - `renderer/context-menu.js` and its test: video items
  - `renderer/app.js`
  - `README.md`
- (`native-guard.js` only if the PiP window isn't protected.)

**Interfaces:**
- Produces: `pageMenu` for `mediaType: 'video'` gives "Picture in picture" (action `pip`) and, when its source is web, "Copy video address". Action `pip` runs in the page, with a user gesture:
  - leave PiP if the video is already in it;
  - otherwise `video.requestPictureInPicture()` on the video at the click point.

- [ ] **Step 1: Write the failing test.** `pageMenu` for a video (`mediaType: 'video'`, `srcURL` https) gives "Picture in picture" and "Copy video address". A `blob:` source gives only "Picture in picture".
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** If the video is already in PiP, the label is "Leave picture in picture", using `document.pictureInPictureElement` from the page.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Smoke test.**
  - A local `<video>` page: right-click → Picture in picture opens a PiP window.
  - That window is protected (`native-guard` status `applied` increases; `GetWindowDisplayAffinity` reports it).
  - The panic key hides it and restores it.
  - Leaving PiP from the menu works.
- [ ] **Step 6: Commit.** `feat: picture-in-picture video from the right-click menu`
