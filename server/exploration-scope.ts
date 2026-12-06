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
