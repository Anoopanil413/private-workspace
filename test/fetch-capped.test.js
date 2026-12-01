const test = require('node:test');
const assert = require('node:assert/strict');
const { readCapped } = require('../lib/fetch-capped');

const streamOf = (chunks) => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(new Uint8Array(x)); c.close(); } });

test('readCapped returns the body when it fits', async () => {
  const buf = await readCapped(new Response(streamOf([[1, 2], [3]])), 10);
  assert.deepEqual([...buf], [1, 2, 3]);
});

test('readCapped refuses a body whose Content-Length is over the cap without reading it', async () => {
  let pulled = false;
  const body = new ReadableStream({ pull() { pulled = true; } });
  const res = new Response(body, { headers: { 'content-length': '999' } });
  assert.equal(await readCapped(res, 10), null);
  assert.equal(pulled, false);
});

test('readCapped stops reading an endless body as soon as it passes the cap', async () => {
  let sent = 0;
  const endless = new ReadableStream({ pull(c) { sent += 4; c.enqueue(new Uint8Array(4)); } });
  assert.equal(await readCapped(new Response(endless), 10), null);
  assert.ok(sent <= 16, `read ${sent} bytes`);
});
