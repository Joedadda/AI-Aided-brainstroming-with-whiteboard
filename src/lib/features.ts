import type { OpinionAsk } from '../../shared/types.ts';
import { useStore } from '../store.ts';
import { api } from './api.ts';

// ---------- 10. Ask AI about selected notes ----------

export const ASKS: { id: Exclude<OpinionAsk, 'custom'>; label: string }[] = [
  { id: 'strong', label: 'What is strong here' },
  { id: 'missing', label: 'What is missing' },
  { id: 'risks', label: 'What could go wrong' },
  { id: 'connect', label: 'How do these connect' },
];

let opinionRun = 0;

/** The answer streams into the dock and stays in this browser until saved (SN-2, SN-4). */
export async function runOpinion(noteIds: string[], ask: OpinionAsk, question?: string) {
  const boardId = useStore.getState().boardId;
  if (!boardId || !noteIds.length) return;
  const run = ++opinionRun;
  const label = ask === 'custom' ? question?.trim() || 'Your question' : ASKS.find((a) => a.id === ask)!.label;
  // Labels follow the order the notes were sent in, so [N1] can be shown while the answer streams.
  const citations = Object.fromEntries(noteIds.map((id, i) => [`N${i + 1}`, id]));
  useStore.setState({ dock: 'answer', dockOpen: true, opinion: { noteIds, ask: label, text: '', status: 'streaming', citations } });
  const patch = (p: Partial<NonNullable<ReturnType<typeof useStore.getState>['opinion']>>) => {
    if (run !== opinionRun) return; // a newer question replaced this one
    const cur = useStore.getState().opinion;
    if (cur) useStore.setState({ opinion: { ...cur, ...p } });
  };
  try {
    const done = await api.opinion(boardId, noteIds, ask, question, (d) => {
      const cur = useStore.getState().opinion;
      if (run === opinionRun && cur) useStore.setState({ opinion: { ...cur, text: cur.text + d } });
    });
    patch({ status: 'done', opinionId: done.opinionId, citations: done.citations });
  } catch (e) {
    patch({ status: 'error', error: e instanceof Error ? e.message : 'The AI did not answer.' });
  }
}
