import type { useStore } from '../store.ts';

type DockTab = ReturnType<typeof useStore.getState>['dock'];

/*
  Fix list 1.2: coming back to a board puts you where you left it. Per board: the viewport, the
  selected notes and the sidebar state. Kept in memory and in sessionStorage (this tab only), so a
  reload in the same tab also keeps it. The default framing runs only when nothing is stored.
*/
export interface BoardView {
  x: number;
  y: number;
  zoom: number;
  selected: string[];
  dock?: DockTab;
  dockOpen?: boolean;
  agentOpen?: boolean;
}

const memory = new Map<string, BoardView>();
const key = (boardId: string) => `board-view:${boardId}`;

export function saveBoardView(boardId: string, patch: Partial<BoardView>) {
  const before = readBoardView(boardId);
  if (!before && (patch.x === undefined || patch.y === undefined || !patch.zoom)) return; // never store a made-up view
  const { fromMemory: _, ...kept } = before ?? { fromMemory: false };
  const next = { x: 0, y: 0, zoom: 1, selected: [], ...kept, ...patch } as BoardView;
  memory.set(boardId, next);
  try {
    sessionStorage.setItem(key(boardId), JSON.stringify(next));
  } catch {
    // Private mode or full storage: memory alone still covers Back within this page.
  }
}

/** `fromMemory` is false after a reload, when only sessionStorage had it. */
export function readBoardView(boardId: string): (BoardView & { fromMemory: boolean }) | null {
  const kept = memory.get(boardId);
  if (kept) return { ...kept, fromMemory: true };
  try {
    const raw = sessionStorage.getItem(key(boardId));
    if (!raw) return null;
    const v = JSON.parse(raw) as BoardView;
    if (![v.x, v.y, v.zoom].every(Number.isFinite) || v.zoom <= 0) return null;
    return { ...v, selected: Array.isArray(v.selected) ? v.selected : [], fromMemory: false };
  } catch {
    return null;
  }
}

/** A deleted board leaves nothing behind. */
export function forgetBoardView(boardId: string) {
  memory.delete(boardId);
  try {
    sessionStorage.removeItem(key(boardId));
  } catch {
    // nothing stored
  }
}
