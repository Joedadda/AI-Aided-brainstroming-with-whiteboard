import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guessKind } from './context-kind.ts';

const filler = ' The team looked at the numbers from the last release and compared them with the plan.'.repeat(4);

test('a bare link is a link', () => {
  assert.deepEqual(guessKind('https://example.com/page?x=1'), { kind: 'link', sure: true });
  assert.deepEqual(guessKind('  http://a.b/c  '), { kind: 'link', sure: true });
  assert.equal(guessKind('see https://example.com for more').kind, 'text');
});

test('transcripts are meetings', () => {
  assert.deepEqual(guessKind('WEBVTT\n\n00:00.000 --> 00:06.000\n<v Mira>Hello.'), { kind: 'meeting', sure: true });
  assert.deepEqual(guessKind('1\n00:00:01,000 --> 00:00:04,000\nHello there.'), { kind: 'meeting', sure: true });
  assert.deepEqual(guessKind('Asha: We need to decide.\nRavi: The tooltip tested badly.\nAsha: Drop it.'), { kind: 'meeting', sure: true });
  assert.deepEqual(guessKind('Asha: We need to decide. Ravi: The tooltip tested badly. Asha: Drop it. Meera: I will draft it.'), { kind: 'meeting', sure: true });
  assert.deepEqual(guessKind('[00:01:12] Ravi Kumar: Hello.\n[00:01:20] Asha: Hi.\n[00:01:30] Ravi Kumar: Shall we start?'), { kind: 'meeting', sure: true });
});

test('a summary with meeting words is a meeting', () => {
  assert.deepEqual(guessKind(`Minutes of the pricing sync.${filler} Action items: Meera drafts the copy.`), { kind: 'meeting', sure: true });
});

test('labels at the start of lines are not speakers', () => {
  const notes = 'Note: people skip the tooltip.\nSummary: onboarding is weak.\nQuestion: do we need video?';
  assert.deepEqual(guessKind(notes), { kind: 'text', sure: true });
});

test('one speaker is not a meeting', () => {
  assert.equal(guessKind('Asha: first.\nAsha: second.\nAsha: third.').kind, 'text');
});

test('short text is settled as text, long unclear text asks the AI', () => {
  assert.deepEqual(guessKind('People skip the tooltip.'), { kind: 'text', sure: true });
  assert.deepEqual(guessKind(`Interview with a parent.${filler}`), { kind: 'text', sure: false });
});

