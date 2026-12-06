import type { Snapshot } from './types.ts';

/** The saved cards in session order. Turn-by-turn selections are separate. */
export function cardsInSession(snapshot: Snapshot, liveIds?: ReadonlySet<string>) {
  const notes = new Map(snapshot.notes.map((note) => [note.id, note]));
  const ids = new Set(snapshot.reservedNoteIds ?? notes.keys());
  return [...ids].flatMap((id) => {
    const note = notes.get(id);
    return note && (!liveIds || liveIds.has(id)) ? [note] : [];
  });
}

/** A turn can add focus without changing which cards belong to the session. */
export function cardsForTurn(snapshot: Snapshot) {
  const cards = cardsInSession(snapshot);
  const focused = snapshot.focusedNotes ?? [];
  const ids = new Set(focused.map(({ id }) => id));
  return [...focused, ...cards.filter(({ id }) => !ids.has(id))];
}
