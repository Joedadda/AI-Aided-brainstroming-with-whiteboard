import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENT_LIMITS } from '../shared/agent-schema.ts';
import type { Snapshot } from '../shared/types.ts';
import { scopeLine, shouldContinue, takeCards, withLiveChips } from './exploration-scope.ts';
import { prompts, type DecisionCtx } from './prompts.ts';

const note = (id: string) => ({ id, text: 'Card ' + id, author: 'Asha' });
const previous: Snapshot = { problem: '', boardTitle: '', chips: [], notes: [note('a'), note('b')], reservedNoteIds: ['a', 'b'] };

test('explicit new ignores even a provided exploration ID, and omitted mode requires an ID to continue', () => {
  assert.equal(shouldContinue('new', 'old'), false);
  assert.equal(shouldContinue('continue'), true);
  assert.equal(shouldContinue(undefined), false);
  assert.equal(shouldContinue(undefined, 'old'), true);
});

test('new takes only picked cards and continue unions existing live cards before applying the cap', () => {
  const many = Array.from({ length: AGENT_LIMITS.scopeNotes }, (_, i) => note(String(i)));
  const live = new Set(['b', ...many.map(({ id }) => id)]);
  assert.deepEqual(takeCards(undefined, live, many), many);
  assert.deepEqual(takeCards(previous, live, [note('b'), ...many]), [note('b'), ...many.slice(0, -1)]);
  assert.deepEqual(previous.reservedNoteIds, ['a', 'b']);
});

test('the private chat prompt uses session cards and includes all locked decisions passed to it', () => {
  const decisions = Array.from({ length: 4 }, (_, i): DecisionCtx => ({
    id: 'D' + i, realId: String(i), text: 'Locked choice ' + i, reasons: '', scope: 'section', section: 'Section ' + i,
  }));
  const system = prompts.canvasChat({ ...previous, reservedNoteIds: ['a'], focusedNotes: [note('turn')] }, decisions);
  assert.match(system, /selected="false">Card a/);
  assert.match(system, /selected="true">Card turn/);
  assert.doesNotMatch(system, /Card b/);
  for (const { text } of decisions) assert.ok(system.includes(text));
});

const chip = (id: string, status: 'ready' | 'pending' | 'error', type: 'link' | 'text' = 'text') => ({ id, type, title: 'Chip ' + id, summary: 'About ' + id, source: 'src', status });

test('each turn re-reads ready board chips, keeps private chips and cards, and names chips still being read', () => {
  const withPrivate: Snapshot = { ...previous, chips: [{ id: 'old', type: 'text', title: 'Old', summary: '', source: '' }, { id: 'mine', type: 'text', title: 'Mine', summary: '', source: 'x', private: true }] };
  const live = withLiveChips(withPrivate, [chip('new', 'ready'), chip('late', 'pending', 'link'), chip('bad', 'error')]);
  assert.deepEqual(live.chips.map((c) => c.id), ['new', 'mine']);
  assert.deepEqual(live.pendingChips, ['a link']);
  assert.deepEqual(live.reservedNoteIds, ['a', 'b']);
  const system = prompts.canvasChat(live, [], undefined, scopeLine(live));
  assert.match(system, /Chip new/);
  assert.match(system, /Still being read, so not available yet: a link/);
  assert.doesNotMatch(system, /title="Old"/);
});

test('the scope line counts what the prompt is given', () => {
  const s: Snapshot = { ...previous, chips: [{ id: 'c', type: 'text', title: 'C', summary: '', source: '' }] };
  assert.equal(scopeLine(s), 'Using 2 cards from this session and 1 context item. Other cards on the board are not included.');
  const turn = { ...s, focusedNotes: [note('a'), note('x'), note('y')] };
  assert.equal(scopeLine(turn), 'Using 3 selected cards, 1 card from this session and 1 context item. Other cards on the board are not included.');
  assert.equal(scopeLine({ ...turn, chips: [] }, { wholeBoard: true }), 'Using the whole board (3 cards) and 1 card from this session.');
  assert.equal(scopeLine({ problem: '', boardTitle: '', notes: [], chips: [], reservedNoteIds: [] }), 'Using the Problem only. No cards or context items. Other cards on the board are not included.');
  assert.match(scopeLine({ ...s, pendingChips: ['a link'] }), /Still being read: a link\.$/);
});

test('a selected section title reaches the prompt even when the section has no notes', () => {
  const emptySection = {
    ...previous,
    focusedSectionTitles: ['Ideas <draft>'],
    focusedNotes: [],
  };
  const system = prompts.canvasChat(emptySection, []);
  assert.match(system, /<section>Ideas [^<]+draft[^<]+<\/section>/);
  assert.match(system, /selected="false">Card a/);
  assert.match(scopeLine(emptySection), /Using 1 selected section \(“Ideas <draft>”\) and 2 cards from this session\./);
});

test('the decision chat prompt weighs both sides instead of leaning on objections (fix list 3.5)', () => {
  const body = { title: 'Fix the invite step', summary: 'Invites fail on Android.' } as never;
  const system = prompts.canvasChat({ ...previous, reports: [{ id: 'r1', body }, { id: 'r2', body }] });
  assert.match(system, /Weigh both sides evenly/);
  assert.match(system, /Do not default to objections/);
  assert.doesNotMatch(prompts.canvasChat(previous), /Weigh both sides/);
});
