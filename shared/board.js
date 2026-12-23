// SketchBoard core: board model, conflict resolution, geometry, SVG export.
// Pure JS with no platform APIs, so the desktop app, the iOS app and the relay server all share it.
// An element is last-writer-wins: the higher `v` wins, ties are broken by the author id `by`.
// Deleting is a "tombstone" put (del: true), which makes concurrent edits converge without a central lock.

export const TYPES = ['pen', 'highlighter', 'line', 'arrow', 'rect', 'ellipse', 'text', 'sticky'];
export const PALETTE = ['#2B2623', '#D97757', '#E5A93B', '#4C9A6A', '#3B82C4', '#8B5CC4', '#D9534F', '#FFFFFF'];
export const STICKY_COLORS = ['#FFE9A8', '#FAD2C0', '#CFE8D5', '#CFE0F5', '#E6D9F2'];
export const SIZES = [2, 4, 8, 14];
export const STICKY_W = 200;
export const STICKY_H = 150;
export const LIMITS = { points: 4000, text: 2000, elements: 20000, coord: 1e6 };

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ID_RE = /^[\w.-]{1,64}$/;
const num = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMITS.coord;
const r1 = (n) => Math.round(n * 10) / 10;

export function createBoard() { return { els: {} }; }

export function newId(by) {
  return `${by}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Returns a cleaned copy of an element, or null if it is malformed (never trust network/file input). */
export function cleanElement(el) {
  if (!el || typeof el !== 'object') return null;
  const { id, type, by, v, z } = el;
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  if (!TYPES.includes(type)) return null;
  if (typeof by !== 'string' || !ID_RE.test(by)) return null;
  if (!Number.isInteger(v) || v < 0 || v > 1e12 || !Number.isFinite(z) || Math.abs(z) > 1e15) return null;
  if (el.del === true) return { id, type, by, v, z, del: true };
  if (typeof el.color !== 'string' || !COLOR_RE.test(el.color)) return null;
  const size = num(el.size) && el.size >= 1 && el.size <= 64 ? el.size : 4;
  const out = { id, type, by, v, z, color: el.color, size };
  if (type === 'pen' || type === 'highlighter') {
    if (!Array.isArray(el.points) || el.points.length < 1 || el.points.length > LIMITS.points) return null;
    const pts = [];
    for (const p of el.points) {
      if (!Array.isArray(p) || p.length < 2 || !num(p[0]) || !num(p[1])) return null;
      pts.push([r1(p[0]), r1(p[1])]);
    }
    out.points = pts;
  } else {
    if (!num(el.x) || !num(el.y)) return null;
    out.x = el.x; out.y = el.y;
    if (type === 'line' || type === 'arrow' || type === 'rect' || type === 'ellipse') {
      if (!num(el.x2) || !num(el.y2)) return null;
      out.x2 = el.x2; out.y2 = el.y2;
    }
    if (type === 'text' || type === 'sticky') {
      if (typeof el.text !== 'string' || el.text.length > LIMITS.text) return null;
      out.text = el.text;
    }
  }
  return out;
}

/** Does candidate `a` beat the stored element `b`? */
function wins(a, b) { return !b || a.v > b.v || (a.v === b.v && a.by > b.by); }

/** Applies an op ({k:'put', el} or {k:'batch', ops}). Returns the list of ids that changed. */
export function applyOp(board, op, changed = []) {
  if (!op || typeof op !== 'object') return changed;
  if (op.k === 'batch' && Array.isArray(op.ops)) {
    for (const o of op.ops.slice(0, LIMITS.elements)) if (o && o.k === 'put') applyOp(board, o, changed);
    return changed;
  }
  if (op.k !== 'put') return changed;
  const el = cleanElement(op.el);
  if (!el) return changed;
  const cur = board.els[el.id];
  if (!cur && Object.keys(board.els).length >= LIMITS.elements) return changed;
  if (wins(el, cur)) { board.els[el.id] = el; changed.push(el.id); }
  return changed;
}

export const put = (el) => ({ k: 'put', el });

/** Visible (not deleted) elements in drawing order. */
export function visible(board) {
  return Object.values(board.els).filter((e) => !e.del).sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
}

/** Next element version for an edit of `cur` by `by`. */
export const nextV = (cur) => (cur ? cur.v + 1 : 1);

export function tombstone(el, by) {
  return { id: el.id, type: el.type, by, v: el.v + 1, z: el.z, del: true };
}

/** Op that deletes every visible element (undoable as one step through the history). */
export function clearOps(board, by) {
  return visible(board).map((e) => put(tombstone(e, by)));
}

// ---------- undo / redo (per user; other people's strokes are never undone) ----------

export function createHistory() { return { undo: [], redo: [] }; }

/** Records an undo step. `befores` is a list of {id, before} (before === null when the element was just created). */
export function record(h, befores) {
  h.undo.push(befores);
  if (h.undo.length > 200) h.undo.shift();
  h.redo.length = 0;
}

function revert(board, step, by) {
  const inverse = [];
  const ops = [];
  for (const { id, before } of step) {
    const cur = board.els[id];
    if (!cur) continue;
    inverse.push({ id, before: cur.del ? null : cur });
    const next = before ? { ...before, v: cur.v + 1, by } : tombstone(cur, by);
    ops.push(put(next));
  }
  return { ops, inverse };
}

/** Pops an undo step. Returns the ops to apply+send, or null when there is nothing to undo. */
export function undo(h, board, by) {
  const step = h.undo.pop();
  if (!step) return null;
  const { ops, inverse } = revert(board, step, by);
  h.redo.push(inverse);
  return { k: 'batch', ops };
}
export function redo(h, board, by) {
  const step = h.redo.pop();
  if (!step) return null;
  const { ops, inverse } = revert(board, step, by);
  h.undo.push(inverse);
  return { k: 'batch', ops };
}

// ---------- geometry ----------

export function fontSize(el) { return el.type === 'sticky' ? 18 : Math.round(el.size * 3 + 12); }

export function wrapText(text, maxChars) {
  const out = [];
  for (const raw of String(text).split('\n')) {
    let line = '';
    for (const word of raw.split(/(\s+)/)) {
      if ((line + word).length > maxChars && line) { out.push(line.trimEnd()); line = word.trimStart(); } else line += word;
      while (line.length > maxChars) { out.push(line.slice(0, maxChars)); line = line.slice(maxChars); }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** Approximate advance width of one character in em. Hangul/CJK glyphs are a full em wide, Latin about half. */
function charEm(ch) {
  const c = ch.codePointAt(0);
  if (c >= 0x1100) return 1;
  if (c === 0x20) return 0.32;
  return c >= 0x41 && c <= 0x5a ? 0.7 : 0.58;
}

/** Approximate width of a single line in em (multiply by the font size for board units). */
export function textEm(line) {
  let w = 0;
  for (const ch of line) w += charEm(ch);
  return w;
}

/** Wraps text to a width given in em, breaking at spaces and, for long runs (or Korean without spaces), anywhere. */
export function wrapEm(text, maxEm) {
  const out = [];
  for (const raw of String(text).split('\n')) {
    let line = '', w = 0;
    for (const word of raw.split(/(\s+)/)) {
      const ww = textEm(word);
      if (line && w + ww > maxEm && word.trim()) { out.push(line.trimEnd()); line = ''; w = 0; }
      if (ww <= maxEm) { line += word; w += ww; continue; }
      for (const ch of word) {
        const cw = charEm(ch);
        if (line && w + cw > maxEm) { out.push(line); line = ''; w = 0; }
        line += ch; w += cw;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

export function textLines(el) {
  if (el.type === 'sticky') return wrapEm(el.text, (STICKY_W - 28) / 18).slice(0, 6);
  return String(el.text).split('\n');
}

export function bounds(el) {
  if (el.type === 'pen' || el.type === 'highlighter') {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const [x, y] of el.points) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
    const pad = (el.type === 'highlighter' ? el.size * 2 : el.size / 2);
    return { x: x1 - pad, y: y1 - pad, w: x2 - x1 + pad * 2, h: y2 - y1 + pad * 2 };
  }
  if (el.type === 'text') {
    const fs = fontSize(el), lines = textLines(el);
    const w = Math.max(...lines.map(textEm), 1) * fs;
    return { x: el.x, y: el.y, w, h: lines.length * fs * 1.25 };
  }
  if (el.type === 'sticky') return { x: el.x, y: el.y, w: STICKY_W, h: STICKY_H };
  const pad = el.size / 2;
  const x = Math.min(el.x, el.x2), y = Math.min(el.y, el.y2);
  return { x: x - pad, y: y - pad, w: Math.abs(el.x2 - el.x) + pad * 2, h: Math.abs(el.y2 - el.y) + pad * 2 };
}

export function boardBounds(board) {
  const els = visible(board);
  if (!els.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const e of els) {
    const b = bounds(e);
    x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Eraser hit test: strokes/lines by distance, shapes/text/notes by their box. */
export function hitTest(el, x, y, r) {
  if (el.type === 'pen' || el.type === 'highlighter') {
    const tol = r + el.size / 2;
    const p = el.points;
    if (p.length === 1) return Math.hypot(x - p[0][0], y - p[0][1]) <= tol;
    for (let i = 1; i < p.length; i++) if (segDist(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= tol) return true;
    return false;
  }
  if (el.type === 'line' || el.type === 'arrow') return segDist(x, y, el.x, el.y, el.x2, el.y2) <= r + el.size / 2;
  const b = bounds(el);
  return x >= b.x - r && x <= b.x + b.w + r && y >= b.y - r && y <= b.y + b.h + r;
}

/** Smooth SVG path through the points (quadratic curves via midpoints). */
export function pathD(points) {
  const f = (n) => Math.round(n * 10) / 10;
  const p = points;
  if (p.length === 1) return `M${f(p[0][0])} ${f(p[0][1])}l0.01 0`;
  if (p.length === 2) return `M${f(p[0][0])} ${f(p[0][1])}L${f(p[1][0])} ${f(p[1][1])}`;
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
    d += `Q${f(p[i][0])} ${f(p[i][1])} ${f(mx)} ${f(my)}`;
  }
  const last = p[p.length - 1];
  return d + `L${f(last[0])} ${f(last[1])}`;
}

/** Two short strokes forming the arrow head at (x2, y2). */
export function arrowHeadD(el) {
  const ang = Math.atan2(el.y2 - el.y, el.x2 - el.x);
  const len = Math.max(12, el.size * 3.5);
  const a1 = ang + Math.PI * 0.85, a2 = ang - Math.PI * 0.85;
  const f = (n) => Math.round(n * 10) / 10;
  return `M${f(el.x2 + Math.cos(a1) * len)} ${f(el.y2 + Math.sin(a1) * len)}L${f(el.x2)} ${f(el.y2)}L${f(el.x2 + Math.cos(a2) * len)} ${f(el.y2 + Math.sin(a2) * len)}`;
}

/** Thin the points of a freehand stroke (drops points closer than `minDist` to the previous one). */
export function thin(points, minDist = 1.2) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const l = out[out.length - 1];
    if (Math.hypot(points[i][0] - l[0], points[i][1] - l[1]) >= minDist) out.push(points[i]);
  }
  out.push(points[points.length - 1]);
  return out;
}

// ---------- SVG export ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function elementSvg(el) {
  const stroke = `stroke="${el.color}" stroke-width="${el.size}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;
  switch (el.type) {
    case 'pen': return `<path d="${pathD(el.points)}" ${stroke}/>`;
    case 'highlighter':
      return `<path d="${pathD(el.points)}" stroke="${el.color}" stroke-width="${el.size * 4}" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="0.38"/>`;
    case 'line': return `<path d="M${el.x} ${el.y}L${el.x2} ${el.y2}" ${stroke}/>`;
    case 'arrow': return `<path d="M${el.x} ${el.y}L${el.x2} ${el.y2}${arrowHeadD(el)}" ${stroke}/>`;
    case 'rect': return `<rect x="${Math.min(el.x, el.x2)}" y="${Math.min(el.y, el.y2)}" width="${Math.abs(el.x2 - el.x)}" height="${Math.abs(el.y2 - el.y)}" rx="4" ${stroke}/>`;
    case 'ellipse': return `<ellipse cx="${(el.x + el.x2) / 2}" cy="${(el.y + el.y2) / 2}" rx="${Math.abs(el.x2 - el.x) / 2}" ry="${Math.abs(el.y2 - el.y) / 2}" ${stroke}/>`;
    case 'text': {
      const fs = fontSize(el);
      return `<text x="${el.x}" y="${el.y}" font-size="${fs}" fill="${el.color}" font-family="sans-serif">${textLines(el).map((l, i) => `<tspan x="${el.x}" dy="${i === 0 ? fs : fs * 1.25}">${esc(l)}</tspan>`).join('')}</text>`;
    }
    case 'sticky': {
      const lines = textLines(el);
      return `<g><rect x="${el.x}" y="${el.y}" width="${STICKY_W}" height="${STICKY_H}" rx="8" fill="${el.color}" stroke="#00000022"/>` +
        `<text x="${el.x + 14}" y="${el.y + 14}" font-size="18" fill="#2B2623" font-family="sans-serif">${lines.map((l, i) => `<tspan x="${el.x + 14}" dy="${i === 0 ? 18 : 22}">${esc(l)}</tspan>`).join('')}</text></g>`;
    }
    default: return '';
  }
}

/** Standalone SVG of the whole board (all content, with a margin). Returns null for an empty board. */
export function toSvg(board, { background = '#FFFFFF', padding = 40 } = {}) {
  const b = boardBounds(board);
  if (!b) return null;
  const x = Math.floor(b.x - padding), y = Math.floor(b.y - padding);
  const w = Math.ceil(b.w + padding * 2), h = Math.ceil(b.h + padding * 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${background}"/>${visible(board).map(elementSvg).join('')}</svg>`;
}

/** Small, simplified SVG preview for the board list. Empty string for an empty board. */
export function thumbSvg(board) {
  const small = createBoard();
  for (const el of visible(board).slice(0, 120)) {
    const e = { ...el };
    if (e.points && e.points.length > 24) {
      const step = (e.points.length - 1) / 23;
      e.points = Array.from({ length: 24 }, (_, i) => e.points[Math.round(i * step)]);
    }
    if (e.text) e.text = e.text.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, 200);
    small.els[e.id] = e;
  }
  return toSvg(small, { padding: 24 }) ?? '';
}

// ---------- file format (.sketchboard) ----------

/** `meta` (name, updatedAt) is optional and ignored by older versions. */
export function serialize(board, meta = {}) {
  return JSON.stringify({ app: 'SketchBoard', version: 1, ...meta, els: visible(board) });
}

/** Parses a .sketchboard file. Throws a user-readable Error for files that are not boards. */
export function deserialize(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('SketchBoard 파일이 아니에요'); }
  if (!data || data.app !== 'SketchBoard' || !Array.isArray(data.els)) throw new Error('SketchBoard 파일이 아니에요');
  const board = createBoard();
  for (const el of data.els.slice(0, LIMITS.elements)) applyOp(board, put(el));
  return board;
}
