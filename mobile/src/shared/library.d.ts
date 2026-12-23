import type { Board } from './board';
export interface BoardEntry { id: string; name: string; updatedAt: number; thumb: string }
export interface Snapshot { name: string; updatedAt: number; text: string; thumb: string; count: number }
export interface LibraryStorage {
  names(): Promise<string[]>; read(name: string): Promise<string>;
  write(name: string, text: string): Promise<void>; remove(name: string): Promise<void>;
}
export interface Library {
  list(): Promise<BoardEntry[]>;
  load(id: string): Promise<{ id: string; name: string; text: string }>;
  save(id: string, s: Snapshot): Promise<boolean>;
  rename(id: string, name: string): Promise<boolean>;
  remove(id: string): Promise<void>;
  idle(): Promise<void>;
}
export function newBoardId(): string;
export function cleanName(s: unknown): string;
export function defaultName(d?: Date): string;
export function snapshot(board: Board, name: string, updatedAt?: number): Snapshot;
export interface Saver { push(id: string, s: Snapshot): void; get(id: string): Snapshot | undefined; drop(id: string): void; flush(): Promise<void> }
export function createSaver(save: (id: string, s: Snapshot) => Promise<unknown>, onError?: () => void): Saver;
export function createLibrary(fs: LibraryStorage): Library;
