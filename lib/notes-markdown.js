// Notes as Markdown, to use in other apps (Export… → Markdown, main.js notes:export):
// one <title>.md per note with its last change in front matter, pictures as files in
// images/. Plain text: NOT encrypted. Note HTML is the small set renderer/rich-text.js
// allows (p div br h1-3 blockquote pre ul ol li b strong i em u s strike del code img);
// older notes are already Markdown and go out as they are.
const { noteTitle } = require('../renderer/notes-model');

const BR = '\u0000'; // a line break inside a paragraph, until the line is written
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
// Characters Markdown would read as formatting, anywhere in a line …
const escapeInline = (s) => s.replace(/([\\`*_[\]<>~])/g, '\\$1');
// … and at the start of one (a heading, a list item).
function escapeStart(s) {
  return s
    .replace(/^(#{1,6})(?=\s|$)/, '\\$1')
    .replace(/^([-+])(?=\s)/, '\\$1')
    .replace(/^(\d+)([.)])(?=\s)/, '$1\\$2');
}

function htmlToMarkdown(html, { onImage = () => null } = {}) {
  const out = [];
  const lists = []; // { type: 'ul' | 'ol' | 'check', n, width }
  let quote = 0;
  let heading = 0;
  let inPre = false;
  let preBuf = '';
  let code = 0;
  let text = '';
  let marker = null; // the list marker for the first line of the current item
  let justOpened = null; // a ** or * just written: a space after it moves before it

  const base = () => '> '.repeat(quote);
  const outerIndent = () => lists.slice(0, -1).reduce((s, l) => s + ' '.repeat(l.width), '');
  const innerIndent = () => lists.reduce((s, l) => s + ' '.repeat(l.width), '');
  function blank() {
    const b = base().trimEnd();
    if (out.length && out[out.length - 1] !== b) out.push(b);
  }
  function flush() {
    const pieces = text.split(BR).map((p) => p.replace(/[ \t\n\r]+/g, ' ').trim());
    text = '';
    justOpened = null;
    while (pieces.length && !pieces[pieces.length - 1]) pieces.pop();
    while (pieces.length && !pieces[0]) pieces.shift();
    if (!pieces.length) {
      if (marker !== null) out.push((base() + outerIndent() + marker).trimEnd());
      marker = null;
      return;
    }
    pieces.forEach((p, i) => {
      let t = escapeStart(p);
      if (i === 0 && heading) t = `${'#'.repeat(heading)} ${t}`;
      const lead = !lists.length ? '' : i === 0 && marker !== null ? outerIndent() + marker : innerIndent();
      out.push(base() + lead + t + (i < pieces.length - 1 ? '\\' : ''));
    });
    marker = null;
  }
  function openMark(m) {
    if (code) return;
    text += m;
    justOpened = m;
  }
  function closeMark(m) {
    if (code) return;
    const space = /\s+$/.test(text);
    text = text.replace(/\s+$/, '');
    if (text.endsWith(m + m) && justOpened === m) text = text.slice(0, -m.length); // nothing inside
    else text += m;
    if (space) text += ' ';
    justOpened = null;
  }
  const MARKS = { b: '**', strong: '**', i: '*', em: '*', s: '~~', strike: '~~', del: '~~' };

  const tokens = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g;
  let t;
  while ((t = tokens.exec(String(html || '')))) {
    if (t[4] !== undefined) {
      const raw = decode(t[4]);
      if (inPre) { preBuf += raw; continue; }
      if (code) { text += raw.replace(/\s+/g, ' '); continue; }
      let chunk = escapeInline(raw.replace(/\s+/g, ' '));
      if (justOpened && /^\s/.test(chunk)) {
        text = `${text.slice(0, -justOpened.length)} ${justOpened}`;
        chunk = chunk.trimStart();
      }
      if (chunk) justOpened = null;
      text += chunk;
      continue;
    }
    const closing = t[1] === '/';
    const tag = t[2].toLowerCase();
    const attrs = t[3];
    if (MARKS[tag]) { if (closing) closeMark(MARKS[tag]); else openMark(MARKS[tag]); continue; }
    switch (tag) {
      case 'code':
        if (inPre) break;
        text += '`';
        code += closing ? -1 : 1;
        break;
      case 'br':
        if (inPre) preBuf += '\n'; else text += BR;
        break;
      case 'img': {
        const src = /\bsrc\s*=\s*"([^"]*)"/i.exec(attrs);
        const file = src && onImage(decode(src[1]));
        if (file) text += `![](${file})`;
        break;
      }
      case 'p':
      case 'div':
        flush();
        if (closing && !lists.length) blank();
        break;
      case 'h1':
      case 'h2':
      case 'h3':
        flush();
        heading = closing ? 0 : Number(tag[1]);
        if (closing) blank();
        break;
      case 'blockquote':
        flush();
        if (closing) { quote = Math.max(0, quote - 1); blank(); } else quote += 1;
        break;
      case 'pre':
        flush();
        if (!closing) { inPre = true; preBuf = ''; break; }
        inPre = false;
        out.push(`${base()}${innerIndent()}\`\`\``);
        for (const line of preBuf.replace(/\n$/, '').split('\n')) out.push(base() + innerIndent() + line);
        out.push(`${base()}${innerIndent()}\`\`\``);
        blank();
        break;
      case 'ul':
      case 'ol':
        flush();
        if (closing) {
          lists.pop();
          if (!lists.length) blank();
        } else {
          lists.push({ type: tag === 'ol' ? 'ol' : /data-type\s*=\s*"checklist"/i.test(attrs) ? 'check' : 'ul', n: 0, width: 2 });
        }
        break;
      case 'li': {
        flush();
        if (closing) break;
        if (!lists.length) lists.push({ type: 'ul', n: 0, width: 2 });
        const list = lists[lists.length - 1];
        if (list.type === 'ol') marker = `${++list.n}. `;
        else if (list.type === 'check') marker = /data-checked\s*=\s*"true"/i.test(attrs) ? '- [x] ' : '- [ ] ';
        else marker = '- ';
        list.width = list.type === 'ol' ? marker.length : 2;
        break;
      }
      default:
        break; // u and anything else: just the text
    }
  }
  flush();
  const md = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return md ? `${md}\n` : '';
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
// A file name Windows accepts, at most 80 characters before ".md", never one already in
// `used` (compared without case, as Windows does). `used` gets the new name added.
function markdownFileName(title, used) {
  const clean = (s) => s.replace(/[. ]+$/, '').trim();
  let base = clean(String(title || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim());
  base = clean(base.slice(0, 80)) || 'Untitled';
  if (RESERVED.test(base)) base += '_';
  let name = base;
  for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} (${k})`;
  used.add(name.toLowerCase());
  return `${name}.md`;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'note';
const IMAGE = /^data:image\/(png|jpeg|gif|webp|bmp);base64,([A-Za-z0-9+/]+=*)$/i;

// data -> { files: [{ name, text, updated }], images: [{ name, bytes }] } (images/ paths)
function notesToMarkdown(data) {
  const used = new Set();
  const files = [];
  const images = [];
  for (const note of data.notes) {
    const name = markdownFileName(noteTitle(note), used);
    const pictureBase = slug(name.replace(/\.md$/, ''));
    let k = 0;
    const onImage = (src) => {
      const m = IMAGE.exec(src);
      if (!m) return null;
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      const file = `${pictureBase}-${++k}.${ext}`;
      images.push({ name: file, bytes: Buffer.from(m[2], 'base64') });
      return `images/${file}`;
    };
    const body = note.format === 'html'
      ? htmlToMarkdown(note.body, { onImage })
      : `${String(note.body).replace(/\r\n?/g, '\n').trim()}\n`;
    files.push({ name, text: `---\nupdated: ${new Date(note.updated).toISOString()}\n---\n\n${body}`, updated: note.updated });
  }
  return { files, images };
}

module.exports = { htmlToMarkdown, markdownFileName, notesToMarkdown };
