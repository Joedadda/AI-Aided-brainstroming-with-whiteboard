# Agent reply formatting review, Sun 6 Dec

Requested: a `better-interface` review of the Agent conversation, focused on how replies are formatted ("long text vomit"). Read-only. No app code changed.

## Scope and coverage

Scope: Agent replies in the sidebar chat (`AgentPanel` > `AgentChat` in compact mode) and the private canvas chat (same `ChatTurn`), plus the chat prompts that shape the text (`server/prompts.ts` `RULES`, `canvasChat`). Excluded: the plan / run area, report drafting, the composer.

Stack: React, Tailwind 4, own UI kit (`src/ui`), Hugeicons. Convention docs read: `CLAUDE.md` (plain language, no em dashes, no emojis), `PROGRESS.md`.

| Domain | Evidence inspected | Result |
| --- | --- | --- |
| Accessibility | `AgentChat.tsx` log region, streaming `aria-live="off"`, list semantics | 0 own findings (list semantics folded into #1) |
| Layout | `AgentChat.tsx` scroll pinning, gaps, card insets; rendered at 360 px | 2 findings |
| Writing | `server/prompts.ts:17`, `:162`; 146 saved replies in `data/app.db` | 1 finding |
| Typography | Computed 13 px / 21.1 px line-height, 277 px text width (about 45 characters a line) | Clear (measure is set by the panel, see #4) |
| Colors | Reply text `rgb(19,25,39)` on white, about 17:1 computed | Clear |
| UI | `AttentionCard` used for every reply | 1 finding |
| Motion | `better-motion` skill is not installed | Not reviewed |

## What the data says

146 saved Agent replies in `data/app.db`:
- 117 (80%) contain no line break at all. Median 64 words, 90th percentile 700 characters, longest 2,063.
- 7 use numbered lines. None use dash lists. None use markdown (the prompt forbids it).
- Lists happen anyway, inline: "Four objections. First, ... Second, ... Third, ... Fourth, ..." in one paragraph.
- At the sidebar's text width (277 px), a 537-character reply is a 13-line block with no break. The 1,491-character "options with evidence" reply is 951 px tall, taller than the panel.

The text is not the only problem. Even when the model does structure its answer (numbered options, "Evidence for:", "Against:", "My read:", "Open question:"), the chat renders it as one pre-wrapped paragraph, so the structure is lost.

## Findings

| # | Severity | Domain | Location | Before | After | Why |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | HIGH | Layout | `src/canvas/AgentChat.tsx:123-124`, streaming copy at `:290` | Whole reply in one `<p>` with `whitespace-pre-wrap`. A blank line is the same 21 px as a line of text. Numbered lines and "Label:" lines are plain text. | Parse the reply into blocks before rendering: blank line splits paragraphs (`space-y-3`); runs of `1.` / `-` lines become a real `<ol>` / `<ul>` with `space-y-2`; a line starting `Word:` (up to about 4 words) renders the label in `font-medium` as its own line. Use the same renderer for the streaming partial so the reply does not change shape when it finishes. No markdown parser needed. | Grouping needs space between groups at least twice the space inside one. Today both are 21 px, so nothing groups. Systemic: every reply. Also gives screen readers list semantics for numbered items. |
| 2 | HIGH | Writing | `server/prompts.ts:162` (`canvasChat`), with `:17` | "Keep replies short: a few sentences or a short list." No shape is given, so the model writes one block and lists inline ("First, ... Second, ..."). | Add a shape rule for chat replies only: "Start with a one-line answer. Then at most 4 short points, one per line, each starting with '- ' or '1.'. One or two sentences per point. Put a blank line between the answer, the points and any closing question. Never write a list inside a sentence. If a point needs a label, write 'Label: text' on its own line. Stay under 120 words unless the person asks for more." Keep "no markdown" (no bold, no headings). | The structure finding #1 renders has to exist in the text. 80% of replies have no line break, so the renderer alone would fix only 20% of them. |
| 3 | MEDIUM | Layout | `src/canvas/AgentChat.tsx:205-208` | When a reply lands, the log scrolls to the bottom (`scrollTop = scrollHeight`). For a reply taller than the panel, the reader lands on its last lines and has to scroll up to find the start. | When an Agent reply finishes, scroll its top into view (`scrollIntoView({ block: 'start' })` on the new turn) if it is taller than the viewport; keep the bottom pin while streaming only until the reply's top reaches the top edge. | Long answers are read from the top. Landing at the end makes a long reply feel longer and loses the opening line, which is the answer. (Source finding: follows from the declared scroll rule; not walked live.) |
| 4 | MEDIUM | UI | `src/canvas/AgentChat.tsx:122` (`AttentionCard` per reply), `src/ui/AttentionCard.tsx` | Every reply sits in an attention card: a tinted "Agent answer" banner with icon, a shell border and an inset. In the 360 px sidebar this leaves 277 px for text. | Drop the card for ordinary replies: plain text on the panel, aligned to the column, with the user's bubble on the right as the only turn marker. Keep the attention card for replies that need action (ideas with "Place on board", a decision conflict). This returns about 50 px of width (about 8 more characters a line) and removes a 36 px banner per reply. | The attention treatment marks something that needs attention. On every turn it means nothing, repeats "Agent answer" down the whole log and narrows already narrow text. |

No other actionable findings. The cap did not exclude any.

### Illustration (not from the app)

The 537-character reply, as the new prompt shape plus renderer would show it:

> About 1 in 8 sign-ups may be hit, and it is worse than the number sounds.
>
> - The 1 in 3 failure rate comes from 12 office phones (4 failed). Small test: the real rate could be a fifth to a half.
> - Android is about 4 in 10 new users, so a third failing is about 1 in 8 sign-ups.
> - When the link opens the website, the invite code is lost, so the flatmate cannot join either.

## Verification

Passed:
- Counted line breaks, length and list markers in all 146 saved replies (`node` with `node:sqlite`, read-only on `data/app.db`).
- Rendered three real replies with the chat's own classes in a 360 px column in the browser pane on the running dev server (5173): text width 277 px, 13 px at 21.125 px line-height, 537-character reply 275 px tall, 1,491-character reply 951 px tall.
- Read computed text color for the contrast estimate.

Not verified:
- Live replies after a prompt change (needs a live AI call).
- The scroll landing (#3) in the real app; reasoned from source.
- Dark theme, 200% zoom, RTL.
- Motion (no `better-motion` skill).

## Verdict

**Block**: findings 1 and 2 are HIGH. Fix them together: the prompt makes the structure, the renderer shows it. Motion was not reviewed.

Suggested order: #2 and #1 together (one change), then #4, then #3.
