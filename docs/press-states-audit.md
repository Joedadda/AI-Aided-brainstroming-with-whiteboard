# Press states audit, 6 Dec

Audit of what happens when you click anything in the app.

**Outcome (6 Dec):** A, B, D, E, F and G are built. C is rejected: the user said to keep the 60ms press and not to make anything longer, only smaller and on a smoother curve. The press curve went from `--ease-out` (0.23, 1, 0.32, 1) to a gentler (0.33, 1, 0.68, 1), with the same durations. Big surfaces have no movement at all (`press-flat`). Black buttons rely on the darker fill. Backup: `backups/pre-press-depth-2026-12-06/`.

## How a press works today

Every clickable thing carries `.pressable` (src/styles.css:116). Most also carry one `key-*` class (src/styles.css:144-198). One press runs four changes at the same time:

1. **It moves down 1px:** `translateY(1px)`.
2. **It shrinks:** `scale(0.98)`, and black buttons shrink to `scale(0.96)`.
3. **Its fill darkens:** to `surface-2`, or to near-black `#04060b` on black buttons.
4. **Its shadow flips:** the drop shadow drops to zero and an inner shadow appears along the top edge.

The press goes down in 60ms and comes back up in 160ms.

## Findings

| # | What | Where | Why it feels deep |
|---|---|---|---|
| 1 | Four effects stacked on every press | styles.css:124-127, 164-188 | Each one says "pressed" on its own. Together they read as a long drop rather than a tap. |
| 2 | 60ms down is close to a snap | styles.css:126 | The press lands almost in one frame, so it reads as a jolt. |
| 3 | Scale is a percentage, so big things shrink a lot | report cards on the board (nodes.tsx:471, 265px wide, shrink about 5px), report section headers (ReportBody.tsx:104, about 696px wide, shrink about 14px), session rows in the sidebar (Dock.tsx:336), Ask AI menu rows (AskAI.tsx:67, 96) | A 2% shrink on a 32px button is under 1px. On a card or a full-width row it is a visible jump of the whole block and its text. |
| 4 | Black buttons press hardest | styles.css:151, 173-182: inner shadow `0 3px 8px` at 85% black, fill to `#04060b`, scale 0.96 | This was made heavier on purpose earlier today because the press was hard to see on black. The fill change alone is now enough of a cue. |
| 5 | Quiet buttons go from nothing to a full sunken well | styles.css:159, 164-172 (toolbar icons, header icons, close buttons, section headers) | At rest they have no fill and no shadow, so the whole press effect appears at once on a small icon. |
| 6 | Pressed inner shadows are strong for a light UI | `--key-down` at 11% (styles.css:146), `--key-tint-down` at 16% (148), `--key-dark-down` at 40% (150) | The inner shadow is what makes a button look sunk below the surface. That is the "depth" itself. |
| 7 | Held-down states use the same depth as a press | rail buttons while open (`key-latch`), menu triggers while their menu is open (`data-popup-open`), the chosen canvas tool (`data-pressed`, `--shadow-pressed`) | These stay down for as long as the panel is open, so any heaviness in the press is on screen for minutes. |

Already fine, no change proposed:
- Reduced motion turns off the movement (styles.css:635).
- Disabled buttons are flat (styles.css:196).
- Dropdown triggers (Select.tsx) have no press, by your earlier call.
- The board delete button on Home only changes colour.

## Proposed changes

All of these change shared tokens in src/styles.css. That is a design system change, so it needs your yes.

| # | Change | Today | Proposed |
|---|---|---|---|
| A | One movement, not two | `translateY(1px) scale(0.98)` | `scale(0.985)` only. Drop the 1px move. |
| B | Black buttons press the same as the rest | `scale(0.96)` and the separate rule at styles.css:178-182 | Delete the rule and use the same `scale(0.985)`. The darker fill stays as the extra cue. |
| C | Softer press speed | 60ms down | 100ms down. Release stays at 160ms. |
| D | No shrink on big surfaces | report cards, report section headers, session rows, Ask AI menu rows all shrink | Shadow and fill change only, no movement. This needs a small new class, for example `press-flat`, added to those four places. |
| E | Lighter pressed inner shadows | `--key-down` 11%, `--key-tint-down` 16%, `--key-dark-down` 40%, `--key-primary-down` 85% with 8px blur | About half: 6%, 9%, 25%, and 45% with a 4px blur. |
| F | Keep a hint of lift while pressed | drop shadow goes to 0 | Keep it. The inner shadow and the fill alone say "pressed". This removes the "fell through the surface" look. |
| G | Held-down states pick up E automatically | | No separate change. The chosen canvas tool (`--shadow-pressed`, 28% black on the dark fill) stays as it is, because it marks which tool is on. |

## Decisions for you

1. Approve A to G as written, or strike any.
2. For D: no movement at all on big surfaces, or a much smaller shrink, for example `scale(0.995)`?
3. For B: earlier today you asked for a clearer press on black buttons. Is the darker fill enough, or should they keep a little extra?
