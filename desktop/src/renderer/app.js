import {
  PALETTE, SIZES, STICKY_COLORS, STICKY_H, STICKY_W, applyOp, arrowHeadD, bounds, boardBounds, clearOps, createBoard,
  createHistory, deserialize, fontSize, hitTest, newId, nextV, pathD, put, record, redo, serialize, textLines, thin,
  tombstone, toSvg, undo, visible,
} from '../shared/board.js';
import { buildInvite, connect, makeClientId, makeRoomCode, parseInvite } from '../shared/sync.js';

const $ = (id) => document.getElementById(id);
const api = window.sketchboard;
const canvas = $('board');
const ctx = canvas.getContext('2d');
const editor = $('editor');

// ---------- identity (stable across launches so undo ownership and cursors survive reconnects) ----------
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage full or unavailable */ } },
};
const me = { id: store.get('sb-id') || makeClientId(), name: store.get('sb-name') || `손님${Math.floor(Math.random() * 90 + 10)}` };
store.set('sb-id', me.id);

// ---------- state ----------
let board = createBoard();
let history = createHistory();
const view = { x: 0, y: 0, s: 1 };
const ui = { tool: 'pen', color: PALETTE[0], size: 4, sticky: STICKY_COLORS[0], boardName: '내 보드' };
let session = null;      // collaboration session
let hosting = false;
let invite = null;
let netStatus = 'idle';
const cursors = new Map();
let lastZ = 0;
const nextZ = () => (lastZ = Math.max(Date.now(), lastZ + 1));
let dirty = true;
const pathCache = new Map();

const redraw = () => { dirty = true; };
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 2800);
}

// ---------- committing edits (local apply + broadcast + undo step) ----------
function commit(op, befores) {
  applyOp(board, op);
  if (session) session.send(op);
  if (befores && befores.length) record(history, befores);
  afterChange();
}
function afterChange() { redraw(); updateButtons(); scheduleSave(); }

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.set('sb-board', serialize(board)), 600);
}

function updateButtons() {
  $('btnUndo').disabled = history.undo.length === 0;
  $('btnRedo').disabled = history.redo.length === 0;
  $('hint').classList.toggle('gone', visible(board).length > 0 || !!draft);
  $('btnZoomReset').textContent = `${Math.round(view.s * 100)}%`;
}

function doUndo() { const op = undo(history, board, me.id); if (op) { applyOp(board, op); session?.send(op); afterChange(); } }
function doRedo() { const op = redo(history, board, me.id); if (op) { applyOp(board, op); session?.send(op); afterChange(); } }

// ---------- coordinates ----------
const toBoard = (sx, sy) => [(sx - view.x) / view.s, (sy - view.y) / view.s];
function pointerPos(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function zoomAt(sx, sy, factor) {
  const s = Math.min(8, Math.max(0.1, view.s * factor));
  const [bx, by] = toBoard(sx, sy);
  view.s = s; view.x = sx - bx * s; view.y = sy - by * s;
  redraw(); updateButtons();
}
function fitView() {
  const b = boardBounds(board);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!b) { view.s = 1; view.x = w / 2; view.y = h / 2; } else {
    const s = Math.min(2, Math.max(0.1, Math.min((w - 200) / b.w, (h - 160) / b.h)));
    view.s = s; view.x = (w - b.w * s) / 2 - b.x * s; view.y = (h - b.h * s) / 2 - b.y * s;
  }
  redraw(); updateButtons();
}

// ---------- drawing ----------
function elPath(el) {
  const hit = pathCache.get(el.id);
  if (hit && hit.v === el.v) return hit.p;
  const p = new Path2D(el.type === 'arrow' ? `M${el.x} ${el.y}L${el.x2} ${el.y2}${arrowHeadD(el)}` : pathD(el.points));
  pathCache.set(el.id, { v: el.v, p });
  return p;
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

export function drawElement(c, el, cache = true) {
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = el.color; c.fillStyle = el.color; c.lineWidth = el.size;
  switch (el.type) {
    case 'pen': c.stroke(cache ? elPath(el) : new Path2D(pathD(el.points))); break;
    case 'highlighter': c.globalAlpha = 0.38; c.lineWidth = el.size * 4; c.stroke(cache ? elPath(el) : new Path2D(pathD(el.points))); break;
    case 'line': c.beginPath(); c.moveTo(el.x, el.y); c.lineTo(el.x2, el.y2); c.stroke(); break;
    case 'arrow': c.stroke(cache ? elPath(el) : new Path2D(`M${el.x} ${el.y}L${el.x2} ${el.y2}${arrowHeadD(el)}`)); break;
    case 'rect': roundRect(c, Math.min(el.x, el.x2), Math.min(el.y, el.y2), Math.abs(el.x2 - el.x), Math.abs(el.y2 - el.y), 4); c.stroke(); break;
    case 'ellipse':
      c.beginPath();
      c.ellipse((el.x + el.x2) / 2, (el.y + el.y2) / 2, Math.abs(el.x2 - el.x) / 2, Math.abs(el.y2 - el.y) / 2, 0, 0, Math.PI * 2);
      c.stroke(); break;
    case 'text': {
      const fs = fontSize(el);
      c.font = `${fs}px sans-serif`; c.textBaseline = 'top';
      textLines(el).forEach((l, i) => c.fillText(l, el.x, el.y + i * fs * 1.25));
      break;
    }
    case 'sticky':
      c.fillStyle = el.color; c.shadowColor = 'rgba(60,40,20,.25)'; c.shadowBlur = 8; c.shadowOffsetY = 3;
      roundRect(c, el.x, el.y, STICKY_W, STICKY_H, 8); c.fill();
      c.shadowColor = 'transparent';
      c.fillStyle = '#2B2623'; c.font = '18px sans-serif'; c.textBaseline = 'top';
      textLines(el).forEach((l, i) => c.fillText(l, el.x + 14, el.y + 14 + i * 22));
      break;
    default: break;
  }
  c.restore();
}

function render() {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h);

  // dot grid
  if (view.s >= 0.4) {
    const step = 32 * view.s;
    ctx.fillStyle = '#E4DDCE';
    for (let x = ((view.x % step) + step) % step; x < w; x += step) {
      for (let y = ((view.y % step) + step) % step; y < h; y += step) ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.x, dpr * view.y);
  const vx0 = -view.x / view.s, vy0 = -view.y / view.s, vx1 = vx0 + w / view.s, vy1 = vy0 + h / view.s;
  for (const el of visible(board)) {
    if (draft && el.id === draft.id) continue;
    const b = bounds(el);
    if (b.x > vx1 || b.y > vy1 || b.x + b.w < vx0 || b.y + b.h < vy0) continue;
    drawElement(ctx, el);
  }
  if (draft) drawElement(ctx, draft, false);

  // overlays in screen space
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const now = Date.now();
  for (const [id, c] of cursors) {
    if (now - c.t > 6000) { cursors.delete(id); continue; }
    const sx = c.x * view.s + view.x, sy = c.y * view.s + view.y;
    const color = c.peer?.color ?? '#D97757', name = c.peer?.name ?? '';
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 5, sy + 17); ctx.lineTo(sx + 9, sy + 11); ctx.lineTo(sx + 17, sy + 9); ctx.closePath(); ctx.fill();
    if (name) {
      ctx.font = '600 12px sans-serif';
      const tw = ctx.measureText(name).width;
      roundRect(ctx, sx + 14, sy + 16, tw + 12, 20, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(name, sx + 20, sy + 26);
    }
  }
  if (ui.tool === 'eraser' && hover) {
    ctx.strokeStyle = '#7A7066'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hover[0], hover[1], ERASER_PX, 0, Math.PI * 2); ctx.stroke();
  }
}
function loop() {
  if (dirty || cursors.size) { dirty = false; render(); }
  requestAnimationFrame(loop);
}

// ---------- pointer interaction ----------
const ERASER_PX = 12;
let draft = null;          // element being drawn right now
let gesture = null;        // { befores: [] } undo step collected during one gesture
let panning = null;
let spaceDown = false;
let hover = null;
let lastFlush = 0, lastCursorSent = 0;
const SHAPES = ['line', 'arrow', 'rect', 'ellipse'];

function flushDraft(final) {
  if (!draft) return;
  const now = Date.now();
  if (!final && now - lastFlush < 50) return;
  lastFlush = now;
  draft.v += 1;
  if (final && (draft.type === 'pen' || draft.type === 'highlighter')) draft.points = thin(draft.points);
  const op = put({ ...draft });
  applyOp(board, op);
  if (session) session.send(op);
}

function beginStroke(x, y) {
  draft = { id: newId(me.id), type: ui.tool, by: me.id, v: 0, z: nextZ(), color: ui.color, size: ui.size };
  if (ui.tool === 'pen' || ui.tool === 'highlighter') draft.points = [[x, y]];
  else { draft.x = x; draft.y = y; draft.x2 = x; draft.y2 = y; }
  gesture.befores.push({ id: draft.id, before: null });
}

function endGesture() {
  if (draft) {
    const tiny = SHAPES.includes(draft.type) && Math.hypot(draft.x2 - draft.x, draft.y2 - draft.y) < 3;
    if (tiny) { // a stray click, not a shape: take back the placeholder that was already sent
      const cur = board.els[draft.id];
      if (cur) { const op = put(tombstone(cur, me.id)); applyOp(board, op); session?.send(op); }
      draft = null; gesture = null; afterChange(); return;
    }
    flushDraft(true);
    draft = null;
  }
  if (gesture && gesture.befores.length) { record(history, gesture.befores); }
  gesture = null;
  afterChange();
}

function eraseAt(x, y) {
  const r = ERASER_PX / view.s;
  const ops = [];
  for (const el of visible(board)) {
    if (!hitTest(el, x, y, r)) continue;
    gesture.befores.push({ id: el.id, before: el });
    ops.push(put(tombstone(el, me.id)));
  }
  if (ops.length) {
    const op = { k: 'batch', ops };
    applyOp(board, op); if (session) session.send(op);
    redraw();
  }
}

function topTextAt(x, y) {
  const els = visible(board);
  for (let i = els.length - 1; i >= 0; i--) {
    const el = els[i];
    if ((el.type === 'text' || el.type === 'sticky') && hitTest(el, x, y, 0)) return el;
  }
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  if (editor.hidden === false) { editor.blur(); }
  canvas.focus();
  const [sx, sy] = pointerPos(e);
  if (e.button === 1 || e.button === 2 || ui.tool === 'hand' || spaceDown) {
    panning = { sx, sy, vx: view.x, vy: view.y };
    canvas.classList.add('panning'); canvas.setPointerCapture(e.pointerId); return;
  }
  if (e.button !== 0) return;
  const [x, y] = toBoard(sx, sy);
  if (ui.tool === 'text' || ui.tool === 'sticky') { openEditor(topTextAt(x, y), x, y); e.preventDefault(); return; }
  canvas.setPointerCapture(e.pointerId);
  gesture = { befores: [] };
  if (ui.tool === 'eraser') { eraseAt(x, y); return; }
  beginStroke(x, y);
  flushDraft(false);
  redraw();
});

canvas.addEventListener('pointermove', (e) => {
  const [sx, sy] = pointerPos(e);
  hover = [sx, sy];
  const [x, y] = toBoard(sx, sy);
  const now = Date.now();
  if (session && now - lastCursorSent > 50) { lastCursorSent = now; session.cursor(x, y); }
  if (panning) { view.x = panning.vx + (sx - panning.sx); view.y = panning.vy + (sy - panning.sy); redraw(); return; }
  if (ui.tool === 'eraser') { if (gesture) eraseAt(x, y); redraw(); return; }
  if (!draft) return;
  if (draft.points) {
    const last = draft.points[draft.points.length - 1];
    if (Math.hypot(x - last[0], y - last[1]) * view.s < 1.5) return;
    draft.points.push([x, y]);
    if (draft.points.length >= 3500) { // very long stroke: continue it as a new element
      flushDraft(true);
      const keep = [x, y];
      draft = null; beginStroke(keep[0], keep[1]);
    }
  } else {
    draft.x2 = e.shiftKey && (draft.type === 'rect' || draft.type === 'ellipse') ? draft.x + Math.sign(x - draft.x || 1) * Math.abs(y - draft.y) : x;
    draft.y2 = y;
  }
  flushDraft(false);
  redraw();
});

function release(e) {
  if (panning) { panning = null; canvas.classList.remove('panning'); }
  else if (gesture) endGesture();
  if (e.pointerId !== undefined && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => { hover = null; redraw(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [sx, sy] = pointerPos(e);
  if (e.ctrlKey || e.metaKey) zoomAt(sx, sy, Math.exp(-e.deltaY * 0.01));
  else { view.x -= e.deltaX; view.y -= e.deltaY; redraw(); }
}, { passive: false });

// ---------- text / sticky editor ----------
let editing = null; // { el|null, type, x, y }
function openEditor(el, x, y) {
  const type = el ? el.type : ui.tool;
  editing = { el, type, x: el ? el.x : x, y: el ? el.y : y };
  const sx = editing.x * view.s + view.x, sy = editing.y * view.s + view.y;
  const color = el ? el.color : type === 'sticky' ? ui.sticky : ui.color;
  const fs = type === 'sticky' ? 18 : fontSize(el ?? { type, size: ui.size });
  editor.value = el ? el.text : '';
  editor.style.left = `${sx}px`; editor.style.top = `${sy + canvas.offsetTop}px`;
  editor.style.fontSize = `${fs * view.s}px`;
  editor.style.color = type === 'sticky' ? '#2B2623' : color;
  editor.style.background = type === 'sticky' ? color : 'rgba(255,255,255,.92)';
  editor.style.width = type === 'sticky' ? `${STICKY_W * view.s}px` : '';
  editor.style.height = type === 'sticky' ? `${STICKY_H * view.s}px` : '';
  editor.style.padding = type === 'sticky' ? `${14 * view.s}px` : '2px 4px';
  editor.hidden = false;
  if (el) { pathCache.delete(el.id); }
  editor.focus();
}
function closeEditor(save) {
  if (!editing) return;
  const { el, type, x, y } = editing;
  editing = null;
  const text = editor.value.replace(/\s+$/, '');
  editor.hidden = true;
  if (!save) return;
  if (el) {
    if (text === el.text) return;
    const cur = board.els[el.id] ?? el;
    const next = text ? { ...cur, v: cur.v + 1, by: me.id, text } : tombstone(cur, me.id);
    commit(put(next), [{ id: el.id, before: cur }]);
  } else if (text) {
    const e = { id: newId(me.id), type, by: me.id, v: 1, z: nextZ(), color: type === 'sticky' ? ui.sticky : ui.color, size: ui.size, x, y, text };
    commit(put(e), [{ id: e.id, before: null }]);
  }
}
editor.addEventListener('blur', () => closeEditor(true));
editor.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') { closeEditor(false); canvas.focus(); }
  else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { closeEditor(true); canvas.focus(); }
});

// ---------- toolbar, colors, sizes ----------
const TOOL_KEYS = { v: 'hand', p: 'pen', m: 'highlighter', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text', n: 'sticky' };
function setTool(t) {
  ui.tool = t;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  canvas.classList.toggle('hand', t === 'hand');
  canvas.classList.toggle('text', t === 'text' || t === 'sticky');
  $('props').classList.toggle('off', t === 'hand' || t === 'eraser');
  $('sizes').hidden = t === 'sticky';
  buildSwatches();
  redraw();
}
document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

function buildSwatches() {
  const box = $('swatches');
  box.replaceChildren();
  const sticky = ui.tool === 'sticky';
  const list = sticky ? STICKY_COLORS : PALETTE;
  const current = sticky ? ui.sticky : ui.color;
  for (const c of list) {
    const b = document.createElement('button');
    b.className = `sw${sticky ? ' sq' : ''}`; b.style.background = c;
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(c.toLowerCase() === current.toLowerCase()));
    b.setAttribute('aria-label', `색 ${c}`);
    b.addEventListener('click', () => { if (sticky) ui.sticky = c; else ui.color = c; buildSwatches(); });
    box.append(b);
  }
  if (!sticky) {
    const l = document.createElement('label');
    l.className = 'sw'; l.title = '다른 색 고르기';
    l.setAttribute('role', 'radio'); l.setAttribute('aria-checked', String(!PALETTE.some((c) => c.toLowerCase() === current.toLowerCase())));
    const i = document.createElement('input'); i.type = 'color'; i.value = ui.color.length === 7 ? ui.color : '#D97757'; i.setAttribute('aria-label', '다른 색 고르기');
    i.addEventListener('input', () => { ui.color = i.value.toUpperCase(); });
    i.addEventListener('change', buildSwatches);
    l.append(i); box.append(l);
  }
}
function buildSizes() {
  const box = $('sizes');
  for (const s of SIZES) {
    const b = document.createElement('button');
    b.className = 'sz'; b.setAttribute('role', 'radio'); b.dataset.size = s; b.setAttribute('aria-label', `굵기 ${s}`);
    const dot = document.createElement('i'); const d = Math.min(26, 4 + s * 1.5); dot.style.width = dot.style.height = `${d}px`;
    b.append(dot);
    b.addEventListener('click', () => { ui.size = s; markSizes(); });
    box.append(b);
  }
  markSizes();
}
function markSizes() { document.querySelectorAll('.sz').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.size) === ui.size))); }

// ---------- keyboard ----------
window.addEventListener('keydown', (e) => {
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  if (document.querySelector('dialog[open]') && e.key !== 'Escape') return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !typing) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (k === 'y') { e.preventDefault(); doRedo(); }
    else if (k === 's') { e.preventDefault(); saveBoard(); }
    else if (k === 'o') { e.preventDefault(); openBoard(); }
    return;
  }
  if (typing) return;
  if (e.key === ' ') { spaceDown = true; canvas.classList.add('hand'); e.preventDefault(); return; }
  if (e.key === '+' || e.key === '=') zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.25);
  else if (e.key === '-') zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 0.8);
  else if (e.key === '0') { view.s = 1; zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1); }
  else if (e.key.toLowerCase() === 'f') fitView();
  else if (TOOL_KEYS[e.key.toLowerCase()]) setTool(TOOL_KEYS[e.key.toLowerCase()]);
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; canvas.classList.toggle('hand', ui.tool === 'hand'); } });

$('btnUndo').addEventListener('click', doUndo);
$('btnRedo').addEventListener('click', doRedo);
$('btnZoomIn').addEventListener('click', () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.25));
$('btnZoomOut').addEventListener('click', () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 0.8));
$('btnZoomReset').addEventListener('click', () => { view.s = 1; zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1); });
$('btnFit').addEventListener('click', fitView);
window.addEventListener('resize', redraw);

// ---------- files ----------
async function saveBoard() {
  if (!visible(board).length) return toast('저장할 그림이 아직 없어요');
  const r = await api.saveBoard({ text: serialize(board), name: ui.boardName });
  if (r.saved) toast('저장했어요');
}

/** Replaces the board with `loaded` through normal ops, so it is undoable and reaches everyone in the room. */
function loadBoard(loaded, name) {
  const ops = clearOps(board, me.id);
  const befores = visible(board).map((el) => ({ id: el.id, before: el }));
  for (const el of visible(loaded)) {
    const copy = { ...el, id: newId(me.id), by: me.id, v: 1, z: nextZ() };
    ops.push(put(copy));
    befores.push({ id: copy.id, before: null });
  }
  commit({ k: 'batch', ops }, befores);
  if (name) ui.boardName = name;
  fitView();
}
async function openBoard() {
  let f;
  try { f = await api.openBoard(); } catch { return toast('파일을 열지 못했어요'); }
  if (!f) return;
  useFile(f);
}
function useFile(f) {
  try {
    if (visible(board).length && !confirm('지금 보드를 이 파일로 바꿀까요?\n(되돌리기로 돌아올 수 있어요)')) return;
    loadBoard(deserialize(f.text), f.name);
    toast(`‘${f.name}’을(를) 열었어요`);
  } catch (err) { toast(err.message || '파일을 열지 못했어요'); }
}
$('btnSave').addEventListener('click', saveBoard);
$('btnOpen').addEventListener('click', openBoard);
api.onBoardOpened(useFile);

function exportPng() {
  const b = boardBounds(board);
  if (!b) return null;
  const pad = 40;
  const scale = Math.min(2, 8000 / Math.max(b.w + pad * 2, b.h + pad * 2));
  const c = document.createElement('canvas');
  c.width = Math.ceil((b.w + pad * 2) * scale); c.height = Math.ceil((b.h + pad * 2) * scale);
  const g = c.getContext('2d');
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height);
  g.setTransform(scale, 0, 0, scale, (pad - b.x) * scale, (pad - b.y) * scale);
  for (const el of visible(board)) drawElement(g, el, false);
  return new Promise((res) => c.toBlob((blob) => blob.arrayBuffer().then((buf) => res(new Uint8Array(buf))), 'image/png'));
}
async function doExport(kind) {
  const data = kind === 'png' ? await exportPng() : toSvg(board);
  if (!data) return toast('내보낼 그림이 아직 없어요');
  const r = await api.exportFile({ name: ui.boardName, ext: kind, data });
  $('exportDialog').close();
  if (r.saved) toast('내보냈어요');
}
$('btnExport').addEventListener('click', () => $('exportDialog').showModal());
$('exportPng').addEventListener('click', () => doExport('png'));
$('exportSvg').addEventListener('click', () => doExport('svg'));
$('exportClose').addEventListener('click', () => $('exportDialog').close());

// ---------- collaboration ----------
function renderPeers() {
  const box = $('peers');
  box.replaceChildren();
  if (!session) return;
  const net = document.createElement('span');
  net.className = `net${netStatus === 'online' ? '' : ' off'}`;
  net.textContent = netStatus === 'online' ? `${session.peers.length + 1}명 접속 중` : '다시 연결하는 중…';
  box.append(net);
  for (const p of session.peers.slice(0, 5)) {
    const el = document.createElement('div'); el.className = 'peer';
    const dot = document.createElement('i'); dot.style.background = p.color; dot.textContent = [...p.name][0] ?? '?';
    const n = document.createElement('span'); n.textContent = p.name;
    el.append(dot, n); box.append(el);
  }
}

function startSession(url, { host }) {
  stopSession();
  hosting = host; invite = url; netStatus = 'connecting';
  session = connect({
    WebSocket: window.WebSocket, url, id: me.id, name: me.name, board,
    onOps: (ids) => { for (const id of ids) pathCache.delete(id); afterChange(); },
    onPeers: renderPeers,
    onCursor: ({ id, x, y, peer }) => { cursors.set(id, { x, y, peer, t: Date.now() }); redraw(); },
    onStatus: (s) => { netStatus = s; renderPeers(); renderShare(); },
  });
  renderPeers(); renderShare();
}
function stopSession() {
  session?.close(); session = null; cursors.clear(); netStatus = 'idle'; invite = null;
  renderPeers(); redraw();
}

const dlg = $('shareDialog');
function setShareStatus(msg) { $('shareStatus').textContent = msg; }
function renderShare() {
  const live = !!session;
  $('shareIdle').hidden = live; $('shareLive').hidden = !live;
  $('btnShare').textContent = live ? '👥 초대하기' : '👥 함께 그리기';
  if (!live) return;
  $('liveStatus').textContent = netStatus === 'online' ? `✅ 방에 들어와 있어요 (${session.peers.length + 1}명)` : '연결하는 중이에요…';
}
function showInvites(urls) {
  const list = $('inviteList');
  list.replaceChildren();
  for (const u of urls) {
    const b = document.createElement('button');
    b.className = 'invite'; b.textContent = u; b.title = '눌러서 복사';
    b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(u); setShareStatus('초대 주소를 복사했어요. 친구에게 붙여 넣어 보내세요.'); } catch { setShareStatus('주소를 직접 선택해서 복사해 주세요.'); } });
    list.append(b);
  }
}
$('btnShare').addEventListener('click', () => { $('nameInput').value = me.name; setShareStatus(''); renderShare(); dlg.showModal(); });
$('shareClose').addEventListener('click', () => dlg.close());
function applyName() {
  const n = $('nameInput').value.trim().slice(0, 24);
  if (n) { me.name = n; store.set('sb-name', n); }
}

$('btnHost').addEventListener('click', async () => {
  applyName();
  $('btnHost').disabled = true; setShareStatus('방을 여는 중…');
  try {
    const { port, addresses } = await api.startRelay();
    const room = makeRoomCode();
    startSession(buildInvite(`ws://127.0.0.1:${port}`, room), { host: true });
    const urls = addresses.map((a) => buildInvite(`ws://${a}:${port}`, room));
    showInvites(urls.length ? urls : [buildInvite(`ws://127.0.0.1:${port}`, room)]);
    $('inviteHint').textContent = urls.length
      ? '같은 Wi-Fi에 있는 사람만 들어올 수 있어요. 주소가 여러 개면 첫 번째부터 시도해 보세요. 이 창을 닫아도 방은 유지돼요.'
      : '네트워크 주소를 찾지 못했어요. 이 컴퓨터 안에서만 쓸 수 있어요.';
    setShareStatus('');
  } catch (err) {
    setShareStatus(`방을 열지 못했어요. ${err.message ?? ''}`);
  } finally { $('btnHost').disabled = false; }
});

$('btnJoin').addEventListener('click', () => {
  applyName();
  const raw = $('joinInput').value.trim();
  let inv = parseInvite(raw);
  let created = false;
  if (!inv && /^(wss?:\/\/)?[\w.-]+(:\d+)?\/?$/i.test(raw)) { // just a server address → open a fresh room on it
    inv = parseInvite(buildInvite(/^wss?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : `ws://${raw.replace(/\/+$/, '')}`, makeRoomCode()));
    created = !!inv;
  }
  if (!inv) return setShareStatus('초대 주소가 올바르지 않아요. 예: ws://192.168.0.5:8787/ABC123');
  startSession(inv.url, { host: false });
  showInvites([inv.url]);
  $('inviteHint').textContent = created ? '새 방을 만들었어요. 이 주소를 친구에게 보내세요.' : '';
  setShareStatus('');
});
$('joinInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });

$('btnLeave').addEventListener('click', async () => {
  const wasHost = hosting;
  stopSession(); hosting = false;
  if (wasHost) await api.stopRelay();
  renderShare(); setShareStatus('방에서 나왔어요. 그린 그림은 내 보드에 그대로 남아 있어요.');
});
$('nameInput').addEventListener('change', applyName);

// ---------- start ----------
buildSizes();
setTool('pen');
const saved = store.get('sb-board');
if (saved) { try { board = deserialize(saved); } catch { /* ignore a corrupt autosave */ } }
for (const el of visible(board)) lastZ = Math.max(lastZ, el.z);
fitView();
updateButtons();
api.initialBoard().then((f) => { if (f) useFile(f); }).catch(() => {});
requestAnimationFrame(loop);
// exposed for the smoke test only
window.__sb = { get board() { return board; }, ui };
