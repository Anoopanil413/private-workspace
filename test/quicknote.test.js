const test = require('node:test');
const assert = require('node:assert/strict');
const { entryHtml } = require('../renderer/quicknote');

const at = new Date(2026, 11, 2, 14, 5).getTime();

test('entryHtml stamps the time, keeps lines and escapes everything', () => {
  assert.equal(entryHtml('Call Sam <script>x</script>\nref 88213', at),
    '<p><b>14:05, 2 Dec</b><br>Call Sam &lt;script&gt;x&lt;/script&gt;<br>ref 88213</p>');
});

test('entryHtml gives nothing for empty or blank text', () => {
  assert.equal(entryHtml('', at), '');
  assert.equal(entryHtml('  \n ', at), '');
});

test('quickNoteFor: the newest "Quick notes" note that still has room, else null', () => {
  const { quickNoteFor } = require('../renderer/quicknote');
  const title = (n) => n.title;
  const notes = [
    { id: 'full', title: 'Quick notes', body: 'x'.repeat(95), updated: 30 },
    { id: 'other', title: 'Shopping', body: '', updated: 40 },
    { id: 'room', title: 'Quick notes', body: 'x'.repeat(10), updated: 20 },
    { id: 'older', title: 'Quick notes', body: '', updated: 10 },
  ];
  assert.equal(quickNoteFor(notes, 10, { title, maxBody: 100 }).id, 'room');
  assert.equal(quickNoteFor(notes, 3, { title, maxBody: 100 }).id, 'full');
  assert.equal(quickNoteFor(notes, 1000, { title, maxBody: 100 }), null);
  assert.equal(quickNoteFor([], 1, { title, maxBody: 100 }), null);
});
