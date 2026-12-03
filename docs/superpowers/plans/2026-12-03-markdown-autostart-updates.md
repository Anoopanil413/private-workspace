# Markdown Export, Start With Windows, Updates That Install Themselves

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three things the user asked for:
1. **Markdown export:** the notes as Markdown files, to use in other apps.
   - The user chose this for Export only. The daily backups stay encrypted.
   - The user chose one `.md` per note.
2. **Start with Windows:** the installed app starts when the PC starts.
3. **Updates install themselves:** a new version installs without the user running an installer. This matters because an app that starts with Windows rarely closes, and closing is when updates install today.

**Architecture:**
- **Markdown export:** `lib/notes-markdown.js` turns a note's HTML (the small set `renderer/rich-text.js` allows) into Markdown:
  - headings, bold, italic, strikethrough, code, quotes, lists, checklists (`- [ ]`), line breaks;
  - pictures are written to `images/` and linked;
  - older Markdown notes go out as they are.

  Export… gets a third choice, "Markdown (.md, one file per note)", marked not encrypted. It writes the folder `Downloads\Private Workspace\notes-YYYY-MM-DD-markdown\`:
  - one `<title>.md` per note (safe, unique Windows names);
  - a small front matter with the note's last change, and the file's modified time set to it.
- **Start with Windows:**
  - `app.setLoginItemSettings({ openAtLogin, args: ['--hidden'] })`, in the installed app only.
  - It's on by default the first time the installed app runs (a marker file in userData), so turning it off stays off.
  - A "⏻ Start with Windows" toggle sits in the top bar, next to "Blur when away".
  - Started with `--hidden`, the app starts hidden, exactly like after the panic key (`panic.startHidden`). Ctrl+Shift+H, or opening the app from its icon, shows it.
- **Updates install themselves:** `lib/updater.js` decides when a downloaded update is installed without asking (`shouldInstallNow`):
  - right after the app started hidden at login, before it was ever shown;
  - when nobody has used the PC for 20 minutes and the workspace isn't in front;
  - and, as today, on quit or with "Restart now".

  Before installing, everything is saved, and `resume.json` records whether the workspace was hidden, so the new version starts hidden again in that case. After the restart, a notice says "Updated to X".

**Tech Stack:** Electron ^44.8.0, electron-updater (already used), `node:test`. No new dependencies.

## Global Constraints

- **Markdown is not encrypted.** The dialog says so, and so does the notice, as for `.txt` today.
- **Nothing becomes visible on its own:**
  - a login start is hidden;
  - an automatic update restart keeps a hidden workspace hidden.
- **No install while someone is using the workspace:** it needs either the login start or 20 idle minutes with the window not focused.
- **Development runs (`npm start`)** never register a login item and never install updates.
- **Pacing:** one task at a time, committed when it's done and checked. Never pushed.

## Review Focus

1. **Markdown:**
   - file names are safe on Windows (reserved names, invalid characters, length, duplicates);
   - pictures are written and linked correctly;
   - nothing is lost from checklists or nested lists;
   - Markdown characters in the text are escaped.
2. **The hidden start can't flash the window, and the panic key and the app's icon bring it back.**
3. **Update timing:**
   - can never interrupt use;
   - saves before installing;
   - keeps a hidden workspace hidden;
   - can't loop on a failing install.

---

### Task 1: Markdown export
- [ ] Failing tests: `htmlToMarkdown` (each element, escaping, nested and check lists, images through `onImage`), `markdownFileName` (invalid characters, reserved names, length, unique), `notesToMarkdown` (files, images, front matter).
- [ ] main `notes:export` kind `md`; the Export dialog's third choice.
- [ ] Smoke test: export, check the folder, the files, a picture and a checklist. Commit.

### Task 2: Start with Windows, hidden
- [ ] Failing tests: `panic.startHidden`; `autostartDefault` (the first-run default).
- [ ] Login item, `--hidden` start, the top-bar toggle (disabled with a note in development).
- [ ] Smoke test: start with `--hidden` → no window shown; panic key → shown; the toggle sets and clears the login item (a fake in development). Commit.

### Task 3: Updates install themselves
- [ ] Failing tests: `shouldInstallNow`, and resume file read/validate.
- [ ] Wiring: an idle check every minute while an update waits; `resume.json`; the "Updated to X" notice.
- [ ] Smoke test with a local update feed (`PW_UPDATE_TEST_FEED`), as far as development allows. Commit.
- [ ] README, preview. Commit.
