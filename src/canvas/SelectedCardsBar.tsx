import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useId, useMemo, useState } from 'react';
import type { Snapshot } from '../../shared/types.ts';

/**
 * Sticky strip at the top of the private chat: how many cards this conversation was given.
 * Opens in place to show them, so the person never has to go back to the board to check.
 */
export function SelectedCardsBar({ snapshot }: { snapshot: Snapshot }) {
  const [open, setOpen] = useState(false);
  const listId = useId();

  const cards = useMemo(() => {
    const ids = snapshot.reservedNoteIds;
    if (!ids) return null;
    const known = new Map([...snapshot.notes, ...(snapshot.focusedNotes ?? [])].map((n) => [n.id, n]));
    return ids.map((id) => known.get(id)).filter((n): n is NonNullable<typeof n> => Boolean(n));
  }, [snapshot]);

  if (!cards) {
    return (
      <p className="border-b border-line px-4 py-2 text-[13px] text-ink-3" data-testid="selected-cards-bar">
        Working on the whole board
      </p>
    );
  }
  const label = cards.length === 0 ? 'No cards selected' : `You've selected ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`;

  return (
    <div className="shrink-0 border-b border-line bg-surface" data-testid="selected-cards-bar">
      <div className="mx-auto max-w-[720px] px-4">
        <button
          type="button"
          onClick={() => cards.length > 0 && setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={listId}
          disabled={cards.length === 0}
          className="flex min-h-9 w-full items-center gap-1.5 rounded-sm text-[13px] font-semibold text-ink hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:font-normal disabled:text-ink-3"
        >
          {label}
          {cards.length > 0 && (
            <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={16} strokeWidth={1.75} className={`shrink-0 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
          )}
        </button>
        <ul id={listId} hidden={!open} className="mb-2 flex max-h-56 flex-col gap-2 overflow-y-auto pb-1">
          {open && cards.map((c) => (
            <li key={c.id} className="text-[13px] leading-snug text-ink">
              <p className="[overflow-wrap:anywhere]">{c.text}</p>
              <p className="text-[12px] text-ink-3">{c.author}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
