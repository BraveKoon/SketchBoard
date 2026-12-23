import type { BoardEntry } from '../shared/library';
import type { Tool } from '../tools';

export interface TabProps {
  boards: BoardEntry[];
  /** The board that is in a shared room right now, if any. */
  liveId: string | null;
  onTool: (t: Tool) => void;
  onBoard: (b: BoardEntry) => void;
  onMore: (b: BoardEntry) => void;
}
