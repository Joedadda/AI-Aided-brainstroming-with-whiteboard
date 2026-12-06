import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ITEM_GAP, layoutSection, overlaps, settle, widthForCols, type LayoutNote, type LayoutSection, type Rect } from './board-layout.ts';
import { NOTE_GAP, SECTION_BAR, SECTION_HEAD, SECTION_PAD, STICKY } from './ydoc.ts';

const note = (id: string, x: number, y: number, h = STICKY, sectionId: string | null = null): LayoutNote => ({ id, x, y, w: STICKY, h, sectionId });
const sec = (id: string, x: number, y: number, cols = 2, h = 300): LayoutSection => ({ id, x, y, w: widthForCols(cols), h });

/** Apply a settle result and return the final board. */
function run(notes: LayoutNote[], sections: LayoutSection[], moved: string[] = []) {
  const r = settle(notes, sections, new Set(moved));
  const n = notes.map((x) => ({ ...x, ...(r.notes.get(x.id) ?? {}) }));
  const s = sections.map((x) => ({ ...x, ...(r.sections.get(x.id) ?? {}) }));
  return { notes: n, sections: s, byId: (id: string) => [...n, ...s].find((x) => x.id === id)! };
}
const inside = (n: Rect, s: Rect) => n.x >= s.x && n.y >= s.y && n.x + n.w <= s.x + s.w && n.y + n.h <= s.y + s.h;

function assertTidy(b: ReturnType<typeof run>) {
  for (const a of b.notes) for (const c of b.notes) if (a !== c) assert.ok(!overlaps(a, c), `${a.id} overlaps ${c.id}`);
  for (const a of b.sections) for (const c of b.sections) if (a !== c) assert.ok(!overlaps(a, c), `${a.id} overlaps ${c.id}`);
  for (const n of b.notes) {
    const s = b.sections.find((x) => x.id === n.sectionId);
    if (s) assert.ok(inside(n, s), `${n.id} spills out of ${s.id}`);
    else for (const x of b.sections) assert.ok(!overlaps(n, x), `loose ${n.id} overlaps ${x.id}`);
  }
}

test('the screenshot case: tall notes no longer overlap or spill, padding is the same on all sides', () => {
  const s = sec('s', 0, 0, 2, 600);
  const b = run(
    [note('a', 30, 70, 280, 's'), note('b', 300, 70, 300, 's'), note('c', 30, 330, 360, 's'), note('d', 300, 330, 300, 's')],
    [s],
  );
  assertTidy(b);
  const S = b.sections[0];
  const [a, bb, c, d] = b.notes;
  assert.equal(a.x - S.x, SECTION_PAD);
  assert.equal(S.x + S.w - (bb.x + bb.w), SECTION_PAD);
  assert.equal(a.y - (S.y + SECTION_BAR), SECTION_PAD);
  assert.equal(S.y + S.h - Math.max(c.y + c.h, d.y + d.h), SECTION_PAD);
  // Second row starts one gap under the tallest note of the first row.
  assert.equal(c.y, a.y + 300 + NOTE_GAP);
  assert.equal(bb.x - (a.x + a.w), NOTE_GAP);
});

test('dropping a note into a full section grows it and inserts at the drop point', () => {
  const s = sec('s', 0, 0, 2);
  const laid = layoutSection(s, [note('a', 0, 0, STICKY, 's'), note('b', 300, 0, STICKY, 's')]);
  const a = { ...note('a', 0, 0, STICKY, 's'), ...laid.positions.get('a')! };
  const bn = { ...note('b', 0, 0, STICKY, 's'), ...laid.positions.get('b')! };
  // Dropped between a and b.
  const drop = note('n', a.x + STICKY / 2 + 10, a.y, STICKY);
  const b = run([a, bn, drop], [{ ...s, ...laid.rect }], ['n']);
  assertTidy(b);
  const order = b.notes.filter((n) => n.sectionId === 's').sort((x, y) => x.y - y.y || x.x - y.x).map((n) => n.id);
  assert.deepEqual(order, ['a', 'n', 'b']);
  assert.equal(b.sections[0].h, SECTION_HEAD + 2 * STICKY + NOTE_GAP + SECTION_PAD);
});

test('a growing section pushes what is below it and keeps the spacing', () => {
  const s = { ...sec('s', 0, 0, 2), h: SECTION_HEAD + STICKY + SECTION_PAD };
  const a = note('a', SECTION_PAD, SECTION_HEAD, STICKY, 's');
  const below = sec('t', 0, s.h + 100, 2, SECTION_HEAD + STICKY + SECTION_PAD);
  const inBelow = note('t1', SECTION_PAD, below.y + SECTION_HEAD, STICKY, 't');
  const further = note('far', 40, below.y + below.h + 70);
  const beside = note('side', s.w + 200, 10);
  const tall = { ...a, h: STICKY + 160 }; // the note grew as someone typed
  const b = run([tall, inBelow, further, beside], [s, below]);
  assertTidy(b);
  const S = b.byId('s');
  const T = b.byId('t');
  assert.equal(T.y - (S.y + S.h), 100, 'gap to the section below is kept');
  assert.equal(b.byId('t1').y - T.y, SECTION_HEAD, 'its notes moved with it');
  assert.equal(b.byId('far').y - (T.y + T.h), 70, 'and the next thing below kept its gap too');
  assert.deepEqual([b.byId('side').x, b.byId('side').y], [beside.x, beside.y], 'things beside it stay put');
});

test('something overlapping a grown section ends up a standard gap below it', () => {
  const s = { ...sec('s', 0, 0, 2), h: SECTION_HEAD + STICKY + SECTION_PAD };
  const a = note('a', SECTION_PAD, SECTION_HEAD, STICKY + 200, 's');
  const loose = note('x', 300, s.h - 50); // already overlapping the section's edge, centre outside
  const b = run([a, loose], [s]);
  assertTidy(b);
  assert.equal(b.byId('x').y, b.byId('s').y + b.byId('s').h + ITEM_GAP);
});

test('a loose note dropped on another loose note is nudged clear, the other stays', () => {
  const b = run([note('a', 0, 0), note('b', 50, 40)], [], ['b']);
  assertTidy(b);
  assert.deepEqual([b.byId('a').x, b.byId('a').y], [0, 0]);
  assert.ok(!overlaps(b.byId('a'), b.byId('b'), NOTE_GAP - 1));
});

test('a section dropped over another one moves clear of it', () => {
  const b = run([], [sec('a', 0, 0), sec('b', 100, 100)], ['b']);
  assertTidy(b);
  assert.deepEqual([b.byId('a').x, b.byId('a').y], [0, 0]);
});

test('dragging a section keeps the order of its notes', () => {
  const s = sec('s', 0, 0, 2);
  const ns = ['a', 'b', 'c'].map((id) => note(id, 0, 0, STICKY, 's'));
  const laid = layoutSection(s, ns);
  const placed = ns.map((n) => ({ ...n, ...laid.positions.get(n.id)! }));
  // The whole thing moved by (500, 500), notes included.
  const b = run(placed.map((n) => ({ ...n, x: n.x + 500, y: n.y + 500 })), [{ ...s, ...laid.rect, x: 500, y: 500 }], ['s', 'a', 'b', 'c']);
  const order = b.notes.sort((x, y) => x.y - y.y || x.x - y.x).map((n) => n.id);
  assert.deepEqual(order, ['a', 'b', 'c']);
});

test('settle is idempotent on a tidy board', () => {
  const first = run([note('a', 10, 90, 260, 's'), note('b', 10, 400, STICKY, 's'), note('x', 900, 900)], [sec('s', 0, 0)]);
  const again = settle(first.notes, first.sections, new Set());
  assert.equal(again.notes.size, 0);
  assert.equal(again.sections.size, 0);
});

test('Reports and Decisions never move: a note dropped on them moves clear instead', () => {
  const side = { x: 1000, y: 0, w: 740, h: 400 };
  const r = settle([note('a', 1100, 100)], [], new Set(['a']), [side]);
  const a = { ...note('a', 1100, 100), ...r.notes.get('a')! };
  assert.ok(!overlaps(a, side));
});
