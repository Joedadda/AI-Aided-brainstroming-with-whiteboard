import { create } from 'zustand';
import { useStore } from '../store.ts';
import { api } from './api.ts';
import { getProfile, useProfile } from './profile.ts';
import { useMemo } from 'react';
import { cardsInSession } from '../../shared/session-cards.ts';
import type { Snapshot, PrivateSession } from '../../shared/types.ts';
import { useRoute } from './router.ts';

let request = 0;

/*
  Session names (PRD - Named Sessions 4): one place for both headings and the list, so the
  sidebar Agent and the expanded chat always show the same name. `undefined` means not loaded yet.
*/
export const useSessionNames = create<{ names: Record<string, string | null> }>(() => ({ names: {} }));
export const setSessionName = (id: string, name: string | null) =>
  useSessionNames.setState((s) => (s.names[id] === name ? s : { names: { ...s.names, [id]: name } }));
export const useSessionName = (id: string | null | undefined) => useSessionNames((s) => (id ? s.names[id] : undefined));

const naming = new Set<string>();
/** After the first reply in a session: ask the server to name it once. Safe to call twice. */
export async function nameAfterFirstReply(boardId: string, explorationId: string) {
  if (naming.has(explorationId) || useSessionNames.getState().names[explorationId]) return;
  naming.add(explorationId);
  try {
    const { name } = await api.autoNameSession(explorationId);
    if (name) setSessionName(explorationId, name);
    void refreshSessions(boardId);
  } catch {
    // The heading keeps saying Agent. Naming never shows an error.
  } finally {
    naming.delete(explorationId);
  }
}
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
      for (const session of sessions) setSessionName(session.id, session.name);
    }
  } catch {
    // Keep the last successfully loaded list available.
  }
}
