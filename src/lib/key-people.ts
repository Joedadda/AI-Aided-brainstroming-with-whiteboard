import { useEffect } from 'react';
import { keyPeople, peopleForms } from '../../shared/key-people.ts';
import type { Card, ContextChip } from '../../shared/types.ts';
import { useStore } from '../store.ts';
import { api } from './api.ts';
import { board } from './board.ts';
import { useProfile } from './profile.ts';

/*
  Key people on notes (user request, 7 Dec). A name counts when the shared material (meeting notes,
  transcripts, write-ups, links) mentions it often enough, or when it leads two or more notes
  ("Nameer Khan: ..."). Every mention of it on a note is then shown as a person.
*/

const asked = new Set<string>();

/** Ask the AI which people a chip's text names, and store the ones mentioned often enough. */
export async function readChipPeople(boardId: string, chipId: string, text: string) {
  if (!text.trim() || asked.has(chipId)) return;
  asked.add(chipId);
  try {
    const { people } = await api.people(boardId, text);
    board.updateChip(chipId, { people });
  } catch {
    asked.delete(chipId); // try again next time the board opens
  }
}

/** The text a chip's people are read from. Links keep only their summary on the board. */
const chipText = (c: ContextChip) => (c.type === 'meeting' ? c.fullText : c.type === 'text' ? c.source : c.summary) ?? '';

/**
 * Context added before this existed has no people yet. The person who added it reads it once,
 * so several people on the board do not all ask.
 */
export function usePeopleBackfill(boardId: string | undefined) {
  const chips = useStore((s) => s.chips);
  const me = useProfile((s) => s.profile?.userId);
  useEffect(() => {
    if (!boardId || !me) return;
    for (const c of chips) {
      if (c.status === 'ready' && c.people === undefined && c.addedBy === me) void readChipPeople(boardId, c.id, chipText(c));
    }
  }, [boardId, me, chips]);
}

let memo: { cards: Card[]; chips: ContextChip[]; forms: string[] } = { cards: [], chips: [], forms: [] };

/** Every name form to mark on notes, worked out once per change to the notes or context. */
export function useKeyPeopleForms() {
  return useStore((s) => {
    if (s.cards !== memo.cards || s.chips !== memo.chips) {
      const fromContext = peopleForms(s.chips.flatMap((c) => c.people ?? []));
      const fromNotes = keyPeople(s.cards.map((c) => c.text));
      memo = { cards: s.cards, chips: s.chips, forms: [...new Set([...fromContext, ...fromNotes])] };
    }
    return memo.forms;
  });
}
