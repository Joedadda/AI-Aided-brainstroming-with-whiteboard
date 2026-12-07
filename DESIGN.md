# Prototype design notes

## Colour balance (70/20/10)

- 70, background: white (`--color-surface`).
- 20, structure: the cool greys. Surface 2 `#f3f4f6` for panels, bubbles and rail backgrounds, lines `#e5e7ea` and `#d2d5db`, Ink 2 and Ink 3 for secondary text and icons. Grey 900 charcoal is the darkest step of this ramp, so primary buttons count as strong neutral, not accent.
- 10, accent: blue `--color-accent` `#4758e0` (named indigo in code, hue about 233, a blue, not a purple), with `--color-accent-soft` for tints. It is the one colour that means "look here": selection, focus, Problem and the active state. Do not add a second accent.
- Green (Context) and info blue (Agent) are category colours. Keep them to icons and labels, not filled areas.
- Sticky note papers are user content and sit outside the ratio. A full board can go well past 10% colour; that is fine.

## Card surfaces

- Use a white shell and a coloured icon or heading for repeated user-created cards, such as clusters and saved context.
- Reserve the soft tinted shell and white inset panel for setup, Agent answers, approvals, and feedback that requires attention.
- Build from context reveals a source picker and uses the existing private review sheet. The owner selects up to six ready sources before drafting.
- Keep Problem and Context in one blank-board setup card. Use one Add context action for background material and meeting notes, with a hint that the same input is available in the sidebar.
- New sticky notes default to Amber (yellow). White, Lilac, Sky, and Mint are optional papers. Keep saved note colour keys stable.
- A locked note shows its lock in a triangle in the bottom-right corner, a clean, deeper shade of the note's own colour (`--color-paper-*-corner` tokens, icon in `--color-paper-*-corner-ink`). Every pair keeps the icon at 5.5:1 or better. The corner opens the decision, its reason and Unlock.
- Key people on notes: a name the shared context (meeting notes, transcripts, pasted text, links) mentions three or more times, or that leads two or more notes ("Nameer Khan: ..."), is shown wherever it appears on a note in medium weight, in the note's ink colour (same as the byline), with a person icon before it (`.note-person`).

## Icons

- Use Hugeicons for new and revised prototype designs.

## Buttons

- Use Grey 900 charcoal for primary actions and selected canvas tools. Keep secondary and text buttons neutral.
- Use indigo for Problem, green for Context, info blue for Agent, and neutral ink (Ink 2 on Surface 2) for Reports and decisions in the sidebar rail.

## Agent chat

- What the person types sits in a soft grey bubble on the right. The Agent's replies are plain text with no box: answers, clarifying questions, idea lists (each idea keeps its own Place button), sources, the reply while it streams, Ask AI answers and errors.
- A card appears only when the Agent proposes a change to the board and waits for the person to apply it ("Change the board?"). It is amber when the plan carries a warning.
- After a change is applied, a plain line with a tick and Undo replaces the card.
