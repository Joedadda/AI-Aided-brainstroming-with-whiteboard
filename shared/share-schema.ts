import { z } from 'zod';
import type { Decision } from './decision-schema.ts';
import type { ReportBody } from './report-schema.ts';

/*
  Sharing a report or a decision (user, 10 Dec). Share opens a fresh chat with the AI, given the whole
  report or decision, where the person asks it to leave things out or say them differently. Share then
  saves that version with its own link, which shows only this version, not the board. Every shared
  version stays listed on the report or decision page.

  One plain shape for both: a title, a short summary and titled lists. It is easy for the model to edit
  and easy to read on the shared page.
*/

export const SHARE_LIMITS = { title: 140, summary: 1200, heading: 60, item: 600, items: 30, sections: 12, message: 1000, history: 12 } as const;

export type ShareKind = 'report' | 'decision';

export const ShareSectionSchema = z.object({
  heading: z.string().trim().min(1).max(SHARE_LIMITS.heading),
  items: z.array(z.string().trim().min(1).max(SHARE_LIMITS.item)).max(SHARE_LIMITS.items),
});
export const ShareBodySchema = z.object({
  title: z.string().trim().min(1).max(SHARE_LIMITS.title),
  summary: z.string().trim().max(SHARE_LIMITS.summary).default(''),
  sections: z.array(ShareSectionSchema).max(SHARE_LIMITS.sections),
});
export type ShareSection = z.infer<typeof ShareSectionSchema>;
export type ShareBody = z.infer<typeof ShareBodySchema>;

/** A version someone shared. The chat that shaped it is not kept. */
export interface SharedVersion {
  id: string;
  boardId: string;
  kind: ShareKind;
  itemId: string;
  /** 1 for the first version shared from this report or decision. */
  version: number;
  body: ShareBody;
  sharedBy: string;
  sharedByName: string;
  sharedByColor: string;
  createdAt: number;
}

export interface ShareChatTurn {
  role: 'user' | 'assistant';
  text: string;
  /** What changed in the version this turn, shown under the reply. */
  applied?: string;
}
export const ShareChatTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().max(4000),
  applied: z.string().max(400).optional(),
});

/** What the model answers: a reply and, when it changed something, the whole new version. */
export const ShareChatAnswer = z.object({
  reply: z.string(),
  body: z
    .object({
      title: z.string().default(''),
      summary: z.string().default(''),
      sections: z.array(z.object({ heading: z.string().default(''), items: z.array(z.string()).default([]) })).default([]),
    })
    .nullable()
    .default(null),
});
export type ShareChatAnswer = z.infer<typeof ShareChatAnswer>;

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Tidies what the model sent back into a valid body, or null when nothing usable is left. */
export function tidyBody(b: NonNullable<ShareChatAnswer['body']>, fallbackTitle: string): ShareBody {
  return {
    title: clean(b.title, SHARE_LIMITS.title) || clean(fallbackTitle, SHARE_LIMITS.title),
    summary: clean(b.summary, SHARE_LIMITS.summary),
    sections: b.sections
      .map((s) => ({
        heading: clean(s.heading, SHARE_LIMITS.heading),
        items: s.items.map((i) => clean(i, SHARE_LIMITS.item)).filter(Boolean).slice(0, SHARE_LIMITS.items),
      }))
      .filter((s) => s.heading && s.items.length)
      .slice(0, SHARE_LIMITS.sections),
  };
}

const withReason = (text: string, reason: string) => (reason.trim() ? `${text.trim()} Why: ${reason.trim()}` : text.trim());

/** A report as a shareable version: every part of it, in the report's own order. */
export function reportToShare(r: ReportBody): ShareBody {
  const sections: ShareSection[] = [
    { heading: 'Decision', items: r.decision ? [r.decision] : [] },
    { heading: 'Findings', items: r.findings.map((f) => withReason(f.text, f.reason)) },
    { heading: 'Evidence', items: r.evidence.map((e) => (e.source ? `${e.text.trim()} (Source: ${e.source.trim()})` : e.text.trim())) },
    { heading: 'Objections', items: r.objections.map((o) => withReason(o.text, o.reason)) },
    { heading: 'Rejected directions', items: r.rejected_directions.map((o) => withReason(o.text, o.reason)) },
    { heading: 'Open questions', items: r.open_questions.map((q) => q.text.trim()) },
  ];
  return tidyBody({ title: r.title, summary: r.summary, sections }, 'Report');
}

/** A decision as a shareable version: the decision, its reasons, the written-up parts and the reports behind it. */
export function decisionToShare(d: Decision, reportTitles: string[]): ShareBody {
  const r = d.rich;
  const sections: ShareSection[] = [
    { heading: 'Because', items: r?.because ?? [] },
    { heading: 'Set aside', items: r?.setAside ?? [] },
    { heading: 'Effort', items: r?.effort ? [r.effort] : [] },
    { heading: 'Follow-ups', items: r?.followUps ?? [] },
    { heading: 'What we do not know', items: r?.unknowns ? [r.unknowns] : [] },
    { heading: 'Reports behind this', items: reportTitles },
  ];
  return tidyBody({ title: d.text, summary: d.reasons, sections }, 'Decision');
}

/** The version as plain lines, for the model and for the mock. */
export function shareOutline(b: ShareBody) {
  const lines = [`Title: ${b.title}`, `Summary: ${b.summary || '(none)'}`];
  for (const s of b.sections) {
    lines.push(`Section: ${s.heading}`);
    for (const i of s.items) lines.push(`- ${i}`);
  }
  return lines.join('\n');
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The plain line under a reply that changed the version, or '' when nothing changed. */
export function changedLine(before: ShareBody, after: ShareBody) {
  const parts: string[] = [];
  if (before.title !== after.title) parts.push('reworded the title');
  if (before.summary !== after.summary) parts.push(after.summary ? 'reworded the summary' : 'removed the summary');
  const heads = (b: ShareBody) => new Map(b.sections.map((s) => [s.heading.toLowerCase(), s]));
  const was = heads(before);
  const now = heads(after);
  const gone = before.sections.filter((s) => !now.has(s.heading.toLowerCase())).map((s) => `“${s.heading}”`);
  const added = after.sections.filter((s) => !was.has(s.heading.toLowerCase())).map((s) => `“${s.heading}”`);
  let removed = 0;
  let addedItems = 0;
  let reworded = 0;
  for (const s of after.sections) {
    const old = was.get(s.heading.toLowerCase());
    if (!old) continue;
    const kept = s.items.filter((i) => old.items.includes(i)).length;
    const changed = s.items.length - kept;
    const lost = old.items.length - kept;
    reworded += Math.min(changed, lost);
    removed += Math.max(0, lost - changed);
    addedItems += Math.max(0, changed - lost);
  }
  if (gone.length) parts.push(`removed ${gone.join(', ')}`);
  if (added.length) parts.push(`added ${added.join(', ')}`);
  if (removed) parts.push(`removed ${count(removed, 'point', 'points')}`);
  if (reworded) parts.push(`reworded ${count(reworded, 'point', 'points')}`);
  if (addedItems) parts.push(`added ${count(addedItems, 'point', 'points')}`);
  if (!parts.length) {
    const moved = before.sections.map((s) => s.heading).join('|') !== after.sections.map((s) => s.heading).join('|');
    return moved ? 'Changed the order of the sections.' : '';
  }
  const text = parts.join(', ');
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

export const sameBody = (a: ShareBody, b: ShareBody) => JSON.stringify(a) === JSON.stringify(b);
