import { Dialog } from '@base-ui/react/dialog';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import type { SnapshotNote } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { useStore } from '../store.ts';
import { LockGlyph, LockedPill, lockedLine } from './LockPanel.tsx';
import { isNoteLock, type Decision } from '../../shared/decision-schema.ts';
import { useProfile } from '../lib/profile.ts';
import { Button } from '../ui/Button.tsx';
import { ScrollArea } from '../ui/ScrollArea.tsx';

/** Summaries already fetched this visit, by session and card set, so reopening the strip is instant. */
const summaries = new Map<string, string>();

/** How many cards show as tags before the rest fold into "N more" (user, 10 Dec). One fits the narrow sidebar. */
const VISIBLE_TAGS = 3;
const VISIBLE_TAGS_COMPACT = 1;

/**
 * The session brief at the top of the private chat (user, 10 Dec, replacing the one-line strip).
 * In the expanded chat it leads with the session title. Then the cards the chat works from, as tags
 * in their board colours: up to three, then "N more". Any tag, or "N more", opens every card as a
 * card. "Summary" folds open a short AI summary, asked for the first time it opens and then kept.
 */
export function SelectedCardsBar({ explorationId, cards, title }: { explorationId: string; cards: SnapshotNote[] | null; title?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  const panelId = useId();
  const labelId = useId();
  const key = `${explorationId}:${(cards ?? []).map((c) => c.id).join(',')}`;
  const [summary, setSummary] = useState<string | null>(() => summaries.get(key) ?? null);
  const [failed, setFailed] = useState(false);
  const live = useStore((s) => s.cards);
  const colorOf = new Map(live.map((c) => [c.id, c.color]));
  const lockOf = useLocks();
  const [locksOpen, setLocksOpen] = useState(false);
  const locksId = useId();
  const me = useProfile((st) => st.profile?.userId);
  const decisions = useStore((st) => st.decisions);

  useEffect(() => {
    if (!open || !cards?.length) return;
    const known = summaries.get(key);
    if (known !== undefined) {
      setSummary(known);
      return;
    }
    let alive = true;
    setSummary(null);
    setFailed(false);
    api
      .cardsSummary(explorationId)
      .then(({ summary: text }) => {
        summaries.set(key, text);
        if (alive) setSummary(text);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [open, key, explorationId, cards?.length]);

  const count = cards?.length ?? 0;
  const label = !cards ? 'Working from the whole board' : !count ? 'No cards selected' : `Working from ${count} ${count === 1 ? 'card' : 'cards'}`;
  const shown = (cards ?? []).slice(0, title ? VISIBLE_TAGS : VISIBLE_TAGS_COMPACT);
  const tagSize = title ? 'h-9 text-[14px]' : 'h-8 text-[13px]';
  const hidden = count - shown.length;
  // Every decision in force on the board, since the chat works inside all of them. The ones on the
  // selected cards come first (user, 10 Dec: "a section that says N locked decisions").
  const picked = new Set((cards ?? []).map((c) => c.id));
  const onCards = (d: Decision) => d.sourceNoteIds.some((id) => picked.has(id));
  const locked = decisions
    .filter((d) => d.status === 'locked')
    .sort((a, b) => Number(onCards(b)) - Number(onCards(a)) || b.lockedAt.localeCompare(a.lockedAt));
  const toggle = 'flex h-7 shrink-0 items-center gap-1 rounded-sm px-1.5 text-[13px] font-medium text-ink-2 transition-colors duration-100 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
  const chevron = (on: boolean) => `shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${on ? 'rotate-180' : ''}`;

  return (
    <section aria-labelledby={labelId} className="shrink-0 border-b border-line bg-surface" data-testid="selected-cards-bar">
      <div className={`mx-auto flex max-w-[720px] flex-col px-4 ${title ? 'gap-4 pt-5 pb-4' : 'gap-2 py-3'}`}>
        {title}
        <div className="flex flex-col gap-2">
          {/* Two columns: the label row and the tags share the first, so "N locked decisions" ends where the
              last tag ends; Summary sits in the second, beside the tags (user, 10 Dec). */}
          <div className={`grid items-center gap-x-2 gap-y-2 ${title ? 'grid-cols-[minmax(0,max-content)_auto] justify-start' : 'grid-cols-[minmax(0,1fr)_auto]'}`}>
          {/* The narrow sidebar has no room for both columns above the tags, so its label row spans the panel. */}
          <div className={`flex min-h-6 min-w-0 items-center justify-between gap-3 ${title ? 'col-start-1' : 'col-span-2'}`}>
            <h2 id={labelId} data-testid="selected-cards-count" className="truncate text-[13px] font-medium text-ink-2">{label}</h2>
            {locked.length > 0 && (
              <button
                type="button"
                onClick={() => setLocksOpen((v) => !v)}
                aria-expanded={locksOpen}
                aria-controls={locksId}
                aria-label={`${locked.length} locked ${locked.length === 1 ? 'decision' : 'decisions'}`}
                className={`-me-1.5 ${toggle}`}
              >
                <LockGlyph className="size-3.5" />
                {title ? `${locked.length} locked ${locked.length === 1 ? 'decision' : 'decisions'}` : `${locked.length} locked`}
                <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden size={16} strokeWidth={1.75} className={chevron(locksOpen)} />
              </button>
            )}
          </div>
          {count > 0 && (
            <>
            <ul className="card-tags col-start-1 flex min-w-0 gap-2" aria-label="Selected cards">
              {shown.map((c, i) => (
                <li key={c.id} className={`min-w-0 ${title ? 'max-w-[260px] flex-1 basis-0' : 'flex-1'}`} style={{ '--i': i } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => setViewing(true)}
                    title={c.text}
                    data-color={colorOf.get(c.id) ?? 'white'}
                    className={`card-tag flex w-full max-w-full items-center gap-2 rounded-md border ps-2.5 pe-3 text-start font-medium ${tagSize} text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
                  >
                    <span aria-hidden className="card-tag-dot size-2 shrink-0 rounded-[2px]" />
                    <span className="min-w-0 truncate">{c.text}</span>
                    {/* Locked notes keep their lock in the private chat too (user, 10 Dec). */}
                    {lockOf.has(c.id) && (
                      <>
                        <LockGlyph className="ms-auto size-3.5 text-ink-2" />
                        <span className="sr-only">, locked</span>
                      </>
                    )}
                  </button>
                </li>
              ))}
              {hidden > 0 && (
                <li className="shrink-0" style={{ '--i': shown.length } as CSSProperties}>
                  <button
                    type="button"
                    onClick={() => setViewing(true)}
                    aria-label={`View all ${count} cards`}
                    className={`flex items-center whitespace-nowrap rounded-md border border-line-strong px-3 font-medium ${tagSize} text-ink-2 transition-colors duration-100 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
                  >
                    {title ? `${hidden} more` : `+${hidden}`}
                  </button>
                </li>
              )}
            </ul>
            {/* Summary sits in the row of cards it summarises; locked decisions stand apart above, on the right (user, 10 Dec). */}
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={panelId} className={`brief-in-late ${toggle.replace('h-7 ', '')} ${title ? 'h-9' : 'h-8'}`}>
              Summary
              <HugeiconsIcon icon={ArrowDown01Icon} aria-hidden size={16} strokeWidth={1.75} className={chevron(open)} />
            </button>
            </>
          )}
          </div>
          {/* Closed folds take no room: the wrapper cancels the column gap and each panel brings its own margin. */}
          <div className="-mt-2 flex flex-col">
            {count > 0 && (
              <div id={panelId} className="brief-fold" data-open={open || undefined} inert={!open} aria-hidden={!open}>
                <div>
                  <div aria-live="polite" data-testid="selected-cards-summary" className="mt-2 rounded-md bg-surface-2 px-3 py-2.5">
                    {summary ? (
                      <p className="text-[14px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{summary}</p>
                    ) : failed ? (
                      <p className="text-[14px] leading-relaxed text-ink-3">The summary could not be written. The cards are still here.</p>
                    ) : open ? (
                      <div role="status" className="flex flex-col gap-2 py-1">
                        <span className="sr-only">Summarising your cards</span>
                        <span aria-hidden className="h-3 w-full animate-pulse rounded-sm bg-line motion-reduce:animate-none" />
                        <span aria-hidden className="h-3 w-2/3 animate-pulse rounded-sm bg-line motion-reduce:animate-none" />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
            {locked.length > 0 && (
              <div id={locksId} className="brief-fold" data-open={locksOpen || undefined} inert={!locksOpen} aria-hidden={!locksOpen}>
                <div>
                  <ul aria-label="Locked decisions" data-testid="locked-decisions" className="mt-2 flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-md border border-line">
                    {locked.map((d) => (
                      <li key={d.id} className="flex items-start gap-2.5 px-3 py-2.5">
                        <LockGlyph className="mt-[3px] size-3.5 shrink-0 text-ink-2" />
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[14px] leading-snug text-ink [overflow-wrap:anywhere]">{d.text}</span>
                          <span className="text-[12px] text-ink-3">
                            {isNoteLock(d) ? 'Locked note' : 'Decision'}
                            {onCards(d) && ', on your cards'}
                            {'. '}
                            {lockedLine(d, me, true)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {cards && <SelectedCardsDialog cards={cards} open={viewing} onOpenChange={setViewing} />}
    </section>
  );
}

/** Every selected card, drawn as it looks on the board (its colour and author), in a scrolling overlay. */
function SelectedCardsDialog({ cards, open, onOpenChange }: { cards: SnapshotNote[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const live = useStore((s) => s.cards);
  const colorOf = new Map(live.map((c) => [c.id, c.color]));
  const lockOf = useLocks();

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
                  <div className={lockOf.has(c.id) ? 'paper is-locked' : 'paper'}>
                    <p className="sticky-copy text-ink">{c.text}</p>
                    <span className="note-ink truncate text-[12px] font-medium">{c.author}</span>
                    {lockOf.get(c.id) && <LockedPill d={lockOf.get(c.id)!} corner />}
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

/** Each locked card's decision in force, by card id, as the board marks it (nodes.tsx). */
function useLocks() {
  const decisions = useStore((s) => s.decisions);
  const out = new Map<string, (typeof decisions)[number]>();
  for (const d of decisions) if (d.status === 'locked') for (const id of d.sourceNoteIds) if (!out.has(id)) out.set(id, d);
  return out;
}
