import { AGENT_LIMITS } from '../shared/agent-schema.ts';
import { cardsInSession } from '../shared/session-cards.ts';
import type { Snapshot, SnapshotNote } from '../shared/types.ts';

export function shouldContinue(mode: 'new' | 'continue' | undefined, explorationId?: string) {
  return mode === 'continue' || (mode === undefined && explorationId !== undefined);
}

export function takeCards(previous: Snapshot | undefined, liveIds: ReadonlySet<string>, picked: SnapshotNote[]) {
  const notes = new Map((previous ? cardsInSession(previous, liveIds) : []).map((note) => [note.id, note]));
  for (const note of picked) notes.set(note.id, note);
  return [...notes.values()].slice(0, AGENT_LIMITS.scopeNotes);
}

type BoardChip = { id: string; type: 'link' | 'text' | 'meeting' | 'image'; title: string; summary: string; source: string; status: 'pending' | 'ready' | 'error' };

/**
  Fix list 1.1: the board's context as it is now. Shared chips are re-read from the live board on
  every turn (ready ones only); the person's private chips and the session's cards stay as they are.
  Chips still being read are named, so the reply can say so instead of leaving them out silently.
*/
export function withLiveChips(snapshot: Snapshot, boardChips: readonly BoardChip[]): Snapshot {
  const ready = boardChips.filter((c) => c.status === 'ready')
    .map(({ id, type, title, summary, source }) => ({ id, type, title, summary, source }));
  const pending = boardChips.filter((c) => c.status === 'pending').map((c) => (c.type === 'link' ? 'a link' : c.type === 'meeting' ? 'a meeting' : c.type === 'image' ? 'an image' : 'some text'));
  return { ...snapshot, chips: [...ready, ...snapshot.chips.filter((c) => c.private)], pendingChips: pending.length ? pending : undefined };
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/**
  Fix list 2.3: one honest line about what a reply was given. Counted from the same snapshot the
  prompt is built from, so it cannot disagree with it.
*/
export function scopeLine(snapshot: Snapshot, opts: { wholeBoard?: boolean; images?: { sent: number; total: number } } = {}) {
  const parts: string[] = [];
  if (snapshot.reports?.length) parts.push(plural(snapshot.reports.length, 'report'));
  else {
    const focused = snapshot.focusedNotes ?? [];
    const focusedIds = new Set(focused.map((n) => n.id));
    const session = cardsInSession(snapshot).filter((n) => !focusedIds.has(n.id));
    const sections = snapshot.focusedSectionTitles ?? [];
    if (sections.length) parts.push(`${plural(sections.length, 'selected section')} (${sections.map((title) => `“${title}”`).join(', ')})`);
    if (opts.wholeBoard) parts.push(`the whole board (${plural(focused.length, 'card')})`);
    else if (focused.length) parts.push(plural(focused.length, 'selected card'));
    if (session.length) parts.push(`${plural(session.length, 'card')} from this session`);
  }
  const context = snapshot.chips.length;
  if (context) parts.push(plural(context, 'context item'));
  let line = parts.length
    ? `Using ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.`
    : 'Using the Problem only. No cards or context items.';
  if (!opts.wholeBoard && !snapshot.reports?.length) line += ' Other cards on the board are not included.';
  if (opts.images && opts.images.total > opts.images.sent) line += ` Looking at ${opts.images.sent} of ${opts.images.total} images.`;
  const pending = snapshot.pendingChips ?? [];
  if (pending.length) line += ` Still being read: ${pending.join(', ')}.`;
  return line;
}
