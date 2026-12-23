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
