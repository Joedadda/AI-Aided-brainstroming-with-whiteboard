/*
  What kind of context a person is adding (user, 6 Dec): one Context box takes links, plain text
  and meetings, and a label above it says which kind the app thinks it is. Rules settle the clear
  cases at once with no AI call; long text they cannot settle is asked of the AI (contextKind task).
*/

export type ContextKind = 'link' | 'text' | 'meeting';

/** Text shorter than this is never sent for an AI check: too little to tell, and it saves calls. */
export const KIND_CHECK_MIN = 200;
/** Only the start of the text is sent for the check. */
export const KIND_CHECK_CHARS = 3000;

export interface KindGuess {
  kind: ContextKind;
  /** false: the rules could not tell, so an AI check is worth making. */
  sure: boolean;
}

const URL_ONLY = /^https?:\/\/\S+$/i;
const VTT = /^﻿?WEBVTT\b/;
const CUE_TIME = /\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}/;
const VOICE_TAG = /<v\s+[^>]+>/i;
// "Asha: ...", "[00:01:12] Ravi Kumar: ...", "Ravi (PM): ..." at the start of a line or after a sentence.
const SPEAKER = /(?:^|\n|[.!?]\s+)\s*(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*)?([A-Z][\p{L}'-]{1,20}(?:\s[A-Z][\p{L}'-]{1,20})?)(?:\s\([^)]{1,20}\))?:\s+\S/gu;
// Words that name a meeting record. Two or more, in long text, settle it.
const MEETING_WORDS = /\b(meeting|minutes|agenda|attendees|action items?|next steps|standup|stand-up|retro(?:spective)?|sync|call notes|transcript)\b/gi;
// Labels that start a line but are not people.
const NOT_SPEAKERS = new Set(['Note', 'Notes', 'Summary', 'Title', 'Date', 'Time', 'Agenda', 'Attendees', 'Action', 'Actions', 'Decision', 'Decisions', 'Question', 'Questions', 'Next', 'Source', 'Link', 'Example', 'Answer', 'Problem', 'Goal', 'Goals', 'Update', 'Http', 'Https']);

/** Distinct speaker names and how many lines they open. */
function speakers(text: string) {
  const names = new Map<string, number>();
  for (const m of text.matchAll(SPEAKER)) {
    const name = m[1];
    if (NOT_SPEAKERS.has(name.split(' ')[0])) continue;
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  const turns = [...names.values()].reduce((a, b) => a + b, 0);
  return { people: names.size, turns };
}

/** The rules. Fast, no network, used on every change of the box. */
export function guessKind(raw: string): KindGuess {
  const text = raw.trim();
  if (!text) return { kind: 'text', sure: true };
  if (URL_ONLY.test(text)) return { kind: 'link', sure: true };
  if (VTT.test(text) || CUE_TIME.test(text) || VOICE_TAG.test(text)) return { kind: 'meeting', sure: true };
  const { people, turns } = speakers(text);
  if (people >= 2 && turns >= 3) return { kind: 'meeting', sure: true };
  if (text.length < KIND_CHECK_MIN) return { kind: 'text', sure: true };
  const words = new Set((text.match(MEETING_WORDS) ?? []).map((w) => w.toLowerCase()));
  if (words.size >= 2) return { kind: 'meeting', sure: true };
  return { kind: 'text', sure: false };
}

export const KIND_LABEL: Record<ContextKind, string> = { link: 'Link', text: 'Text', meeting: 'Meeting' };
