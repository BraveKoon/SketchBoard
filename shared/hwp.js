// Opens Korean word-processor documents (HWP 5.x and HWPX) as board elements.
// Pure JS (only `fflate` for decompression) so the Electron main process and the iOS app share it.
// What is imported: body text, tables (as lines + cell text), text boxes and notes.
// What is not: pictures, fonts/colours, headers/footers. Files are untrusted input: every size is checked.
import { Inflate, strFromU8, unzipSync } from 'fflate';
import { LIMITS, applyOp, createBoard, deserialize, newId, put, wrapEm } from './board.js';

const MAX_INFLATED = 64 * 1024 * 1024;
const MAX_ELEMENTS = 6000;
const BROKEN = '파일이 손상되어 열 수 없어요';

/** 'board' | 'hwp' | 'hwpx' | 'hwp3' | null, from the content (extensions are often wrong). */
export function sniff(bytes) {
  const starts = (sig) => sig.every((b, i) => bytes[i] === b);
  if (starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'hwp';
  if (starts([0x50, 0x4b, 0x03, 0x04])) return 'hwpx';
  if (strFromU8(bytes.subarray(0, 17), true) === 'HWP Document File') return 'hwp3';
  let i = starts([0xef, 0xbb, 0xbf]) ? 3 : 0;
  while (i < 64 && (bytes[i] === 0x20 || (bytes[i] >= 9 && bytes[i] <= 13))) i++;
  return bytes[i] === 0x7b ? 'board' : null;
}

/**
 * Turns the bytes of a .sketchboard, .hwp or .hwpx file into a board. Throws a user-readable Error.
 * `truncated` is true when a very long document was cut off.
 */
export function openBytes(bytes, by = 'import') {
  const kind = sniff(bytes);
  if (kind === 'board') return { kind, board: deserialize(strFromU8(bytes).replace(/^\uFEFF/, '')), pages: 0, truncated: false };
  if (kind === 'hwp3') throw new Error('아주 오래된 한글(97 이하) 파일이에요. 한글에서 hwpx로 다시 저장한 뒤 열어 주세요.');
  if (!kind) throw new Error('열 수 없는 파일이에요. sketchboard, hwp, hwpx 파일을 골라 주세요.');
  const blocks = readBlocks(bytes, kind);
  if (!blocks.some((b) => b.rows ? b.rows.length : b.text.trim())) throw new Error('문서에서 글자를 찾지 못했어요. 그림으로만 된 문서일 수 있어요.');
  return { kind, ...layout(blocks, by) };
}

/** Document content as a list of { text } paragraphs and { rows, widths } tables. */
export function readBlocks(bytes, kind = sniff(bytes)) {
  try { return kind === 'hwpx' ? readHwpx(bytes) : readHwp5(bytes); } catch (e) {
    if (e instanceof DocError) throw new Error(e.message);
    throw new Error(BROKEN);
  }
}
class DocError extends Error {}

// Drops control characters, private-use glyphs (한글's own symbols) and lone surrogates.
const clean = (s) => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f\ue000-\uf8ff\ufffe\uffff]/g, '')
  .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/\t/g, '    ');

/** Cell: { r, c, rs, cs, w, text }. Returns the table; words of cells with an impossible position follow as paragraphs. */
function tableBlocks(cells) {
  const ok = cells.filter((c) => c.r < 5000 && c.c < 200 && c.rs >= 1 && c.cs >= 1 && c.rs <= 5000 && c.cs <= 200);
  const lost = cells.filter((c) => !ok.includes(c) && c.text).map((c) => ({ text: c.text }));
  if (!ok.length) return lost;
  const cols = Math.max(...ok.map((c) => c.c + c.cs));
  const widths = new Array(cols).fill(0);
  for (const c of ok) if (c.cs === 1 && c.w > 0) widths[c.c] = Math.max(widths[c.c], c.w);
  for (const c of ok) { // columns only covered by merged cells share what is left
    const span = Array.from({ length: c.cs }, (_, i) => c.c + i), empty = span.filter((i) => !widths[i]);
    if (!empty.length) continue;
    const left = c.w - span.reduce((a, i) => a + widths[i], 0);
    for (const i of empty) widths[i] = left > 0 ? left / empty.length : 0;
  }
  const known = widths.filter((w) => w > 0);
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const rows = [];
  for (const c of ok) (rows[c.r] ??= []).push(c);
  for (let i = 0; i < rows.length; i++) rows[i] ??= [];
  return [{ rows, widths: widths.map((w) => w || avg) }, ...lost];
}
const flat = (blocks) => blocks.map((b) => (b.rows ? b.rows.map((r) => r.map((c) => c.text).join('  ')).join('\n') : b.text)).join('\n').replace(/^\n+|\n+$/g, '');

// ---------- HWPX (zip + XML) ----------

function readHwpx(bytes) {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!/^(Contents\/section\d+\.xml|META-INF\/manifest\.xml|mimetype)$/i.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_INFLATED) throw new DocError('문서가 너무 커서 열 수 없어요');
      return true;
    },
  });
  const manifest = Object.keys(files).find((n) => /manifest\.xml$/i.test(n));
  if (manifest && /encryption-data/i.test(strFromU8(files[manifest]))) throw new DocError('암호가 걸린 문서예요. 한글에서 암호를 풀고 다시 저장해 주세요.');
  const num = (n) => Number(/(\d+)\.xml$/i.exec(n)[1]);
  const names = Object.keys(files).filter((n) => /section\d+\.xml$/i.test(n)).sort((a, b) => num(a) - num(b));
  if (!names.length) throw new DocError('한글 문서(hwpx)가 아니에요');
  return names.flatMap((n) => readSectionXml(strFromU8(files[n])));
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => {
  if (n) return ENT[n] ?? m;
  const c = h ? parseInt(h, 16) : Number(d);
  return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
});

/** Walks the XML with a stack: paragraphs nest inside table cells, which nest inside paragraphs. */
function readSectionXml(xml) {
  const root = [];
  const outs = [root];              // where finished blocks go (the innermost cell, or the document)
  const paras = [];                 // open paragraphs: { text, after }
  const tables = [];                // open tables: { cells }
  const cells = [];                 // open cells
  let inText = 0, skip = 0;
  const attr = (tag, name) => { const m = new RegExp(`\\s${name}="(-?\\d+)"`).exec(tag); return m ? Number(m[1]) : null; };
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  for (let m; (m = re.exec(xml));) {
    const para = paras[paras.length - 1];
    const text = m[5] ?? m[1];
    if (text !== undefined) { if (inText && !skip && para) para.text += m[5] !== undefined ? unescape(text) : text; continue; }
    const name = m[3];
    if (!name) continue;
    const close = m[2] === '/', self = !close && m[4].endsWith('/');
    if (name === 'header' || name === 'footer' || name === 'hiddenComment' || name === 'shapeComment' || name === 'parameters') { if (!self) skip += close ? -1 : 1; continue; }
    if (skip) continue;
    if (name === 'p') {
      if (self) outs[outs.length - 1].push({ text: '' });
      else if (!close) paras.push({ text: '', after: [] });
      else if (para) { paras.pop(); finish(outs[outs.length - 1], para); }
    } else if (name === 't') { if (!self) inText += close ? -1 : 1; }
    else if (para && !close && name === 'lineBreak') para.text += '\n';
    else if (para && !close && name === 'tab') para.text += '\t';
    else if (para && !close && (name === 'nbSpace' || name === 'fwSpace')) para.text += ' ';
    else if (para && !close && name === 'hyphen') para.text += '-';
    else if (name === 'tbl' && !self) {
      if (!close) tables.push({ cells: [], inText }), inText = 0;
      else { const t = tables.pop(); if (t) { inText = t.inText; if (para) para.after.push(...tableBlocks(t.cells)); } }
    } else if (name === 'tc' && !self) {
      if (!close) { cells.push({ r: 0, c: 0, rs: 1, cs: 1, w: 0, body: [] }); outs.push(cells[cells.length - 1].body); }
      else { const c = cells.pop(); outs.length > 1 && outs.pop(); if (c) tables[tables.length - 1]?.cells.push({ r: c.r, c: c.c, rs: c.rs, cs: c.cs, w: c.w, text: flat(c.body) }); }
    } else if (cells.length && !close && /^cell(Addr|Span|Sz)$/.test(name)) {
      const c = cells[cells.length - 1];
      if (name === 'cellAddr') { c.c = attr(m[4], 'colAddr') ?? 0; c.r = attr(m[4], 'rowAddr') ?? 0; }
      else if (name === 'cellSpan') { c.cs = attr(m[4], 'colSpan') ?? 1; c.rs = attr(m[4], 'rowSpan') ?? 1; }
      else c.w = attr(m[4], 'width') ?? 0;
    } else if ((name === 'drawText' || name === 'footNote' || name === 'endNote') && !self) {
      // paragraphs in here belong after the paragraph that anchors them
      if (!close) { outs.push(para ? para.after : root); } else if (outs.length > 1) outs.pop();
    }
  }
  return root;
}
/** Emits a finished paragraph; one that only anchors a table does not leave a blank line. */
function finish(out, p) {
  const text = clean(p.text).trimEnd();
  if (text || !p.after.length) out.push({ text });
  out.push(...p.after);
}

// ---------- HWP 5.x (compound file + tagged records) ----------

/** Minimal reader for the OLE compound file container. Returns path → bytes getter. */
function readCfb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (o) => dv.getUint32(o, true);
  const size = 1 << dv.getUint16(30, true), mini = 1 << dv.getUint16(32, true);
  if ((size !== 512 && size !== 4096) || mini !== 64) throw new DocError(BROKEN);
  const END = 0xfffffffa; // every value from here up is a marker, not a sector number
  const at = (n) => (n + 1) * size;
  const per = size / 4;
  const fatSectors = [];
  for (let i = 0; i < 109; i++) { const s = u32(76 + i * 4); if (s < END) fatSectors.push(s); }
  for (let s = u32(68), guard = 0; s < END && guard < 10000; guard++) {
    for (let i = 0; i < per - 1; i++) { const f = u32(at(s) + i * 4); if (f < END) fatSectors.push(f); }
    s = u32(at(s) + (per - 1) * 4);
  }
  const fat = (n) => { const s = fatSectors[Math.floor(n / per)]; return s === undefined ? END : u32(at(s) + (n % per) * 4); };
  const chain = (start, next, max) => {
    const out = [];
    for (let s = start; s < END; s = next(s)) { if (out.length > max) throw new DocError(BROKEN); out.push(s); }
    return out;
  };
  const maxSectors = Math.ceil(bytes.length / size) + 1;
  const join = (list, unit, src, offset, len) => {
    const out = new Uint8Array(Math.min(len, list.length * unit));
    list.forEach((s, i) => { if (i * unit < out.length) out.set(src.subarray(offset(s), offset(s) + Math.min(unit, out.length - i * unit)), i * unit); });
    return out;
  };
  const big = (start, len = Infinity) => join(chain(start, fat, maxSectors), size, bytes, at, len);
  const dir = big(u32(48));
  const dd = new DataView(dir.buffer);
  const entries = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const n = Math.min(64, dd.getUint16(o + 64, true));
    let name = '';
    for (let i = 0; i + 2 < n; i += 2) name += String.fromCharCode(dd.getUint16(o + i, true));
    entries.push({ name, type: dir[o + 66], left: dd.getUint32(o + 68, true), right: dd.getUint32(o + 72, true), child: dd.getUint32(o + 76, true), start: dd.getUint32(o + 116, true), len: dd.getUint32(o + 120, true) });
  }
  if (!entries.length) throw new DocError(BROKEN);
  const miniStream = entries[0].start < END ? big(entries[0].start, entries[0].len) : new Uint8Array();
  const mf = u32(60) < END ? big(u32(60)) : new Uint8Array();
  const md = new DataView(mf.buffer);
  const miniFat = (n) => (n * 4 + 4 <= mf.length ? md.getUint32(n * 4, true) : END);
  const cutoff = u32(56);
  const files = new Map();
  const seen = new Set();
  const stack = [[entries[0].child, '']];
  while (stack.length) {
    const [i, prefix] = stack.pop();
    const e = entries[i];
    if (!e || seen.has(i)) continue;
    seen.add(i);
    stack.push([e.left, prefix], [e.right, prefix]);
    if (e.type === 1) stack.push([e.child, `${prefix}${e.name}/`]);
    if (e.type === 2) {
      files.set(prefix + e.name, () => (e.len >= cutoff ? big(e.start, e.len)
        : join(chain(e.start, miniFat, mf.length / 4), 64, miniStream, (s) => s * 64, e.len)));
    }
  }
  return files;
}

/** Raw deflate with a hard output limit (a tiny file must not be able to fill memory). */
function inflate(data) {
  const parts = [];
  let total = 0;
  const inf = new Inflate((chunk) => {
    total += chunk.length;
    if (total > MAX_INFLATED) throw new DocError('문서가 너무 커서 열 수 없어요');
    parts.push(chunk);
  });
  for (let i = 0; i < data.length; i += 65536) inf.push(data.subarray(i, i + 65536), i + 65536 >= data.length);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const TAG = { PARA: 66, TEXT: 67, CTRL: 71, LIST: 72, TABLE: 77 };

function readHwp5(bytes) {
  const files = readCfb(bytes);
  const header = files.get('FileHeader')?.();
  if (!header || header.length < 40 || strFromU8(header.subarray(0, 17), true) !== 'HWP Document File') throw new DocError('한글 문서(hwp)가 아니에요');
  const flags = header[36];
  if (flags & 2) throw new DocError('암호가 걸린 문서예요. 한글에서 암호를 풀고 다시 저장해 주세요.');
  if (flags & 4) throw new DocError('배포용(읽기 전용) 문서라 열 수 없어요. 원본 문서를 열어 주세요.');
  const names = [...files.keys()].filter((n) => /^BodyText\/Section\d+$/.test(n)).sort((a, b) => Number(a.slice(16)) - Number(b.slice(16)));
  if (!names.length) throw new DocError(BROKEN);
  return names.flatMap((n) => { const raw = files.get(n)(); return readParas(readRecords(flags & 1 ? inflate(raw) : raw)); });
}

/** Records carry their nesting level; returns them as a tree. */
function readRecords(data) {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const root = { tag: 0, kids: [] };
  const path = [root];
  for (let o = 0; o + 4 <= data.length;) {
    const h = dv.getUint32(o, true); o += 4;
    let size = h >>> 20;
    if (size === 0xfff) { if (o + 4 > data.length) break; size = dv.getUint32(o, true); o += 4; }
    const level = Math.min((h >>> 10) & 0x3ff, path.length - 1);
    const rec = { tag: h & 0x3ff, data: data.subarray(o, o + size), kids: [] };
    o += size;
    path.length = level + 1;
    path[level].kids.push(rec);
    path.push(rec);
  }
  return root.kids;
}

function readParas(records) {
  const out = [];
  for (const p of records) {
    if (p.tag !== TAG.PARA) continue;
    const para = { text: '', after: [] };
    for (const k of p.kids) {
      if (k.tag === TAG.TEXT) para.text += paraText(k.data);
      else if (k.tag === TAG.CTRL) para.after.push(...readControl(k));
    }
    finish(out, para);
  }
  return out;
}

function readControl(ctrl) {
  const id = String.fromCharCode(...ctrl.data.subarray(0, 4)).split('').reverse().join('');
  if (id === 'head' || id === 'foot' || id === 'tcmt') return [];
  if (id === 'tbl ') {
    const cells = [];
    let cell = null;
    const tableAt = ctrl.kids.findIndex((x) => x.tag === TAG.TABLE);
    for (const k of ctrl.kids) {
      if (k.tag === TAG.LIST) {
        const d = new DataView(k.data.buffer, k.data.byteOffset, k.data.byteLength);
        const o = k.data.length === 30 ? 6 : 8; // some writers store the paragraph count in 2 bytes instead of 4
        const u16 = (i) => (o + i + 2 <= k.data.length ? d.getUint16(o + i, true) : 0);
        cell = { c: u16(0), r: u16(2), cs: u16(4), rs: u16(6), w: k.data.length >= o + 12 ? d.getUint32(o + 8, true) : 0, recs: [] };
        // a caption has a list header too, but it comes before the table record and has no cell address
        cell.caption = ctrl.kids.indexOf(k) < tableAt;
        cells.push(cell);
      } else if (k.tag === TAG.PARA && cell) cell.recs.push(k);
    }
    const caption = cells.filter((c) => c.caption).flatMap((c) => readParas(c.recs));
    return [...caption, ...tableBlocks(cells.filter((c) => !c.caption).map((c) => ({ r: c.r, c: c.c, rs: c.rs, cs: c.cs, w: c.w, text: flat(readParas(c.recs)) })))];
  }
  // text boxes, foot/end notes…: their paragraphs follow a list header, possibly inside a shape record
  const out = readParas(ctrl.kids);
  const dig = (list) => { for (const k of list) if (k.tag !== TAG.PARA && k.tag !== TAG.CTRL) { out.push(...readParas(k.kids)); dig(k.kids); } };
  dig(ctrl.kids);
  return out;
}

/** UTF-16 text in which codes below 32 are controls; most of those occupy 8 code units. */
function paraText(d) {
  let s = '';
  for (let i = 0; i + 1 < d.length; i += 2) {
    const c = d[i] | (d[i + 1] << 8);
    if (c >= 32) s += String.fromCharCode(c);
    else if (c === 10) s += '\n';
    else if (c === 24) s += '-';
    else if (c === 30 || c === 31) s += ' ';
    else if (c === 0 || c === 13 || (c >= 25 && c <= 29)) continue;
    else { if (c === 9) s += '\t'; i += 14; }
  }
  return s;
}

// ---------- layout: pages of ordinary text and line elements ----------

const PAGE_W = 720, PAGE_H = 1018, MARGIN = 48, GAP = 60, PER_ROW = 4;
const SIZE = 1, FS = 15, LINE = FS * 1.25, PAD = 6;   // FS must equal fontSize({ size: SIZE })
const INNER_W = PAGE_W - MARGIN * 2, INNER_H = PAGE_H - MARGIN * 2;
const TEXT_MAX = Math.min(600, LIMITS.text);           // keeps a 400-element sync batch well below the relay's limit

function layout(blocks, by) {
  const board = createBoard();
  let page = -1, y = 0, x0 = 0, y0 = 0, z = Date.now(), count = 0, truncated = false;
  const add = (el) => { applyOp(board, put({ id: newId(by), by, v: 1, z: z++, size: SIZE, ...el })); count++; };
  const line = (x, yy, x2, y2, color) => add({ type: 'line', x, y: yy, x2, y2, color });
  const newPage = () => {
    page++; y = 0;
    const px = (page % PER_ROW) * (PAGE_W + GAP), py = Math.floor(page / PER_ROW) * (PAGE_H + GAP);
    x0 = px + MARGIN; y0 = py + MARGIN;
    for (const [a, b, c, d] of [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]]) line(px + a * PAGE_W, py + b * PAGE_H, px + c * PAGE_W, py + d * PAGE_H, '#C9BFAC');
  };
  /** Adds lines of text as one or more elements (each below the text limit). */
  const text = (x, yy, lines) => {
    for (let i = 0; i < lines.length;) {
      let n = 0, len = 0;
      while (i + n < lines.length && (n === 0 || len + lines[i + n].length + 1 <= TEXT_MAX)) { len += lines[i + n].length + 1; n++; }
      const part = lines.slice(i, i + n);
      if (part.some((l) => l)) add({ type: 'text', x, y: yy + i * LINE, text: part.join('\n'), color: '#2B2623' });
      i += n;
    }
  };
  const paragraph = (t) => {
    if (!t) { y += LINE * 0.6; return; }
    let lines = wrapEm(t, INNER_W / FS);
    while (lines.length) {
      let room = Math.floor((INNER_H - y) / LINE);
      if (room < 1) { newPage(); room = Math.floor(INNER_H / LINE); }
      text(x0, y0 + y, lines.slice(0, room));
      y += Math.min(room, lines.length) * LINE;
      lines = lines.slice(room);
    }
    y += 4;
  };
  const table = ({ rows, widths }) => {
    const sum = widths.reduce((a, b) => a + b, 0);
    const xs = [0];
    for (const w of widths) xs.push(xs[xs.length - 1] + (w / sum) * INNER_W);
    const heights = rows.map(() => LINE + PAD * 2);
    const cells = rows.flat().map((c) => {
      const r2 = Math.min(rows.length, c.r + c.rs), c2 = Math.min(widths.length, c.c + c.cs);
      return { ...c, r2, c2, lines: wrapEm(c.text, Math.max(1.05, (xs[c2] - xs[c.c] - PAD * 2) / FS)) };
    }).sort((a, b) => (a.r2 - a.r) - (b.r2 - b.r));
    for (const c of cells) {
      let have = 0;
      for (let r = c.r; r < c.r2; r++) have += heights[r];
      const need = c.lines.length * LINE + PAD * 2;
      if (need > have) heights[c.r2 - 1] += need - have;
    }
    // rows tied together by a merged cell move to the next page together
    for (let r = 0; r < rows.length;) {
      let end = r + 1;
      for (let grew = true; grew;) { grew = false; for (const c of cells) if (c.r < end && c.r >= r && c.r2 > end) { end = c.r2; grew = true; } }
      const group = cells.filter((c) => c.r >= r && c.r < end);
      const h = heights.slice(r, end).reduce((a, b) => a + b, 0);
      if (h > INNER_H) { // taller than a page: keep the words, drop the grid
        for (const c of group.sort((a, b) => a.r - b.r || a.c - b.c)) if (c.text) paragraph(c.text);
      } else {
        if (y + h > INNER_H) newPage();
        const ys = [y];
        for (let i = r; i < end; i++) ys.push(ys[ys.length - 1] + heights[i]);
        const drawn = new Set();
        const edge = (a, b, c, d) => { const k = [a, b, c, d].map(Math.round).join(); if (!drawn.has(k)) { drawn.add(k); line(x0 + a, y0 + b, x0 + c, y0 + d, '#A89D8A'); } };
        for (const c of group) {
          const [l, rr, t, b] = [xs[c.c], xs[c.c2], ys[c.r - r], ys[c.r2 - r]];
          edge(l, t, rr, t); edge(l, b, rr, b); edge(l, t, l, b); edge(rr, t, rr, b);
          text(x0 + l + PAD, y0 + t + PAD, c.lines);
        }
        y += h;
      }
      r = end;
      if (count > MAX_ELEMENTS) { truncated = true; return; }
    }
    y += 8;
  };
  newPage();
  for (const b of blocks) {
    if (count > MAX_ELEMENTS) { truncated = true; break; }
    if (y > INNER_H - LINE && (b.rows || b.text)) newPage();
    if (b.rows) table(b); else paragraph(b.text);
  }
  return { board, pages: page + 1, truncated };
}
