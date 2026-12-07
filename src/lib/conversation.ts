import { create } from 'zustand';
import type { ChatMessage, Exploration, Suggestion, WebSource } from '../../shared/types.ts';
import { PROBLEM_CARD_WIDTH } from '../../shared/ydoc.ts';
import { useStore } from '../store.ts';
import { useAgent } from './agent.ts';
import { api } from './api.ts';
import { board } from './board.ts';
import { nameAfterFirstReply } from './sessions.ts';

type Pending = {
  workspace: string | null;
  boardId: string;
  explorationId?: string;
  text: string;
  partial: string;
  /** Set while the Agent searches the web for this reply. */
  searching?: string[];
  sources?: WebSource[];
};
type Outcome = Omit<Pending, 'partial'> & (
  | { status: 'sent'; messages: ChatMessage[] }
  | { status: 'error'; error: string }
);
export const useConversation = create<{
  pending: Pending | null;
  outcome: Outcome | null;
  placed: Record<string, boolean>;
}>(() => ({ pending: null, outcome: null, placed: {} }));

export { isBoardInstruction, isIdeasAsk, isReportAsk } from '../../shared/chat-intent.ts';

export function placeChatIdea(
  boardId: string,
  idea: Pick<Suggestion, 'id' | 'text'>,
  position?: { x: number; y: number },
) {
  const state = useStore.getState();
  if (state.boardId !== boardId || !state.synced || useConversation.getState().placed[idea.id]) return;
  const items = [...state.cards, ...state.sections];
  const problemRight = state.problemPosition ? state.problemPosition.x + PROBLEM_CARD_WIDTH : 0;
  const right = items.reduce((edge, item) => Math.max(edge, item.x + item.w), problemRight);
  const at = position ?? { x: right + 140, y: 100 + (state.problemPosition?.y ?? 0) };
  const noteId = board.addNote(at, { text: idea.text, origin: 'ai', source: 'chat' });
  if (!position) useStore.setState({ reveal: [noteId] });
  useConversation.setState((s) => ({ placed: { ...s.placed, [idea.id]: true } }));
  void api.markUsed(boardId, idea.id).catch(() => {});
}

export async function sendConversationTurn(
  boardId: string,
  ex: Exploration | null,
  resolve: () => Promise<Exploration>,
  text: string,
  options: { ideas: boolean; noteIds?: string[]; sectionIds?: string[] },
) {
  const workspace = useAgent.getState().workspace;
  if (useConversation.getState().pending?.workspace === workspace) return;
  let pending: Pending = { workspace, boardId, explorationId: ex?.id, text, partial: '' };
  useConversation.setState({ pending, outcome: null });
  const current = () => useConversation.getState().pending === pending && useAgent.getState().workspace === workspace;
  const update = (patch: Partial<Pending>) => {
    pending = { ...pending, ...patch };
    useConversation.setState({ pending });
  };
  try {
    const target = ex ?? await resolve();
    if (!current()) return;
    update({ explorationId: target.id });
    const result = await api.sendMessage(target.id, text, (delta) => {
      if (current()) update({ partial: pending.partial + delta });
    }, options, (event, payload) => {
      if (!current()) return;
      if (event === 'searching') update({ searching: (payload as { queries: string[] }).queries });
      else if (event === 'sources') update({ searching: undefined, sources: (payload as { sources: WebSource[] }).sources });
    });
    // The server saw a board change the text check missed. Nothing was saved; the caller sends it to the planner.
    if ('handoff' in result) {
      if (current()) useConversation.setState({ pending: null });
      return 'board' as const;
    }
    if (current()) useConversation.setState({ pending: null, outcome: { ...pending, status: 'sent', messages: [result.userMessage, result.reply] } });
    // Named sessions: the first reply in a session gives it a name.
    if (!target.messages.some((m) => m.role === 'assistant')) void nameAfterFirstReply(boardId, target.id);
  } catch (err) {
    if (current()) useConversation.setState({
      pending: null,
      outcome: { ...pending, status: 'error', error: err instanceof Error ? err.message : 'Could not send this message.' },
    });
  } finally {
    if (useConversation.getState().pending === pending) useConversation.setState({ pending: null });
  }
}
