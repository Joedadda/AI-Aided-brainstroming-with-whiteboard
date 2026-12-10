import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBoardInstruction, isIdeasAsk, isReportAsk } from './chat-intent.ts';

// Asks that must reach the whiteboard agent. The first group is what stopped working after 26 Nov.
const BOARD = [
  'Add a note about pricing',
  'add a note saying "Offer a free trial"',
  'Can you add a note that says invites are hard to find?',
  'Could you please create a section called Pricing',
  'Could we add a note about pricing?',
  'Make a section for onboarding ideas',
  'Make three sections: setup, invites and reminders',
  'Put these in a new section called Android link',
  'put these notes into groups',
  'I want you to sort these by effort',
  'Please group the notes by theme',
  'Can you sort everything into this sprint, next sprint and later?',
  'Okay, now move the pricing notes into Pricing',
  'Rename the Ideas section to Directions',
  'Change the title of the first section to Setup',
  'Rewrite this note so it is shorter',
  'Amend the note about invites to mention QR codes',
  'Reword these to be clearer',
  'Shorten them',
  'Update the second note',
  'Lock this as a decision',
  'Create three sticky notes for the risks, then lock them',
  'Delete the duplicate notes',
  'Tidy up the board',
  'These should be grouped by theme',
  'The pricing notes need to be moved into one section',
  'Add more ideas like these',
  'Add a new column for later',
  'Merge the two sections about onboarding',
  // 7 Dec: the request was not the first sentence, so it went to plain chat and the reply refused.
  'No this seems fine. Can you add it to the board as notes?',
  'Looks good! Put these on the board.',
  'Thanks, that works.\nAdd them as sticky notes',
];

// Ordinary conversation: stays in the chat.
const CHAT = [
  'What are the strongest objections?',
  'What are we not seeing?',
  'Why would people skip the invite step?',
  'Summarise what the team has said about pricing',
  'Write a short summary of these',
  'Explain why these two notes disagree',
  'Is the first section a good fit for the problem?',
  'Move on to the next risk',
  'Can we move on to the next risk?',
  'How do I add a section?',
  'Tell me more about the second finding',
  'Thanks, that helps',
  'Do you think the QR code idea would work?',
  'Compare option A and option B',
];

test('board requests, however they are phrased, go to the agent', () => {
  for (const text of BOARD) assert.equal(isBoardInstruction(text), true, text);
});

test('ordinary conversation stays in the chat', () => {
  for (const text of CHAT) assert.equal(isBoardInstruction(text), false, text);
});

test('ideas asks are not board requests, and board requests are not ideas asks', () => {
  for (const text of ['Give me some ideas', 'Suggest a few alternatives', 'Any ideas for the invite step?', 'Add some ideas about onboarding', 'Come up with new angles']) {
    assert.equal(isIdeasAsk(text), true, text);
    assert.equal(isBoardInstruction(text), false, text);
  }
  for (const text of BOARD) assert.equal(isIdeasAsk(text), false, text);
});

test('report asks are recognised and board asks are not mistaken for them', () => {
  for (const text of ['Draft a report', 'Can you make a report now?', 'Could we draft a report?', 'Please write the report']) assert.equal(isReportAsk(text), true, text);
  for (const text of ['Add a note about the report', 'Make a section called Report']) assert.equal(isReportAsk(text), false, text);
});

test('whole-board draft requests are distinct from ordinary board edits', async () => {
  const { isBuildBoardAsk, BUILD_BOARD_REPLY } = await import('./chat-intent.ts');
  for (const ask of ['create a board for me', 'Can you build a board from this research paper?', 'Make me a board out of these links', 'set up the whiteboard from my context', 'Fill the board using the competitor notes', 'Build the board from the meeting transcript', 'Okay. Turn these links into a board.']) {
    assert.ok(isBuildBoardAsk(ask), ask);
    assert.ok(isBoardInstruction(ask), `${ask} still goes to the agent`);
  }
  for (const ask of ['Add a note about pricing', 'What is on the board?', 'Sort these into groups', 'Build a section on this board']) {
    assert.ok(!isBuildBoardAsk(ask), ask);
  }
  assert.doesNotMatch(BUILD_BOARD_REPLY, /\u2014/);
});

test('a board draft request still routes when its opening words are clipped', async () => {
  const { isBuildBoardAsk } = await import('./chat-intent.ts');
  assert.ok(isBuildBoardAsk('You to build me a board from this content. Put tasks for Sanket in their own section.'));
});
