# Design Review: Split, Explore, Merge

Run on Sat 5 Dec 2026 with the `steve-jobs-design-review` skill. This is an AI applying a published checklist, not a user test.

**Verdict:** NOT DONE (score 4/10)

**The One Thing:** A teammate thinks a question through privately with the AI and brings a conclusion, with its reasons, back to the shared board.

**Keeps its promise?** Yes, on the happy path. On a new board: wrote one note, chose "Explore privately", asked for objections, got a clear answer in a few seconds, made a report, approved it, and it appeared on the board with my name. The promise holds. Getting there and the edges do not.

## Cut list

1. **Two of the four start buttons.** Keep "Start a new board" and "See a finished example". Move "sample case" and "mid-session" behind the demo script or a link. Cut the five-line paragraph that explains them.
2. **The four "Coming later / Coming soon" boxes** (Image, Voice, Wispr Flow Notetaker, Granola). They are promises, not features.
3. **The second copy of the question.** It shows in the sidebar ("Core question") and on the board ("Problem") at the same time. Keep the board card; show the sidebar copy only when the card is out of view.
4. **Extra names.** "Private canvas", "Agent", "session", "Explore privately" and "exploration" all point at one thing. Pick one. Same for "Problem" and "Core question", and "sample case" and "fresh case".

## Fix list (ranked)

1. **A bad board link never fails properly.** `/b/doesnotexist` shows "Loading the board..." and a normal-looking toolbar, with a small "Could not join this board" in the corner. Fix: a full page that says the board was not found, with a button back to the start.
2. **The finished example opens zoomed into one corner.** The reports and decisions, which are the point, are off screen. After Fit, nothing is readable. Fix: open framed on the latest report and decisions, with the question beside them.
3. **The way to the core value is long.** Join, new board, note tool, place, type, select, Explore privately, ask, Make report, Approve. Fix: let a person start a private session from the question alone, with no note first.
4. **Error copy speaks to the developer.** "Could not reach the server. Check that it is running and try again." A teammate cannot check that. Fix: "No connection. Your text is safe. Try again." (Check the text really is kept before promising it.)
5. **The "!" beside the title reads as a warning.** It only means "finished example". Fix: say "Example" in words.
6. **Desktop only, and it does not say so.** At phone width a shared link shows a clipped header and sidebar. Fix: a plain "Open this on a computer" screen. Do not build a phone layout.

## Back of the fence

- Not-found board (fix 1).
- Phone-sized screen (fix 6).
- Connection error wording (fix 4).
- The sticky note tool icon is yellow but the note it made was green.
- After an approved report the board is still "Untitled board".
- The report summary reads awkwardly: "objections to reading the note ... as a plan".

## Quick diagnostic

| Question | Result |
|---|---|
| One Thing in one sentence | Pass |
| Core value in 3 steps or fewer | Fail |
| Reviewer experienced it cold | Fail (the reviewer helped build parts of it) |
| Working demo on the real device | Pass (desktop browser) |
| Something removed this cycle | Pass |
| Error, empty and edge states match | Fail (empty states are good; error and edge states are not) |
| Would the team sign it | Not answerable here, counted as fail. That call is yours. |

3 of 7 passed. If you would sign it today, it is 4 of 7, which maps to 6/10.

## What is good, so do not cut it

The blank board's two starter cards and the way they clear once you write. The private session screen: one box, one report button. The draft report, editable in place with a plain "Approve and share". Retry on a failed request.

## How it was checked

Local app on port 5221 (`build-demo`, its own database), live AI, 1440x900, plus one look at 375x812. The connection failure was forced by replacing `fetch` in the page. Not tried: two people at once, the meeting import, locking decisions, the Decide flow, keyboard-only use, network drop mid-session.

"What the AI was given" is no longer shown in the private session. PROGRESS.md records that as a deliberate removal, so it is not listed as a fault.

---

# Design Review: Meeting import (Build from Meeting)

Run on Sat 5 Dec 2026, live AI, 1440x900, on a new blank board. Input: a real marketing meeting summary the user supplied (about 9,000 characters: 14 topic headings, about 55 points, 20 named next steps, 3 decisions). Nothing was added to the board; the sheet was closed.

**Verdict:** NOT DONE (score 3/10)

**The One Thing:** Turn a meeting into a board the team can work on, without losing what was agreed or who owes what.

**Keeps its promise?** No. The draft quietly dropped 8 of the 14 topics and all 20 next steps. Nothing on screen says so.

## What it was like

Pressing the arrow saved the meeting, wrote a summary under Added context, and opened a side sheet about 20 seconds later on its own. The sheet is 760 px wide and about five screens tall. It holds 29 text boxes, 32 checkboxes and 31 buttons, all ticked and all editable. In order: a board title, the Problem question (ticked, in a scrolling box), 3 decisions each with a second "Start locked" checkbox, then 6 sections of notes. Every note carries an "Idea" tag and a "From the meeting" link.

## Cut list

1. **The "Idea" tag on every note.** 25 of 25 notes were tagged Idea, including facts ("Homepage about 70% done"), disagreements ("Nameer Khan disagreed with pausing") and dates. A tag on everything says nothing.
2. **"From the meeting" on every note.** 28 links. Opening one shows "Part 50:" and the same sentence again. On a summary it adds nothing; keep it only where the note is a rewrite of a longer passage.
3. **The second checkbox on each decision.** "Ticked" and "Start locked" are two choices for one row. Ticked decisions should simply start locked; unlock is one click on the board later.
4. **Editing every line in place.** 29 open text boxes make the sheet read like a form to fill in, not a draft to approve. Show plain text; edit on click.

## Fix list (ranked)

1. **Say what was left out, and do not leave out next steps.** The code caps a draft at 6 sections and 25 notes (`server/meeting/draft.ts`, `CAPS`) and trims silently. Here that removed sales calls, social calendar, website fixes, LinkedIn, Doc AI pages, speech-to-speech, and every action item. Fix: next steps and decisions are never trimmed; after the cap, show one line, "8 more topics not added: Social calendar, LinkedIn..." with "Add them as a section".
2. **Make next steps their own group.** "Who does what by when" is the most useful part of a meeting for a board. Give it a section at the top beside Decisions, one note per person.
3. **Lead with a one-screen summary, not the full list.** Top of the sheet: "6 sections, 25 notes, 3 decisions, 20 next steps. 8 topics left out." Then the sections collapsed to their titles and counts. Open one to check it. Deciding should take one screen.
4. **Do not open the sheet by itself.** It slid over the board while the person was looking at the summary. Show "Draft ready, Review" (already in the sidebar) and let them open it.
5. **Fix clipped text.** 4 of the text boxes cut their text off and show tiny scroll arrows, including the Problem question. Boxes should grow to fit.
6. **Plain footer.** "Adds the ticked notes as AI notes with your name, and locks the ticked decisions. One Undo takes them all back." Shorter: "Adds 25 notes and locks 3 decisions. Undo takes it all back."

## Back of the fence

- "Part 50:" in the source view is a machine label.
- The Problem question is a long two-part sentence ("How should... and what still needs to be clarified..."). Not a question a team can answer.
- No count of what is ticked as you untick things, so the footer's promise is vague.

## Quick diagnostic

| Question | Result |
|---|---|
| One Thing in one sentence | Pass |
| Core value in 3 steps or fewer | Pass (paste, arrow, Add to board) |
| Reviewer experienced it cold | Fail |
| Working demo on the real device | Pass |
| Something removed this cycle | Pass (Add as context only, coming-soon rows) |
| Error, empty and edge states match | Fail (silent truncation is an edge state with no message) |
| Would the team sign it | Fail: losing all 20 next steps without a word is not signable |

4 of 7 rows pass, which maps to 6/10 by the table, but the promise itself fails on this input, so the verdict is held at 3/10 until fix 1 is done.

## Not checked

Add to board, Undo, Discard, unticking rows, a spoken transcript (.vtt or speaker lines), a short meeting under the caps, two people at once.

---

# Design review follow-up, 5 December 2026

Chrome run on an isolated board with offline AI. These are provisional scores for the flows exercised in this run.

| Diagnostic | Shared board and private report | Meeting import |
|---|---|---|
| One Thing | Pass. A contributor shares the outcome of a private exploration in an approved report. | Pass. A contributor reviews and places work from a meeting. |
| First value in three steps | Open. Starting from a blank board still takes several actions before sharing the first report. | Open. Paste, build, review, and place take four actions. |
| Cold reviewer | Open. The reviewer had read the previous review and the handoff. | Open. The reviewer had read the previous review and the handoff. |
| Working desktop demo | Pass. The approved report appeared on the board and its title persisted on reload. | Pass. A short pasted WebVTT draft placed a named next step, and one Undo removed the placement. |
| Something removed | Pass. Shared note excerpts dropped generated part numbers. | Pass. Review sheet excerpts dropped generated part numbers. |
| Empty, error and edge states | Open. Live report wording still needs a fresh check. | Open. Chrome verified retry after a real local API restart. Live long-meeting speed and draft coverage still need a fresh check. |
| Team would sign it | Open. Needs team judgment. | Open. Needs team judgment. |

**Provisional verdict for both flows** · Not done, 4/10 each. The next live review needs an approved long meeting fixture to retest timing and coverage, plus a fresh private report and meeting Problem question to assess wording. The existing `!` on the finished example remains a user choice.
