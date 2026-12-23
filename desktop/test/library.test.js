import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, createBoard, deserialize, put, visible } from '../src/shared/board.js';
import { createLibrary, createSaver, defaultName, newBoardId, snapshot } from '../src/shared/library.js';

function memFs() {
  const files = new Map();
  return {
    files,
    names: async () => [...files.keys()],
    read: async (n) => { if (!files.has(n)) throw new Error('ENOENT'); return files.get(n); },
    write: async (n, t) => { await new Promise((r) => setTimeout(r, 1)); files.set(n, t); },
    remove: async (n) => { files.delete(n); },
  };
}
const drawn = (text) => { const b = createBoard(); applyOp(b, put({ id: 't1', type: 'text', by: 'a', v: 1, z: 1, color: '#000000', size: 4, x: 0, y: 0, text })); return b; };

test('every board is kept, newest edit first; opening does not reorder', async () => {
  const lib = createLibrary(memFs());
  const [a, b, c] = [newBoardId(), newBoardId(), newBoardId()];
  await lib.save(a, snapshot(drawn('가'), 'A', 1000));
  await lib.save(b, snapshot(drawn('나'), 'B', 2000));
  assert.equal(await lib.save(c, snapshot(createBoard(), 'C', 3000)), false, 'never-drawn boards are not listed');
  assert.deepEqual((await lib.list()).map((e) => e.name), ['B', 'A']);
  assert.equal(visible(deserialize((await lib.load(a)).text))[0].text, '가');
  assert.deepEqual((await lib.list()).map((e) => e.name), ['B', 'A']);
  await lib.save(a, snapshot(drawn('가2'), 'A', 4000));
  const list = await lib.list();
  assert.deepEqual(list.map((e) => e.name), ['A', 'B']);
  assert.match(list[0].thumb, /^<svg.*가2/);
});

test('a snapshot is frozen when taken, so switching boards cannot mix them', async () => {
  const lib = createLibrary(memFs()), id = newBoardId();
  const board = drawn('원본');
  const s = snapshot(board, 'A');
  applyOp(board, put({ ...board.els.t1, v: 2, text: '나중' }));
  await lib.save(id, s);
  assert.match((await lib.load(id)).text, /원본/);
});

test('rename and delete; a lost index is rebuilt from the files', async () => {
  const fs = memFs(), lib = createLibrary(fs), a = newBoardId(), b = newBoardId();
  await lib.save(a, snapshot(drawn('가'), 'A', 1000));
  await lib.save(b, snapshot(drawn('나'), 'B', 2000));
  await lib.rename(a, ' 새 이름 ');
  fs.files.set('index.json', '{broken');
  const again = createLibrary(fs);
  assert.deepEqual((await again.list()).map((e) => [e.name, e.updatedAt]), [['B', 2000], ['새 이름', 1000]]);
  await again.remove(b);
  assert.deepEqual((await again.list()).map((e) => e.name), ['새 이름']);
  assert.ok(![...fs.files.keys()].some((k) => k.startsWith(b)));
});

test('a damaged board stays listed, reports an error and is not overwritten', async () => {
  const fs = memFs(), id = newBoardId();
  fs.files.set(`${id}.sketchboard`, 'garbage');
  const lib = createLibrary(fs);
  assert.equal((await lib.list()).length, 1);
  await assert.rejects(lib.load(id), /손상/);
  assert.equal(fs.files.get(`${id}.sketchboard`), 'garbage');
});

test('ids from outside cannot escape the folder', async () => {
  const lib = createLibrary(memFs());
  for (const id of ['../../etc/passwd', 'a/b', '', null, 'index.json']) {
    await assert.rejects(lib.load(id)); await assert.rejects(lib.remove(id)); await assert.rejects(lib.save(id, snapshot(drawn('x'), 'x')));
  }
  assert.equal(defaultName(new Date(2026, 11, 3, 9, 5)), '12월 3일 09:05 보드');
});

test('a failed save is kept and stored on a later flush, even after switching boards', async () => {
  const lib = createLibrary(memFs()), a = newBoardId(), b = newBoardId();
  let broken = true, errors = 0;
  const saver = createSaver(async (id, s) => { if (broken) throw new Error('ENOSPC'); return lib.save(id, s); }, () => { errors++; });
  saver.push(a, snapshot(drawn('가'), 'A', 1)); await saver.flush();
  saver.push(b, snapshot(drawn('나'), 'B', 2)); await saver.flush();
  assert.equal(errors, 1, 'one warning, not one per stroke');
  assert.match(saver.get(a).text, /가/);
  broken = false; await saver.flush();
  assert.deepEqual((await lib.list()).map((e) => e.name), ['B', 'A']);
  assert.equal(saver.get(a), undefined);
});
