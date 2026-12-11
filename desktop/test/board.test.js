import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOp, bounds, boardBounds, cleanElement, clearOps, createBoard, createHistory, deserialize, hitTest, newId,
  pathD, put, record, redo, serialize, tombstone, toSvg, undo, visible, wrapText,
} from '../src/shared/board.js';

const pen = (by, v = 1, z = 1, extra = {}) => ({ id: newId(by), type: 'pen', by, v, z, color: '#D97757', size: 4, points: [[0, 0], [10, 10], [20, 5]], ...extra });

test('cleanElement rejects malformed or hostile elements', () => {
  assert.equal(cleanElement(null), null);
  assert.equal(cleanElement({ ...pen('a'), type: 'laser' }), null);
  assert.equal(cleanElement({ ...pen('a'), color: 'red' }), null);
  assert.equal(cleanElement({ ...pen('a'), id: '../x y' }), null);
  assert.equal(cleanElement({ ...pen('a'), points: [[0, NaN]] }), null);
  assert.equal(cleanElement({ ...pen('a'), points: [] }), null);
  assert.equal(cleanElement({ id: 't1', type: 'text', by: 'a', v: 1, z: 1, color: '#000000', size: 4, x: 0, y: 0, text: 'x'.repeat(5000) }), null);
  const ok = cleanElement({ ...pen('a'), evil: '<script>', size: 9999 });
  assert.ok(ok && !('evil' in ok) && ok.size === 4, 'unknown fields dropped, bad size reset');
});

test('last writer wins by version, then author; delete beats older edits', () => {
  const b = createBoard();
  const e = pen('a', 1);
  applyOp(b, put(e));
  applyOp(b, put({ ...e, v: 2, color: '#3B82C4' }));
  applyOp(b, put({ ...e, v: 1, color: '#000000' })); // stale
  assert.equal(b.els[e.id].color, '#3B82C4');
  applyOp(b, put({ ...e, v: 2, by: 'b', color: '#4C9A6A' })); // tie → higher author id
  assert.equal(b.els[e.id].color, '#4C9A6A');
  applyOp(b, put(tombstone(b.els[e.id], 'a')));
  applyOp(b, put({ ...e, v: 2, color: '#000000' })); // late edit cannot resurrect it
  assert.equal(visible(b).length, 0);
});

test('two replicas converge whatever order ops arrive in', () => {
  const e1 = pen('a', 1, 1), e2 = pen('b', 1, 2);
  const ops = [put(e1), put(e2), put({ ...e1, v: 2, size: 8 }), put(tombstone({ ...e2 }, 'b'))];
  const x = createBoard(), y = createBoard();
  ops.forEach((o) => applyOp(x, o));
  [...ops].reverse().forEach((o) => applyOp(y, o));
  assert.deepEqual(x.els, y.els);
});

test('undo/redo only touches your own steps and survives remote edits', () => {
  const b = createBoard(), h = createHistory();
  const mine = pen('me', 1, 1);
  applyOp(b, put(mine)); record(h, [{ id: mine.id, before: null }]);
  const theirs = pen('you', 1, 2);
  applyOp(b, put(theirs));
  applyOp(b, undo(h, b, 'me'));
  assert.deepEqual(visible(b).map((e) => e.id), [theirs.id]);
  applyOp(b, redo(h, b, 'me'));
  assert.equal(visible(b).length, 2);
  assert.equal(undo(createHistory(), b, 'me'), null);
});

test('undoing a color change restores the previous element', () => {
  const b = createBoard(), h = createHistory();
  const e = pen('me', 1);
  applyOp(b, put(e));
  const before = b.els[e.id];
  applyOp(b, put({ ...before, v: before.v + 1, color: '#8B5CC4' }));
  record(h, [{ id: e.id, before }]);
  applyOp(b, undo(h, b, 'me'));
  assert.equal(b.els[e.id].color, '#D97757');
  assert.ok(b.els[e.id].v > 2, 'undo is a new version so it propagates to peers');
});

test('clear removes everything and can be undone as a single step', () => {
  const b = createBoard(), h = createHistory();
  const els = [pen('me', 1, 1), pen('me', 1, 2)];
  els.forEach((e) => applyOp(b, put(e)));
  record(h, els.map((e) => ({ id: e.id, before: b.els[e.id] })));
  clearOps(b, 'me').forEach((o) => applyOp(b, o));
  assert.equal(visible(b).length, 0);
  applyOp(b, undo(h, b, 'me'));
  assert.equal(visible(b).length, 2);
});

test('geometry: bounds, hit testing and smooth paths', () => {
  const e = cleanElement(pen('a'));
  const b = bounds(e);
  assert.ok(b.x < 0 && b.w > 20 && b.h > 10);
  assert.ok(hitTest(e, 10, 10, 3));
  assert.ok(!hitTest(e, 100, 100, 3));
  const rect = cleanElement({ id: 'r1', type: 'rect', by: 'a', v: 1, z: 1, color: '#000000', size: 2, x: 0, y: 0, x2: 50, y2: 40 });
  assert.ok(hitTest(rect, 25, 20, 4), 'shapes are erased by touching inside');
  assert.match(pathD([[1, 1]]), /^M1 1l/);
  assert.match(pathD([[0, 0], [5, 5], [10, 0]]), /^M0 0Q5 5 7\.5 2\.5L10 0$/);
  assert.equal(boardBounds(createBoard()), null);
});

test('wrapText wraps long words and keeps newlines', () => {
  assert.deepEqual(wrapText('안녕 세상\n둘째', 20), ['안녕 세상', '둘째']);
  assert.ok(wrapText('a'.repeat(40), 16).every((l) => l.length <= 16));
});

test('SVG export escapes text and covers every element', () => {
  const b = createBoard();
  applyOp(b, put({ id: 't1', type: 'text', by: 'a', v: 1, z: 1, color: '#000000', size: 4, x: 5, y: 5, text: '<b>&"hi"</b>' }));
  applyOp(b, put({ id: 's1', type: 'sticky', by: 'a', v: 1, z: 2, color: '#FFE9A8', size: 4, x: 100, y: 100, text: '메모' }));
  applyOp(b, put({ id: 'a1', type: 'arrow', by: 'a', v: 1, z: 3, color: '#D97757', size: 4, x: 0, y: 0, x2: 80, y2: 40 }));
  applyOp(b, put({ id: 'e1', type: 'ellipse', by: 'a', v: 1, z: 4, color: '#D97757', size: 4, x: 0, y: 0, x2: 80, y2: 40 }));
  applyOp(b, put(pen('a', 1, 5, { type: 'highlighter' })));
  const svg = toSvg(b);
  assert.match(svg, /^<svg xmlns=/);
  assert.ok(!svg.includes('<b>'), 'text is escaped');
  assert.ok(svg.includes('&lt;b&gt;&amp;&quot;hi&quot;'));
  assert.ok(svg.includes('opacity="0.38"') && svg.includes('<ellipse') && svg.includes('메모'));
  assert.equal(toSvg(createBoard()), null);
});

test('.sketchboard files round-trip and bad files are rejected', () => {
  const b = createBoard();
  const e = pen('a');
  applyOp(b, put(e));
  const copy = deserialize(serialize(b));
  assert.deepEqual(copy.els[e.id], b.els[e.id]);
  assert.throws(() => deserialize('not json'), /SketchBoard/);
  assert.throws(() => deserialize('{"app":"Other"}'), /SketchBoard/);
});
