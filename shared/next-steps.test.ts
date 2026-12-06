import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupSteps } from './next-steps.ts';

const step = (text: string, theme?: string) => ({ text, theme });
const titles = (gs: { title: string; steps: unknown[] }[]) => gs.map((g) => `${g.title} (${g.steps.length})`);

test('few steps stay in one section', () => {
  assert.deepEqual(titles(groupSteps([step('a', 'Website'), step('b', 'Events'), step('c', 'Events')])), ['Next steps (3)']);
  assert.deepEqual(groupSteps([]), []);
});

test('many steps split by theme, in order of first appearance, Other last', () => {
  const steps = [
    step('1', 'Website'), step('2', 'Events'), step('3', 'website'), step('4', 'Events'),
    step('5', 'Social posts'), step('6', 'Social posts'), step('7', 'Hiring'), step('8'),
  ];
  assert.deepEqual(titles(groupSteps(steps)), ['Next steps: Website (2)', 'Next steps: Events (2)', 'Next steps: Social posts (2)', 'Next steps: Other (2)']);
});

test('no themes, or one theme, keeps one section', () => {
  assert.deepEqual(titles(groupSteps(Array.from({ length: 10 }, (_, i) => step(String(i))))), ['Next steps (10)']);
  const mostlyOne = [...Array.from({ length: 6 }, (_, i) => step(String(i), 'Website')), step('x'), step('y', 'Events')];
  assert.equal(groupSteps(mostlyOne).length, 2);
});
