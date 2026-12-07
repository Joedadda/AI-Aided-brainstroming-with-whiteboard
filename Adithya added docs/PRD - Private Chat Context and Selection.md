# PRD: Private chat context, selection and locked decisions

Status: features A to D built and tested on 6 Dec 2026 (see `PROGRESS.md`, "Private chat context and selection"). The three optional items in section 8 are still pending. Written 6 Dec 2026, after a usability test with an outside tester.
Read first: `PROGRESS.md`, then `Build_PRD-1.md`, then `project_context.md`. Rules in `CLAUDE.md` apply (update `PROGRESS.md` at the end of every turn, plain dry copy, no em dashes, no emojis, headless Playwright with real pointer events).
Visual design: use the installed design skills and `DESIGN.md`. This document says what to build and how it behaves, not how it looks.

## 1. Why this exists

A tester used the board with marketing sync notes, solo, as the contributor persona. He did not know it was a thesis project and judged it as a real product. Three things from that session point at the private chat:

1. It is easy to lose track of which cards came with you once you are inside the private chat.
2. The card count was wrong. He selected 3 cards and the chat said 5.
3. The locked decisions count did not seem to match what he had selected.

Underneath all three is one open design question: when does "Take cards with you" continue the existing private conversation, and when does it start a new one? Today the product answers that silently, and always with "continue".

## 2. Goals and non-goals

Goals
- The person always knows which cards the AI has, from inside the private chat, without going back to the board.
- Taking cards never changes an existing conversation without the person knowing.
- Every number shown about cards and locked decisions in the private chat is explainable and matches what the AI is actually given.

Non-goals (do not build here)
- Chatting with the meeting import draft before it lands on the board. Being built separately.
- Report export, PDF, Jira tickets, pitch decks, any outside tool connection.
- Changing the FigJam comparison or thesis writing. That is a writing task.
- Branches, pull requests or any repo workflow.
- Live multi-user sync changes.

## 3. Current behaviour, with where it lives

Read these before changing anything.

- Entry points. `src/lib/private-canvas.ts` `openPrivateCanvas(boardId, ids, { fromOpinionId, expandSidebar })` is the one function every launcher calls. Callers: `src/canvas/Dock.tsx` (the "Open private session" button in the Agent sidebar, which passes the current board selection, possibly empty) and `src/canvas/nodes.tsx` (the selection bar, "Take section with you", and Ask AI answers via `fromOpinionId`).
- It sends `state.activeCanvasId` to `api.openExploration`, which calls `POST /api/explorations` (`server/index.ts`, around line 540 to 610).
- Server rule today: use the exploration named in `explorationId` if it is open and owned by this person, otherwise the newest open `explore` exploration on the board, otherwise create one. Then it UNIONS: `reservedNoteIds` = old reserved ids plus the new picks, and `focusedNotes` accumulates the same way. The AI prompt (`server/prompts.ts`, reads `reservedNoteIds`) therefore receives every card ever taken into that session.
- Result: take 2 cards, later take 3 more, the chat says 5. That is the "3 selected, 5 shown" report. It is not a display bug. The AI also gets all 5.
- A chat turn with `noteIds` (`POST /api/explorations/:id/messages`, around line 680 to 690) sets `snapshot.reservedNoteIds = picked.map(...)` for that turn. This REPLACES the reserved list in memory. Check whether anything persists it. Per-turn focus is meant to live in `focusedNotes` only (see the comment on `Snapshot` in `shared/types.ts`).
- Session list: `GET /api/boards/:boardId/sessions` reports `count` as `reportNotes(snapshot).length`. The sidebar "Your sessions" list and the chat header can therefore disagree with each other.
- Board reservation dots: `board.reserve(noteIds, true)` is called after opening. Make sure dots match the session's cards after the changes below.
- Locked decisions block in the private chat: `src/screens/LockedBlock.tsx` shows `live.length`, which is every locked decision on the whole board.
- Already built today (6 Dec): `src/canvas/SelectedCardsBar.tsx`, rendered at the top of the chat in `src/screens/Canvas.tsx`. It reads `snapshot.reservedNoteIds`, says "You've selected N cards", and opens in place to list the cards. Backup of the old `Canvas.tsx` is in `backups/pre-selected-bar-2026-12-06/`. Treat it as the starting point for feature B, and verify it.

## 4. Feature A: continue or new, decided by the person

### Rule

1. Taking cards from the board starts a NEW private session by default, containing exactly the cards taken.
2. If the person already has an open explore session on this board, ask before changing anything (see the choice below).
3. Continuing a session only ever happens by an explicit choice, or by opening that session from "Your sessions".
4. A chat turn can point at cards for that one turn. It never changes the session's card list.

### When the choice appears

Let `open` be the person's open `explore` sessions on this board (the sessions list already loaded in the store, `usePrivateSessions`). Let `current` be the session matching `activeCanvasId`, else the most recently used open one.

- No open session: create a new one. No question.
- Selection is empty (the Agent sidebar button): open `current` as is. No change, no question. If there is none, create an empty one as today.
- Selection is identical to `current`'s cards: open `current`. No change, no question.
- Anything else, including a partial overlap: show the choice.

### The choice

A small confirmation in the same family as the delete-board popover on the start page (`src/screens/Home.tsx`, `DeleteBoard`): anchored, dismissible with Escape and outside click, keyboard reachable, focus returns to the trigger.

Content, plain language:
- Title: "Continue your open session?"
- Body: names the open session by its title and says how many cards it has and how many new cards the person selected. Example: "Your open session has 2 cards. You selected 3 more."
- Primary action: "Add to open session" (continue, union the cards).
- Secondary action: "Start a new session" (new, only the selected cards).
- Cancel changes nothing.

The overlapping cards count once. If 1 of 3 selected cards is already in the session, the body says "2 new cards".

### API change

`POST /api/explorations` gets an optional body field `mode`: `'new' | 'continue'`.
- `'new'`: always insert a new exploration. Snapshot is built from the picked notes and the board's ready chips only. Do not copy private chips or messages from any other session. The old session stays open and shows in "Your sessions".
- `'continue'`: the current behaviour (use `explorationId`, else newest open, union the cards). Keep it, since the choice needs it.
- Omitted: for old clients, behave as `'continue'` when `explorationId` is given, otherwise as `'new'`.
- The response should include enough to show the result: `explorationId`, `noteIds` (as today) and the final `reservedNoteIds` count.

On the client, `openPrivateCanvas` takes the decision from the choice and passes `mode`. It must not call the server at all when the person cancels. `useAgent.openingCanvas` stays set while the choice is open so the buttons cannot be pressed twice.

### Opening from an Ask AI answer

`fromOpinionId` follows the same rule. If an open session exists the choice appears. The saved answer is carried into whichever session is chosen, as today.

### Edge cases
- The person's open session was closed or discarded in another tab: treat as no open session.
- Selected cards were deleted or emptied between selecting and clicking: today the server returns 400 "Those notes are empty." Keep that.
- A card is already in the session and is locked by a decision: no special handling here.
- The 20 note limit (`AGENT_LIMITS.scopeNotes`) still applies to `continue`. If the union would exceed it, say so in the choice body and cap as the server does today, never silently.

## 5. Feature B: the selected cards strip

Behaviour (the component exists, verify and finish):
- A strip stays at the top of the private chat while the chat scrolls. It says "You've selected N cards" (singular for 1, "No cards selected" for 0).
- Activating it opens the list in place: each card's text and author. It never navigates to the board. It scrolls inside itself when long.
- It is a real disclosure for keyboard and screen readers: button, `aria-expanded`, `aria-controls`, Enter and Space.
- When the session has no reserved list at all (whole board in scope), it says "Working on the whole board" and does not open.
- Not shown for decision sessions (`kind: 'decide'`), which work from reports.
- N always equals the number of cards the AI is given for this session. It comes from one shared helper (see section 6), not from a second calculation.
- It updates live after the person picks "Add to open session" and after any change to the session's card list, without a reload.
- It is also available in the compact sidebar chat if that chat shows a session. If the compact chat has no session yet, nothing is shown.

## 6. Feature C: one number, everywhere

Create one helper in `shared/` (for example `cardsInSession(snapshot)`) that returns the ordered list of cards the AI is given for the session. The following must all use it so they cannot disagree:
- the strip in the private chat
- `count` in `GET /api/boards/:boardId/sessions` (and so the "Your sessions" list)
- the card list shown in the report header ("cards used") if it is derived from the same snapshot
- the AI prompt builders in `server/prompts.ts`

Fixes inside this feature:
- A chat turn that passes `noteIds` must not change `reservedNoteIds`. Use `focusedNotes` for the turn only, and confirm that nothing persists the replaced list (check the `UPDATE explorations SET snapshot_json` calls, around lines 598 and 658).
- After `mode: 'new'` or `'continue'`, reload board reservation dots so they match: dots for a session's cards, none for cards that are in no open session.
- If the helper finds a reserved id with no matching note (deleted card), drop it from the count and the list rather than showing a blank row.

## 7. Feature D: locked decisions in the private chat

Today `LockedBlock` shows every locked decision on the board and the number reads as if it belonged to the selection.

Change:
- Show the locked decisions that touch the session's cards: a decision whose `sourceNoteIds` include any session card, or whose scope is a section that contains any session card. The existing helper `scopeOf(d, sections, all)` in `src/canvas/LockPanel.tsx` already resolves section scope.
- Label the count so it says what it counts, for example "Locked decisions that affect these cards" with the number.
- Below the list, a plain control to show the remaining board-wide decisions, and the line says how many there are. Decisions that apply to the whole problem (no section) always count as affecting the session.
- The existing "New" and "Changed since you started" marks keep working on the visible set and on the rest.
- The AI prompt still receives every locked decision in force. Do not narrow what the AI sees, only what the person is shown first. If you find the AI is given a different set than the full list, flag it in `PROGRESS.md`.
- Confirm the board's own count (`DecisionCard.tsx`) and this block count the same way (status `locked` only). Reopened decisions are not counted as locked in either place.
- Open question (not blocking): the tester's exact number and expectation are unknown. If a duplicate decision shows up, for example from a meeting import that started decisions locked, report it, do not hide it.

## 8. Secondary items (only after A to D pass)

Small, from the same test. Skip any that do not fit the time.

1. Shorter note text from meeting import. `server/prompts.ts` `session` says each note is one or two sentences, at most 200 characters (and `shared/meeting-schema.ts` allows 220). The tester said they read like Jira tickets. Change the rule to one short line, about 12 words, written as the person would on a sticky note, and lower the schema cap to match. Keep section titles at 5 words. Update `fixtures/meetings/` expectations and the unit tests in `server/meeting/draft.test.ts` that depend on the cap.
2. Agent entry point on a section. Add a direct "Ask the Agent" action on a section that opens the Agent with that section's notes selected. Reuse the existing sidebar prompt path (`useAgent.sidebarPrompt` with `noteIds`).
3. First-use hint. One dismissible line on a fresh board pointing to Build from meeting, the Agent and Take cards with you. Remember dismissal per profile in `localStorage` with try and catch. No multi-step walkthrough.

## 9. Acceptance checks

Write these as Playwright tests under `e2e/` on the offline mock AI, using real pointer events. Add unit tests for the shared helper and for the server rule.

Feature A
- With no open session, Take cards opens a new session with exactly the selected cards. No question appears.
- With an open session of 2 cards, select 3 different cards and Take: the choice appears and nothing is sent until the person answers.
- "Start a new session": a second open session exists, the first still has its 2 cards and messages, the new one has 3.
- "Add to open session": the same session now has 5, and the strip says 5.
- Select the same 2 cards again: the open session just opens. No question, nothing changes.
- Empty selection plus the Agent sidebar button: the current session opens unchanged.
- Escape closes the choice and sends nothing. Server-side: `mode: 'new'` with an existing open session creates a new row and does not touch the old row.

Feature B
- The strip stays visible while the chat is scrolled to the bottom.
- Opening it lists the cards and the URL does not change.
- 1, 3 and 0 cards show the right wording. A decision session shows no strip.

Feature C
- Send a chat turn with a different board selection: the session's card list and the strip are unchanged afterwards.
- The strip, the "Your sessions" count and the number of dots on the board agree for one session.
- Delete a card that is in a session: the count drops by one and no blank row shows.

Feature D
- Board with 4 locked decisions, 1 touching the session's cards and 1 whole-problem: the chat shows 2 first with the "affects these cards" label, and the control reveals the other 2.
- Lock a decision on one of the session's cards from another profile: it appears in the chat marked New.
- The AI prompt for the session still includes all 4 (unit test on the prompt builder or a logged call in mock mode).

Also run: `npm run typecheck`, `npm test`, `npm run test:e2e`. Look at one screenshot each of the strip closed, strip open and the choice.

## 10. Build order

1. Shared helper and the server rule (`mode`, no mutation from chat turns). Unit tests.
2. Client choice in `openPrivateCanvas` and the choice UI.
3. Verify and finish the strip. Wire it to the helper.
4. Locked decisions scoping.
5. Secondary items, if time remains.
6. Back up each file you change into `backups/pre-<feature>-<date>/`, as the project already does. Do not commit until the person asks.

## 11. Open questions for the owner

- Is "new session by default" the right default for the Agent sidebar's "Open private session" button when the selection is non-empty and a session exists? This PRD says it shows the choice. Confirm during review.
- Should "Add to open session" be undoable for a short time? Not required for this build.
- Which number did the tester see for locked decisions, and what did he expect? Needed only to confirm section 7 fixes his case.
