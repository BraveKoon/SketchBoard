import type { Board } from './board';
export interface Peer { id: string; name: string; color: string; }
export interface Invite { url: string; server: string; room: string; }
export type SyncStatus = 'connecting' | 'online' | 'offline';
export function makeRoomCode(random?: () => number): string;
export function makeClientId(): string;
export function parseInvite(input: string): Invite | null;
export function buildInvite(server: string, room: string): string;
export interface Session {
  send(op: unknown): void;
  cursor(x: number, y: number): void;
  readonly peers: Peer[];
  readonly selfId: string | null;
  close(): void;
}
export function connect(o: {
  WebSocket: any; url: string; id: string; name: string; board: Board;
  onOps?: (ids: string[]) => void; onPeers?: (peers: Peer[]) => void;
  onCursor?: (c: { id: string; x: number; y: number; peer?: Peer }) => void;
  onStatus?: (s: SyncStatus) => void;
}): Session;
