import { create } from 'zustand';
import { AGENT_LIMITS } from '../../shared/agent-schema.ts';
import type { PrivateSession } from '../../shared/types.ts';
import { useStore } from '../store.ts';
import { useAgent } from './agent.ts';
import { api } from './api.ts';
import { useConversation } from './conversation.ts';
import { getProfile } from './profile.ts';
import { go, useRoute } from './router.ts';
import { animateSidebar } from './sidebar-motion.ts';
import { refreshSessions, setSessionName } from './sessions.ts';
import { cardsInSession } from '../../shared/session-cards.ts';

const MESSAGE_BATCH = 6;
type Mode = 'new' | 'continue';
type SessionChoice = {
  anchor: HTMLElement;
  title: string;
  count: number;
  added: number;
  selected: number;
  finish: (mode?: Mode) => void;
};

export const useSessionChoice = create<{ choice: SessionChoice | null }>(() => ({ choice: null }));

function chooseSession(anchor: HTMLElement, session: PrivateSession, added: number, selected: number) {
  return new Promise<Mode | undefined>((resolve) => {
    useSessionChoice.setState({ choice: {
      anchor, title: session.title, count: session.count, added, selected,
      finish: (mode) => {
        useSessionChoice.setState({ choice: null });
        if (!mode) requestAnimationFrame(() => anchor.focus({ preventScroll: true }));
        resolve(mode);
      },
    } });
  });
}

export function useCanvasLaunchBusy() {
  const agentBusy = useAgent((s) => s.openingCanvas || s.run?.status === 'running');
  const workspace = useAgent((s) => s.workspace);
  const replying = useConversation((s) => s.pending?.workspace === workspace);
  return agentBusy || replying;
}

export async function saveCanvasAgentMessages(explorationId: string, messages: Parameters<typeof api.saveAgentMessages>[1]) {
  let saved: Awaited<ReturnType<typeof api.saveAgentMessages>> | undefined;
  for (let i = 0; i < messages.length; i += MESSAGE_BATCH) {
    saved = await api.saveAgentMessages(explorationId, messages.slice(i, i + MESSAGE_BATCH));
  }
  discardSavedAgentMessages(messages.map((m) => m.id));
  return saved;
}

function discardSavedAgentMessages(ids: string[]) {
  const saved = new Set(ids);
  useAgent.setState((s) => ({ log: s.log.filter((m) => !saved.has(m.id)) }));
}

export async function openPrivateCanvas(
  boardId: string,
  ids: string[],
  { anchor, fromOpinionId, expandSidebar = false }: { anchor: HTMLElement; fromOpinionId?: string; expandSidebar?: boolean },
) {
  const state = useAgent.getState();
  const viewerId = getProfile()?.userId;
  if (state.openingCanvas || state.run?.status === 'running' || useConversation.getState().pending?.workspace === state.workspace) return;
  const picked = [...new Set(ids)];
  const stillHere = () => {
    const route = useRoute.getState().route;
    return route.name === 'board' && route.boardId === boardId &&
      useAgent.getState().workspace === state.workspace && getProfile()?.userId === viewerId;
  };
  useAgent.setState({ openingCanvas: true });
  try {
    // Refresh before deciding. A session can be closed or discarded in another tab.
    const { sessions } = await api.sessions(boardId);
    if (!stillHere() || !anchor.isConnected) return;
    const open = sessions.filter((session) => session.kind === 'explore' && session.status !== 'locked');
    const current = open.find((session) => session.id === state.activeCanvasId) ?? open[0];
    const existing = new Set(current?.reservedNoteIds);
    const added = picked.filter((id) => !existing.has(id)).length;
    const valid = useStore.getState().cards.filter((card) => picked.includes(card.id) && card.text.trim());
    const identical = added === 0 && existing.size === picked.length && valid.length === picked.length;
    const reuse = current && !fromOpinionId && (!picked.length || identical);
    let explorationId: string;
    if (reuse) {
      explorationId = current.id;
    } else {
      const mode = current ? await chooseSession(anchor, current, added, picked.length) : 'new';
      if (!mode || !stillHere()) return;
      if (!current && picked.length > AGENT_LIMITS.scopeNotes) {
        throw new Error('Select up to ' + AGENT_LIMITS.scopeNotes + ' cards to start a private session.');
      }
      const preferred = mode === 'continue' ? current?.id : undefined;
      const unassigned = state.log.filter((message) => !message.explorationId);
      const first = unassigned.slice(0, MESSAGE_BATCH);
      ({ explorationId } = await api.openExploration(boardId, picked.slice(0, AGENT_LIMITS.scopeNotes), first, fromOpinionId, preferred, mode));
      if (!stillHere()) return;
      discardSavedAgentMessages(first.map((message) => message.id));
      const remaining = [...unassigned.slice(MESSAGE_BATCH), ...state.log.filter((message) => message.explorationId === explorationId)];
      await saveCanvasAgentMessages(explorationId, remaining);
      if (!stillHere()) return;
      const run = useAgent.getState().run;
      if (run && !run.explorationId) useAgent.setState({ run: { ...run, explorationId }, toast: false });
    }
    const exploration = expandSidebar && viewerId ? await api.exploration(explorationId) : undefined;
    const handoff = viewerId && exploration ? { viewerId, exploration } : undefined;
    if (!stillHere()) return;
    useAgent.setState({ activeCanvasId: explorationId });
    void refreshSessions(boardId);
    useStore.setState({ selected: [] });
    const navigate = () => {
      if (stillHere()) go({ name: 'canvas', boardId, explorationId, handoff });
    };
    if (handoff) animateSidebar(navigate);
    else navigate();
  } catch (e) {
    if (stillHere()) alert(e instanceof Error ? e.message : 'Could not open the private session.');
  } finally {
    if (useAgent.getState().workspace === state.workspace) useAgent.setState({ openingCanvas: false });
  }
}

/**
  New session (PRD - Named Sessions 3). A fresh, empty context window for this board and person.
  The old session stays open with its messages, cards and draft. An empty current session (no
  messages, no cards) is reused instead, so empty sessions do not stack up. Returns the session
  to show, or null when nothing should change.
*/
export async function startNewSession(boardId: string, currentId: string | null): Promise<string | null> {
  const state = useAgent.getState();
  if (state.openingCanvas || state.run?.status === 'running' || useConversation.getState().pending?.workspace === state.workspace) return null;
  useAgent.setState({ openingCanvas: true });
  try {
    if (currentId) {
      const current = await api.exploration(currentId).catch(() => null);
      const staged = useAgent.getState().log.some((m) => m.explorationId === currentId);
      if (current?.status === 'open' && !current.readOnly && current.kind === 'explore' && !current.messages.length && !staged &&
        !cardsInSession(current.snapshot).length) return currentId;
    }
    const { explorationId } = await api.openExploration(boardId, [], [], undefined, undefined, 'new');
    if (useAgent.getState().workspace !== state.workspace) return null;
    setSessionName(explorationId, null);
    useAgent.setState({ activeCanvasId: explorationId });
    await refreshSessions(boardId);
    return explorationId;
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Could not start a new session.');
    return null;
  } finally {
    if (useAgent.getState().workspace === state.workspace) useAgent.setState({ openingCanvas: false });
  }
}
