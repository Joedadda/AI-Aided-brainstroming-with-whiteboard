/**
 * Enter inside a sticky note. Notes are plain text, so a list is just lines that start with a
 * marker ("- ", "* ", a bullet, "1. " or "1) "). Enter on a list line starts the next item;
 * Enter on an empty item ends the list. Anything else is a normal new line (returns null, so the
 * textarea does its own thing).
 */
const ITEM = /^([ \t]*)([-*•]|\d{1,3}[.)])([ \t]+)/;

export type ListEdit = { value: string; caret: number };

export function continueList(value: string, start: number, end: number): ListEdit | null {
  if (start !== end) return null;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineEndAt = value.indexOf('\n', start);
  const lineEnd = lineEndAt === -1 ? value.length : lineEndAt;
  const line = value.slice(lineStart, lineEnd);
  const m = ITEM.exec(line);
  if (!m) return null;
  const markerEnd = lineStart + m[0].length;
  // A caret inside the marker itself is an ordinary new line.
  if (start < markerEnd) return null;

  // Empty item: Enter ends the list and clears the marker.
  if (line.slice(m[0].length).trim() === '') {
    return { value: value.slice(0, lineStart) + value.slice(lineEnd), caret: lineStart };
  }

  const [, indent, marker, gap] = m;
  const number = /^(\d+)([.)])$/.exec(marker);
  const next = number ? `${Number(number[1]) + 1}${number[2]}` : marker;
  const insert = `\n${indent}${next}${gap}`;
  return { value: value.slice(0, start) + insert + value.slice(start), caret: start + insert.length };
}
