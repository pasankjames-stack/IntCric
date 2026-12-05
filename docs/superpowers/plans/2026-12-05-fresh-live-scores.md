# Fresh Live Scores Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every card on the Live page shows the latest score (every innings, ground, day, break badge, situation), at no extra CricketData cost; a card that cannot be refreshed says how old its score is instead of pretending to be live.

**Architecture:** After `getMatches()` builds its list, a new server step `freshenLive()` (lib/espnLive.ts) takes each *live candidate* (CricketData says live, or says upcoming but its start time has passed), finds its ESPN event with the existing exact matcher (`findEspnEvent` + remembered event id), and overlays ESPN's state, status, venue and all-innings team scores from the cached scorepanel (120 s) and a cached, header-only parse of the match summary (60 s). Pure pieces (scorepanel extras, header mapping, overlay, staleness) live in tested modules. Candidates ESPN cannot match keep CricketData data; if that data comes only from the 8-hour `cricScore` list it is flagged `staleSince` and the card shows "Score as of 14:05" instead of a LIVE/STUMPS badge.

**Tech Stack:** Next.js 16 App Router (ISR, `unstable_cache`), TypeScript, Tailwind, Vitest.

**Spec:** none. The "Approach" section below is the spec.

## Approach (the spec)

1. **Source of truth for live cards: ESPN when exactly matched.** State: ESPN `in` → `live`, `post` → `result`, `pre` → leave ours (never promotes). Scores: summary header linescores (every innings, "405 & 88/2 (24.3)"); if the summary is unavailable, the scorepanel competitor `score` is used only when our card has no score newer than it would replace (see Task 3). Venue: scorepanel `competitions[0].venue.fullName`. Status text is built so existing helpers keep working: `"Day 2: Stumps - West Aust trail by 177 runs"` → top line "Ground · Day 2", badge STUMPS, bottom "Stumps · West Aust trail by 177 runs".
2. **Fallback when ESPN can't match** (no event, two events fit, ESPN down): the match keeps CricketData data. If it is in `currentMatches` (≤120 s old) it is shown as today. If its only source is `cricScore` and that response is older than `STALE_AFTER_MS` (10 min), the card gets `staleSince` (ISO time of the cricScore fetch): no LIVE/break badge, bottom line "Score as of 2:05 pm NZT · tap for latest". An upcoming-but-started match that ESPN can't match is *not* promoted to Live (we can't confirm it started).
3. **Cost.** CricketData: **0 new requests**. `FIXTURES_CACHE` stays 8 h (3 requests/day): state no longer depends on it for matched matches. Today's usage for 25 checks/day + 1 h of continuous viewing: cricScore 3 + currentMatches ≤ ~55 (25 checks + 30 refreshes during the hour) + match_info on match pages ~10 + schedule/type lookups ≤ ~5 ≈ **~73/day worst case, unchanged by this plan**. Optional Task 6 raises `CURRENT_CACHE` to 300 s, cutting the viewing hour to 12 → **~55/day**. ESPN (no quota): 1 scorepanel per 120 s + 1 summary per live matched match per 60 s, only while someone is viewing.
4. **Freshness ceiling:** ESPN header cache 60 s + ISR `revalidate = 60` + `LiveRefresher` 120 s (and refresh on tab focus) → a visible score is at most ~2–4 min old, the same as the match page.
5. **Accuracy:** only `findEspnEvent` (format, exact teams, ±24 h, match number) chooses an event; ESPN team scores are assigned to our teams by `sameTeamName`, and if either of our two teams has no exact ESPN counterpart, no ESPN score is used at all.

## Global Constraints

- No new CricketData requests. `FIXTURES_CACHE` stays `8 * 60 * 60`.
- Every ESPN fetch during render goes through `unstable_cache`; a thrown error is never cached; ESPN failure returns the match unchanged (then staleness rules apply).
- Never show another match's score: event choice only via `findEspnEvent` / a remembered event re-checked with `startsWithinADay`; team assignment only via `sameTeamName`.
- Live page look unchanged: `MatchCard` compact layout, `TopLiveMatches`, "Ground · Day N" top line, `LiveDot` break labels, `situationLine`.
- `CRICKET_FULL_SCORECARD=true` disables the ESPN overlay (same rule as `getEspnScorecard`).
- Pure logic is unit-tested first (Vitest). `npx vitest run` stays green (30 existing tests).

## Review Focus

1. **Same teams, back-to-back games** (Shield round, or a Test series where the previous Test is still in the scorepanel): overlay must pick nothing rather than the earlier game. Pinned by Task 3 `overlay refuses an event whose teams don't map exactly` and Task 4 `freshenLive leaves a match unchanged when two events fit`.
2. **ESPN team names differ from ours** ("West Aust" summary vs "Western Australia"; "Windies"): no partial assignment, no swapped scores. Pinned by Task 2 `header teams keep ESPN display names` + Task 3 `assigns scores by team name, not position`.
3. **Match finished between cricScore fetches**: ESPN `post` must turn the card into a result so it leaves Live. Pinned by Task 3 `post → result with ESPN summary as status`.
4. **Stale fallback shown as live**: an unmatched match whose only source is an 8 h-old cricScore must not show LIVE/STUMPS. Pinned by Task 3 `markStale flags cricScore-only live matches older than 10 min` and Task 5 render check.
5. **ESPN summary before the first ball / with no linescores**: overlay must still apply state/venue from the scorepanel and keep our scores, not blank them. Pinned by Task 3 `keeps our scores when header has none`.

---

### Task 1: Scorepanel extras (venue, status text, summary, session, score)

**Files:**
- Modify: `lib/espnMatch.ts` (`EspnEvent`, `parseScorepanel`)
- Test: `lib/espnMatch.test.ts`

**Interfaces:**
- Produces: `EspnEvent` gains optional `venue?: string` (`competitions[0].venue.fullName`), `statusText?: string` (`status.type.description`), `summary?: string` (`status.summary`), `session?: string` (`status.session`), `scores?: [string, string]` (competitor `score`, same order as `teams`). Empty strings are omitted, not stored.

- [ ] **Step 1: Write the failing test** `parseScorepanel reads venue, status and scores`: extend the existing sample event with `venue: { fullName: "Sydney Cricket Ground" }`, `status: { type: { state: "in", description: "Stumps" }, summary: "West Aust trail by 177 runs", session: "Day 2" }`, competitor `score: "405"` / `"228/4 (69.3 ov)"`, and assert
  `expect(parseScorepanel(sample)[0]).toMatchObject({ venue: "Sydney Cricket Ground", statusText: "Stumps", summary: "West Aust trail by 177 runs", session: "Day 2", scores: ["405", "228/4 (69.3 ov)"] })`.
  Also assert an event without these fields has `venue`, `statusText`, `summary`, `session`, `scores` all `undefined` (existing `toEqual` test must still pass unchanged).
- [ ] **Step 2: Run** `npx vitest run lib/espnMatch.test.ts` → FAIL (properties missing).
- [ ] **Step 3: Implement** in `parseScorepanel`; `scores` only set when at least one competitor has a score.
- [ ] **Step 4: Run** `npx vitest run` → all pass.
- [ ] **Step 5: Commit** `git add lib/espnMatch.ts lib/espnMatch.test.ts && git commit -m "feat: read venue, status and scores from ESPN scorepanel"`

### Task 2: Header-only summary mapping

**Files:**
- Modify: `lib/espnScorecard.ts` (export a new function; reuse `inningsTotals`, `runsText`)
- Test: `lib/espnScorecard.test.ts` (uses `lib/__fixtures__/espn-summary-nsw-wa.json`)

**Interfaces:**
- Produces:
  ```ts
  export type EspnHeader = {
    state: "pre" | "in" | "post";
    statusText?: string;   // header.competitions[0].status.type.description, "Stumps"
    summary?: string;      // status.summary, "West Aust trail by 177 runs"
    session?: string;      // status.session, "Day 2"
    teams: TeamScore[];    // every innings, as in mapSummary ("405", "228/4 (69.3)")
  };
  export function mapSummaryHeader(json: unknown): EspnHeader | undefined;
  ```
  Needs no rosters or batting rows. `undefined` only when the header has no valid `state` or not exactly two competitors with names. A competitor with no batted innings gets `{ name }` (no score). Team names come from `header.competitions[0].competitors[].team.displayName`.

- [ ] **Step 1: Write the failing tests**
  - `mapSummaryHeader reads the NSW v WA header`: `toEqual({ state: "in", statusText: "Stumps", summary: "West Aust trail by 177 runs", session: "Day 2", teams: [{ name: "New South Wales", score: "405 (96.4)" }, { name: "Western Australia", score: "228/4 (69.3)" }] })`.
  - `mapSummaryHeader works without rosters`: fixture with `rosters` deleted → same `teams`.
  - `header teams keep ESPN display names`: a header whose second competitor is "West Aust" returns `teams[1].name === "West Aust"` (no cleaning here; matching is Task 3's job).
  - `mapSummaryHeader rejects junk`: `null`, `{ header: {} }`, one competitor → `undefined`.
- [ ] **Step 2: Run** `npx vitest run lib/espnScorecard.test.ts` → FAIL (not exported).
- [ ] **Step 3: Implement** `mapSummaryHeader`; build team scores with the same join rule as `mapSummary` (extract that join into a shared private helper `teamScores(names: string[], totals: InningsTotal[]): TeamScore[]` and use it in both, so they always agree).
- [ ] **Step 4: Run** `npx vitest run` → all pass (existing `mapSummary` tests unchanged).
- [ ] **Step 5: Commit** `feat: map ESPN summary header (state, status, every innings)`

### Task 3: Pure overlay and staleness

**Files:**
- Create: `lib/liveOverlay.ts` (pure, browser-safe, no `server-only`)
- Create: `lib/liveOverlay.test.ts`
- Modify: `lib/types.ts` (`Match.staleSince?: string` — ISO time the shown score was fetched; set only when it is too old to call live)

**Interfaces:**
- Consumes: `EspnEvent` (Task 1), `EspnHeader` (Task 2), `sameTeamName`, `startsWithinADay` from `lib/espnMatch.ts`.
- Produces:
  ```ts
  export const STALE_AFTER_MS = 10 * 60 * 1000;
  export const MAX_MATCH_DAYS: Record<Format, number> = { Test: 6, "First-class": 5, ODI: 1 };
  export function isLiveCandidate(match: Match, now: number): boolean;
  export function espnStatus(e: { state: "pre" | "in" | "post"; statusText?: string; summary?: string; session?: string }): string;
  export function overlayEspn(match: Match, ev: EspnEvent | undefined, header: EspnHeader | undefined): Match;
  export function markStale(match: Match, fetchedAt: number, fresh: boolean, now: number): Match;
  ```
  - `isLiveCandidate`: `state === "live"`, or `state === "upcoming"` with `start <= now` and `now - start <= MAX_MATCH_DAYS[format] days`.
  - `espnStatus`: `in` → `"<session>: <statusText> - <summary>"`, dropping empty parts and dropping `statusText` when it is "Live" or "In Progress" (case-insensitive); `post` → `summary || statusText`; `pre` → `statusText`.
  - `overlayEspn`: uses `header` first, `ev` for whatever header lacks (state, status parts, venue only from `ev`). Returns `match` unchanged when both are undefined. State: `in` → live, `post` → result, `pre` → keep `match.state`. Scores: ESPN team i is assigned to our team j only by `sameTeamName`; if both our teams don't each get exactly one ESPN team, scores are left as ours. Header scores set `allInnings: true`; a scorepanel-only score (`ev.scores`) is used only when our team has no score. `situation` is cleared when ESPN supplies a summary (status already says it). Never sets `staleSince`.
  - `markStale`: returns the match with `staleSince = new Date(fetchedAt).toISOString()` only when `state === "live"`, `!fresh`, and `now - fetchedAt > STALE_AFTER_MS`; otherwise unchanged.

- [ ] **Step 1: Write the failing tests** (fixtures: the `match()`/`ev()` helpers style from `espnMatch.test.ts`; `now = Date.parse("2026-12-05T02:00:00Z")`)
  - `isLiveCandidate`: live → true; upcoming starting 1 h ago First-class → true; upcoming starting in 1 h → false; upcoming First-class started 6 days ago → false; ODI started 30 h ago → false; result → false.
  - `espnStatus`: `{state:"in",session:"Day 2",statusText:"Stumps",summary:"West Aust trail by 177 runs"}` → `"Day 2: Stumps - West Aust trail by 177 runs"`; `{state:"in",session:"Day 3",statusText:"Live",summary:"NSW lead by 40 runs"}` → `"Day 3: NSW lead by 40 runs"`; `{state:"post",summary:"NSW won by 5 wkts"}` → `"NSW won by 5 wkts"`.
  - `overlayEspn` NSW v WA (our teams "New South Wales", "Western Australia", cricScore scores `"405"` / `"150/2"`, state live, no venue) with Task 2 header + ev venue "Sydney Cricket Ground" → `state "live"`, `venue "Sydney Cricket Ground"`, `teams[1].score "228/4 (69.3)"`, `allInnings true`, `status "Day 2: Stumps - West Aust trail by 177 runs"`; and through existing helpers: `breakLabel(m.status) === "Stumps"`, `dayNumber(m) === 2`, `situationLine(m) === "Stumps · West Aust trail by 177 runs"`.
  - `assigns scores by team name, not position`: header teams in reverse order → our `teams[0]` still gets NSW's score.
  - `overlay refuses an event whose teams don't map exactly`: header teams "New South Wales" / "Western Australia A" → our scores unchanged (state/status still applied, since the event itself was chosen by `findEspnEvent`).
  - `keeps our scores when header has none`: header teams without scores → `teams` deep-equal ours, `allInnings` unchanged.
  - `post → result with ESPN summary as status`: header state post, summary "New South Wales won by 5 wickets" → `state "result"`, that status.
  - `pre never promotes`: our upcoming + header state pre → still upcoming.
  - `markStale flags cricScore-only live matches older than 10 min`: fetchedAt = now − 11 min, fresh false → `staleSince` equals that ISO; now − 9 min → no `staleSince`; fresh true → none; state result → none.
- [ ] **Step 2: Run** `npx vitest run lib/liveOverlay.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** the four functions and `Match.staleSince`.
- [ ] **Step 4: Run** `npx vitest run` → all pass.
- [ ] **Step 5: Commit** `feat: pure ESPN overlay and staleness rules for live cards`

### Task 4: Server step `freshenLive` wired into `getMatches`

**Files:**
- Create: `lib/espnLive.ts` (`server-only`)
- Modify: `lib/espn.ts` (export `cachedPanel` as `getEspnPanel(): Promise<EspnEvent[]>`, export `rememberedEvent` as `rememberEspnEvent`, add header cache)
- Modify: `lib/cricket.ts` (`cachedScores` and `cachedCurrentWithInfo` also return `fetchedAt`; call `freshenLive` at the end of `getMatches` before the `withSchedule` block)
- Test: `lib/liveOverlay.test.ts` (pure helper below)

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  ```ts
  // lib/espn.ts
  export async function getEspnHeader(leagueId: string, eventId: string): Promise<EspnHeader | undefined>; // unstable_cache ["espn-header-live"], revalidate 60; throws inside the cache on bad data so it isn't saved; outer catch → undefined
  // lib/liveOverlay.ts (pure, tested)
  export function pickEvent(match: Match, saved: { id: string; date: string } | undefined, panel: EspnEvent[]): EspnEvent | "saved-only" | undefined;
  // lib/espnLive.ts
  export type Freshness = { cricScoreAt: number; currentIds: Set<string> };
  export async function freshenLive(matches: Match[], freshness: Freshness, now?: number): Promise<Match[]>;
  export async function freshenLiveDebug(matches: Match[], freshness: Freshness): Promise<LiveDebugRow[]>;
  export type LiveDebugRow = { id: string; teams: string[]; before: { state: MatchState; scores: (string | undefined)[] }; after: { state: MatchState; scores: (string | undefined)[]; venue?: string; status: string; staleSince?: string }; source: "espn" | "currentMatches" | "cricScore (stale)" | "cricScore"; espnEventId: string | null; why?: string };
  ```
  - `pickEvent`: saved event (re-checked with `startsWithinADay`) found in `panel` by id → that event; saved but not in panel → `"saved-only"` (header still loadable); else `findEspnEvent(match, panel)`.
  - `freshenLive`: returns `matches` untouched when `CRICKET_FULL_SCORECARD=true`. For each `isLiveCandidate` match (in parallel): pick event; if a new one was found, `rememberEspnEvent(match.id, …)`; load header; `overlayEspn`; then `markStale(m, freshness.cricScoreAt, matchedEspn || freshness.currentIds.has(m.id), now)`. Any thrown error for one match → that match unchanged, then `markStale`. Non-candidates pass through untouched. Never throws (scorepanel failure → treat panel as `[]`).
  - In `getMatches`: cache key names change to `["cricScore-v2"]` and `["currentMatches-info-v2"]` because the cached shape gains `fetchedAt: number` (set inside the cached function, so it is the real fetch time). `getApiUsage`/`cachedCurrent` adapt. Demo mode skips `freshenLive`.

- [ ] **Step 1: Write the failing tests** for `pickEvent`: saved id present in panel → returns that event; saved id older than a day vs match start → ignored, falls back to `findEspnEvent`; saved id not in panel → `"saved-only"`; `leaves a match unchanged when two events fit` → `pickEvent(match, undefined, [evA, evB])` (same teams, both within a day) is `undefined`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `pickEvent`, `getEspnHeader`, `freshenLive`, the `fetchedAt` changes and the `getMatches` call.
- [ ] **Step 4: Run** `npx vitest run` → all pass; `npx tsc --noEmit` → no errors; `npx next build` → builds (no network needed at build: no pages are pre-rendered with data that requires it; if build fetches fail, they must be caught and fall back).
- [ ] **Step 5: Commit** `feat: refresh live cards from ESPN (no extra CricketData requests)`

### Task 5: Card for stale fallback + debug endpoint

**Files:**
- Modify: `components/MatchCard.tsx`
- Modify: `app/api/debug/route.ts` (`?live=1`)
- Modify: `app/page.tsx` subtitle copy only if needed (keep "Updates every 2 minutes")

**Interfaces:**
- Consumes: `Match.staleSince` (Task 3), `freshenLiveDebug` (Task 4).
- Produces: `/api/debug?live=1` → `{ cricScoreAgeMinutes, rows: LiveDebugRow[] }`, `Cache-Control: no-store`, built from the cached `getMatches` data (costs no new CricketData requests beyond what an expired cache would anyway).

- [ ] **Step 1: Implement MatchCard change:** when `match.staleSince` is set, don't render `LiveDot`; render instead, in the badge slot, grey uppercase text `As of ${formatTime(match.staleSince)}` (same classes as LiveDot's break label, no dot); the compact bottom line becomes `Score as of ${formatTime(staleSince)} NZT · tap for latest`. No other layout change.
- [ ] **Step 2: Implement** `?live=1` in the debug route (before the `espn` branches).
- [ ] **Step 3: Verify** `npx vitest run` passes, `npx tsc --noEmit` clean. Locally with no API key (demo mode) the Live page renders unchanged (`npm run dev`, open `/`).
- [ ] **Step 4: Commit** `feat: say when a live score couldn't be refreshed; /api/debug?live=1`

### Task 6 (optional, owner decides): halve live CricketData use

**Files:** Modify `lib/cricket.ts` (`CURRENT_CACHE = 300`) and its comment.

Live card scores now come from ESPN, so `currentMatches` only feeds unmatched matches and the usage meter. 300 s cuts an hour of viewing from ~30 to ~12 requests (~73 → ~55/day worst case). Trade-off: an ESPN-unmatched match backed by currentMatches can be up to 5 min old (still under `STALE_AFTER_MS`, so not flagged). Commit `chore: currentMatches every 5 minutes now ESPN drives live cards`.

---

## Owner verification on the live app

1. Deploy; open `/api/debug?live=1`. For each Shield/CSA/Sri Lanka first-class game: `source: "espn"`, `espnEventId` set, `after.scores` show every innings (e.g. "405 (96.4)" / "228/4 (69.3)"), `after.venue` set, `after.status` like "Day 2: Stumps - …". Any `source: "cricScore (stale)"` row has a `why` (no event / two events fit / ESPN unreachable).
2. Open `/`: those cards show "Sydney Cricket Ground · Day 2", STUMPS badge during stumps, the ESPN situation line, and the same scores as tapping into the match page.
3. Compare one card against espncricinfo.com: score within ~3 min.
4. `/api/debug` `usage.used` at day's end should be no higher than before (≤ ~75; ~55 with Task 6).

## Notes for the implementer

- Header and match page use separate summary caches (`espn-header-live` 60 s vs `espn-scorecard-live` 120 s): two ESPN calls per live match while someone views both; free, and avoids changing the match page's cache shape. If ESPN's scorepanel competitors turn out to carry every innings in `linescores`, the summary call could be dropped later; not needed now.
- `shouldLookUp` (match page) is unchanged: once `freshenLive` promotes a started match to `live` inside `getMatches`, the match page sees `live` too and its ESPN scorecard lookup runs.

---

## Amendments after plan review (approved by owner 2026-12-05) — these override the tasks above

A1. **Busy weeks (review #1).** Event search for a live candidate: remembered event → current scorepanel → scorepanel for the match's dates (`espnDatesFor`, the existing 6 h date cache). An event found only in a date panel (or remembered but not in the current panel) is used for its id only: its state/score are old, so only the summary header may change the card. Debug rows give `why` ("not in panel", "two events fit", "header teams differ", "ESPN unreachable").

A2. **Match page uses ESPN first (review #2).** `app/match/[id]/page.tsx` looks up the ESPN scorecard from the (cached) match list first and only calls `getScorecard` (which can cost a CricketData `match_info`) when ESPN has nothing. Promoting a started match to live therefore never adds CricketData requests, and today's match-page spend drops.

A3. **Staleness by the age of the score actually shown (review #3).** `markStale(match, scoreAt, now)`: `scoreAt` is the fetch time of the source whose scores the card shows — the ESPN header (or panel) if ESPN was applied, else currentMatches if the match is in it, else cricScore. All three caches record `fetchedAt` inside the cached function. When the header is missing, a scorepanel score replaces ours unless ours comes from currentMatches; " ov)" is normalised to ")".

A4. **Header teams must match (review #4).** If a header's two teams don't each map to one of ours by `sameTeamName`, nothing from that event is applied and it is not remembered.

A5. **Header paths (review #5).** `mapSummaryHeader` reads `header.competitions[0]` or, failing that, `header` itself (status and competitors), like `inningsTotals`.

A6. **`freshenLive` takes injected dependencies (review #6)** (`panel`, `datePanel`, `header`, `remember`) and lives in pure `lib/liveOverlay.ts`; `lib/espnLive.ts` only wires the real ESPN functions. Tests: header throws → unchanged + stale; panel down; two events fit; started-upcoming with ESPN `pre` stays upcoming.

A7. Remember an event only once ESPN's state isn't `pre` (review #7).
A8. When ESPN says `post`, the all-innings teams are saved with `rememberedTeams` so Results keep every innings (review #8). `freshenLive` runs before the rememberedTeams block in `getMatches` (review #12).
A9. Freshness ceiling is ~5 min worst case, ~2–4 typical (review #9).
A10. `espnStatus` only prefixes the session when it is "Day N" (ODIs: "1st innings" is dropped) (review #10).
A11. `getDebugInfo` adapts to the new cache shapes (review #11).
A12. `TopLiveMatches` ranks stale cards after fresh ones (review #13).
A13. Task 6 (CURRENT_CACHE 300 s) is **not** done: the owner didn't ask for it; A2 saves more.
