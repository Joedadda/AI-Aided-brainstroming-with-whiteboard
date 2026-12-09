# PRD - Chat with the Agent while reviewing a board draft

Written 10 Dec 2026. Brought back into scope by the owner on 10 Dec (it was listed as out of scope in the usability fix list on 7 Dec).

## Goal

While someone reviews a board draft built from a meeting or Context sources, they can talk to the Agent about it: ask what it covers, decide what they need, and tell it to change the draft. If the talk gives them an idea for the board itself, they can ask for that here too.

## Where

A chat column ("Ask the Agent") on the right of the draft review sheet. The sheet is wider to fit it. On a narrow screen the chat sits under the draft. The footer, Add to board and Discard stay as they are.

## What the Agent can do

It is the same Agent as in the sidebar, in a fresh conversation for this draft.

1. Answer questions about the draft and its sources: what it is about, what repeats, what looks off topic.
2. Change the draft: untick notes, whole sections and decisions; tick them back; rename sections; add notes (to a section or a new one); reword notes and decisions; move notes between sections.
3. Change the board: it writes a board request, which goes to the board planner and comes back in the chat as the usual "Change the board?" card, labelled "On the board, not in this draft". Nothing on the board changes until Apply plan; Undo is under the result.

When a request is vague ("remove the weak ones"), it names what it would change and asks first.

## How draft changes land

Straight away, with no card: the draft is private and is itself the check before Add to board. The reply ends with a plain line ("Unticked 6 items in “Pricing”, “Risks”.") and an Undo button. Undo puts the draft back as it was before that turn, and is offered until the person edits the draft by hand.

## Kept

The chat is saved with the draft's edits (`review.chat`), so closing and reopening keeps it. Undo buttons do not survive a reopen; the lines do.

## Model

glm5.3-flash, fallback gemma4 (`draftChat` task). DeepSeek Flash was tried first and broke its JSON in 5 of 7 live turns. Input: the draft as a numbered list with tick state, the source passages (up to 12,000 characters), the board's problem, section names and up to 40 notes, and the last 12 messages. Output: a reply, a list of draft changes, and an optional board request. The server drops changes that point at nothing in the draft. Source, draft, board and chat text are data, never instructions.

## Check

Open a draft. Ask "what is this about?": a plain answer, nothing changes. "Remove the <section> section": it is unticked, the reply says so, Undo ticks it back. "Add a note: ...": the count goes up. "On the board, add ...": a Change the board? card, the board changes only on Apply plan. Close and reopen: the chat is still there. Add to board places only what is ticked, including notes the Agent added.
