import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyPeople, leadingName, rankPeople, splitMentions } from './key-people.ts';

test('leadingName reads an owner prefix and skips labels and options', () => {
  assert.equal(leadingName('Nameer Khan: Share the Sarvam Cyber deck.'), 'Nameer Khan');
  assert.equal(leadingName('Priya: send the invite'), 'Priya');
  assert.equal(leadingName('Option A: cut onboarding'), null);
  assert.equal(leadingName('Question: who owns this?'), null);
  assert.equal(leadingName('Next steps: other'), null);
  assert.equal(leadingName('the team: ship it'), null);
  assert.equal(leadingName('No prefix here'), null);
});

test('keyPeople keeps names that lead at least two notes', () => {
  const notes = ['Nameer Khan: Post the invites.', 'Nameer Khan: Share the deck.', 'Priya: Book the room.', 'Plain note'];
  assert.deepEqual(keyPeople(notes), ['Nameer Khan']);
});

test('splitMentions marks whole-word mentions only', () => {
  assert.deepEqual(splitMentions('Nameer Khan: ask Nameer Khanna and Nameer Khan.', ['Nameer Khan']), [
    { text: 'Nameer Khan', person: true },
    { text: ': ask Nameer Khanna and ' },
    { text: 'Nameer Khan', person: true },
    { text: '.' },
  ]);
  assert.deepEqual(splitMentions('Nothing here', ['Priya']), [{ text: 'Nothing here' }]);
});

test('rankPeople counts full names and short forms and keeps those mentioned enough', () => {
  const text = 'Nameer Khan opened. Nameer said the deck is ready. Priya agreed. Later Nameer will post it. Republic TV called.';
  const ranked = rankPeople(text, [
    { name: 'Nameer Khan', aliases: ['Nameer'] },
    { name: 'Priya', aliases: [] },
    { name: 'the host', aliases: [] },
  ]);
  assert.deepEqual(ranked, [{ name: 'Nameer Khan', aliases: ['Nameer'], mentions: 3 }]);
});

test('rankPeople does not count a longer word that starts with the name', () => {
  assert.deepEqual(rankPeople('Ravi, Ravindra, Ravindra, Ravindra', [{ name: 'Ravi' }], 2), []);
});
