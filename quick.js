// The quick-note window (Ctrl+Shift+Space from any app): Enter saves, Shift+Enter adds a
// line, Esc cancels. Talks to the main process only through window.quick (quick-preload.js).
// The window is hidden, not closed, after each note, so the text is cleared here.
const text = document.getElementById('text');
const status = document.getElementById('status');
let saving = false;
let hint = status.textContent;
const say = (msg, isError) => { status.textContent = msg; status.classList.toggle('error', !!isError); };

text.focus();
text.addEventListener('keydown', async (e) => {
  if (e.key === 'Escape') { e.preventDefault(); text.value = ''; say(hint); window.quick.cancel(); return; }
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  if (saving) return;
  if (!text.value.trim()) { text.value = ''; window.quick.cancel(); return; }
  saving = true;
  say('Saving…');
  try {
    const r = await window.quick.save(text.value);
    if (r && r.ok) { text.value = ''; say(hint); } else say(`Not saved: ${(r && r.error) || 'unknown error'}. Your text is still here.`, true);
  } catch {
    say('Not saved. Your text is still here.', true);
  }
  saving = false;
});
window.quick.onState(({ protected: on }) => {
  hint = `Enter saves to “Quick notes” · Shift+Enter new line · Esc cancels · ${on ? 'hidden from screen capture' : 'screen capture protection is OFF'}`;
  if (!saving && !status.classList.contains('error')) say(hint);
});
window.addEventListener('focus', () => text.focus());
// A dropped file would otherwise open in the window; dropped text still goes in the box.
for (const type of ['dragover', 'drop']) {
  document.addEventListener(type, (e) => { if (e.target !== text || [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
}
