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
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
// Characters Markdown would read as formatting, anywhere in a line (and "&copy;" typed as
// text, which would turn into ©) …
const escapeInline = (s) => s.replace(/([\\`*_[\]<>~])/g, '\\$1').replace(/&(?=#?[a-z0-9]+;)/gi, '&amp;');
// … and at the start of one: a heading, a list item, a rule, a setext underline.
function escapeStart(s) {
  if (/^(?:-\s*){3,}$/.test(s) || /^=+\s*$/.test(s)) return `\\${s}`;
  return s
    .replace(/^(#{1,6})(?=\s|$)/, '\\$1')
    .replace(/^([-+])(?=\s|$)/, '\\$1')
    .replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
}
const longestRun = (s, ch) => Math.max(0, ...(s.match(new RegExp(`${ch === '`' ? '`' : ch}+`, 'g')) || []).map((r) => r.length));

function htmlToMarkdown(html, { onImage = () => null } = {}) {
  const out = [];
  const lists = []; // { type: 'ul' | 'ol' | 'check', n, width, inItem }
  const marks = []; // open bold/italic/strike: { m, pos (after the mark), has (text inside) }
  let quote = 0;
  let heading = 0;
  let inPre = false;
  let preBuf = '';
  let codeBuf = null; // text of an open <code>, or null
  let text = '';
  let marker = null; // the list marker for the first line of the current item

  const base = () => '> '.repeat(quote);
  const outerIndent = () => lists.slice(0, -1).reduce((s, l) => s + ' '.repeat(l.width), '');
  const innerIndent = () => lists.reduce((s, l) => s + ' '.repeat(l.width), '');
  const inItem = () => lists.length > 0 && lists[lists.length - 1].inItem;
  function blank() {
    const b = base().trimEnd();
    if (out.length && out[out.length - 1] !== b) out.push(b);
  }
  function openMark(m) {
    text += m;
    marks.push({ m, pos: text.length, has: false });
  }
  function closeMark(m) {
    let i = marks.length - 1;
    while (i >= 0 && marks[i].m !== m) i -= 1;
    if (i < 0) return;
    const [e] = marks.splice(i, 1);
    if (!e.has) { // nothing inside: the opening mark goes too
      text = text.slice(0, e.pos - m.length) + text.slice(e.pos);
      return;
    }
    const space = /\s+$/.test(text);
    text = `${text.replace(/\s+$/, '')}${m}${space ? ' ' : ''}`;
  }
  // A line break ends the open marks on this line and opens them again on the next.
  function lineBreak() {
    const open = marks.map((e) => e.m);
    for (let i = open.length - 1; i >= 0; i -= 1) closeMark(open[i]);
    text += BR;
    for (const m of open) openMark(m);
  }
  function addText(chunk) {
    if (!chunk) return;
    // A space right after opening marks goes before them ("a **b**", not "a** b**").
    const first = marks.find((e) => !e.has);
    if (first && /^\s/.test(chunk)) {
      const at = first.pos - first.m.length;
      if (at > 0 && !/\s/.test(text[at - 1])) {
        text = `${text.slice(0, at)} ${text.slice(at)}`;
        for (const e of marks) if (e.pos > at) e.pos += 1;
      }
      chunk = chunk.trimStart();
    }
    if (chunk.trim()) for (const e of marks) e.has = true;
    text += chunk;
  }
  function flush() {
    for (let i = marks.length - 1; i >= 0; i -= 1) closeMark(marks[i].m);
    const pieces = text.split(BR).map((p) => p.replace(/[ \t\n\r]+/g, ' ').trim());
    text = '';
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
  const MARKS = { b: '**', strong: '**', i: '*', em: '*', s: '~~', strike: '~~', del: '~~' };
  const attr = (attrs, name) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(attrs);
    return m ? decode(m[2] ?? m[3] ?? '') : null;
  };

  // Quoted attribute values may hold ">".
  const tokens = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  let t;
  while ((t = tokens.exec(String(html || '')))) {
    if (t[4] !== undefined) {
      const raw = decode(t[4]);
      if (inPre) preBuf += raw;
      else if (codeBuf !== null) codeBuf += raw;
      else addText(escapeInline(raw.replace(/\s+/g, ' ')));
      continue;
    }
    const closing = t[1] === '/';
    const tag = t[2].toLowerCase();
    const attrs = t[3];
    if (MARKS[tag]) {
      if (inPre || codeBuf !== null) continue;
      if (closing) closeMark(MARKS[tag]); else openMark(MARKS[tag]);
      continue;
    }
    switch (tag) {
      case 'code': {
        if (inPre) break;
        if (!closing) { codeBuf = ''; break; }
        const body = (codeBuf || '').replace(/\s+/g, ' ');
        codeBuf = null;
        if (!body.trim()) break;
        const fence = '`'.repeat(longestRun(body, '`') + 1);
        const pad = /^`|`$/.test(body) ? ' ' : '';
        addText(`${fence}${pad}${body}${pad}${fence}`);
        break;
      }
      case 'br':
        if (inPre) preBuf += '\n';
        else if (codeBuf !== null) codeBuf += ' ';
        else lineBreak();
        break;
      case 'img': {
        const file = onImage(attr(attrs, 'src') || '');
        if (file) addText(`![${escapeInline((attr(attrs, 'alt') || '').replace(/\s+/g, ' ').trim())}](${file})`);
        break;
      }
      case 'p':
      case 'div':
        // Inside a list item its paragraphs stay in that item, one per line.
        if (inItem()) { if (closing && text) lineBreak(); break; }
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
      case 'pre': {
        flush();
        if (!closing) { inPre = true; preBuf = ''; break; }
        inPre = false;
        const fence = '`'.repeat(Math.max(3, longestRun(preBuf, '`') + 1));
        out.push(`${base()}${innerIndent()}${fence}`);
        for (const line of preBuf.replace(/\n$/, '').split('\n')) out.push(base() + innerIndent() + line);
        out.push(`${base()}${innerIndent()}${fence}`);
        blank();
        break;
      }
      case 'ul':
      case 'ol':
        flush();
        if (closing) {
          lists.pop();
          if (!lists.length) blank();
        } else {
          lists.push({ type: tag === 'ol' ? 'ol' : /data-type\s*=\s*"checklist"/i.test(attrs) ? 'check' : 'ul', n: 0, width: 2, inItem: false });
        }
        break;
      case 'li': {
        flush();
        if (!lists.length) lists.push({ type: 'ul', n: 0, width: 2, inItem: false });
        const list = lists[lists.length - 1];
        list.inItem = !closing;
        if (closing) break;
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

// Windows device names, also with an extension or dots after them ("con.txt", "Aux. tasks").
const RESERVED = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)$/i;
// A file name Windows accepts, at most 80 characters before ".md", never one already in
// `used` (compared without case, as Windows does). `used` gets the new name added.
function markdownFileName(title, used) {
  const clean = (s) => s.replace(/[. ]+$/, '').trim();
  let base = clean(String(title || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim());
  base = clean(base.slice(0, 80)) || 'Untitled';
  if (RESERVED.test(base.split('.')[0].trim())) base = `_${base}`;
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
  const usedImages = new Set();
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
      let file;
      do { file = `${pictureBase}-${++k}.${ext}`; } while (usedImages.has(file));
      usedImages.add(file);
      images.push({ name: file, bytes: Buffer.from(m[2], 'base64') });
      return `images/${file}`;
    };
    const body = note.format === 'html'
      ? htmlToMarkdown(note.body, { onImage })
      : `${String(note.body).replace(/\r\n?/g, '\n').trim()}\n`;
    const when = new Date(note.updated);
    const front = Number.isFinite(when.getTime()) ? `---\nupdated: ${when.toISOString()}\n---\n\n` : '';
    files.push({ name, text: front + body, updated: note.updated });
  }
  return { files, images };
}

module.exports = { htmlToMarkdown, markdownFileName, notesToMarkdown };
