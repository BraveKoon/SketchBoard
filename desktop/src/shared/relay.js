// SketchBoard relay server (Node). Keeps one board per room in memory and forwards edits between the
// people in the room. Nothing is written to disk. Used by:
//   - the desktop app's "방 열기" (LAN) and
//   - `node server/index.js`, for hosting a room on the internet (any free Node host).
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { applyOp, cleanElement, createBoard, put } from './board.js';

const ROOM_RE = /^[A-Za-z0-9]{4,16}$/;
const ID_RE = /^[\w.-]{1,64}$/;
const COLORS = ['#D97757', '#3B82C4', '#4C9A6A', '#8B5CC4', '#E5A93B', '#D9534F', '#2A9D9D', '#C2578A'];
const MAX_MSGS_PER_SEC = 120;

/**
 * @param {{ port?: number, host?: string, maxPeers?: number, roomTtlMs?: number }} [opts]
 * @returns {Promise<{ port: number, close: () => Promise<void>, roomCount: () => number }>}
 */
export function createRelay({ port = 0, host = '0.0.0.0', maxPeers = 20, roomTtlMs = 30 * 60 * 1000 } = {}) {
  const rooms = new Map(); // name → { board, peers: Map<ws, peer>, expire: Timer|null }

  const httpServer = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('SketchBoard relay is running.\n');
  });
  const wss = new WebSocketServer({ server: httpServer, maxPayload: 2 * 1024 * 1024 });

  const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };

  wss.on('connection', (ws, req) => {
    const name = decodeURIComponent((req.url || '/').split('?')[0].replace(/^\/+|\/+$/g, '')).toUpperCase();
    if (!ROOM_RE.test(name)) return ws.close(1008, 'bad room');
    let room = null, peer = null;
    let windowStart = Date.now(), count = 0;

    ws.on('message', (data) => {
      const now = Date.now();
      if (now - windowStart >= 1000) { windowStart = now; count = 0; }
      if (++count > MAX_MSGS_PER_SEC) return ws.close(1008, 'too fast');
      let m;
      try { m = JSON.parse(data.toString('utf8')); } catch { return; }
      if (!m || typeof m !== 'object') return;

      if (!peer) {
        if (m.t !== 'join' || typeof m.id !== 'string' || !ID_RE.test(m.id)) return ws.close(1008, 'join first');
        room = rooms.get(name);
        if (!room) { room = { board: createBoard(), peers: new Map(), expire: null }; rooms.set(name, room); }
        clearTimeout(room.expire); room.expire = null;
        for (const [other, p] of room.peers) if (p.id === m.id) { room.peers.delete(other); other.close(1000, 'replaced'); }
        if (room.peers.size >= maxPeers) return ws.close(1013, 'room full');
        const label = typeof m.name === 'string' ? m.name.replace(/[\u0000-\u001f]/g, '').slice(0, 24) || '손님' : '손님';
        peer = { id: m.id, name: label, color: COLORS[room.peers.size % COLORS.length] };
        for (const [other] of room.peers) send(other, { t: 'peer', peer });
        send(ws, { t: 'welcome', id: peer.id, els: Object.values(room.board.els), peers: [...room.peers.values()] });
        room.peers.set(ws, peer);
        return;
      }

      if (m.t === 'op') {
        const changed = applyOp(room.board, m.op);
        if (!changed.length) return;
        // Forward only what actually won, using the validated copies.
        const ops = changed.map((id) => put(room.board.els[id]));
        for (const [other] of room.peers) if (other !== ws) send(other, { t: 'op', op: { k: 'batch', ops }, from: peer.id });
      } else if (m.t === 'cursor' && Number.isFinite(m.x) && Number.isFinite(m.y)) {
        for (const [other] of room.peers) if (other !== ws) send(other, { t: 'cursor', from: peer.id, x: m.x, y: m.y });
      }
    });

    ws.on('close', () => {
      if (!room || !peer || room.peers.get(ws) !== peer) return;
      room.peers.delete(ws);
      for (const [other] of room.peers) send(other, { t: 'left', id: peer.id });
      if (!room.peers.size) {
        // Keep the board for a while so a dropped connection can come back to it.
        room.expire = setTimeout(() => { if (!room.peers.size) rooms.delete(name); }, roomTtlMs);
        room.expire.unref?.();
      }
    });
    ws.on('error', () => {});
  });

  return new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => {
      resolve({
        port: httpServer.address().port,
        roomCount: () => rooms.size,
        close: () => new Promise((done) => {
          for (const r of rooms.values()) clearTimeout(r.expire);
          for (const c of wss.clients) c.terminate();
          wss.close(() => httpServer.close(() => done()));
        }),
      });
    });
  });
}

export { cleanElement };
