# Show how each batter got out — plan

**Goal:** under every batter's name on the scorecard, show how they got out
("c †Carey b Starc", "b Olliver", "lbw b Tsourgas", "run out (Smith)"), in the same small grey
line that already shows "not out".

## What's wrong today

- The scorecard table already has the grey line under the name (`components/BattingTable.tsx`).
  It shows whatever `dismissal` text the scorecard data carries.
- `lib/espnScorecard.ts` reads that text from `entry.batting.outDetails.shortText`.
- ESPN now sends it at `entry.statistics.batting.outDetails.shortText` instead. So the text is
  always empty, and only "not out" appears. That one is worked out separately from the
  not-out count.
- Our test fixture (`espn-summary-nsw-wa.json`) was saved in the old layout, so the tests
  still pass.

Checked against live ESPN data on 3 matches: two Plunket Shield games and India v Sri Lanka ODI.
Every batter who has batted has the text in the new place. Examples:

| ESPN text | Shown |
|---|---|
| `c &dagger;Fletcher b Keene` | c †Fletcher b Keene (the † marks the wicketkeeper, as on ESPN) |
| ` b Olliver` | b Olliver |
| `lbw b Tsourgas` | lbw b Tsourgas |
| `st &dagger;McLachlan b Tashkoff` | st †McLachlan b Tashkoff |
| `not out` | not out (plus * after the name, as today) |

## Change

1. **`lib/espnScorecard.ts`:** read `statistics.batting.outDetails.shortText` first, and fall
   back to the old `batting.outDetails.shortText`, so either layout works. The text is trimmed
   and HTML entities are decoded, as today. If both are empty and the not-out count is 1, show
   "not out", as today. If both are empty otherwise, show nothing, as today.
2. **Test:** add a test that uses ESPN's current layout.
   - It uses a small fixture cut from the real Plunket Shield summary: Central Districts v
     Auckland, only the rosters and innings totals.
   - It expects "c †Fletcher b Keene", "b Olliver" and "not out" for the matching batters, and
     "lbw" or "st" where that data has them.
   - The old-layout test stays, to prove the fallback.
3. **Same look, with one layout guard.** The line uses the same size, colour and place as
   "not out" today. Long dismissals wrap onto a second grey line.
   - `components/BattingTable.tsx`: the number columns (R, B, 4s, 6s, SR) get a small left gap
     and never wrap. Without this, the test render with a long "c sub (…) b …" squeezed the
     columns: "97 128 13 1" ran together as "9712813 1".

## Out of scope

- Fielder and bowler names stay as ESPN gives them. No full names and no links.
- Fall of wickets is unchanged.

## Checks before merge

- Full test suite, type check and `next build` pass.
- A render of a real match page (the Plunket Shield data, served from a fake ESPN) shows a
  dismissal under every batter who is out. Shown on a phone-width screen.
