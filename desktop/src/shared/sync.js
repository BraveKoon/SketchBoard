// Real-time collaboration client. Works with any WebSocket implementation
// (browser/Electron global, React Native global, or `ws` in tests) that is passed in.
//
// Wire protocol (JSON):
//   client → server  {t:'join', id, name}      first message, after connecting to ws(s)://host/ROOM
//                    {t:'op', op}              a board op (see board.js)
//                    {t:'cursor', x, y}        pointer position in board coordinates
//   server → client  {t:'welcome', id, els, peers}
//                    {t:'op', op, from}   {t:'cursor', from, x, y}
//                    {t:'peer', peer}     {t:'left', id}

import { applyOp, put } from './board.js';

const ROOM_RE = /^[A-Za-z0-9]{4,16}$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid misreading

export function makeRoomCode(random = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return s;
}

export function makeClientId() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }

/** "ws://192.168.0.5:8787/ABC123" (or without ws://) → { url, server, room }, or null if it is not an invite. */
export function parseInvite(input) {
  if (typeof input !== 'string') return null;
  let s = input.trim();
  if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = `ws://${s}`;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return null;
  const room = u.pathname.replace(/^\/+|\/+$/g, '');
  if (!u.hostname || !ROOM_RE.test(room)) return null;
  const server = `${u.protocol}//${u.host}`;
  return { url: `${server}/${room.toUpperCase()}`, server, room: room.toUpperCase() };
}

export function buildInvite(server, room) { return `${server.replace(/\/+$/, '')}/${room}`; }

/**
 * Joins a room and keeps the board in sync. Local edits go out through `send(op)`.
 * @param {{ WebSocket: any, url: string, id: string, name: string, board: any,
 *   onOps?: (ids: string[]) => void, onPeers?: (peers: any[]) => void,
 *   onCursor?: (c: any) => void, onStatus?: (s: 'connecting'|'online'|'offline') => void }} o
 */
export function connect(o) {
  let ws = null, closed = false, tries = 0, timer = null, me = null;
  let peers = [];
  const status = (s) => o.onStatus && o.onStatus(s);

  function open() {
    status(tries ? 'offline' : 'connecting');
    try { ws = new o.WebSocket(o.url); } catch { return retry(); }
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', id: o.id, name: o.name }));
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data)); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') {
        tries = 0; me = m.id;
        const changed = [];
        for (const el of Array.isArray(m.els) ? m.els : []) applyOp(o.board, put(el), changed);
        peers = Array.isArray(m.peers) ? m.peers : [];
        status('online');
        o.onOps && o.onOps(changed);
        o.onPeers && o.onPeers(peers);
        // Push everything we have: edits made offline, or a board that existed before sharing.
        const all = Object.values(o.board.els).map(put);
        for (let i = 0; i < all.length; i += 400) ws.send(JSON.stringify({ t: 'op', op: { k: 'batch', ops: all.slice(i, i + 400) } }));
      } else if (m.t === 'op') {
        const changed = applyOp(o.board, m.op);
        if (changed.length) o.onOps && o.onOps(changed);
      } else if (m.t === 'cursor') {
        o.onCursor && o.onCursor({ id: m.from, x: m.x, y: m.y, peer: peers.find((p) => p.id === m.from) });
      } else if (m.t === 'peer' && m.peer) {
        peers = [...peers.filter((p) => p.id !== m.peer.id), m.peer];
        o.onPeers && o.onPeers(peers);
      } else if (m.t === 'left') {
        peers = peers.filter((p) => p.id !== m.id);
        o.onPeers && o.onPeers(peers);
      }
    };
    ws.onclose = () => { if (!closed) retry(); };
    ws.onerror = () => {};
  }

  function retry() {
    status('offline');
    tries += 1;
    timer = setTimeout(open, Math.min(10000, 800 * 2 ** Math.min(tries, 4)));
  }

  const live = () => ws && ws.readyState === 1;
  open();
  return {
    send(op) { if (live()) ws.send(JSON.stringify({ t: 'op', op })); },
    cursor(x, y) { if (live()) ws.send(JSON.stringify({ t: 'cursor', x, y })); },
    get peers() { return peers; },
    get selfId() { return me; },
    close() { closed = true; clearTimeout(timer); try { ws && ws.close(); } catch { /* already closed */ } },
  };
}
