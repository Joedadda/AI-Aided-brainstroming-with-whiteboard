/*
  Key people on a board (user request, 7 Dec). Meeting next steps arrive as "Owner: task", with the
  owner picked out by the AI. A name that leads at least two notes is someone the meeting kept
  coming back to, so every mention of it on a note is shown as a person. Labels that look like
  names but are not people ("Question:", "Next steps:") are ignored.
*/

const NOT_PEOPLE = new Set([
  'action', 'actions', 'answer', 'context', 'decision', 'decisions', 'fact', 'facts', 'finding', 'goal', 'idea', 'ideas',
  'issue', 'next', 'note', 'notes', 'option', 'problem', 'question', 'questions', 'risk', 'risks', 'step', 'steps',
  'summary', 'task', 'tasks', 'todo', 'update', 'other', 'why', 'how', 'what', 'who', 'when', 'where', 'agreed',
]);

/** "Nameer Khan" from "Nameer Khan: Share the deck". One to three capitalised words, letters only. */
export function leadingName(text: string): string | null {
  const m = /^\s*([^:\n]{2,40}):\s+\S/.exec(text);
  if (!m) return null;
  const name = m[1].trim().replace(/\s+/g, ' ');
  const words = name.split(' ');
  if (words.length > 3) return null;
  for (const w of words) {
    if (!/^\p{Lu}[\p{L}'’.-]+$/u.test(w)) return null;
    if (NOT_PEOPLE.has(w.toLowerCase())) return null;
  }
  return name;
}

/** Names that lead at least `min` notes. */
export function keyPeople(texts: string[], min = 2): string[] {
  const counts = new Map<string, number>();
  for (const t of texts) {
    const n = leadingName(t);
    if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts].filter(([, c]) => c >= min).map(([n]) => n);
}

export type TextPart = { text: string; person?: false } | { text: string; person: true };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits note text into plain runs and whole-word mentions of the given people. */
export function splitMentions(text: string, people: string[]): TextPart[] {
  if (!people.length || !text) return [{ text }];
  const longestFirst = [...people].sort((a, b) => b.length - a.length).map(escape);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${longestFirst.join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const out: TextPart[] = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ text: text.slice(at, i) });
    out.push({ text: m[0], person: true });
    at = i + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out.length ? out : [{ text }];
}

/*
  Key people in shared material (user request, 7 Dec). The AI lists the people a meeting record,
  transcript or write-up names (it tells people from companies and products); this code counts how
  often each is mentioned, by full name or a short form, and keeps those mentioned often enough.
*/
export interface KeyPerson {
  name: string;
  /** Other ways the text refers to them, such as a first name. */
  aliases: string[];
  mentions: number;
}

/** Mentions needed for a name to count as important. */
export const KEY_PERSON_MENTIONS = 3;

const cleanName = (s: string) => s.trim().replace(/\s+/g, ' ');
/** A name we can match safely: capitalised words, letters only, up to four words. */
const usableName = (s: string) => {
  const words = s.split(' ');
  return words.length >= 1 && words.length <= 4 && words.every((w) => /^\p{Lu}[\p{L}'’.-]+$/u.test(w) && !NOT_PEOPLE.has(w.toLowerCase()));
};

const mentionRe = (forms: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(${[...forms].sort((a, b) => b.length - a.length).map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'gu');

export function rankPeople(text: string, candidates: { name: string; aliases?: string[] }[], min = KEY_PERSON_MENTIONS): KeyPerson[] {
  const out: KeyPerson[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const name = cleanName(c.name);
    if (!usableName(name) || seen.has(name)) continue;
    seen.add(name);
    const aliases = [...new Set((c.aliases ?? []).map(cleanName).filter((a) => a !== name && usableName(a)))];
    const mentions = [...text.matchAll(mentionRe([name, ...aliases]))].length;
    if (mentions >= min) out.push({ name, aliases, mentions });
  }
  return out.sort((a, b) => b.mentions - a.mentions).slice(0, 20);
}

/** Every form to look for on notes: the names and their short forms. */
export function peopleForms(people: { name: string; aliases: string[] }[]): string[] {
  return [...new Set(people.flatMap((p) => [p.name, ...p.aliases]))];
}
