// Starts a SketchBoard relay: `PORT=8787 node index.js`. Rooms live in memory only (nothing is stored).
import { createRelay } from './src/relay.js';

const port = Number(process.env.PORT) || 8787;
const relay = await createRelay({ port, host: process.env.HOST || '0.0.0.0' });
console.log(`SketchBoard relay listening on port ${relay.port}`);
console.log('Invite format: ws://<this-host>:' + relay.port + '/<ROOM>   (use wss:// behind HTTPS)');
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => relay.close().then(() => process.exit(0)));
