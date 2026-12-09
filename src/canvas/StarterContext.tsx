import { Popover } from '@base-ui/react/popover';
import { ArrowRight01Icon, Attachment01Icon, InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { useAgent } from '../lib/agent.ts';
import { openBoardDraft } from '../lib/meeting.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { KIND_ICON, KIND_INK } from './ContextIcon.tsx';

function ContextSource({ label, icon, ink }: { label: string; icon: typeof KIND_ICON.meeting; ink: string }) {
  return (
    <li className="relative flex items-center gap-2
      before:absolute before:-start-4 before:-top-1.5 before:bottom-0 before:w-px before:bg-line-strong
      first:before:rounded-t-full last:before:bottom-[calc(50%_-_1px)] last:before:rounded-b-full
      after:absolute after:-start-4 after:top-1/2 after:h-px after:w-3 after:rounded-e-full after:bg-line-strong">
      <HugeiconsIcon icon={icon} aria-hidden size={14} className={`shrink-0 ${ink}`} />
      {label}
    </li>
  );
}

function flyToContext(source: HTMLElement, boardId: string, onStop: () => void) {
  const start = source.getBoundingClientRect();
  const width = source.offsetWidth;
  if (!width) {
    openBoardDraft(boardId, { immediate: true });
    return;
  }

  // Clone at the canvas's current zoom so the copy starts exactly over the original card.
  const overlay = document.createElement('div');
  overlay.dataset.boardSetupFlight = '';
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  Object.assign(overlay.style, { left: `${start.left}px`, top: `${start.top}px`, width: `${start.width}px`, height: `${start.height}px` });
  const card = source.cloneNode(true) as HTMLElement;
  card.querySelector('.problem-card-selection')?.remove();
  card.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  Object.assign(card.style, { width: `${width}px`, transform: `scale(${start.width / width})`, transformOrigin: 'top left' });
  overlay.append(card);
  document.body.append(overlay);

  flushSync(() => openBoardDraft(boardId, { immediate: true }));
  const target = document.querySelector<HTMLElement>('#board-panel [data-context-input]');
  const finish = target?.getBoundingClientRect();
  if (!finish?.width) {
    overlay.remove();
    return;
  }

  const dx = finish.left + finish.width / 2 - start.left - start.width / 2;
  const dy = finish.top + finish.height / 2 - start.top - start.height / 2;
  const frame = (progress: number, lift: number, scale: number, opacity: number) => ({
    transform: `translate(${dx * progress}px, ${dy * progress - lift}px) scale(${scale})`,
    offset: progress,
    opacity,
  });
  const animation = overlay.animate([
    frame(0, 0, 1, 1),
    frame(.47, 13, .69, .83),
    frame(.83, 6, .34, .34),
    frame(1, 0, .12, .01),
  ], { duration: 370, easing: 'cubic-bezier(.20, .28, .42, 1)', fill: 'forwards' });

  const stop = () => {
    stopWatchingBoard();
    stopWatchingAgent();
    overlay.remove();
    animation.cancel();
    onStop();
  };
  const stopWatchingBoard = useStore.subscribe((state) => {
    if (state.boardId !== boardId || !state.dockOpen || state.dock !== 'context') stop();
  });
  const stopWatchingAgent = useAgent.subscribe((state) => { if (state.open) stop(); });
  animation.onfinish = stop;
  return stop;
}

export function StarterContext({ storageKey }: { storageKey: string }) {
  const headingId = useId();
  const [dismissed, setDismissed] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey)?.split(',') ?? [];
      return saved.includes('done') || (saved.includes('meeting') && saved.includes('plain'));
    } catch {
      return false;
    }
  });
  const hasWrittenNote = useStore((s) => s.cards.some((card) => card.text.trim()));
  const hasContext = useStore((s) => s.chips.some((chip) => chip.status !== 'error'));
  const boardId = useStore((s) => s.boardId);
  const reducedMotion = useReducedMotion();
  const stopFlight = useRef<(() => void) | undefined>(undefined);

  useEffect(() => () => stopFlight.current?.(), []);

  const buildBoard = (event: MouseEvent<HTMLButtonElement>) => {
    if (!boardId) return;
    stopFlight.current?.();
    const source = event.currentTarget.closest<HTMLElement>('[data-card-treatment="setup"]');
    if (source && event.detail > 0 && !reducedMotion && typeof source.animate === 'function') {
      stopFlight.current = flyToContext(source, boardId, () => { stopFlight.current = undefined; });
    } else {
      openBoardDraft(boardId, { immediate: true });
    }
  };

  useEffect(() => {
    if (hasWrittenNote) setDismissed(true);
  }, [hasWrittenNote]);

  useEffect(() => {
    if (!dismissed) return;
    try {
      localStorage.setItem(storageKey, 'done');
    } catch {
      // The prompt can still be dismissed for this visit.
    }
  }, [dismissed, storageKey]);

  return (
    <div className="nodrag nopan">
      <AnimatePresence initial={false}>
        {!hasWrittenNote && !hasContext && !dismissed && (
          <motion.section
            aria-labelledby={headingId}
            data-setup-prompt
            exit={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
            transition={{ duration: reducedMotion ? 0 : 0.14 }}
            className="border-t border-line"
          >
            <div className="flex flex-col gap-3 px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <h3 id={headingId} className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <HugeiconsIcon icon={Attachment01Icon} aria-hidden size={16} className="shrink-0 text-[var(--card-ink)]" />
                  Build a board with your context
                </h3>
                <Popover.Root>
                  <Popover.Trigger
                    openOnHover
                    closeDelay={120}
                    aria-label="How building a board works"
                    className="pressable key-quiet -my-1 -me-1 flex size-7 shrink-0 items-center justify-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-ink"
                  >
                    <HugeiconsIcon icon={InformationCircleIcon} aria-hidden size={16} strokeWidth={1.75} />
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Positioner side="bottom" align="end" sideOffset={6} collisionPadding={12} className="z-50">
                      <Popover.Popup initialFocus={false} className="popup w-72 max-w-[calc(100vw-24px)] rounded-md border border-line bg-surface p-3 shadow-raised outline-none">
                        <Popover.Title className="mb-1 text-[13px] font-semibold text-ink">How building a board works</Popover.Title>
                        <Popover.Description className="text-[13px] leading-relaxed text-ink-2">
                          Orbit turns key points from your sources into notes and groups them into sections. Review and edit the draft before adding it to the board.
                        </Popover.Description>
                      </Popover.Popup>
                    </Popover.Positioner>
                  </Popover.Portal>
                </Popover.Root>
              </div>
              <ul aria-label="Supported sources" role="list" className="flex flex-col gap-1.5 ps-6 text-[13px] leading-5 text-ink">
                <ContextSource label="Meeting notes and transcripts" icon={KIND_ICON.meeting} ink={KIND_INK.meeting} />
                <ContextSource label="Links" icon={KIND_ICON.link} ink={KIND_INK.link} />
                <ContextSource label="Files" icon={KIND_ICON.text} ink={KIND_INK.text} />
              </ul>
              <div className="flex flex-wrap items-center gap-1 pt-1">
                <Button size="sm" variant="primary" onClick={buildBoard}>
                  Build a board <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={14} />
                </Button>
                <Button size="sm" variant="ghost" aria-label="Skip context" onClick={() => setDismissed(true)}>
                  Skip
                </Button>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
