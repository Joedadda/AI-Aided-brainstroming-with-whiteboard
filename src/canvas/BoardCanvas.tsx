import { Add01Icon, Cancel01Icon, MinusSignIcon, SparklesIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { coverOf } from '../../shared/decision-schema.ts';
import {
  Background,
  BackgroundVariant,
  NodeToolbar,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  Position,
  NodeChangeset,
  SelectionMode,
  getViewportForBounds,
  useNodesInitialized,
  useReactFlow,
  useReactFlowStoreApi,
  useViewport,
  type Node,
  type OnNodesChange,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { StickyColor } from '../../shared/types.ts';
import { PROBLEM_CARD_WIDTH, PROBLEM_NODE_ID, STICKY, membersOf } from '../../shared/ydoc.ts';
import { board, setCursor, setSelectionPresence } from '../lib/board.ts';
import { placeChatIdea } from '../lib/conversation.ts';
import { noteColorOf, useProfile } from '../lib/profile.ts';

import { useStore } from '../store.ts';
import { Button } from '../ui/Button.tsx';
import { cx } from '../ui/cx.ts';
import { AskAI } from './AskAI.tsx';
import { Sidebar } from './Dock.tsx';
import { LockGlyph, LockNotes, UnlockGlyph, shorten } from './LockPanel.tsx';
import { usePeopleBackfill } from '../lib/key-people.ts';
import { NoteColorPicker } from './ColorPicker.tsx';
import { nodeTypes, noteByline, takeNotes } from './nodes.tsx';
import { Toolbar, type Tool } from './Toolbar.tsx';
import { MeetingSheet } from '../screens/MeetingSheet.tsx';
import { openSheet } from '../lib/meeting.ts';
import { PrivateSessionChoice } from './PrivateSessionChoice.tsx';
import { useCanvasLaunchBusy } from '../lib/private-canvas.ts';
import { readBoardView, saveBoardView } from '../lib/board-view.ts';
import { useAgent } from '../lib/agent.ts';
import { FirstUseHint } from './FirstUseHint.tsx';


const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
/** Keep fitted content clear of the board controls. */
const FIT_SIDE_PADDING = 40;
const FIT_PADDING = { top: '40px', bottom: '110px', left: `${FIT_SIDE_PADDING}px`, right: `${FIT_SIDE_PADDING}px` } as const;

export function BoardCanvas({ boardId }: { boardId: string }) {
  return (
    <ReactFlowProvider>
      <CanvasInner boardId={boardId} />
    </ReactFlowProvider>
  );
}

function CanvasInner({ boardId }: { boardId: string }) {
  usePeopleBackfill(boardId);
  const canvasLaunchBusy = useCanvasLaunchBusy();
  const cards = useStore((s) => s.cards);
  const sections = useStore((s) => s.sections);
  const reports = useStore((s) => s.reports);
  const synced = useStore((s) => s.synced);
  const kind = useStore((s) => s.meta.kind);
  const justLanded = useStore((s) => s.justLanded);
  const selected = useStore((s) => s.selected);
  const deletedLabel = useStore((s) => s.deletedLabel);
  const titleToast = useStore((s) => s.titleToast);
  const lockToast = useStore((s) => s.lockToast);
  const decisionCount = useStore((s) => s.decisions.length);
  const meetingToast = useStore((s) => s.meetingToast);
  const placedToast = useStore((s) => s.placedToast);
  const problemPosition = useStore((s) => s.problemPosition);
  const me = useProfile((s) => s.profile!.userId);

  const flow = useReactFlow();
  const flowStore = useReactFlowStoreApi();
  const [tool, setTool] = useState<Tool>('select');
  const wrapRef = useRef<HTMLDivElement>(null);
  const sidebarPanelRef = useRef<HTMLElement>(null);
  const sidebarInset = useCallback(() => sidebarPanelRef.current?.offsetWidth ?? 0, []);

  // Reports and Decisions first appear to the right of everything else on the board, and that spot is
  // saved: adding a note out there no longer pushes them along (user request, 6 Dec).
  const sidePosition = useStore((s) => s.sidePosition);
  const computedRight = useMemo(() => {
    const edges = [...cards.map((c) => c.x + c.w), ...sections.map((s) => s.x + s.w)];
    const tops = [...cards.map((c) => c.y), ...sections.map((s) => s.y)];
    return { x: (edges.length ? Math.max(...edges) : 0) + 160, y: tops.length ? Math.min(...tops) : 0 };
  }, [cards, sections]);
  const right = sidePosition ?? computedRight;
  const showSide = reports.length > 0 || decisionCount > 0 || kind !== 'blank';
  useEffect(() => {
    if (synced && showSide && !sidePosition) board.pinSidePosition(computedRight);
  }, [synced, showSide, sidePosition, computedRight]);

  // ---- Build nodes from the shared document; keep React Flow's own selection and measurements. ----
  const built = useMemo<Node[]>(() => {
    const problemNodes: Node[] = synced && problemPosition ? [{
      id: PROBLEM_NODE_ID,
      type: 'problem',
      position: problemPosition,
      width: PROBLEM_CARD_WIDTH,
      zIndex: 15,
      deletable: false,
      data: {},
      ariaLabel: 'Problem card',
    }] : [];
    const sectionNodes: Node[] = sections.map((s) => ({
      id: s.id,
      type: 'section',
      position: { x: s.x, y: s.y },
      width: s.w,
      height: s.h,
      zIndex: 0,
      // Moved by its header only, and its body lets clicks through to the canvas,
      // so a selection box can start inside a section (as in FigJam).
      dragHandle: '.section-handle',
      style: { pointerEvents: 'none' },
      data: { section: s, memberIds: membersOf(s, cards).map((c) => c.id) },
      ariaLabel: `Section ${s.title}`,
    }));
    const stickyNodes: Node[] = cards.map((c) => {
      const end = /[.!?]$/.test(c.text) ? '' : '.';
      const reserved = c.reservedBy ? `${end} Being explored privately by ${c.reservedBy === me ? 'you' : c.reservedByName}.` : '';
      return {
        id: c.id,
        type: 'sticky',
        position: { x: c.x, y: c.y },
        width: c.w,
        initialHeight: c.h,
        zIndex: 10,
        data: { card: c },
        ariaLabel: `${c.origin === 'ai' ? `${noteByline(c)}, placed by ${c.author}` : `Note from ${c.author}`}: ${c.text || 'empty'}${reserved}`,
      };
    });
    // Case boards show the Reports and Decision slots from the start (spec section 8).
    const fixed: Node[] = showSide
      ? [
          // React Flow turns pointer events off on nodes that are neither draggable nor selectable,
          // which made every report and decision link unclickable. "all" turns them back on.
          { id: 'reports', type: 'reports', position: right, data: {}, draggable: false, selectable: false, deletable: false, zIndex: 0, style: { pointerEvents: 'all' }, ariaLabel: 'Reports' },
          {
            id: 'decision',
            type: 'decision',
            position: { x: right.x + 400, y: right.y },
            data: {},
            draggable: false,
            selectable: false,
            deletable: false,
            zIndex: 0,
            style: { pointerEvents: 'all' },
            ariaLabel: 'Decisions',
          },
        ]
      : [];
    return [...problemNodes, ...sectionNodes, ...stickyNodes, ...fixed];
  }, [synced, problemPosition, cards, sections, showSide, right, me]);

  const [nodes, setNodes] = useState<Node[]>(built);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  // The layout keeps dropped notes and sections clear of Reports and Decisions, at their measured size.
  useEffect(() => {
    board.setFixedRects(
      nodes
        .filter((n) => (n.id === 'reports' || n.id === 'decision') && n.measured?.width)
        .map((n) => ({ x: n.position.x, y: n.position.y, w: n.measured!.width!, h: n.measured!.height ?? 0 })),
    );
  }, [nodes]);
  const dragging = useRef(false);
  useEffect(() => {
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]));
      return built.map((n) => {
        const o = old.get(n.id);
        const sel = o?.selected ?? false;
        // While this person drags, keep their local positions so remote updates do not snap the drag back.
        const position = dragging.current && o?.dragging ? o.position : n.position;
        return { ...n, position, dragging: o?.dragging, selected: sel, measured: o?.measured, zIndex: n.type === 'sticky' && sel ? 20 : n.zIndex };
      });
    });
  }, [built]);

  const onNodesChange: OnNodesChange = useCallback((changes) => {
    // React Flow 13 hands over a changeset object. Copy it out and drop removals: those go
    // through the shared document via onNodesDelete, so the canvas never drifts from it.
    let keep = changes.toArray().filter((c) => c.type !== 'remove');
    // A selection box that touches notes should pick the notes, not the section around them.
    const kinds = new Map(nodesRef.current.map((n) => [n.id, n.type]));
    const picksSticky = keep.some((c) => c.type === 'select' && c.selected && kinds.get(c.id) === 'sticky');
    if (picksSticky) {
      keep = keep.map((c) => (c.type === 'select' && c.selected && kinds.get(c.id) === 'section' ? { ...c, selected: false } : c));
      for (const n of nodesRef.current) {
        if (n.type === 'section' && n.selected && !keep.some((c) => c.type === 'select' && c.id === n.id)) keep.push({ type: 'select', id: n.id, selected: false });
      }
    }
    if (!keep.length) return;
    setNodes((ns) => new NodeChangeset(keep).applyTo(ns));
    // Arrow-key movement emits a position change without a drag-stop event.
    for (const change of keep) {
      if (change.type === 'position' && change.id === PROBLEM_NODE_ID && change.position && !change.dragging && !dragging.current) {
        board.moveItems([{ id: change.id, ...change.position }]);
      }
    }
  }, []);

  // ---- Dragging a section carries the notes inside it. ----
  const carry = useRef<Map<string, { start: { x: number; y: number }; members: Map<string, { x: number; y: number }> }>>(new Map());

  const onNodeDragStart: OnNodeDrag = useCallback((_e, _node, dragged) => {
    dragging.current = true;
    carry.current.clear();
    const draggedIds = new Set(dragged.map((n) => n.id));
    for (const n of dragged) {
      if (n.type !== 'section') continue;
      const s = useStore.getState().sections.find((x) => x.id === n.id);
      if (!s) continue;
      const members = new Map(
        membersOf(s, useStore.getState().cards)
          .filter((c) => !draggedIds.has(c.id))
          .map((c) => [c.id, { x: c.x, y: c.y }]),
      );
      carry.current.set(n.id, { start: { ...n.position }, members });
    }
  }, []);

  const onNodeDrag: OnNodeDrag = useCallback((_e, _node, dragged) => {
    if (!carry.current.size) return;
    const moves = new Map<string, { x: number; y: number }>();
    for (const n of dragged) {
      const c = carry.current.get(n.id);
      if (!c) continue;
      const dx = n.position.x - c.start.x;
      const dy = n.position.y - c.start.y;
      c.members.forEach((p, id) => moves.set(id, { x: p.x + dx, y: p.y + dy }));
    }
    setNodes((ns) => ns.map((n) => (moves.has(n.id) ? { ...n, position: moves.get(n.id)! } : n)));
  }, []);

  const onNodeDragStop: OnNodeDrag = useCallback((_e, _node, dragged) => {
    dragging.current = false;
    const out = dragged.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y }));
    for (const n of dragged) {
      const c = carry.current.get(n.id);
      if (!c) continue;
      const dx = n.position.x - c.start.x;
      const dy = n.position.y - c.start.y;
      c.members.forEach((p, id) => out.push({ id, x: p.x + dx, y: p.y + dy }));
    }
    carry.current.clear();
    board.moveItems(out);
  }, []);

  // ---- Tools ----
  const addAt = useCallback(
    (t: 'sticky' | 'section', p: { x: number; y: number }) => {
      if (t === 'sticky') {
        const id = board.addNote(p);
        useStore.setState({ editingId: id, editingFromClick: false });
      } else board.addSection(p);
      setTool('select');
    },
    [],
  );

  const placeAt = useCallback(
    (clientX: number, clientY: number) => {
      const p = flow.screenToFlowPosition({ x: clientX, y: clientY });
      if (tool === 'sticky' || tool === 'section') addAt(tool, p);
    },
    [flow, tool, addAt],
  );

  /** Keyboard path for adding: drop the new item in the middle of the view (WB-1). */
  const viewCentre = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return flow.screenToFlowPosition({ x: r.left + (sidebarInset() + r.width) / 2, y: r.top + r.height / 2 });
  }, [flow, sidebarInset]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (t.closest('input, textarea, [contenteditable="true"]')) return;
      const k = e.key.toLowerCase();
      // WB-6: undo and redo this person's own edits.
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) board.redo();
        else board.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault();
        board.redo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Enter edits a focused card, like clicking it without dragging.
      const card = k === 'enter' && !t.closest('button') ? t.closest<HTMLElement>('.react-flow__node-sticky, .react-flow__node-problem') : null;
      if (card?.dataset.id) {
        e.preventDefault();
        useStore.setState({ editingId: card.dataset.id, editingFromClick: false });
        return;
      }
      if (k === 'v') setTool('select');
      else if (k === 'h') setTool('hand');
      else if (k === 's' && e.shiftKey) setTool('section');
      else if (k === 's') setTool('sticky');
      else if (k === 'escape') {
        setTool('select');
        useStore.setState({ editingId: undefined, editingFromClick: false });
      } else if (k === 'enter' && (tool === 'sticky' || tool === 'section') && !t.closest('button')) {
        addAt(tool, viewCentre());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, addAt, viewCentre]);

  // ---- Presence: my selection is visible to others (WB-10). ----
  useEffect(() => setSelectionPresence(selected), [selected]);

  /*
    Design review, 5 Dec: the sidebar repeats the question only when the Problem card cannot be
    read on the board: scrolled away, or zoomed out too far to read.
  */
  const trackProblem = useCallback(
    (vp: { x: number; y: number; zoom: number }) => {
      const el = wrapRef.current;
      const p = flow.getNode(PROBLEM_NODE_ID);
      if (!el || !p) return;
      const w = (p.measured?.width ?? PROBLEM_CARD_WIDTH) * vp.zoom;
      const h = (p.measured?.height ?? 120) * vp.zoom;
      const left = p.position.x * vp.zoom + vp.x;
      const top = p.position.y * vp.zoom + vp.y;
      const shownW = Math.min(left + w, el.clientWidth) - Math.max(left, sidebarInset());
      const shownH = Math.min(top + h, el.clientHeight) - Math.max(top, 0);
      const inView = vp.zoom >= 0.5 && shownW >= w * 0.5 && shownH >= Math.min(h * 0.5, 80);
      if (useStore.getState().problemInView !== inView) useStore.setState({ problemInView: inView });
    },
    [flow, sidebarInset],
  );
  useEffect(() => {
    if (!synced) return;
    const update = () => {
      wrapRef.current?.style.setProperty('--board-sidebar-inset', `${sidebarInset()}px`);
      trackProblem(flow.getViewport());
    };
    const observer = new ResizeObserver(update);
    if (wrapRef.current) observer.observe(wrapRef.current);
    if (sidebarPanelRef.current) observer.observe(sidebarPanelRef.current);
    const t = window.setTimeout(update, 300);
    return () => { observer.disconnect(); window.clearTimeout(t); };
  }, [synced, trackProblem, flow, sidebarInset]);

  /** Frame given nodes. When the problem is the starting point, keep its text readable. */
  const frameNodes = useCallback(
    (ids: string[], duration = 500, preferProblem = false) => {
      const el = wrapRef.current;
      if (!el) return;
      const known = ids.filter((id) => flow.getNode(id));
      if (!known.length) return;
      const bounds = flow.getNodesBounds(known);
      const inset = sidebarInset();
      const visibleWidth = el.clientWidth - inset;
      const fit = getViewportForBounds(bounds, visibleWidth, el.clientHeight, MIN_ZOOM, 1, FIT_PADDING);
      const problem = preferProblem && fit.zoom < 0.8 ? flow.getNode(PROBLEM_NODE_ID) : undefined;
      if (!problem) {
        void flow.setViewport({ ...fit, x: fit.x + inset }, { duration });
        return;
      }
      // Anchor to the card's top edge, so a long problem can be read by panning down.
      const zoom = Math.max(MIN_ZOOM, Math.min(1, (visibleWidth - 80) / PROBLEM_CARD_WIDTH));
      void flow.setViewport({ x: inset + 40 - problem.position.x * zoom, y: 40 - problem.position.y * zoom, zoom }, { duration });
    },
    [flow, sidebarInset],
  );

  // ---- WB-9: frame the board, or start at the Problem card if the overview would make it too small. ----
  const reveal = useStore((s) => s.reveal);
  const nodesReady = useNodesInitialized();
  const framed = useRef(false);
  useEffect(() => {
    if (!synced || !nodesReady || !flow.getNode(PROBLEM_NODE_ID) || framed.current) return;
    framed.current = true;
    if (reveal?.length) return; // the reveal effect frames instead
    // Fix list 1.2: back on a board you have seen in this tab, it opens where you left it.
    const saved = readBoardView(boardId);
    if (saved) {
      void flow.setViewport({ x: saved.x, y: saved.y, zoom: saved.zoom }, { duration: 0 });
      const live = new Set(nodesRef.current.map((n) => n.id));
      const keep = saved.selected.filter((id) => live.has(id));
      if (keep.length) {
        setNodes((ns) => ns.map((n) => ({ ...n, selected: keep.includes(n.id) })));
        useStore.setState({ selected: keep });
      }
      // After a reload the sidebar is back to its default, so put it back too. Within the page it never left.
      if (!saved.fromMemory && saved.dock) {
        useStore.setState({ dock: saved.dock, dockOpen: saved.dockOpen ?? true });
        if (saved.agentOpen) useAgent.setState({ open: true });
      }
      return;
    }
    // The finished example is about its outcome (design review, 5 Dec): open on the reports and
    // decisions, readable, top edge in view. Fit still shows the whole board.
    if (kind === 'example' && reports.length && flow.getNode('reports')) {
      requestAnimationFrame(() => {
        const el = wrapRef.current;
        const r = flow.getNode('reports');
        if (!el || !r) return;
        const d = flow.getNode('decision');
        const end = d ? d.position.x + (d.measured?.width ?? 360) : r.position.x + (r.measured?.width ?? 360);
        const inset = sidebarInset();
        const zoom = Math.max(0.6, Math.min(1, (el.clientWidth - inset - 80) / (end - r.position.x)));
        void flow.setViewport({ x: inset + 40 - r.position.x * zoom, y: 40 - r.position.y * zoom, zoom }, { duration: 0 });
      });
      return;
    }
    // The decision card is tall; leaving it out keeps the notes readable. It sits just to the right, and Fit shows everything.
    requestAnimationFrame(() => frameNodes(nodesRef.current.filter((n) => n.id !== 'decision').map((n) => n.id), 0, true));
  }, [synced, nodesReady, flow, reveal, frameNodes, kind, reports.length, boardId, sidebarInset]);

  // Remember the selection and the sidebar when leaving the board (fix list 1.2). The viewport is saved as it moves.
  // Only once the board was framed: a remount before that must not store a default view.
  useEffect(() => () => {
    if (!framed.current) return;
    const s = useStore.getState();
    const vp = flow.getViewport();
    saveBoardView(boardId, { x: vp.x, y: vp.y, zoom: vp.zoom, selected: s.selected, dock: s.dock, dockOpen: s.dockOpen, agentOpen: useAgent.getState().open });
  }, [boardId, flow]);

  // ---- When a report lands, bring it into view. ----
  const landedFramed = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Once per report: nodesReady flips again whenever a new note is measured.
    if (!justLanded || !nodesReady || landedFramed.current === justLanded) return;
    landedFramed.current = justLanded;
    const t = window.setTimeout(() => frameNodes(['reports', 'decision'], 600), 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justLanded, nodesReady]);

  // ---- Coming from a report's "Notes used": select those notes and bring them into view. ----
  useEffect(() => {
    if (!reveal?.length || !nodesReady) return;
    const ids = new Set(reveal);
    setNodes((ns) => ns.map((n) => ({ ...n, selected: ids.has(n.id) })));
    useStore.setState({ selected: reveal });
    const t = window.setTimeout(() => {
      frameNodes(reveal);
      useStore.setState({ reveal: undefined });
    }, 80);
    return () => window.clearTimeout(t);
  }, [reveal, nodesReady, frameNodes]);

  // ---- Pinch zoom. ----
  // Trackpad pinch arrives as a wheel event with ctrlKey. React Flow boosts it 10x on macOS
  // only, so on Windows touchpads it crawls. Handle it here, the same speed on every OS.

  // Placement preview (user request, 25 Nov): with the sticky tool on, a light copy of the note
  // follows the cursor, centred where a click would put it, at the board's zoom, in the colour
  // the new note will get (your last note's colour, as board.addNote picks it). Moved directly,
  // not through React state, so the canvas does not re-render on every pointer move.
  const ghostRef = useRef<HTMLDivElement>(null);
  const nextColor: StickyColor = useProfile(noteColorOf);
  const moveGhost = (e: { clientX: number; clientY: number }, blocked: boolean) => {
    const g = ghostRef.current;
    const wrap = wrapRef.current;
    if (!g || !wrap) return;
    if (tool !== 'sticky' || blocked) {
      g.style.display = 'none';
      return;
    }
    const r = wrap.getBoundingClientRect();
    const size = `${Math.round(STICKY * flow.getZoom())}px`;
    g.style.width = size;
    g.style.height = size;
    g.style.display = 'block';
    g.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px) translate(-50%, -50%)`;
  };
  useEffect(() => {
    if (tool !== 'sticky' && ghostRef.current) ghostRef.current.style.display = 'none';
  }, [tool]);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      if ((e.target as Element).closest('.nowheel')) return;
      e.preventDefault();
      e.stopPropagation();
      const unit = e.deltaMode === 1 ? 0.3 : e.deltaMode ? 6 : 0.012;
      const step = Math.max(-0.3, Math.min(0.3, -e.deltaY * unit));
      const { x, y, zoom } = flow.getViewport();
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * 2 ** step));
      if (next === zoom) return;
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      flow.setViewport({ x: px - ((px - x) * next) / zoom, y: py - ((py - y) * next) / zoom, zoom: next });
    };
    el.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => el.removeEventListener('wheel', onWheel, { capture: true });
  }, [flow]);

  // ---- Drop an AI suggestion from the tray onto the board (BP-3). ----
  const onDrop = (e: React.DragEvent) => {
    const raw = e.dataTransfer.getData('application/x-suggestion');
    if (!raw) return;
    e.preventDefault();
    const s = JSON.parse(raw) as { id: string; text: string };
    placeSuggestion(s, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  };

  const selectedStickies = selected.filter((id) => cards.some((c) => c.id === id));
  const vp = useViewport();
  const selTop = Math.min(...cards.filter((c) => selectedStickies.includes(c.id)).map((c) => c.y));
  const barBelow = Number.isFinite(selTop) && selTop * vp.zoom + vp.y < 84;
  const takeable = cards.filter((c) => selectedStickies.includes(c.id) && c.text.trim());
  const decisions = useStore((s) => s.decisions);
  const lockedNoteIds = useMemo(() => new Set(decisions.filter((d) => d.status === 'locked').flatMap((d) => d.sourceNoteIds)), [decisions]);
  const unlockedSelection = takeable.filter((c) => !lockedNoteIds.has(c.id));
  const unlockSelection = takeable.length > 0 && unlockedSelection.length === 0;

  return (
    <div className="flex min-h-0 flex-1">
    <Sidebar boardId={boardId} panelRef={sidebarPanelRef} onPlace={(s) => placeSuggestion(s, viewCentre())} onShowProblem={() => frameNodes([PROBLEM_NODE_ID], 260, true)} onShowReports={showSide ? () => frameNodes(['reports', 'decision'], 260) : undefined} />
    <div
      ref={wrapRef}
      className="relative isolate min-h-0 min-w-0 flex-1"
      // React Flow learns that Shift is held from key presses, and it skips them while a note's
      // text box has focus. After a plain click opens a note for typing, Shift+click on another
      // note then replaced the selection. Take the modifier from the click itself.
      onPointerDownCapture={(e) => {
        const multi = e.shiftKey;
        if (flowStore.optionsStore.getState().multiSelectionActive !== multi) flowStore.optionsStore.setState({ multiSelectionActive: multi });
      }}
      onPointerMove={(e) => {
        const overPanel = Boolean((e.target as Element).closest('.react-flow__panel, .react-flow__node-toolbar, .react-flow__node'));
        moveGhost(e, overPanel);
        if ((e.target as Element).closest('.react-flow__panel')) return;
        setCursor(flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
      }}
      onPointerLeave={() => {
        setCursor(null);
        if (ghostRef.current) ghostRef.current.style.display = 'none';
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-suggestion')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={onDrop}
    >
      <ReactFlow
        // Selection outlines and handles keep a constant on-screen size.
        onMove={(_, vp) => {
          wrapRef.current?.style.setProperty('--rf-zoom', String(vp.zoom));
          trackProblem(vp);
        }}
        onMoveEnd={(_, vp) => {
          if (framed.current) saveBoardView(boardId, { x: vp.x, y: vp.y, zoom: vp.zoom });
        }}
        nodes={nodes}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodesDelete={(ns) => {
          // Locked decisions 5.5: ask before deleting a section a decision covers. A confirmation, not a block.
          const ds = useStore.getState().decisions;
          const covered = ns.some((n) => n.type === 'section' && coverOf(ds, n.id));
          if (covered && !confirm('This section is covered by a locked decision. Delete it anyway?')) return;
          board.deleteItems(ns.map((n) => n.id));
        }}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onSelectionChange={({ nodes: sel }) => {
          const ids = sel.filter((n) => n.type === 'sticky' || n.type === 'section').map((n) => n.id);
          const cur = useStore.getState().selected;
          if (ids.length !== cur.length || ids.some((id, i) => id !== cur[i])) useStore.setState({ selected: ids });
        }}
        onNodeClick={(e, node) => {
          if (tool !== 'select' || e.shiftKey || e.metaKey || e.ctrlKey) return;
          if ((e.target as Element).closest('button, a, input, textarea, [role="dialog"]')) return;
          // The callback receives the node before this click's selection update is applied.
          // On the setup card one click anywhere in the Problem area starts typing; it does not need to be selected first.
          const inSetupProblem = node.type === 'problem' && useStore.getState().meta.kind === 'blank'
            && (e.target as Element).closest('.problem-card');
          if (node.type === 'sticky' || (node.type === 'problem' && node.selected) || inSetupProblem) {
            useStore.setState({ editingId: node.id, editingFromClick: node.type === 'sticky' });
          }
        }}
        onPaneClick={(e) => {
          if (tool === 'sticky' || tool === 'section') placeAt(e.clientX, e.clientY);
        }}
        selectionOnDrag={tool === 'select'}
        selectionMode={SelectionMode.Partial}
        panOnDrag={tool === 'hand' ? true : [1, 2]}
        nodesDraggable={tool !== 'hand'}
        elementsSelectable={tool !== 'hand'}
        panOnScroll
        zoomOnDoubleClick={false}
        deleteKeyCode={['Backspace', 'Delete']}
        // Shift adds to the selection (FigJam). React Flow also uses Shift for box select by
        // default, which lays a layer over the notes and swallows Shift+click.
        multiSelectionKeyCode="Shift"
        selectionKeyCode={null}
        elevateNodesOnSelect={false}
        // WB-11: render only what is in view (plus React Flow's margin).
        onlyRenderVisibleElements
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        attributionPosition="bottom-left"
        className="board-canvas"
        data-placing={tool === 'sticky' || tool === 'section' || undefined}
        aria-label="Board canvas"
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={2.6} color="var(--color-dots)" />
        <Cursors />

        {/* Selection bar: appears above the selected notes. */}
        {/* Flip below the selection when too close to the top edge. */}
        <NodeToolbar nodeId={selectedStickies} isVisible={selectedStickies.length > 0} offset={16} position={barBelow ? Position.Bottom : Position.Top}>
          <div className="flex items-center gap-2 rounded-[15px] border border-line bg-surface p-1.5 pl-3 shadow-raised">
            <span className="text-[13px] text-ink-2 tabular-nums">
              {selectedStickies.length} {selectedStickies.length === 1 ? 'note' : 'notes'}
            </span>
            <span className="mx-1 h-5 w-px bg-line" aria-hidden />
            <NoteColorPicker
              value={cards.find((c) => c.id === selectedStickies[0])?.color ?? 'yellow'}
              onPick={(c) => board.setColor(selectedStickies, c)}
            />
            <span className="mx-1 h-5 w-px bg-line" aria-hidden />
            {/* One AI button (user request, 25 Nov): ask about these notes, or hand them to the agent. */}
            <AskAI boardId={boardId} noteIds={takeable.map((c) => c.id)} />
            {unlockSelection ? (
              <Button
                size="sm"
                title="Reopen decisions linked to these notes"
                onClick={() => {
                  board.unlockNotes(takeable.map((c) => c.id));
                  useStore.setState({ lockToast: undefined });
                }}
              >
                <UnlockGlyph className="size-4" />
                Unlock
              </Button>
            ) : (
              <LockNotes
                count={unlockedSelection.length}
                onLock={(reasons) => {
                  const ids = board.lockNotes(unlockedSelection.map((c) => c.id), reasons);
                  if (!ids.length) return;
                  useStore.setState({ lockToast: { id: ids[0], text: ids.length === 1 ? unlockedSelection[0].text : `${ids.length} notes` } });
                }}
              />
            )}
            <Button size="sm" disabled={takeable.length === 0} aria-disabled={canvasLaunchBusy} onClick={(event) => void takeNotes(takeable.map((c) => c.id), event.currentTarget)}>
              Explore privately
            </Button>
          </div>
        </NodeToolbar>

        <PrivateSessionChoice />
        <Panel position="bottom-center" className="board-tools !mb-5">
          <Toolbar tool={tool} noteColor={nextColor} onChange={setTool} />
          <p className="sr-only" aria-live="polite">
            {tool === 'sticky'
              ? 'Sticky tool. Click the canvas to place a note, or press Enter to place one in the middle.'
              : tool === 'section'
                ? 'Section tool. Click the canvas to place a section, or press Enter to place one in the middle.'
                : ''}
          </p>
        </Panel>

        <Panel position="bottom-right" className="!m-5">
          <ZoomControls onFit={() => flow.fitView({ duration: 300, padding: { ...FIT_PADDING, left: `${FIT_SIDE_PADDING + sidebarInset()}px` }, maxZoom: 1 })} />
        </Panel>

        <Panel position="top-center" className="board-first-use !mt-4">
          <FirstUseHint />
        </Panel>

        {!synced && (
          <Panel position="top-center" className="!mt-24">
            <p role="status" className="rounded-full bg-surface px-4 py-2 text-[13px] text-ink-2 shadow-card">
              Loading the board…
            </p>
          </Panel>
        )}

        {/* Above the toolbar row (56 px bar + 20 px margin), so a wide toast never runs under it. */}
        <Panel position="bottom-left" className="board-toasts pointer-events-none !mb-[88px] flex flex-col items-start gap-2">
          <AnimatePresence initial={false}>
            {placedToast && (
              <ToastMotion key={`placed-${placedToast.key}`}>
                <PlacedToast research={placedToast.research} notes={placedToast.notes} sections={placedToast.sections} decisions={placedToast.decisions} />
              </ToastMotion>
            )}
            {titleToast && (
              <ToastMotion key={`title-${titleToast}`}>
                <TitleToast title={titleToast} />
              </ToastMotion>
            )}
            {lockToast && (
              <ToastMotion key={`lock-${lockToast.id}`}>
                <LockToast id={lockToast.id} text={lockToast.text} notice={lockToast.notice} />
              </ToastMotion>
            )}
            {meetingToast && (
              <ToastMotion key={`meeting-${meetingToast.sourceId}`}>
                {/* Meeting addendum 3.3: the draft finished while the Context panel was closed. No focus is taken. */}
                <div role="status" className="flex items-center gap-3 rounded-[13px] border border-line bg-ink py-1.5 pr-1.5 pl-3 text-[13px] text-white shadow-raised">
                  <HugeiconsIcon icon={SparklesIcon} aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-white/80" />
                  Your session draft is ready
                  <button type="button" onClick={() => openSheet(meetingToast.sourceId, meetingToast.chipId)} className="pressable key-dark h-7 rounded-[7px] bg-white/15 px-2.5 font-medium hover:bg-white/25">
                    Review
                  </button>
                  <button
                    type="button"
                    aria-label="Dismiss"
                    onClick={() => useStore.setState({ meetingToast: undefined })}
                    className="pressable key-quiet key-dark-quiet flex size-7 items-center justify-center rounded-[7px] text-white/70 hover:text-white"
                  >
                    <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
                  </button>
                </div>
              </ToastMotion>
            )}
            {deletedLabel && (
              <ToastMotion key={`deleted-${deletedLabel}`}>
                <div role="status" className="flex items-center gap-3 rounded-[13px] border border-line bg-ink py-1.5 pr-1.5 pl-4 text-[13px] text-white shadow-raised">
                  Deleted {deletedLabel}.
                  <button type="button" onClick={() => board.undo()} className="pressable key-dark h-7 rounded-[7px] bg-white/15 px-2.5 font-medium hover:bg-white/25">
                    Undo
                  </button>
                  <button
                    type="button"
                    aria-label="Dismiss"
                    onClick={() => useStore.setState({ deletedLabel: undefined })}
                    className="pressable key-quiet key-dark-quiet flex size-7 items-center justify-center rounded-[7px] text-white/70 hover:text-white"
                  >
                    <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
                  </button>
                </div>
              </ToastMotion>
            )}
          </AnimatePresence>
        </Panel>
      </ReactFlow>
      <div
        ref={ghostRef}
        aria-hidden
        data-color={nextColor}
        className="swatch pointer-events-none absolute top-0 left-0 z-[4] hidden rounded-[2px] opacity-55"
      />
      <MeetingSheet
        viewCentre={viewCentre}
        onPlaced={(ids) => {
          // 9.9: frame the new group once React Flow knows every new node and the sheet has closed
          // (its focus return can otherwise land after the move). Gives up after about 2 s.
          // Timers, not animation frames. In a background tab the board does not update, so the
          // clock only runs while the tab is visible: the move happens when the person comes back.
          let waited = 0;
          const tryFrame = () => {
            if (!document.hidden) waited += 50;
            const ready = ids.every((id) => flow.getNode(id));
            if (ready && waited > 320) frameNodes(ids, 600);
            else if (waited < 2000) window.setTimeout(tryFrame, 50);
          };
          window.setTimeout(tryFrame, 50);
        }}
      />
    </div>
    </div>
  );
}

/**
 * "AI named this board" (WB-2). The AI sets the title directly, so this says so and offers a way
 * to change it. Goes away on its own after 8 s (user decision), but the timer pauses while the
 * pointer is on it or focus is inside it, so nobody loses it mid-reach. Rename stays one click
 * away on the title itself.
 */
const TITLE_TOAST_MS = 8000;
function ToastMotion({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const resting = reduce ? { opacity: 1 } : { opacity: 1, y: 0 };
  return (
    <motion.div
      className="pointer-events-auto"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={resting}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
    >
      {children}
    </motion.div>
  );
}

function TitleToast({ title }: { title: string }) {
  const close = () => useStore.setState({ titleToast: undefined });
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const t = window.setTimeout(close, TITLE_TOAST_MS);
    return () => window.clearTimeout(t);
  }, [held, title]);
  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) setHeld(false);
      }}
      role="status" className="flex w-max max-w-[min(640px,calc(100vw-40px))] items-center gap-3 rounded-[13px] border border-line bg-ink py-1.5 pr-1.5 pl-3 text-[13px] text-white shadow-raised">
      <HugeiconsIcon icon={SparklesIcon} aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-white/80" />
      <span className="min-w-0 truncate">
        AI named this board <span className="font-semibold">“{title}”</span>
      </span>
      <button
        type="button"
        onClick={() => {
          close();
          const el = document.querySelector<HTMLInputElement>('input[aria-label="Board title"]');
          el?.focus();
          el?.select();
        }}
        className="pressable h-7 shrink-0 rounded-[7px] bg-white/15 px-2.5 font-medium hover:bg-white/25"
      >
        Rename
      </button>
      <button
        type="button"
        onClick={() => {
          close();
          board.setTitle('', 'user');
        }}
        className="pressable key-quiet key-dark-quiet h-7 shrink-0 rounded-[7px] px-2 font-medium text-white/80 hover:text-white"
      >
        Undo
      </button>
      <button type="button" aria-label="Close" onClick={close} className="pressable key-quiet key-dark-quiet flex size-7 shrink-0 items-center justify-center rounded-[7px] text-white/70 hover:text-white">
        <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/**
 * After a meeting session lands (user, 6 Dec: the only toast was "AI named this board", whose Undo
 * cleared the title and the AI named it again). Says what was added; Undo takes all of it back in
 * one step: notes, sections, title, Problem and decisions. Same timing as the title toast.
 */
function PlacedToast({ notes, sections, decisions, research }: { research?: boolean; notes: number; sections: number; decisions: number }) {
  const close = () => useStore.setState({ placedToast: undefined });
  const [held, setHeld] = useState(false);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (held) return;
    const t = window.setTimeout(close, TITLE_TOAST_MS);
    return () => window.clearTimeout(t);
  }, [held]);
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) setHeld(false);
      }}
      role="status"
      className="flex w-max max-w-[min(640px,calc(100vw-40px))] items-center gap-3 rounded-[13px] border border-line bg-ink py-1.5 pr-1.5 pl-4 text-[13px] text-white shadow-raised"
    >
      <span className="min-w-0">
        {stale
          ? 'Other changes came after it. Use Undo in the toolbar, or Ctrl+Z, to step back.'
          : `Added ${plural(notes, 'note')} in ${plural(sections, 'section')}${decisions ? ` and locked ${plural(decisions, 'decision')}` : ''} from ${research ? 'selected context' : 'the meeting'}. Edit or move them, or select some and ask the Agent what to do next.`}
      </span>
      {!stale && (
        <button
          type="button"
          onClick={() => {
            if (board.undoPlacement()) close();
            else setStale(true);
          }}
          className="pressable key-dark h-7 shrink-0 rounded-[7px] bg-white/15 px-2.5 font-medium hover:bg-white/25"
        >
          Undo
        </button>
      )}
      <button type="button" aria-label="Close" onClick={close} className="pressable key-quiet key-dark-quiet flex size-7 shrink-0 items-center justify-center rounded-[7px] text-white/70 hover:text-white">
        <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/** Locked decisions 5.3: "Locked: ..." with Undo and Close. Same timing as the title toast. */
function LockToast({ text, notice }: { id: string; text: string; notice?: string }) {
  const close = () => useStore.setState({ lockToast: undefined });
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const t = window.setTimeout(close, TITLE_TOAST_MS);
    return () => window.clearTimeout(t);
  }, [held, text]);
  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) setHeld(false);
      }}
      role="status"
      className="flex w-max max-w-[min(640px,calc(100vw-40px))] items-center gap-3 rounded-[13px] border border-line bg-ink py-1.5 pr-1.5 pl-3 text-[13px] text-white shadow-raised"
    >
      <LockGlyph className="size-4 text-white/80" />
      <span className="min-w-0">
        <span className="block truncate">
          {/^\d+ notes$/.test(text) ? (
            <>Locked {text}.</>
          ) : (
            <>
              Locked: <span className="font-semibold">“{shorten(text, 70)}”</span>
            </>
          )}
        </span>
        {notice && <span className="block text-[12px] text-white/70">{notice}</span>}
      </span>
      <button
        type="button"
        onClick={() => {
          close();
          board.undo();
        }}
        className="pressable key-dark h-7 shrink-0 rounded-[7px] bg-white/15 px-2.5 font-medium hover:bg-white/25"
      >
        Undo
      </button>
      <button type="button" aria-label="Close" onClick={close} className="pressable key-quiet key-dark-quiet flex size-7 shrink-0 items-center justify-center rounded-[7px] text-white/70 hover:text-white">
        <HugeiconsIcon icon={Cancel01Icon} aria-hidden size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/** BP-3: a suggestion becomes a note marked AI, placed by (and attributed to) this person. */
function placeSuggestion(s: { id: string; text: string }, at: { x: number; y: number }) {
  const boardId = useStore.getState().boardId;
  if (boardId) placeChatIdea(boardId, s, at);
}

/** MP-9: other people's cursors, drawn in world space so they track while this person pans and zooms. */
function Cursors() {
  const peers = useStore((s) => s.peers);
  const { x, y, zoom } = useViewport();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      {peers.map((p) =>
        p.cursor ? (
          <div
            key={p.clientId}
            className="absolute top-0 left-0 transition-transform duration-75 ease-linear"
            style={{ transform: `translate(${p.cursor.x * zoom + x}px, ${p.cursor.y * zoom + y}px)` }}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" style={{ color: p.color }}>
              <path d="M2 1.5 15.5 8 9.2 9.6 6.4 16z" fill="currentColor" stroke="white" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
            <span className="ml-3 rounded-sm px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white" style={{ background: p.color }}>
              {p.name}
            </span>
          </div>
        ) : null,
      )}
    </div>
  );
}

function ZoomControls({ onFit }: { onFit: () => void }) {
  const flow = useReactFlow();
  const btn = 'pressable key-quiet flex size-9 items-center justify-center rounded-[9px] text-ink-2 hover:bg-surface-2 hover:text-ink';
  return (
    <div role="group" aria-label="Zoom" className="flex items-center gap-0.5 rounded-[14px] border border-line bg-surface p-1 shadow-card">
      <button type="button" aria-label="Zoom out" className={btn} onClick={() => flow.zoomOut({ duration: 160 })}>
        <HugeiconsIcon icon={MinusSignIcon} aria-hidden size={18} strokeWidth={1.5} />
      </button>
      <button type="button" aria-label="Zoom in" className={btn} onClick={() => flow.zoomIn({ duration: 160 })}>
        <HugeiconsIcon icon={Add01Icon} aria-hidden size={18} strokeWidth={1.5} />
      </button>
      <button type="button" aria-label="Fit to content" className={cx(btn, 'w-auto px-2.5 text-[13px] font-medium')} onClick={onFit}>
        Fit
      </button>
    </div>
  );
}
