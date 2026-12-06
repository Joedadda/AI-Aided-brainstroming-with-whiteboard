import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDuckDuckGo, searchAll } from './web-search.ts';

const PAGE = `
<div class="result"><h2><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fa%3Fx%3D1&amp;rut=abc">Splitting <b>bills</b> &amp; trips</a></h2>
<a class="result__snippet" href="x">How groups <b>split</b> costs.</a></div>
<div class="result"><h2><a rel="nofollow" class="result__a" href="https://example.net/b">Second result</a></h2>
<a class="result__snippet" href="x">Another snippet.</a></div>
<div class="result"><h2><a rel="nofollow" class="result__a" href="javascript:alert(1)">Bad link</a></h2></div>`;

test('reads titles, unwrapped links and snippets, and drops non-web links', () => {
  const r = parseDuckDuckGo(PAGE);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { title: 'Splitting bills & trips', url: 'https://example.org/a?x=1', snippet: 'How groups split costs.' });
  assert.equal(r[1].url, 'https://example.net/b');
});

test('offline mode returns canned results without any network call, with repeated links removed', async () => {
  const r = await searchAll(['one', 'one'], true);
  assert.ok(r.length > 0 && r.length <= 6);
  assert.equal(new Set(r.map((x) => x.url)).size, r.length);
});
