import { create } from 'zustand';
import type { Coverage, MeetingDraftView, MeetingReview } from '../shared/meeting-schema.ts';
import type { BoardMeta, BoardReport, Card, ContextChip, Decision, Peer, PrivateSession, Section } from '../shared/types.ts';

/** A session being built from a meeting, kept by source id so it survives the panel closing. */
export type MeetingBuild =
  | { status: 'building'; stage: 'reading' | 'drafting' | 'checking' }
  | { status: 'ready'; draftId: string; draft: MeetingDraftView; coverage: Coverage; review?: MeetingReview }
  | { status: 'error'; error: string };

export type ChatBoardDraft = {
  chipIds: string[];
  userRequest: string;
  sourceId?: string;
  pending: boolean;
  error?: string;
};

export type ConnStatus = 'connecting' | 'connected' | 'reconnecting' | 'refused';

/** A private AI answer about selected notes (SN). Lives only in this browser. */
export interface OpinionState {
  noteIds: string[];
  ask: string;
  text: string;
  status: 'streaming' | 'done' | 'error';
  error?: string;
  opinionId?: string;
  citations: Record<string, string>;
}

interface State {
  // ---- Mirror of the shared document (read-only here; write through lib/board.ts) ----
  boardId: string | null;
  synced: boolean;
  status: ConnStatus;
  meta: BoardMeta;
  problem: string;
  problemPosition: { x: number; y: number } | null;
  /** Where Reports and Decisions sit on the canvas, once saved. */
  sidePosition: { x: number; y: number } | null;
  cards: Card[];
  sections: Section[];
  chips: ContextChip[];
  reports: BoardReport[];
  /** Locked decisions: in force first (newest first), then reopened. */
  decisions: Decision[];
  peers: Peer[];
  canUndo: boolean;
  canRedo: boolean;

  // ---- Local UI state ----
  selected: string[];
  editingId?: string;
  /** A note's editor opened on selection and has yet to receive a text interaction. */
  editingFromClick: boolean;
  /** Notes to outline while hovering a citation in an AI answer. */
  highlight: string[];
  /** Notes to select and frame when the board next renders (from a report's "Notes used"). */
  reveal?: string[];
  /** Notes and sections the Agent just changed: they flash for a moment once the board frames them. */
  flash?: string[];
  justLanded?: string;
  /** "Deleted 2 notes. Undo" toast. */
  deletedLabel?: string;
  /** "AI named this board" toast: the title it chose. Shown to everyone on the board. */
  titleToast?: string;
  /** "Locked: ..." toast after this person locks a decision. `notice` replaces the text when the lock was moved to the whole problem. */
  lockToast?: { id: string; text: string; notice?: string };
  sessions: PrivateSession[];
  sessionScope?: string;
  opinion: OpinionState | null;
  /** Which left sidebar panel is showing (Board, Context, AI ideas, Answer). */
  dock: 'board' | 'context' | 'ideas' | 'answer' | 'reports';
  /** The sidebar panel is open beside the icon rail; closed leaves the rail only. */
  dockOpen: boolean;
  /** A starter card's choice for the Context box's kind label, read once by the box. */
  /** Meeting addendum: builds by source id, the open review sheet, and the "draft is ready" toast. */
  meetingBuilds: Record<string, MeetingBuild>;
  chatBoardDrafts: Record<string, ChatBoardDraft>;
  meetingSheet?: { sourceId: string; chipId: string; trigger?: HTMLElement };
  meetingToast?: { sourceId: string; chipId: string };
  /** "Added 13 notes in 6 sections from the meeting. Undo" after placing a session. `title` is the board title it set, if any. */
  placedToast?: { research?: boolean; key: number; notes: number; sections: number; decisions: number; title: string | null };
  /** Bumped after a session lands, so owner chips re-read "Session built, N notes". */
  meetingTick: number;
  boardDraftRequested: boolean;

  set: (patch: Partial<State>) => void;
}

export const emptyMeta: BoardMeta = { title: '', titleSource: null, titleProposedBy: null, kind: 'blank', decision: null };

export const initialBoardState = {
  boardId: null,
  synced: false,
  status: 'connecting' as ConnStatus,
  meta: emptyMeta,
  problem: '',
  problemPosition: null,
  sidePosition: null,
  cards: [] as Card[],
  sections: [] as Section[],
  chips: [] as ContextChip[],
  reports: [] as BoardReport[],
  decisions: [] as Decision[],
  peers: [] as Peer[],
  canUndo: false,
  canRedo: false,
  selected: [] as string[],
  editingId: undefined,
  editingFromClick: false,
  highlight: [] as string[],
  reveal: undefined,
  flash: undefined,
  justLanded: undefined,
  deletedLabel: undefined,
  titleToast: undefined,
  lockToast: undefined,
  sessions: [] as PrivateSession[],
  opinion: null,
  dock: 'board' as State['dock'],
  dockOpen: true,
  meetingBuilds: {} as Record<string, MeetingBuild>,
  chatBoardDrafts: {} as Record<string, ChatBoardDraft>,
  meetingSheet: undefined,
  meetingToast: undefined,
  placedToast: undefined,
  meetingTick: 0,
  boardDraftRequested: false,
};

export const useStore = create<State>()((set) => ({
  ...initialBoardState,
  set: (patch) => set(patch),
}));
