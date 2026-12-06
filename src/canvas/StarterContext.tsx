import { ArrowRight01Icon, Attachment01Icon, UserMultipleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useAgent } from '../lib/agent.ts';
import { animateSidebar } from '../lib/sidebar-motion.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';

const sources = [
  { mode: 'meeting', title: 'Add meeting context', description: 'Bring in a meeting transcript or summary.', icon: UserMultipleIcon },
  { mode: 'plain', title: 'Add other context', description: 'Bring in research notes, links or files.', icon: Attachment01Icon },
] as const;

export function StarterContext({ storageKey }: { storageKey: string }) {
  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      return (localStorage.getItem(storageKey) ?? '').split(',').filter(Boolean);
    } catch {
      return [];
    }
  });
  const hasWrittenNote = useStore((s) => s.cards.some((card) => card.text.trim()));
  const chips = useStore((s) => s.chips);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (hasWrittenNote) setDismissed((value) => value.includes('done') ? value : [...value, 'done']);
  }, [hasWrittenNote]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, dismissed.join(','));
    } catch {
      // The prompts can still be dismissed for this visit.
    }
  }, [dismissed, storageKey]);

  const open = (source: (typeof sources)[number]) => {
    animateSidebar(() => {
      useAgent.setState({ open: false });
      // One Context box (6 Dec): the meeting card sets its kind to Meeting, the other leaves it to the guess.
      useStore.setState({ dock: 'context', dockOpen: true, contextPreset: source.mode === 'meeting' ? 'meeting' : null });
      requestAnimationFrame(() => document.getElementById('add-context')?.focus({ preventScroll: true }));
    });
  };

  const visible = hasWrittenNote || dismissed.includes('done') ? [] : sources.filter(({ mode }) =>
    !dismissed.includes(mode) && !chips.some((chip) => chip.status !== 'error' && (chip.type === 'meeting') === (mode === 'meeting')),
  );

  return (
    <div className="nodrag nopan flex flex-wrap">
      <AnimatePresence initial={false}>
        {visible.map((source) => (
          <motion.section
            key={source.mode}
            aria-label={source.title}
            data-setup-prompt
            exit={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
            transition={{ duration: reducedMotion ? 0 : 0.14 }}
            className="flex min-w-0 flex-1 flex-col gap-2 border-t border-line px-5 py-4 [&+section]:border-l"
          >
            <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <HugeiconsIcon icon={source.icon} aria-hidden size={16} className="text-[var(--card-ink)]" />
              {source.title}
            </h3>
            <p className="text-[13px] leading-snug text-ink-2">{source.description}</p>
            <div className="mt-auto flex flex-wrap items-center gap-1 pt-1">
              <Button size="sm" variant="primary" aria-label={source.title} onClick={() => open(source)}>
                Add <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={14} />
              </Button>
              <Button size="sm" variant="ghost" aria-label={`Skip ${source.mode === 'meeting' ? 'meeting' : 'other'} context`} onClick={() => setDismissed((value) => [...value, source.mode])}>
                Skip
              </Button>
            </div>
          </motion.section>
        ))}
        {visible.length > 0 && (
          <motion.p
            key="sidebar-hint"
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.14 }}
            className="basis-full rounded-b-[14px] border-t border-[var(--card-tint-edge)]/40 bg-[color-mix(in_oklab,var(--card-tint)_55%,white)] px-5 py-3 text-[13px] text-ink-2"
          >
            You can also add context later from the Context tab in the sidebar.
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
