// The board library: every board is autosaved in its own file, and the most recently edited comes first.
// Storage is passed in ({ names, read, write, remove }), so desktop (Node fs) and iOS (expo-file-system) share the rules:
//   <id>.sketchboard  the board (also holds its name and edit time, so index.json can always be rebuilt)
//   <id>.svg          preview
//   index.json        [{ id, name, updatedAt }]
import { deserialize, serialize, thumbSvg, visible } from './board.js';

const ID_RE = /^[a-z0-9-]{6,40}$/;
export const newBoardId = () => `b-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80);
export function defaultName(d = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${two(d.getHours())}:${two(d.getMinutes())} 보드`;
}

/** What save() stores, taken synchronously so later edits (or switching boards) cannot leak into it. */
export function snapshot(board, name, updatedAt = Date.now()) {
  return { name, updatedAt, text: serialize(board, { name, updatedAt }), thumb: thumbSvg(board), count: visible(board).length };
}

/**
 * Keeps snapshots until they are really stored: one that fails (full disk, file locked by antivirus) is tried again
 * on the next flush instead of being forgotten. `onError` is called once per run of failures.
 */
export function createSaver(save, onError = () => {}) {
  const waiting = new Map(); // id → newest snapshot not yet stored
  let failing = false;
  return {
    push(id, s) { waiting.set(id, s); },
    get: (id) => waiting.get(id),
    drop(id) { waiting.delete(id); },
    async flush() {
      let failed = false;
      for (const [id, s] of [...waiting]) {
        try { await save(id, s); if (waiting.get(id) === s) waiting.delete(id); } catch { failed = true; }
      }
      if (failed && !failing) onError();
      failing = failed;
    },
  };
}

export function createLibrary(fs) {
  let index = null;
  let tail = Promise.resolve();
  // One operation at a time: saves, renames and deletes of the same board never interleave.
  const queued = (fn) => { const p = tail.then(fn); tail = p.catch(() => {}); return p; };
  const check = (id) => { if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('잘못된 보드예요'); return id; };
  const writeIndex = () => fs.write('index.json', JSON.stringify(index));

  async function loadIndex() {
    if (index) return;
    let saved = [];
    try { saved = JSON.parse(await fs.read('index.json')); } catch { /* missing or damaged: rebuilt below */ }
    const names = new Set(await fs.names());
    const next = (Array.isArray(saved) ? saved : [])
      .filter((e) => e && ID_RE.test(e.id) && names.has(`${e.id}.sketchboard`) && Number.isFinite(e.updatedAt))
      .map((e) => ({ id: e.id, name: cleanName(e.name) || '보드', updatedAt: e.updatedAt }));
    const known = new Set(next.map((e) => e.id));
    for (const n of names) {
      const id = n.endsWith('.sketchboard') ? n.slice(0, -12) : '';
      if (!ID_RE.test(id) || known.has(id)) continue;
      let meta = {};
      try { meta = JSON.parse(await fs.read(n)) ?? {}; } catch { /* still listed, so the file is not silently lost */ }
      next.push({ id, name: cleanName(meta.name) || '이름 없는 보드', updatedAt: Number.isFinite(meta.updatedAt) ? meta.updatedAt : 0 });
    }
    index = next;
  }

  return {
    /** All boards, most recently edited first, with their preview SVG ('' when there is none). */
    list: () => queued(async () => {
      await loadIndex();
      const sorted = [...index].sort((a, b) => b.updatedAt - a.updatedAt);
      return Promise.all(sorted.map(async (e) => ({ ...e, thumb: await Promise.resolve(fs.read(`${e.id}.svg`)).catch(() => '') })));
    }),
    /** Throws a readable error for a damaged file and leaves that file alone. Opening does not change the order. */
    load: (id) => queued(async () => {
      check(id);
      await loadIndex();
      const e = index.find((x) => x.id === id);
      if (!e) throw new Error('보드를 찾지 못했어요');
      let text;
      try { text = await fs.read(`${id}.sketchboard`); deserialize(text); } catch { throw new Error('이 보드 파일이 손상되어 열 수 없어요'); }
      return { id, name: e.name, text };
    }),
    /** Stores a snapshot(). A board that was never drawn on is not added. */
    save: (id, s) => queued(async () => {
      check(id);
      await loadIndex();
      const e = index.find((x) => x.id === id);
      if (!e && !s.count) return false;
      await fs.write(`${id}.sketchboard`, s.text);
      await fs.write(`${id}.svg`, s.thumb);
      const entry = { id, name: cleanName(s.name) || '보드', updatedAt: s.updatedAt };
      if (e) Object.assign(e, entry); else index.push(entry);
      await writeIndex();
      return true;
    }),
    rename: (id, name) => queued(async () => {
      check(id);
      await loadIndex();
      const e = index.find((x) => x.id === id);
      const n = cleanName(name);
      if (!e || !n) return false;
      let data = null;
      try { data = JSON.parse(await fs.read(`${id}.sketchboard`)); } catch { /* damaged: only the list name changes */ }
      if (data) await fs.write(`${id}.sketchboard`, JSON.stringify({ ...data, name: n }));
      e.name = n;
      await writeIndex();
      return true;
    }),
    remove: (id) => queued(async () => {
      check(id);
      await loadIndex();
      await fs.remove(`${id}.sketchboard`);
      await Promise.resolve(fs.remove(`${id}.svg`)).catch(() => {});
      index = index.filter((x) => x.id !== id);
      await writeIndex();
    }),
    /** Resolves when everything asked for so far is on disk. */
    idle: () => queued(async () => {}),
  };
}
