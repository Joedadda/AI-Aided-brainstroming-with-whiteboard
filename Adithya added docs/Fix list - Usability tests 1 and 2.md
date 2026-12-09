# Fix list: usability tests 1 and 2

Written 7 Dec 2026 from two tests: Abhinav (Skit AI, engineering, test 1) and Revathi (product designer at WongDoody, test 2).
Read first: `PROGRESS.md`, `Build_PRD-1.md`, `project_context.md`, then `PRD - Private Chat Context and Selection.md`. Rules in `CLAUDE.md` apply: update `PROGRESS.md` every turn, plain dry copy, no em dashes, no emojis, headless Playwright with real pointer events, back up each file you change into `backups/pre-<name>-<date>/`, do not commit unless asked.

## Status check, 7 Dec 2026 (read PROGRESS.md and the code before starting)

Done by other sessions since this list was written. Skip these:
- 2.4 is done a different way. The Plan board changes button is gone. The Agent answers, and a "Change the board?" card with Apply plan and Discard appears inline when it proposes an edit (`PROGRESS.md`, "Inline board-change confirmation").
- Everything in `PRD - Private Chat Context and Selection.md` features A to D is built and tested (session choice, selected cards strip, one card count, locked decisions scoped). Its three optional items are still pending.
- Agent replies now use plain text without a card, with paragraph, list and label formatting and a shape rule in the chat prompt.
- The Agent rail icon was changed to the chat-with-sparkle icon.
- The Context box is one box that guesses Meeting, Link or Text, and the opening card says research notes and links count as background.

2.6 (images) is new on 7 Dec and the model support is confirmed, see its first paragraph.

Checked in the code on 7 Dec and still open: 1.1 (snapshot chips are copied once and never refreshed, `server/index.ts` about line 602), 1.2 (no stored viewport anywhere), 1.3 (`nodes.tsx` about line 524 still navigates on click), 1.5 (the toast still calls `openAgent`), 2.2 (picker still `.txt,.md,.vtt,.srt`), 2.3 (no scope line found), 2.1 (boards still build only from meetings; the context box can hold other text but cannot build from it).
Not checked, treat as open until reproduced: 1.4, 2.5, 3.1 (the button still says "Talk it through"), 3.2 to 3.6, section 4.

## Scope

In this document: behaviour, data, wording and bugs.
Not in this document, owner handles by hand (do not change the look of these): see section 6 for the list. Where an item below has a visual half, only the behaviour half is yours.
Already covered by `PRD - Private Chat Context and Selection.md` and not repeated here: continue or new session choice, the selected cards strip, the single card count, locked decisions scoped to the session, shorter meeting notes, the Agent button on sections, the first-use hint.

Priority: P1 first (they break the main flow or came up repeatedly), then P2, then P3.

## 1. P1: things that are broken

### 1.1 Context added after a session starts never reaches the chat
Seen in test 2: a Wikipedia link was added in Context, then the Agent said no pages were imported. Test 1 reported something similar (the private explore did not appear to see new context).

Cause found by reading the code: the private chat uses `snapshot` frozen when the cards were taken. `POST /api/explorations` (`server/index.ts`, about line 602) copies the board's ready chips into the snapshot once. The messages route (about line 754) then builds `prompts.canvasChat(snapshot, ...)` from that frozen copy. A chip added later, or one still summarising when the session opened, is never included.

Fix:
- On every chat turn (and on report drafting), refresh the shared (non-private) chips in the snapshot from the live board, using the same filter as today (`status === 'ready'`). Keep private chips and the card list untouched. Do not change which cards are in the session.
- If a board chip exists but is not ready yet, say so in the reply context rather than leaving it out silently, for example one line to the model: "A link was added and is still being read." And show the person a short line in the chat when that is the case.
- Same check for the sidebar Agent chat if it uses a different path. Read `src/canvas/AgentPanel.tsx` and the board agent route for how chips reach it.
- The Agent should be able to answer "what context do you have?" truthfully: list the chip titles in the prompt block it already builds.
Test: add a text chip after opening a session, send a message, assert the mock prompt or the server log includes the chip. Add a unit test for the refresh function.

### 1.2 Coming back puts you at the start, not where you left
Raised three times by Revathi, her top UI complaint. After visiting a report, the private chat or a decision session and returning to the board, the board opens at its default view and panels reset.

Where to look: `src/canvas/BoardCanvas.tsx` sets the viewport on mount (about lines 355 to 390: fit to content, or frame the Problem). `src/lib/router.ts` for how `go` and Back work.
Fix:
- Remember per board, in memory and in `sessionStorage` (try and catch around it): viewport (x, y, zoom), selected note ids, the open sidebar tab and whether the sidebar is open.
- Restore these when the board mounts after coming back. Use the default fit only on the first visit to a board or when nothing is stored.
- Back from report, private chat or decision session returns to the board as it was. The same applies to scroll position inside a private chat when returning to it from "Your sessions".
- Do not restore anything for a board that was just created or deleted.
Test: pan and zoom, open a report, go Back, assert the viewport matches within a small tolerance.

### 1.3 Clicking a report card opens the report by accident
Seen in test 2. The whole card is a button that navigates (`src/canvas/nodes.tsx`, about line 520: `onClick` calls `go({ name: 'report', ... })`).
Fix:
- Clicking the card body only selects it. No navigation.
- Add an explicit "Open report" action on the card that navigates. Double click on the card may also open it.
- The tick box for choosing reports stays as it is. The card must still work from the keyboard.
Test with real pointer events: one click does not change the route; the Open report action does.

### 1.4 Cannot type in the decision session chat
Seen in test 2, and you confirmed it is not user error. Typing failed after choosing three reports and "Talk it through", and Tab did nothing useful.
Suspect, to reproduce first: the composer is disabled when `disabled = busy || loading || planning || Boolean(pending)` (`src/canvas/AgentChat.tsx`, about line 220), and `src/screens/Canvas.tsx` passes `busy={agentBusy || drafting}`. If the decision session starts a draft (or sets `drafting`) and never clears it, the box stays disabled. Check `DecisionDraftPanel`, `autoDraft`, and `startDecision(false)` in `src/canvas/nodes.tsx` (about line 496 to 497) to see whether "Talk it through" wrongly starts drafting.
Fix: "Talk it through" opens a chat with a usable composer. Only "Draft now" drafts. Drafting must clear its flag on success and on error.
Test: start a decision session from three reports, type and send a message, and press Tab through the composer.

### 1.5 "The agent's plan is ready" toast leads to nothing
Seen in test 2: Review took her to a panel with no plan; she said it was probably an old toast. The toast (`src/canvas/AgentPanel.tsx`, about line 575) always calls `openAgent`, which opens the sidebar panel, even when the run belongs to a private session (`run.explorationId`).
Fix:
- Review opens where the plan actually is: the private session if `run.explorationId` is set, otherwise the sidebar.
- Clear the toast when the run is applied, discarded, superseded or its plan is gone. Never show it when there is no plan.
- Clear any toast left over from an earlier page load.
Test: run a plan, close the panel, check the toast shows, press Review, plan visible. Apply it, toast gone.

## 2. P1: product gaps worth closing now

### 2.1 Boards can only be built from meetings
Both testers expected more. Revathi works from research papers, competitors and links, not meeting notes. The Agent also answered "create a board for me" with a refusal and no help.
Fix, in this order (stop after the first if time is short):
1. Honest reply. When someone asks the Agent to build a board from non-meeting context, it says it can only do that from the board's Build from meeting, and says what it can do instead. This is a prompt and intent change only (`shared/chat-intent.ts`, `server/prompts.ts`).
2. Allow Build a board from any Context item (a link or pasted text), reusing the meeting session builder. The prompt in `server/prompts.ts` `session` is written for a meeting ("the people who were in it"). Add a variant for documents and research sources: same output schema, same review sheet, no invented speakers. Keep the safety rules in `server/fetch-page.ts`.
3. Allow a session to use several sources (up to 5 or 6) at once. Revathi: research means many sources. Do this only if 2 is done.
Keep the review sheet behaviour as it is: nothing reaches the board until the person approves.

### 2.2 Only text files can be added as context
The file picker accepts `.txt, .md, .vtt, .srt` only (`src/canvas/ContextComposer.tsx`, about line 219). Revathi tried a PDF abstract and it failed silently.
Fix:
- Accept PDF. Extract the text on the server (add a small, well-known PDF text library, with a size cap and a page cap), then continue as a text chip.
- When a file type is not supported, show a plain message naming the supported types. Never fail silently.
- Images are a separate feature, see 2.6.
Check first what the configured Sarvam models accept natively. The owner was unsure on the call.

### 2.3 Answers do not say what they used
Revathi selected 7 cards, asked the Agent about them, and believed it used only those. It also reads the rest of the board and the context items.
Fix:
- Put a short, honest scope line on the Agent's first reply in a session and whenever scope changes: for example "Using 7 selected cards, the rest of the board for background, and 2 context items." Source the numbers from the shared helper in the PRD (section 6 there).
- Update the chat system prompt so that when asked "did you only use these cards?" it answers from the real scope, not by guessing.

### 2.4 The Agent offers board changes before it has answered
Revathi, test 2: "Plan board changes" appears before she knows what the answer will be. She wants: answer first, then "shall I add this to the board?", with review always shown. "Idiot proof it."
Where: the button is in `src/canvas/AgentChat.tsx` (about line 403). Board requests are already routed automatically by `shared/chat-intent.ts`.
Fix (minimal version, build this):
- Remove the pre-send "Plan board changes" button.
- After an Agent reply that is about the board or contains ideas, show a follow-up action under that reply, for example "Turn this into board changes". It runs the existing plan flow, which already previews and needs ticks and Apply.
- Board-changing wording typed by the person still routes to the planner automatically, as today. The preview still comes first.
Owner decision pending: whether to keep the old button as a hidden fallback. Default: remove.

### 2.5 "Source: none" in the report evidence
Revathi and the owner disagree on whether the source field should exist. She thinks it should. Behaviour fix that is safe either way:
- After a link or reference is entered, show its title (or its host name if no title) instead of "none".
- When there is no source, show nothing, not the word "none".
- Make the field read as one editable value, not two separate actions. The look is the owner's job.
Where: `src/screens/DraftSheet.tsx` and the report editor, plus `shared/report-schema.ts` if the evidence shape needs a title.
Open question for the owner: keep the Source field or remove it. Build the above first; removal is trivial afterwards.

### 2.6 Image context (the one extra feature the owner wants)
Why: Revathi wants to add screenshots of competitor and own flows and have the Agent compare them. The owner decided on 7 Dec that this is the only "later" item that goes in.

Model fact, checked against Sarvam's docs on 7 Dec: `glm5.3-flash` (the model this app already uses for chat) accepts text and images. Images go in as base64 data URIs in an `image_url` content part on chat completions, with a 10 MB request cap. `gemma4` (the current fallback) also accepts images. Plain `glm5.3` and `glm5.2` do not, so never route an image to those. Do not assume `deepseekv4.1-flash-1017` takes images: read its model page on docs.sarvam.ai and treat it as text only unless the page says otherwise.

Where the code stands today:
- `server/ai.ts`: `export type Msg = { role; content: string }`. There is no way to send an image part yet.
- `server/models.config.ts`: an `imageParse` task exists (`gemma4` primary, `glm5.3-flash` fallback, 400 tokens, marked "later"). 400 tokens is too small because `glm5.3-flash` always reasons; raise it.
- `server/index.ts` line 32: `express.json({ limit: '256kb' })`. Do not raise this for the whole app. Give the image route its own larger limit.
- `shared/types.ts`: `ContextChip.type` is `'link' | 'text' | 'meeting'`, and `SnapshotChip` mirrors it.
- `src/canvas/ContextComposer.tsx`: file input accepts text types only. Kind label and icons come from `ContextIcon.tsx` (`KIND_ICON`, `KIND_TONE`).
- `server/prompts.ts`: shared chips reach the AI as title and summary only (`snapshotBlock`, `boardBlock`).

Behaviour to build:
1. Adding. In the Context box a person can add an image by choosing a file, pasting from the clipboard, or dropping it. Accept PNG, JPEG and WebP. Up to 4 at once, up to 12 per board. In the browser, downscale so the longest side is at most 1568 px and re-encode before upload. Reject over 5 MB after that with a plain message. Unsupported types get a message naming the supported ones. The new kind is "Image" in the kind menu.
2. Storage. Image bytes never go into the shared Yjs document and never into the 256 KB JSON path. New route `POST /api/boards/:id/images` with its own body limit (about 12 MB, `express.raw` or similar), checks the file by its first bytes, not by the filename, and writes it under `data/images/<boardId>/`. `GET /api/images/:id` serves it to anyone who can open that board. The chip holds an `imageId`, title, summary and status, nothing else about the bytes. Deleting a chip, and deleting a board (the existing delete route), must delete the files.
3. Reading it. On upload, call the vision task (`imageParse`, `glm5.3-flash` primary, `gemma4` fallback). It returns a title (6 words at most, neutral label, no conclusions, same rule as text chips), a plain description of what the image shows, and any visible text copied as it appears (empty if none). Store the description and text in the chip summary so the existing chip flow works. Never invent text that is not readable. If the call fails, the chip shows an error with "Could not read this image. Try a smaller one."
4. Text step (must ship): image chips reach the chat, report drafting and board agent as text, like other chips: title, description and visible text. This gives value even when the image itself is not attached.
5. Image step (ship after step 4 passes; this is what makes flow comparison work): in private chat turns, attach the actual images of the board's image chips as image parts, at most 4 per turn, with a total request under 8 MB. If there are more than 4, use the newest and say so in the scope line from 2.3 ("Looking at 4 of 6 images"). Only tasks that run on a vision model get images. Report drafting, the opinion task and the board agent plan run on DeepSeek today, so they get the text description only.
6. Message plumbing. Change `Msg.content` to `string | Part[]` with `{ type: 'text', text }` and `{ type: 'image_url', image_url: { url: 'data:<mime>;base64,<data>' } }`. Check every path in `server/ai.ts`: the fallback wrapper, structured output, streaming, token logging and the offline mock. Add a `vision: true` flag per model in `models.config.ts` and throw in tests if an image is sent to a model without it.
7. Honesty. The system prompt tells the Agent to describe only what it can see, to say when text in an image is too small or unclear to read, and to put anything unsure under open questions.
8. Limits and messages. All errors are plain: too large, unsupported type, board already has 12 images, could not read this image.
9. Out of this feature: images inside a private session's own context box (`/api/explorations/:id/context`), editing or annotating images, video, OCR of long documents. Board-level image chips only.
10. Docs. Update `Build_PRD-1.md` (it lists images as excluded around lines 410 and 415), `project_context.md`, and `DESIGN.md` only if a pattern is added.

Checks:
- Unit tests: magic byte check, size and count caps, part building, vision flag guard.
- Playwright on offline mock AI with real pointer events: add an image by file and by paste, chip becomes ready with a description, send a chat turn and assert the mock recorded an image part, delete the chip and assert the file is gone, delete the board and assert the folder is gone.
- One live check with one real screenshot of an app flow, recording latency, whether the description is accurate and whether the visible text is copied faithfully. Log the result in `PROGRESS.md`. Do not claim it works until this was run.
- Owner looks at: chip thumbnail, kind icon and the drop area (section 6).

### 2.7 New session by hand and session names
The owner added this on 7 Dec. It has its own document: `PRD - Named Sessions and New Session.md`. Build it as written there. It depends on the existing `mode: 'new'` from the private chat PRD.

## 3. P2: wording and small behaviour

### 3.1 "Talk it through" and the report tick boxes are unclear
Revathi did not know what "Talk it through" meant or what the tick boxes on reports are for.
Change the copy only. Suggested wording, plain and dry, adjust if shorter works: button "Start a decision chat" (keep "Draft now"), and one line near the tick boxes: "Tick two or more reports to decide between them." Keep the testids that tests use.

### 3.2 Explore privately with a section selected, and the "up to five notes" message
Revathi selected a section, could not start a private session the way she expected, and then got a message about "up to five notes". That message belongs to the Ask AI quick suggestions (`src/canvas/AskAI.tsx`, about line 58), not to Explore privately (which holds up to `AGENT_LIMITS.scopeNotes`, 120).
Fix:
- Reproduce the path: select a whole section, then look at which actions show (`src/canvas/BoardCanvas.tsx` about line 595 "Explore privately", `src/canvas/nodes.tsx` "Take section with you").
- Make sure a selected section offers one clear private session action that takes all its notes. Use one name for it everywhere.
- Rewrite the quick-suggestions limit message so it says which feature has the limit and what to do instead, for example "Quick ideas work for up to 5 notes. Take the section to a private session to work on all of it."

### 3.3 Decision draft: which reports it used
Test 2: she first thought none of her reports were used, then saw her points in it.
- Check that every selected report feeds the decision draft.
- Show, under the draft, which reports it drew from (titles, linked to each report).
Test with three reports from two authors.

### 3.4 Report draft freshness
The owner saw a draft that looked a week and a half old. Confirm "Make report" always regenerates from the current conversation and not a cached draft, and that "Review draft" is shown only when a draft exists for the current conversation. Add a test.

### 3.5 Decision chat leans on objections
Revathi asked why the decision chat kept giving objections. Read the decision session prompt in `server/prompts.ts` and make sure it weighs both sides and does not default to objections. Add a prompt check using the mock or a recorded run.

### 3.6 Privacy tooltip text
Behaviour and text only: add a short hover and screen reader description on the private session indicator that says only this person can read it, others can see that a session exists. The icon, dot and placement are the owner's job (section 6).

## 4. P3

- Meeting import next step. Revathi said "what else am I supposed to do here?" at the end of Build from meeting. Check what the review sheet and the board say after "Add to board", and add a short plain line saying what happens next if one is missing. Wording only. The look is the owner's job.
- "Build from meeting" wording and any other label that still says "private canvas" in `docs/demo-script.md` and the UI.

## 5. Out of scope (decided by the owner, 7 Dec)

Do not build or plan for any of these in this project:
- Notion, Granola or other MCP connections for importing notes.
- Sync or export to Figma or FigJam.
- Report export (PDF, markdown), Jira ticket creation, pitch decks.
- Multi-user testing with several people at once.
- ~~A "chat with the draft before it reaches the board" step on the meeting import (being done elsewhere).~~ Back in scope and built on 10 Dec: see `PRD - Draft Review Chat.md`.

## 6. Owner handles these by hand: do not change the look

- Back button size and visibility in the private chat, report and decision views.
- The private session indicator: icon, active dot, hover, and where it sits next to the profile.
- The Problem icon (reads as a scan icon) and a better Agent icon.
- Sidebar close transition and the text lag seen during it.
- The look of the report evidence row (Source and the add buttons), and the "Why it matters" field.
- The "Open report" action's placement and the selected state of a report card.
- The tick boxes and the decision chat entry on the reports area.
- The empty state while a decision is drafting.
- Where the "Turn this into board changes" action sits under an Agent reply.
- The meeting import end state, to see if the next step is clear.
- Look of the selected cards strip and the continue or new choice (both already built).

## 7. Order and checks

1. 1.1, 1.4, 1.5 (breaks), then 1.2 and 1.3.
2. 2.3 (shares the chat code), then 2.7 (own PRD), 2.6 steps 1 to 4, then 2.6 step 5 if time remains.
3. 2.5, then 3.1 to 3.6.
4. 2.1 step 1 always. Steps 2 and 3, and 2.2, only if time remains.
5. After each item: `npm run typecheck`, `npm test`, `npm run test:e2e`, and add a test for the item. Log each in `PROGRESS.md` with what was checked and what was not.
