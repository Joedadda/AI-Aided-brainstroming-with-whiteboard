import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAPS, InvalidDraft, checkDraft, withPassages, NOTE_MAX, shortNote } from './draft.ts';

const segs = Array.from({ length: 10 }, (_, i) => ({ id: `S${i + 1}`, speaker: i % 2 ? 'Dev' : 'Asha', text: `Segment ${i + 1} text` }));
const note = (text: string, sourceIds = ['S1'], kind: 'idea' | 'question' | 'decision' = 'idea') => ({ text, kind, sourceIds });

test('unknown source ids are dropped, and a note left with none goes', () => {
  const d = checkDraft(
    { title: 'T', problem: '', sections: [{ title: 'A', notes: [note('Keep me please', ['S1', 'S99']), note('Drop me now', ['S42']), note('Also kept here', ['s2']), note('Third one stays', ['S3'])] }] },
    segs,
  );
  assert.deepEqual(
    d.sections[0].notes.map((n) => [n.text, n.sourceIds]),
    [
      ['Keep me please', ['S1']],
      ['Also kept here', ['S2']],
      ['Third one stays', ['S3']],
    ],
  );
});

test('markdown and bullet prefixes are stripped', () => {
  const d = checkDraft({ title: '**Board**', problem: '', sections: [{ title: '## Pricing', notes: [note('- **Bold** idea one'), note('2. Second idea `code`', ['S2']), note('*Third* idea', ['S3'])] }] }, segs);
  assert.equal(d.title, 'Board');
  assert.equal(d.sections[0].title, 'Pricing');
  assert.deepEqual(d.sections[0].notes.map((n) => n.text), ['Bold idea one', 'Second idea code', 'Third idea']);
});

test('a generic second clause is removed from a suggested Problem question', () => {
  const problem = 'How can we make the skip link easier to find';
  const d = checkDraft({
    title: 'Onboarding',
    problem: `${problem}, and what still needs to be clarified before the next review?`,
    sections: [{ title: 'Skip link', notes: [note('Review the welcome screen'), note('Check skip link placement', ['S2']), note('Test at the next review', ['S3'])] }],
  }, segs);
  assert.equal(d.problem, `${problem}?`);
});

test('near duplicates are removed', () => {
  const d = checkDraft(
    {
      title: 'T',
      problem: '',
      sections: [
        { title: 'A', notes: [note('Fix the invite link on Android.'), note('fix the invite link on android', ['S2']), note('Fix the invite link on Android phones', ['S3']), note('Redraw the screen', ['S4'])] },
        { title: 'B', notes: [note('Fix the invite link on Android!', ['S5']), note('Ask about reminders', ['S6'])] },
      ],
    },
    segs,
  );
  assert.deepEqual(d.sections[0].notes.map((n) => n.text), ['Fix the invite link on Android.', 'Redraw the screen']);
  assert.deepEqual(d.sections[1].notes.map((n) => n.text), ['Ask about reminders']);
});

test('empty sections are dropped and long meetings keep every note in the sections', () => {
  const many = (p: string, n: number) => Array.from({ length: n }, (_, i) => note(`${p} distinct idea number ${i} about ${p}${i}x`, [`S${(i % 10) + 1}`]));
  const d = checkDraft(
    {
      title: 'T',
      problem: '',
      sections: [
        { title: 'Empty', notes: [note('gone', ['S77'])] },
        { title: 'A', notes: many('alpha', 12) },
        { title: 'B', notes: many('beta', 12) },
        { title: 'C', notes: many('gamma', 12) },
        { title: 'D', notes: many('delta', 5) },
      ],
    },
    segs,
  );
  assert.equal(d.sections.length, 4);
  assert.equal(d.sections.reduce((a, s) => a + s.notes.length, 0), 41);
  assert.equal(d.moreTopics!.length, 0);
});

test('past the safety limits, notes move to moreTopics and none are dropped', () => {
  const many = (p: string, n: number) => Array.from({ length: n }, (_, i) => note(`${p} distinct idea number ${i} about ${p}${i}x`, [`S${(i % 10) + 1}`]));
  const sections = Array.from({ length: 14 }, (_, k) => ({ title: `T${k}`, notes: many(`w${k}x`, k === 0 ? 25 : 12) }));
  const d = checkDraft({ title: 'T', problem: '', sections }, segs);
  const kept = d.sections.reduce((a, s) => a + s.notes.length, 0);
  const spilled = (d.moreTopics ?? []).reduce((a, t) => a + t.notes.length, 0);
  assert.equal(d.sections.length, CAPS.sections);
  assert.ok(d.sections.every((s) => s.notes.length <= CAPS.perSection));
  assert.equal(kept, CAPS.total);
  assert.equal(kept + spilled, 25 + 13 * 12);
});

test('fewer than 3 notes left is invalid', () => {
  assert.throws(() => checkDraft({ title: 'T', problem: '', sections: [{ title: 'A', notes: [note('One'), note('Two', ['S99'])] }] }, segs), InvalidDraft);
});

test('passages are attached by id', () => {
  const v = withPassages({ title: 'T', problem: '', sections: [{ title: 'A', notes: [note('x', ['S2', 'S3'])] }] }, segs);
  assert.deepEqual(v.sections[0].notes[0].passages.map((p) => p.id), ['S2', 'S3']);
  assert.equal(v.sections[0].notes[0].passages[0].speaker, 'Dev');
});

test('a "question" with no question mark becomes an idea', () => {
  const d = checkDraft({ title: 'T', problem: '', sections: [{ title: 'A', notes: [note('Four offices cancelled', ['S1'], 'question'), note('Who owns this?', ['S2'], 'question'), note('Ship it', ['S3'], 'decision')] }] }, segs);
  assert.deepEqual(d.sections[0].notes.map((n) => n.kind), ['idea', 'question', 'decision']);
});

// ---- Locked decisions (PRD 8.4, 9A; acceptance check 17) ----

const known = [{ id: 'D1', realId: 'd_real1', text: 'Fix the invite step first' }];

test('an unknown conflictsWith id from the model is dropped; a known one maps to the real id', () => {
  const d = checkDraft(
    {
      title: 'T',
      problem: '',
      sections: [
        {
          title: 'A',
          notes: [
            { ...note('Start with reminders'), conflictsWith: 'D1', conflictLine: 'Puts reminders first' },
            { ...note('Some other idea', ['S2']), conflictsWith: 'D9', conflictLine: 'Made up' },
            { ...note('Third idea here', ['S3']), conflictsWith: 'd_invented' },
          ],
        },
      ],
    },
    segs,
    known,
  );
  assert.deepEqual(
    d.sections[0].notes.map((n) => [n.conflictsWith, n.conflictLine]),
    [
      ['d_real1', 'Puts reminders first'],
      [null, ''],
      [null, ''],
    ],
  );
});

test('meeting decisions: real ids only, capped at 10 with the rest kept as notes, no duplicates of each other or of a decision in force, sectionRef resolved', () => {
  const dec = (text: string, sourceIds = ['S1'], sectionRef: string | null = null) => ({ text, reasons: 'Because', sourceIds, sectionRef });
  const d = checkDraft(
    {
      title: 'T',
      problem: '',
      sections: [{ title: 'Owners', notes: [note('One idea'), note('Two idea', ['S2']), note('Three idea', ['S3'])] }],
      decisions: [
        dec('Android release by day six', ['S1'], 'Owners'),
        dec('Android release by day six'),
        dec('Fix the invite step first'),
        dec('No source left', ['S99']),
        dec('Decision three'),
        dec('Decision four'),
        dec('Decision five'),
        dec('Decision six'),
        dec('Decision seven'),
        dec('Decision eight'),
        dec('Decision nine'),
        dec('Decision ten'),
        dec('Decision eleven'),
        dec('Decision twelve'),
      ],
    },
    segs,
    known,
  );
  assert.equal(d.decisions!.length, 10);
  assert.deepEqual(d.moreTopics!.find((t) => t.title === 'More agreements')!.notes.map((n) => n.text), ['Decision twelve']);
  assert.equal(d.decisions![0].sectionIndex, 0);
  assert.ok(!d.decisions!.some((x) => /invite step|No source/.test(x.text)));
  assert.equal(d.decisions!.filter((x) => x.text === 'Android release by day six').length, 1);
});

test('a 35-note meeting keeps every note in its sections, and next steps are all kept', () => {
  const many = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => note(`${prefix}${i} item${i} thing${i}`, [`S${(i % 10) + 1}`]));
  const d = checkDraft(
    {
      title: 'T',
      problem: '',
      sections: [
        { title: 'A', notes: many('Alpha', 10) },
        { title: 'B', notes: many('Beta', 8) },
        { title: 'C', notes: many('Gamma', 8) },
        { title: 'D', notes: many('Delta', 2) },
        { title: 'E', notes: many('Epsilon', 2) },
        { title: 'F', notes: many('Zeta', 2) },
        { title: 'G', notes: many('Eta', 3) },
      ],
      nextSteps: Array.from({ length: 22 }, (_, i) => ({ owner: i % 2 ? 'Disha' : '', text: `Do task ${i + 1}`, sourceIds: ['S1'] })),
      moreTopics: [{ title: 'LinkedIn', notes: [note('LinkedIn plan is late', ['S9'])] }],
    },
    segs,
  );
  const kept = d.sections.reduce((a, s) => a + s.notes.length, 0);
  const spilled = (d.moreTopics ?? []).reduce((a, t) => a + t.notes.length, 0);
  assert.equal(kept, 10 + 8 + 8 + 2 + 2 + 2 + 3);
  assert.equal(spilled, 1);
  assert.equal(d.sections.length, 7);
  assert.ok(d.moreTopics!.some((t) => t.title === 'LinkedIn'));
  assert.equal(d.nextSteps!.length, 22);
  assert.equal(d.nextSteps![1].owner, 'Disha');
});

test('meeting notes are one short line, cut at a word boundary when the model runs long', () => {
  const long = 'Move the invite step to after the first shared expense so new users see value before they are asked to bring in flatmates';
  const note = shortNote(long);
  assert.ok(note.length <= NOTE_MAX);
  assert.ok(long.startsWith(note));
  assert.ok(long[note.length] === ' ' || long.length === note.length);
  assert.equal(shortNote('Skip link is hard to find'), 'Skip link is hard to find');
});
