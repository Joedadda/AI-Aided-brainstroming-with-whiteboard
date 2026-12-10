import { Alert02Icon, ArrowUp02Icon, SparklesIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AGENT_LIMITS } from '../../shared/agent-schema.ts';
import { replyBlocks, type ReplyLine } from '../../shared/reply-blocks.ts';
import { isBuildBoardAsk } from '../../shared/chat-intent.ts';
import type { ChatMessage, Exploration, Suggestion, WebSource } from '../../shared/types.ts';
import orbitNoteFade from '../assets/orbit-note-fade.svg';
import { setCanvasDraft, startRun, useAgent, type AgentRun } from '../lib/agent.ts';
import { isBoardInstruction, isIdeasAsk, isReportAsk, placeChatIdea, sendConversationTurn, useConversation } from '../lib/conversation.ts';
import { saveCanvasAgentMessages } from '../lib/private-canvas.ts';
import { buildChatBoard, openSheet } from '../lib/meeting.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { ScrollArea } from '../ui/ScrollArea.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';
import { TypingHint, type Phrase } from './TypingHint.tsx';
import { AttachButton, LONG_PASTE, QueuedContextList, type ChatContextState } from './ChatContext.tsx';
import { BoardDraftFeedback } from './BuildFromContext.tsx';
import { FileDrop } from './FileDrop.tsx';

/** Fix list 1.2: where each conversation was scrolled, so returning to it keeps the place. This page only. */
const chatScroll = new Map<string, number>();

export type UpdateConversation = (fn: (e: Exploration | null) => Exploration | null) => void;
type PlaceIdea = (idea: Pick<Suggestion, 'id' | 'text'>) => void;
const SUGGESTIONS = ['Give me some ideas', 'What are the strongest objections?', 'What are we not seeing?'];
// Once there is a conversation, the box also suggests the report (design review, 5 Dec: the way to a first report).
const AFTER_TALK = ['Draft a report', 'What are the strongest objections?', 'What are we not seeing?'];
// Where context can go in the box (user, 8 Dec): shown between suggestions, never put in the box.
const CONTEXT_HINTS: Phrase[] = [{ hint: 'Paste a link or your notes for the AI to read' }, { hint: 'Use + to add a PDF, a text file or an image' }];
const withContextHints = (list: string[]): Phrase[] => [list[0], CONTEXT_HINTS[0], list[1], CONTEXT_HINTS[1], ...list.slice(2)];

export function useAgentTranscript(ex: Exploration | null, setEx: UpdateConversation, replying: boolean) {
  const log = useAgent((s) => s.log);
  const id = ex?.id;
  const writable = ex?.status === 'open' && !ex.readOnly;
  const unsaved = Boolean(id && log.some((m) => m.explorationId === id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id || !writable || replying || !unsaved || saving || error) return;
    setSaving(true);
    void saveCanvasAgentMessages(id, log.filter((m) => m.explorationId === id))
      .then((r) => {
        if (r) setEx((current) => current?.id === id ? { ...current, messages: r.messages } : current);
      })
      .catch(() => setError('Could not save the Agent’s messages.'))
      .finally(() => setSaving(false));
  }, [id, writable, replying, unsaved, saving, error, log, setEx]);

  return { busy: saving || unsaved, error, retry: () => setError('') };
}

function Idea({ idea, onPlace, canDrag }: { idea: Suggestion; onPlace?: PlaceIdea; canDrag: boolean }) {
  const justPlaced = useConversation((s) => s.placed[idea.id]);
  const synced = useStore((s) => s.synced);
  const decision = useStore((s) => s.decisions.find((d) => d.id === idea.conflictsWith && d.status === 'locked'));
  const used = idea.used || justPlaced;
  return (
    <li className="ps-1">
      <p>{idea.text}</p>
      {decision && <p className="mt-1 text-[12px] text-warning" title={idea.conflictLine}>Goes against: {decision.text}</p>}
      {onPlace && (
        <div className="mt-2">
          {used ? <span className="text-[12px] text-ink-3">Placed on board</span> : (
            <Button
              size="sm"
              onClick={() => onPlace(idea)}
              disabled={!synced}
              draggable={canDrag && synced}
              onDragStart={(event) => {
                if (!canDrag || !synced) return;
                event.dataTransfer.setData('application/x-suggestion', JSON.stringify({ id: idea.id, text: idea.text }));
                event.dataTransfer.effectAllowed = 'copy';
              }}
            >
              Place on board
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** The web results the Agent read for a reply. Numbered to match the [W1] marks in its text. */
function Sources({ sources }: { sources: WebSource[] }) {
  return (
    <section aria-label="Web sources" className="mt-3 border-t border-line pt-2 text-[12px] leading-snug text-ink-2">
      <h4 className="mb-1 font-medium text-ink-3">Searched the web. Check these before you rely on them.</h4>
      <ol className="space-y-1">
        {sources.map((s, i) => (
          <li key={s.url} className="flex gap-1.5">
            <span className="shrink-0 text-ink-3 tabular-nums">W{i + 1}</span>
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate underline decoration-line-strong underline-offset-2 hover:text-ink" title={s.url}>
              {s.title} <span className="text-ink-3">({hostOf(s.url)})</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ReplyLineText({ line }: { line: ReplyLine }) {
  return line.label ? <><span className="font-medium text-ink">{line.label}:</span> {line.text}</> : <>{line.text}</>;
}

/** An Agent reply in its own shape: paragraphs, real lists and short labels (shared/reply-blocks.ts). */
export function ReplyText({ text, className }: { text: string; className?: string }) {
  const blocks = useMemo(() => replyBlocks(text), [text]);
  return (
    <div className={cx('space-y-3', className)}>
      {blocks.map((block, i) => block.type === 'warning' ? (
        <p key={i} className="flex gap-1.5 font-medium text-warning">
          <HugeiconsIcon icon={Alert02Icon} aria-hidden size={16} strokeWidth={1.75} className="mt-[0.2em] shrink-0" />
          <span>{block.text}</span>
        </p>
      ) : block.type === 'paragraph' ? (
        <p key={i}>
          {block.lines.map((line, j) => <span key={j} className="block"><ReplyLineText line={line} /></span>)}
        </p>
      ) : (() => {
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List key={i} start={block.ordered && block.start !== 1 ? block.start : undefined} className={cx('space-y-1.5 ps-5', block.ordered ? 'list-decimal' : 'list-disc marker:text-ink-3')}>
            {block.items.map((item, j) => (
              <li key={j} className="ps-0.5">
                {item.map((line, k) => <span key={k} className="block"><ReplyLineText line={line} /></span>)}
              </li>
            ))}
          </List>
        );
      })())}
    </div>
  );
}

export function ChatTurn({ message, onPlace, author = 'You', canDragIdeas = false, showScope = false }: {
  message: ChatMessage;
  onPlace?: PlaceIdea;
  author?: string;
  canDragIdeas?: boolean;
  /** Fix list 2.3: the line saying what this reply used. Shown on the first reply and when it changed. */
  showScope?: boolean;
}) {
  /*
    User, 6 Dec: chat reads like a chat. What the person typed sits in a soft bubble; the Agent's
    reply is plain text with no box. Cards are only for a change to the board waiting on Apply.
  */
  if (message.role === 'user') {
    return (
      <article className="flex justify-end" aria-label={author}>
        <p className="max-w-[85%] rounded-[18px] bg-surface-2 px-4 py-2.5 whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
      </article>
    );
  }
  const ideas = message.ideas;
  const list = ideas?.map((idea, i) => `${i + 1}. ${idea.text}`).join('\n');
  const intro = list && message.text.endsWith(list) ? message.text.slice(0, -list.length).trimEnd() : message.text;
  return (
    <article aria-label="Agent" data-agent-reply={message.id} className="min-w-0 text-ink">
      {showScope && message.scope && <p data-testid="reply-scope" className="mb-1.5 text-[12px] leading-snug text-ink-3">{message.scope}</p>}
      <div className="[overflow-wrap:anywhere]">
        {intro && <ReplyText text={intro} />}
        {ideas?.length ? (
          <ol className={cx('list-decimal space-y-4 ps-5', intro && 'mt-3')}>
            {ideas.map((idea) => <Idea key={idea.id} idea={idea} onPlace={onPlace} canDrag={canDragIdeas} />)}
          </ol>
        ) : null}
      </div>
      {message.sources?.length ? <Sources sources={message.sources} /> : null}
    </article>
  );
}

export function AgentChat({
  boardId, ex, setEx, resolve, scopeNoteIds, scopeSectionIds, header, intro, footer, run, runReply, busy, loading, compact, onPlace, focusTick, onRequestReport, context, fileDropActive = true,
}: {
  boardId: string;
  ex: Exploration | null;
  setEx: UpdateConversation;
  resolve?: (noteIds: string[]) => Promise<Exploration>;
  scopeNoteIds?: string[];
  scopeSectionIds?: string[];
  intro?: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  run: AgentRun | null;
  runReply?: ReactNode;
  busy: boolean;
  loading?: boolean;
  compact?: boolean;
  onPlace?: PlaceIdea;
  focusTick?: number;
  onRequestReport?: () => void;
  /** Context added through the message box: files with +, long pastes and links (user, 8 Dec). */
  context?: ChatContextState;
  fileDropActive?: boolean;
}) {
  const workspace = useAgent((s) => s.workspace);
  const sidebarPrompt = useAgent((s) => s.sidebarPrompt);
  const request = useConversation((s) => s.pending);
  const outcome = useConversation((s) => s.outcome);
  const log = useAgent((s) => s.log);
  const storedDraft = useAgent((s) => ex ? s.canvasDrafts[ex.id] : undefined);
  const [initialDraft, setInitialDraft] = useState('');
  const [localError, setLocalError] = useState('');
  const [planning, setPlanning] = useState(false);
  const fieldId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const logRef = useRef<HTMLDivElement>(null);
  const alignedReply = useRef('');
  const shownPhrase = useRef('');
  const onPhrase = useCallback((phrase: string) => { shownPhrase.current = phrase; }, []);
  const draft = ex ? storedDraft ?? '' : initialDraft;
  const setDraft = (value: string) => {
    if (ex) setCanvasDraft(ex.id, value);
    else setInitialDraft(value);
  };
  const belongs = (item: { workspace: string | null; boardId: string; explorationId?: string } | null) =>
    item !== null && item.workspace === workspace && item.boardId === boardId && (!item.explorationId || item.explorationId === ex?.id);
  const pending = belongs(request) ? request : null;
  const result = belongs(outcome) ? outcome : null;
  const clarified = Boolean(run?.plan?.clarify);
  const draftAttempt = useStore((s) => ex ? s.chatBoardDrafts[ex.id] : undefined);
  const draftSourceId = draftAttempt?.sourceId;
  const boardDraftReady = useStore((s) => Boolean(draftSourceId && s.meetingBuilds[draftSourceId]?.status === 'ready'));
  const disabled = busy || loading || planning || Boolean(pending) || Boolean(context?.adding) || Boolean(draftAttempt?.pending);
  const queuedCount = context?.queued.length ?? 0;
  const hinting = !draft && !clarified && !disabled && !(context?.queued.length);
  const place = onPlace ?? ((idea) => placeChatIdea(boardId, idea));

  const messages = useMemo(() => {
    const saved = ex?.messages ?? [];
    const justSent = result?.status === 'sent' ? result.messages.filter((m) => !saved.some((s) => s.id === m.id)) : [];
    const staged = log.filter((m) => ex && m.explorationId === ex.id && !saved.some((s) => s.id === `${ex.id}-agent-${m.id}`));
    return [...saved, ...justSent, ...staged];
  }, [ex, result, log]);
  const talked = messages.some((m) => m.role === 'assistant');
  const restoredFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !ex || restoredFor.current === ex.id) return;
    restoredFor.current = ex.id;
    const top = chatScroll.get(ex.id);
    stickToBottom.current = top === undefined;
    alignedReply.current = (logRef.current?.lastElementChild as HTMLElement | null)?.dataset.agentReply ?? '';
    el.scrollTop = top ?? el.scrollHeight;
  }, [ex]);
  const scopeShown = useMemo(() => {
    const shown = new Set<string>();
    let last: string | undefined;
    for (const m of messages) {
      if (m.role !== 'assistant' || !m.scope) continue;
      if (m.scope !== last) shown.add(m.id);
      last = m.scope;
    }
    return shown;
  }, [messages]);

  useEffect(() => {
    if (!ex || result?.status !== 'sent' || result.explorationId !== ex.id) return;
    setEx((current) => {
      if (!current || current.id !== result.explorationId) return current;
      const unseen = result.messages.filter((m) => !current.messages.some((s) => s.id === m.id));
      return unseen.length ? { ...current, messages: [...current.messages, ...unseen] } : current;
    });
  }, [ex?.id, result, setEx]);

  useEffect(() => {
    if (!compact || focusTick) input.current?.focus({ preventScroll: true });
  }, [compact, focusTick]);

  // Follow new content at the bottom, but a new Agent reply taller than the view stops at its first
  // line, so it is read from the start (reply formatting review, 6 Dec).
  useEffect(() => {
    const el = viewport.current;
    if (!el || !stickToBottom.current) return;
    const bottom = el.scrollHeight - el.clientHeight;
    const tail = logRef.current?.lastElementChild;
    const reply = tail instanceof HTMLElement ? tail.dataset.agentReply : undefined;
    if (!reply || (reply === alignedReply.current && reply !== 'pending')) {
      el.scrollTop = bottom;
      return;
    }
    alignedReply.current = reply;
    const top = (tail as HTMLElement).getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 16;
    el.scrollTop = Math.min(bottom, top);
    if (top < bottom) stickToBottom.current = false;
  }, [messages.length, pending?.partial, pending?.text, run?.status, run?.ideas.length, draftAttempt]);

  const submit = async (value = draft, handedOffNoteIds?: string[]) => {
    const text = value.trim();
    if ((!text && !queuedCount) || disabled) return;
    // Files, pastes and links go in first, so the AI can read them when it answers.
    const turn = context && !handedOffNoteIds ? await context.flush(text) : { exploration: ex, chipIds: [] };
    if (!turn) {
      // Uploading the first file can open a session even if another file in the batch fails.
      const active = useAgent.getState();
      if (!ex && draft && active.workspace === workspace && active.activeCanvasId) setCanvasDraft(active.activeCanvasId, draft);
      return;
    }
    if (!text) {
      setLocalError('');
      return;
    }
    if (turn.exploration?.kind !== 'decide' && isBuildBoardAsk(text)) {
      const target = turn.exploration;
      const chipIds = turn.chipIds.length
        ? turn.chipIds.slice(0, 6)
        : target?.snapshot.chips.filter((chip) => chip.private).slice(-6).map((chip) => chip.id) ?? [];
      if (!target || !chipIds.length) {
        setLocalError('Attach a file, paste a longer excerpt, or include a link here to draft a board.');
        input.current?.focus({ preventScroll: true });
        return;
      }
      if (!handedOffNoteIds) setDraft('');
      setLocalError('');
      stickToBottom.current = true;
      await buildChatBoard(boardId, target.id, { chipIds, userRequest: text });
      return;
    }
    const selectedNoteIds = handedOffNoteIds ?? scopeNoteIds;
    const selectedSectionIds = !handedOffNoteIds && scopeSectionIds?.length ? scopeSectionIds : undefined;
    if (onRequestReport && isReportAsk(text)) {
      if (!ex?.draft && (!messages.some((m) => m.role === 'user') || !messages.some((m) => m.role === 'assistant'))) {
        setLocalError('Chat with the Agent first, then ask it to draft a report.');
        return;
      }
      if (!handedOffNoteIds) setDraft('');
      setLocalError('');
      onRequestReport();
      return;
    }
    const ideas = ex?.kind !== 'decide' && isIdeasAsk(text);
    const plan = ex?.kind !== 'decide' && (clarified || (!ideas && isBoardInstruction(text)));
    if (plan && text.length > AGENT_LIMITS.instruction) {
      setLocalError(`Keep board instructions under ${AGENT_LIMITS.instruction} characters.`);
      return;
    }
    const target = async () => {
      if (turn.exploration) return turn.exploration;
      if (!resolve) throw new Error('Could not open this conversation.');
      // A board edit uses its own selection without taking cards into the session.
      return resolve(plan ? [] : selectedNoteIds ?? []);
    };
    setLocalError('');
    if (!handedOffNoteIds && value === draft) setDraft('');
    stickToBottom.current = true;
    const runPlan = async (current?: Exploration) => {
      setPlanning(true);
      try {
        current ??= await target();
        await startRun(boardId, text, {
          explorationId: current.id,
          scopeNoteIds: selectedNoteIds ?? current.snapshot.reservedNoteIds ?? current.snapshot.notes.map((n) => n.id),
          scopeSectionIds: selectedSectionIds,
        });
      } catch (err) {
        setDraft(text);
        setLocalError(err instanceof Error ? err.message : 'Could not start the plan.');
      } finally {
        setPlanning(false);
      }
    };
    if (plan) {
      await runPlan();
    } else {
      let resolved: Exploration | undefined;
      const routed = await sendConversationTurn(boardId, turn.exploration, async () => (resolved = await target()), text, {
        ideas, noteIds: selectedNoteIds, sectionIds: selectedSectionIds,
      });
      // The server read it as a board change ("No, that's fine. Can you add it as notes?"): plan it instead.
      if (routed === 'board' && text.length <= AGENT_LIMITS.instruction) await runPlan(turn.exploration ?? resolved);
    }
    input.current?.focus({ preventScroll: true });
  };

  const submitSidebarPrompt = useEffectEvent((prompt: NonNullable<typeof sidebarPrompt>) => {
    void submit(prompt.text, prompt.noteIds);
  });
  useEffect(() => {
    if (!compact || disabled || sidebarPrompt?.boardId !== boardId || useAgent.getState().sidebarPrompt !== sidebarPrompt) return;
    useAgent.setState({ sidebarPrompt: undefined });
    submitSidebarPrompt(sidebarPrompt);
  }, [boardId, compact, disabled, sidebarPrompt]);

  const planPrompt = run?.status === 'running' ? run.prompt : undefined;
  const hasPlanReply = run?.status === 'ready' && run.plan && !run.plan.clarify && !run.plan.answer && run.plan.steps.length > 0;
  const replyId = hasPlanReply || run?.status === 'applied' ? run?.replyId : undefined;
  const runMessage = replyId && messages.find((message) => message.id === replyId || message.id === `${ex?.id}-agent-${replyId}`);
  const showEmptyState = !messages.length && !intro && !run && !disabled && !boardDraftReady && !draftAttempt?.error && result?.status !== 'error';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header}
      <ScrollArea
        ref={viewport}
        className="flex-1"
        label="Conversation"
        onScroll={() => {
          const el = viewport.current;
          if (!el) return;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
          if (ex) {
            if (stickToBottom.current) chatScroll.delete(ex.id);
            else chatScroll.set(ex.id, el.scrollTop);
          }
        }}
      >
        <div className={cx('mx-auto flex max-w-[720px] flex-col px-4 py-4', showEmptyState ? 'min-h-full' : 'gap-5', compact ? 'text-[13px] leading-relaxed' : 'text-[15px] leading-relaxed')}>
          {intro}
          {showEmptyState && (
            <div className="flex flex-1 flex-col items-center justify-center pb-20">
              <div className="relative grid aspect-square w-[220px] max-w-full shrink-0 place-items-center px-4 text-center">
                <img src={orbitNoteFade} alt="" className="absolute inset-0 size-full" />
                <p className="relative max-w-40 text-[18px] leading-snug text-balance text-ink-2">Add context or Start chatting.</p>
              </div>
            </div>
          )}
          <div ref={logRef} role="log" aria-label="Chat messages" className="flex flex-col gap-5">
            {messages.map((m) => m === runMessage ? (
              <article key={replyId} aria-label="Agent" data-agent-reply={replyId} className="min-w-0">{runReply}</article>
            ) : <ChatTurn key={m.id} message={m} onPlace={place} canDragIdeas={Boolean(compact)} showScope={scopeShown.has(m.id)} />)}
            {planPrompt && <ChatTurn message={{ id: 'plan-user', role: 'user', text: planPrompt, at: 0 }} />}
            {!runMessage && runReply}
            {pending && (
              <>
                <ChatTurn message={{ id: 'pending-user', role: 'user', text: pending.text, at: 0 }} />
                {pending.partial ? (
                  <div aria-live="off" data-agent-reply="pending" className="min-w-0 text-ink">
                    <ReplyText text={pending.partial} className="[overflow-wrap:anywhere]" />
                    {pending.sources?.length ? <Sources sources={pending.sources} /> : null}
                  </div>
                ) : pending.searching?.length || pending.sources ? (
                  <p role="status" className="text-[13px] text-ink-3">
                    {pending.searching?.length ? `Searching the web for “${pending.searching.join('” and “')}”…` : 'Reading the results…'}
                  </p>
                ) : (
                  <p role="status" className="agent-thinking">
                    <HugeiconsIcon icon={SparklesIcon} aria-hidden size={16} className="motion-safe:animate-[spin_2.4s_linear_infinite]" />
                    Thinking…
                  </p>
                )}
              </>
            )}
            {draftAttempt?.pending && <BoardDraftFeedback state={{ status: 'building' }} />}
            {draftAttempt?.error && ex && (
              <BoardDraftFeedback state={{
                status: 'error', message: draftAttempt.error,
                sourceAvailable: Boolean(draftSourceId) || draftAttempt.chipIds.every((id) => ex.snapshot.chips.some((chip) => chip.private && chip.id === id)),
                retry: () => void buildChatBoard(boardId, ex.id, draftAttempt),
              }} />
            )}
            {boardDraftReady && draftSourceId && (
              <Button size="sm" className="self-start" onClick={(event) => openSheet(draftSourceId, `research:${draftSourceId}`, event.currentTarget)}>
                Review draft
              </Button>
            )}
          </div>
          {footer}
          {result?.status === 'error' && (
            <>
              <ChatTurn message={{ id: 'failed-user', role: 'user', text: result.text, at: 0 }} />
              <div role="alert" className="flex flex-wrap items-center gap-2 text-[13px] text-danger">
                {result.error}
                <Button size="sm" variant="ghost" disabled={disabled} onClick={() => void submit(result.text)}>Retry</Button>
              </div>
            </>
          )}
        </div>
      </ScrollArea>
      <form
        onSubmit={(e) => { e.preventDefault(); void submit(); }}
        className="shrink-0 px-4 pt-2 pb-4"
      >
        {context && fileDropActive && <FileDrop destination="Attach to this private chat" disabled={disabled} onFiles={context.queue} />}
        <div className="mx-auto max-w-[720px]">
          {localError && <p role="alert" className="mb-2 text-[13px] text-danger">{localError}</p>}
          {context?.error && <p role="alert" className="mb-2 text-[13px] text-danger">{context.error}</p>}
          {context?.adding && <p role="status" className="mb-2 text-[13px] text-ink-3">Reading what you added…</p>}
          <div
            data-composer
            className="relative rounded-md border border-line-strong bg-surface keys:focus-within:outline-2 keys:focus-within:outline-offset-2 keys:focus-within:outline-accent">
            <label htmlFor={fieldId} className="sr-only">Message the Agent</label>
            <textarea
              id={fieldId}
              ref={input}
              value={draft}
              readOnly={loading}
              rows={2}
              maxLength={4000}
              placeholder={clarified ? 'Answer the Agent’s question' : 'Message the Agent'}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                if (!context) return;
                const files = Array.from(e.clipboardData.files);
                const text = e.clipboardData.getData('text/plain');
                if (files.length) {
                  e.preventDefault();
                  context.queue(files);
                } else if (text.trim().length >= LONG_PASTE) {
                  e.preventDefault();
                  context.queuePaste(text);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Tab' && !e.shiftKey && hinting && shownPhrase.current) {
                  e.preventDefault();
                  setDraft(shownPhrase.current);
                } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
              className={cx('block w-full resize-none bg-transparent px-2.5 pt-2 text-[13px] leading-snug outline-none focus-visible:outline-none', context ? 'pb-1' : 'pb-9', hinting ? 'placeholder:text-transparent' : 'placeholder:text-ink-3')}
            />
            {hinting && <TypingHint phrases={context ? withContextHints(talked ? AFTER_TALK : SUGGESTIONS) : talked ? AFTER_TALK : SUGGESTIONS} onPhrase={onPhrase} />}
            {/* + then the waiting attachments then Send, in one row that wraps, as in the board's Context box (9 Dec). */}
            <div className={context ? 'flex items-start gap-1.5 p-1.5' : 'absolute end-1.5 bottom-1.5 flex items-center gap-1'}>
              {context && <AttachButton onFiles={context.queue} disabled={disabled} />}
              {context && <QueuedContextList items={context.queued} onRemove={context.unqueue} disabled={disabled} />}
              <Tooltip label="Send (Enter)">
                <button type="submit" aria-label="Send" disabled={(!draft.trim() && !queuedCount) || disabled} className="pressable key-primary ms-auto flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-action text-white hover:bg-action-hover disabled:bg-surface-2 disabled:text-ink-3">
                  <HugeiconsIcon icon={ArrowUp02Icon} aria-hidden size={16} strokeWidth={2} />
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
