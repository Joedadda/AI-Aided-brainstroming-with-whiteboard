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

---

# Design Review: Adding context in the side panel (general and meeting), 6 December 2026

**Verdict:** NOT DONE (score 6/10, 4 of 7 rows pass)
**The One Thing:** Get what the team already knows into the board in one paste, so people and the AI work from the same facts.
**Keeps its promise?** Half. General context does: open, paste, press the arrow, a summary appears (3 actions, a few seconds). Meeting context does the work but needs about 6 actions and a wait, and shows the same promise three times (starter card, "What happens next" list, hidden view picker). Failures in both leave the person with nothing to do.

## What it was like

Run in the browser pane at 800 by 600 on a blank board (port 5231, offline AI, `data/review-offline.db`). Starter card Add, a pasted six-line meeting, Add and build, Review, Close; then the view picker, General Context, a real link, a private link, Ctrl+Enter. Offline AI means the summary and draft wording were canned and are not judged. Timing, live wording and a long meeting are not covered here.

## Cut list

1. **The "Build from Meeting" view as a separate mode.** The same box could take anything. The chip already has a "Build a session" button (`MeetingChipOwner`), so a pasted meeting only needs that button on its chip. One box, one verb, no picker to find.
2. **"What happens next" (three numbered lines).** Instructions are apologies. The chip shows the stages already ("Reading the meeting", "Draft ready", "Review").
3. **The "No context yet..." box in the meeting view.** It sits under the form next to the numbered list and says a second thing. The empty state belongs to General Context only.
4. **Two of the three names for each thing.** Meeting is "Add meeting context" (card), "Build from Meeting" (view), "Meeting transcript or summary" (label), "Add and build session" (button). Other context is "Add other context", "General Context", "Add context". Pick one name each.

## Fix list (ranked)

1. **A failed link is a dead end.** The private-address test gave a red chip: "Could not read this page. Paste the text instead. (That address is private, so it cannot be read.)". The box is already empty, so the link is gone, and there is no button. Fix direction: the error chip gets "Paste the text instead", which removes the chip and focuses the box. Drop the bracketed second sentence from the message; say it once, in plain words.
2. **Meeting is six actions and a wait to the first note.** Add, paste, arrow, wait (40 to 60 s live), Review, Add to board. The review sheet covers the whole panel while it is open, so the person cannot see the board they are adding to. Fix direction: keep the steps, but say the time cost up front in the button ("Add and build, about a minute") and let the person keep working, which the build already allows. Do not add a step.
3. **Two doors to one room.** A person who skips both starter cards finds the second mode only through the heading, which looks like a title and not a menu (it only underlines on hover). Fix direction: cut 1 above. If the picker stays, give it a visible tab pair, not a heading.
4. **After a meeting is added the box clears and nothing points at the next move.** The chip shows "Reading the meeting...", then "Draft ready" with Review, but the sidebar is on a form that now looks empty. Fix direction: when the chip becomes ready, scroll it into view and move focus to its Review button.
5. **The board card and the panel disagree during the build.** The meeting starter card stays on the board through "Reading the meeting..." and only leaves when the chip is ready. Fix direction: hide it the moment the chip exists.
6. **The helper line under the general box changes meaning.** "Everyone on the board sees it." (idle), "Adds a link. The AI reads the page." (typing). The first is the privacy fact and the one that matters; it disappears while typing. Fix direction: keep it always, and move the "AI reads the page" line into the chip while it reads.

## Back of the fence

- Error chip text uses a raw URL as its title and a bracketed reason. Held to the hero standard it needs a name ("Link could not be read") and one sentence.
- Meeting chip title in offline mode reads "Meeting summary", which is also its AI summary label. Check live.
- Two empty states disagree (list box in the meeting view, plain line in General Context).
- The "Added context" heading folds the list with a chevron, but the list opens by itself on add. A person who folds it and adds again gets it reopened. Fine, but undocumented.
- Not looked at: keyboard-only use of the picker, 260 px panel width, a very long meeting name, file upload, the second profile reading the shared chip.

## Quick diagnostic

| Diagnostic | Result |
|---|---|
| One Thing in one sentence | Pass |
| Core value in 3 steps | Fail for meeting (6 actions and a wait). General passes (3). |
| Experienced cold | Pass. Walked it from the starter card with no walkthrough. |
| Working demo on the real thing | Pass, with the offline AI caveat above |
| Something removed this cycle | Pass. Coming-soon boxes were cut on 5 Dec. |
| Error, empty and edge states match the hero screen | Fail. Link error and the doubled empty state. |
| Team would sign it | Fail until fixes 1 and 2 are in |

4 of 7 pass, so 6/10. To reach 9: cuts 1 to 3, fixes 1, 2 and 4.

## What is good, so do not cut it

The plus and arrow inside the box, Ctrl+Enter, the private-address refusal with a plain message, the chip as the one place the meeting's state lives, and the sheet never opening by itself.

---

## Design Review of Build from context, 7 Dec 2026

**NOT DONE · 3/10**

**The One Thing**

Turn the material I already have into a board I can review and edit before sharing it.

**Keeps its promise?**

Only on the direct path. I pasted research, drafted notes, approved them on the board and removed them with Undo. When I asked the Agent to build the board, it sent back directions instead of opening the flow. The larger failures happened after starting the draft. Closing it lost an edit, a failed build lost the source selection, and a shortened PDF was reported as covering 106 of 106 parts.

**Steps to value**

From an open blank board with one source, I counted six actions and two waits before notes appeared. Open Add context, paste, submit, wait for the source to be ready, choose Build from context, press Draft board, wait for the review to open, then press Add to board. The single-source picker already had its only item checked. With two ready sources the same path takes two extra selections.

### Cut list

1. Cut the picker for one ready source. The current preselection has already made the choice. Open the picker when there is a real source choice.
2. Cut the Agent's four-step instruction paragraph and the starter hint that frames this as a meeting workflow. Give both entry points the same draft action, with the source input as the next step when the board is empty.
3. Cut the meeting vocabulary from research review. Use “Board draft” and label each citation with its source name. The sheet currently says “Session from selected context,” and the citation under edited research says “From the meeting.”

### Fix list, ranked

1. **Keep the reviewer's work.** I edited a note, pressed Close, then opened Review draft. The original AI text came back. Disconnecting a two-source build left both sources on the board, but reopening the picker cleared both ticks. Save edits and inclusion choices with the draft, and retry a failed build with the same sources. Keep Discard as the explicit action for throwing a draft away.
2. **Carry the draft action through from request to review.** The Agent replies with directions and the separate board setup card points to the sidebar. After Draft board, a paused request silently returned the UI to a disabled Build from context button, so the result looked like a reset. Put the user in the same source flow from the Agent and Context. Keep the initiating action in place as it changes to “Drafting board,” then “Review draft” or “Retry.” Keep Add to board and Undo.
3. **Make coverage honest.** A long PDF showed “Covered the first 106 of 106 parts of the selected sources.” The server counts those parts after cutting the text it sends, so the number cannot describe coverage of the original. Tell the reviewer which source was shortened and what portion was used, before Add to board.

### Back of the fence

- The first-run banner still says to add a meeting to build notes, even while the starter card lists PDFs, links and screenshots.
- The connection error says to try again while offering only Build from context. Put Retry beside the intact source selection.
- A long draft title clipped the beginning of the “Review draft” button under the default sidebar width. Keep the action visible and truncate the source title separately.

### Quick diagnostic

| Check | Result |
| --- | --- |
| One Thing in one sentence | Pass |
| Core value in three steps or fewer | Fail |
| Cold reviewer | Fail. The profile was fresh and the reviewer knew the prototype. |
| Working demo on the target device | Pass. Desktop Chrome at 1440×900 with the offline model. |
| Something removed this cycle | Fail. The cuts are proposals. |
| Error, empty and edge states match core quality | Fail |
| Team would sign it | Unverified. No pass awarded. |

### Next review

Review the first working build that can start a one-source draft from the Agent and Context, recover a failed two-source build without reselection, and preserve a note edit after closing and reopening. Use a real long document to check source coverage with the live model.

The review used three Playwright walkthroughs with synthetic research and a simulated network interruption. Evidence is in `backups/build-context-review-2026-12-07`.
