// The quick-note window (Ctrl+Shift+Space from any app): Enter saves, Shift+Enter adds a
// line, Esc cancels. Talks to the main process only through window.quick (quick-preload.js).
const text = document.getElementById('text');
text.focus();
text.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); window.quick.cancel(); return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (text.value.trim()) window.quick.save(text.value); else window.quick.cancel();
  }
});
window.addEventListener('focus', () => text.focus());
