import type { KeyPerson } from '../../shared/key-people.ts';
import type { DraftChange, DraftChatTurn, DraftItems } from '../../shared/draft-chat.ts';
import type { BoardKind, DraftReport, Exploration, OpinionAsk, ReportBody, Snapshot, SnapshotChip, Suggestion } from '../../shared/types.ts';
import type { Coverage, MeetingDraftView, MeetingReview, Passage } from '../../shared/meeting-schema.ts';
import type { ShareBody, ShareChatTurn, ShareKind, SharedVersion } from '../../shared/share-schema.ts';
import { getProfile } from './profile.ts';

// Every request carries the profile token (Build PRD 12). A hung request must end in an
// error the UI can recover from, not a spinner that never stops.
const TIMEOUT = { short: 30_000, ai: 60_000, report: 120_000, session: 180_000 };

export type MeetingStage = 'reading' | 'drafting' | 'checking';

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
    public code?: string,
  ) {
    super(message);
  }
}

function headers(): HeadersInit {
  const p = getProfile();
  return { 'Content-Type': 'application/json', ...(p ? { Authorization: `Bearer ${p.token}` } : {}) };
}

async function upload<T>(path: string, file: Blob): Promise<T> {
  const res = await fetch(path, { method: 'POST', headers: { ...headers(), 'Content-Type': file.type }, body: file, signal: AbortSignal.timeout(TIMEOUT.report) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'The file could not be read.', res.status);
  return data as T;
}

async function call<T>(method: string, path: string, body?: unknown, timeout = TIMEOUT.short): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, headers: headers(), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') throw new ApiError('The AI took too long to answer. Check your connection and try again.');
    throw new ApiError('Could not connect. Check your internet connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data.code);
  return data as T;
}

/**
 * POST that answers with Server-Sent Events: `delta` events carry text, then `done` or `error`.
 * EventSource only does GET, so this reads the stream by hand.
 */
/** No bytes for this long means the connection is gone: the server sends a heartbeat every 10 s. */
const STREAM_IDLE = 30_000;
const DROPPED = 'The connection dropped while the AI was working. Nothing was lost. Try again.';

async function stream<D>(path: string, body: unknown, onDelta: (t: string) => void, onEvent?: (event: string, payload: unknown) => void, timeout = TIMEOUT.ai): Promise<D> {
  // A dropped connection can leave the request open with nothing arriving (seen when the server
  // restarted mid-answer behind the dev proxy). Stop waiting after a silence, not only at the overall limit.
  const idle = new AbortController();
  let silence = window.setTimeout(() => idle.abort(), STREAM_IDLE);
  const heard = () => {
    window.clearTimeout(silence);
    silence = window.setTimeout(() => idle.abort(), STREAM_IDLE);
  };
  const deadline = AbortSignal.timeout(timeout);
  const signal = AbortSignal.any([deadline, idle.signal]);
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', headers: headers(), body: JSON.stringify(body), signal });
  } catch (err) {
    window.clearTimeout(silence);
    if (idle.signal.aborted) throw new ApiError(DROPPED);
    if (err instanceof DOMException && err.name === 'TimeoutError') throw new ApiError('The AI took too long to answer. Check your connection and try again.');
    throw new ApiError('Could not connect. Check your internet connection and try again.');
  }
  try {
    return await readStream<D>(res, onDelta, onEvent, heard, signal);
  } catch (err) {
    if (idle.signal.aborted) throw new ApiError(DROPPED);
    if (deadline.aborted) throw new ApiError('The AI took too long to answer. Try again.');
    throw err;
  } finally {
    window.clearTimeout(silence);
  }
}

async function readStream<D>(res: Response, onDelta: (t: string) => void, onEvent: ((event: string, payload: unknown) => void) | undefined, heard: () => void, signal: AbortSignal): Promise<D> {
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data.code);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  // Stop the read itself even if the body ignores the fetch signal.
  const stop = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) stop();
  let buf = '';
  try {
    for (;;) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch {
        throw new ApiError('The connection dropped while the AI was answering. Try again.');
      }
      if (chunk.done) throw new ApiError('The answer stopped before it finished. Try again.');
      heard();
      buf += chunk.value;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const raw = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const event = /^event: (.+)$/m.exec(raw)?.[1];
        const data = /^data: (.+)$/m.exec(raw)?.[1];
        if (!event || !data) continue;
        const payload = JSON.parse(data);
        if (event === 'delta') onDelta(payload.text);
        else if (event === 'done') return payload as D;
        else if (event === 'error') throw new ApiError(payload.error, 0, payload.code);
        else onEvent?.(event, payload);
      }
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}

export const api = {
  sessions: (boardId: string, includeClosed = false) =>
    call<{ sessions: import('../../shared/types.ts').PrivateSession[] }>('GET', `/api/boards/${boardId}/sessions${includeClosed ? '?includeClosed=1' : ''}`),
  startDecision: (boardId: string, reportIds: string[]) =>
    call<{ explorationId: string }>('POST', '/api/explorations', { boardId, reportIds, kind: 'decide' }),
  draftDecision: (id: string) =>
    call<import('../../shared/types.ts').DecisionDraft>('POST', `/api/explorations/${id}/decision-draft`, {}, TIMEOUT.report),
  lockSessionDecision: (id: string, draft: import('../../shared/types.ts').DecisionDraft) =>
    call<{ decisionId: string }>('POST', `/api/explorations/${id}/lock-decision`, draft),
  discardSession: (id: string) => call<{ ok: true }>('POST', `/api/explorations/${id}/discard`, {}),
  health: () => call<{ ok: boolean; mock: boolean }>('GET', '/api/health'),
  createProfile: (name: string, color: string) => call<{ userId: string; token: string; name: string; color: string }>('POST', '/api/profile', { name, color }),
  updateProfile: (patch: { name?: string; color?: string }) => call<{ userId: string; name: string; color: string }>('PATCH', '/api/profile', patch),
  createBoard: (kind: BoardKind = 'blank') => call<{ boardId: string }>('POST', '/api/boards', { kind }),
  getBoard: (id: string) => call<{ boardId: string; createdAt: number; isOwner: boolean }>('GET', `/api/boards/${id}`),
  deleteBoard: (id: string) => call<{ ok: true }>('DELETE', `/api/boards/${id}`),

  title: (boardId: string) => call<{ title: string }>('POST', `/api/boards/${boardId}/ai/title`, {}, TIMEOUT.ai),
  context: (boardId: string, type: 'link' | 'text', value: string) =>
    call<{ title: string; summary: string; fullText?: string; sourceTextLength?: number; status: 'ready' | 'error'; message?: string; people?: KeyPerson[] }>('POST', `/api/boards/${boardId}/ai/context`, { type, value }, TIMEOUT.ai),
  people: (boardId: string, text: string) => call<{ people: KeyPerson[] }>('POST', `/api/boards/${boardId}/ai/people`, { text }, TIMEOUT.ai),
  contextKind: (boardId: string, value: string) =>
    call<{ kind: 'meeting' | 'text' }>('POST', `/api/boards/${boardId}/ai/context-kind`, { value }, TIMEOUT.short),

  suggestions: (boardId: string) => call<{ suggestions: Suggestion[] }>('GET', `/api/boards/${boardId}/suggestions`),
  askSuggestions: (boardId: string, prompt?: string) => call<{ suggestions: Suggestion[] }>('POST', `/api/boards/${boardId}/ai/suggestions`, { prompt }, TIMEOUT.ai),
  markUsed: (boardId: string, sid: string) => call<{ ok: true }>('POST', `/api/boards/${boardId}/suggestions/${sid}/used`, {}),
  explain: (boardId: string, sid: string) => call<{ why: string; basedOn: string[] }>('POST', `/api/boards/${boardId}/ai/suggestions/${sid}/explain`, {}, TIMEOUT.ai),

  opinion: (boardId: string, noteIds: string[], ask: OpinionAsk, question: string | undefined, onDelta: (t: string) => void) =>
    stream<{ opinionId: string; citations: Record<string, string>; ask: string }>(`/api/boards/${boardId}/ai/opinion`, { noteIds, ask, question }, onDelta),

  myExplorations: (boardId: string) =>
    call<{ explorations: { id: string; status: string; noteCount: number; messageCount: number; createdAt: number }[] }>('GET', `/api/boards/${boardId}/explorations`),
  openExploration: (boardId: string, noteIds: string[], messages: Exploration['messages'], fromOpinionId?: string, explorationId?: string, mode?: 'new' | 'continue') =>
    call<{ explorationId: string; noteIds: string[]; reservedCount: number }>('POST', '/api/explorations', { boardId, noteIds, messages, fromOpinionId, explorationId, mode }),
  exploration: (id: string) => call<Exploration>('GET', `/api/explorations/${id}`),
  renameSession: (id: string, name: string) => call<{ name: string | null; source: 'auto' | 'person' }>('PATCH', `/api/explorations/${id}`, { name }, TIMEOUT.ai),
  cardsSummary: (id: string) => call<{ summary: string }>('POST', `/api/explorations/${id}/cards-summary`, {}, TIMEOUT.ai),
  autoNameSession: (id: string) => call<{ name: string | null }>('POST', `/api/explorations/${id}/auto-name`, {}, TIMEOUT.ai),
  saveAgentMessages: (id: string, messages: Exploration['messages']) =>
    call<{ messages: Exploration['messages'] }>('POST', `/api/explorations/${id}/agent-messages`, messages),
  addPrivateContext: (id: string, body: { type: 'link' | 'text'; value: string; name?: string; sourceTextLength?: number } | { type: 'image'; imageId: string; title: string; summary: string }) =>
    call<{ chip: SnapshotChip; snapshot: Snapshot }>('POST', `/api/explorations/${id}/context`, body, TIMEOUT.ai),
  removePrivateContext: (id: string, chipId: string) =>
    call<{ chip: SnapshotChip; index: number; snapshot: Snapshot }>('DELETE', `/api/explorations/${id}/context/${encodeURIComponent(chipId)}`),
  restorePrivateContext: (id: string, chip: SnapshotChip, index: number) =>
    call<{ snapshot: Snapshot }>('POST', `/api/explorations/${id}/context/restore`, { chip, index }),
  sendMessage: (id: string, content: string, onDelta: (t: string) => void, options?: { ideas?: boolean; noteIds?: string[]; sectionIds?: string[] }, onEvent?: (event: string, payload: unknown) => void) =>
    stream<{ userMessage: Exploration['messages'][number]; reply: Exploration['messages'][number] } | { handoff: 'board' }>(`/api/explorations/${id}/messages`, { content, ...options }, onDelta, onEvent),
  makeReport: (id: string) => call<{ reportId: string; status: 'draft'; body: ReportBody; selectedNotes: Snapshot['notes']; createdAt: number }>('POST', `/api/explorations/${id}/report`, {}, TIMEOUT.report),
  approve: (reportId: string) =>
    call<{
      reportId: string;
      approvedAt: number;
      createdAt: number;
      editedAt: number | null;
      body: ReportBody;
      contributorName: string;
      contributorColor: string;
      explorationId: string;
      noteIds: string[];
      reservedNoteIds: string[];
    }>('POST', `/api/reports/${reportId}/approve`, {}),
  saveReport: (reportId: string, body: ReportBody) => call<{ body: ReportBody; editedAt: number }>('PUT', `/api/reports/${reportId}`, { body }),
  // ---- meeting addendum 10 ----
  addMeeting: (boardId: string, text: string, name?: string) =>
    call<{ sourceId: string; title: string; summary: string; kind: 'transcript' | 'summary'; coverage: Coverage; text: string }>('POST', `/api/boards/${boardId}/meetings`, { text, name }, TIMEOUT.ai),
  uploadImage: (id: string, file: Blob) => upload<{imageId:string; title:string; summary:string}>(`/api/boards/${id}/images`, file),
  imagePreview: async (id: string, signal: AbortSignal) => {
    const res = await fetch('/api/images/' + encodeURIComponent(id), {headers:headers(),signal});
    if (!res.ok) throw new ApiError('Image preview unavailable.',res.status);
    return URL.createObjectURL(await res.blob());
  },
  deleteImage: (id: string) => call('DELETE', `/api/images/${id}`),
  pdfText: (id: string, file: Blob) => upload<{text:string}>(`/api/boards/${id}/pdf`, file),
  researchDrafts: (id:string) => call<{sourceId:string;draftId:string;title:string}[]>('GET', `/api/boards/${id}/research-drafts`),
  researchSource: (id: string, chipIds: string[], chat?: { explorationId: string; userRequest: string }) =>
    call<{ sourceId: string; title: string }>('POST', `/api/boards/${id}/research-source`, { chipIds, ...chat }, TIMEOUT.ai),
  buildSession: (sourceId: string, onStage: (stage: MeetingStage) => void) =>
    stream<{ draftId: string; draft: MeetingDraftView; coverage: Coverage; review?: MeetingReview }>(
      `/api/meetings/${sourceId}/session`,
      {},
      () => {},
      (event, payload) => {
        if (event === 'stage') onStage((payload as { stage: MeetingStage }).stage);
      },
      TIMEOUT.session,
    ),
  meeting: (sourceId: string) =>
    call<{ status: 'ready'; kind: string; name: string | null; coverage: Coverage; builtNotes: number; latestDraft: { id: string; status: 'draft' | 'approved' | 'discarded'; noteCount: number } | null }>('GET', `/api/meetings/${sourceId}`),
  meetingDraft: (draftId: string) => call<{ draftId: string; sourceId: string; status: string; draft: MeetingDraftView; coverage: Coverage; review?: MeetingReview }>('GET', `/api/meeting-drafts/${draftId}`),
  saveMeetingReview: (draftId: string, review: MeetingReview) =>
    call<{ ok: true }>('PATCH', `/api/meeting-drafts/${draftId}/review`, review),
  approveMeetingDraft: (draftId: string, body: { noteCount: number; sectionCount: number; titleUsed: boolean; problemUsed: boolean }) =>
    call<{ ok: true }>('POST', `/api/meeting-drafts/${draftId}/approve`, body),
  draftChat: (draftId: string, body: { message: string; items: DraftItems; history: DraftChatTurn[] }) =>
    call<{ reply: string; changes: DraftChange[]; board: string }>('POST', `/api/meeting-drafts/${draftId}/chat`, body, TIMEOUT.ai),
  discardMeetingDraft: (draftId: string) => call<{ ok: true }>('POST', `/api/meeting-drafts/${draftId}/discard`, {}),
  passages: (sourceId: string, ids: string[]) => call<{ passages: Passage[] }>('GET', `/api/meetings/${sourceId}/passages?ids=${encodeURIComponent(ids.join(','))}`),
  deleteMeeting: (sourceId: string) => call<{ ok: true }>('DELETE', `/api/meetings/${sourceId}`),

  // ---- sharing a report or decision ----
  shareChat: (boardId: string, body: { kind: ShareKind; itemId: string; body: ShareBody; message: string; history: ShareChatTurn[] }) =>
    call<{ reply: string; body: ShareBody | null }>('POST', `/api/boards/${boardId}/shares/chat`, body, TIMEOUT.ai),
  share: (boardId: string, body: { kind: ShareKind; itemId: string; body: ShareBody }) =>
    call<{ share: SharedVersion }>('POST', `/api/boards/${boardId}/shares`, body),
  shares: (boardId: string, kind: ShareKind, itemId: string) =>
    call<{ shares: SharedVersion[] }>('GET', `/api/boards/${boardId}/shares?kind=${kind}&itemId=${encodeURIComponent(itemId)}`),
  sharedVersion: (shareId: string) =>
    call<{ share: Omit<SharedVersion, 'boardId' | 'itemId' | 'sharedBy'> }>('GET', `/api/shares/${encodeURIComponent(shareId)}`),

  closeExploration: (id: string) => call<{ ok: true; noteIds: string[] }>('POST', `/api/explorations/${id}/close`, {}),
};

export type { DraftReport };
