import { NOTE_GAP, SECTION_HEAD, SECTION_PAD, STICKY } from './ydoc.ts';

/*
  Board auto-layout (user request, 6 Dec). Pure; tested in board-layout.test.ts.

  - A section with notes in it is an auto-layout grid: notes fill left to right, top to bottom,
    NOTE_GAP apart, with SECTION_PAD on all four sides (the top pad is measured from the header bar).
    The width sets the number of columns; the height hugs the notes, but never goes below a
    section's minH (AI sections side by side share a height, user 7 Dec).
  - Notes never overlap, and never spill out of a section.
  - When a section grows, everything below it (or to its right) moves by the same amount, so the
    spacing between them stays as it was. Anything it now overlaps is moved to ITEM_GAP clear of it.
  - A loose note dropped on top of something is nudged to the nearest free spot.
*/

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface LayoutNote extends Rect {
  id: string;
  sectionId: string | null;
}
export interface LayoutSection extends Rect {
  id: string;
  /** A kept floor for the height (AI sections side by side match). The height still grows to fit. */
  minH?: number;
}

/** Standard space put between two things that were overlapping. */
export const ITEM_GAP = 48;
/** The header (title, lock and "Take section with you") needs two columns of width. */
export const MIN_COLS = 2;

export const colsForWidth = (w: number) => Math.max(MIN_COLS, Math.floor((w - 2 * SECTION_PAD + NOTE_GAP) / (STICKY + NOTE_GAP)));
export const widthForCols = (cols: number) => 2 * SECTION_PAD + cols * STICKY + (cols - 1) * NOTE_GAP;
export const MIN_SECTION_W = widthForCols(MIN_COLS);
export const MIN_SECTION_H = SECTION_HEAD + STICKY + SECTION_PAD;

const right = (r: Rect) => r.x + r.w;
const bottom = (r: Rect) => r.y + r.h;
export const overlaps = (a: Rect, b: Rect, gap = 0) =>
  a.x < right(b) + gap && right(a) + gap > b.x && a.y < bottom(b) + gap && bottom(a) + gap > b.y;
const centreIn = (n: Rect, s: Rect) => {
  const cx = n.x + n.w / 2;
  const cy = n.y + n.h / 2;
  return cx >= s.x && cx <= right(s) && cy >= s.y && cy <= bottom(s);
};

/**
 * Lay out one section's notes as a grid. Order is reading order: the row a note sits in, then
 * its centre from left to right. A note just dropped in (in `moved`) takes the slot nearest its
 * drop point, and the others shift along.
 */
export function layoutSection(section: Rect & { minH?: number }, members: LayoutNote[], moved: ReadonlySet<string> = new Set()) {
  const cols = colsForWidth(section.w);
  const w = widthForCols(cols);
  const positions = new Map<string, { x: number; y: number }>();
  if (!members.length) return { rect: { ...section, w: Math.max(section.w, MIN_SECTION_W) }, positions };

  // Row bands from the notes that stayed put (already in a grid, or placed by hand on an old board).
  const still = members.filter((m) => !moved.has(m.id)).sort((a, b) => a.y - b.y || a.x - b.x);
  const bands: { top: number; bottom: number }[] = [];
  for (const m of still) {
    const last = bands[bands.length - 1];
    if (last && m.y < last.top + STICKY / 2) last.bottom = Math.max(last.bottom, bottom(m));
    else bands.push({ top: m.y, bottom: bottom(m) });
  }
  const rowOf = (m: LayoutNote) => {
    if (!moved.has(m.id)) {
      const i = bands.findIndex((b, j) => m.y >= b.top && (j === bands.length - 1 || m.y < bands[j + 1].top));
      return Math.max(0, i);
    }
    const cy = m.y + m.h / 2;
    if (!bands.length) return 0;
    for (let i = 0; i < bands.length; i++) if (cy < bands[i].bottom + NOTE_GAP / 2) return i;
    return bands.length; // below every row: a new last row
  };
  const order = members
    .map((m, i) => ({ m, row: rowOf(m), cx: m.x + m.w / 2, i }))
    .sort((a, b) => a.row - b.row || a.cx - b.cx || a.i - b.i)
    .map((o) => o.m);

  const rows: LayoutNote[][] = [];
  order.forEach((m, i) => (rows[Math.floor(i / cols)] ??= []).push(m));
  let y = section.y + SECTION_HEAD;
  rows.forEach((row, r) => {
    row.forEach((m, c) => positions.set(m.id, { x: section.x + SECTION_PAD + c * (STICKY + NOTE_GAP), y }));
    y += Math.max(...row.map((m) => m.h)) + (r < rows.length - 1 ? NOTE_GAP : 0);
  });
  return { rect: { x: section.x, y: section.y, w, h: Math.max(y - section.y + SECTION_PAD, section.minH ?? 0) }, positions };
}

/** The nearest spot for `r` that keeps `gap` clear of every obstacle. */
export function findFreeSpot(r: Rect, obstacles: Rect[], gap = NOTE_GAP): { x: number; y: number } {
  const free = (c: Rect) => !obstacles.some((o) => overlaps(c, o, gap));
  if (free(r)) return { x: r.x, y: r.y };
  const dist = (c: Rect) => Math.hypot(c.x - r.x, c.y - r.y);
  const seen = new Set<string>();
  let frontier: Rect[] = [r];
  let best = null as Rect | null;
  for (let depth = 0; depth < 4 && frontier.length; depth++) {
    const next: Rect[] = [];
    for (const c of frontier) {
      for (const o of obstacles) {
        if (!overlaps(c, o, gap)) continue;
        for (const cand of [
          { ...c, x: o.x - c.w - gap },
          { ...c, x: right(o) + gap },
          { ...c, y: o.y - c.h - gap },
          { ...c, y: bottom(o) + gap },
        ]) {
          const key = `${Math.round(cand.x)},${Math.round(cand.y)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (free(cand)) {
            if (!best || dist(cand) < dist(best)) best = cand;
          } else if (next.length < 400) next.push(cand);
        }
      }
    }
    // Anything found at this depth is nearer than what a deeper search would give in practice.
    if (best) break;
    frontier = next;
  }
  if (best) return { x: best.x, y: best.y };
  // Last resort: under everything.
  return { x: r.x, y: Math.max(...obstacles.map(bottom)) + gap };
}

type Top = { id: string; kind: 'note' | 'section'; rect: Rect };

/**
 * Push things out of the way of items that grew or moved. `changes` gives each mover's rect
 * before and after. Movement is measured from where everything started, so a chain of pushes
 * never moves anything twice.
 */
export function pushAway(items: Top[], changes: { id: string; before: Rect; after: Rect; overlapOnly?: boolean }[]) {
  const orig = new Map(items.map((t) => [t.id, { ...t.rect }]));
  const cur = new Map(items.map((t) => [t.id, { ...t.rect }]));
  const queue = [...changes];
  for (const c of changes) cur.set(c.id, { ...c.after });
  let guard = 0;
  while (queue.length && guard++ < 5000) {
    const { id, before, after, overlapOnly } = queue.shift()!;
    const dy = bottom(after) - bottom(before);
    const dx = right(after) - right(before);
    for (const t of items) {
      if (t.id === id) continue;
      const o = orig.get(t.id)!;
      const now = cur.get(t.id)!;
      const hit = overlaps(after, now);
      const hOverlap = now.x < right(after) && right(now) > after.x;
      const vOverlap = now.y < bottom(after) && bottom(now) > after.y;
      let nx = now.x;
      let ny = now.y;
      if (overlapOnly) {
        // Dropped or resized: only what it now covers moves, to ITEM_GAP below or right of it.
        if (!hit) continue;
        if (o.y >= before.y) ny = bottom(after) + ITEM_GAP;
        else if (o.x >= before.x) nx = right(after) + ITEM_GAP;
      } else if (hOverlap && o.y >= before.y && (dy > 0 || hit)) {
        const target = o.y - bottom(before) >= 0 ? o.y + Math.max(dy, 0) : bottom(after) + ITEM_GAP;
        ny = Math.max(now.y, target);
      } else if (vOverlap && o.x >= before.x && (dx > 0 || hit)) {
        const target = o.x - right(before) >= 0 ? o.x + Math.max(dx, 0) : right(after) + ITEM_GAP;
        nx = Math.max(now.x, target);
      }
      if (nx !== now.x || ny !== now.y) {
        const moved = { ...now, x: nx, y: ny };
        cur.set(t.id, moved);
        queue.push({ id: t.id, before: o, after: moved });
      }
    }
  }
  return cur;
}

export interface SettleResult {
  notes: Map<string, { x: number; y: number; sectionId: string | null }>;
  sections: Map<string, Rect>;
}

/**
 * Bring the board to a tidy state after a change. `moved` names notes and sections that were
 * just added, dragged or resized: they give way, not the things that were already there.
 * Returns only what changed.
 */
export function settle(
  notesIn: LayoutNote[],
  sectionsIn: LayoutSection[],
  moved: ReadonlySet<string> = new Set(),
  /** Things the layout never moves (Reports and Decisions). Dropped notes and sections keep clear of them. */
  fixed: Rect[] = [],
): SettleResult {
  const notes = new Map(notesIn.map((n) => [n.id, { ...n }]));
  const sections = new Map(sectionsIn.map((s) => [s.id, { ...s }]));
  const translate = (ids: string[], dx: number, dy: number) =>
    ids.forEach((id) => {
      const n = notes.get(id)!;
      n.x += dx;
      n.y += dy;
    });
  const inside = (s: Rect) => [...notes.values()].filter((n) => centreIn(n, s)).map((n) => n.id);

  // 1. Sections never overlap each other. One that was just moved gives way; else the later one.
  const secOrder = [...sections.values()].sort((a, b) => Number(moved.has(b.id)) - Number(moved.has(a.id)));
  for (const s of secOrder) {
    const others: Rect[] = [...[...sections.values()].filter((o) => o.id !== s.id), ...(moved.has(s.id) ? fixed : [])];
    if (!others.some((o) => overlaps(s, o))) continue;
    const at = findFreeSpot(s, others, ITEM_GAP);
    translate(inside(s), at.x - s.x, at.y - s.y);
    s.x = at.x;
    s.y = at.y;
  }

  // 2. Membership: a note belongs to the section its centre sits in.
  const secList = [...sections.values()];
  for (const n of notes.values()) n.sectionId = secList.find((s) => centreIn(n, s))?.id ?? null;

  // 3. Grid each section that has notes; the height hugs them.
  const grown: { id: string; before: Rect; after: Rect; overlapOnly?: boolean }[] = [];
  for (const s of secList) {
    const members = [...notes.values()].filter((n) => n.sectionId === s.id);
    if (!members.length) continue;
    const before = { x: s.x, y: s.y, w: s.w, h: s.h };
    // Notes carried along by their section's drag kept their order: only notes dropped in reorder.
    const dropped = new Set(moved.has(s.id) ? [] : members.filter((m) => moved.has(m.id)).map((m) => m.id));
    const { rect, positions } = layoutSection(s, members, dropped);
    positions.forEach((p, id) => Object.assign(notes.get(id)!, p));
    Object.assign(s, rect);
    if (rect.w > before.w || rect.h > before.h) grown.push({ id: s.id, before, after: { ...rect } });
  }
  // A section just dropped or resized pushes away what it now covers, too.
  for (const s of secList) {
    if (moved.has(s.id) && !grown.some((g) => g.id === s.id)) grown.push({ id: s.id, before: { ...s }, after: { ...s }, overlapOnly: true });
  }

  // 4. Push the neighbours of grown sections, keeping their spacing.
  const top: Top[] = [
    ...secList.map((s) => ({ id: s.id, kind: 'section' as const, rect: { x: s.x, y: s.y, w: s.w, h: s.h } })),
    ...[...notes.values()].filter((n) => !n.sectionId).map((n) => ({ id: n.id, kind: 'note' as const, rect: { x: n.x, y: n.y, w: n.w, h: n.h } })),
  ];
  if (grown.length) {
    const pushed = pushAway(top, grown);
    for (const t of top) {
      const p = pushed.get(t.id)!;
      const dx = p.x - t.rect.x;
      const dy = p.y - t.rect.y;
      if (!dx && !dy) continue;
      if (t.kind === 'section') {
        const s = sections.get(t.id)!;
        translate([...notes.values()].filter((n) => n.sectionId === s.id).map((n) => n.id), dx, dy);
        s.x += dx;
        s.y += dy;
      } else translate([t.id], dx, dy);
      t.rect = p;
    }
  }

  // 5. Loose notes never overlap anything. A note just moved gives way first.
  const loose = [...notes.values()].filter((n) => !n.sectionId).sort((a, b) => Number(moved.has(b.id)) - Number(moved.has(a.id)));
  for (const n of loose) {
    const obstacles: Rect[] = [
      ...[...sections.values()],
      ...[...notes.values()].filter((o) => !o.sectionId && o.id !== n.id),
      ...fixed,
    ];
    if (!obstacles.some((o) => overlaps(n, o))) continue;
    const at = findFreeSpot(n, obstacles, NOTE_GAP);
    n.x = at.x;
    n.y = at.y;
    // Nudged into a section's centre is impossible: free spots keep clear of sections.
  }

  // Only what changed.
  const out: SettleResult = { notes: new Map(), sections: new Map() };
  for (const n of notesIn) {
    const m = notes.get(n.id)!;
    if (Math.round(m.x) !== Math.round(n.x) || Math.round(m.y) !== Math.round(n.y) || m.sectionId !== n.sectionId)
      out.notes.set(n.id, { x: Math.round(m.x), y: Math.round(m.y), sectionId: m.sectionId });
  }
  for (const s of sectionsIn) {
    const m = sections.get(s.id)!;
    if (['x', 'y', 'w', 'h'].some((k) => Math.round(m[k as keyof Rect]) !== Math.round(s[k as keyof Rect])))
      out.sections.set(s.id, { x: Math.round(m.x), y: Math.round(m.y), w: Math.round(m.w), h: Math.round(m.h) });
  }
  return out;
}
