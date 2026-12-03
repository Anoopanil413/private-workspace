# Private Workspace

A desktop app with a **web browser and a notes pad whose contents are hidden from screen capture**.
Screenshots, screen recording, screen sharing (Zoom, Teams, Meet, Discord…) and monitoring apps don't
see it, while you see it normally on your monitor. In a capture the window is simply absent — whatever
is behind it shows instead.

Use it for anything you don't want to appear on a shared or recorded screen: personal browsing,
passwords and banking pages, private notes, messages.

## Requirements

- **Windows 10 version 2004 (May 2020 update) or later**, or Windows 11. The capture exclusion is a
  Windows feature; on older Windows versions the window shows up black in captures, and on macOS/Linux
  it isn't hidden reliably.
- [Node.js](https://nodejs.org/) 18 or later (includes `npm`).

## Install

Run `Private-Workspace-Setup-<version>.exe`. It installs for your Windows user only (no admin rights needed) and
adds Start-menu and desktop shortcuts.

The installer isn't code-signed, so the first time Windows shows **"Windows protected your PC"**: click
**More info → Run anyway**.

Your notes, tabs and settings live in `%APPDATA%\\private-workspace`, the same folder `npm start` uses, so they
carry over between the installed app and a development run.

**Start with Windows** is on after you install (the **⏻ Start with Windows** button in the top bar turns it off or
on). The workspace then starts **hidden** when Windows starts, as if you had pressed the panic key: press
**Ctrl+Shift+H**, or open the app from its icon, to show it. Running with `npm start` never adds it to Windows' start. Uninstalling removes it (an update keeps it).

## Updates

The installed app updates itself from this repository's GitHub Releases: you never run an installer again. It checks
when it starts and every 6 hours and downloads a new version quietly in the background. Then it installs it on its
own, without asking, when nobody is using the workspace:

- right after the PC starts (the workspace starts hidden, before you've shown it), or
- after 20 minutes away from the PC while the workspace is hidden or minimized (open on screen it waits, so a restart
  never pops it up over a film, a game or an unattended PC),

never while a tab plays sound or uses the camera or microphone, or while a quick note is open. Your last note edit and
open tabs are saved first, the new version opens your tabs again, and a workspace that was hidden or minimized
comes back the same way. It
says **"Updated to version X"** when you next see it. It also installs when you close the app, or at once with
**Restart now** on the **"Version X is ready"** notice. If an install fails twice, it waits for you to close the app.
If you're offline, or GitHub can't be reached, nothing is shown and it tries again later. It never installs an
older version. (Running with `npm start` never checks for updates.)

## Run from source

```
git clone https://github.com/Anoopanil413/private-workspace.git
cd private-workspace
npm install     # first time only
npm start
```

If `npm start` says Electron failed to install, run `node node_modules/electron/install.js` once.

## Build the installer

```
npm run dist    # -> dist\Private-Workspace-Setup-<version>.exe and dist\latest.yml
```

The app icon is `build/icon.png`; `npm run icon` redraws it from the SVG in `scripts/make-icon.js`.

## How to release

From a clean working tree on the branch you release from:

```
npm run release:patch   # 1.0.0 -> 1.0.1 (fixes)
npm run release:minor   # 1.0.0 -> 1.1.0 (new features)
npm run release:major   # 1.0.0 -> 2.0.0 (big changes)
```

Each one runs the tests, bumps the version in `package.json`, commits it as `release: v<version>`, creates the
tag `v<version>` and pushes both. The tag starts the **Release** workflow on GitHub Actions
(`.github/workflows/release.yml`): it checks the tag matches `package.json`, runs the tests, builds the installer
and publishes it as a GitHub Release with `latest.yml`. Installed apps find it on their next start or within 6
hours, download it quietly and install it on restart.

A tag that doesn't match `package.json` (for example `v1.2.0` pushed by hand while the version is still 1.1.0)
fails the workflow and publishes nothing. To redo a failed release, fix the problem, delete the tag
(`git push --delete origin v1.2.0` and `git tag -d v1.2.0`) and the draft or partial release on GitHub if one
exists, then tag again.

## Browser shortcuts

The usual browser keys work, also while you're typing inside a web page:

| Keys | Action |
|---|---|
| Ctrl+T | New tab (the cursor goes to the address bar, so you can type straight away) |
| Ctrl+W, Ctrl+F4 / Ctrl+Shift+T | Close tab / reopen the last closed tab |
| Ctrl+Tab, Ctrl+PgDn / Ctrl+Shift+Tab, Ctrl+PgUp | Next / previous tab |
| Ctrl+1 … Ctrl+8 / Ctrl+9 | Go to that tab / the last tab |
| Ctrl+L, Alt+D, F6 | Address bar |
| Ctrl+R, F5 / Ctrl+Shift+R, Ctrl+F5 | Reload / reload without the cache |
| Alt+← / Alt+→, mouse back/forward buttons | Back / forward |
| Ctrl+F, then Enter / Shift+Enter, F3 / Shift+F3 | Find in page, next / previous match |
| Ctrl+= / Ctrl+- / Ctrl+0, Ctrl + mouse wheel | Zoom in / out / reset (remembered per site, also after a restart; stored encrypted in `zoom-sites.enc`) |
| Ctrl+D | Add the page to quick open (its links open in a new tab, or in the tab you're on if that one is blank) |
| Ctrl+Shift+N | Notes beside the page (open / close) |
| Ctrl+Shift+S | Snapshot of the page (or a dragged part) into a note |
| Ctrl+Shift+Space | Quick note, from any app |

The address bar opens sites (`example.com`), local addresses (`localhost:3000`, `192.168.1.10`) and searches
DuckDuckGo for anything else. While you type it suggests your open tabs ("Switch to tab"), quick-open links and saved
groups (↑ ↓ to choose, Enter to go, Esc to close the list). Suggestions come only from what's in the app; nothing
you type is sent anywhere until you press Enter. On the Notes screen only Ctrl+T and Ctrl+Shift+N work (both switch to the browser), so the notes
editor keeps its own keys.

## Tab groups

Right-click a tab for **Reload**, **Duplicate** (a copy right after it, in its group), **Mute tab / Unmute tab**,
**Close tab**, **Close other tabs** and **Close tabs to the right**, plus the group items:

- **Add to new group**: you can type the group's name straight away (Enter keeps it, Esc keeps the default
  `Group N`).
- **Add to group ▸**: one of the open groups.
- **Remove from group**.

A group shows as a coloured chip in front of its tabs. Click the chip to collapse the group into the chip
(it shows how many tabs it has), and click again to expand it. Right-click the chip to **Rename**, change its
**Colour** (8 colours), **Collapse / Expand**, **Ungroup** (its tabs stay open) or **Close group** (Ctrl+Shift+T
reopens the whole group). A group's tabs always sit together. Ctrl+Tab and Ctrl+1 … 9 skip the tabs of a
collapsed group; opening one of them expands the group. Groups, their names, colours and collapsed state come back
with your tabs after a restart (stored encrypted with the session).

**Recently closed:** **↺** (next to 🗂) lists the tabs and whole groups you closed this session, newest first;
click one to reopen it (a group comes back as a group, with its name and colour). The list is kept in memory only
and is empty after a restart. Ctrl+Shift+T reopens the newest one.

**Dragging:** drag a tab to move it. Drop it between two tabs of a group to put it in that group, on a group's
chip to add it to that group, or outside a group (next to it, or among other tabs) to take it out. Drag a chip to move
the whole group. A line (or an outline on the chip) shows where it will land.

### Saved groups

To keep a group for later, right-click its chip → **Save group**. Saved groups are listed in **🗂** (next to
reload). **Open** brings all its tabs back as that group: only the first one loads straight away, the others when
you click them. If it's already open, **Show** goes to it instead of opening a second copy. **＋ Save open tabs as a
group** puts every page that isn't in a group yet into a new saved group (type its name).

A saved group stays linked to its open copy: tabs you add, close or navigate, a new name or colour are saved
automatically a second later. **Close group** keeps the saved copy as it was, so you can close it and reopen it
later. To stop updating it, right-click the chip → **Saved ✓ · Stop saving** (the saved copy stays in 🗂).
**🗑** in 🗂 deletes a saved group; its tabs stay open if they are. Up to 50 saved groups of 50 tabs each. They're
stored encrypted (Windows DPAPI) in `groups.enc`, like your notes and tabs.

## Notes beside the page

Click **📝** next to the address bar, or press **Ctrl+Shift+N** (also while you're in a web page), to open a
note on the right of the page, so you can read and write at the same time. Click the note's title at the top
of the panel to pick or search another note; **＋** starts a new one. Drag the panel's left edge to resize it.
The app remembers whether it was open and its width. It's the same note as on the Notes screen: while you type
in it, the formatting keys below work, and browser keys the editor doesn't use (Ctrl+T, Ctrl+W, Ctrl+L …) still
do. In a very narrow window the panel hides until there's room.

## Loading, crashes and the tab bar

- **While a page loads**, its tab shows a spinner and ⟳ turns into **✕** (Stop). **Esc** stops it too, from the page
  or the app (once a page has loaded, Esc goes to the page as usual, for its dialogs and video players).
- **← →** are greyed out when there's nowhere to go back or forward to.
- **A crashed page** shows "This page crashed" with **Reload**, and its tab gets 💥.
- **With many tabs**, the tab you switch to is scrolled into view in the tab bar.
- **Site icons** show on tabs. They're fetched through the page's own session (small bitmap icons only, never SVG)
  and never saved to disk.
- **A tab playing sound** shows 🔊; click it to mute that tab (🔇, click again to unmute). A muted tab stays muted
  when it goes to another page.
- **Fullscreen video** (YouTube's ⛶ button, F in most players) fills the whole screen; Esc brings the workspace back.
- **Ctrl+click** or middle-click on a link opens it in a new tab in the background.
- **Rest the mouse on a tab** for half a second to see its full title, address and a small picture of the page. A
  tab that isn't on screen can't be photographed, so its picture is the one taken when you last had it open (after it
  loads, after you switch to it, and when the mouse comes onto the tab bar). Pictures are kept in memory only and
  dropped when the tab closes.

## Camera and microphone (video calls)

The first time a site wants your camera or microphone (Meet, Teams, Zoom on the web …), a bar above the page asks:
**Block**, **Allow once** (until that tab leaves the site) or **Always for this site**. A tab shows 🎥 / 🎙 while it
uses them. On a site you allowed, **🎥** next to the address bar shows that it's allowed, with **Block from now on**
and the list of all sites you allowed (**Remove** takes one back). Screen sharing by sites stays off: Windows' picker
for it can't be hidden from capture, and so does a site's request to capture the whole screen or the PC's sound,
even on a site you allowed. An embedded frame from another site counts as that other site (it asks for itself).

## Search engine

**🔍 DuckDuckGo ▾** left of the address bar picks the engine for searches: DuckDuckGo, Google, Bing, Brave Search or
Startpage. When there are no tabs to restore, the first tab opens that engine's home page. To search once with another engine, type its name and a
space first: `google visa photo`, `bing …`, `ddg …` (or `duckduckgo …`), `brave …`, `startpage …`. Whole names, as in
Chrome, so everyday searches like "d day" or "sp 500" search as typed. The suggestion
line says which engine will search. Addresses open as before.

## Automatic backups of your notes

**Backups…** on the Notes screen: choose a folder (a USB stick, OneDrive, another drive) and a password. Every day
the app writes `pw-backup-<PC name>-YYYY-MM-DD.pwnotes` there, encrypted with that password exactly like Export,
and keeps this PC's newest 7. Restore one with **Import…** and the password, on any PC. **Back up now** makes one at
once.

- The password is kept encrypted for this Windows account (`backup.enc`) so the daily copies need no typing; it's
  never shown again. Leave the fields empty to keep it.
- Only this PC's backups are ever removed: Export files (`notes-….pwnotes`), another PC's backups in a shared folder
  and anything else are left alone. A backup is written to a temporary file first, so a half-written one never
  replaces a good one (leftovers are cleaned up next time).
- Notes that couldn't be read, or no notes at all, are not backed up. If the number of notes drops sharply (lost or
  mass-deleted notes: half or fewer of at least 4), the last backup before the drop is kept for good, the daily
  backups never remove it, and a notice says so.
- If the folder is gone (stick unplugged) or a backup fails, a notice says so, at most once a day for the same
  problem, and it's tried again every hour.

## New tab page

A new tab (Ctrl+T or ＋) shows your quick-open links as tiles, your saved groups and what you closed recently, with
the cursor already in the address bar. Click a tile to open it in that tab, a group to open it, or a closed item to
reopen it. It's drawn by the app from what it already has: nothing is loaded from the web. It goes away as soon as
the tab starts loading a page.

## Reading view

**📖** (left of the address bar) shows the page's article as clean text, without ads, pop-ups, menus or sidebars.
**A− / A+** change the text size, **◐** switches light and dark (both remembered), **📝 Add selection to note** adds
the text you selected to a note, and **Esc** or **✕** closes it. It closes by itself when you switch tabs or the page
changes. The article is found on your PC with Mozilla Readability (the library behind Firefox's reader view, in
`node_modules/@mozilla/readability`); nothing is sent anywhere. Links show as plain text and remote images are left
out. Pages without an article (search results, web apps) say "No article found on this page".

## Right-click menus

Right-click works like in other browsers, in a menu drawn inside the app's window (so screen capture doesn't see
it either):

| Where | Menu |
|---|---|
| A text box | Undo, Redo, Cut, Copy, Paste, Paste as plain text, Select all (greyed out when the box doesn't allow it, for example Copy in a password field). On a misspelled word, the spelling suggestions come first. |
| A link | Open link in new tab (in the background), Copy link address |
| An image | Open image in new tab, Copy image, Copy image address, Save image (to `Downloads\Private Workspace`) |
| A video | Picture in picture (or Leave picture in picture), Copy video address |
| Selected text | Copy, and Add to note (below) |
| Anywhere else on a page | Back, Forward, Reload |

## Send selected text to a note

Select text on a web page and right-click it:

- **Copy** copies it.
- **Add to "<note>"** (when a note is open beside the page) adds it to that note straight away.
- **Add to note ▸** lists your five newest notes and **＋ New note**.

The text goes in as a quote, followed by the page's title and address (as plain text: notes don't keep links),
for example `— Careers · careers.example.com/jobs`. Formatting from the page isn't kept, and very long selections
are cut at 20,000 characters. The text goes straight into your encrypted notes, never through the clipboard. The
menu is drawn inside the app's window, so it's hidden from screen capture like the rest of the app. Right-clicking
without a selection does nothing, as before.

## Notes formatting

Notes are rich text: formatting shows as you type. Use the toolbar above the note or these keys:

| Keys | Format |
|---|---|
| Ctrl+B / Ctrl+I / Ctrl+U | Bold / italic / underline |
| Ctrl+Shift+X | Strikethrough |
| Ctrl+Shift+7 / Ctrl+Shift+8 / Ctrl+Shift+9 | Numbered list / bulleted list / checklist (click a box to tick it) |
| Tab / Shift+Tab | Indent / outdent a list item (Tab types a tab elsewhere) |
| Ctrl+E | Code |
| Ctrl+Shift+V | Paste as plain text |

Pasting from web pages, Word or Google Docs keeps bold, italic, underline, strikethrough, lists and headings;
fonts, colours, links and scripts are removed.

**Quick note from any app:** press **Ctrl+Shift+Space** anywhere (even while the panic key has the workspace
hidden). A small note box opens on top, protected from screen capture and not in the taskbar: type, **Enter** saves
it with the time into a note called "Quick notes" (a new one is started when it's full), **Shift+Enter** adds a
line, **Esc** cancels. If saving fails, the box stays open with your text and says why. Click away and the box
stops floating over other apps (the key brings it back). Opened while the workspace is hidden by the panic key, the
next panic press hides the box too and keeps everything hidden; the press after that brings it all back. If another
app already uses that key, a notice says so.

**Page snapshot:** **📸** (left of the address bar) or **Ctrl+Shift+S** (also from inside a page): drag over part of
the page, or click to snap all of it (Esc cancels). The picture goes into the note open beside the page (or a new
note) with the page's name and address under it, at the size it was on screen. It's a picture of the page itself,
taken by the app, never a screenshot file. Not while the page is still loading, in reading view or in full screen
(a notice says so).

**Images:** paste or drop a picture or screenshot into a note, or right-click an image on a page → **Add image to
note**. Images are shrunk (longest side 1600 px, WebP; at most 3 MB each) and stored inside the note, so they're
encrypted with it and go into `.pwnotes` exports; a `.txt` export shows `[image]`. A note can hold up to 15 MB;
past that the app says so instead of adding more (start a new note). Imports take files up to 200 MB. Images from the web are never
linked, only copied in (remote image addresses and SVGs are always removed). Notes written in Markdown by older versions are converted
to formatted notes the first time they open.

## How it's protected
## How to use it

When the app opens, the status bar at the top reads **Hidden from screen capture** (green). Everything
inside the window is protected from that moment.

| Part | What it does |
|---|---|
| **Browser** tab | A normal web browser (starts on DuckDuckGo). Type an address or search in the bar and press Enter; use ← → ⟳ for back, forward and reload. Logins and cookies are kept between sessions. Links that open new windows open in protected pop-up windows, not your default browser. |
| **Notes** tab | A plain notes pad. Saved automatically on this computer as you type. |
| **Turn off** / **Turn on** button | Switches the protection off (the window then appears in captures like any other app) and back on. While it's off the status bar turns red, reads **Visible to screen capture**, and a warning banner shows. |
| Notices bar | Tells you when the app did something on your behalf, e.g. saved a download, saved a PDF instead of printing, or blocked a link that would open another app. |

**Downloads** go straight to `Downloads\Private Workspace` (no Save dialog). **Printing** from a page
saves a PDF to the same folder instead of opening the print dialog. **Uploads** use the app's own
file picker, which is also hidden.

## Check that it works

1. Start the app and open any page in it.
2. Press **Win + Shift + S** (Snipping Tool) or **PrtScn**, or start a screen share in Zoom/Teams/Meet
   and look at your own preview.
3. The Private Workspace window should be missing from the image — you'll see the desktop or the window
   behind it. Click **Turn off** and try again: now it appears.

## How it works

- Every window the app creates calls Electron's `setContentProtection(true)`, which uses the Windows
  API `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`. Windows then leaves those windows out of
  every capture (screenshot APIs, Desktop Duplication, Graphics Capture), while still drawing them on
  your monitor.
- Some windows are created by Chromium rather than by the app — `<select>` dropdowns, the colour picker,
  `alert()`/`confirm()` boxes, dialogs. `native-guard.js` watches for any new window created by this
  process (a WinEvent hook, backed by a once-a-second sweep) and applies the same protection to it the
  moment it appears.
- Things that would open **outside** the protected process are replaced or blocked: the system print
  dialog (→ PDF), Chromium's file picker (→ the app's own picker), Save dialogs (→ automatic downloads),
  links to other apps such as `mailto:` (→ blocked), notifications, camera, microphone and location
  (→ denied).
- Web pages run sandboxed in their own session, with no access to Node.js or your files.

### What's protected

| What | How | Verified |
|---|---|---|
| Main window and pages' pop-up windows | `setContentProtection(true)` on every window the app creates | Hidden in a capture made with Electron's `desktopCapturer` |
| `<select>` dropdowns, colour picker, `alert()`/`confirm()` | `native-guard.js` protects every window this process creates, at the moment it's created | Windows reports them protected |
| File pickers (uploads) | Chromium's picker runs in a helper process that can't be protected, so uploads use the app's own Open dialog instead | Protected; files reach the page normally |
| `window.print()` | The Windows print dialog belongs to `explorer.exe` and can't be protected, so the page is saved as a PDF to `Downloads\Private Workspace` instead | No dialog opens |
| Links that open another app (`mailto:`, `whatsapp:` …) | Blocked, with a notice | — |
| Downloads | Saved straight to `Downloads\Private Workspace`, no Save dialog | — |
| Notifications, location, screen sharing by sites | Denied (notifications would appear outside the window; the screen-share picker can't be protected) | — |
| Camera and microphone | Never without asking: the app's own bar asks (Block / Allow once / Always for this site). "Allow once" ends when the tab leaves the site; "Always" is stored encrypted in `site-perms.enc`; Block isn't remembered. 🎥 🎙 show on a tab while it uses them | Unit-tested (`site-perms`); fake-device smoke test |
| Exporting / importing notes | Export writes straight to `Downloads\Private Workspace` (no Save dialog): **encrypted** `.pwnotes` (your password, scrypt + AES-256-GCM; opens on any PC), **Markdown** (a `notes-YYYY-MM-DD-markdown` folder with one `.md` per note named by its title, formatting kept as Markdown, checklists as `- [x]`, pictures in `images/`, each file dated by the note's last change; for Obsidian, VS Code, Notion…) or plain `.txt` (formatting removed; checklists as `[x]` / `[ ]`). Markdown and `.txt` are **not encrypted**. Import uses the app's own Open dialog and adds notes without duplicating ones you have: `.pwnotes` keeps all formatting, `.md` files are converted to formatted notes, other text files come in as plain lines | Unit-tested (`notes-export`) |
| Bright pages lighting up the room | **Dark mode for websites** (🌙 button next to the address bar), per site: *Normal (as Windows)*, *Site's dark theme* (asks the site for its own dark design), or *Force dark* (darkens any page). "Use for all sites" sets the default. Choices are stored encrypted | Unit-tested (`dark-mode`); brightness measured on real pages |
| People looking at your screen | **Blur when away** (on by default, ◐ button in the top bar): while another app is in front, everything in the workspace, web pages included, is blurred, and it clears when you click back in | Unit-tested (`blur`); blur measured on a real capture |
| Your open tabs | Saved encrypted (Windows DPAPI) in `session.enc` and reopened on the next start. Only the tab you were on loads straight away; the others load when you click them | Unit-tested (`secure-store`, `session`) |
| Links that open a new tab (`target=_blank`, a named target like `target="results"`, Ctrl+click or middle-click) | Open as a tab inside the workspace, as in Chrome; a plain click stays in the same tab. A second link to the same named target from the same page loads in that tab again. `window.open()` with a size (sign-in pop-ups) still gets a protected pop-up window, so logins keep working | Unit-tested (`routeWindowOpen`); smoke test of each kind of link |
| Ads and trackers | Requests to known ad/tracking servers are blocked (Ghostery's prebuilt EasyList + EasyPrivacy lists, downloaded on first launch and refreshed weekly). The 🛡 badge shows the count; switch it off per site | Unit-tested (`adblock`) |
| Window titles in the taskbar and Alt+Tab | Every window, including pages' pop-ups, keeps the title "Private Workspace" | Unit-tested (`lockTitle`) |
| Picture-in-picture video | The small floating video window is created by this process, so `native-guard.js` protects it like the other windows. Picture-in-picture is only offered while that protection runs. The panic key hides it (natively, so a hung page or a video inside a frame can't keep it on screen) and brings it back with the rest | Windows reports it protected; hidden by the panic key (smoke test) |
| Someone walks up / you need it gone now | Panic key **Ctrl+Shift+H** hides every window (also from the taskbar and Alt+Tab), from any app; press again to restore. Launching the app again also brings it back (only one copy ever runs, so two copies can't overwrite each other's notes) | Unit-tested (`createPanic`) |
| Hands not on the keyboard | **Hide corner** (◰ in the top bar, off by default): pick a screen corner, and moving the mouse into it hides everything like the panic key, from any app. The mouse has to rest there for 0.3 s with no button held (passing through, or dragging a window into the corner, doesn't count), and only a corner the mouse stops at counts (not one where another display carries on; worked out in real screen pixels, so displays with different scaling are right). Windows uses every corner for something (Start, Show desktop, the close button of full-size windows), and the menu says which, because resting there before a click hides the workspace first. It only hides; **Ctrl+Shift+H** brings everything back. It pauses while the screen is locked or the PC sleeps, and can't be turned on while another app holds Ctrl+Shift+H (nothing could bring the workspace back). The choice is saved encrypted in `hot-corner.enc` | Unit-tested (`lib/hot-corner.js`); smoke test moving the real cursor |

## Limits

- Only what's **inside this app** is protected. Your other apps (Chrome, VS Code, …) are still captured;
  Windows doesn't let one app hide another app's windows.
- It hides the window from **software** capture only. A phone camera pointed at the screen, or a
  hardware capture card, still sees it.
- Opening a downloaded file or printing a saved PDF happens in other apps, which are captured.
- Folder uploads and the File System Access pickers (`showOpenFilePicker`) aren't supported, because their
  dialogs can't be protected. Sites fall back to normal file uploads.
- Windows-owned UI isn't covered: the emoji panel (Win + .), IME candidate windows, and system prompts.
- Ad blocking blocks network requests only; it doesn't hide page elements, so empty ad boxes can remain.
  Without internet on the very first launch there is no block list yet, so pages load unblocked (a notice says so).
- Notes are saved encrypted (Windows DPAPI) in `%APPDATA%\private-workspace\notes.enc`. Other Windows accounts
  can't read them, but a program running **as you** can still ask Windows to decrypt them. If the file can't be
  read (for example it was copied from another account), it's moved aside as `notes.enc.corrupt-<time>`,
  never overwritten.
- Pages that need a camera, microphone or notifications won't get them.
- Notes are saved unencrypted in `%APPDATA%\private-workspace`; any program running as you can read that file.

## Files

| File | Purpose |
|---|---|
| `main.js` | Electron main process: creates and protects windows, permissions, downloads, print-to-PDF, file picker |
| `native-guard.js` | Protects windows Chromium creates on its own (dropdowns, dialogs) via the Windows API, using `koffi` |
| `index.html` | The app's interface: status bar, Browser and Notes tabs |
| `preload.js` | Safe bridge between the interface and the main process (protection toggle, notices) |
| `webview-preload.js` | Runs inside web pages: redirects file uploads and `window.print()` to the protected versions |
