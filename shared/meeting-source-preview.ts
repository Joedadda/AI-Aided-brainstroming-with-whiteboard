import type { Passage } from './meeting-schema.ts';

const MAX_WORDS = 40;
const MAX_CHARS = 280;
const SENTENCES = new Intl.Segmenter(undefined, { granularity: 'sentence' });
const COMMON_WORDS = new Set('a an and are as at be been but by for from had has have in is it of on or that the their them this to was were will with would'.split(' '));
// Some meeting summaries put the speaker after each action, even without sentence punctuation.
const SPEAKER_SUFFIX = /(\((?:Speaker \d+|\p{Lu}[\p{L}.'’-]+(?: \p{Lu}[\p{L}.'’-]+){1,3})\))(?=\s+\p{Lu})/gu;

function terms(text: string) {
  return (text.normalize('NFKC').toLowerCase().replace(/(?<=\d),(?=\d{3}\b)/g, '').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((word) => (word.length > 1 || /^\p{N}$/u.test(word)) && !COMMON_WORDS.has(word));
}

function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function matchScore(matches: Iterable<string>) {
  let score = 0;
  for (const term of matches) score += /^\p{N}+$/u.test(term) ? 2 : 1;
  return score;
}

/** Keep a contiguous quote near the strongest match if the source sentence is too long. */
function shorten(text: string, noteTerms: Set<string>, wordLimit: number, charLimit: number) {
  const words = text.split(/\s+/);
  if (words.length <= wordLimit && text.length <= charLimit) return text;
  let best = '';
  let bestScore = -1;
  for (let start = 0; start < words.length; start++) {
    if (words[start].length > charLimit - 2) continue;
    const excerpt: string[] = [];
    let length = 0;
    for (const word of words.slice(start, start + wordLimit)) {
      if (length + word.length + Number(length > 0) > charLimit - 2) break;
      length += word.length + Number(length > 0);
      excerpt.push(word);
    }
    const end = start + excerpt.length;
    const quote = excerpt.join(' ');
    const score = matchScore(new Set(terms(quote).filter((term) => noteTerms.has(term))));
    if (score > bestScore) {
      bestScore = score;
      best = `${start ? '…' : ''}${quote}${end < words.length ? '…' : ''}`;
    }
  }
  return best || `${text.slice(0, charLimit - 1)}…`;
}

/** Return one or two verbatim excerpts from only the passages linked to the note. */
export function meetingSourcePreview(note: string, passages: Passage[]): Passage[] {
  const noteTerms = new Set(terms(note));
  const candidates = passages.flatMap((passage) =>
    passage.text.replace(SPEAKER_SUFFIX, '$1\n').split(/\n|(?<=;)\s+|\s+[•▪◦]\s+/u).flatMap((line) =>
      Array.from(SENTENCES.segment(line), ({ segment }) => segment.trim()).filter(Boolean).map((text) => {
        const matches = new Set(terms(text).filter((term) => noteTerms.has(term)));
        return { passage, text, matches, score: matchScore(matches) };
      }),
    ),
  );
  candidates.sort((a, b) => b.score - a.score || (a.score ? a.text.length - b.text.length : 0));
  const first = candidates[0];
  if (!first) return [];

  const speaker = first.passage.speaker ?? '';
  const excerpt = shorten(first.text, noteTerms, MAX_WORDS - wordCount(speaker), MAX_CHARS - speaker.length);
  const preview = [{ ...first.passage, text: excerpt }];
  const shown = new Set(terms(excerpt));
  const second = candidates.slice(1).find((candidate) => {
    const label = candidate.passage.speaker ?? '';
    const newMatches = [...candidate.matches].filter((term) => !shown.has(term));
    return first.score > 0 && newMatches.length >= 2
      && wordCount(excerpt) + wordCount(speaker) + wordCount(label) + wordCount(candidate.text) <= MAX_WORDS
      && excerpt.length + speaker.length + label.length + candidate.text.length <= MAX_CHARS;
  });
  if (second) preview.push({ ...second.passage, text: second.text });
  return preview;
}
