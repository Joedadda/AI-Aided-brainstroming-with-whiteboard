import type { ApprovedSession, MeetingReview } from '../../shared/meeting-schema.ts';
import { useStore, type ChatBoardDraft, type MeetingBuild } from '../store.ts';
import { api } from './api.ts';
import { board } from './board.ts';
import { useAgent } from './agent.ts';
import { go, useRoute } from './router.ts';
import { animateSidebar } from './sidebar-motion.ts';

// Meeting addendum 3: building a session from a meeting chip, resuming a saved draft,
// and landing the approved session on the board.

const setBuild = (sourceId: string, b: MeetingBuild | null) =>
  useStore.setState((s) => {
    const next = { ...s.meetingBuilds };
    if (b) next[sourceId] = b;
    else delete next[sourceId];
    return { meetingBuilds: next };
  });

/**
  Never opens the sheet by itself (design review, 5 Dec): it slid over the board while people were
  reading. With the Context panel open the chip says "Draft ready" with Review; otherwise a toast.
*/
function announceReady(sourceId: string, chipId: string) {
  const s = useStore.getState();
  if (!(s.dockOpen && s.dock === 'context')) useStore.setState({ meetingToast: { sourceId, chipId } });
}

export function openBoardDraft(boardId: string, { immediate = false } = {}) {
  const show = () => {
    if (useStore.getState().boardId !== boardId) return;
    useStore.setState({ dock: 'context', dockOpen: true, boardDraftRequested: true });
    useAgent.setState({ open: false });
  };
  if (useRoute.getState().route.name === 'board') animateSidebar(show, { immediate });
  else {
    go({ name: 'board', boardId });
    show();
  }
}

export async function buildSession(sourceId: string, chipId: string) {
  const boardId = useStore.getState().boardId;
  const belongsHere = () => useStore.getState().boardId === boardId;
  const cur = useStore.getState().meetingBuilds[sourceId];
  if (cur?.status === 'building') return;
  setBuild(sourceId, { status: 'building', stage: 'reading' });
  try {
    const r = await api.buildSession(sourceId, (stage) => {
      if (belongsHere()) setBuild(sourceId, { status: 'building', stage });
    });
    if (!belongsHere()) return;
    const ready = { status: 'ready' as const, ...r };
    setBuild(sourceId, ready);
    if (!chipId.startsWith('research:')) announceReady(sourceId, chipId);
    return ready;
  } catch (e) {
    if (!belongsHere()) return;
    const error = { status: 'error' as const, error: e instanceof Error ? e.message : 'The draft could not be built. Try again.' };
    setBuild(sourceId, error);
    return error;
  }
}

/** Keep the request with its chat so switching between sidebar and full screen preserves it. */
export async function buildChatBoard(
  boardId: string,
  explorationId: string,
  { chipIds, userRequest, sourceId: existingSourceId }: Pick<ChatBoardDraft, 'chipIds' | 'userRequest' | 'sourceId'>,
) {
  const state = useStore.getState();
  if (state.boardId !== boardId || state.chatBoardDrafts[explorationId]?.pending) return;
  const setAttempt = (attempt: ChatBoardDraft) => useStore.setState((s) => ({
    chatBoardDrafts: { ...s.chatBoardDrafts, [explorationId]: attempt },
  }));
  const attempt = { chipIds, userRequest, pending: true };
  setAttempt(attempt);
  const current = () => useStore.getState().chatBoardDrafts[explorationId] === attempt;
  let sourceId = existingSourceId;
  try {
    sourceId ??= (await api.researchSource(boardId, chipIds, { explorationId, userRequest })).sourceId;
    if (!current()) return;
    const result = await buildSession(sourceId, `research:${sourceId}`);
    if (result?.status !== 'ready') throw new Error(result?.error ?? 'Could not draft this board. Try again.');
    if (current()) setAttempt({ ...attempt, sourceId, pending: false });
  } catch (err) {
    if (current()) setAttempt({
      ...attempt, sourceId, pending: false,
      error: err instanceof Error ? err.message : 'Could not draft this board. Try again.',
    });
  }
}

/** After a reload: fetch the saved draft and open the sheet. */
export async function resumeDraft(sourceId: string, chipId: string, draftId: string, trigger?: HTMLElement) {
  const boardId = useStore.getState().boardId;
  try {
    const r = await api.meetingDraft(draftId);
    if (useStore.getState().boardId !== boardId) return;
    if (r.status !== 'draft') throw new Error('This draft is already closed.');
    setBuild(sourceId, { status: 'ready', draftId: r.draftId, draft: r.draft, coverage: r.coverage, review: r.review });
    useStore.setState({ meetingSheet: { sourceId, chipId, trigger } });
  } catch (e) {
    if (useStore.getState().boardId === boardId) {
      const error = e instanceof Error ? e.message : 'The draft could not be opened.';
      setBuild(sourceId, { status: 'error', error });
      return error;
    }
  }
}

export async function saveDraftReview(sourceId: string, draftId: string, review: MeetingReview) {
  await api.saveMeetingReview(draftId, review);
  const current = useStore.getState().meetingBuilds[sourceId];
  if (current?.status === 'ready' && current.draftId === draftId) setBuild(sourceId, { ...current, review });
}

export function openSheet(sourceId: string, chipId: string, trigger?: HTMLElement) {
  useStore.setState({ meetingSheet: { sourceId, chipId, trigger }, meetingToast: undefined });
}

export async function discardDraft(sourceId: string, draftId: string) {
  const boardId = useStore.getState().boardId;
  await api.discardMeetingDraft(draftId);
  if (useStore.getState().boardId !== boardId) return;
  setBuild(sourceId, null);
  useStore.setState((s) => ({
    meetingSheet: s.meetingSheet?.sourceId === sourceId ? undefined : s.meetingSheet,
    meetingToast: s.meetingToast?.sourceId === sourceId ? undefined : s.meetingToast,
    meetingTick: s.meetingTick + 1,
  }));
}

/** 3.5 and 9.10: write in one transaction, then tell the server; retry that once in the background. */
export function approveSession(sourceId: string, chipId: string, draftId: string, approved: ApprovedSession, viewCentre: { x: number; y: number }) {
  const placed = board.placeSession(approved, chipId, viewCentre);
  if (!placed) return null;
  setBuild(sourceId, null);
  useStore.setState({
    meetingSheet: undefined,
    meetingToast: undefined,
    placedToast: { research: chipId.startsWith('research:'), key: Date.now(), notes: placed.noteCount, sections: placed.sectionCount, decisions: placed.decisionCount, title: placed.titleUsed ? approved.title.trim() : null },
  });
  const body = { noteCount: placed.noteCount, sectionCount: placed.sectionCount, titleUsed: placed.titleUsed, problemUsed: placed.problemUsed };
  const tick = () => useStore.setState((s) => ({ meetingTick: s.meetingTick + 1 }));
  api
    .approveMeetingDraft(draftId, body)
    .catch(() => new Promise((r) => setTimeout(r, 2000)).then(() => api.approveMeetingDraft(draftId, body)))
    .catch(() => {})
    .finally(tick);
  return placed;
}

/** The owner removes the chip: the private source and its drafts go too. Notes on the board stay. */
export function removeMeetingChip(chipId: string, sourceId: string | undefined) {
  board.removeChip(chipId);
  if (sourceId) {
    setBuild(sourceId, null);
    void api.deleteMeeting(sourceId).catch(() => {});
  }
}
