export type ElementType = 'pen' | 'highlighter' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'sticky';
export interface BoardElement {
  id: string; type: ElementType; by: string; v: number; z: number; del?: true;
  color?: string; size?: number;
  points?: number[][];
  x?: number; y?: number; x2?: number; y2?: number;
  text?: string;
}
export interface Board { els: Record<string, BoardElement>; }
export type Op = { k: 'put'; el: BoardElement } | { k: 'batch'; ops: Op[] };
export interface Rect { x: number; y: number; w: number; h: number; }
export interface HistoryStep { id: string; before: BoardElement | null; }
export interface History { undo: HistoryStep[][]; redo: HistoryStep[][]; }

export const TYPES: ElementType[];
export const PALETTE: string[];
export const STICKY_COLORS: string[];
export const SIZES: number[];
export const STICKY_W: number;
export const STICKY_H: number;
export const LIMITS: { points: number; text: number; elements: number; coord: number };
export function createBoard(): Board;
export function newId(by: string): string;
export function cleanElement(el: unknown): BoardElement | null;
export function applyOp(board: Board, op: unknown, changed?: string[]): string[];
export function put(el: BoardElement): Op;
export function visible(board: Board): BoardElement[];
export function nextV(cur?: BoardElement | null): number;
export function tombstone(el: BoardElement, by: string): BoardElement;
export function clearOps(board: Board, by: string): Op[];
export function createHistory(): History;
export function record(h: History, befores: HistoryStep[]): void;
export function undo(h: History, board: Board, by: string): Op | null;
export function redo(h: History, board: Board, by: string): Op | null;
export function fontSize(el: BoardElement): number;
export function wrapText(text: string, maxChars: number): string[];
export function textEm(line: string): number;
export function wrapEm(text: string, maxEm: number): string[];
export function textLines(el: BoardElement): string[];
export function bounds(el: BoardElement): Rect;
export function boardBounds(board: Board): Rect | null;
export function hitTest(el: BoardElement, x: number, y: number, r: number): boolean;
export function pathD(points: number[][]): string;
export function arrowHeadD(el: BoardElement): string;
export function thin(points: number[][], minDist?: number): number[][];
export function elementSvg(el: BoardElement): string;
export function toSvg(board: Board, opts?: { background?: string; padding?: number }): string | null;
export function thumbSvg(board: Board): string;
export function serialize(board: Board, meta?: { name?: string; updatedAt?: number }): string;
export function deserialize(text: string): Board;
