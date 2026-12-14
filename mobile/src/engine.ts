import { File, Paths } from 'expo-file-system';
import {
  PALETTE, STICKY_COLORS, applyOp, boardBounds, clearOps, createBoard, createHistory, deserialize, hitTest, newId, put,
  record, redo, serialize, thin, tombstone, undo, visible,
  type Board, type BoardElement, type HistoryStep, type Op,
} from './shared/board';
import { connect, makeClientId, type Peer, type Session, type SyncStatus } from './shared/sync';

export type Tool = 'hand' | 'pen' | 'highlighter' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'sticky';
export interface View { x: number; y: number; s: number }
export interface Cursor { x: number; y: number; peer?: Peer; t: number }

const SHAPES: Tool[] = ['line', 'arrow', 'rect', 'ellipse'];
const AUTOSAVE = () => new File(Paths.document, 'board.sketchboard');

/** All board state and editing logic for the iOS app (the same rules as the desktop renderer). */
export class BoardEngine {
  board: Board = createBoard();
  history = createHistory();
  view: View = { x: 0, y: 0, s: 1 };
  tool: Tool = 'pen';
  color = PALETTE[0];
  size = 4;
  sticky = STICKY_COLORS[0];
  draft: BoardElement | null = null;
  me = { id: makeClientId(), name: `손님${Math.floor(Math.random() * 90 + 10)}` };
  session: Session | null = null;
  status: SyncStatus | 'idle' = 'idle';
  invite: string | null = null;
  peers: Peer[] = [];
  cursors = new Map<string, Cursor>();
  width = 0;
  height = 0;

  private gesture: { befores: HistoryStep[] } | null = null;
  private listeners = new Set<() => void>();
  private lastZ = 0;
  private lastFlush = 0;
  private lastCursor = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  rev = 0;

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  emit() { this.rev += 1; this.listeners.forEach((l) => l()); }

  private nextZ() { return (this.lastZ = Math.max(Date.now(), this.lastZ + 1)); }
  toBoard(sx: number, sy: number): [number, number] { return [(sx - this.view.x) / this.view.s, (sy - this.view.y) / this.view.s]; }

  // ---------- persistence ----------
  async restore() {
    try {
      const f = AUTOSAVE();
      if (f.exists) this.board = deserialize(await f.text());
    } catch { /* a corrupt autosave just starts a fresh board */ }
    for (const el of visible(this.board)) this.lastZ = Math.max(this.lastZ, el.z);
    this.fit(); this.emit();
  }
  hasContent() { return visible(this.board).length > 0; }
  private scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try { const f = AUTOSAVE(); f.create({ overwrite: true }); f.write(serialize(this.board)); } catch { /* disk full etc. */ }
    }, 800);
  }
  private changed() { this.scheduleSave(); this.emit(); }

  // ---------- committing ----------
  private send(op: Op) { this.session?.send(op); }
  commit(op: Op, befores?: HistoryStep[]) {
    applyOp(this.board, op); this.send(op);
    if (befores?.length) record(this.history, befores);
    this.changed();
  }
  undo() { const op = undo(this.history, this.board, this.me.id); if (op) { applyOp(this.board, op); this.send(op); this.changed(); } }
  redo() { const op = redo(this.history, this.board, this.me.id); if (op) { applyOp(this.board, op); this.send(op); this.changed(); } }
  clearAll() {
    const befores = visible(this.board).map((el) => ({ id: el.id, before: el }));
    if (!befores.length) return;
    this.commit({ k: 'batch', ops: clearOps(this.board, this.me.id) }, befores);
  }
  /** Replaces the board with a loaded file through normal ops (undoable, and synced to the room). */
  loadFile(text: string) {
    const loaded = deserialize(text);
    const ops = clearOps(this.board, this.me.id);
    const befores: HistoryStep[] = visible(this.board).map((el) => ({ id: el.id, before: el }));
    for (const el of visible(loaded)) {
      const copy = { ...el, id: newId(this.me.id), by: this.me.id, v: 1, z: this.nextZ() };
      ops.push(put(copy)); befores.push({ id: copy.id, before: null });
    }
    this.commit({ k: 'batch', ops }, befores);
    this.fit();
  }

  // ---------- view ----------
  setSize(w: number, h: number) { if (w !== this.width || h !== this.height) { const first = !this.width; this.width = w; this.height = h; if (first) this.fit(); this.emit(); } }
  zoomAt(sx: number, sy: number, factor: number) {
    const s = Math.min(8, Math.max(0.1, this.view.s * factor));
    const [bx, by] = this.toBoard(sx, sy);
    this.view = { s, x: sx - bx * s, y: sy - by * s };
    this.emit();
  }
  fit() {
    const b = boardBounds(this.board);
    const w = this.width || 360, h = this.height || 600;
    if (!b) { this.view = { s: 1, x: w / 2, y: h / 2 }; return; }
    const s = Math.min(2, Math.max(0.1, Math.min((w - 40) / b.w, (h - 40) / b.h)));
    this.view = { s, x: (w - b.w * s) / 2 - b.x * s, y: (h - b.h * s) / 2 - b.y * s };
  }

  // ---------- gestures ----------
  private flush(final: boolean) {
    const d = this.draft;
    if (!d) return;
    const now = Date.now();
    if (!final && now - this.lastFlush < 60) return;
    this.lastFlush = now;
    d.v += 1;
    if (final && d.points && (d.type === 'pen' || d.type === 'highlighter')) d.points = thin(d.points);
    const op = put({ ...d });
    applyOp(this.board, op); this.send(op);
  }
  private begin(x: number, y: number) {
    const d: BoardElement = { id: newId(this.me.id), type: this.tool as BoardElement['type'], by: this.me.id, v: 0, z: this.nextZ(), color: this.color, size: this.size };
    if (this.tool === 'pen' || this.tool === 'highlighter') d.points = [[x, y]];
    else { d.x = x; d.y = y; d.x2 = x; d.y2 = y; }
    this.draft = d;
    this.gesture!.befores.push({ id: d.id, before: null });
  }
  private erase(x: number, y: number) {
    const r = 14 / this.view.s;
    const ops: Op[] = [];
    for (const el of visible(this.board)) {
      if (!hitTest(el, x, y, r)) continue;
      this.gesture!.befores.push({ id: el.id, before: el });
      ops.push(put(tombstone(el, this.me.id)));
    }
    if (ops.length) { const op: Op = { k: 'batch', ops }; applyOp(this.board, op); this.send(op); this.emit(); }
  }

  /** Returns true if the touch started a drawing gesture (false for pan/text tools). */
  down(sx: number, sy: number): 'draw' | 'pan' | 'tap' {
    if (this.tool === 'hand') return 'pan';
    if (this.tool === 'text' || this.tool === 'sticky') return 'tap';
    const [x, y] = this.toBoard(sx, sy);
    this.gesture = { befores: [] };
    if (this.tool === 'eraser') this.erase(x, y);
    else { this.begin(x, y); this.flush(false); this.emit(); }
    return 'draw';
  }
  move(sx: number, sy: number) {
    const [x, y] = this.toBoard(sx, sy);
    const now = Date.now();
    if (this.session && now - this.lastCursor > 80) { this.lastCursor = now; this.session.cursor(x, y); }
    if (!this.gesture) return;
    if (this.tool === 'eraser') return this.erase(x, y);
    const d = this.draft;
    if (!d) return;
    if (d.points) {
      const last = d.points[d.points.length - 1];
      if (Math.hypot(x - last[0], y - last[1]) * this.view.s < 2) return;
      d.points.push([x, y]);
      if (d.points.length >= 3500) { this.flush(true); this.draft = null; this.begin(x, y); }
    } else { d.x2 = x; d.y2 = y; }
    this.flush(false);
    this.emit();
  }
  up() {
    const d = this.draft;
    if (d) {
      const tiny = SHAPES.includes(d.type as Tool) && Math.hypot((d.x2 ?? 0) - (d.x ?? 0), (d.y2 ?? 0) - (d.y ?? 0)) < 3;
      if (tiny) {
        const cur = this.board.els[d.id];
        if (cur) { const op = put(tombstone(cur, this.me.id)); applyOp(this.board, op); this.send(op); }
        this.draft = null; this.gesture = null; this.changed(); return;
      }
      this.flush(true);
      this.draft = null;
    }
    if (this.gesture?.befores.length) record(this.history, this.gesture.befores);
    this.gesture = null;
    this.changed();
  }
  /** A second finger landed: abandon the half-drawn stroke and let the pinch take over. */
  cancelGesture() {
    const d = this.draft;
    if (d) {
      const cur = this.board.els[d.id];
      if (cur) { const op = put(tombstone(cur, this.me.id)); applyOp(this.board, op); this.send(op); }
    }
    this.draft = null; this.gesture = null; this.changed();
  }

  // ---------- text & sticky ----------
  topTextAt(sx: number, sy: number): BoardElement | null {
    const [x, y] = this.toBoard(sx, sy);
    const els = visible(this.board);
    for (let i = els.length - 1; i >= 0; i--) {
      const el = els[i];
      if ((el.type === 'text' || el.type === 'sticky') && hitTest(el, x, y, 0)) return el;
    }
    return null;
  }
  saveText(existing: BoardElement | null, at: [number, number], text: string) {
    const clean = text.replace(/\s+$/, '');
    if (existing) {
      const cur = this.board.els[existing.id] ?? existing;
      if (clean === cur.text) return;
      const next = clean ? { ...cur, v: cur.v + 1, by: this.me.id, text: clean } : tombstone(cur, this.me.id);
      this.commit(put(next), [{ id: cur.id, before: cur }]);
    } else if (clean) {
      const type = this.tool === 'sticky' ? 'sticky' : 'text';
      const e: BoardElement = { id: newId(this.me.id), type, by: this.me.id, v: 1, z: this.nextZ(), color: type === 'sticky' ? this.sticky : this.color, size: this.size, x: at[0], y: at[1], text: clean };
      this.commit(put(e), [{ id: e.id, before: null }]);
    }
  }

  // ---------- collaboration ----------
  join(url: string, name: string) {
    this.leave();
    if (name.trim()) this.me.name = name.trim().slice(0, 24);
    this.invite = url; this.status = 'connecting';
    this.session = connect({
      WebSocket: globalThis.WebSocket, url, id: this.me.id, name: this.me.name, board: this.board,
      onOps: () => this.changed(),
      onPeers: (p) => { this.peers = p; this.emit(); },
      onCursor: ({ id, x, y, peer }) => { this.cursors.set(id, { x, y, peer, t: Date.now() }); this.emit(); },
      onStatus: (s) => { this.status = s; this.emit(); },
    });
    this.emit();
  }
  leave() {
    this.session?.close(); this.session = null; this.peers = []; this.cursors.clear(); this.status = 'idle'; this.invite = null;
    this.emit();
  }
}
