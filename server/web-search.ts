import type { WebSource } from '../shared/types.ts';

/*
  Web search for the Agent chat. Only a short query leaves the server: never board text, notes,
  chips or the conversation. Results come back as titles, links and short snippets, and reach the
  model as data inside <web> tags.

  Providers, first one configured wins:
  - BRAVE_SEARCH_API_KEY (Brave Search API)
  - TAVILY_API_KEY (Tavily)
  - none set: DuckDuckGo's plain HTML page, then Wikipedia if that gives nothing. No key needed, but
    DuckDuckGo is a scrape: after a few quick requests it starts answering with a bot check (seen on
    6 Dec). Set one of the keys above for the user test.
  In offline mode (no AI key or MOCK_AI=1) a few canned results are returned and nothing leaves the machine.
*/

const TIMEOUT_MS = 8000;
const PER_QUERY = 5;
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

async function brave(query: string, key: string): Promise<WebSource[]> {
  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${PER_QUERY}`, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Brave search ${res.status}`);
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
  if (!res.ok) throw new Error(`Tavily search ${res.status}`);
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
  try {
    if (process.env.BRAVE_SEARCH_API_KEY) return await brave(q, process.env.BRAVE_SEARCH_API_KEY);
    if (process.env.TAVILY_API_KEY) return await tavily(q, process.env.TAVILY_API_KEY);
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
