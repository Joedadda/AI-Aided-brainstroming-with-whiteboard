import assert from 'node:assert/strict';
import test from 'node:test';
import { cardsForTurn, cardsInSession } from './session-cards.ts';
import type { Snapshot } from './types.ts';

const a = { id: 'a', text: 'First card', author: 'Asha' };
const b = { id: 'b', text: 'Second card', author: 'Dev' };
const extra = { id: 'c', text: 'Turn focus', author: 'Dev' };
const snapshot: Snapshot = { problem: '', boardTitle: '', chips: [], notes: [a, b] };

test('session cards follow reservation order and skip duplicate and missing IDs', () => {
  const selected = { ...snapshot, reservedNoteIds: ['b', 'missing', 'a', 'b'] };
  assert.deepEqual(cardsInSession(selected), [b, a]);
  assert.deepEqual(cardsInSession(selected, new Set(['a'])), [a]);
});

test('an empty reservation list differs from a whole-board snapshot', () => {
  assert.deepEqual(cardsInSession(snapshot), [a, b]);
  assert.deepEqual(cardsInSession({ ...snapshot, reservedNoteIds: [] }), []);
});

test('turn focus adds prompt context without affecting saved cards', () => {
  const turn = { ...snapshot, reservedNoteIds: ['a'], focusedNotes: [extra] };
  assert.deepEqual(cardsInSession(turn), [a]);
  assert.deepEqual(cardsForTurn(turn), [extra, a]);
});
