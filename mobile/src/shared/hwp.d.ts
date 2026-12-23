import type { Board } from './board';
export type FileKind = 'board' | 'hwp' | 'hwpx' | 'hwp3';
export interface TableCell { r: number; c: number; rs: number; cs: number; w: number; text: string }
export type Block = { text: string; rows?: undefined } | { rows: TableCell[][]; widths: number[]; text?: undefined };
export function sniff(bytes: Uint8Array): FileKind | null;
export function readBlocks(bytes: Uint8Array, kind?: FileKind | null): Block[];
export function openBytes(bytes: Uint8Array, by?: string): { kind: 'board' | 'hwp' | 'hwpx'; board: Board; pages: number; truncated: boolean };
