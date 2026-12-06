import { useStore } from '../store.ts';
import { api } from './api.ts';
import { getProfile, useProfile } from './profile.ts';
import { useMemo } from 'react';
import { cardsInSession } from '../../shared/session-cards.ts';
import type { Snapshot, PrivateSession } from '../../shared/types.ts';
import { useRoute } from './router.ts';

let request = 0;
const empty: PrivateSession[] = [];

export function usePrivateSessions(boardId: string | null) {
  const viewer = useProfile((s) => s.profile?.userId);
  return useStore((s) => s.sessionScope === `${viewer}:${boardId}` ? s.sessions : empty);
}

/** Keep a session's card list in step with deletions on the shared board. */
export function useSessionCards(snapshot?: Snapshot) {
  const cards = useStore((s) => s.cards);
  const synced = useStore((s) => s.synced);
  return useMemo(() => {
    if (!snapshot) return [];
    return cardsInSession(snapshot, synced ? new Set(cards.map(({ id }) => id)) : undefined);
  }, [snapshot, cards, synced]);
}

export async function refreshSessions(boardId: string) {
  const viewer = getProfile()?.userId;
  const version = ++request;
  try {
    const { sessions } = await api.sessions(boardId);
    const route = useRoute.getState().route;
    if (version === request && getProfile()?.userId === viewer && route.name !== 'home' && route.boardId === boardId) {
      useStore.setState({ sessions, sessionScope: `${viewer}:${boardId}` });
    }
  } catch {
    // Keep the last successfully loaded list available.
  }
}
