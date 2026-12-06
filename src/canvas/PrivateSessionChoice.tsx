import { Popover } from '@base-ui/react/popover';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect } from 'react';
import { AGENT_LIMITS } from '../../shared/agent-schema.ts';
import { useSessionChoice } from '../lib/private-canvas.ts';
import { Button } from '../ui/Button.tsx';

export function PrivateSessionChoice() {
  const choice = useSessionChoice((s) => s.choice);
  useEffect(() => () => useSessionChoice.getState().choice?.finish(), []);
  const title = choice && (choice.title.length > 100 ? choice.title.slice(0, 99).trimEnd() + '…' : choice.title);

  return (
    <Popover.Root open={Boolean(choice)} onOpenChange={(open) => { if (!open) choice?.finish(); }}>
      {choice && (
        <Popover.Portal>
          <Popover.Positioner anchor={choice.anchor} sideOffset={6} align="end">
            <Popover.Popup
              initialFocus
              finalFocus={() => choice.anchor}
              className="popup z-50 flex w-[352px] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 shadow-raised outline-none"
            >
              <div className="flex items-center justify-between gap-2">
                <Popover.Title className="text-[14px] font-semibold">Continue your open session?</Popover.Title>
                <Popover.Close aria-label="Cancel" title="Cancel" className="pressable key-quiet -my-1 -me-1 flex size-7 shrink-0 items-center justify-center rounded-sm text-ink-2 hover:bg-surface-2">
                  <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />
                </Popover.Close>
              </div>
              <Popover.Description className="break-words text-[13px] leading-relaxed text-ink-2">
                “{title}” has {choice.count} {choice.count === 1 ? 'card' : 'cards'}. You selected {choice.added} new {choice.added === 1 ? 'card' : 'cards'}.
                {(choice.count + choice.added > AGENT_LIMITS.scopeNotes || choice.selected > AGENT_LIMITS.scopeNotes) && (
                  <> A session holds up to {AGENT_LIMITS.scopeNotes} cards. Existing cards stay first when you add to a session.</>
                )}
              </Popover.Description>
              <div className="flex flex-wrap justify-end gap-2">
                <Button size="sm" onClick={() => choice.finish('new')}>Start a new session</Button>
                <Button size="sm" variant="primary" onClick={() => choice.finish('continue')}>Add to open session</Button>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}
