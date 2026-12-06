import test from 'node:test';
import assert from 'node:assert/strict';
import { continueList } from './note-list.ts';

const at = (value: string, caret = value.length) => continueList(value, caret, caret);

test('plain text gets a normal new line', () => {
  assert.equal(at('Just a thought'), null);
  assert.equal(at(''), null);
});

test('a dash item starts the next dash item', () => {
  assert.deepEqual(at('- one'), { value: '- one\n- ', caret: 8 });
});

test('star and bullet markers carry on', () => {
  assert.equal(at('* one')?.value, '* one\n* ');
  assert.equal(at('• one')?.value, '• one\n• ');
});

test('numbers count up, with either punctuation', () => {
  assert.equal(at('1. one')?.value, '1. one\n2. ');
  assert.equal(at('9) nine')?.value, '9) nine\n10) ');
});

test('an indent is kept', () => {
  assert.equal(at('  - nested')?.value, '  - nested\n  - ');
});

test('an empty item ends the list', () => {
  assert.deepEqual(at('- one\n- '), { value: '- one\n', caret: 6 });
  assert.deepEqual(at('- '), { value: '', caret: 0 });
  assert.deepEqual(at('1. a\n2. b\n3. '), { value: '1. a\n2. b\n', caret: 10 });
});

test('only the line with the caret counts', () => {
  assert.equal(at('- one\nplain'), null);
  assert.deepEqual(at('- one\ntwo', 5), { value: '- one\n- \ntwo', caret: 8 });
});

test('splitting a line in the middle moves the rest to the new item', () => {
  assert.deepEqual(at('- onetwo', 5), { value: '- one\n- two', caret: 8 });
});

test('a caret inside the marker, or a selection, is a normal new line', () => {
  assert.equal(at('- one', 1), null);
  assert.equal(continueList('- one', 2, 5), null);
});

test('a dash without a space is not a list', () => {
  assert.equal(at('-one'), null);
  assert.equal(at('12345. too long to be a list number'), null);
});
