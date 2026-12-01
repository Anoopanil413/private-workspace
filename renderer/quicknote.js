// Quick note from anywhere: one entry, as note HTML: a time stamp, then the text (escaped,
// lines kept). UMD: window.PWQuickNote / module.exports.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PWQuickNote = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const TITLE = 'Quick notes';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
  const escape = (s) => String(s).replace(/[&<>]/g, (c) => ESC[c]);
  const two = (n) => String(n).padStart(2, '0');

  function stamp(now) {
    const d = new Date(now);
    return `${two(d.getHours())}:${two(d.getMinutes())}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  }

  function entryHtml(text, now) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    if (!lines.join('').trim()) return '';
    return `<p><b>${stamp(now)}</b><br>${lines.map(escape).join('<br>')}</p>`;
  }

  // Where a quick note goes: the most recently changed "Quick notes" note that still has
  // room for it, or null for a new one. title: note -> its title.
  function quickNoteFor(notes, entryLength, { title, maxBody }) {
    const fit = notes.filter((n) => title(n) === TITLE && n.body.length + entryLength <= maxBody);
    return fit.sort((a, b) => (b.updated || 0) - (a.updated || 0))[0] || null;
  }

  return { entryHtml, quickNoteFor, TITLE };
});
