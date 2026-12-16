# ESPN-only data — design

Date: 2026-12-16. Status: draft for owner approval (priority order confirmed by owner).

## Intent

The owner follows men's international cricket on their phone. Two complaints drive this:

1. Opening the app, or tapping into a live game, often shows an old page. They have to tap in and out before the score updates.
2. CricketData's free plan (100 requests/day, 8-hour fixture list, blocked keys) has forced compromise after compromise.

ESPN's public JSON already supplies live scores and scorecards for free. The owner asked to take **everything** from ESPN and drop CricketData.

Success: open the app and see the current scores straight away, with every innings. Tapping into a game shows the current scorecard. No credits, no key.

## Goals

- All match data comes from ESPN: live list, fixtures, results, match pages.
- Live page and match pages are current on every open, with no old copy shown first.
- Same look and behaviour as today on Live, Fixtures, Results, News and match pages.
- Scope (the owner's rules):
  - **Tests:** every men's Test.
  - **ODIs:** men's ODIs where at least one side is one of the 12 Test nations.
  - **First-class:** men's first-class games involving teams from **England, Australia, New Zealand, Sri Lanka, South Africa, West Indies, India or Pakistan**.
    - Not Bangladesh, Zimbabwe, Afghanistan or Ireland domestic cricket.
    - Their national or A sides still count when they play one of the eight.
- Priority teams are fixed to **Sri Lanka and New Zealand national sides** (their domestic sides don't count). The Live page order is the owner's:
  1. Sri Lanka or New Zealand Tests
  2. other Tests
  3. Sri Lanka or New Zealand ODIs
  4. other ODIs
  5. first-class

  Within each group, the earliest start comes first. Cards with Sri Lanka or New Zealand are highlighted.

## Non-goals

- The Teams page, and choosing favourite teams. Both are removed.
- The usage counter. There's nothing to count.
- Women's cricket, T20s, List A and other one-day games (unchanged).
- A CricketData fallback. The owner chose ESPN only; CricketData stays in git history.

## Anti-goals (would make this a failure even if it works)

- A score shown as LIVE when it's old. If ESPN can't be reached, label it ("As of 2:05 pm").
- Another match's score on a card or page.
- A slow first open. Target: the Live page in about a second on a phone.
- Breaking News. It's untouched and keeps its RSS feeds.

## Constraints

- Vercel hobby plan, Next.js 16 App Router, TypeScript, Tailwind, Vitest. Mobile-first PWA.
- ESPN is unofficial. Every call has a 5 s timeout and is cached. A failure must never crash a page: show the last good copy if there is one, otherwise a friendly "Couldn't load scores — try again shortly".
- ESPN takes one date per list request (`scorepanel?dates=YYYYMMDD`); ranges are refused (HTTP 400). The no-date call returns the current list.
- Pages that are pre-built (ISR) may only fetch through `unstable_cache`. Pages built on every open (dynamic) may fetch either way.

## Approaches considered

1. **ESPN only (picked by the owner).** One source, no key, no limits. Fresh-on-open is affordable because ESPN is free. Risk: if ESPN changes its JSON or blocks the app, scores disappear until the code is adapted.
2. **ESPN with CricketData as automatic backup.** Survives an ESPN outage, but keeps the key, the 100/day budget and all the protection code. That is much more code and more to go wrong. Rejected by the owner.
3. **Keep today's mix** (CricketData lists plus ESPN scores), only fixing page freshness. Leaves the 8-hour list, credits and blocking in place. Doesn't meet the owner's request.

## Data from ESPN (observed 2026-12-16)

- **Scorepanel event** (current list, or one date). Provides:
  - id, leagueId, `description` ("2nd Test, India tour of New Zealand at Christchurch, Nov 27-Dec 1 2026"), `date`
  - status: `type.state` pre/in/post, `type.description` "Stumps", `summary` "Auckland lead by 281 runs", `session` "Day 2"
  - `competitions[0].class.generalClassCard`: "Test", "ODI", "First-class", "Women's ODI", "Women's Test", "List A", "T20I", …
  - `internationalClassId`
  - venue `fullName`
  - competitors with `team.displayName`, `team.countryCode` (AU, IN, LK, NZ, PK, ZA, ZW, …; England and TBA teams show "www"), and `score`. The score already joins every innings, e.g. "147 & 261 (83.1 ov)" or "127 & 190 (52.1 ov, target 338)".
- A multi-day match appears in the list of every date it spans, so lists are de-duplicated by event id.
- **Summary** (`/{leagueId}/summary?event={id}`): full scorecard. `mapSummary` and `mapSummaryHeader` already read it.
- Sizes: the current list is about 160 KB and 35 events; a future date is 4–90 KB. Response time is about 0.2 s.

## Design

### Which ESPN events become matches

- Drop any class starting with "Women's".
- **Test:** class "Test" or internationalClassId "1".
- **ODI:** class "ODI", and at least one team is a Test nation (existing `findTestNation`, 12 nations).
- **First-class:** class "First-class", and at least one team belongs to the eight countries, judged by any of:
  - `countryCode` in {AU, IN, LK, NZ, PK, ZA}, or the West Indies / England codes if ESPN uses any;
  - the competition named in `description`: County Championship, Sheffield Shield, Plunket Shield, Ranji Trophy, Quaid-e-Azam Trophy, CSA 4-Day / 3-Day Series, Sri Lanka's Major League (4-day) Tournament, West Indies Championship (CWI 4-day);
  - a team name that is one of the eight nations, or its A / Lions side ("England Lions", "Sri Lanka A").

  These rules must be checked against real ESPN data for the West Indies Championship and County Championship, whose seasons aren't in the current lists. The debug endpoint shows the kept/dropped decision per event so this can be confirmed when they start.
- `Match.label` ("2nd Test", "Only Test", "1st ODI") comes from `description` via the existing `matchLabel`. The series name is the text between the first comma and " at ".

### Match identity and links

- A match is ESPN's event. Its page link must carry both the event id and the league id, because the summary needs both. The URL shape is the builder's call.
- Old CricketData links stop working and show the normal not-found page.

### Live page

- One current scorepanel request, cached 30 s, filtered as above. Games with state `in` are shown, plus `post` games that finished within the last few hours if the builder finds that useful (today: finished games go to Results).
- Built on every open (dynamic). No old page is served first. The loading skeleton shows while it builds.
- Card content, same look as today:
  - scores straight from the event (normalise "(83.1 ov)" to "(83.1)")
  - ground from venue
  - day from `session`
  - STUMPS / TEA / LUNCH / INNINGS BREAK from `type.description`
  - situation line from `summary`
- Top 3 in the order given under Goals. "Show all" lists the rest in the same order.
- If the list can't be fetched, show the last good copy with "As of …" on each card (the existing `staleSince`), or the error note if there's none.
- The page keeps refreshing every 2 minutes and on returning to the app (existing `LiveRefresher`).

### Match page

- Built on every open. Uses the ESPN summary (cached 30 s while live, 24 h when finished): header scores, toss, ground, every innings with batting, bowling and fall of wickets, close-of-play notes, and a link to ESPN.
- Upcoming match: teams, start time, ground, and "Scorecard will appear once the match starts."

### Fixtures and Results

- **Fixtures:** the next 4 months. Today plus 120 date lists, de-duplicated, state `pre`, grouped by day as now.
- **Results:** the last 14 days. One date list per day (multi-day games ending in the window come along), state `post`, newest first. Every innings comes from the event score.
- Date lists are cached: today ~5 min, future dates ~6 h, past dates ~24 h. Fetch a limited number at once (around 10).
- These pages may stay pre-built (ISR) with a short revalidate, since a few minutes' delay is fine there.

### Removed

- `lib/cricket.ts`'s CricketData code: `CRICKET_API_KEY`, credit budgets, the blocked-key circuit breaker, the series lists, the usage meter, and demo/mock mode tied to the key.
- `/teams` and its nav item. Favourites become a fixed list.
- CricketData-specific debug endpoints. `/api/debug` instead shows each ESPN event considered and kept or dropped with the reason, plus the existing `?news=1`.
- `lib/espn.ts` matching code (`findEspnEvent`, remembered events, `liveOverlay`) is no longer needed once the match *is* the ESPN event.
- The owner may delete `CRICKET_API_KEY` from Vercel afterwards.

### Local development and tests

- `ESPN_API_BASE` keeps pointing tests and local runs at a fake server.
- Unit tests cover the filtering rules with real event shapes, score/status mapping, de-duplication and sorting.

## Calls made after the builder check (owner can correct)

- **Fresh data and the fallback copy (my call).** On Live and match pages, ESPN is fetched **directly** on each open (identical requests at the same moment are shared, 5 s timeout). It is not read from a time-limited cache, because a cache hands out its old copy on the first open after a gap, which is the bug being fixed.
  - Each successful fetch is also saved as the "last good copy" in a long-lived cache entry, together with when it was fetched.
  - If the direct fetch fails, that copy is shown with "As of <time>" on each card.
  - If no copy exists, the error note is shown.
- **News "mine" filter (my call).** It stays and means Sri Lanka and New Zealand news, from the fixed priority list.
- **`/api/matches` and `/api/match/[id]` (my call).** Removed. Nothing in the app uses them, and their ids change anyway. `/api/news` stays.
- **Abandoned or no-result games (my call).** ESPN only has pre/in/post states, and an abandoned game is `post` with a status like "Match abandoned". Results shows it with that status text.

## Left to the builder

- URL shape for match pages.
- Exact cache times within the ranges above, and how many date lists to fetch at once.
- Whether recently finished games linger briefly on Live.
- Which files to delete versus rewrite, and the debug endpoint's shape.
- Whether Fixtures/Results stay ISR or go dynamic, as long as they're fast and at most a few minutes behind.
