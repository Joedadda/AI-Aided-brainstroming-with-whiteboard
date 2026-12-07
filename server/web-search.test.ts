import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOutOfCredits, parseDuckDuckGo, providerOrder, resetProviderState, searchAll, searchWeb } from './web-search.ts';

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

// Fallback between the two keyed providers. fetch is stubbed, so nothing leaves the machine.

const braveOk = { web: { results: [{ title: 'From Brave', url: 'https://brave.example/a', description: 'b' }] } };
const tavilyOk = { results: [{ title: 'From Tavily', url: 'https://tavily.example/a', content: 't' }] };

async function withProviders(braveStatus: number, braveBody: string, run: (calls: string[]) => Promise<void>) {
  const realFetch = globalThis.fetch;
  const saved = { b: process.env.BRAVE_SEARCH_API_KEY, t: process.env.TAVILY_API_KEY, o: process.env.WEB_SEARCH_ORDER };
  process.env.BRAVE_SEARCH_API_KEY = 'b-test';
  process.env.TAVILY_API_KEY = 't-test';
  delete process.env.WEB_SEARCH_ORDER;
  resetProviderState();
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes('brave.com')) {
      calls.push('brave');
      return braveStatus === 200 ? Response.json(braveOk) : new Response(braveBody, { status: braveStatus });
    }
    if (url.includes('tavily.com')) {
      calls.push('tavily');
      return Response.json(tavilyOk);
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = realFetch;
    resetProviderState();
    for (const [k, v] of [['BRAVE_SEARCH_API_KEY', saved.b], ['TAVILY_API_KEY', saved.t], ['WEB_SEARCH_ORDER', saved.o]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test('order: Brave first by default, flipped by WEB_SEARCH_ORDER, keyless providers left out', () => {
  resetProviderState();
  assert.deepEqual(providerOrder({ BRAVE_SEARCH_API_KEY: 'x', TAVILY_API_KEY: 'y' }), ['brave', 'tavily']);
  assert.deepEqual(providerOrder({ BRAVE_SEARCH_API_KEY: 'x', TAVILY_API_KEY: 'y', WEB_SEARCH_ORDER: 'tavily, brave' }), ['tavily', 'brave']);
  assert.deepEqual(providerOrder({ TAVILY_API_KEY: 'y' }), ['tavily']);
  assert.deepEqual(providerOrder({}), []);
});

test('out-of-credits answers are told apart from passing failures', () => {
  assert.equal(isOutOfCredits('tavily', 432, ''), true);
  assert.equal(isOutOfCredits('tavily', 433, ''), true);
  assert.equal(isOutOfCredits('brave', 402, ''), true);
  assert.equal(isOutOfCredits('brave', 429, '{"error":{"code":"QUOTA_LIMITED","detail":"Monthly quota exceeded"}}'), true);
  assert.equal(isOutOfCredits('brave', 429, '{"error":{"code":"RATE_LIMITED","detail":"Request rate limit exceeded for plan."}}'), false);
  assert.equal(isOutOfCredits('brave', 500, ''), false);
});

test('Brave answers while it has credits, and Tavily is not touched', async () => {
  await withProviders(200, '', async (calls) => {
    const r = await searchWeb('et retreat amritsar', false);
    assert.equal(r[0].title, 'From Brave');
    assert.deepEqual(calls, ['brave']);
  });
});

test('when Brave runs out, Tavily answers and Brave is skipped for later queries', async () => {
  await withProviders(402, 'payment required', async (calls) => {
    assert.equal((await searchWeb('first query', false))[0].title, 'From Tavily');
    assert.equal((await searchWeb('second query', false))[0].title, 'From Tavily');
    assert.deepEqual(calls, ['brave', 'tavily', 'tavily']);
  });
});

test('a passing Brave error moves only that query to Tavily', async () => {
  await withProviders(500, 'server error', async (calls) => {
    await searchWeb('first query', false);
    await searchWeb('second query', false);
    assert.deepEqual(calls, ['brave', 'tavily', 'brave', 'tavily']);
  });
});

// What the chat prompt says about the search for this reply (7 Dec): glm5.3-flash kept saying "I cannot
// run a web search myself" while searches were running, so the search is framed as its own.
import { dropSearchDenials, searchReminder, webBlock } from './prompts.ts';

test('prompt: a search that ran is the model\'s own, names its queries and lists results', () => {
  const p = webBlock({ status: 'searched', queries: ['ET retreat Amritsar'], results: [{ title: 'Punjab', url: 'https://x.example', snippet: 's' }] });
  assert.match(p, /You have web search/);
  assert.match(p, /For this message you searched for "ET retreat Amritsar"/);
  assert.match(p, /<web id="W1" title="Punjab"/);
  assert.match(p, /If the results are about something else, say so/);
  assert.match(p, /Never say you cannot search/);
  assert.doesNotMatch(p, /the app searches/);
  assert.equal(p.split('<web ').length - 1, 1);
});

test('prompt: an empty search and a skipped one are both stated plainly', () => {
  assert.match(webBlock({ status: 'searched', queries: ['a', 'b'], results: [] }), /you searched for "a" and "b" and nothing came back/);
  const skipped = webBlock({ status: 'skipped' });
  assert.match(skipped, /No search was needed for this message/);
  assert.match(skipped, /Never say you cannot search/);
  assert.equal(webBlock({ status: 'off' }), '');
  assert.equal(webBlock(undefined), '');
});

test('reminder on the latest message: only when a search ran', () => {
  assert.match(searchReminder({ status: 'searched', queries: ['ET retreat'], results: [{ title: 't', url: 'https://x.example', snippet: '' }] }), /you searched the web for "ET retreat" and got 1 result, W1 to W1/);
  assert.match(searchReminder({ status: 'searched', queries: ['x'], results: [] }), /got 0 results\./);
  assert.equal(searchReminder({ status: 'skipped' }), '');
  assert.equal(searchReminder(undefined), '');
});

test('earlier denials of web search are taken out of the history the model sees', () => {
  // Three real replies from 7 Dec.
  const a = 'I cannot run a web search on my own. The only web results I have were pulled for your earlier messages, and none of them covered the ET retreat.\n\nWhat I know from the board:\n\n1. Board facts: Amritsar, 19 to 21 February.';
  assert.doesNotMatch(dropSearchDenials(a), /cannot run a web search/);
  assert.match(dropSearchDenials(a), /1\. Board facts: Amritsar, 19 to 21 February\./);
  const b = 'No, I cannot run a web search myself. Searches happen when the app pulls results for a message.';
  assert.doesNotMatch(dropSearchDenials(b), /cannot run a web search/);
  const c = 'I do not have search tools I can call, including Brave or Tavily. I only see results when they are passed to me.';
  assert.doesNotMatch(dropSearchDenials(c), /do not have search tools/);
  // Ordinary replies are left alone, and a reply that was only a denial is kept rather than emptied.
  const plain = 'The retreat overlaps 70 percent with your list [W2].\n\n- Cost: 35 lakh.';
  assert.equal(dropSearchDenials(plain), plain);
  assert.equal(dropSearchDenials('I cannot browse.'), 'I cannot browse.');
});

// Selected cards summary (7 Dec): kept short, never cut mid-sentence.
import { fitSummary } from './prompts.ts';

test('cards summary keeps whole sentences under the limit', () => {
  assert.equal(fitSummary('  Short   one. '), 'Short one.');
  const long = 'Q1 roadshow plan for 12 city events of about 50 people each. Third-party events count as brand spend. The ET retreat in Amritsar is backlogged over decision-maker concerns.';
  assert.equal(fitSummary(long, 120), 'Q1 roadshow plan for 12 city events of about 50 people each. Third-party events count as brand spend.');
  const run = 'word '.repeat(100).trim();
  const cut = fitSummary(run, 40);
  assert.ok(cut.endsWith('...') && cut.length <= 43 && !cut.includes('wor...'));
});
