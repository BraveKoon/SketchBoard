import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createRelay } from '../src/shared/relay.js';
import { buildInvite, connect, makeRoomCode, parseInvite } from '../src/shared/sync.js';
import { applyOp, createBoard, put, tombstone, visible } from '../src/shared/board.js';

const until = async (fn, ms = 3000) => {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); }
};
const stroke = (by, id) => ({ id, type: 'pen', by, v: 1, z: Date.now(), color: '#D97757', size: 4, points: [[0, 0], [5, 5]] });

test('invite parsing', () => {
  assert.deepEqual(parseInvite('ws://192.168.0.5:8787/abc234'), { url: 'ws://192.168.0.5:8787/ABC234', server: 'ws://192.168.0.5:8787', room: 'ABC234' });
  assert.equal(parseInvite('192.168.0.5:8787/ABC234').server, 'ws://192.168.0.5:8787');
  assert.equal(parseInvite('wss://board.example.com/ROOM12').server, 'wss://board.example.com');
  for (const bad of ['', 'hello', 'http://x.com/ABCD12', 'ws://host/', 'ws://host/a b', 'ws://host/ab', null]) assert.equal(parseInvite(bad), null, String(bad));
  assert.equal(buildInvite('ws://h:1/', 'ABC234'), 'ws://h:1/ABC234');
  assert.match(makeRoomCode(), /^[A-HJ-NP-Z2-9]{6}$/);
});

test('two clients draw together; late joiners get the board; deletes propagate', async () => {
  const relay = await createRelay({ host: '127.0.0.1' });
  const url = `ws://127.0.0.1:${relay.port}/TEST42`;
  const mk = (id, board = createBoard()) => {
    const st = { board, peers: [], status: '' };
    st.session = connect({ WebSocket, url, id, name: id, board, onPeers: (p) => { st.peers = p; }, onStatus: (s) => { st.status = s; } });
    return st;
  };
  try {
    const a = mk('alice');
    await until(() => a.status === 'online');
    const b = mk('bob');
    await until(() => b.status === 'online' && b.peers.length === 1 && a.session.peers.length === 1);

    const e = stroke('alice', 'alice-1');
    applyOp(a.board, put(e)); a.session.send(put(e));
    await until(() => visible(b.board).length === 1);

    const f = stroke('bob', 'bob-1');
    applyOp(b.board, put(f)); b.session.send(put(f));
    await until(() => visible(a.board).length === 2);

    const c = mk('carol'); // joins late
    await until(() => visible(c.board).length === 2);

    const dead = tombstone(a.board.els['alice-1'], 'bob');
    applyOp(b.board, put(dead)); b.session.send(put(dead));
    await until(() => visible(a.board).length === 1 && visible(c.board).length === 1);

    // a board drawn before sharing is pushed to the room when the host connects
    const pre = createBoard();
    applyOp(pre, put(stroke('dave', 'dave-1')));
    const d = mk('dave', pre);
    await until(() => visible(a.board).length === 2 && visible(d.board).length === 2);

    [a, b, c, d].forEach((x) => x.session.close());
  } finally { await relay.close(); }
});

test('relay rejects bad rooms, drops invalid elements and refuses ops before join', async () => {
  const relay = await createRelay({ host: '127.0.0.1' });
  try {
    const bad = new WebSocket(`ws://127.0.0.1:${relay.port}/x`);
    const code = await new Promise((r) => bad.on('close', r));
    assert.equal(code, 1008);

    const board = createBoard();
    const s = connect({ WebSocket, url: `ws://127.0.0.1:${relay.port}/GOOD12`, id: 'eve', name: 'eve', board });
    await until(() => s.selfId);
    s.send({ k: 'put', el: { id: 'x', type: 'pen', by: 'eve', v: 1, z: 1, color: 'javascript:alert(1)', size: 4, points: [[0, 0]] } });
    const other = createBoard();
    const o = connect({ WebSocket, url: `ws://127.0.0.1:${relay.port}/GOOD12`, id: 'frank', name: 'frank', board: other });
    await until(() => o.selfId);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(visible(other).length, 0, 'invalid element never reaches peers');

    const raw = new WebSocket(`ws://127.0.0.1:${relay.port}/GOOD12`);
    await new Promise((r) => raw.on('open', r));
    raw.send(JSON.stringify({ t: 'op', op: { k: 'put', el: stroke('mal', 'm1') } }));
    assert.equal(await new Promise((r) => raw.on('close', r)), 1008, 'must join first');
    s.close(); o.close();
  } finally { await relay.close(); }
});
