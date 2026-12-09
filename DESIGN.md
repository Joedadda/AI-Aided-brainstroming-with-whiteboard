# Prototype design notes

## Colour balance (70/20/10)

- 70, background: white (`--color-surface`).
- 20, structure: the cool greys. Surface 2 `#f3f4f6` for panels, bubbles and rail backgrounds, lines `#e5e7ea` and `#d2d5db`, Ink 2 and Ink 3 for secondary text and icons. Charcoal Ink fills primary actions and selected canvas tools.
- 10, accent: Board Indigo `--color-accent` `#4758e0`, with `--color-accent-soft` for tints. Use it for selection outlines, focus and the Problem accent.
- Green (Context) and info blue (Agent) are category colours. Keep them to icons and labels, not filled areas. In the sidebar rail, hover, the open tab and the count badge are neutral (Surface 2, Ink 2) for every tab.
- Status colours (green success, amber warning, red error) sit outside the ratio and appear only as feedback: a warning card, an error, a saved state.
- An attention card that is not a status (for example "Change the board?") uses the accent tint, not Agent blue.
- Sticky note papers are user content and sit outside the ratio. A full board can go well past 10% colour; that is fine.

## Card surfaces

- Use a white shell and a coloured icon or heading for repeated user-created cards, such as clusters and saved context.
- Reserve the soft tinted shell and white inset panel for setup, Agent answers, approvals, and feedback that requires attention.
- Draft board uses the current Context input. A build request in Agent chat uses the sources attached to the message, or recent private sources from that chat. Saved context cards each have a Build Board action under their source details. Show drafting, retry and review at the action that started them. Board draft review fills the viewport, keeps the Agent beside the draft on desktop, and stacks it below the draft on narrow screens. Closing saves edits, and adding the draft places the approved notes.
- Keep Problem and Context in one blank-board setup card. Use one Add context action for background material and meeting notes, with a hint that the same input is available in the sidebar.
- Pasted images, dropped files and picked files stay in the Context composer as compact, removable attachment chips until Send. Draft board uses the text field. Send queued files first to build from a saved attachment.
- New sticky notes default to Amber (yellow). White, Lilac, Sky, and Mint are optional papers. Keep saved note colour keys stable.
- A locked note shows its lock in a triangle in the bottom-right corner, a clean, deeper shade of the note's own colour (`--color-paper-*-corner` tokens, icon in `--color-paper-*-corner-ink`). Every pair keeps the icon at 5.5:1 or better. The corner opens the decision, its reason and Unlock.
- Key people on notes: a name the shared context (meeting notes, transcripts, pasted text, links) mentions three or more times, or that leads two or more notes ("Nameer Khan: ..."), is shown wherever it appears on a note in medium weight, in the note's ink colour (same as the byline), with a person icon before it (`.note-person`).

## Icons

- Use Hugeicons for new and revised prototype designs.

## Buttons

- Primary actions and selected canvas tools use charcoal Ink (`#131927`) with white labels or icons. Primary actions use `--color-action-hover` (`#212936`) on hover and `--color-action-down` (`#04060b`) on press.
- Explore privately uses the white tactile secondary button in section headers and on the selection bar.
- Sidebar rail icons: indigo for Problem, green for Context, info blue for Agent, and neutral Ink 2 for Reports and decisions. Only the icon carries the colour; fills stay neutral (see Colour balance).

## Agent chat

- What the person types sits in a soft grey bubble on the right. The Agent's replies are plain text with no box: answers, clarifying questions, idea lists (each idea keeps its own Place button), sources, the reply while it streams, Ask AI answers and errors.
- A card appears only when the Agent proposes a change to the board and waits for the person to apply it ("Change the board?"). It is amber when the plan carries a warning.
- After a change is applied, a plain line with a tick and Undo replaces the card.
- In the private chat and the Agent sidebar, context goes in through the message box. + opens the file picker (PDF, text, images); waiting attachments sit between + and Send, as in the board's Context box. A paste of 1,500 characters or more becomes a "Pasted text" attachment. Attachments wait in the box as chips until Send, and links in a message are read too. The rotating hint mentions both. Everything added is listed under Your context in the full-screen chat's right column (the sidebar links to it), in the saved context card style, each removable with Undo. Never open a second text box from the message box.
