import test from 'node:test';
import assert from 'node:assert/strict';
import { readLine, replyBlocks } from './reply-blocks.ts';

const plain = (text: string) => ({ label: '', text });

test('one block of text is one paragraph', () => {
  assert.deepEqual(replyBlocks('Four objections. First, the sample is small.'), [
    { type: 'paragraph', lines: [plain('Four objections. First, the sample is small.')] },
  ]);
});

test('blank lines split paragraphs and extra blank lines do nothing', () => {
  const blocks = replyBlocks('One.\n\n\n\nTwo.\nStill two.\r\n\r\nThree.');
  assert.deepEqual(blocks.map((b) => b.type === 'paragraph' && b.lines.map((l) => l.text)), [['One.'], ['Two.', 'Still two.'], ['Three.']]);
});

test('dash lines make a bullet list', () => {
  assert.deepEqual(replyBlocks('Short answer.\n\n- a\n- b\n* c\n• d'), [
    { type: 'paragraph', lines: [plain('Short answer.')] },
    { type: 'list', ordered: false, start: 1, items: [[plain('a')], [plain('b')], [plain('c')], [plain('d')]] },
  ]);
});

test('numbered items stay one list across blank lines and keep their lines', () => {
  const blocks = replyBlocks('Options.\n\n1. Simplify setup.\nEvidence for: two reviews.\nAgainst: thin.\n\n2) Fix invites.\n\nMy read: invites.');
  assert.deepEqual(blocks, [
    { type: 'paragraph', lines: [plain('Options.')] },
    {
      type: 'list', ordered: true, start: 1, items: [
        [plain('Simplify setup.'), { label: 'Evidence for', text: 'two reviews.' }, { label: 'Against', text: 'thin.' }],
        [plain('Fix invites.')],
      ],
    },
    { type: 'paragraph', lines: [{ label: 'My read', text: 'invites.' }] },
  ]);
});

test('a plain line right after a list ends it', () => {
  assert.deepEqual(replyBlocks('Three directions:\n1. a\n2. b\nWhich one fits?'), [
    { type: 'paragraph', lines: [{ label: '', text: 'Three directions:' }] },
    { type: 'list', ordered: true, start: 1, items: [[plain('a')], [plain('b')]] },
    { type: 'paragraph', lines: [plain('Which one fits?')] },
  ]);
});

test('a locked decision warning is its own block, even with no blank line after it', () => {
  const blocks = replyBlocks('This goes against a locked decision: "No reminders".\nThis goes against a locked decision: "Web only".\nSend a weekly email.\n- a');
  assert.deepEqual(blocks, [
    { type: 'warning', text: 'This goes against a locked decision: "No reminders".' },
    { type: 'warning', text: 'This goes against a locked decision: "Web only".' },
    { type: 'paragraph', lines: [plain('Send a weekly email.')] },
    { type: 'list', ordered: false, start: 1, items: [[plain('a')]] },
  ]);
  assert.equal(replyBlocks('It goes against a locked decision, I think.')[0].type, 'paragraph');
});

test('a list that starts at another number keeps that number', () => {
  const [block] = replyBlocks('3. Third\n4. Fourth');
  assert.equal(block.type === 'list' && block.start, 3);
});

test('switching between numbers and dashes starts a new list', () => {
  assert.deepEqual(replyBlocks('1. a\n- b').map((b) => b.type === 'list' && b.ordered), [true, false]);
});

test('labels are short and capitalised', () => {
  assert.deepEqual(readLine('Open question: who signs off?'), { label: 'Open question', text: 'who signs off?' });
  assert.deepEqual(readLine('Layout and consistency: messy'), { label: 'Layout and consistency', text: 'messy' });
  assert.equal(readLine('The problem is simple: setup').label, '');
  assert.equal(readLine('Meet at 10:30 tomorrow').label, '');
  assert.equal(readLine('see https://example.com').label, '');
  assert.equal(readLine('Summary of the critique:').label, '');
  assert.equal(readLine('lowercase: no').label, '');
});

test('half-typed streaming text still parses', () => {
  assert.deepEqual(replyBlocks('Answer.\n\n- one\n- tw'), [
    { type: 'paragraph', lines: [plain('Answer.')] },
    { type: 'list', ordered: false, start: 1, items: [[plain('one')], [plain('tw')]] },
  ]);
  assert.deepEqual(replyBlocks(''), []);
});
