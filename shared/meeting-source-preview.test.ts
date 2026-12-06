import assert from 'node:assert/strict';
import test from 'node:test';
import { meetingSourcePreview } from './meeting-source-preview.ts';

test('selects a single action from a summary joined by speaker names', () => {
  const action = 'Share the 200 and 1,500 account lists with the group (Nameer Khan)';
  const passages = [{
    id: 'S1',
    text: `Next steps (Speaker 1) Post the invites in the events channel (Nameer Khan) ${action} Review the startup blog (Nameer Khan)`,
  }];
  assert.deepEqual(meetingSourcePreview('Nameer Khan: Share the 200 and 1500 account lists.', passages), [
    { id: 'S1', text: action },
  ]);
});

test('adds a second quote when it backs up a different part of the note', () => {
  const passages = [
    { id: 'S1', speaker: 'Dev', text: 'Publish the enterprise pricing page on Friday. Check the staff roster.' },
    { id: 'S2', speaker: 'Mira', text: 'Send the procurement checklist to partners.' },
  ];
  assert.deepEqual(meetingSourcePreview('Publish the enterprise pricing page Friday and send partners the procurement checklist.', passages), [
    { id: 'S1', speaker: 'Dev', text: 'Publish the enterprise pricing page on Friday.' },
    passages[1],
  ]);
});

test('bounds a long unbroken sentence around the matching evidence', () => {
  const text = `${'earlier discussion continued without decisions '.repeat(20)}deliver the onboarding prototype on Friday`;
  const [excerpt] = meetingSourcePreview('Deliver the onboarding prototype Friday.', [{ id: 'S1', speaker: 'Mira Shah', text }]);
  assert.ok(excerpt.text.startsWith('…'));
  assert.ok(excerpt.text.includes('deliver the onboarding prototype on Friday'));
  assert.ok(`${excerpt.speaker} ${excerpt.text}`.split(/\s+/).length <= 40);
  assert.ok(excerpt.text.length + excerpt.speaker!.length <= 280);
});

test('falls back to the first source sentence when wording has no match', () => {
  const passages = [{ id: 'S1', text: 'Nous devons inviter les chercheurs. Le rendez-vous est demain.' }];
  assert.deepEqual(meetingSourcePreview('Research recruitment', passages), [
    { id: 'S1', text: 'Nous devons inviter les chercheurs.' },
  ]);
  assert.deepEqual(meetingSourcePreview('Research recruitment', []), []);
});
