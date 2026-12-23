import type { Tool as DrawTool } from './engine';

export type ExportKind = 'png' | 'svg' | 'file';
export type Action = { draw: DrawTool } | { exportAs: ExportKind } | 'join' | 'open';
export interface Tool { id: string; icon: string; title: string; short: string; desc: string; action: Action }

/** Everything the app can do, as cards (tools tab, search) and shortcuts (home). */
export const TOOLS: Tool[] = [
  { id: 'new', icon: '✏️', title: '새 보드', short: '새 보드', desc: '빈 보드에 펜으로 바로 그립니다', action: { draw: 'pen' } },
  { id: 'highlight', icon: '🖍️', title: '형광펜으로 시작', short: '형광펜', desc: '형광펜을 들고 새 보드를 엽니다', action: { draw: 'highlighter' } },
  { id: 'shape', icon: '🔷', title: '도형 그리기', short: '도형', desc: '사각형·원·선·화살표로 정리합니다', action: { draw: 'rect' } },
  { id: 'text', icon: '🔤', title: '글자 쓰기', short: '글자', desc: '보드를 눌러 글자를 넣습니다', action: { draw: 'text' } },
  { id: 'sticky', icon: '🗒️', title: '메모지 붙이기', short: '메모지', desc: '색깔 메모지로 생각을 모읍니다', action: { draw: 'sticky' } },
  { id: 'join', icon: '👥', title: '초대로 참가', short: '함께 그리기', desc: '초대 주소로 친구의 방에 들어가 함께 그립니다', action: 'join' },
  { id: 'hwp', icon: '📄', title: '한글 문서 열기', short: '한글 문서', desc: 'hwp·hwpx의 글자와 표를 보드로 가져옵니다', action: 'open' },
  { id: 'board', icon: '📂', title: '보드 파일 열기', short: '보드 파일', desc: '받은 .sketchboard 파일을 이어서 그립니다', action: 'open' },
  { id: 'png', icon: '🖼️', title: '이미지로 내보내기', short: '이미지', desc: '워터마크 없는 PNG로 저장·공유합니다', action: { exportAs: 'png' } },
  { id: 'svg', icon: '📐', title: '벡터로 내보내기', short: '벡터', desc: '확대해도 선명한 SVG로 저장·공유합니다', action: { exportAs: 'svg' } },
  { id: 'file', icon: '💾', title: '보드 파일로 저장', short: '파일 저장', desc: '다른 기기에서 이어서 그릴 수 있는 파일입니다', action: { exportAs: 'file' } },
];

export const GROUPS = [
  { label: '그리기', ids: ['new', 'highlight', 'shape', 'text', 'sticky'] },
  { label: '함께', ids: ['join'] },
  { label: '열기', ids: ['hwp', 'board'] },
  { label: '내보내기', ids: ['png', 'svg', 'file'] },
];
export const toolById = new Map(TOOLS.map((t) => [t.id, t]));
