import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { bounds, boardBounds, fontSize, serialize, textEm, visible, wrapEm, applyOp, createBoard, put, toSvg } from '../src/shared/board.js';
import { openBytes, readBlocks, sniff } from '../src/shared/hwp.js';

// The .hwp/.hwpx fixtures were written by an independent implementation (@rhwp/core), not by this parser's author.
const fx = (n) => new Uint8Array(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));
const hwpx = (body) => zipSync({ 'Contents/section0.xml': strToU8(`<?xml version="1.0"?><hs:sec xmlns:hs="s" xmlns:hp="p">${body}</hs:sec>`) });
const p = (t) => `<hp:p><hp:run><hp:t>${t}</hp:t></hp:run></hp:p>`;

test('the same document reads identically from .hwp and .hwpx', () => {
  const a = readBlocks(fx('sample.hwp')), b = readBlocks(fx('sample.hwpx'));
  assert.deepEqual(a, b);
  assert.equal(a[0].text, '회의록: 2026년 하반기 계획');
  assert.equal(a[2].text, '탭    문자와 특수문자 <>&"\' 테스트');
  const t = a.find((x) => x.rows);
  assert.equal(t.rows.length, 3);
  assert.deepEqual([t.rows[0][0].cs, t.rows[0][0].text], [2, '칸1\n칸2'], 'merged cell');
  assert.equal(t.rows[2][2].text, '칸9');
});

test('documents become editable elements that stay inside the page', () => {
  for (const [f, kind] of [['sample.hwp', 'hwp'], ['sample.hwpx', 'hwpx']]) {
    const r = openBytes(fx(f));
    assert.equal(r.kind, kind); assert.equal(r.pages, 1); assert.equal(r.truncated, false);
    const b = boardBounds(r.board);
    assert.ok(b.w <= 722 && b.h <= 1020, 'nothing sticks out of the page frame');
    assert.ok(visible(r.board).some((e) => e.type === 'text' && e.text.startsWith('회의록')));
  }
});

test('protected, old and unknown files give a readable reason', () => {
  assert.throws(() => openBytes(fx('password.hwp')), /암호/);
  assert.throws(() => openBytes(fx('password.hwpx')), /암호/);
  assert.throws(() => openBytes(strToU8('HWP Document File V3.00 \x1a')), /97/);
  assert.throws(() => openBytes(strToU8('hello')), /열 수 없는 파일/);
  assert.throws(() => openBytes(new Uint8Array()), /열 수 없는 파일/);
  assert.throws(() => openBytes(zipSync({ 'word/document.xml': strToU8('<a/>') })), /hwpx/);
  assert.throws(() => openBytes(hwpx(p(''))), /글자를 찾지 못했어요/);
});

test('.sketchboard files are recognised by content', () => {
  const b = createBoard();
  applyOp(b, put({ id: 't1', type: 'text', by: 'a', v: 1, z: 1, color: '#000000', size: 4, x: 5, y: 5, text: '한글 🙂' }));
  const bytes = strToU8(serialize(b, { name: '이름' }));
  assert.equal(sniff(bytes), 'board');
  assert.deepEqual(openBytes(bytes).board.els, b.els);
});

test('HWPX: sections in numeric order, entities, breaks, notes and headers', () => {
  const files = { 'Contents/section10.xml': strToU8(`<s>${p('열')}</s>`), 'Contents/section2.xml': strToU8(`<s>${p('둘')}</s>`) };
  assert.deepEqual(readBlocks(zipSync(files)).map((b) => b.text), ['둘', '열']);
  const body = '<hp:p><hp:run><hp:ctrl><hp:header><hp:subList>' + p('머리말') + '</hp:subList></hp:header></hp:ctrl><hp:t>A&amp;B &#xAC00;<hp:lineBreak/>다음</hp:t>'
    + '<hp:ctrl><hp:footNote><hp:subList>' + p('각주') + '</hp:subList></hp:footNote></hp:ctrl><hp:t> 끝</hp:t></hp:run></hp:p>';
  assert.deepEqual(readBlocks(hwpx(body)).map((b) => b.text), ['A&B 가\n다음 끝', '각주']);
});

test('long documents flow over pages; huge ones are cut and flagged', () => {
  const r = openBytes(hwpx(p('가나다라마바사 '.repeat(400)).repeat(6)));
  assert.ok(r.pages >= 2);
  assert.ok(visible(r.board).every((e) => e.type !== 'text' || e.text.length <= 600));
  const big = openBytes(hwpx(p('줄').repeat(9000)));
  assert.equal(big.truncated, true);
});

test('a row taller than a page keeps its words', () => {
  const cell = (t) => `<hp:tc><hp:subList>${p(t)}</hp:subList><hp:cellAddr colAddr="0" rowAddr="0"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="100" height="1"/></hp:tc>`;
  const r = openBytes(hwpx(`<hp:p><hp:run><hp:tbl><hp:tr>${cell('긴 글 '.repeat(2000) + '마지막')}</hp:tr></hp:tbl></hp:run></hp:p>`));
  assert.ok(visible(r.board).some((e) => e.text?.includes('마지막')));
});

test('damaged files fail cleanly instead of hanging or crashing', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (const f of ['sample.hwp', 'sample.hwpx']) {
    const src = fx(f);
    for (let i = 0; i < 400; i++) {
      let b = src.slice();
      for (let k = 0; k < 1 + rnd(12); k++) b[rnd(i % 2 ? b.length : 1600)] = rnd(256);
      if (i % 5 === 0) b = b.slice(0, rnd(b.length));
      const t = Date.now();
      try { openBytes(b); } catch (e) { assert.match(e.message, /[가-힣]/, e.stack); }
      assert.ok(Date.now() - t < 3000, 'took too long');
    }
  }
});

test('Korean text is measured at full width, so it wraps and is not cropped on export', () => {
  assert.ok(textEm('가나다') === 3 && textEm('abc') < 2);
  const lines = wrapEm('가'.repeat(100) + ' ' + 'a'.repeat(100), 20);
  assert.ok(lines.every((l) => textEm(l) <= 20));
  assert.equal(lines.join('').length, 200);
  const el = { id: 't1', type: 'text', by: 'a', v: 1, z: 1, color: '#000000', size: 4, x: 0, y: 0, text: '가'.repeat(40) };
  assert.ok(bounds(el).w >= 40 * fontSize(el));
  const b = createBoard(); applyOp(b, put(el));
  assert.ok(Number(/width="(\d+)"/.exec(toSvg(b))[1]) >= 40 * fontSize(el));
});

// Builds a minimal uncompressed .hwp (compound file, everything in normal sectors) around the given section records.
function rec(tag, level, data) {
  const b = new Uint8Array(4 + data.length);
  new DataView(b.buffer).setUint32(0, (tag | (level << 10) | (data.length << 20)) >>> 0, true);
  b.set(data, 4);
  return b;
}
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const u16s = (...v) => new Uint8Array(new Uint16Array(v).buffer);
const utf16 = (s) => u16s(...[...s].map((c) => c.charCodeAt(0)));
function hwp(section) {
  const S = 512, pad = (b) => { const o = new Uint8Array(Math.max(4096, Math.ceil(b.length / S) * S)); o.set(b); return o; };
  const fh = pad(cat(strToU8('HWP Document File'), new Uint8Array(239))), sec = pad(section);
  const n1 = fh.length / S, n2 = sec.length / S, F = 0xffffffff, E = 0xfffffffe;
  const fat = new Uint32Array(128).fill(F);
  fat[0] = 0xfffffffd; fat[1] = E;
  for (let i = 0; i < n1; i++) fat[2 + i] = i === n1 - 1 ? E : 3 + i;
  for (let i = 0; i < n2; i++) fat[2 + n1 + i] = i === n2 - 1 ? E : 3 + n1 + i;
  const dir = new Uint8Array(S), dv = new DataView(dir.buffer);
  [['Root Entry', 5, F, 1, E, 0], ['FileHeader', 2, 2, F, 2, fh.length], ['BodyText', 1, F, 3, 0, 0], ['Section0', 2, F, F, 2 + n1, sec.length]].forEach(([name, type, right, child, start, len], i) => {
    const o = i * 128; dir.set(utf16(name), o); dv.setUint16(o + 64, name.length * 2 + 2, true); dir[o + 66] = type;
    dv.setUint32(o + 68, F, true); dv.setUint32(o + 72, right, true); dv.setUint32(o + 76, child, true); dv.setUint32(o + 116, start, true); dv.setUint32(o + 120, len, true);
  });
  const head = new Uint8Array(S), h = new DataView(head.buffer);
  head.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  h.setUint16(30, 9, true); h.setUint16(32, 6, true); h.setUint32(48, 1, true); h.setUint32(56, 4096, true); h.setUint32(60, E, true); h.setUint32(68, E, true);
  for (let i = 0; i < 109; i++) h.setUint32(76 + i * 4, i ? F : 0, true);
  return cat(head, new Uint8Array(fat.buffer), dir, fh, sec);
}
const cellHead = (size, c, r, cs = 1, rs = 1) => { const b = new Uint8Array(size), o = size === 30 ? 6 : 8; b.set(u16s(c, r, cs, rs, 1000, 0), o); b[0] = 1; return rec(72, 2, b); };
const para = (level, t) => cat(rec(66, level, new Uint8Array(22)), rec(67, level + 1, utf16(t)));
const tableDoc = (...cells) => hwp(cat(rec(66, 0, new Uint8Array(22)), rec(71, 1, strToU8(' lbt')), rec(77, 2, new Uint8Array(22)), ...cells));

test('HWP cells with the short (30-byte) list header are placed correctly', () => {
  const [t] = readBlocks(tableDoc(cellHead(30, 0, 0), para(2, '왼쪽'), cellHead(30, 1, 0), para(2, '오른쪽')));
  assert.deepEqual(t.rows.map((r) => r.map((c) => [c.c, c.text])), [[[0, '왼쪽'], [1, '오른쪽']]]);
});

test('words in cells with an impossible position are kept as paragraphs', () => {
  const blocks = readBlocks(tableDoc(cellHead(47, 0, 0), para(2, '정상'), cellHead(47, 9999, 0), para(2, '이상한 칸')));
  assert.equal(blocks[0].rows[0][0].text, '정상');
  assert.equal(blocks[1].text, '이상한 칸');
});
