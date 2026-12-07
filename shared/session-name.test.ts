import assert from 'node:assert/strict';
import test from 'node:test';
import { SESSION_NAME_MAX, cleanSessionName, fallbackSessionName, fitSessionName } from './session-name.ts';

test('names are one plain line without markdown or wrapping quotes', () => {
  assert.equal(cleanSessionName('  **Onboarding**\n  drop-off.  '), 'Onboarding drop-off');
  assert.equal(cleanSessionName('"Pricing tiers"'), 'Pricing tiers');
  assert.equal(cleanSessionName('   '), '');
});

test('long names are cut at a word boundary', () => {
  const long = 'word '.repeat(30).trim();
  const fitted = fitSessionName(long);
  assert.ok(fitted.length <= SESSION_NAME_MAX);
  assert.ok(!fitted.endsWith(' '));
  assert.equal(fitted.split(' ').every((w) => w === 'word'), true);
});

test('the fallback uses the first six words of the first message', () => {
  assert.equal(fallbackSessionName('Why do new users skip the invite step after signing up?'), 'Why do new users skip the');
});
