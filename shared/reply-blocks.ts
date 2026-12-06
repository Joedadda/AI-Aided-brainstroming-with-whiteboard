// Agent replies are plain text (no markdown). This reads the shape the chat prompt asks for, so the
// chat can show it: blank lines split paragraphs, "- " or "1." lines make lists, and a short
// "Label: text" line gets its label marked (reply formatting review, 6 Dec).

export interface ReplyLine {
  /** One to three words before a colon, such as "Against". Empty when the line has none. */
  label: string;
  text: string;
}

export type ReplyBlock =
  | { type: 'paragraph'; lines: ReplyLine[] }
  | { type: 'list'; ordered: boolean; start: number; items: ReplyLine[][] }
  /** The line the server asks for when a reply goes against a locked decision (server/prompts.ts WARN). */
  | { type: 'warning'; text: string };

const WARNING = /^\s*This goes against a locked decision\b/i;

const ORDERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
// A capitalised label of one to three words, then a colon and a space. "10:30" and "https://" do not match.
const LABEL = /^([A-Z][\p{L}\p{N}'’-]*(?: [\p{L}\p{N}'’-]+){0,2}):\s+(\S.*)$/u;

export function readLine(raw: string): ReplyLine {
  const line = raw.trim();
  const m = LABEL.exec(line);
  return m ? { label: m[1], text: m[2] } : { label: '', text: line };
}

export function replyBlocks(text: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  let gap = true; // a blank line came before this one
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) {
      gap = true;
      continue;
    }
    if (WARNING.test(raw)) {
      // Always its own block, so it never merges into the answer that follows it.
      blocks.push({ type: 'warning', text: raw.trim() });
      gap = true;
      continue;
    }
    const ordered = ORDERED.exec(raw);
    const bullet = ordered ? null : BULLET.exec(raw);
    const last = blocks.at(-1);
    if (ordered || bullet) {
      const isOrdered = Boolean(ordered);
      const item = [readLine(ordered ? ordered[2] : bullet![1])];
      // Items of one kind stay in one list, even across blank lines, so numbering carries on.
      if (last?.type === 'list' && last.ordered === isOrdered) last.items.push(item);
      else blocks.push({ type: 'list', ordered: isOrdered, start: ordered ? Number(ordered[1]) : 1, items: [item] });
    } else if (last?.type === 'list' && !gap && readLine(raw).label) {
      // A labelled line right under an item, with no blank line, belongs to that item ("Against: ...").
      // Any other line ends the list, such as a closing question written without a blank line.
      last.items.at(-1)!.push(readLine(raw));
    } else if (last?.type === 'paragraph' && !gap) {
      last.lines.push(readLine(raw));
    } else {
      blocks.push({ type: 'paragraph', lines: [readLine(raw)] });
    }
    gap = false;
  }
  return blocks;
}
