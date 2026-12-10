import { Popover } from '@base-ui/react/popover';
import { DashboardSquare01Icon, File02Icon, Layout01Icon, Note01Icon, UserIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { NodeResizer, type Node, type NodeProps } from '@xyflow/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as Y from 'yjs';
import { coverOf } from '../../shared/decision-schema.ts';
import { MIN_SECTION_H, MIN_SECTION_W } from '../../shared/board-layout.ts';
import type { Passage } from '../../shared/meeting-schema.ts';
import { meetingSourcePreview } from '../../shared/meeting-source-preview.ts';
import { splitMentions } from '../../shared/key-people.ts';
import { continueList } from '../../shared/note-list.ts';
import { NOTE_SOURCE_LABEL, type Card, type Section } from '../../shared/types.ts';
import { STICKY } from '../../shared/ydoc.ts';
import { board } from '../lib/board.ts';
import { useKeyPeopleForms } from '../lib/key-people.ts';
import { openPrivateCanvas, useCanvasLaunchBusy } from '../lib/private-canvas.ts';
import { useProfile } from '../lib/profile.ts';
import { go } from '../lib/router.ts';
import { api } from '../lib/api.ts';
import { refreshSessions } from '../lib/sessions.ts';
import { DecisionCard, ListByline } from '../screens/DecisionCard.tsx';
import { useStore } from '../store.ts';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { cx } from '../ui/cx.ts';
import { LockDecision, LockGlyph, LockedPill } from './LockPanel.tsx';
import { ProblemField } from './ProblemField.tsx';
import { StarterContext } from './StarterContext.tsx';

/** Private-exploration lock. Size comes from the class. Same glyph as the locked-decision lock. */
export function LockIcon({ className = 'size-3.5' }: { className?: string }) {
  return <LockGlyph className={className} />;
}

// ---------- Sticky ----------

// Fix list 3.6: say who can read the session, and what others see.
const reservedLabel = (card: Card, me: string | undefined) =>
  card.reservedBy === me
    ? 'You are exploring this in a private session. Only you can read it. Others only see that a session exists.'
    : `${card.reservedByName ?? 'Someone'} is exploring this in a private session. Only they can read it.`;

export type StickyNodeData = { card: Card };
export type StickyNodeType = Node<StickyNodeData, 'sticky'>;

export function StickyNode({ data, id, selected }: NodeProps<StickyNodeType>) {
  const { card } = data;
  const me = useProfile((s) => s.profile?.userId);
  const editing = useStore((s) => s.editingId === id);
  const highlighted = useStore((s) => s.highlight.includes(id));
  const flashing = useStore((s) => s.flash?.includes(id) ?? false);
  const peers = useStore((s) => s.peers);
  // A decision in force that came from this note (user request, 25 Nov): the note shows the Locked pill.
  const lockedBy = useStore((s) => s.decisions.find((d) => d.status === 'locked' && d.sourceNoteIds.includes(id)));
  const selectedBy = peers.filter((p) => p.selection?.includes(id));
  const [draft, setDraft] = useState(card.text);
  const ref = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);

  // The note is as tall as its text needs. Its height goes into the shared document, so sections
  // lay their notes out with real sizes and nothing overlaps or spills (user request, 6 Dec).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const report = () => board.setNoteHeight(id, el.offsetHeight);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id]);

  // While editing, the textarea is bound to the note's Y.Text both ways: each keystroke is a
  // small edit, and other people's edits flow in without moving this person's caret (MP-3).
  // Focus before paint, so typing straight after a double-click lands in the note.
  useLayoutEffect(() => {
    if (!editing) return;
    const el = ref.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  useEffect(() => {
    if (!editing) return;
    const t = board.noteText(id);
    setDraft(t?.toString() ?? card.text);
    if (!t) return;
    const onChange = (e: Y.YTextEvent) => {
      if (e.transaction.local) return;
      const el = ref.current;
      let caret = el?.selectionStart ?? 0;
      let index = 0;
      for (const d of e.changes.delta) {
        if (d.retain) index += d.retain;
        else if (typeof d.insert === 'string') {
          if (index <= caret) caret += d.insert.length;
          index += d.insert.length;
        } else if (d.delete) {
          if (index < caret) caret -= Math.min(d.delete, caret - index);
        }
      }
      setDraft(t.toString());
      requestAnimationFrame(() => el?.setSelectionRange(caret, caret));
    };
    t.observe(onChange);
    return () => t.unobserve(onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, id]);

  const commit = () => {
    useStore.setState({ editingId: undefined, editingFromClick: false });
    if (!draft.trim()) board.deleteItems([id]);
  };

  const markTextEditing = () => {
    const { editingId, editingFromClick } = useStore.getState();
    if (editingId === id && editingFromClick) useStore.setState({ editingFromClick: false });
  };

  const ring = highlighted ? 'var(--color-accent)' : selectedBy[0]?.color;

  return (
    <div
      ref={root}
      className="sticky-note"
      data-color={card.color}
      style={{ width: card.w, minHeight: STICKY }}
      onDoubleClick={() => useStore.setState({ editingId: id, editingFromClick: false })}
    >
      {selectedBy.length > 0 && !highlighted && (
        <span
          className="absolute -top-6 left-0 z-10 max-w-full truncate rounded-sm px-1.5 py-0.5 text-[11px] font-semibold text-white"
          style={{ background: selectedBy[0].color }}
        >
          {selectedBy.map((p) => p.name).join(', ')}
        </span>
      )}
      <div className={cx('paper', lockedBy && 'is-locked', flashing && 'changed-flash')} style={{ ...(ring ? { outline: `2px solid ${ring}`, outlineOffset: 3 } : {}), paddingTop: card.reservedBy ? 6 : undefined }}>
        {card.reservedBy && (
          <div className="relative z-10 flex items-center gap-1.5">
            {card.reservedBy && (
              <span role="img" aria-label={reservedLabel(card, me)} title={reservedLabel(card, me)} className="note-ink flex size-5 items-center justify-center">
                <LockIcon className="size-3.5" />
              </span>
            )}
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-2">
          {card.color === 'white' && (
            <div className="card-title flex items-center gap-1.5 text-[12px] font-semibold">
              <HugeiconsIcon icon={Note01Icon} aria-hidden size={15} />
              {card.origin === 'ai' ? 'AI note' : 'Idea'}
            </div>
          )}
          {editing ? (
            <div className="sticky-copy relative">
              {/* Match the editor's wrapping and keep a final blank line measurable. */}
              <div aria-hidden className="invisible">{draft ? `${draft}\u200b` : 'Type an idea, a fact or a question'}</div>
              <textarea
                ref={ref}
                aria-label="Sticky note text"
                value={draft}
                onPointerDown={markTextEditing}
                onCompositionStart={markTextEditing}
                onSelect={(e) => {
                  const el = e.currentTarget;
                  if (el.selectionStart !== el.value.length || el.selectionEnd !== el.value.length) markTextEditing();
                }}
                onChange={(e) => {
                  markTextEditing();
                  setDraft(e.target.value);
                  board.setText(id, e.target.value);
                }}
                onBlur={commit}
                onKeyDown={(e) => {
                  e.stopPropagation(); // keep Backspace and arrows away from the canvas
                  // A click focuses the editor before any typing. Plain Delete can still act on that selection.
                  const el = e.currentTarget;
                  if (e.key === 'Delete' && selected && useStore.getState().editingFromClick &&
                    !e.repeat && !e.nativeEvent.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey &&
                    el.selectionStart === el.value.length && el.selectionEnd === el.value.length) {
                    e.preventDefault();
                    useStore.setState({ editingId: undefined, editingFromClick: false });
                    board.deleteItems([id]);
                    return;
                  }
                  // Enter adds a line and carries a list on. Escape, Ctrl+Enter or a click away finishes.
                  if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                    e.preventDefault();
                    ref.current?.blur();
                    // Keyboard exits return focus to the note. Pointer exits keep their new target.
                    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)?.focus());
                    return;
                  }
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    const next = continueList(el.value, el.selectionStart, el.selectionEnd);
                    if (!next) return; // plain text: the browser inserts the new line
                    e.preventDefault();
                    markTextEditing();
                    flushSync(() => setDraft(next.value));
                    board.setText(id, next.value);
                    el.setSelectionRange(next.caret, next.caret);
                  }
                }}
                placeholder="Type an idea, a fact or a question"
                className="sticky-copy nodrag absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-ink outline-none placeholder:text-ink-2 focus-visible:outline-none"
              />
            </div>
          ) : (
            <p
              className={cx('sticky-copy', card.text ? 'text-ink' : 'text-ink-2')}
            >
              {card.text ? <NoteText text={card.text} /> : 'Empty note'}
            </p>
          )}
        </div>
        {/* WB-4: author name in a darker shade of the note colour, so it reads as part of the note.
            An AI note says how it got here instead; who placed it is in the tooltip (user decision, 5 Dec). */}
        {card.source === 'meeting' ? (
          <MeetingMark card={card} />
        ) : (
          <span className="note-ink truncate text-[12px] font-medium" title={card.origin === 'ai' ? placedBy(card) : undefined}>
            {noteByline(card)}
          </span>
        )}
        {/* A locked note carries its lock in a deeper corner of its own colour (user request, 7 Dec). */}
        {lockedBy && <LockedPill d={lockedBy} corner />}
      </div>
    </div>
  );
}

/* Key people (user request, 7 Dec): a name the shared material mentions often, or that leads two or
   more notes, is shown wherever it is mentioned, in medium weight and the note's ink colour with a
   person icon. The list lives in src/lib/key-people.ts. */
function NoteText({ text }: { text: string }) {
  const people = useKeyPeopleForms();
  const parts = splitMentions(text, people);
  if (parts.length === 1 && !parts[0].person) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) =>
        part.person ? (
          <span key={i} className="note-ink note-person">
            <HugeiconsIcon icon={UserIcon} aria-hidden strokeWidth={2} className="note-person-icon" />
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/** The bottom line of a note: its author, or for an AI note how it reached the board. */
export function noteByline(card: Card) {
  if (card.origin !== 'ai') return card.author;
  return card.source ? NOTE_SOURCE_LABEL[card.source] : 'AI';
}
const placedBy = (card: Card) => `Placed by ${card.author}`;

/**
 * A note drawn from a meeting links to its passages in the shared meeting context.
 */
function MeetingMark({ card }: { card: Card }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [result, setResult] = useState<{ key: string; passages: Passage[] } | null>(null);
  const chip = useStore((s) => s.chips.find((c) => c.id === card.meetingChipId));
  const contentId = useId();
  const research = card.meetingChipId?.startsWith('research:');
  const sourceId = research ? card.meetingChipId!.slice(9) : chip?.sourceId;
  const sourceIds = card.sourceIds?.join(',') ?? '';
  const sourceKey = `${sourceId}:${sourceIds}`;
  const passages = sourceId
    ? (sourceIds ? (result?.key === sourceKey ? result.passages : null) : [])
    : (chip?.summary ? [{ id: chip.id, text: chip.summary }] : []);

  useEffect(() => {
    if (!open || !sourceId || !sourceIds || result?.key === sourceKey) return;
    let active = true;
    void api.passages(sourceId, sourceIds.split(','))
      .then(({ passages }) => passages, () => [])
      .then((passages) => {
        if (active) setResult({ key: sourceKey, passages });
      });
    return () => {
      active = false;
    };
  }, [open, sourceId, sourceIds, sourceKey, result?.key]);

  const preview = open && passages ? meetingSourcePreview(card.text, passages) : [];
  const hasMore = passages?.length !== preview.length || passages?.some((p, i) => p.text !== preview[i]?.text);
  const sourceLabel = sourceId ? 'source' : 'summary';
  return (
    <div className="nodrag nowheel relative self-start">
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setExpanded(false);
        }}
      >
        <Popover.Trigger
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          title={placedBy(card)}
          className="note-ink text-left text-[12px] font-medium underline-offset-2 hover:underline"
        >
          {research ? 'From context' : NOTE_SOURCE_LABEL.meeting}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner className="z-50" side="top" align="start" sideOffset={8} collisionPadding={12}>
            <Popover.Popup
              className="w-[280px] max-w-[var(--available-width)] rounded-md border border-line bg-surface p-3 text-left text-[12px] leading-relaxed text-ink-2 shadow-raised outline-none"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <Popover.Title className="mb-1.5 line-clamp-2 font-semibold text-ink">
                {chip ? `From ${chip.title}` : research ? 'Research source' : 'Meeting source'}
              </Popover.Title>
              {passages === null ? (
                <p role="status">Loading source…</p>
              ) : !preview.length ? (
                <p>Source no longer available.</p>
              ) : (
                <>
                  {!sourceId && <p className="text-[11px] font-semibold text-ink-3">AI summary</p>}
                  <ul
                    id={contentId}
                    aria-label={expanded ? `Linked ${sourceLabel}` : 'Source preview'}
                    tabIndex={expanded ? 0 : undefined}
                    className={cx('flex flex-col gap-1.5 wrap-anywhere', expanded && 'max-h-[min(12rem,40dvh)] overflow-y-auto')}
                  >
                    {(expanded ? passages : preview).map((p, i) => (
                      <li key={`${p.id}:${i}`}>
                        {p.sourceTitle && <span className="block font-semibold text-ink">{p.sourceTitle}</span>}
                        {p.speaker && <span className="font-semibold text-ink">{p.speaker}: </span>}
                        {p.text}
                      </li>
                    ))}
                  </ul>
                  {!sourceId && chip && <p className="mt-1.5 text-ink-3">Added by {chip.addedByName}.</p>}
                  {hasMore && (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={contentId}
                      onClick={() => setExpanded((value) => !value)}
                      className="mt-2 min-h-6 font-medium text-ink underline-offset-2 hover:underline"
                    >
                      {expanded ? 'Hide' : 'Show'} {sourceLabel}
                    </button>
                  )}
                </>
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

// ---------- Section ----------

export type SectionNodeData = { section: Section; memberIds: string[] };
export type SectionNodeType = Node<SectionNodeData, 'section'>;

export function SectionNode({ data, id, selected }: NodeProps<SectionNodeType>) {
  const canvasLaunchBusy = useCanvasLaunchBusy();
  const { section, memberIds } = data;
  const cover = useStore((s) => coverOf(s.decisions, id));
  const flashing = useStore((s) => s.flash?.includes(id) ?? false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(section.title);
  useEffect(() => {
    if (!renaming) setTitle(section.title);
  }, [section.title, renaming]);

  const commit = () => {
    setRenaming(false);
    const t = title.trim();
    if (t && t !== section.title) board.updateSection(id, { title: t, titleSource: 'user' });
    else setTitle(section.title);
  };

  return (
    <>
      {/* Selected: a square blue box with white corner handles, as in Figma (styles.css). */}
      <NodeResizer
        isVisible={selected}
        minWidth={MIN_SECTION_W}
        minHeight={MIN_SECTION_H}
        onResizeEnd={(_, p) => board.updateSection(id, { x: p.x, y: p.y, w: p.width, h: p.height }, { resized: true })}
      />
      <div className={cx('card-shell h-full w-full shadow-card', flashing && 'changed-flash')}>
        <div className="section-handle group/sec pointer-events-auto flex items-center justify-between gap-3 rounded-t-[4px] px-3 pb-1 pt-3">
          <span className="flex min-w-0 items-center gap-2">
            <HugeiconsIcon icon={DashboardSquare01Icon} aria-hidden size={17} className="card-title shrink-0" />
            {renaming ? (
              <input
                autoFocus
                aria-label="Section name"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
                }}
                className="nodrag h-8 min-w-0 rounded-sm border border-line-strong bg-surface px-3 text-[14px] leading-5 font-semibold outline-none focus-visible:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => setRenaming(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'F2') {
                    e.preventDefault();
                    e.stopPropagation();
                    setRenaming(true);
                  }
                }}
                aria-label={`${section.title}. Press Enter to rename.`}
                className="card-title relative flex h-8 min-w-0 items-center justify-center rounded-md px-3 text-center text-[14px] leading-5 font-semibold hover:bg-surface-2 after:absolute after:-inset-[3px] after:rounded-[9px] after:content-['']"
              >
                <span className="truncate">{section.title}</span>
              </button>
            )}
            {/* Locked decisions 6.1: a section covered by a decision in force carries the lock icon (user, 7 Dec: the word Locked is not needed). */}
            {cover && !renaming && <LockedPill d={cover} />}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {!cover && (
              // Shown on hover, when the section is selected, on keyboard focus, and while its panel is open.
              <LockDecision
                trigger={
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Lock a decision for ${section.title}`}
                    title="Lock a decision for this section"
                    className={cx(
                      'nodrag w-8 px-0 opacity-0 group-hover/sec:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100',
                      selected && 'opacity-100',
                    )}
                  />
                }
                prefill={() => ({ text: section.title, sectionId: id, sectionOnly: true })}
                side="bottom"
                align="end"
              >
                <LockGlyph className="size-4" />
              </LockDecision>
            )}
            <Button size="sm" className="nodrag" disabled={memberIds.length === 0} aria-disabled={canvasLaunchBusy} onClick={(event) => void takeNotes(memberIds, event.currentTarget)}>
              {/* Fix list 3.2: one name for taking notes into a private session, here and on the selection bar. */}
              Explore privately
              <span className="tabular-nums opacity-80">{memberIds.length}</span>
            </Button>
          </span>
        </div>
      </div>
    </>
  );
}

/** "Take cards with you" (PC-1): the server snapshots the notes, then they get this person's reservation dot. */
export async function takeNotes(ids: string[], anchor: HTMLElement, fromOpinionId?: string) {
  const boardId = useStore.getState().boardId;
  if (!boardId || !ids.length) return;
  await openPrivateCanvas(boardId, ids, { anchor, fromOpinionId });
}

// ---------- Reports ----------

export type ReportsNodeType = Node<Record<string, never>, 'reports'>;

export function ReportsNode() {
  return (
    <div className="card-shell w-[360px] p-3 shadow-card">
      <ReportsList />
    </div>
  );
}

/** Approved reports, newest first. On the canvas and in the sidebar's Reports and decisions panel. */
/** plain: rows with dividers in the sidebar instead of cards (user, 7 Dec). The board keeps cards. */
export function ReportsList({ heading: H = 'h2', plain = false }: { heading?: 'h2' | 'h3'; plain?: boolean }) {
  const headingId = useId();
  const reports = useStore((s) => s.reports);
  const boardId = useStore((s) => s.boardId)!;
  const justLanded = useStore((s) => s.justLanded);
  const read = useProfile((s) => s.read);
  const me = useProfile((s) => s.profile?.userId);
  const approved = [...reports].reverse();
  const [ticked, setTicked] = useState<string[]>([]);
  // Fix list 1.3: a click on a report card only selects it. Open report (or a double click) opens it.
  const [picked, setPicked] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const reportIds = ticked.filter((id) => reports.some((report) => report.id === id));
  const isNew = (r: (typeof reports)[number]) => !read.includes(r.id) && r.approvedBy !== me;
  const noteCount = (r: (typeof reports)[number]) => `${r.cardNoteIds.length} ${r.cardNoteIds.length === 1 ? 'note' : 'notes'}`;
  const startDecision = async (reviewReport: boolean) => {
    setStarting(true);
    setError('');
    try {
      const { explorationId } = await api.startDecision(boardId, reportIds);
      void refreshSessions(boardId);
      go({ name: 'canvas', boardId, explorationId, reviewReport });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the session.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <section key={boardId} aria-labelledby={headingId}>
      {/* Same size as the Decisions heading, and below the 15px sidebar panel title (user, 7 Dec). */}
      <H id={headingId} className="card-title mb-3 flex h-8 items-center gap-2 px-1 text-[14px] font-semibold">
        <HugeiconsIcon icon={File02Icon} aria-hidden size={16} />
        Reports <span className="font-normal text-ink-3 tabular-nums">{approved.length}</span>
      </H>
      {/* One report is enough to start a decision (the server takes one or more), so the hint says so. */}
      {!plain && approved.length > 0 && reportIds.length === 0 && (
        <p className="mb-3 px-1 text-[12px] text-ink-3">Tick one or more reports to start a decision.</p>
      )}
      {reportIds.length > 0 && (
        <div className="nodrag mb-3 flex gap-2">
          <Button size="sm" variant="primary" disabled={starting} onClick={() => void startDecision(false)}>Start a decision chat</Button>
          <Button size="sm" disabled={starting} onClick={() => void startDecision(true)}>Draft now</Button>
        </div>
      )}
      {error && <p role="alert" className="mb-2 text-[13px] text-danger">{error}</p>}
      {approved.length === 0 && (
        <p className="rounded-md border border-dashed border-line-strong px-4 py-5 text-[13px] leading-relaxed text-ink-2">
          No reports yet. Take notes into a private session, explore them with the AI, and approve a report. It lands here with your name on it.
        </p>
      )}
      <ul className={cx('flex flex-col', plain ? 'divide-y divide-line' : 'gap-3')}>
        {approved.map((r) => plain ? (
          // Sidebar list: the title (opens the report) and who made it, nothing else (user, 7 Dec).
          // Ticking reports to start a decision stays on the board's Reports block.
          <li
            key={r.id}
            data-testid="report-card"
            className={cx('relative isolate flex flex-col gap-1.5 px-1 py-3', justLanded === r.id && 'just-landed')}
          >
            <p className="line-clamp-3 text-[14px] leading-snug font-semibold text-balance text-ink">
              <button
                type="button"
                aria-label={`Open report ${r.body.title}`}
                onClick={() => {
                  useStore.setState({ justLanded: undefined });
                  go({ name: 'report', boardId, reportId: r.id });
                }}
                className="text-left after:absolute after:inset-0 hover:underline"
              >
                {r.body.title}
              </button>
            </p>
            <ListByline name={r.approvedBy === me ? 'You' : r.approvedByName} color={r.approvedByColor} />
          </li>
        ) : (
          <li key={r.id} className="relative">
            <input
              type="checkbox"
              aria-label={`Select report ${r.body.title}`}
              checked={reportIds.includes(r.id)}
              disabled={starting || (reportIds.length >= 20 && !reportIds.includes(r.id))}
              onChange={(e) => {
                const checked = e.target.checked;
                setTicked((ids) => checked ? [...ids, r.id] : ids.filter((id) => id !== r.id));
              }}
              className="nodrag absolute start-4 top-4 z-10 size-4 accent-accent"
            />
            <div
              onClick={() => setPicked(r.id)}
              onDoubleClick={() => {
                useStore.setState({ justLanded: undefined });
                go({ name: 'report', boardId, reportId: r.id });
              }}
              data-selected={picked === r.id || undefined}
              data-testid="report-card"
              className={cx(
                'nodrag flex w-full cursor-default flex-col gap-2 text-left',
                'card-shell p-3.5',
                justLanded === r.id && 'just-landed',
              )}
            >
              {/* No "Approved report" banner: only approved reports are listed, so it said nothing (review, 7 Dec).
                  One quiet row holds the tick box (positioned over the spacer), New, and the note count. */}
              <span className="flex h-5 items-center gap-2">
                <span aria-hidden className="w-4 shrink-0" />
                {isNew(r) && <Badge>New</Badge>}
                <span className="ml-auto text-[12px] whitespace-nowrap text-ink-3">{noteCount(r)}</span>
              </span>
              <span className="flex flex-col gap-2">
                <span className="text-[15px] leading-snug font-semibold text-balance text-ink">{r.body.title}</span>
                <span className="line-clamp-3 text-[13px] leading-relaxed text-ink-2">{r.body.summary}</span>
                <span className="flex items-center justify-between gap-2 pt-1">
                  <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-ink-3">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: r.approvedByColor }} />
                    From {r.approvedBy === me ? 'you' : r.approvedByName}
                  </span>
                  {/* The white secondary button, not a text link (user, 10 Dec). */}
                  <Button
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      useStore.setState({ justLanded: undefined });
                      go({ name: 'report', boardId, reportId: r.id });
                    }}
                    aria-label={`Open report ${r.body.title}`}
                    className="nodrag"
                  >
                    Open report
                  </Button>
                </span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Decision ----------

export type DecisionNodeType = Node<Record<string, never>, 'decision'>;

export function DecisionNode() {
  return (
    <div className="card-shell nodrag w-[340px] p-3 shadow-card [&_h2]:flex [&_h2]:h-8 [&_h2]:items-center [&_h2]:px-1 [&_h2]:text-[14px]">
      <DecisionCard />
    </div>
  );
}

function ProblemNode({ selected }: NodeProps) {
  const boardId = useStore((s) => s.boardId);
  const kind = useStore((s) => s.meta.kind);
  const viewer = useProfile((s) => s.profile?.userId);
  const starter = kind === 'blank';
  return (
    <div className={cx('relative', starter && 'card-shell shadow-card')} data-card-treatment={starter ? 'setup' : undefined}>
      {starter ? (
        <section aria-labelledby="board-setup-label">
          <h2 id="board-setup-label" className="card-banner">
            <HugeiconsIcon icon={Layout01Icon} aria-hidden size={18} />
            Board setup
          </h2>
          <div className="card-inset overflow-hidden">
            <ProblemField starter />
            {boardId && viewer && <StarterContext key={`${viewer}:${boardId}`} storageKey={`starter-context:${viewer}:${boardId}`} />}
          </div>
        </section>
      ) : (
        <ProblemField />
      )}
      {selected && (
        // The setup card is a fixed-size shell, so it gets an outline that follows its shape, with no resize handles.
        <div aria-hidden className={cx('problem-card-selection', starter && 'rounded-card-shell')}>
          {!starter && (
            <>
              <span className="top-0 left-0" />
              <span className="top-0 left-full" />
              <span className="top-full left-0" />
              <span className="top-full left-full" />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export const nodeTypes = {
  problem: ProblemNode,
  sticky: StickyNode,
  section: SectionNode,
  reports: ReportsNode,
  decision: DecisionNode,
};
