const test = require('node:test');
const assert = require('node:assert/strict');
const { htmlToMarkdown, markdownFileName, notesToMarkdown } = require('../lib/notes-markdown');

test('htmlToMarkdown: paragraphs, headings and inline formatting', () => {
  assert.equal(htmlToMarkdown('<h1>Plan</h1><p>Call <b>Sam</b> at <i>4</i>, <s>not 5</s>, ref <code>a_b*c</code></p><p>Second</p>'),
    '# Plan\n\nCall **Sam** at *4*, ~~not 5~~, ref `a_b*c`\n\nSecond\n');
  assert.equal(htmlToMarkdown('<h2>Two</h2><h3>Three</h3><p><strong>s</strong> <em>e</em> <u>underlined</u> <del>d</del> <strike>k</strike></p>'),
    '## Two\n\n### Three\n\n**s** *e* underlined ~~d~~ ~~k~~\n');
});

test('htmlToMarkdown: Markdown characters in the text are escaped, entities decoded', () => {
  assert.equal(htmlToMarkdown('<p>5 * 3 = 15_000 [x] &lt;tag&gt; &amp; a\\b `q`</p>'),
    '5 \\* 3 = 15\\_000 \\[x\\] \\<tag\\> & a\\\\b \\`q\\`\n');
  // At the start of a line these would become a heading, list or quote.
  assert.equal(htmlToMarkdown('<p># not a heading</p><p>- not a list</p><p>1. not a list</p><p>&gt; not a quote</p>'),
    '\\# not a heading\n\n\\- not a list\n\n1\\. not a list\n\n\\> not a quote\n');
});

test('htmlToMarkdown: bold and italics keep their spaces outside the marks', () => {
  assert.equal(htmlToMarkdown('<p>a<b> bold </b>b</p>'), 'a **bold** b\n');
});

test('htmlToMarkdown: line breaks inside a paragraph, empty paragraphs dropped', () => {
  assert.equal(htmlToMarkdown('<p>one<br>two<br></p><p><br></p><p>three</p>'), 'one\\\ntwo\n\nthree\n');
  assert.equal(htmlToMarkdown('<div>a</div><div>b</div>'), 'a\n\nb\n');
});

test('htmlToMarkdown: lists, numbered lists, nesting and checklists', () => {
  assert.equal(htmlToMarkdown('<ul><li>milk</li><li>eggs<ul><li>brown</li></ul></li></ul><p>after</p>'),
    '- milk\n- eggs\n  - brown\n\nafter\n');
  assert.equal(htmlToMarkdown('<ol><li>first</li><li>second<ol><li>inner</li></ol></li></ol>'),
    '1. first\n2. second\n   1. inner\n');
  assert.equal(htmlToMarkdown('<ul data-type="checklist"><li data-checked="true">van</li><li data-checked="false">bank</li></ul>'),
    '- [x] van\n- [ ] bank\n');
});

test('htmlToMarkdown: quotes and code blocks', () => {
  assert.equal(htmlToMarkdown('<blockquote>quoted <b>text</b></blockquote><p>after</p>'), '> quoted **text**\n\nafter\n');
  assert.equal(htmlToMarkdown('<pre>let a = 1 * 2;\nif (a &lt; 3) {}</pre>'), '```\nlet a = 1 * 2;\nif (a < 3) {}\n```\n');
});

test('htmlToMarkdown: pictures go through onImage, which names the file', () => {
  const seen = [];
  const md = htmlToMarkdown('<p>see <img src="data:image/png;base64,AAAA"> and <img src="https://x/y.png"></p>', {
    onImage: (src) => { seen.push(src); return src.startsWith('data:') ? 'images/plan-1.png' : null; },
  });
  assert.equal(md, 'see ![](images/plan-1.png) and\n');
  assert.equal(seen.length, 2);
});

test('markdownFileName: safe on Windows, short, and never a name already used', () => {
  const used = new Set();
  assert.equal(markdownFileName('Plan: Q1/Q2 <draft>?', used), 'Plan Q1Q2 draft.md');
  assert.equal(markdownFileName('Plan: Q1/Q2 <draft>?', used), 'Plan Q1Q2 draft (2).md');
  assert.equal(markdownFileName('plan q1q2 DRAFT', used), 'plan q1q2 DRAFT (3).md'); // Windows ignores case
  assert.equal(markdownFileName('CON', used), '_CON.md');
  assert.equal(markdownFileName('  ...  ', used), 'Untitled.md');
  assert.equal(markdownFileName('x'.repeat(200), used).length, 80 + 3);
  assert.equal(markdownFileName('ends with dot.', used), 'ends with dot.md');
});

test('notesToMarkdown: one file per note with its last change, pictures as files, old Markdown notes as they are', () => {
  const png = Buffer.from([137, 80, 78, 71]).toString('base64');
  const data = {
    version: 1,
    notes: [
      { id: 'a', body: `<h1>Visa photo</h1><p>size <img src="data:image/png;base64,${png}"></p>`, format: 'html', updated: Date.UTC(2026, 11, 2, 9, 5) },
      { id: 'b', body: '# Old note\n- item', updated: Date.UTC(2026, 10, 1) },
      { id: 'c', body: '<h1>Visa photo</h1><p>again</p>', format: 'html', updated: Date.UTC(2026, 11, 1) },
    ],
  };
  const { files, images } = notesToMarkdown(data);
  assert.deepEqual(files.map((f) => f.name), ['Visa photo.md', 'Old note.md', 'Visa photo (2).md']);
  assert.equal(files[0].text, '---\nupdated: 2026-12-02T09:05:00.000Z\n---\n\n# Visa photo\n\nsize ![](images/visa-photo-1.png)\n');
  assert.equal(files[0].updated, Date.UTC(2026, 11, 2, 9, 5));
  assert.equal(files[1].text, '---\nupdated: 2026-11-01T00:00:00.000Z\n---\n\n# Old note\n- item\n');
  assert.deepEqual(images.map((i) => [i.name, i.bytes.length]), [['visa-photo-1.png', 4]]);
});

test('htmlToMarkdown: empty marks and marks around line breaks stay valid', () => {
  assert.equal(htmlToMarkdown('<p><b><br></b></p><p>x</p>'), 'x\n');
  assert.equal(htmlToMarkdown('<p>a<b></b>b</p>'), 'ab\n');
  assert.equal(htmlToMarkdown('<p><i><b></b></i>c</p>'), 'c\n');
  assert.equal(htmlToMarkdown('<p><b>one<br></b>two</p>'), '**one**\\\ntwo\n');
  assert.equal(htmlToMarkdown('<p>a<i><br>b</i></p>'), 'a\\\n*b*\n');
  assert.equal(htmlToMarkdown('<p>x<b><i> y</i></b>z</p>'), 'x ***y***z\n');
});

test('htmlToMarkdown: code with backticks gets a longer fence; empty code is dropped', () => {
  assert.equal(htmlToMarkdown('<p><code>a`b</code></p>'), '``a`b``\n');
  assert.equal(htmlToMarkdown('<p><code>`x</code></p>'), '`` `x ``\n');
  assert.equal(htmlToMarkdown('<p>a<code></code>b</p>'), 'ab\n');
  assert.equal(htmlToMarkdown('<pre>```\ncode\n```</pre>'), '````\n```\ncode\n```\n````\n');
});

test('htmlToMarkdown: lines that Markdown would read as rules, headings, lists or entities stay text', () => {
  assert.equal(htmlToMarkdown('<p>---</p>'), '\\---\n');
  assert.equal(htmlToMarkdown('<p>Title<br>===</p>'), 'Title\\\n\\===\n');
  assert.equal(htmlToMarkdown('<p>-</p><p>+</p><p>1.</p>'), '\\-\n\n\\+\n\n1\\.\n');
  assert.equal(htmlToMarkdown('<p>&amp;copy; and &amp;#169;</p>'), '&amp;copy; and &amp;#169;\n');
});

test('htmlToMarkdown: odd input never throws; picture alt text kept, a ">" inside it is fine', () => {
  assert.equal(htmlToMarkdown('<p>&#99999999; ok</p>'), '&amp;#99999999; ok\n');
  assert.equal(htmlToMarkdown('<p><img alt="a>b" src="data:image/png;base64,AA"></p>', { onImage: () => 'images/p-1.png' }), '![a\\>b](images/p-1.png)\n');
});

test('htmlToMarkdown: paragraphs inside a list item stay in that item', () => {
  assert.equal(htmlToMarkdown('<ul><li><p>a</p><p>b</p></li><li>c</li></ul>'), '- a\\\n  b\n- c\n');
});

test('markdownFileName: Windows device names are refused even with an extension or dots', () => {
  const used = new Set();
  for (const t of ['con.txt', 'Aux. tasks', 'nul .txt', 'COM1', 'com¹', 'CONIN$', 'lpt9.notes']) {
    const name = markdownFileName(t, used);
    assert.match(name, /^_/, `${t} -> ${name}`);
  }
  assert.equal(markdownFileName('com0', used), 'com0.md');
  assert.equal(markdownFileName('Console', used), 'Console.md');
});

test('notesToMarkdown: picture names never collide between notes; a bad date leaves the front matter out', () => {
  const pic = `data:image/png;base64,${Buffer.from([1, 2]).toString('base64')}`;
  const data = { version: 1, notes: [
    { id: '1', format: 'html', updated: 1, body: `<p>Plan!</p><p><img src="${pic}"></p>` },
    { id: '2', format: 'html', updated: 2, body: `<p>Plan?</p><p><img src="${pic}"></p>` },
    { id: '3', format: 'html', updated: 3, body: `<p>Встреча</p><p><img src="${pic}"></p>` },
    { id: '4', format: 'html', updated: 4, body: `<p>会议</p><p><img src="${pic}"></p>` },
    { id: '5', format: 'html', updated: 9e20, body: '<p>Far future</p>' },
  ] };
  const { files, images } = notesToMarkdown(data);
  const names = images.map((i) => i.name);
  assert.equal(new Set(names).size, 4, names.join(', '));
  const links = files.slice(0, 4).map((f) => /\]\(images\/([^)]+)\)/.exec(f.text)[1]);
  assert.deepEqual(links, names);
  assert.equal(files[4].text, 'Far future\n');
});
