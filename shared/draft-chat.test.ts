import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DraftChange, appliedLine, applyDraftChanges, draftOutline, plainNote, type DraftItems } from './draft-chat.ts';
import { draftChatMock } from '../server/mock.ts';

const draft = (): DraftItems => ({
  steps: [{ title: 'Next steps', notes: [{ text: 'Asha: send the survey', on: true }] }],
  sections: [
    { title: 'Pricing', notes: [{ text: 'Free month', on: true }, { text: 'Is annual cheaper?', on: true, kind: 'question' }] },
    { title: 'Hiring', notes: [{ text: 'Hire a designer', on: true }, { text: 'Hire a PM', on: false }] },
  ],
  decisions: [{ text: 'Launch in March', on: true }],
});
const c = (x: Partial<DraftChange> & Pick<DraftChange, 'action'>) => DraftChange.parse(x);
const apply = (items: DraftItems, changes: DraftChange[]) => applyDraftChanges(items, changes, plainNote);

test('the outline numbers every item and shows what is ticked', () => {
  const o = draftOutline(draft());
  assert.match(o, /^T1 section "Next steps" \(1 of 1 ticked\)/m);
  assert.match(o, /^ {2}S1\.2 \[x\] question: Is annual cheaper\?$/m);
  assert.match(o, /^ {2}S2\.2 \[ \] Hire a PM$/m);
  assert.match(o, /^D1 decision \[x\] Launch in March$/m);
});

test('excluding a section unticks all its notes and counts only real changes', () => {
  const a = apply(draft(), [c({ action: 'exclude', id: 'S2' })]);
  assert.deepEqual(a.items.sections[1].notes.map((n) => n.on), [false, false]);
  assert.equal(a.unticked, 1);
  assert.equal(appliedLine(a), 'Unticked 1 item in “Hiring”.');
});

test('untick, tick back, rename and reword', () => {
  const a = apply(draft(), [
    c({ action: 'exclude', id: 's1.2' }),
    c({ action: 'exclude', id: 'D1' }),
    c({ action: 'include', id: 'S2.2' }),
    c({ action: 'rename', id: 'T1', title: 'Owners' }),
    c({ action: 'edit', id: 'S1.1', text: 'Offer a free first month' }),
  ]);
  assert.equal(a.items.sections[0].notes[1].on, false);
  assert.equal(a.items.decisions[0].on, false);
  assert.equal(a.items.sections[1].notes[1].on, true);
  assert.equal(a.items.steps[0].title, 'Owners');
  assert.equal(a.items.sections[0].notes[0].text, 'Offer a free first month');
  assert.equal(appliedLine(a), 'Reworded 1 item, unticked 2 items, ticked 1 item back, renamed 1 section in “Pricing”, “Decisions”, “Hiring” and 1 more.');
});

test('ids mean the draft as the model saw it, even after a move in the same answer', () => {
  const a = apply(draft(), [
    c({ action: 'move', id: 'S1.1', to: 'S2' }),
    c({ action: 'exclude', id: 'S1.2' }), // still "Is annual cheaper?", though it is now first in Pricing
  ]);
  assert.deepEqual(a.items.sections[0].notes.map((n) => [n.text, n.on]), [['Is annual cheaper?', false]]);
  assert.deepEqual(a.items.sections[1].notes.map((n) => n.text), ['Hire a designer', 'Hire a PM', 'Free month']);
  assert.equal(a.moved, 1);
});

test('add to a section, to a new section, and move into a new section', () => {
  const a = apply(draft(), [
    c({ action: 'add', id: 'S1', text: 'Try a student price', kind: 'idea' }),
    c({ action: 'add', title: 'Risks', text: 'Will churn rise?', kind: 'question' }),
    c({ action: 'move', id: 'S2.1', title: 'Risks' }),
  ]);
  assert.equal(a.items.sections[0].notes.at(-1)!.text, 'Try a student price');
  const risks = a.items.sections.find((s) => s.title === 'Risks')!;
  assert.deepEqual(risks.notes.map((n) => [n.text, n.kind, n.on]), [['Will churn rise?', 'question', true], ['Hire a designer', undefined, true]]);
  assert.equal(a.added, 2);
  // Sections stay in place by position, so decisions that point at them still do.
  assert.equal(a.items.sections[1].title, 'Hiring');
});

test('changes that point at nothing, or miss what they need, change nothing', () => {
  const a = apply(draft(), [
    c({ action: 'exclude', id: 'S9' }),
    c({ action: 'exclude', id: 'S1.7' }),
    c({ action: 'rename', id: 'S1.1', title: 'Not a section' }),
    c({ action: 'edit', id: 'S1.1', text: '  ' }),
    c({ action: 'add', id: 'S9', text: 'Lost' }),
    c({ action: 'move', id: 'S1.1', to: 'S9' }),
  ]);
  assert.equal(a.ignored, 6);
  assert.deepEqual(a.items, draft());
  assert.equal(appliedLine(a), '');
});

test('the input draft is never changed in place', () => {
  const d = draft();
  apply(d, [c({ action: 'exclude', id: 'S1' }), c({ action: 'move', id: 'S1.1', to: 'S2' }), c({ action: 'add', id: 'S1', text: 'x' })]);
  assert.deepEqual(d, draft());
});

test('offline stand-in: removes, puts back, drops questions, adds, sends board asks on, otherwise describes', () => {
  assert.deepEqual(draftChatMock(draft(), 'Remove the hiring stuff').changes.map((x) => [x.action, x.id]), [['exclude', 'S2']]);
  assert.deepEqual(draftChatMock(draft(), 'Put the hiring notes back').changes.map((x) => [x.action, x.id]), [['include', 'S2']]);
  assert.deepEqual(draftChatMock(draft(), 'Drop the questions').changes.map((x) => [x.action, x.id]), [['exclude', 'S1.2']]);
  assert.deepEqual(draftChatMock(draft(), 'Add a note to hiring: Hire a researcher').changes.map((x) => [x.action, x.id, x.text]), [['add', 'S2', 'Hire a researcher']]);
  const board = draftChatMock(draft(), 'Can you add a note on the board: Offer a free trial');
  assert.equal(board.changes.length, 0);
  assert.equal(board.board, 'Add a note on the board: Offer a free trial');
  const plain = draftChatMock(draft(), 'What is this about?');
  assert.equal(plain.changes.length, 0);
  assert.match(plain.reply, /3 sections: Next steps, Pricing, Hiring/);
});
