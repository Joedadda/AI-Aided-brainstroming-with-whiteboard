import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useState } from 'react';
import { useProfile } from '../lib/profile.ts';
import { useStore } from '../store.ts';

/*
  Private chat PRD 8.3: one dismissible line on a fresh board that points at the three ways in.
  No walkthrough. Dismissed once per profile, remembered in this browser.
*/
const keyFor = (userId: string) => `first-use-hint-dismissed:${userId}`;

function dismissed(userId: string) {
  try {
    return localStorage.getItem(keyFor(userId)) === '1';
  } catch {
    return false;
  }
}

export function FirstUseHint() {
  const userId = useProfile((s) => s.profile?.userId);
  const kind = useStore((s) => s.meta.kind);
  const synced = useStore((s) => s.synced);
  const [closed, setClosed] = useState(() => (userId ? dismissed(userId) : true));
  if (!userId || closed || !synced || kind !== 'blank') return null;
  return (
    <div role="note" aria-label="Getting started" data-testid="first-use-hint" className="flex max-w-[640px] items-start gap-2 rounded-[12px] border border-line bg-surface py-2 pr-1.5 pl-3.5 text-[13px] leading-snug text-ink-2 shadow-card">
      <p className="py-1">
        Three ways in: add a meeting in Context to build notes from it, ask the Agent in the sidebar, or select notes and choose Explore privately to think them through on your own.
      </p>
      <button
        type="button"
        aria-label="Dismiss this tip"
        onClick={() => {
          setClosed(true);
          try {
            localStorage.setItem(keyFor(userId), '1');
          } catch {
            // The tip comes back next time. Nothing else depends on it.
          }
        }}
        className="pressable key-quiet flex size-7 shrink-0 items-center justify-center rounded-[7px] text-ink-3 hover:bg-surface-2 hover:text-ink"
      >
        <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
}
