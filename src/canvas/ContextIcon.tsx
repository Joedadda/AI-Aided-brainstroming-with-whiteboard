import { File02Icon, Image01Icon, Link01Icon, UserMultipleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ContextKind } from '../../shared/context-kind.ts';
import { Tooltip } from '../ui/Tooltip.tsx';

/*
  One icon and one colour for a context item's kind, the same everywhere it appears: the kind label
  above the Context box and the icon on each added item (user, 25 Nov and 6 Dec). Hovering the icon
  says where the item came from. Colours come from the existing tokens: meeting uses the board setup
  card's indigo, link the AI blue, text the green.
*/

export type { ContextKind };
/** A chip's kind: what the Context box can guess, plus images (fix list 2.6), which arrive as files. */
export type ChipKind = ContextKind | 'image';
export const KIND_ICON = { link: Link01Icon, text: File02Icon, meeting: UserMultipleIcon, image: Image01Icon } as const;
export const KIND_INK: Record<ChipKind, string> = { meeting: 'text-primary-ink', link: 'text-ai', text: 'text-approved', image: 'text-ink-2' };
const KIND = { link: 'Link', text: 'Pasted text', meeting: 'Meeting', image: 'Image' } as const;

/** "Meeting, added by Meera" / "Link: splitbuddy.example/..., added by Asha". */
export function sourceLine(type: ChipKind, by?: string, url?: string) {
  const where = type === 'link' && url ? `Link: ${url.replace(/^https?:\/\/(www\.)?/, '')}` : KIND[type];
  return by ? `${where}, added by ${by}` : where;
}

export function ContextIcon({ type, source }: { type: ChipKind; source: string }) {
  return (
    <Tooltip label={source}>
      <span
        tabIndex={0}
        role="img"
        aria-label={source}
        className={`flex size-6 shrink-0 items-center justify-center rounded-[6px] outline-none hover:bg-surface-2 focus-visible:bg-surface-2 ${KIND_INK[type]}`}
      >
        <HugeiconsIcon icon={KIND_ICON[type]} aria-hidden size={15} />
      </span>
    </Tooltip>
  );
}
