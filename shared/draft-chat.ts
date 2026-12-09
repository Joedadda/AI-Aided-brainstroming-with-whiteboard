import { z } from 'zod';

/*
  Draft chat (10 Dec): talk to the Agent while reviewing a board draft built from a meeting or from
  Context sources. It is the same Agent in a fresh conversation:
  - It changes the draft: untick, tick back, rename sections, add notes and sections, reword notes
    and decisions, move notes between sections. These land in the draft at once, with Undo.
  - It can also change the board itself: it writes a board request, which goes to the board planner
    and comes back as the usual "Change the board?" card.
  Nothing in the draft reaches the board until the person presses Add to board.

  Ids the model sees: next-step sections T1, T2 with notes T1.1; sections S1, S2 with notes S1.1;
  decisions D1. Ids always refer to the draft as the model saw it, before this turn's changes.
*/

export const DRAFT_CHAT_LIMITS = { message: 1000, history: 12, saved: 40, note: 220, decision: 300, title: 40 } as const;

export interface DraftChatTurn {
  role: 'user' | 'assistant';
  text: string;
  /** What the Agent changed in the draft this turn, so the line under the reply survives a reopen. */
  applied?: string;
  /** The board request it sent to the planner this turn. */
  board?: string;
}

export const DraftChatTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().max(4000),
  applied: z.string().max(400).optional(),
  board: z.string().max(600).optional(),
});

export interface DraftNote { text: string; on: boolean; kind?: string }
export interface DraftGroup<N extends DraftNote = DraftNote> { title: string; notes: N[] }
export interface DraftDecision { text: string; on: boolean }
export interface DraftRows<N extends DraftNote = DraftNote, D extends DraftDecision = DraftDecision> {
  steps: DraftGroup<N>[];
  sections: DraftGroup<N>[];
  decisions: D[];
}
export type DraftItems = DraftRows;

const noteSchema = z.object({ text: z.string().max(260), on: z.boolean(), kind: z.string().max(20).optional() });
const groupSchema = z.object({ title: z.string().max(40), notes: z.array(noteSchema).max(200) });
export const DraftItemsSchema = z.object({
  steps: z.array(groupSchema).max(200),
  sections: z.array(groupSchema).max(200),
  decisions: z.array(z.object({ text: z.string().max(300), on: z.boolean() })).max(10),
});

export const DraftChange = z.object({
  action: z.enum(['exclude', 'include', 'rename', 'edit', 'move', 'add']),
  /** What it acts on. For add: the section to add to, or "" for a new section named in title. */
  id: z.string().default(''),
  /** move: the section to move to, or "" for a new section named in title. */
  to: z.string().default(''),
  /** rename: the new name. add or move into a new section: its name. */
  title: z.string().default(''),
  /** edit and add: the note text. */
  text: z.string().default(''),
  kind: z.enum(['idea', 'question']).default('idea'),
});
export type DraftChange = z.infer<typeof DraftChange>;

export const DraftChatAnswer = z.object({
  reply: z.string(),
  changes: z.array(DraftChange).default([]),
  /** A change to the team board itself, written as a direct request for the board planner, or "". */
  board: z.string().default(''),
});
export type DraftChatAnswer = z.infer<typeof DraftChatAnswer>;

/** The draft as numbered lines for the model, ticked state included. */
export function draftOutline(items: DraftRows) {
  const lines: string[] = [];
  const group = (prefix: string, groups: DraftGroup[]) =>
    groups.forEach((g, i) => {
      const on = g.notes.filter((n) => n.on).length;
      lines.push(`${prefix}${i + 1} section "${g.title || 'Untitled section'}" (${on} of ${g.notes.length} ticked)`);
      g.notes.forEach((n, j) => lines.push(`  ${prefix}${i + 1}.${j + 1} [${n.on ? 'x' : ' '}]${n.kind === 'question' ? ' question:' : ''} ${n.text}`));
    });
  group('T', items.steps);
  group('S', items.sections);
  items.decisions.forEach((d, i) => lines.push(`D${i + 1} decision [${d.on ? 'x' : ' '}] ${d.text}`));
  return lines.join('\n') || '(the draft is empty)';
}

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s: string) => s.trim().toLowerCase();

export interface Applied<N extends DraftNote, D extends DraftDecision> {
  items: DraftRows<N, D>;
  unticked: number;
  ticked: number;
  renamed: number;
  edited: number;
  moved: number;
  added: number;
  /** Section names touched, in order, for the line under the reply. */
  touched: string[];
  /** Changes that pointed at nothing in the draft, or were missing what they need. */
  ignored: number;
}

/**
  Applies the Agent's changes to a copy of the draft. Ids are read against the draft as it was before
  this turn, so a move earlier in the list never shifts what a later id means. Unknown ids are skipped.
  `make` builds a new note row (the sheet adds its own fields, such as empty source passages).
*/
export function applyDraftChanges<N extends DraftNote, D extends DraftDecision>(
  rows: DraftRows<N, D>,
  changes: DraftChange[],
  make: (text: string, kind: 'idea' | 'question') => N,
): Applied<N, D> {
  const items: DraftRows<N, D> = {
    steps: rows.steps.map((g) => ({ ...g, notes: g.notes.map((n) => ({ ...n })) })),
    sections: rows.sections.map((g) => ({ ...g, notes: g.notes.map((n) => ({ ...n })) })),
    decisions: rows.decisions.map((d) => ({ ...d })),
  };
  // Every id resolved once, to the copied objects, before anything moves.
  const groups = new Map<string, DraftGroup<N>>();
  const notes = new Map<string, N>();
  const decisions = new Map<string, D>();
  const index = (prefix: string, list: DraftGroup<N>[]) =>
    list.forEach((g, i) => {
      groups.set(`${prefix}${i + 1}`, g);
      g.notes.forEach((n, j) => notes.set(`${prefix}${i + 1}.${j + 1}`, n));
    });
  index('T', items.steps);
  index('S', items.sections);
  items.decisions.forEach((d, i) => decisions.set(`D${i + 1}`, d));

  const out = { unticked: 0, ticked: 0, renamed: 0, edited: 0, moved: 0, added: 0, ignored: 0 };
  const touched: string[] = [];
  const touch = (t: string) => {
    const name = t || 'Untitled section';
    if (!touched.includes(name)) touched.push(name);
  };
  const ownerOf = (n: N) => [...items.steps, ...items.sections].find((g) => g.notes.includes(n));
  // A new section named by the Agent, or an existing one with that name.
  const sectionNamed = (title: string) => {
    const name = clean(title, DRAFT_CHAT_LIMITS.title);
    if (!name) return undefined;
    const found = [...items.sections, ...items.steps].find((g) => norm(g.title) === norm(name));
    if (found) return found;
    const g: DraftGroup<N> = { title: name, notes: [] };
    items.sections.push(g);
    return g;
  };
  const setOn = (item: { on: boolean }, on: boolean) => {
    if (item.on === on) return false;
    item.on = on;
    if (on) out.ticked++;
    else out.unticked++;
    return true;
  };

  for (const c of changes) {
    const id = c.id.trim().toUpperCase();
    const g = groups.get(id);
    const n = notes.get(id);
    const d = decisions.get(id);
    if (c.action === 'exclude' || c.action === 'include') {
      const on = c.action === 'include';
      if (g) {
        let any = false;
        for (const x of g.notes) any = setOn(x, on) || any;
        if (any) touch(g.title);
      } else if (n) {
        if (setOn(n, on)) touch(ownerOf(n)?.title ?? '');
      } else if (d) {
        if (setOn(d, on)) touch('Decisions');
      } else out.ignored++;
    } else if (c.action === 'rename') {
      const title = clean(c.title, DRAFT_CHAT_LIMITS.title);
      if (!g || !title) out.ignored++;
      else if (g.title !== title) {
        g.title = title;
        out.renamed++;
        touch(title);
      }
    } else if (c.action === 'edit') {
      if (n) {
        const text = clean(c.text, DRAFT_CHAT_LIMITS.note);
        if (!text) out.ignored++;
        else if (text !== n.text) {
          n.text = text;
          n.on = true;
          out.edited++;
          touch(ownerOf(n)?.title ?? '');
        }
      } else if (d) {
        const text = clean(c.text, DRAFT_CHAT_LIMITS.decision);
        if (!text) out.ignored++;
        else if (text !== d.text) {
          d.text = text;
          d.on = true;
          out.edited++;
          touch('Decisions');
        }
      } else out.ignored++;
    } else if (c.action === 'move') {
      const to = c.to.trim() ? groups.get(c.to.trim().toUpperCase()) : sectionNamed(c.title);
      const from = n && ownerOf(n);
      if (!n || !from || !to) out.ignored++;
      else if (from !== to) {
        from.notes.splice(from.notes.indexOf(n), 1);
        to.notes.push(n);
        out.moved++;
        touch(to.title);
      }
    } else if (c.action === 'add') {
      const text = clean(c.text, DRAFT_CHAT_LIMITS.note);
      const to = c.id.trim() ? g : sectionNamed(c.title);
      if (!text || !to) out.ignored++;
      else {
        to.notes.push(make(text, c.kind));
        out.added++;
        touch(to.title);
      }
    }
  }
  // A section emptied by moves stays (it adds nothing to the board): decisions point at sections by position.
  return { items, ...out, touched };
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The plain line under the reply, or '' when nothing changed. */
export function appliedLine(a: Pick<Applied<DraftNote, DraftDecision>, 'unticked' | 'ticked' | 'renamed' | 'edited' | 'moved' | 'added' | 'touched'>) {
  const parts = [
    a.added && `added ${count(a.added, 'note', 'notes')}`,
    a.edited && `reworded ${count(a.edited, 'item', 'items')}`,
    a.moved && `moved ${count(a.moved, 'note', 'notes')}`,
    a.unticked && `unticked ${count(a.unticked, 'item', 'items')}`,
    a.ticked && `ticked ${count(a.ticked, 'item', 'items')} back`,
    a.renamed && `renamed ${count(a.renamed, 'section', 'sections')}`,
  ].filter(Boolean) as string[];
  if (!parts.length) return '';
  const first = parts[0][0].toUpperCase() + parts[0].slice(1);
  const where = a.touched.slice(0, 3).map((t) => `“${t}”`);
  const more = a.touched.length > 3 ? ` and ${a.touched.length - 3} more` : '';
  return `${[first, ...parts.slice(1)].join(', ')} in ${where.join(', ')}${more}.`;
}

/** Plain rows for the server check: a new note is just text, kind and ticked. */
export const plainNote = (text: string, kind: 'idea' | 'question'): DraftNote => ({ text, kind, on: true });
