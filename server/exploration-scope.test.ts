import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENT_LIMITS } from '../shared/agent-schema.ts';
import type { Snapshot } from '../shared/types.ts';
import { shouldContinue, takeCards } from './exploration-scope.ts';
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
