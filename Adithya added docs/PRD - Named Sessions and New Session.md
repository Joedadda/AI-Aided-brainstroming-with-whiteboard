# PRD: Start a new session by hand, and name sessions

Status: ready to build. Written 7 Dec 2026.
Read first: `PROGRESS.md`, `Build_PRD-1.md`, `project_context.md`, `PRD - Private Chat Context and Selection.md` (built; this PRD builds on its `mode: 'new'`), then `Fix list - Usability tests 1 and 2.md`. Rules in `CLAUDE.md` apply (update `PROGRESS.md` every turn, plain dry copy, no em dashes, no emojis, headless Playwright with real pointer events, back up changed files into `backups/pre-<name>-<date>/`, no commit unless asked).
Look and layout: the owner handles hover and edit styling, button placement and icons by hand (section 7). This document is behaviour, data and wording.

## 1. Why

A person should decide when a new context window starts. Today a new session only appears as a side effect of "Take cards with you", and the Agent panel's heading says "Agent" whatever you are talking about. With several sessions open, nothing tells them apart except the first card's text.

Two additions, both inside the Agent chat:
1. A "New session" action that starts a fresh, empty context window on demand.
2. A name for each session. The heading that says "Agent" changes to a short name once the person starts talking, and the person can rename it by clicking it.

The Problem tab keeps its "Your sessions" list as it is, and shows the new names.

## 2. Current behaviour, with where it lives

- The sidebar Agent panel is `src/canvas/AgentPanel.tsx`. It shows the conversation in `activeCanvasId` (else the newest open explore session) and creates one on the first message through `resolve`, which calls `api.openExploration(boardId, noteIds, [], undefined, undefined, 'new')` when no session exists.
- The panel's heading text comes from `src/canvas/Dock.tsx`, around line 188: `title = PANELS.find(...).label`, rendered in an `<h2>` next to the chat icon. For the Agent tab it is always "Agent".
- The expanded private chat has its own heading, `src/screens/Canvas.tsx` around line 181: an `<h1>` with the same icon and the fixed word "Agent".
- The "Your sessions" list is `BoardPanel` in `src/canvas/Dock.tsx` (around line 300). It shows `PrivateSession.title`, which `GET /api/boards/:boardId/sessions` builds as: draft report title, else the first session card's text, else the board title, else "Private exploration" (`server/index.ts`, around line 510 to 535).
- The `explorations` table has no name column. New columns are added through the migration list in `server/db.ts` (around line 140, the `explorationColumns` loop).
- Unsent composer text is already kept per session (`setCanvasDraft`, `canvasDrafts` in `src/lib/agent.ts`).
- Launch guards already exist: `useCanvasLaunchBusy` (`src/lib/private-canvas.ts`) and `useAgent.openingCanvas`.

## 3. Feature A: New session from the Agent chat

### Behaviour
1. The Agent chat has a "New session" action, in the sidebar panel and in the expanded chat. Both do the same thing.
2. It creates a new open explore session for this board and this person, switches the chat to it, and focuses the composer. The new session is empty: no messages, no cards taken, no private context items. Board-level context (the Problem and the board's context chips) is included on every turn as always.
3. The previous session stays open, keeps its messages, cards and any draft report, and appears in "Your sessions". Nothing is deleted or merged.
4. If the current session has no messages and no cards yet, do not create another one. Focus the composer instead. This stops stacks of empty sessions.
5. The action is disabled while a reply is streaming, a plan run is in progress, or a session is being opened (`openingCanvas`), for the same reason the launchers are. Its tooltip says why.
6. Unsent text in the old session's composer stays with the old session and is restored when the person returns to it.
7. Board selection is not changed by this action. The existing rule still holds: a chat turn can point at the selected notes for that turn without changing the session's cards.
8. After it is created the session appears in "Your sessions" without a reload.

### API
Reuse `POST /api/explorations` with `mode: 'new'` and no cards. Check the route as it stands now: the snapshot code has a branch that reuses `previous` when no cards are picked (`previous && !picked.length ? previous : {...}`). That branch must not run for `mode: 'new'`. A new session must always be a new row, built from the board's problem, ready chips and nothing from any other session. Add a server test for it.

### Edge cases
- Another tab closed or discarded the current session: treat as no current session and create one.
- The person has a decision session open in the full chat: the action is not shown there (decision sessions are started from reports).
- Read-only sessions (seed examples): the action is hidden.

## 4. Feature B: Session names

### Data
- Add two nullable columns to `explorations` through the existing migration loop: `name` (TEXT) and `name_source` (TEXT, `'auto'` or `'person'`). Old databases must open without errors, so test the migration against a copy of a real `data/app.db`.
- `PrivateSession` (`shared/types.ts`) and `Exploration` get `name: string | null`. Keep `title` on `PrivateSession` and compute it as: `name`, else the current fallback chain. The list then shows names with no UI change beyond the text.
- Rules for a name: trimmed, at most 60 characters, one line, plain text, no markdown. An empty name means "no name".

### Automatic naming
- When a session has at least one assistant reply and no name, name it once. A new endpoint `POST /api/explorations/:id/auto-name` does this and returns `{ name }`. It does nothing, and returns the existing name, if the session already has a name from the person or has an auto name.
- The client calls it once, after the first reply in a session finishes. Do not call it on every turn. It must also be safe if called twice.
- Model task `sessionName` in `server/models.config.ts`, the same family as the `title` task: `glm5.3-flash` primary, `gemma4` fallback, short output, with a token limit that leaves room for reasoning (that model cannot turn reasoning off). Prompt in `server/prompts.ts`: give a name of at most 5 words that says what the session is about; neutral label, never a conclusion or a verdict; no quotes, no trailing punctuation; use the first message, the first reply and the first few session cards. Count it against the existing hourly AI limits (`checkLimit`).
- If the call fails, name it from the first six words of the person's first message, cut at a word boundary. Never leave a failed call as an error the person sees.
- Add an offline mock result in `server/mock.ts` so tests are deterministic.
- An auto name is never applied over a name the person set (`name_source = 'person'`).

### Showing the name
- The Agent heading in the sidebar panel (`Dock.tsx`) and the expanded chat (`Canvas.tsx`) show the session name when there is one, and "Agent" when there is not. Keep the chat icon.
- The name arrives after the first reply. It must appear in the heading and in "Your sessions" without a reload: update the loaded exploration and call `refreshSessions(boardId)`.
- Long names truncate on one line with the full name in the tooltip.
- When the sidebar Agent chat shows a session that does not exist yet (before the first message), the heading says "Agent".

### Renaming by hand
- The name is the control. It has a hover state and a keyboard focus state that tell the person it is editable (the look is the owner's, section 7). Its accessible name is "Rename session: <name>".
- Click, or Enter or Space when focused, turns it into a text field in place with the current name selected. Enter or leaving the field saves. Escape cancels and restores the old name.
- Saving sends `PATCH /api/explorations/:id` with `{ name }`. Only the owner can do it. Anyone else, and any read-only or seed session, gets 404 or 403 as the existing session routes do. Validate length and plain text on the server too. Set `name_source = 'person'`.
- Saving an empty field clears the name and returns the session to automatic naming: set `name_source` to `'auto'`, call the auto-name endpoint immediately, and show the new auto name. If there are no messages yet, the heading goes back to "Agent".
- A person's name is saved even if the same name exists on another session. Names do not need to be unique.
- The same rename works from both headings. Both show the same value at all times (store it in one place, not in two component states).
- Decision sessions (`kind: 'decide'`) can be renamed the same way. Their list title today comes from the first report's title; the person's name wins once set.

### Privacy
Names belong to the owner like the rest of a private session. They are only returned by the owner-only sessions and exploration routes. Other people on the board see reservation dots and counts as today, never a session name.

## 5. Out of scope
- Renaming from the "Your sessions" list. (Optional later, no design decision made.)
- Merging sessions, duplicating a session, or forking a session from a message.
- Archiving. Discard already exists.
- Changing what clicking a session in "Your sessions" does (it opens the full chat today).

## 6. Acceptance checks

Playwright on the offline mock AI, with real pointer events and keyboard input. Unit tests for the server pieces.

New session
- With a session that has messages, New session creates a second open session. The chat is empty. The first session still has its messages and cards. "Your sessions" lists both without a reload.
- With an empty session (no messages, no cards), New session creates nothing and focuses the composer. The session count stays the same.
- The action is disabled while a reply is streaming. After the reply it is enabled again.
- Type text into session A's composer, start a new session, return to A: the text is still there.
- A new session has none of A's cards, private context items or messages (check the snapshot).
- Server test: `mode: 'new'` with no cards always inserts a new row, even when an open session exists.

Names
- Send a first message: the heading changes from "Agent" to the mock's name in both the sidebar panel and the expanded chat, with no reload, and the list shows the same name.
- Reload: the name persists.
- Hover shows the editable state; click opens a field with the name selected; type a name and press Enter: saved, shown in both headings and the list; reload persists. Escape cancels. Leaving the field saves.
- After a person-set name, send more messages and call the auto-name endpoint again: the name does not change.
- Clear the field and save: the name returns to an automatic one.
- Names over 60 characters and names with line breaks are rejected or trimmed by the server.
- A second profile cannot read or change another person's session name (404), and the name never appears in board data the second profile can read.
- Migration test: open a copy of an existing `data/app.db` created before the columns existed. The app starts, old sessions load, and their list titles are unchanged.

Also run `npm run typecheck`, `npm test`, `npm run test:e2e`, and look at one screenshot each of the empty heading, a named heading and the editing field.

## 7. Owner handles these by hand: do not change the look

- Hover and focus-visible state of the session name, and how it shows that it can be edited.
- The look of the editing field, and the layout of the heading with a long name.
- Where the New session action sits in each header, and its icon.
- The disabled look of New session while a reply is streaming.

## 8. Build order
1. Server: migration, `name` fields, PATCH, auto-name endpoint, prompt, mock, and the `mode: 'new'` check. Tests.
2. Shared types and one store location for the current session's name.
3. Headings in `Dock.tsx` and `Canvas.tsx`, rename interaction, list titles.
4. New session action in both places.
5. E2E tests and screenshots.

## 9. Open questions for the owner
- Should the new session start empty even when notes are selected on the board? This PRD says yes, and the person can still take them in with Take cards with you.
- Should clicking a session in "Your sessions" open it in the sidebar Agent panel instead of the full-screen chat? Not changed here.
