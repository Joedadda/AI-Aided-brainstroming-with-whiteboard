import { ArrowUp02Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useRef, useState } from 'react';
import { DRAFT_CHAT_LIMITS, type DraftChange, type DraftChatTurn, type DraftItems } from '../../shared/draft-chat.ts';
import { RunArea } from '../canvas/AgentPanel.tsx';
import { startRun, useAgent } from '../lib/agent.ts';
import { api } from '../lib/api.ts';
import { Button } from '../ui/Button.tsx';
import { ScrollArea } from '../ui/ScrollArea.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';

/*
  Draft chat (10 Dec): the column beside a board draft under review. It is the board's Agent in a
  fresh conversation. Draft changes land in the draft straight away (the draft is private and is
  itself the check before Add to board), with Undo under the reply. A change to the board itself goes
  to the board planner and comes back here as the usual "Change the board?" card.
*/

/** What the sheet did with one answer's changes. */
export type DraftApplied = { line: string; undo?: () => void; stale?: () => boolean };

export function DraftChat({
  draftId,
  boardId,
  turns,
  onTurns,
  items,
  applyChanges,
  disabled,
  className,
}: {
  draftId: string;
  boardId: string;
  turns: DraftChatTurn[];
  onTurns: (f: (t: DraftChatTurn[]) => DraftChatTurn[]) => void;
  /** The draft as it is right now, hand edits included. */
  items: () => DraftItems;
  applyChanges: (changes: DraftChange[]) => DraftApplied;
  disabled?: boolean;
  className?: string;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Undo is kept for this visit only: after a reopen the line stays, the button does not.
  const undo = useRef(new Map<number, DraftApplied>());
  // The turn whose board request is the Agent's current run, so its card shows under that reply.
  const [boardTurn, setBoardTurn] = useState<{ index: number; instruction: string } | null>(null);
  const run = useAgent((s) => s.run);
  const [, rerender] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const live = useRef(draftId);
  live.current = draftId;
  const latest = useRef(turns);
  latest.current = turns;

  useEffect(() => {
    undo.current.clear();
    setBoardTurn(null);
    setError('');
    setMessage('');
  }, [draftId]);

  // New messages, the waiting line and the board card stay in view.
  useEffect(() => {
    const el = viewport.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, busy, run?.status]);

  const boardRun = boardTurn && run && run.boardId === boardId && !run.explorationId && run.instruction === boardTurn.instruction ? run : null;

  // The card is right here, so the board's "plan ready" toast behind the sheet would only repeat it.
  useEffect(() => {
    if (boardRun?.status === 'ready' && useAgent.getState().toast) useAgent.setState({ toast: false });
  }, [boardRun?.status]);

  const send = async () => {
    const text = message.trim();
    if (!text || busy || disabled) return;
    const asked = draftId;
    setBusy(true);
    setError('');
    setMessage('');
    const history = turns.slice(-DRAFT_CHAT_LIMITS.history);
    latest.current = [...latest.current, { role: 'user', text }];
    onTurns(() => latest.current);
    try {
      const answer = await api.draftChat(draftId, { message: text, items: items(), history });
      if (live.current !== asked) return;
      // Applied to the draft as it is when the answer arrives, so a tick made while waiting is kept.
      const done = answer.changes.length ? applyChanges(answer.changes) : { line: '' };
      const board = answer.board.trim();
      const next = [...latest.current, { role: 'assistant' as const, text: answer.reply, ...(done.line ? { applied: done.line } : {}), ...(board ? { board } : {}) }].slice(-DRAFT_CHAT_LIMITS.saved);
      const index = next.length - 1;
      if (done.line && done.undo) undo.current.set(index, done);
      latest.current = next;
      onTurns(() => next);
      if (board) {
        // The whole board is in scope: the person is in the draft, nothing on the board is selected for this.
        setBoardTurn({ index, instruction: board });
        void startRun(boardId, board, { scopeNoteIds: [] });
      }
    } catch (e) {
      if (live.current !== asked) return;
      onTurns((t) => (t.at(-1)?.role === 'user' && t.at(-1)?.text === text ? t.slice(0, -1) : t));
      setMessage(text);
      setError(e instanceof Error && e.message ? `${e.message} Nothing in the draft changed.` : 'The Agent did not answer. Nothing in the draft changed.');
    } finally {
      if (live.current === asked) setBusy(false);
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    }
  };

  const undoTurn = (index: number) => {
    const u = undo.current.get(index);
    if (!u?.undo || u.stale?.()) return;
    u.undo();
    undo.current.delete(index);
    onTurns((t) => t.map((turn, i) => (i === index && turn.applied ? { ...turn, applied: `${turn.applied} Undone.` } : turn)));
    rerender((n) => n + 1);
  };

  return (
    <aside aria-label="Chat with the Agent about this draft" className={cx('flex min-h-0 flex-col border-line max-md:h-[340px] max-md:border-t md:w-[360px] md:shrink-0 md:border-l', className)}>
      <h3 className="px-5 pt-4 pb-2 text-[13px] font-semibold text-ink">Ask the Agent</h3>
      <ScrollArea ref={viewport} className="flex-1" label="Draft chat">
        <div role="log" aria-label="Draft chat messages" className="flex flex-col gap-4 px-5 pb-4">
          {!turns.length && (
            <p className="text-[13px] leading-relaxed text-ink-2 text-pretty">
              Ask what this draft covers, or say what to change, for example “Remove the hiring notes” or “Add a note about pricing”. Draft changes stay private until you add the draft. The Agent can also change the board, after you approve it.
            </p>
          )}
          {turns.map((t, i) => {
            if (t.role === 'user')
              return (
                <p key={i} className="max-w-[90%] self-end rounded-[18px] bg-surface-2 px-3.5 py-2 text-[13px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {t.text}
                </p>
              );
            const u = undo.current.get(i);
            const showRun = boardRun && boardTurn?.index === i;
            return (
              <article key={i} aria-label="Agent" className="flex flex-col gap-2">
                <p className="text-[13px] leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{t.text}</p>
                {t.applied && (
                  <div role="status" className="flex flex-col items-start gap-1.5">
                    <p className="flex items-start gap-1.5 text-[13px] leading-snug text-ink-2">
                      <HugeiconsIcon icon={CheckmarkCircle02Icon} aria-hidden size={16} className="mt-px shrink-0 text-approved" />
                      {t.applied}
                    </p>
                    {u && !u.stale?.() && (
                      <Button size="sm" onClick={() => undoTurn(i)} disabled={disabled}>
                        Undo
                      </Button>
                    )}
                  </div>
                )}
                {showRun && (boardRun.plan?.answer || boardRun.plan?.clarify) && (
                  <p className="text-[13px] leading-relaxed text-ink whitespace-pre-wrap">{boardRun.plan.answer?.text ?? boardRun.plan.clarify?.question}</p>
                )}
                {/* Says where the change goes: the card's own lines ("Done. 1 note added.") read the same for the draft. */}
                {showRun && boardRun.status !== 'running' && boardRun.plan?.steps.length && !boardRun.plan.answer && !boardRun.plan.clarify ? (
                  <p className="text-[12px] font-medium text-ink-3">On the board, not in this draft</p>
                ) : null}
                {showRun && <RunArea boardId={boardId} run={boardRun} />}
              </article>
            );
          })}
          {busy && <p className="text-[13px] text-ink-3" aria-live="polite">Reading the draft…</p>}
        </div>
      </ScrollArea>
      {error && <p role="alert" className="px-5 pb-2 text-[13px] text-danger">{error}</p>}
      <form
        className="px-4 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="relative rounded-md border border-line bg-surface focus-within:border-line-strong">
          <textarea
            ref={input}
            aria-label="Message the Agent about this draft"
            placeholder="Ask or say what to change"
            value={message}
            maxLength={DRAFT_CHAT_LIMITS.message}
            rows={2}
            disabled={disabled}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Escape is left to the sheet so it still closes.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            className="block max-h-[140px] w-full resize-none [field-sizing:content] bg-transparent px-2.5 pt-2 pb-10 text-[13px] leading-snug outline-none placeholder:text-ink-3"
          />
          <div className="absolute end-1.5 bottom-1.5">
            <Tooltip label="Send (Enter)">
              <button
                type="submit"
                aria-label="Send to the Agent"
                disabled={!message.trim() || busy || disabled}
                className="pressable key-primary flex size-8 items-center justify-center rounded-[8px] bg-action text-white hover:bg-action-hover disabled:bg-surface-2 disabled:text-ink-3"
              >
                <HugeiconsIcon icon={ArrowUp02Icon} aria-hidden size={16} strokeWidth={2} />
              </button>
            </Tooltip>
          </div>
        </div>
      </form>
    </aside>
  );
}
