import { useStore } from '../store.ts';

/*
  Fix list 2.5: how an evidence source reads. A link shows the title of the matching context item on
  the board, else its host name, and opens in a new tab. Plain text shows as typed. No source shows
  nothing, never the word "none".
*/
export function sourceText(source: string | null | undefined, chips: { source: string; title: string }[] = []) {
  const s = source?.trim();
  if (!s || /^(none|n\/a|null)$/i.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) return { text: s, href: null };
  const chip = chips.find((c) => c.source.trim() === s && c.title);
  let host = s;
  try {
    host = new URL(s).hostname.replace(/^www\./, '');
  } catch {
    // not a valid URL: show it as typed
  }
  return { text: chip?.title || host, href: s };
}

export function SourceLabel({ source }: { source: string | null | undefined }) {
  const chips = useStore((s) => s.chips);
  const shown = sourceText(source, chips);
  if (!shown) return null;
  return (
    <span className="text-ink-3">
      {' · '}
      {shown.href ? (
        <a href={shown.href} target="_blank" rel="noopener noreferrer" title={shown.href} className="underline decoration-line-strong underline-offset-2 hover:text-ink">
          {shown.text}
        </a>
      ) : shown.text}
    </span>
  );
}
