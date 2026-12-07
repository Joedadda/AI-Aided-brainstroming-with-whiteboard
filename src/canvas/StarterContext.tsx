import { ArrowRight01Icon, Attachment01Icon, Note01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useAgent } from '../lib/agent.ts';
import { animateSidebar } from '../lib/sidebar-motion.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { KIND_ICON, KIND_INK } from './ContextIcon.tsx';

function ContextExample({ label, icon, ink }: { label: string; icon: typeof Note01Icon; ink: string }) {
  return (
    <span className="ms-1 inline-flex items-center gap-1.5 whitespace-nowrap align-middle font-medium text-ink">
      <HugeiconsIcon icon={icon} aria-hidden size={14} className={ink} />
      {label}
    </span>
  );
}

export function StarterContext({ storageKey }: { storageKey: string }) {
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
  const reducedMotion = useReducedMotion();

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

  const open = () => {
    animateSidebar(() => {
      useAgent.setState({ open: false });
      useStore.setState({ dock: 'context', dockOpen: true });
      requestAnimationFrame(() => document.getElementById('add-context')?.focus({ preventScroll: true }));
    });
  };

  return (
    <div className="nodrag nopan">
      <AnimatePresence initial={false}>
        {!hasWrittenNote && !hasContext && !dismissed && (
          <motion.section
            aria-label="Context"
            data-setup-prompt
            exit={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
            transition={{ duration: reducedMotion ? 0 : 0.14 }}
            className="border-t border-line"
          >
            <div className="flex flex-col gap-3 px-5 py-4">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <HugeiconsIcon icon={Attachment01Icon} aria-hidden size={16} className="text-[var(--card-ink)]" />
                Context
              </h3>
              <p className="flex flex-col gap-2 text-[13px] leading-relaxed text-ink-2">
                <span>
                  Add <ContextExample label="Notes" icon={Note01Icon} ink={KIND_INK.text} />,{' '}
                  <ContextExample label="Links" icon={KIND_ICON.link} ink={KIND_INK.link} />,{' '}
                  <ContextExample label="Text Files" icon={KIND_ICON.text} ink={KIND_INK.text} />,
                </span>{' '}
                <span>
                  PDFs, screenshots and{' '}
                  <ContextExample label="Meeting Notes and Transcripts" icon={KIND_ICON.meeting} ink={KIND_INK.meeting} />.
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-1 pt-1">
                <Button size="sm" variant="primary" onClick={open}>
                  Add context <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={14} />
                </Button>
                <Button size="sm" variant="ghost" aria-label="Skip context" onClick={() => setDismissed(true)}>
                  Skip
                </Button>
              </div>
            </div>
            <p className="border-t border-[var(--card-tint-edge)]/40 bg-[color-mix(in_oklab,var(--card-tint)_55%,white)] px-5 py-3 text-[13px] text-ink-2">
              Choose Build from context in the sidebar to draft a board from up to six sources.
            </p>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
