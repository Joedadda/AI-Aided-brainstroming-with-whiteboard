import { Loading03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import { board } from '../lib/board.ts';
import { buildSession, openSheet, resumeDraft } from '../lib/meeting.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';

type SavedDraft = Awaited<ReturnType<typeof api.researchDrafts>>[number];
type DraftState =
  | { status: 'building' }
  | { status: 'error'; message: string; retry: () => void; sourceAvailable: boolean }
  | { status: 'ready'; draft: SavedDraft };

export function useContextDrafts(boardId: string) {
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const [attempts, setAttempts] = useState<Record<string, DraftState>>({});
  const running = useRef(new Set<string>());
  const savedVersion = useRef(0);
  const tick = useStore((s) => s.meetingTick);
  const chips = useStore((s) => s.chips);

  useEffect(() => {
    let active = true;
    const version = savedVersion.current;
    void api.researchDrafts(boardId).then((rows) => {
      if (active && version === savedVersion.current) setDrafts(rows);
    }).catch(() => {});
    return () => { active = false; };
  }, [boardId, tick]);

  const build = async (entry: string, chips: string | string[], existingSourceId?: string) => {
    const chipIds = typeof chips === 'string' ? [chips] : chips;
    if (running.current.has(entry)) return;
    running.current.add(entry);
    const setAttempt = (attempt: DraftState) => setAttempts((previous) => ({ ...previous, [entry]: attempt }));
    setAttempt({ status: 'building' });
    // Focus goes back here when the review closes. The Draft board or Build Board button stays on screen.
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    let sourceId = existingSourceId;
    try {
      if (!sourceId) {
        await board.waitForSync(boardId);
        sourceId = (await api.researchSource(boardId, chipIds)).sourceId;
      }
      if (useStore.getState().boardId !== boardId) return;
      const result = await buildSession(sourceId, `research:${sourceId}`);
      if (!result || useStore.getState().boardId !== boardId) return;
      if (result.status === 'error') throw new Error(result.error);
      const draft = { sourceId, draftId: result.draftId, title: result.draft.title };
      savedVersion.current += 1;
      setDrafts((saved) => [draft, ...saved.filter((item) => item.draftId !== draft.draftId)]);
      setAttempt({ status: 'ready', draft });
      // Open the review as soon as the draft is ready (user, 10 Dec), unless another review is already open.
      if (!useStore.getState().meetingSheet) openSheet(sourceId, `research:${sourceId}`, trigger);
    } catch (error) {
      if (useStore.getState().boardId !== boardId) return;
      setAttempt({
        status: 'error',
        message: error instanceof Error ? error.message : 'Could not draft this board.',
        retry: () => void build(entry, chipIds, sourceId),
        sourceAvailable: Boolean(sourceId) || useStore.getState().chips.some((chip) => chipIds.includes(chip.id)),
      });
    } finally {
      running.current.delete(entry);
    }
  };

  const stateFor = (entry: string): DraftState | undefined => {
    const state: DraftState | undefined = attempts[entry];
    if (state?.status === 'ready' && !drafts.some((draft) => draft.draftId === state.draft.draftId)) return;
    return state;
  };
  const currentDraftIds = new Set(Object.entries(attempts).flatMap(([entry, state]) => {
    const visible = entry === 'input' || chips.some((chip) => chip.id === entry);
    return visible && state.status === 'ready' ? [state.draft.draftId] : [];
  }));
  return { build, stateFor, savedDrafts: drafts.filter((draft) => !currentDraftIds.has(draft.draftId)) };
}

function DraftingBoard() {
  const [takingLonger, setTakingLonger] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setTakingLonger(true), 12_000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div role="status" className="flex items-start gap-2 rounded-md bg-surface-2 px-3 py-2 text-[13px]">
      <HugeiconsIcon icon={Loading03Icon} aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-2 motion-safe:animate-spin" />
      <div>
        <p className="font-medium">Drafting board…</p>
        {takingLonger && <p className="mt-1 text-[12px] text-ink-2">Longer sources can take a minute or two.</p>}
      </div>
    </div>
  );
}

export function BoardDraftFeedback({ state }: { state?: DraftState }) {
  if (state?.status === 'building') return <DraftingBoard />;
  if (state?.status === 'error') {
    return (
      <div className="flex flex-col items-start gap-1">
        <p role="alert" className="text-[13px] text-danger">{state.message}</p>
        {state.sourceAvailable && <Button size="sm" onClick={state.retry}>Retry</Button>}
      </div>
    );
  }
  if (state?.status === 'ready') return <ReviewBoardDraft draft={state.draft} />;
  return null;
}

export function ReviewBoardDraft({ draft }: { draft: SavedDraft }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const review = async (trigger: HTMLElement) => {
    setOpening(true);
    setError('');
    const message = await resumeDraft(draft.sourceId, `research:${draft.sourceId}`, draft.draftId, trigger);
    if (message) setError(message);
    setOpening(false);
  };

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button size="sm" className="max-w-full min-w-0 justify-start" disabled={opening} onClick={(event) => void review(event.currentTarget)}>
        <span className="shrink-0">{opening ? 'Opening draft…' : 'Review draft'}</span>
        <span className="min-w-0 truncate font-normal" title={draft.title}>{draft.title}</span>
      </Button>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
    </div>
  );
}
