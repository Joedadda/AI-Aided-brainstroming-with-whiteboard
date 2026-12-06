import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useId, useState } from 'react';
import type { SnapshotNote } from '../../shared/types.ts';

/**
 * Sticky strip at the top of the private chat: how many cards this conversation was given.
 * Opens in place to show them, so the person never has to go back to the board to check.
 */
export function SelectedCardsBar({ cards }: { cards: SnapshotNote[] | null }) {
  const [open, setOpen] = useState(false);
  const listId = useId();

  if (!cards) {
    return (
      <p className="border-b border-line px-4 py-2 text-[13px] text-ink-3" data-testid="selected-cards-bar">
        Working on the whole board
      </p>
    );
  }
  if (!cards.length) {
    return <p className="shrink-0 border-b border-line px-4 py-2 text-[13px] text-ink-3" data-testid="selected-cards-bar">No cards selected</p>;
  }
  const label = `You've selected ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`;

  return (
    <div className="shrink-0 border-b border-line bg-surface" data-testid="selected-cards-bar">
      <div className="mx-auto max-w-[720px] px-4">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={listId}
          className="flex min-h-9 w-full items-center gap-1.5 rounded-sm text-[13px] font-semibold text-ink hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {label}
          <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={16} strokeWidth={1.75} className={`shrink-0 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
        </button>
        <ul id={listId} hidden={!open} className="mb-2 max-h-[min(14rem,30dvh)] space-y-2 overflow-y-auto pt-1 pb-1">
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
