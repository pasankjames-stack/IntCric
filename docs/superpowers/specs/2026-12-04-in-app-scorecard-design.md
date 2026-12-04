# In-app full scorecard (from ESPN's match data)

Status: draft for approval · 2026-12-04

## Why

The match page shows innings totals only. CricketData's free plan has no batting or
bowling scorecard, and the "Full scorecard on ESPNcricinfo" button has been unreliable:
it often opens the wrong match or a broken page. The owner wants to see the full
scorecard **inside the app**, reliably, without paying for CricketData and without
using up the 100 CricketData requests a day.

`/api/debug?espn=1`, run from Vercel on 2026-12-04, showed that ESPN's public match data
contains everything needed:

- **Scorepanel** `site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel`
  - lists about 30 current and very recent matches across all competitions
  - each has an event id, a `leagueId`, a `description` ("2nd ODI (D/N), Bangladesh tour
    of South Africa at Gqeberha, Dec 4 2026"), a start `date`, a match class
    (`generalClassCard`: "First-class", "ODI", "T20I", "List A", "Other T20"…), team
    names, and a state (`pre` / `in` / `post`)
- **Summary** `site.web.api.espn.com/apis/site/v2/sports/cricket/<leagueId>/summary?event=<id>`
  returned 200 (about 300 KB) with:
  - `matchcards`: batting cards (each batter's name, dismissal type, runs, balls, 4s, 6s,
    plus extras and total) and probably bowling cards
  - `rosters`: a per-player, per-innings breakdown, including the bowler and fielder for
    each dismissal (`outDetails`)
  - `notes`: toss and close-of-play lines
  - `header`: the match itself

## Goals

- On a match page, show the full scorecard for each innings:
  - **batting:** batter, how out, R, B, 4s, 6s, SR
  - **bowling:** bowler, O, M, R, W, Econ
  - extras and total
- Show the toss and the latest close-of-play line when ESPN has them.
- Live matches refresh at the same pace as today (every 2 minutes while the page is open).
- Only show a scorecard when we're confident it's the right match.

## Non-goals

- Ball-by-ball commentary, player pages, charts.
- Scorecards for older results the app **never matched** while they were in ESPN's
  current list (e.g. results from before this feature went live). They keep today's view:
  innings totals plus a link to ESPNcricinfo's results page.
- Any change to the Live, Fixtures or Results pages.

## Anti-goals (failure even if it "works")

- Showing **another match's** scorecard. That's worse than showing none.
- Using any extra CricketData requests.
- Making match pages noticeably slower.

## Constraints

- **CricketData free plan:** 100 requests a day. This feature must use none.
- **Unofficial endpoints:** ESPN's endpoints are undocumented and may change. Personal,
  non-commercial use only.
- **Ready-made pages:** pages are ISR (revalidate 60–120 s). Network calls during a page
  render must go through `unstable_cache` (an unsaved fetch errors at runtime).
- **No direct access from the sandbox:** the build sandbox can't reach ESPN, so field
  mappings must be checked against real responses captured from Vercel through
  `/api/debug`.

## Approaches considered

| | Approach | Trade-offs |
|---|---|---|
| A | Fix the ESPNcricinfo link mapping (exact names, dates, match numbers) | Cheap, but still leaves the app; ESPNcricinfo pages are flaky on phones |
| **B** | **Show the scorecard in the app from ESPN's data** | Best experience and free; relies on unofficial endpoints; only covers matches in ESPN's current list |
| C | Paid CricketData plan (`match_scorecard`), already supported by the app | Most official; costs about US$6–12 a month |

**The owner chose B.** C stays available as a one-setting switch
(`CRICKET_FULL_SCORECARD=true`), and the paid scorecard keeps priority when it's switched on.

## Design

### 1. Matching our match to an ESPN event (accuracy first)

An ESPN event matches one of our matches only if **all** of these hold:

1. **Same teams.** Both team names match exactly after normalising (case, punctuation,
   known aliases such as "Windies"). Never a partial match: "India" ≠ "India A" / "India
   Women" / "India Under-19s"; "Australia" ≠ "Western Australia".
2. **Same format.**
   - Test → ESPN class "Test"
   - ODI → "ODI"
   - First-class → "First-class"
   - Anything else (T20, List A, Other) never matches.
3. **Same start date.** ESPN's `date` is within 24 hours of our `startTime`.
4. **Same match number, when known.** If our match has a label ("2nd Test"), ESPN's
   `description` must contain the same label.

If no event passes, or more than one does, there is **no match**, and the page shows
today's view.

The matched ESPN id (with its `leagueId` and start date) is remembered for 3 weeks per
match, and only once the match has started. The start date is checked again when the
saved id is read. **A saved id is used even after the match has left the scorepanel:**
the summary is then fetched directly by `leagueId` + id (24-hour cache), so finished
matches keep their scorecard for 3 weeks.

**Format labels are not fully confirmed.** The probe only showed "First-class", "ODI",
"T20I", "List A" and "Other T20". The label ESPN uses for men's Tests hasn't been seen
yet (expected "Test", with `internationalClassId` "1"). **The first build step** captures
the scorepanel class of a real live or recent men's Test and an ODI from Vercel, and the
format rule is set from that. If a Test turns out to be labelled "First-class", rule 2
also requires an international class id, so domestic first-class games can't match a
Test.

### 2. Fetching

| Data | Saved for | Notes |
|---|---|---|
| Scorepanel | 2 minutes | Shared by all match pages |
| Summary of a match in play | 2 minutes | |
| Summary of a finished match | 24 hours | |

- Failures aren't saved, and the page then falls back to today's view.
- Identical requests already in flight are shared.
- Calls use a short timeout (about 5 s).

### 3. Turning ESPN data into our scorecard

- Map into the existing `Innings` / `BattingRow` / `BowlingRow` types (`lib/types.ts`),
  so the existing `InningsCard`, `BattingTable`, `BowlingTable` and `FallOfWickets`
  components render it unchanged.
- Dismissal text should read like a scorecard ("c Inglis b Hardie", "lbw b Lyon",
  "not out"), built from `rosters[].linescores[].batting.outDetails` where available.
  Otherwise use the plain type from `matchcards` ("caught").
- Batters who haven't batted ("did not bat") aren't listed as rows.
- Fall of wickets: only if ESPN provides it.
- The new code lives in its own file (`lib/espn.ts`), separate from `lib/cricket.ts`.

### 4. Match page

- **If an ESPN scorecard is found:**
  - ESPN supplies the innings cards **and** the header's team scores and toss, so the
    header and the cards always agree. The status and situation line still come from
    CricketData, as today.
  - Show the innings cards with batting and bowling, newest innings open, oldest at the
    bottom.
  - Show a line with the toss and the latest close of play.
  - Show a small "Source: ESPN" note.
  - Replace the "free plan" box and the ESPNcricinfo button with a single link to ESPN's
    own page for that match, taken from the event's `links`.
- **If not:** exactly today's view (innings totals, the "free plan" note and the
  ESPNcricinfo results/live link).

Text sketch (phone):

```
← Back
┌──────────────────────────────────────────────┐
│ FIRST-CLASS   16th Match, Sheffield Shield    │
│ New South Wales               401/9d          │
│ Western Australia             228/4 (69.3)    │
│ Day 2 · WA trail by 173                       │
│ Toss: NSW, elected to bat                     │
└──────────────────────────────────────────────┘
┌ Western Australia 1st innings   228/4 (69.3) ▾┐
│ BATTER                     R    B   4s  6s     │
│ CT Bancroft                100  187  13   0    │
│   c Inglis b Hardie                            │
│ J Goodwin                   76  174  11   1    │
│   c Davies b Lyon                              │
│ AM Hardie*                  25   30   2   0    │
│ Extras (b 4, lb 5, w 1, nb 8)  18              │
│ BOWLER              O    M    R    W   Econ    │
│ NM Lyon            22    4   61    2   2.77    │
│ …                                              │
└──────────────────────────────────────────────┘
┌ New South Wales 1st innings      401/9d     ▸┐
└──────────────────────────────────────────────┘
Close of play, day 1: NSW 362/8 (Stobo 29*, Lyon 0*)
Source: ESPN · More on ESPN ↗
```

### 5. Checking it

- **Before writing the mapper:** extend `/api/debug?espn=1` to capture **one full
  summary response** from Vercel (both `matchcards` and the `rosters` bowling data), plus
  the scorepanel class of a men's Test and ODI, so the field mapping and the format rule
  are written against real data.
- **Automated tests** with that captured JSON:
  - the mapping
  - matching: exact names, A/Women/U19 rejected, the wrong format rejected, the 1st vs
    2nd match told apart by number and date
  - an ambiguous candidate list gives no match
- **Local end-to-end** against a fake ESPN server with the captured responses: a live
  match, a finished match, an unmatched match, and ESPN unreachable.

## Calls made by Claude (open to change)

- Finished matches keep their ESPN scorecard for 3 weeks once matched, even after
  leaving ESPN's current list.
- When ESPN's scorecard is shown, the header's team scores and toss come from ESPN, so
  they can't disagree with the cards.
- The Test/ODI format rule is confirmed against real ESPN labels before matching is built.
- Unmatched or older matches keep today's view rather than hiding the scorecard area.
- When an ESPN scorecard is shown, the ESPNcricinfo button is replaced by a link to
  ESPN's own match page.
- A small "Source: ESPN" note is shown.
- If the paid CricketData scorecard is ever switched on, it takes priority over ESPN.

## Left to the builder

- The exact JSON-to-type mapping, after inspecting the captured response.
- Visual details within the existing components.
- Naming, and how the new file is split up.
