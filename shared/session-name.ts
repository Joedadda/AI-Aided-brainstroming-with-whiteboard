/** Session names (PRD - Named Sessions and New Session, section 4). One line, plain text, at most 60 characters. */
export const SESSION_NAME_MAX = 60;

/** Plain one-line text: line breaks become spaces, markdown marks and wrapping quotes go. Empty means no name. */
export function cleanSessionName(raw: string) {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“‘]+|["'”’.!?,;:]+$/g, '')
    .trim();
}

/** Cut at a word boundary so the name fits. */
export function fitSessionName(name: string, max = SESSION_NAME_MAX) {
  if (name.length <= max) return name;
  const cut = name.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  return (space > 0 ? cut.slice(0, space) : name.slice(0, max)).trim();
}

/** When the naming call fails: the first six words of the person's first message. */
export function fallbackSessionName(firstMessage: string) {
  const words = cleanSessionName(firstMessage).split(' ').filter(Boolean).slice(0, 6).join(' ');
  return fitSessionName(cleanSessionName(words));
}
