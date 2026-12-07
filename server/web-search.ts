import type { WebSource } from '../shared/types.ts';

/*
  Web search for the Agent chat. Only a short query leaves the server: never board text, notes,
  chips or the conversation. Results come back as titles, links and short snippets, and reach the
  model as data inside <web> tags.

  Providers, tried in order:
  - Keyed: BRAVE_SEARCH_API_KEY (Brave Search API) and TAVILY_API_KEY (Tavily). Both can be set.
    Default order is Brave then Tavily, because Brave is cheaper once you pay ($5 vs $8 per 1,000
    searches, Dec 2026); WEB_SEARCH_ORDER=tavily,brave flips it. When one says its credits are used
    up, it is skipped for OUT_OF_CREDITS_MS and the next one answers. Any other failure (timeout,
    server error, rate limit) only moves that one query to the next provider.
  - Keyless last resort: DuckDuckGo's plain HTML page, then Wikipedia if that gives nothing.
    DuckDuckGo is a scrape: after a few quick requests it starts answering with a bot check (seen on
    6 Dec), and Wikipedia cannot find events or companies, so set a key for the user test.
  In offline mode (no AI key or MOCK_AI=1) a few canned results are returned and nothing leaves the machine.
*/

const TIMEOUT_MS = 8000;
const PER_QUERY = 5;
/** How long a provider that ran out of credits is skipped. Restarting the server clears it. */
export const OUT_OF_CREDITS_MS = 6 * 60 * 60 * 1000;

type Provider = 'brave' | 'tavily';
const KEY_OF: Record<Provider, string> = { brave: 'BRAVE_SEARCH_API_KEY', tavily: 'TAVILY_API_KEY' };

class SearchError extends Error {
  constructor(readonly provider: Provider, readonly status: number, readonly body: string) {
    super(`${provider} search ${status}`);
  }
}

/**
  True when the provider's answer means the account has no credits left, as opposed to a passing
  problem. Tavily: 432 (plan limit) and 433 (pay-as-you-go limit). Either: 402, or a 429 whose body
  talks about quota, credits or balance. Brave's per-second limit (429, code RATE_LIMITED) is passing.
*/
export function isOutOfCredits(provider: Provider, status: number, body: string): boolean {
  if (status === 402) return true;
  if (provider === 'tavily' && (status === 432 || status === 433)) return true;
  if (status === 429) return !/RATE_LIMITED/.test(body) && /quota|credit|balance|insufficient|usage limit/i.test(body);
  return false;
}

const skippedUntil = new Map<Provider, number>();
/** Test hook: forget which providers ran out. */
export function resetProviderState() {
  skippedUntil.clear();
}

/** Keyed providers to try now, in the configured order, leaving out ones without a key or out of credits. */
export function providerOrder(env: NodeJS.ProcessEnv = process.env, at = Date.now()): Provider[] {
  const wanted = (env.WEB_SEARCH_ORDER ?? 'brave,tavily').split(',').map((s) => s.trim().toLowerCase());
  const order = [...wanted, 'brave', 'tavily'].filter((p, i, all): p is Provider => (p === 'brave' || p === 'tavily') && all.indexOf(p) === i);
  return order.filter((p) => env[KEY_OF[p]] && (skippedUntil.get(p) ?? 0) <= at);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const publicUrl = (raw: string): string | null => {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
};

async function brave(query: string, key: string, retried = false): Promise<WebSource[]> {
  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${PER_QUERY}`, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    // Brave allows about one request a second, and a chat turn can send two queries at once.
    // Wait and try once more before spending the other provider's credits on it.
    if (res.status === 429 && !retried && !isOutOfCredits('brave', 429, body)) {
      await sleep(1100);
      return brave(query, key, true);
    }
    throw new SearchError('brave', res.status, body);
  }
  const data = (await res.json()) as { web?: { results?: { title?: string; url?: string; description?: string }[] } };
  return (data.web?.results ?? []).flatMap((r) => {
    const url = r.url && publicUrl(r.url);
    return url && r.title ? [{ title: clean(r.title), url, snippet: clean(r.description ?? '') }] : [];
  });
}

async function tavily(query: string, key: string): Promise<WebSource[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, max_results: PER_QUERY }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new SearchError('tavily', res.status, await res.text().catch(() => ''));
  const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
  return (data.results ?? []).flatMap((r) => {
    const url = r.url && publicUrl(r.url);
    return url && r.title ? [{ title: clean(r.title), url, snippet: clean(r.content ?? '') }] : [];
  });
}

/** Read results out of DuckDuckGo's HTML page. Links are either direct or wrapped in a /l/?uddg= redirect. */
export function parseDuckDuckGo(html: string): WebSource[] {
  const out: WebSource[] = [];
  const anchors = [...html.matchAll(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  for (let i = 0; i < anchors.length && out.length < PER_QUERY; i++) {
    const m = anchors[i];
    let href = m[1].replace(/&amp;/g, '&');
    if (href.startsWith('//')) href = `https:${href}`;
    const wrapped = /[?&]uddg=([^&]+)/.exec(href);
    if (wrapped) href = decodeURIComponent(wrapped[1]);
    const url = publicUrl(href);
    const title = clean(m[2]);
    // The snippet sits between this result and the next one.
    const after = html.slice((m.index ?? 0) + m[0].length, anchors[i + 1]?.index ?? html.length);
    const snippet = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(after)?.[1] ?? '';
    if (url && title) out.push({ title, url, snippet: clean(snippet) });
  }
  return out;
}

async function duckDuckGo(query: string): Promise<WebSource[]> {
  const res = await fetch('https://html.duckduckgo.com/html/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: new URLSearchParams({ q: query }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Search ${res.status}`);
  return parseDuckDuckGo(await res.text());
}

/** Keyless last resort: Wikipedia's search API. Encyclopedic only, but it is stable and allowed for this use. */
async function wikipedia(query: string): Promise<WebSource[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${PER_QUERY}&srsearch=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'split-explore-merge-prototype/0.1 (research prototype)' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Wikipedia search ${res.status}`);
  const data = (await res.json()) as { query?: { search?: { title: string; snippet?: string }[] } };
  return (data.query?.search ?? []).map((r) => ({
    title: `${clean(r.title)} (Wikipedia)`,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
    snippet: clean(r.snippet ?? ''),
  }));
}

export function mockResults(query: string): WebSource[] {
  return [
    { title: `Example result for "${query.slice(0, 60)}"`, url: 'https://example.com/offline-demo-1', snippet: 'Offline demo result. Nothing was searched.' },
    { title: 'Another example result', url: 'https://example.com/offline-demo-2', snippet: 'A second canned result for the offline demo.' },
  ];
}

/** Search one query. Never throws: a failed search is an empty list, and the chat carries on without it. */
export async function searchWeb(query: string, offline: boolean): Promise<WebSource[]> {
  const q = query.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!q) return [];
  if (offline) return mockResults(q);
  for (const p of providerOrder()) {
    try {
      const key = process.env[KEY_OF[p]]!;
      return await (p === 'brave' ? brave(q, key) : tavily(q, key));
    } catch (e) {
      if (e instanceof SearchError && isOutOfCredits(p, e.status, e.body)) {
        skippedUntil.set(p, Date.now() + OUT_OF_CREDITS_MS);
        console.warn(`[web] ${p} is out of credits (${e.status}), skipping it for ${OUT_OF_CREDITS_MS / 3_600_000} hours`);
      } else {
        console.warn(`[web] ${p} failed for this query: ${(e as Error).message}`);
      }
    }
  }
  try {
    const found = await duckDuckGo(q).catch((e: Error) => {
      console.warn(`[web] DuckDuckGo gave nothing (${e.message}), trying Wikipedia`);
      return [] as WebSource[];
    });
    return found.length ? found : await wikipedia(q);
  } catch (e) {
    console.warn(`[web] search failed: ${(e as Error).message}`);
    return [];
  }
}

/** Run up to two queries, merge, drop repeated links, keep at most six. */
export async function searchAll(queries: string[], offline: boolean): Promise<WebSource[]> {
  const lists = await Promise.all(queries.slice(0, 2).map((q) => searchWeb(q, offline)));
  const seen = new Set<string>();
  const out: WebSource[] = [];
  for (let i = 0; out.length < 6 && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const r = l[i];
      if (r && !seen.has(r.url)) {
        seen.add(r.url);
        out.push(r);
      }
    }
  }
  return out.slice(0, 6);
}
