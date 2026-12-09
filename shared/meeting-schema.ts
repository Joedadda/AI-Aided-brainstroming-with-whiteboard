import { z } from 'zod';
import { DRAFT_CHAT_LIMITS, DraftChatTurnSchema } from './draft-chat.ts';

// Meeting addendum, section 7: what the meetingSession task returns. The model gives text and
// segment ids only; layout and placement are code (shared/session-layout.ts).

export const NoteKind = z.enum(['idea', 'question', 'decision']);
export type NoteKind = z.infer<typeof NoteKind>;

export const MeetingDraftSchema = z.object({
  title: z.string().min(1).max(60).describe('Board title, at most 60 characters, names the topic, not a conclusion'),
  problem: z.string().max(300).describe('The explicit or inferred question that best frames the meeting'),
  sections: z
    .array(
      z.object({
        title: z.string().min(1).max(40).describe('Topic label, at most 5 words'),
        notes: z
          .array(
            z.object({
              text: z.string().min(1).max(120).describe('One short line, about 12 words, as a person would write it on a sticky note'),
              kind: NoteKind,
              sourceIds: z.array(z.string()).min(1).max(3).describe('Ids of the meeting segments this note comes from, such as S4'),
            }),
          )
          .min(1)
          .max(20),
      }),
    )
    .min(1)
    .max(12),
});

/**
 * Locked decisions PRD 9A: decisions the meeting reached, kept apart from the notes. They start
 * locked in the review sheet. `sectionIndex` points into `sections` (resolved by the server from
 * the model's sectionRef). `conflictsWith` is a real decision id in force, or null (PRD 8.3).
 */
export interface DraftDecision {
  text: string;
  reasons: string;
  sourceIds: string[];
  sectionIndex: number | null;
  conflictsWith: string | null;
  conflictLine: string;
}

/** An action item from the meeting: who does what. Never capped away (design review, 5 Dec). */
export interface DraftStep {
  owner: string;
  text: string;
  sourceIds: string[];
  /** The work area, such as "Website" (6 Dec). Steps that share one land in their own section. Missing on older drafts. */
  theme?: string;
}

/** A topic the meeting covered that is not in the sections. Offered in the sheet, not added unless chosen. */
export interface DraftTopic {
  title: string;
  notes: { text: string; kind: NoteKind; sourceIds: string[] }[];
}

/** A checked draft. `decisions` and the conflict fields are missing on drafts saved before 26 Nov; `nextSteps` and `moreTopics` before 5 Dec. */
export type MeetingDraft = Omit<z.infer<typeof MeetingDraftSchema>, 'sections'> & {
  sections: { title: string; notes: { text: string; kind: NoteKind; sourceIds: string[]; conflictsWith?: string | null; conflictLine?: string }[] }[];
  decisions?: DraftDecision[];
  nextSteps?: DraftStep[];
  moreTopics?: DraftTopic[];
};

export interface Passage {
  id: string;
  speaker?: string;
  sourceTitle?: string;
  text: string;
}

export interface ShortenedSource {
  title: string;
  usedCharacters: number;
  totalCharacters?: number;
}

export interface Coverage {
  truncated: boolean;
  covered: number;
  total: number;
  shortenedSources?: ShortenedSource[];
}

/** A draft as the owner sees it in the review sheet: each note carries its source passages. */
export interface MeetingDraftView {
  title: string;
  problem: string;
  sections: { title: string; notes: { text: string; kind: NoteKind; sourceIds: string[]; passages: Passage[]; conflictsWith?: string | null; conflictLine?: string }[] }[];
  decisions?: (DraftDecision & { passages: Passage[] })[];
  nextSteps?: (DraftStep & { passages: Passage[] })[];
  moreTopics?: { title: string; notes: { text: string; kind: NoteKind; sourceIds: string[]; passages: Passage[] }[] }[];
}

const reviewSections = z.array(z.object({
  title: z.string().max(40),
  notes: z.array(z.object({
    text: z.string().max(260),
    kind: NoteKind,
    sourceIds: z.array(z.string()).max(5),
    conflictsWith: z.string().nullable().optional(),
    on: z.boolean(),
  })),
})).max(200);

export const MeetingReviewSchema = z.object({
  problem: z.string().max(300),
  useProblem: z.boolean(),
  sections: reviewSections,
  steps: reviewSections,
  extraAdded: z.boolean(),
  decisions: z.array(z.object({
    text: z.string().max(300),
    reasons: z.string().max(500),
    sourceIds: z.array(z.string()).max(5),
    sectionIndex: z.number().int().nonnegative().nullable(),
    conflictsWith: z.string().nullable(),
    on: z.boolean(),
    lockSection: z.boolean(),
  })).max(10),
  /** Draft chat (10 Dec): the conversation with the Agent about this draft, saved with the edits. */
  chat: z.array(DraftChatTurnSchema).max(DRAFT_CHAT_LIMITS.saved).optional(),
});
export type MeetingReview = z.infer<typeof MeetingReviewSchema>;

/** What the person approved in the review sheet, for placement. */
export interface ApprovedSession {
  title: string;
  problem: string | null;
  sections: { title: string; notes: { text: string; kind: NoteKind; sourceIds: string[] }[] }[];
  /** Ticked decisions that start locked. `sectionIndex` points into `sections` above; null locks for the whole problem. */
  decisions?: { text: string; reasons: string; sectionIndex: number | null }[];
}

/**
 * What the server parses the model's answer with. Lengths and counts are clamped afterwards
 * (server/meeting/draft.ts), so a 62-character title does not throw away a whole draft.
 */
export const MeetingDraftLoose = z.object({
  title: z.string(),
  problem: z.string(),
  sections: z
    .array(
      z.object({
        title: z.string(),
        notes: z.array(
          z.object({
            text: z.string().describe('One short line, about 12 words, as a person would jot it on a sticky note'),
            kind: NoteKind,
            sourceIds: z.array(z.string()),
            conflictsWith: z.string().nullable().optional().describe('Id of a locked decision (D1, D2) this note goes against, or null'),
            conflictLine: z.string().optional().describe('One short line saying how it goes against that decision, or empty'),
          }),
        ),
      }),
    )
    .min(1),
  decisions: z
    .array(
      z.object({
        text: z.string().describe('What the group agreed, one or two sentences, at most 300 characters'),
        reasons: z.string().optional().describe('What the meeting said in favour, at most 500 characters, or empty'),
        sourceIds: z.array(z.string()).describe('Ids of the segments where it was proposed and agreed'),
        sectionRef: z.string().nullable().optional().describe('Title of the draft section this decision belongs to, or null'),
        conflictsWith: z.string().nullable().optional().describe('Id of a locked decision (D1, D2) this goes against, or null'),
        conflictLine: z.string().optional(),
      }),
    )
    .optional()
    .describe('Decisions the meeting clearly agreed. At most 10. Empty when nothing was agreed'),
  nextSteps: z
    .array(
      z.object({
        owner: z.string().describe('Who does it, as named in the meeting, or empty'),
        text: z.string().describe('What they will do, and by when if said, at most 200 characters'),
        sourceIds: z.array(z.string()),
        theme: z.string().optional().describe('The work area this step belongs to, 1 to 3 words, such as "Website" or "Events". Steps in the same area use exactly the same theme'),
      }),
    )
    .optional()
    .describe('Every action item from the meeting, one per owner and task. All of them, none left out'),
  moreTopics: z
    .array(
      z.object({
        title: z.string().describe('Topic label, at most 5 words'),
        notes: z.array(z.object({ text: z.string(), kind: NoteKind, sourceIds: z.array(z.string()) })),
      }),
    )
    .optional()
    .describe('Passing remarks that fit no section. Empty when every point is in a section'),
});
export type MeetingDraftLooseT = z.infer<typeof MeetingDraftLoose>;

/** Normalise the suggested Problem, including in older saved meeting drafts. */
export function meetingProblem(draft: { problem: string; title: string; sections: { title: string }[] }) {
  const question = draft.problem.trim().replace(/(?:,\s*|\s+)and what (?:still )?needs to be clarified\b[^?]*\??$/i, '?');
  if (question) return question.slice(0, 300);
  const topic = draft.sections.map(({ title }) => title.trim()).find(Boolean) || draft.title.trim() || 'the meeting topic';
  return `What should we do about ${topic}?`;
}
