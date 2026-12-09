import { Dialog } from '@base-ui/react/dialog';
import { Alert02Icon, ArrowRight01Icon, ScanIcon, StickyNote01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ApprovedSession, MeetingDraftView, MeetingReview, NoteKind, Passage } from '../../shared/meeting-schema.ts';
import { meetingProblem } from '../../shared/meeting-schema.ts';
import { LockGlyph, shorten } from '../canvas/LockPanel.tsx';
import { KIND_COLOR } from '../../shared/session-layout.ts';
import { groupSteps } from '../../shared/next-steps.ts';
import { approveSession, discardDraft, saveDraftReview } from '../lib/meeting.ts';
import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { AttentionCard } from '../ui/AttentionCard.tsx';
import { ScrollArea } from '../ui/ScrollArea.tsx';
import { cx } from '../ui/cx.ts';
import { appliedLine, applyDraftChanges, type DraftChange, type DraftChatTurn, type DraftItems } from '../../shared/draft-chat.ts';
import { DraftChat, type DraftApplied } from './DraftChat.tsx';

/*
  Meeting addendum 3.4: review the session the AI drafted from a meeting. Modelled on DraftSheet:
  same dialog, Escape closes and focus goes back. Nothing reaches the board until "Add to board".
*/

type EditNote = MeetingReview['sections'][number]['notes'][number] & { passages: Passage[] };
type EditDecision = MeetingReview['decisions'][number] & { passages: Passage[] };
type EditSection = { title: string; notes: EditNote[] };

const KIND_LABEL: Record<NoteKind, string> = { idea: 'Idea', question: 'Question', decision: 'Decision' };

function fromDraft(d: MeetingDraftView): EditSection[] {
  return d.sections.map((s) => ({ title: s.title, notes: s.notes.map((n) => ({ ...n, on: true })) }));
}

/**
  Next steps are notes too, written as "Owner: task". Many of them split by work area into their own
  sections, "Next steps: Website" and so on (user, 6 Dec); a few stay as one "Next steps".
*/
function stepsOf(d: MeetingDraftView): EditSection[] {
  return groupSteps(d.nextSteps ?? []).map((g) => ({
    title: g.title,
    notes: g.steps.map((x) => ({ text: x.owner ? `${x.owner}: ${x.text}` : x.text, kind: 'idea', sourceIds: x.sourceIds, passages: x.passages, on: true })),
  }));
}

function withoutPassages<T extends { passages: Passage[] }>({ passages, ...item }: T) {
  return item;
}

function reviewFor(
  sections: EditSection[], steps: EditSection[], decisions: EditDecision[],
  problem: string, useProblem: boolean, extraAdded: boolean, chat: DraftChatTurn[],
): MeetingReview {
  const strip = (groups: EditSection[]) => groups.map((group) => ({ title: group.title, notes: group.notes.map(withoutPassages) }));
  return { sections: strip(sections), steps: strip(steps), decisions: decisions.map(withoutPassages), problem, useProblem, extraAdded, ...(chat.length ? { chat } : {}) };
}

/** What the draft chat sees and changes: titles, note text and ticks, in the order the sheet shows them. */
function itemsOf(steps: EditSection[], sections: EditSection[], decisions: EditDecision[]): DraftItems {
  const group = (g: EditSection) => ({ title: g.title, notes: g.notes.map((n) => ({ text: n.text, on: n.on, kind: n.kind })) });
  return { steps: steps.map(group), sections: sections.map(group), decisions: decisions.map((d) => ({ text: d.text, on: d.on })) };
}

/** A note the Agent added in the draft chat: no source passage behind it. */
const agentNote = (text: string, kind: 'idea' | 'question'): EditNote => ({ text, kind, sourceIds: [], conflictsWith: null, on: true, passages: [] });

function initialReview(draft: MeetingDraftView, saved?: MeetingReview) {
  if (!saved) return {
    sections: fromDraft(draft),
    steps: stepsOf(draft),
    decisions: (draft.decisions ?? []).map((d) => ({ ...d, on: true, lockSection: d.sectionIndex !== null })),
    problem: meetingProblem(draft),
    useProblem: true,
    extraAdded: false,
    chat: [] as DraftChatTurn[],
  };
  const notes = [...draft.sections, ...(draft.moreTopics ?? [])].flatMap((group) => group.notes);
  const passages = new Map([...notes, ...(draft.decisions ?? []), ...(draft.nextSteps ?? [])]
    .flatMap((item) => item.passages).map((passage) => [passage.id, passage]));
  const attach = <T extends { sourceIds: string[] }>(item: T) => ({
    ...item,
    passages: item.sourceIds.flatMap((id) => passages.get(id) ?? []),
  });
  const groups = (items: MeetingReview['sections']) => items.map((group) => ({ ...group, notes: group.notes.map(attach) }));
  return { ...saved, sections: groups(saved.sections), steps: groups(saved.steps), decisions: saved.decisions.map(attach), chat: saved.chat ?? [] };
}

export function MeetingSheet({ viewCentre, onPlaced }: { viewCentre: () => { x: number; y: number }; onPlaced: (ids: string[]) => void }) {
  const sheet = useStore((s) => s.meetingSheet);
  const build = useStore((s) => (s.meetingSheet ? s.meetingBuilds[s.meetingSheet.sourceId] : undefined));
  const chip = useStore((s) => s.chips.find((c) => c.id === s.meetingSheet?.chipId));
  const boardTitle = useStore((s) => s.meta.title);
  const boardProblem = useStore((s) => s.problem);
  const ready = build?.status === 'ready' ? build : null;
  const open = Boolean(sheet && ready);
  // Base UI retains the popup during exit. Keep its layout and focus target through that transition.
  const [lastSheet, setLastSheet] = useState(sheet);
  if (sheet && sheet !== lastSheet) setLastSheet(sheet);
  const presentation = sheet ?? lastSheet;
  const research = Boolean(presentation?.chipId.startsWith('research:'));
  const trigger = presentation?.trigger;

  const [sections, setSections] = useState<EditSection[]>([]);
  const [useProblem, setUseProblem] = useState(true);
  const [problem, setProblem] = useState('');
  const [decisions, setDecisions] = useState<EditDecision[]>([]);
  const [steps, setSteps] = useState<EditSection[]>([]);
  // Topics that did not fit the draft (design review, 5 Dec): named here, added only when asked.
  const [extraAdded, setExtraAdded] = useState(false);
  const [pending, setPending] = useState<'save' | 'discard' | null>(null);
  const [saveError, setSaveError] = useState('');
  const [chat, setChat] = useState<DraftChatTurn[]>([]);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const baseline = useRef('');
  // The draft chat reads and changes the rows as they are when its answer lands, not when it asked.
  const rows = useRef({ steps, sections, decisions });
  rows.current = { steps, sections, decisions };
  const inForce = useStore((s) => s.decisions);
  const boardId = useStore((s) => s.boardId);
  // The draft chat's changes, applied to the rows as they are when its answer lands. Undo puts the
  // rows back while nothing else has changed since; a hand edit after the answer ends its Undo.
  const applyChanges = (changes: DraftChange[]): DraftApplied => {
    const before = rows.current;
    const r = applyDraftChanges(before, changes, agentNote);
    const line = appliedLine(r);
    if (!line) return { line: '' };
    setSteps(r.items.steps);
    setSections(r.items.sections);
    setDecisions(r.items.decisions);
    return {
      line,
      stale: () => rows.current.steps !== r.items.steps || rows.current.sections !== r.items.sections || rows.current.decisions !== r.items.decisions,
      undo: () => {
        setSteps(before.steps);
        setSections(before.sections);
        setDecisions(before.decisions);
      },
    };
  };
  useEffect(() => {
    if (!ready) return;
    const initial = initialReview(ready.draft, ready.review);
    setSections(initial.sections);
    setSteps(initial.steps);
    setExtraAdded(initial.extraAdded);
    setDecisions(initial.decisions);
    setProblem(initial.problem);
    setUseProblem(initial.useProblem);
    setChat(initial.chat);
    setSaveError('');
    baseline.current = JSON.stringify(reviewFor(initial.sections, initial.steps, initial.decisions, initial.problem, initial.useProblem, initial.extraAdded, initial.chat));
  }, [ready?.draftId]); // eslint-disable-line react-hooks/exhaustive-deps

  const tickedNotes = useMemo(() => sections.reduce((a, s) => a + s.notes.filter((n) => n.on && n.text.trim()).length, 0), [sections]);
  const tickedSteps = steps.reduce((a, g) => a + g.notes.filter((n) => n.on && n.text.trim()).length, 0);
  const tickedStepGroups = steps.filter((g) => g.notes.some((n) => n.on && n.text.trim())).length;
  const ticked = tickedNotes + tickedSteps;
  const moreTopics = extraAdded ? [] : (ready?.draft.moreTopics ?? []);
  const morePoints = moreTopics.reduce((a, t) => a + t.notes.length, 0);
  // Points cut from a section go back into that section; other topics become new sections.
  const addMoreTopics = () => {
    setSections((ss) => {
      const next = ss.map((s) => ({ ...s, notes: [...s.notes] }));
      for (const t of moreTopics) {
        const notes = t.notes.map((n) => ({ ...n, on: true }));
        const same = next.find((s) => s.title.trim().toLowerCase() === t.title.trim().toLowerCase());
        if (same) same.notes.push(...notes);
        else next.push({ title: t.title, notes });
      }
      return next;
    });
    setExtraAdded(true);
  };
  const tickedDecisions = decisions.filter((d) => d.on && d.text.trim()).length;
  const conflicts = sections.reduce((a, s) => a + s.notes.filter((n) => n.on && n.conflictsWith).length, 0);
  const conflictText = (id: string | null | undefined) => (id ? inForce.find((d) => d.id === id && d.status === 'locked')?.text : undefined);
  const tickedSections = sections.filter((s) => s.notes.some((n) => n.on && n.text.trim())).length;
  const showProblem = Boolean(ready) && !boardProblem.trim();

  const close = async () => {
    if (pending || !sheet || !ready) return;
    const review = reviewFor(sections, steps, decisions, problem, useProblem, extraAdded, chat);
    if (JSON.stringify(review) === baseline.current) {
      useStore.setState({ meetingSheet: undefined });
      return;
    }
    setPending('save');
    setSaveError('');
    try {
      await saveDraftReview(sheet.sourceId, ready.draftId, review);
      if (useStore.getState().meetingSheet === sheet) useStore.setState({ meetingSheet: undefined });
    } catch {
      setSaveError('Could not save your edits. They are still here. Try closing again.');
    } finally {
      setPending(null);
    }
  };

  const discard = async () => {
    if (pending || !sheet || !ready) return;
    setPending('discard');
    setSaveError('');
    try {
      await discardDraft(sheet.sourceId, ready.draftId);
    } catch {
      setSaveError('Could not discard the draft. Try again.');
    } finally {
      setPending(null);
    }
  };

  const add = () => {
    if (!sheet || !ready || !(ticked || tickedDecisions)) return;
    // Design review, 5 Dec: one checkbox per decision. Ticked decisions start locked; unticked ones are left out.
    const picked = decisions.filter((d) => d.on && d.text.trim());
    const all = sections.map((s) => ({ title: s.title.trim() || 'Untitled section', notes: s.notes.filter((n) => n.on && n.text.trim()).map((n) => ({ text: n.text.trim(), kind: n.kind, sourceIds: n.sourceIds })) }));
    for (const g of steps) {
      const pickedSteps = g.notes.filter((n) => n.on && n.text.trim()).map((n) => ({ text: n.text.trim(), kind: n.kind, sourceIds: n.sourceIds }));
      if (pickedSteps.length) all.push({ title: g.title.trim() || 'Next steps', notes: pickedSteps });
    }
    const kept = all.map((s, i) => ({ s, i })).filter((x) => x.s.notes.length);
    const approved: ApprovedSession = {
      title: ready.draft.title,
      problem: showProblem && useProblem && problem.trim() ? problem.trim().slice(0, 300) : null,
      sections: kept.map((x) => x.s),
      decisions: picked
        .map((d) => {
          const at = d.lockSection && d.sectionIndex !== null ? kept.findIndex((x) => x.i === d.sectionIndex) : -1;
          return { text: d.text.trim().slice(0, 300), reasons: d.reasons.trim().slice(0, 500), sectionIndex: at >= 0 ? at : null };
        }),
    };
    const placed = approveSession(sheet.sourceId, sheet.chipId, ready.draftId, approved, viewCentre());
    if (placed) onPlaced(placed.ids);
  };

  const title = research ? 'Board draft' : `Session from ${chip?.title || 'the meeting'}`;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) void close(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-ink/25 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup
          initialFocus={research ? titleRef : undefined}
          finalFocus={() => (trigger?.isConnected ? trigger : true)}
          className={cx(
            'fixed z-50 flex flex-col bg-bg outline-none',
            research
              ? 'inset-0 transition-opacity duration-200 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none'
              : 'sheet inset-y-0 right-0 w-[min(1100px,96vw)] border-l border-line shadow-raised',
          )}
        >
          <div className={cx('flex items-center justify-between gap-4 border-b border-line py-4', research ? 'shrink-0 px-4 sm:px-8' : 'px-8')}>
            <Dialog.Title ref={titleRef} tabIndex={research ? -1 : undefined} className="min-w-0 truncate text-[15px] font-semibold outline-none">
              {title}
            </Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" size="sm" disabled={Boolean(pending)} />}>{pending === 'save' ? 'Saving…' : 'Close'}</Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Review the notes and sections the AI drafted from your sources. Untick or edit anything, then add it to the board.</Dialog.Description>

          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <ScrollArea className="min-w-0 flex-1" label="Session draft">
            {ready && (
              <div inert={Boolean(pending)} className={cx('mx-auto flex max-w-[680px] flex-col gap-8 py-6', research ? 'px-4 sm:px-8' : 'px-8')}>
                {/* Design review, 5 Dec: one screen to decide on. Groups are folded; open one to check it.
                    Order set by the user, 6 Dec: Problem, Notes, Decisions, points that did not fit, then the AI note.
                    Warnings stay at the top so they are seen before adding. */}
                {(conflicts > 0 || ready.coverage.truncated) && (
                  <div className="flex flex-col gap-1">
                    {conflicts > 0 && (
                      <p className="text-[13px] text-warning">
                        {conflicts} {conflicts === 1 ? 'note goes' : 'notes go'} against locked decisions.
                      </p>
                    )}
                    {ready.coverage.truncated && (research ? (
                      ready.coverage.shortenedSources?.length ? (
                        <ul className="flex flex-col gap-1 text-[13px] text-warning">
                          {ready.coverage.shortenedSources.map((source, index) => (
                            <li key={index}>{source.totalCharacters === undefined
                              ? `Used ${source.usedCharacters.toLocaleString()} characters from the saved excerpt of “${source.title}”.`
                              : `Used the first ${source.usedCharacters.toLocaleString()} of ${source.totalCharacters.toLocaleString()} characters from “${source.title}”.`}</li>
                          ))}
                        </ul>
                      ) : <p className="text-[13px] text-warning">Only the beginning of some sources was used in this draft.</p>
                    ) : (
                      <p className="text-[13px] text-warning">
                        Covered the first {ready.coverage.covered} of {ready.coverage.total} parts of the meeting.
                      </p>
                    ))}
                  </div>
                )}
                {showProblem && (
                  <section aria-labelledby="draft-problem" className="flex flex-col gap-2">
                    <SectionHeading id="draft-problem" icon={<HugeiconsIcon icon={ScanIcon} aria-hidden size={18} strokeWidth={1.75} />}>
                      Problem
                    </SectionHeading>
                    <textarea
                      aria-label="Problem statement"
                      value={problem}
                      disabled={!useProblem}
                      onChange={(e) => setProblem(e.target.value)}
                      maxLength={300}
                      rows={1}
                      className="-mx-2 w-[calc(100%+16px)] cursor-text resize-none [field-sizing:content] rounded-md bg-transparent px-2 py-1 text-[22px] leading-tight font-semibold tracking-[-0.01em] text-balance text-ink outline-none disabled:cursor-default disabled:text-ink-3"
                    />
                    <label className="flex items-center gap-2 text-[13px] text-ink-2">
                      <input type="checkbox" checked={useProblem} onChange={(e) => setUseProblem(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
                      Use as the board's problem
                    </label>
                  </section>
                )}

                <section aria-labelledby="draft-notes" className="flex flex-col gap-2">
                  <SectionHeading
                    id="draft-notes"
                    icon={<HugeiconsIcon icon={StickyNote01Icon} aria-hidden size={18} strokeWidth={1.75} />}
                    count={`${ticked} in ${tickedSections + tickedStepGroups} ${tickedSections + tickedStepGroups === 1 ? 'section' : 'sections'}`}
                  >
                    Notes
                  </SectionHeading>
                  <div className="flex flex-col divide-y divide-line border-y border-line">
                    {steps.map((g, gi) => (
                      <Group
                        key={`step-${gi}`}
                        title={g.title}
                        onTitle={(t) => setSteps((gs) => gs.map((x, i) => (i === gi ? { ...x, title: t } : x)))}
                        notes={g.notes}
                        onNotes={(f) => setSteps((gs) => gs.map((x, i) => (i === gi ? { ...x, notes: f(x.notes) } : x)))}
                        conflictText={conflictText}
                      />
                    ))}
                    {sections.map((sec, si) => (
                      <Group
                        key={si}
                        title={sec.title}
                        onTitle={(t) => setSections((ss) => ss.map((x, i) => (i === si ? { ...x, title: t } : x)))}
                        notes={sec.notes}
                        onNotes={(f) => setSections((ss) => ss.map((x, i) => (i === si ? { ...x, notes: f(x.notes) } : x)))}
                        conflictText={conflictText}
                      />
                    ))}
                  </div>
                </section>

                {decisions.length > 0 && (
                  <section aria-labelledby="draft-decisions" className="flex flex-col gap-2">
                    <SectionHeading id="draft-decisions" icon={<LockGlyph className="size-[18px]" />} count={tickedDecisions === decisions.length ? decisions.length : `${tickedDecisions} of ${decisions.length}`}>
                      Decisions
                    </SectionHeading>
                    <p className="text-[13px] text-ink-2">Each one is locked when you add it.</p>
                    <ul className="flex flex-col">
                      {decisions.map((d, i) => (
                        <DecisionRow
                          key={i}
                          d={d}
                          against={conflictText(d.conflictsWith)}
                          onChange={(p) => setDecisions((ds) => ds.map((x, j) => (j === i ? { ...x, ...p } : x)))}
                          label={`decision ${i + 1}`}
                        />
                      ))}
                    </ul>
                  </section>
                )}

                {/* Points that did not fit come after everything the draft already holds (user order, 6 Dec). */}
                {moreTopics.length > 0 && (
                  <AttentionCard title={`${morePoints} more ${morePoints === 1 ? 'point' : 'points'} outside the sections`} icon={Alert02Icon} tone="warning">
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-[13px] leading-normal text-ink-2 text-pretty">
                        From {moreTopics.map((t) => t.title).join(', ')}.
                      </p>
                      <Button size="sm" className="shrink-0" onClick={addMoreTopics}>
                        Add {morePoints === 1 ? 'it' : 'them'}
                      </Button>
                    </div>
                  </AttentionCard>
                )}

                <p className="text-[13px] leading-normal text-ink-2 text-pretty">
                  Drafted by AI from your sources. Only you see it until you add it.
                  {!boardTitle && <> The board will be called “{ready.draft.title}”.</>}
                </p>
              </div>
            )}
          </ScrollArea>
          {ready && boardId && (
            <DraftChat
              draftId={ready.draftId}
              boardId={boardId}
              turns={chat}
              onTurns={setChat}
              disabled={Boolean(pending)}
              className={research ? 'max-md:max-h-[50%]' : undefined}
              items={() => itemsOf(rows.current.steps, rows.current.sections, rows.current.decisions)}
              applyChanges={applyChanges}
            />
          )}
          </div>

          {saveError && <p role="alert" className="px-8 pb-3 text-[13px] text-danger">{saveError}</p>}
          <footer className={cx('flex items-center justify-between border-t border-line bg-surface py-4', research ? 'shrink-0 gap-x-4 gap-y-2 px-4 max-sm:flex-wrap sm:px-8' : 'gap-4 px-8')}>
            <p className="text-[13px] text-ink-2" aria-live="polite">
              {ticked || tickedDecisions
                ? `Adds ${ticked} ${ticked === 1 ? 'note' : 'notes'}${tickedDecisions ? ` and locks ${tickedDecisions} ${tickedDecisions === 1 ? 'decision' : 'decisions'}` : ''}. Undo takes it all back.`
                : 'Tick at least one note to add.'}
            </p>
            <div className={cx('flex gap-2', research && 'ms-auto shrink-0')}>
              <Button disabled={!ready || Boolean(pending)} onClick={() => void discard()}>
                {pending === 'discard' ? 'Discarding…' : 'Discard'}
              </Button>
              <Button variant="primary" disabled={Boolean(pending) || (!ticked && !tickedDecisions)} onClick={add}>
                Add to board
              </Button>
            </div>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** One heading style for every part of the sheet: icon, name, then a quiet count. */
function SectionHeading({ id, icon, count, children }: { id: string; icon: ReactNode; count?: ReactNode; children: ReactNode }) {
  return (
    <h3 id={id} className="flex items-center gap-2 text-[15px] font-semibold text-ink">
      <span className="flex shrink-0 text-ink-2">{icon}</span>
      {children}
      {count !== undefined && <span className="text-[13px] font-normal text-ink-3 tabular-nums">{count}</span>}
    </h3>
  );
}

function Passages({ passages }: { passages: Passage[] }) {
  return (
    <ul className="flex flex-col gap-1.5 rounded-sm border border-line bg-surface-2 px-2.5 py-2">
      {passages.map((p) => (
        <li key={p.id} className="text-[12px] leading-relaxed text-ink-2">
          {p.sourceTitle && <span className="block font-medium text-ink">{p.sourceTitle}</span>}
          {p.speaker && <span className="font-semibold text-ink">{p.speaker}: </span>}
          {p.text}
        </li>
      ))}
    </ul>
  );
}

/** Locked decisions 8.3: a flag, not a block. The item can still be added. */
function Against({ text }: { text?: string }) {
  if (!text) return null;
  return <p className="text-[12px] font-medium text-warning">Goes against: {shorten(text, 90)}</p>;
}

/** Hide "From the meeting" when the note just repeats its source line: it would show the same words again. */
const words = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2);
function adds(text: string, passages: Passage[]) {
  const src = new Set(words(passages.map((p) => p.text).join(' ')));
  const mine = words(text);
  return mine.length > 0 && mine.filter((w) => src.has(w)).length / mine.length < 0.8;
}

/** Plain text that turns into a box when clicked, so the sheet reads as a draft, not a form. */
function EditableText({ value, onChange, label, max, className, fit, empty = 'Empty' }: { value: string; onChange: (v: string) => void; label: string; max: number; className?: string; fit?: boolean; empty?: string }) {
  const [editing, setEditing] = useState(false);
  const shown = useRef<HTMLButtonElement>(null);
  // Back to the text, so the keyboard keeps its place.
  const done = () => {
    setEditing(false);
    requestAnimationFrame(() => shown.current?.focus());
  };
  if (editing)
    return (
      <textarea
        autoFocus
        aria-label={label}
        value={value}
        maxLength={max}
        rows={1}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
            e.preventDefault();
            e.stopPropagation();
            done();
          }
        }}
        className={cx(fit ? 'min-w-[12ch] max-w-full' : 'w-full', 'resize-none [field-sizing:content] rounded-sm border border-transparent bg-transparent px-1 py-0.5 leading-snug text-ink outline-none', className)}
      />
    );
  return (
    <button ref={shown} type="button" aria-label={`Edit ${label}`} onClick={() => setEditing(true)} className={cx(fit ? 'min-w-0 max-w-full truncate' : 'w-full', 'cursor-text rounded-sm border border-transparent px-1 py-0.5 text-left leading-snug text-ink', className)}>
      {value || <span className="text-ink-3">{empty}</span>}
    </button>
  );
}

function Source({ passages }: { passages: Passage[] }) {
  const [open, setOpen] = useState(false);
  const titles = [...new Set(passages.flatMap((passage) => passage.sourceTitle ?? []))];
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-0.5 self-start px-1 text-[12px] text-ink-2">
        <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={14} strokeWidth={1.5} className={cx('transition-transform motion-reduce:transition-none', open && 'rotate-90')} />
        <span className="min-w-0 text-start break-words">{titles.length ? `View ${titles.join(' and ')}` : 'From the meeting'}</span>
      </button>
      {open && <Passages passages={passages} />}
    </>
  );
}

function DecisionRow({ d, against, onChange, label }: { d: EditDecision; against?: string; onChange: (p: Partial<EditDecision>) => void; label: string }) {
  return (
    <li className={cx('flex gap-2.5 py-1.5', !d.on && 'opacity-60')}>
      <input type="checkbox" checked={d.on} onChange={(e) => onChange({ on: e.target.checked })} aria-label={`Include ${label}`} className="mt-1.5 size-4 shrink-0 accent-[var(--color-accent)]" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <EditableText value={d.text} onChange={(text) => onChange({ text })} label={`text of ${label}`} max={300} className="text-[14px]" />
        <Against text={against} />
        {adds(d.text, d.passages) && <Source passages={d.passages} />}
      </div>
    </li>
  );
}

function NoteRow({ n, onChange, label, against }: { n: EditNote; onChange: (p: Partial<EditNote>) => void; label: string; against?: string }) {
  return (
    <li className={cx('flex gap-2.5 py-1', !n.on && 'opacity-60')}>
      <input type="checkbox" checked={n.on} onChange={(e) => onChange({ on: e.target.checked })} aria-label={`Include ${label}`} className="mt-1.5 size-4 shrink-0 accent-[var(--color-accent)]" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-start gap-1.5">
          <EditableText value={n.text} onChange={(text) => onChange({ text })} label={`text of ${label}`} max={220} className="text-[14px]" />
          {/* Only questions are marked: everything else is an ordinary note (design review, 5 Dec). */}
          {n.kind === 'question' && (
            <span className="mt-1 shrink-0 rounded-sm border border-ink/10 px-1.5 py-0.5 text-[11px] font-semibold text-ink" style={{ background: `var(--color-paper-${KIND_COLOR.question})` }}>
              {KIND_LABEL.question}
            </span>
          )}
        </div>
        <Against text={against} />
        {adds(n.text, n.passages) && <Source passages={n.passages} />}
      </div>
    </li>
  );
}

/** One folded group: a tick for the whole group, its title and count; open it to check single notes. */
function Group({
  title,
  onTitle,
  notes,
  onNotes,
  conflictText,
}: {
  title: string;
  onTitle?: (t: string) => void;
  notes: EditNote[];
  onNotes: (f: (ns: EditNote[]) => EditNote[]) => void;
  conflictText: (id: string | null | undefined) => string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const on = notes.filter((n) => n.on).length;
  const all = on === notes.length;
  return (
    <section aria-label={title} className="flex flex-col py-1.5">
      <div className="flex items-center gap-2.5">
        <input
          type="checkbox"
          checked={all}
          ref={(el) => {
            if (el) el.indeterminate = on > 0 && !all;
          }}
          onChange={(e) => onNotes((ns) => ns.map((n) => ({ ...n, on: e.target.checked })))}
          aria-label={`Include all of ${title}`}
          className="size-4 shrink-0 accent-[var(--color-accent)]"
        />
        {/* Chevron on its own, with a 32px target, so opening a group never starts a rename (6 Dec). */}
        <button
          type="button"
          aria-expanded={open}
          aria-label={`Show notes in ${title || 'Untitled section'}`}
          onClick={() => setOpen((o) => !o)}
          className="-mx-1.5 flex size-8 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink"
        >
          <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={16} strokeWidth={1.75} className={cx('transition-transform motion-reduce:transition-none', open && 'rotate-90')} />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {onTitle ? (
            <EditableText fit value={title} onChange={onTitle} label={`name of ${title || 'Untitled section'}`} max={40} empty="Untitled section" className="text-[14px] font-medium" />
          ) : (
            <span className="truncate px-1 text-[14px] font-medium text-ink">{title || 'Untitled section'}</span>
          )}
          <span className="shrink-0 text-[13px] text-ink-3 tabular-nums">
            {on === notes.length ? notes.length : `${on} of ${notes.length}`}
          </span>
        </div>
      </div>
      {open && (
        <div className="flex flex-col pb-2 pl-[26px]">
          <ul className="flex flex-col">
            {notes.map((n, i) => (
              <NoteRow
                key={i}
                n={n}
                onChange={(p) => onNotes((ns) => ns.map((x, j) => (j === i ? { ...x, ...p } : x)))}
                label={`${title}, note ${i + 1}`}
                against={conflictText(n.conflictsWith)}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
