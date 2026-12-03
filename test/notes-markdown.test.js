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
  assert.equal(markdownFileName('CON', used), 'CON_.md');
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
