import { File02Icon, Link01Icon, UserMultipleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Tooltip } from '../ui/Tooltip.tsx';

/*
  One icon for a context item's kind, the same everywhere it appears (user request, 25 Nov): it
  replaces the LINK / TEXT / MEETING tags. Hovering it (or focusing it) says where the item came
  from. The full text sits behind "View more" on the item itself.
*/

export type ContextKind = 'link' | 'text' | 'meeting';
const ICON = { link: Link01Icon, text: File02Icon, meeting: UserMultipleIcon } as const;
const KIND = { link: 'Link', text: 'Pasted text', meeting: 'Meeting' } as const;

/** "Meeting, added by Meera" / "Link: splitbuddy.example/..., added by Asha". */
export function sourceLine(type: ContextKind, by?: string, url?: string) {
  const where = type === 'link' && url ? `Link: ${url.replace(/^https?:\/\/(www\.)?/, '')}` : KIND[type];
  return by ? `${where}, added by ${by}` : where;
}

export function ContextIcon({ type, source }: { type: ContextKind; source: string }) {
  const Icon = ICON[type];
  return (
    <Tooltip label={source}>
      <span
        tabIndex={0}
        role="img"
        aria-label={source}
        className="flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ai outline-none hover:bg-surface-2 focus-visible:bg-surface-2"
      >
        <HugeiconsIcon icon={Icon} aria-hidden size={15} />
      </span>
    </Tooltip>
  );
}
