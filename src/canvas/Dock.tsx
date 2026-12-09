import { AiChat02Icon, ArrowRight01Icon, Attachment01Icon, BubbleChatIcon, Cancel01Icon, File02Icon, FullScreenIcon, MoreHorizontalIcon, ScanIcon, SidebarLeftIcon, Target02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type HugeiconsIconProps } from '@hugeicons/react';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Menu } from '@base-ui/react/menu';
import type { ContextChip } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { board } from '../lib/board.ts';
import { useProfile } from '../lib/profile.ts';
import { go } from '../lib/router.ts';
import { useStore } from '../store.ts';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { Tooltip } from '../ui/Tooltip.tsx';
import { cx } from '../ui/cx.ts';
import { removeMeetingChip } from '../lib/meeting.ts';
import { BoardDraftFeedback, ReviewBoardDraft, useContextDrafts } from './BuildFromContext.tsx';
import { MeetingChipOwner } from './MeetingContext.tsx';
import { ContextComposer } from './ContextComposer.tsx';
import { ReportsList, takeNotes } from './nodes.tsx';
import { DecisionCard, ListByline } from '../screens/DecisionCard.tsx';
import { isNoteLock } from '../../shared/decision-schema.ts';
import { LockGlyph } from './LockPanel.tsx';
import { ProblemField } from './ProblemField.tsx';
import { AgentPanel } from './AgentPanel.tsx';
import { NewSessionButton, SessionHeading, SessionHistoryMenu } from './SessionName.tsx';
import { openPrivateCanvas, useCanvasLaunchBusy } from '../lib/private-canvas.ts';
import { animateSidebar } from '../lib/sidebar-motion.ts';
import { ContextIcon, sourceLine } from './ContextIcon.tsx';
import { useAgent } from '../lib/agent.ts';
import { refreshSessions, usePrivateSessions } from '../lib/sessions.ts';

/*
  Left sidebar, Figma style (user request, 25 Nov): an icon rail, and a panel beside it.
  Overview holds the problem and the person's own
  private canvases ("Your sessions"). Context (CX), AI ideas (BP) and the private Answer (SN)
  moved here from the bottom toolbar. Clicking the open tab, or the fold button, leaves the
  rail only. Panels stay mounted while hidden, so the ideas tray and a half-typed context
  entry survive.
*/

export type DockTab = 'board' | 'context' | 'ideas' | 'answer' | 'agent' | 'reports';

const FocusIcon = ScanIcon.filter(([, path]) => path.d !== 'M6 12H18');

const PANELS: { id: DockTab; label: string; icon: HugeiconsIconProps['icon'] }[] = [
  { id: 'board', label: 'Overview', icon: FocusIcon },
  { id: 'context', label: 'Context', icon: Attachment01Icon },
  // One AI tab (user request, 25 Nov): ask for ideas, or tell it what to do with the board. It is the
  // agent panel, with the private idea cards inside. Its open state lives in src/lib/agent.ts.
  { id: 'agent', label: 'Agent', icon: AiChat02Icon },
  // Reports and Decisions also live on the canvas; this tab reaches them from anywhere (user request, 6 Dec).
  { id: 'reports', label: 'Reports and decisions', icon: File02Icon },
  { id: 'answer', label: 'Answer', icon: BubbleChatIcon },
];

// The sidebar panel can be dragged wider (user request, 25 Nov). Remembered in this browser.
const PANEL_WIDTH_KEY = 'sidebar-width';
const PANEL_MIN = 260;
const PANEL_MAX = 640;
const PANEL_DEFAULT = 300;
const clampWidth = (w: number) => Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, w)));
function readPanelWidth() {
  try {
    const v = Number(localStorage.getItem(PANEL_WIDTH_KEY));
    return v ? clampWidth(v) : PANEL_DEFAULT;
  } catch {
    return PANEL_DEFAULT;
  }
}

/** A thin handle on the panel's right edge: drag it, or focus it and use the arrow keys. Double-click resets. */
function ResizeHandle({ width, onChange }: { width: number; onChange: (w: number) => void }) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the sidebar"
      aria-valuemin={PANEL_MIN}
      aria-valuemax={PANEL_MAX}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize"
      onPointerDown={(e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startW = width;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        setDragging(true);
        const move = (ev: PointerEvent) => onChange(startW + ev.clientX - startX);
        const up = () => {
          setDragging(false);
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      }}
      onDoubleClick={() => onChange(PANEL_DEFAULT)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 40 : 16;
        if (e.key === 'ArrowRight') onChange(width + step);
        else if (e.key === 'ArrowLeft') onChange(width - step);
        else return;
        e.preventDefault();
      }}
      className={cx(
        'group absolute top-0 -right-1.5 z-20 flex h-full w-3 cursor-col-resize justify-center outline-none',
        dragging && '[&>span]:bg-accent',
      )}
    >
      <span aria-hidden className="h-full w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-line-strong keys:group-focus-visible:bg-accent" />
    </div>
  );
}

const selectPanel = (v: DockTab, { toggle = true } = {}) => animateSidebar(() => {
  const s = useStore.getState();
  const agentOn = useAgent.getState().open;
  const activeTab = agentOn || s.dock === 'ideas' || (s.dock === 'answer' && !s.opinion) ? 'agent' : s.dock;
  if (s.dockOpen && activeTab === v) {
    if (toggle) useStore.setState({ dockOpen: false });
  } else if (v === 'agent') {
    useAgent.setState((a) => ({ open: true, toast: false, focusTick: a.focusTick + 1 }));
    useStore.setState({ dockOpen: true });
  } else {
    useAgent.setState({ open: false });
    useStore.setState({ dock: v, dockOpen: true });
  }
});

export function SidebarRail({ tab, onSelect, controls }: { tab?: DockTab; onSelect: (tab: DockTab) => void; controls?: string }) {
  const opinion = useStore((s) => s.opinion);
  const chipCount = useStore((s) => s.chips.length);
  const boardId = useStore((s) => s.boardId);
  const sessionCount = usePrivateSessions(boardId).length;
  return (
    <nav aria-label="Sidebar panels" className="flex w-14 shrink-0 flex-col items-center gap-1 border-e border-line bg-surface py-3">
      {PANELS.filter((p) => p.id !== 'answer' || opinion).map(({ id, label, icon }) => {
        const on = tab === id;
        const count = id === 'context' ? chipCount : id === 'board' ? sessionCount : 0;
        const name = !controls && on && id === 'agent' ? 'Minimise Agent chat' : label;
        return (
          <Tooltip key={id} label={count ? `${name} (${count})` : name} side="right">
            <button
              type="button"
              data-panel-button={id}
              onClick={() => onSelect(id)}
              aria-expanded={controls ? on : undefined}
              aria-controls={controls}
              aria-current={!controls && on ? 'page' : undefined}
              aria-label={count ? `${name}, ${count} ${count === 1 ? 'item' : 'items'}` : name}
              className="pressable key-latch sidebar-panel-button relative flex size-10 items-center justify-center rounded-[10px]"
            >
              <HugeiconsIcon icon={icon} aria-hidden size={20} strokeWidth={on ? 2 : 1.7} />
              {count > 0 && (
                <span
                  aria-hidden
                  className="sidebar-panel-count absolute end-0.5 top-0.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-semibold tabular-nums"
                >
                  {count}
                </span>
              )}
            </button>
          </Tooltip>
        );
      })}
    </nav>
  );
}

export function Sidebar({ boardId, panelRef, onPlace, onShowProblem, onShowReports }: {
  boardId: string;
  panelRef: Ref<HTMLElement>;
  onPlace: (s: { id: string; text: string }) => void;
  onShowProblem: () => void;
  /** Frames Reports and Decisions on the canvas. Absent while they are not on it. */
  onShowReports?: () => void;
}) {
  const dock = useStore((s) => s.dock);
  const open = useStore((s) => s.dockOpen);
  const opinion = useStore((s) => s.opinion);
  // The Answer tab exists only while there is an answer.
  const agentOn = useAgent((s) => s.open);
  // A deliberate panel switch takes over from the Agent. Returning from the expanded chat
  // mounts the sidebar again and should keep the Agent panel open.
  useEffect(() => useStore.subscribe((state, previous) => {
    if (state.dock !== previous.dock) useAgent.setState({ open: false });
  }), []);
  const tab: DockTab = agentOn || dock === 'ideas' || (dock === 'answer' && !opinion) ? 'agent' : dock;
  const agentActive = open && tab === 'agent';
  const title = PANELS.find((p) => p.id === tab)?.label ?? '';
  const canvasLaunchBusy = useCanvasLaunchBusy();
  // The sidebar chat's session: shown in the heading once it exists (before the first message it says Agent).
  const agentSessionId = useAgent((s) => s.activeCanvasId);
  const sessionHeading = useRef<HTMLDivElement>(null);
  const body = cx('dock-panel-content nowheel min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4');
  const [panelWidth, setPanelWidthState] = useState(readPanelWidth);
  const setPanelWidth = (w: number) => {
    const v = clampWidth(w);
    setPanelWidthState(v);
    try {
      localStorage.setItem(PANEL_WIDTH_KEY, String(v));
    } catch {
      // private mode: the width just is not remembered
    }
  };

  return (
    <aside aria-label="Sidebar" className="relative z-10 flex shrink-0 border-e border-line bg-surface">
      <SidebarRail tab={open ? tab : undefined} controls="board-panel" onSelect={selectPanel} />
      <section
        ref={panelRef}
        id="board-panel"
        aria-label={title}
        hidden={!open}
        className="sidebar-panel absolute inset-y-0 start-full flex flex-col border-e border-line bg-surface"
        style={{ width: panelWidth }}
      >
        <ResizeHandle width={panelWidth} onChange={setPanelWidth} />
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 pr-2 pl-4">
          {tab === 'agent' ? (
            <div ref={sessionHeading} className="flex min-w-0 items-center gap-1">
              <SessionHeading key={agentSessionId} boardId={boardId} explorationId={agentSessionId} editable />
              {open && <SessionHistoryMenu boardId={boardId} currentId={agentSessionId} busy={canvasLaunchBusy} anchor={sessionHeading} />}
            </div>
          ) : (
            // Panel titles are one step up the type scale (14 to 15px) and stay the largest text in the
            // panel; headings inside a panel are 14px or smaller (user, 7 Dec).
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">{title}</h2>
          )}
          <span className="flex shrink-0 items-center gap-1">
          {tab === 'agent' && (
            <NewSessionButton
              boardId={boardId}
              currentId={agentSessionId}
              onShown={(id) => useAgent.setState({ activeCanvasId: id })}
              className="pressable key-quiet flex size-8 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-ink"
            />
          )}
          {tab === 'board' && (
            <Tooltip label="Find Problem card">
              <button
                type="button"
                onClick={onShowProblem}
                aria-label="Find Problem card"
                className="pressable key-quiet flex size-8 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <HugeiconsIcon icon={Target02Icon} aria-hidden size={16} strokeWidth={1.75} />
              </button>
            </Tooltip>
          )}
          {tab === 'agent' && (
            <Tooltip label="Open private session">
              <button
                type="button"
                onClick={(event) => {
                  const { cards, selected } = useStore.getState();
                  const picked = cards.filter((card) => selected.includes(card.id)).map(({ id }) => id);
                  void openPrivateCanvas(boardId, picked, { anchor: event.currentTarget, expandSidebar: true });
                }}
                aria-label="Open private session"
                aria-disabled={canvasLaunchBusy}
                className="pressable key-quiet flex size-8 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-50"
              >
                <HugeiconsIcon icon={FullScreenIcon} aria-hidden size={18} strokeWidth={1.5} />
              </button>
            </Tooltip>
          )}
          {tab === 'reports' && onShowReports && (
            <Tooltip label="Find Reports and decisions on the board">
              <button
                type="button"
                onClick={onShowReports}
                aria-label="Find Reports and decisions on the board"
                className="pressable key-quiet flex size-8 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <HugeiconsIcon icon={Target02Icon} aria-hidden size={16} strokeWidth={1.75} />
              </button>
            </Tooltip>
          )}
          <Tooltip label="Fold the sidebar">
            <button
              type="button"
              onClick={() => animateSidebar(() => useStore.setState({ dockOpen: false }))}
              aria-label="Fold the sidebar"
              className="pressable key-quiet flex size-8 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-ink"
            >
              <HugeiconsIcon icon={SidebarLeftIcon} aria-hidden size={18} strokeWidth={1.5} />
            </button>
          </Tooltip>
          </span>
        </header>
        <div className={cx(body, tab !== 'board' && 'hidden')}>
          <BoardPanel boardId={boardId} />
        </div>
        <div className={cx(body, tab !== 'context' && 'hidden')}>
          <ContextPanel boardId={boardId} active={open && tab === 'context'} fileDropActive={!agentActive} />
        </div>
        {tab === 'reports' && (
          // pt-4: 16px between the panel title and Decisions, as in the Agent panel (user, 7 Dec). Only this panel.
          <div className={cx(body, 'flex flex-col gap-6 pt-4')}>
            {/* Decisions first: what is settled matters more than what is still being weighed (review, 7 Dec). */}
            {/* Plain rows with dividers in the sidebar, not cards (user, 7 Dec). */}
            <DecisionCard heading="h3" plain />
            <ReportsList heading="h3" plain />
          </div>
        )}
        <div className={cx('dock-panel-content nowheel min-h-0 flex-1 flex-col', tab === 'agent' ? 'flex' : 'hidden')}>
          <AgentPanel boardId={boardId} onPlace={onPlace} active={agentActive} />
        </div>
        {opinion && tab === 'answer' && (
          <div className={body}>
            <AnswerPanel />
          </div>
        )}
      </section>
    </aside>
  );
}

// ---------- Overview: problem and your own sessions ----------

/**
 * Every locked note on the board (user, 10 Dec). Locked notes are not decisions, so they are listed
 * here instead of under Reports and decisions. A row shows the note's current text and who locked it;
 * clicking it shows the note on the board. Hidden when nothing is locked.
 */
function LockedNotes() {
  const decisions = useStore((s) => s.decisions);
  const cards = useStore((s) => s.cards);
  const me = useProfile((s) => s.profile?.userId);
  const textOf = new Map(cards.map((c) => [c.id, c.text]));
  const locks = decisions.filter((d) => d.status === 'locked' && isNoteLock(d) && textOf.has(d.sourceNoteIds[0]));
  if (!locks.length) return null;
  return (
    <section aria-labelledby="overview-locked" className="flex flex-col gap-1.5">
      <h3 id="overview-locked" className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-ink">
        Locked notes <span className="font-normal text-ink-3 tabular-nums">{locks.length}</span>
      </h3>
      <ul className="flex flex-col gap-0.5">
        {locks.map((d) => {
          const noteId = d.sourceNoteIds[0];
          const text = textOf.get(noteId)?.trim() || d.text;
          return (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => useStore.setState({ reveal: [noteId] })}
                title="Show this note on the board"
                className="pressable press-flat flex w-full min-w-0 items-start gap-2 rounded-[8px] px-2 py-2 text-left hover:bg-surface-2"
              >
                <LockGlyph className="mt-0.5 size-4 shrink-0 text-ink-2" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="line-clamp-2 text-[13px] leading-snug font-medium text-ink [overflow-wrap:anywhere]">{text}</span>
                  <ListByline name={d.lockedBy === me ? 'You' : d.lockedByName || 'Someone'} color={d.lockedByColor} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BoardPanel({ boardId }: { boardId: string }) {
  const sessions = usePrivateSessions(boardId);
  const cards = useStore((s) => s.cards);
  const synced = useStore((s) => s.synced);
  const liveIds = useMemo(() => new Set(cards.map(({ id }) => id)), [cards]);
  const me = useProfile((s) => s.profile!.userId);
  const [error, setError] = useState('');
  const discard = async (id: string) => {
    if (!confirm('Discard this private session?')) return;
    setError('');
    try {
      await api.discardSession(id);
      if (useAgent.getState().activeCanvasId === id) useAgent.setState({ activeCanvasId: null });
      useStore.setState((s) => ({ sessions: s.sessions.filter((session) => session.id !== id) }));
      void refreshSessions(boardId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not discard the session.');
    }
  };

  // Other people's private canvases, from the reservation dots on the shared board.
  const others = useMemo(() => {
    const by = new Map<string, { name: string; color: string; count: number }>();
    for (const c of cards) {
      if (!c.reservedBy || c.reservedBy === me) continue;
      const e = by.get(c.reservedBy) ?? { name: c.reservedByName ?? 'Someone', color: c.reservedByColor ?? '#57544d', count: 0 };
      e.count++;
      by.set(c.reservedBy, e);
    }
    return [...by.values()];
  }, [cards, me]);

  const heading = 'px-1 text-[13px] font-semibold text-ink';
  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="overview-problem" className="flex flex-col gap-1.5">
        <h3 id="overview-problem" className={heading}>Problem</h3>
        <ProblemField variant="sidebar" />
      </section>

      <LockedNotes />

      <section aria-labelledby="side-notes" className="flex flex-col gap-1.5">
        <h3 id="side-notes" className={heading}>
          Your sessions
        </h3>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        {sessions.length === 0 ? (
          <p className="px-1 text-[13px] leading-relaxed text-ink-2">
            Explore notes or talk through reports to start a private session.
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {sessions.map((c) => {
              const count = synced && c.reservedNoteIds ? c.reservedNoteIds.filter((id) => liveIds.has(id)).length : c.count;
              return (
              <li key={c.id} className="flex items-start rounded-[8px] hover:bg-surface-2">
                <button
                  type="button"
                  onClick={() => go({ name: 'canvas', boardId, explorationId: c.id })}
                  className="pressable press-flat flex min-w-0 flex-1 flex-col items-start gap-1 rounded-[8px] px-2 py-2 text-left"
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Badge>{c.kind === 'decide' ? 'Decide' : 'Explore'}</Badge>
                    <span className="text-[12px] text-ink-2">{{ open: 'Open', draft: 'Draft ready', locked: 'Decision locked', closed: 'Closed' }[c.status]}</span>
                  </span>
                  <span className="w-full truncate text-[13px] font-medium">{c.title}</span>
                  <span className="text-[12px] text-ink-3">
                    {count} {c.kind === 'decide' ? 'report' : 'card'}{count === 1 ? '' : 's'}
                    {' · '}
                    <time dateTime={new Date(c.lastUsedAt).toISOString()}>{new Date(c.lastUsedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  </span>
                </button>
                <Menu.Root>
                  <Menu.Trigger aria-label={`Options for ${c.title}`} className="key-quiet m-1 rounded p-1.5 hover:bg-surface">
                    <HugeiconsIcon icon={MoreHorizontalIcon} aria-hidden size={16} />
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Positioner sideOffset={4} className="z-50">
                      <Menu.Popup className="rounded-md border border-line bg-surface p-1 text-[13px] shadow-card">
                        <Menu.Item onClick={() => void discard(c.id)} className="cursor-pointer rounded px-3 py-1.5 text-danger data-[highlighted]:bg-surface-2">Discard</Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              </li>
              );
            })}
          </ul>
        )}
      </section>

      {others.length > 0 && (
        <section aria-labelledby="side-others" className="flex flex-col gap-1.5">
          <h3 id="side-others" className={heading}>
            Exploring privately
          </h3>
          <ul className="flex flex-col gap-1 px-1">
            {others.map((o) => (
              <li key={o.name} className="flex items-center gap-2 text-[13px] text-ink-2">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: o.color }} />
                <span>
                  <span className="font-medium text-ink">{o.name}</span>, {o.count} {o.count === 1 ? 'note' : 'notes'}
                </span>
              </li>
            ))}
          </ul>
          <p className="px-1 text-[12px] leading-relaxed text-ink-3">You can see that they are exploring, not what. Their chat stays with them until they share a report.</p>
        </section>
      )}
    </div>
  );
}

// ---------- 8. Context intake ----------

function ContextPanel({ boardId, active, fileDropActive }: { boardId: string; active: boolean; fileDropActive: boolean }) {
  const chips = useStore((s) => s.chips);
  const me = useProfile((s) => s.profile!.userId);
  const { build, stateFor, savedDrafts } = useContextDrafts(boardId);
  const inputDraft = stateFor('input');
  // User, 25 Nov: the list is folded away until asked for. Adding something opens it, to show progress.
  const [listOpen, setListOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3 pt-1">
      <ContextComposer key={boardId} boardId={boardId} onAdd={() => setListOpen(true)}
        onFileDrop={fileDropActive ? () => { if (!active) selectPanel('context', { toggle: false }); } : undefined}
        drafting={inputDraft?.status === 'building'} onDraft={(chipIds) => void build('input', chipIds)}
      />

      <BoardDraftFeedback state={inputDraft} />
      {savedDrafts.map((draft) => <ReviewBoardDraft key={draft.draftId} draft={draft} />)}
      {/* Review cut, 6 Dec: no separate empty box; the line under the Context box says what adding does. */}
      {chips.length > 0 && (
        <section className="mt-3 flex flex-col border-t border-line pt-6">
          {/* A heading that folds the list, not a button to look at: it underlines on hover and has no key. */}
          <h3 className="text-[13px] font-semibold text-ink">
            <button type="button" aria-expanded={listOpen} aria-controls="context-list" onClick={() => setListOpen((o) => !o)} className="flex cursor-pointer items-center gap-1 underline-offset-2 hover:underline">
              Added context ({chips.length})
              <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={14} strokeWidth={1.75} className={cx('text-ink-2 transition-transform duration-150 motion-reduce:transition-none', listOpen && 'rotate-90')} />
            </button>
          </h3>
          <ul id="context-list" hidden={!listOpen} className="mt-2 space-y-2">
            {[...chips].reverse().map((chip) => {
              const mine = chip.addedBy === me;
              const draft = stateFor(chip.id);
              const action = chip.sourceId && mine ? <MeetingChipOwner chip={chip} />
                : chip.status === 'ready' && (
                  draft ? <BoardDraftFeedback state={draft} /> : (
                    <div className="flex justify-end">
                      <Button size="sm" onClick={() => void build(chip.id, chip.id)}>Build Board</Button>
                    </div>
                  )
                );
              return <ChipItem key={chip.id} chip={chip} mine={mine} buildAction={action} />;
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function ImagePreview({id,title}:{id:string;title:string}) {
  const [url,setUrl]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    let preview='';
    api.imagePreview(id,controller.signal).then(value=>{
      preview=value;
      if(controller.signal.aborted) URL.revokeObjectURL(value);
      else setUrl(value);
    }).catch(()=>{});
    return ()=>{controller.abort(); if(preview) URL.revokeObjectURL(preview);};
  },[id]);
  return url ? <img src={url} alt={title} className="max-h-32 w-full rounded-md object-contain"/> : null;
}

/** The name is the control, as with session names: click to edit, Enter or leaving saves, Escape cancels. */
function ChipName({ chip }: { chip: ContextChip }) {
  const [value, setValue] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const done = useRef(false);
  const close = (save: boolean, refocus: boolean) => {
    if (done.current) return;
    done.current = true;
    const next = value?.trim();
    if (save && next && next !== chip.title) board.renameChip(chip.id, next);
    setValue(null);
    if (refocus) requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
  };

  return value === null ? (
    <button
      ref={button}
      type="button"
      onClick={() => {
        done.current = false;
        setValue(chip.title);
      }}
      aria-label={`Rename ${chip.title}`}
      title={chip.title}
      className="card-title -mx-1 min-w-0 truncate rounded-sm px-1 text-start text-[13px] font-semibold hover:bg-surface-2"
    >
      {chip.title}
    </button>
  ) : (
    <input
      autoFocus
      aria-label="Name"
      value={value}
      maxLength={80}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => close(true, false)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        if (e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        close(e.key === 'Enter', true);
      }}
      className="h-6 min-w-0 flex-1 rounded-sm border border-line-strong bg-surface px-1 text-[13px] font-semibold"
    />
  );
}

function ChipItem({ chip, mine, buildAction }: { chip: ContextChip; mine: boolean; buildAction: ReactNode }) {
  const [open, setOpen] = useState(false);
  // The full text: the meeting text, or the pasted text. A link opens its page instead.
  const full = chip.type === 'meeting' ? chip.fullText : chip.type === 'text' ? chip.fullText || chip.source : undefined;
  const more = 'flex items-center gap-0.5 border-b border-transparent text-[12px] font-medium text-ink-2 hover:border-ink-2 hover:text-ink focus-visible:border-ink-2';
  return (
    <li className="card-shell flex flex-col gap-1.5 p-3" data-card-tone="info">
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {/* The kind as an icon (user request, 25 Nov); hovering it says where the item came from. */}
          <ContextIcon type={chip.type} source={sourceLine(chip.type, mine ? 'you' : chip.addedByName, chip.source)} />
          {mine && chip.status === 'ready' ? (
            <ChipName chip={chip} />
          ) : (
            <span className="card-title truncate text-[13px] font-semibold" title={chip.title}>
              {chip.status === 'pending' ? (chip.type === 'link' ? 'Reading the page…' : chip.type === 'meeting' ? 'Reading the meeting…' : 'Summarising…') : chip.title}
            </span>
          )}
        </span>
        {mine && (
          <button
            type="button"
            onClick={async () => {
              if (chip.sourceId) return removeMeetingChip(chip.id,chip.sourceId);
              if (chip.imageId) {
                try {await api.deleteImage(chip.imageId);}
                catch {board.updateChip(chip.id,{status:'error',message:'Could not remove the image. Try again.'}); return;}
              }
              board.removeChip(chip.id);
            }}
            aria-label={`Remove ${chip.title}`}
            className="pressable key-quiet -mt-1 -mr-1.5 flex size-6 shrink-0 items-center justify-center rounded-[6px] text-ink-3 hover:bg-surface-2 hover:text-ink"
          >
            <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
          </button>
        )}
      </div>
      {chip.status === 'pending' && <span aria-hidden className="h-3 w-3/4 animate-pulse rounded-sm bg-surface-2" />}
      {chip.status === 'error' && (
        <div className="flex flex-col items-start gap-1.5">
          <p role="alert" className="text-[12px] leading-relaxed text-danger">
            {chip.message}
          </p>
          {/* Review fix, 6 Dec: a failed link was a dead end. This clears it and puts the cursor in the box. */}
          {mine && chip.type === 'link' && (
            <Button
              size="sm"
              className="h-7"
              onClick={() => {
                board.removeChip(chip.id);
                document.getElementById('add-context')?.focus();
              }}
            >
              Paste the text instead
            </Button>
          )}
        </div>
      )}
      {chip.type === 'image' && chip.imageId && <ImagePreview id={chip.imageId} title={chip.title} />}
      {chip.status === 'ready' && (
        // User, 25 Nov: no purple box. A plain "AI summary" label, the summary on white under it.
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-semibold text-ink-3">AI summary</span>
          <p className="text-[12px] leading-relaxed text-ink">{chip.summary}</p>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 text-[12px] text-ink-3">
        <span>Added by {mine ? 'you' : chip.addedByName}</span>
        {/* "View more" (user request, 25 Nov): grey, with a chevron, for the full text. */}
        {chip.type === 'link' ? (
          <a href={chip.source} target="_blank" rel="noopener noreferrer" className={more}>
            Open link
            <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={14} strokeWidth={1.75} />
          </a>
        ) : full ? (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={more}>
            {open ? 'View less' : 'View more'}
            <HugeiconsIcon icon={ArrowRight01Icon} aria-hidden size={14} strokeWidth={1.75} className={cx('transition-transform duration-150', open && 'rotate-90')} />
          </button>
        ) : null}
      </div>
      {open && full && (
        <p className="max-h-56 overflow-y-auto rounded-sm border border-line bg-surface-2 px-2 py-1.5 text-[12px] leading-relaxed whitespace-pre-wrap text-ink-2">{full}</p>
      )}
      {buildAction}
    </li>
  );
}

// ---------- 9. Brainstorm partner ----------


// ---------- 10. Answer about selected notes ----------

function AnswerPanel() {
  const canvasLaunchBusy = useCanvasLaunchBusy();
  const o = useStore((s) => s.opinion)!;
  const cards = useStore((s) => s.cards);

  const labelled = Object.entries(o.citations).map(([label, id]) => ({ label, id, card: cards.find((c) => c.id === id) }));

  const saveAsNote = () => {
    const picked = cards.filter((c) => o.noteIds.includes(c.id));
    const x = picked.length ? Math.max(...picked.map((c) => c.x + c.w)) + 160 : 0;
    const y = picked.length ? Math.min(...picked.map((c) => c.y)) + 100 : 0;
    const text = o.text.replace(/\[N(\d+)\]/g, (_, n) => {
      const c = cards.find((x) => x.id === o.citations[`N${n}`]);
      return c ? `(${c.author}'s note)` : '';
    });
    board.addNote({ x, y }, { text: `${o.ask}: ${text}`.slice(0, 600), origin: 'ai', source: 'answer' });
  };

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div>
        <p className="text-[14px] font-semibold text-ink">You asked</p>
        <p className="text-[14px] text-ink-2">{o.ask}</p>
      </div>
      <ul className="flex flex-col gap-1">
        {labelled.map(({ label, id, card }) => (
          <li
            key={label}
            onMouseEnter={() => useStore.setState({ highlight: [id] })}
            onMouseLeave={() => useStore.setState({ highlight: [] })}
            className="flex gap-2 text-[12px] leading-snug text-ink-2"
          >
            <span className="font-semibold text-ai">[{label}]</span>
            <span className="truncate">{card?.text ?? 'A note that was removed'}</span>
          </li>
        ))}
      </ul>
      <div aria-live="polite" aria-busy={o.status === 'streaming'}>
        {o.status === 'error' ? (
          <p role="alert" className="text-[13px] text-danger">
            {o.error}
          </p>
        ) : (
          <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-ink">
            {withCitations(o.text, o.citations)}
            {o.status === 'streaming' && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-ai align-middle" />}
          </p>
        )}
      </div>
      {o.status === 'done' && (
        <div className="flex flex-col gap-2">
          <Button size="sm" onClick={saveAsNote}>
            Save as note
          </Button>
          <Button size="sm" variant="primary" aria-disabled={canvasLaunchBusy} onClick={(event) => void takeNotes(o.noteIds, event.currentTarget, o.opinionId)}>
            Take these into a private session
          </Button>
          <Button size="sm" variant="ghost" onClick={() => useStore.setState({ opinion: null, dock: 'ideas', highlight: [] })}>
            Discard answer
          </Button>
          <p className="text-[12px] leading-relaxed text-ink-3">Only you see this answer. Saving it puts a note marked AI on the board with your name.</p>
        </div>
      )}
      {o.status === 'error' && (
        <Button size="sm" variant="ghost" onClick={() => useStore.setState({ opinion: null, dock: 'ideas', highlight: [] })}>
          Discard answer
        </Button>
      )}
    </div>
  );
}

/** SN-2: [N1] labels become chips that outline their note on hover or focus. */
function withCitations(text: string, citations: Record<string, string>): ReactNode {
  const parts = text.split(/(\[N\d+\])/g);
  return parts.map((p, i) => {
    const m = /^\[(N\d+)\]$/.exec(p);
    const id = m ? citations[m[1]] : undefined;
    if (!m || !id) return <Fragment key={i}>{p}</Fragment>;
    return (
      <button
        key={i}
        type="button"
        onMouseEnter={() => useStore.setState({ highlight: [id] })}
        onMouseLeave={() => useStore.setState({ highlight: [] })}
        onFocus={() => useStore.setState({ highlight: [id] })}
        onBlur={() => useStore.setState({ highlight: [] })}
        className="pressable key mx-0.5 rounded-sm border border-line bg-surface px-1 text-[12px] font-semibold text-ink hover:border-line-strong"
      >
        {m[1]}
      </button>
    );
  });
}
