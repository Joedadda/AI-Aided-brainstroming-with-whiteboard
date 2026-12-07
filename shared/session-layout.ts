import type { NoteKind } from './meeting-schema.ts';
import type { StickyColor } from './types.ts';
import { NOTE_GAP, SECTION_HEAD, SECTION_PAD, STICKY } from './ydoc.ts';

// Meeting addendum 9: where an approved session goes on the canvas. Pure; tested in
// session-layout.test.ts. The model never chooses positions.

/** Idea yellow, question pink, decision green (the board's own note colours). */
export const KIND_COLOR: Record<NoteKind, StickyColor> = { idea: 'yellow', question: 'pink', decision: 'green' };

/**
 * A section fills left to right, top to bottom (the board's reading order). Short sections are two
 * notes wide; one column was too narrow, the header squeezed its title to a single letter.
 * Long ones grow sideways as well as down (user, 6 Dec: a 20-note section was one tall strip):
 * about one and a half times as wide as tall, never more than MAX_COLS across.
 */
export const COLS = 2;
export const MAX_COLS = 5;
export function colsFor(n: number) {
  if (n <= 4) return COLS;
  return Math.min(MAX_COLS, Math.max(COLS, Math.ceil(Math.sqrt(n * 1.5))));
}
/**
 * Sections the AI makes in one go share one column count (user, 7 Dec: one long narrow section
 * crowded its header and looked out of place next to the others). Three columns at least, so the
 * title, lock and Explore privately fit; wide enough for the biggest section, up to MAX_COLS.
 */
export const BATCH_MIN_COLS = 3;
export function batchCols(counts: number[]) {
  return Math.min(MAX_COLS, Math.max(BATCH_MIN_COLS, colsFor(Math.max(0, ...counts))));
}
export const SECTION_GAP = 80;
export const SECTIONS_PER_ROW = 4;
/** Space between existing content and the new group. */
export const GROUP_GAP = 160;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutInput {
  sections: { title: string; notes: { text: string; kind: NoteKind; sourceIds: string[] }[] }[];
  /** Existing notes and sections in world coordinates. */
  existing: Rect[];
  /** Used only when the board is empty. */
  viewCentre: { x: number; y: number };
}

export interface LaidSection extends Rect {
  title: string;
  minH: number;
  notes: { text: string; kind: NoteKind; sourceIds: string[]; color: StickyColor; x: number; y: number }[];
}

export function sectionSize(n: number, cols = colsFor(n)) {
  const rows = Math.ceil(Math.max(n, 1) / cols);
  return { w: SECTION_PAD * 2 + cols * STICKY + (cols - 1) * NOTE_GAP, h: SECTION_HEAD + rows * STICKY + (rows - 1) * NOTE_GAP + SECTION_PAD };
}

export const boundsOf = (rs: Rect[]): Rect | null => {
  if (!rs.length) return null;
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

export function layoutSessionDraft(input: LayoutInput): { sections: LaidSection[]; bounds: Rect } {
  // Relative layout first: columns of sections, wrapping after SECTIONS_PER_ROW.
  const rel: LaidSection[] = [];
  let rowY = 0;
  const cols = batchCols(input.sections.map((s) => s.notes.length));
  for (let i = 0; i < input.sections.length; i += SECTIONS_PER_ROW) {
    const row = input.sections.slice(i, i + SECTIONS_PER_ROW);
    // Sections side by side share the tallest one's height, kept as minH so the board layout holds it.
    const rowH = Math.max(...row.map((s) => sectionSize(s.notes.length, cols).h));
    let x = 0;
    for (const s of row) {
      const size = { ...sectionSize(s.notes.length, cols), h: rowH };
      rel.push({
        title: s.title,
        x,
        y: rowY,
        ...size,
        minH: rowH,
        notes: s.notes.map((n, j) => ({
          ...n,
          color: KIND_COLOR[n.kind],
          x: x + SECTION_PAD + (j % cols) * (STICKY + NOTE_GAP),
          y: rowY + SECTION_HEAD + Math.floor(j / cols) * (STICKY + NOTE_GAP),
        })),
      });
      x += size.w + SECTION_GAP;
    }
    rowY += rowH + SECTION_GAP;
  }
  const size = boundsOf(rel) ?? { x: 0, y: 0, w: 0, h: 0 };

  // Then the origin: below everything already there, left-aligned with it; or centred on the view.
  const content = boundsOf(input.existing);
  const origin = content
    ? { x: content.x, y: content.y + content.h + GROUP_GAP }
    : { x: input.viewCentre.x - size.w / 2, y: input.viewCentre.y - size.h / 2 };
  const ox = Math.round(origin.x);
  const oy = Math.round(origin.y);
  const sections = rel.map((s) => ({ ...s, x: s.x + ox, y: s.y + oy, notes: s.notes.map((n) => ({ ...n, x: n.x + ox, y: n.y + oy })) }));
  return { sections, bounds: { x: ox, y: oy, w: size.w, h: size.h } };
}
