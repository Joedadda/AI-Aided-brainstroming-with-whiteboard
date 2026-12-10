import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedLine, reportToShare, tidyBody } from './share-schema.ts';

const report = reportToShare({
  title: 'Split by usage',
  summary: 'Split costs by what each person used. Equal splits felt unfair.',
  findings: [{ text: 'People want fairness', reason: 'Four of five said so' }],
  evidence: [{ text: 'Survey of five', source: 'Ana', supports: 1 }],
  objections: [],
  rejected_directions: [],
  open_questions: [{ text: 'What about guests?' }],
});

test('a report keeps its parts in order, drops empty ones and keeps reasons and sources', () => {
  assert.deepEqual(report.sections.map((s) => s.heading), ['Findings', 'Evidence', 'Open questions']);
  assert.equal(report.sections[0].items[0], 'People want fairness Why: Four of five said so');
  assert.equal(report.sections[1].items[0], 'Survey of five (Source: Ana)');
});

test('the changed line names removed sections and counts points', () => {
  const cut = { ...report, sections: report.sections.slice(0, 2) };
  assert.equal(changedLine(report, cut), 'Removed “Open questions”.');
  const reworded = { ...report, summary: 'Split by usage.', sections: [{ ...report.sections[0], items: ['People want it fair'] }, ...report.sections.slice(1)] };
  assert.equal(changedLine(report, reworded), 'Reworded the summary, reworded 1 point.');
  assert.equal(changedLine(report, report), '');
});

test('tidyBody drops empty sections and falls back to the old title', () => {
  const b = tidyBody({ title: ' ', summary: '  a  b ', sections: [{ heading: 'X', items: [' ', 'y'] }, { heading: '', items: ['z'] }] }, 'Old');
  assert.deepEqual(b, { title: 'Old', summary: 'a b', sections: [{ heading: 'X', items: ['y'] }] });
});
