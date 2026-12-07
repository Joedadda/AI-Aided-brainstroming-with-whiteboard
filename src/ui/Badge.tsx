import type { ReactNode } from 'react';
import { cx } from './cx.ts';

type Tone = 'neutral' | 'ai' | 'draft' | 'approved' | 'locked';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2',
  ai: 'bg-surface-2 text-ai',
  draft: 'bg-surface-2 text-ink-2',
  approved: 'bg-approved-bg text-approved',
  locked: 'bg-surface-2 text-ink',
};

/** Status is always a word, never colour alone. */
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex h-5 items-center rounded-sm px-1.5 text-[11px] font-semibold tracking-wide uppercase',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
