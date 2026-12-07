import { Dialog } from '@base-ui/react/dialog';
import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useId, useState } from 'react';
import type { SnapshotNote } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { ScrollArea } from '../ui/ScrollArea.tsx';

/** Summaries already fetched this visit, by session and card set, so reopening the strip is instant. */
const summaries = new Map<string, string>();

/**
 * Sticky strip at the top of the private chat: how many cards this conversation was given.
 * Opens in place to a short AI summary of them (user request, 7 Dec). "View cards" opens an overlay
 * that shows every selected card as a card, so the person never has to go back to the board to check.
 */
export function SelectedCardsBar({ explorationId, cards }: { explorationId: string; cards: SnapshotNote[] | null }) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  const panelId = useId();
  const key = `${explorationId}:${(cards ?? []).map((c) => c.id).join(',')}`;
  const [summary, setSummary] = useState<string | null>(() => summaries.get(key) ?? null);
  const [failed, setFailed] = useState(false);

  // Asked for the first time the strip opens, then kept.
  useEffect(() => {
    if (!open || !cards?.length) return;
    const known = summaries.get(key);
    if (known !== undefined) {
      setSummary(known);
      return;
    }
    let live = true;
    setSummary(null);
    setFailed(false);
    api
      .cardsSummary(explorationId)
      .then(({ summary: text }) => {
        summaries.set(key, text);
        if (live) setSummary(text);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, key, explorationId, cards?.length]);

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
          aria-controls={panelId}
          className="flex min-h-9 w-full items-center gap-1.5 rounded-sm text-[13px] font-semibold text-ink hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {label}
          <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={16} strokeWidth={1.75} className={`shrink-0 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
        </button>
        <div id={panelId} hidden={!open} className="pb-2">
          {open && (
            <>
              <div aria-live="polite" data-testid="selected-cards-summary">
                {summary ? (
                  <p className="text-[13px] leading-snug text-ink-2 [overflow-wrap:anywhere]">{summary}</p>
                ) : failed ? (
                  <p className="text-[13px] leading-snug text-ink-3">The summary could not be written. The cards are still here.</p>
                ) : (
                  <div role="status" className="flex flex-col gap-1.5 pt-1">
                    <span className="sr-only">Summarising your cards</span>
                    <span aria-hidden className="h-3 w-full animate-pulse rounded-sm bg-surface-2 motion-reduce:animate-none" />
                    <span aria-hidden className="h-3 w-2/3 animate-pulse rounded-sm bg-surface-2 motion-reduce:animate-none" />
                  </div>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setViewing(true)}
                  className="min-h-8 rounded-sm text-[13px] font-medium text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  View cards
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <SelectedCardsDialog cards={cards} open={viewing} onOpenChange={setViewing} />
    </div>
  );
}

/** Every selected card, drawn as it looks on the board (its colour and author), in a scrolling overlay. */
function SelectedCardsDialog({ cards, open, onOpenChange }: { cards: SnapshotNote[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const live = useStore((s) => s.cards);
  const colorOf = new Map(live.map((c) => [c.id, c.color]));

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-ink/25 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          data-testid="selected-cards-dialog"
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[min(720px,88dvh)] w-[min(880px,92vw)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-line bg-bg shadow-raised outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0 motion-reduce:transition-none"
        >
          <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
            <Dialog.Title className="text-[15px] font-semibold">
              Selected cards <span className="font-normal text-ink-3">{cards.length}</span>
            </Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" size="sm" />}>Close</Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">The cards this chat was given, as they look on the board.</Dialog.Description>
          <ScrollArea className="min-h-0 flex-1" label="Selected cards">
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-5 p-6">
              {cards.map((c) => (
                <li key={c.id} className="sticky-note" data-color={colorOf.get(c.id) ?? 'white'} style={{ width: 'auto', minHeight: 160 }}>
                  <div className="paper">
                    <p className="sticky-copy text-ink">{c.text}</p>
                    <span className="note-ink truncate text-[12px] font-medium">{c.author}</span>
                  </div>
                </li>
              ))}
            </ul>
          </ScrollArea>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
