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
