import { create } from 'zustand';
import type { Exploration } from '../../shared/types.ts';

// Path-based routes, so a board link (/b/<boardId>) can be shared (MP-8).
export type Route =
  | { name: 'home' }
  | { name: 'board'; boardId: string }
  | { name: 'canvas'; boardId: string; explorationId: string; reviewReport?: boolean; handoff?: { viewerId: string; exploration: Exploration } }
  | { name: 'report'; boardId: string; reportId: string }
  | { name: 'decision'; boardId: string; decisionId: string }
  // A shared version of a report or decision: readable by its link alone, outside any board.
  | { name: 'shared'; shareId: string };

export function parse(path: string): Route {
  const shared = /^\/s\/([A-Za-z0-9_-]+)\/?$/.exec(path);
  if (shared) return { name: 'shared', shareId: shared[1] };
  const m = /^\/b\/([A-Za-z0-9_-]+)(?:\/(canvas|report|decision)\/([A-Za-z0-9_-]+))?\/?$/.exec(path);
  if (!m) return { name: 'home' };
  const [, boardId, kind, id] = m;
  if (kind === 'canvas') return { name: 'canvas', boardId, explorationId: id };
  if (kind === 'report') return { name: 'report', boardId, reportId: id };
  if (kind === 'decision') return { name: 'decision', boardId, decisionId: id };
  return { name: 'board', boardId };
}

export function pathOf(r: Route): string {
  switch (r.name) {
    case 'home':
      return '/';
    case 'board':
      return `/b/${r.boardId}`;
    case 'canvas':
      return `/b/${r.boardId}/canvas/${r.explorationId}`;
    case 'report':
      return `/b/${r.boardId}/report/${r.reportId}`;
    case 'decision':
      return `/b/${r.boardId}/decision/${r.decisionId}`;
    case 'shared':
      return `/s/${r.shareId}`;
  }
}

export const useRoute = create<{ route: Route }>(() => ({ route: parse(location.pathname) }));

export function go(r: Route, replace = false) {
  const path = pathOf(r);
  if (path !== location.pathname) history[replace ? 'replaceState' : 'pushState'](null, '', path);
  useRoute.setState({ route: r });
}

window.addEventListener('popstate', () => useRoute.setState({ route: parse(location.pathname) }));

export const boardLink = (boardId: string) => `${location.origin}/b/${boardId}`;
export const shareLink = (shareId: string) => `${location.origin}/s/${shareId}`;
