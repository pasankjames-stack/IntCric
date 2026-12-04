# In-app Full Scorecard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the full batting and bowling scorecard on match pages, using ESPN's public match data. Only show it when we're sure it's the same match.

**Architecture:** A new `lib/espn.ts` is the ESPN data layer. It contains:
- pure matching (our `Match` to an ESPN scorepanel event)
- a pure mapper (ESPN summary JSON to our `Innings[]` plus header extras)
- cached fetching (`unstable_cache` + sharing of in-flight requests)
- a 3-week remembered event id per match

`app/match/[id]/page.tsx` calls `getEspnScorecard(match)`. When it returns a scorecard, the page renders it with the existing `InningsCard` components. When it doesn't, the page keeps today's view.

**Tech Stack:** Next.js 16 App Router (ISR pages), TypeScript, Tailwind, Vitest (new dev dependency, for the pure functions only).

**Spec:** `docs/superpowers/specs/2026-12-04-in-app-scorecard-design.md`

## Global Constraints

- **No CricketData requests** may be added by this feature.
- **Never show another match's scorecard.** Ambiguous or missing data means no scorecard (today's view).
- **Team matching is exact after normalising** (case, punctuation, aliases). "India" ≠ "India A", "India Women" or "India Under-19s"; "Australia" ≠ "Western Australia".
- **Format rule:**
  - First-class → class `generalClassCard` "First-class"
  - ODI → "ODI"
  - Test → "Test", or `internationalClassId` "1" (to be confirmed in Task 6)
  - Every other class never matches
- **Dates:** ESPN `date` must be within 24 h of our `startTime`.
- **Match number:** when our `Match.label` is set ("2nd Test"), ESPN's `description` must contain it, case-insensitive.
- **Caching:**
  - scorepanel: 2 min
  - summary while in play: 2 min
  - summary once finished: 24 h
  - remembered event id: 21 days, saved only once our match state isn't `"upcoming"`
  - failures are never cached
  - fetch timeout 5 s
- **ISR rule:** every network call made during a page render goes through `unstable_cache`. An unsaved `fetch` errors at runtime ("static to dynamic").
- **Priority:** if `CRICKET_FULL_SCORECARD=true` (paid CricketData), the CricketData scorecard wins and ESPN isn't used.
- **UI copy:**
  - footer: "Source: ESPN"
  - link: "More on ESPN ↗", using the event's `links[0]` (the ESPN game page)

## Review Focus

1. **Two matches between the same teams in the panel** (a finished 1st ODI and a live 2nd ODI): must pick the one whose label and date match, never the first in the list. Test: `findEspnEvent picks 2nd ODI over 1st ODI by label`.
2. **A domestic first-class game with a national-sounding team** (Shield's "Western Australia" v "South Australia" while our match is Australia v South Africa): no match. Test: `findEspnEvent rejects partial team names`.
3. **ESPN summary missing `rosters` or with an empty batting innings** (a match not yet started, or ESPN returning partial data): the mapper returns `undefined`/no innings without throwing, and the page shows today's view. Test: `mapSummary returns undefined for a summary with no rosters`.
4. **ESPN unreachable or slow** (timeout, 403, invalid JSON): the match page still renders today's view, and nothing is cached. Check: local end-to-end in Task 5, with the fake ESPN server stopped.
5. **Upcoming match page opened before the game** (the previous match between the same teams is still in the panel): nothing is remembered, and no scorecard is shown. Test: `getEspnScorecard does not look up upcoming matches` (via the `shouldLookUp(match)` helper).

---

### Task 1: Capture real ESPN data as a test fixture

The mapper must be written against real data. The build sandbox can't reach ESPN, so the owner opens a debug URL on Vercel and pastes the result.

**Files:**
- Modify: `lib/cricinfoProbe.ts` (add `probeEspnFixture`)
- Modify: `app/api/debug/route.ts` (route `?espn=fixture`)
- Create, after the owner pastes the output: `lib/__fixtures__/espn-summary-nsw-wa.json`

**Interfaces:**
- Produces: `probeEspnFixture(): Promise<object>`. Picks the same event as `probeEspnScorecards` and returns `{ event, header, notes, matchcards, rosters }`, where:
  - `rosters` is cut down to **every player** of both teams
  - each player has `athlete.displayName`, `athlete.battingName` and the **full** `linescores` (all innings; batting and bowling)
  - `media`, `headshot` and `links` are dropped to keep the size small

- [ ] **Step 1:** Implement `probeEspnFixture` and the `?espn=fixture` route, using the same `fetch` style as `probeEspnScorecards`.
- [ ] **Step 2:** Run `npx tsc --noEmit && npm run build`. Expected: no errors.
- [ ] **Step 3:** Commit, push, and open a PR. Ask the owner to merge it, open `/api/debug?espn=fixture`, and paste the JSON.
- [ ] **Step 4:** Save the pasted JSON to `lib/__fixtures__/espn-summary-nsw-wa.json`. Record what it shows in this plan (under "Observed ESPN shapes", below):
  - where batting runs, balls, 4s, 6s and dismissal live per innings
  - where bowling overs, maidens, runs and wickets live
  - how innings are numbered
  - where the toss and close-of-play text are
- [ ] **Step 5:** Commit the fixture and notes.

---

### Task 2: Test setup and event matching

**Files:**
- Modify: `package.json` (devDependency `vitest`; script `"test": "vitest run"`)
- Create: `lib/espn.ts`
- Test: `lib/espn.test.ts`

**Interfaces:**
- Consumes: `Match`, `Format` from `lib/types.ts`, and `findTestNation` from `lib/teams.ts` for aliases.
- Produces:
  - `type EspnEvent = { id: string; leagueId: string; description: string; date: string; classCard: string; internationalClassId: string; teams: [string, string]; state: "pre" | "in" | "post"; link?: string }`
  - `parseScorepanel(json: unknown): EspnEvent[]`
  - `sameTeamName(a: string, b: string): boolean`
  - `formatMatches(format: Format, ev: Pick<EspnEvent, "classCard" | "internationalClassId">): boolean`
  - `findEspnEvent(match: Match, events: EspnEvent[]): EspnEvent | undefined`
  - `shouldLookUp(match: Match): boolean`. True only when `match.state !== "upcoming"`.

- [ ] **Step 1: Write the failing tests in `lib/espn.test.ts`**

  Use a small `ev()` factory for `EspnEvent` and the existing `Match` shape.

  ```ts
  test("sameTeamName is exact after normalising", () => {
    expect(sameTeamName("New Zealand", "new zealand")).toBe(true);
    expect(sameTeamName("India", "India A")).toBe(false);
    expect(sameTeamName("India", "India Women")).toBe(false);
    expect(sameTeamName("Australia", "Western Australia")).toBe(false);
    expect(sameTeamName("West Indies", "Windies")).toBe(true);
  });
  test("formatMatches", () => {
    expect(formatMatches("First-class", { classCard: "First-class", internationalClassId: "0" })).toBe(true);
    expect(formatMatches("ODI", { classCard: "List A", internationalClassId: "0" })).toBe(false);
    expect(formatMatches("ODI", { classCard: "T20I", internationalClassId: "3" })).toBe(false);
    expect(formatMatches("Test", { classCard: "Test", internationalClassId: "1" })).toBe(true);
    expect(formatMatches("Test", { classCard: "First-class", internationalClassId: "0" })).toBe(false);
  });
  test("findEspnEvent picks 2nd ODI over 1st ODI by label", ...);   // two SA v BAN ODIs; match.label "2nd ODI" → id of 2nd
  test("findEspnEvent rejects partial team names", ...);            // our AUS v SA Test vs Shield "Western Australia v South Australia" → undefined
  test("findEspnEvent rejects events more than 24h from startTime", ...);
  test("findEspnEvent returns undefined when two events tie", ...);
  test("parseScorepanel reads the debug sample", ...);             // inline 1-event sample copied from the 2026-12-04 /api/debug?espn=1 output
  test("shouldLookUp is false for upcoming matches", ...);
  ```

- [ ] **Step 2:** Run `npm i -D vitest && npx vitest run lib/espn.test.ts`. Expected: FAIL (the functions are missing).
- [ ] **Step 3:** Implement the functions in `lib/espn.ts`. Don't add `import "server-only"` to this file's pure part (it's needed for Vitest), or split the pure helpers into `lib/espnMatch.ts` if `server-only` must stay on the fetching file.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all pass. Then run `npx tsc --noEmit`.
- [ ] **Step 5:** Commit: `feat: ESPN event matching with exact teams, format, date and match number`

---

### Task 3: Map an ESPN summary to our scorecard

**Files:**
- Modify: `lib/espn.ts` (or `lib/espnMatch.ts` if split in Task 2)
- Test: `lib/espn.test.ts` (uses the fixture from Task 1)

**Interfaces:**
- Consumes: `Innings`, `BattingRow`, `BowlingRow`, `TeamScore` from `lib/types.ts`.
- Produces:
  - `type EspnScorecard = { innings: Innings[]; teams: TeamScore[]; toss?: string; closeOfPlay?: string; link?: string }`
  - `mapSummary(json: unknown, link?: string): EspnScorecard | undefined`

- [ ] **Step 1: Write the failing tests**

  Values are taken from the fixture as recorded in Task 1.

  ```ts
  test("mapSummary builds both first innings", () => {
    const sc = mapSummary(fixture)!;
    expect(sc.innings.map((i) => i.title)).toEqual(["New South Wales 1st innings", "Western Australia 1st innings"]);
    const wa = sc.innings[1];
    expect(wa.batting[0]).toMatchObject({ name: /Bancroft/, runs: 100, balls: 187, fours: 13, sixes: 0 });
    expect(wa.batting[0].dismissal).toMatch(/^c .+ b .+/);     // full text, e.g. "c Inglis b Hardie"
    expect(wa.batting.some((b) => /not out/.test(b.dismissal))).toBe(true);
    expect(wa.batting.every((b) => b.balls > 0 || /not out/.test(b.dismissal))).toBe(true); // no "did not bat" rows
    expect(wa.extras).toContain("18");
    expect(wa.bowling.length).toBeGreaterThan(0);
    expect(wa.bowling[0]).toEqual(expect.objectContaining({ overs: expect.any(String), wickets: expect.any(Number) }));
  });
  test("mapSummary reads toss and latest close of play", () => {
    const sc = mapSummary(fixture)!;
    expect(sc.toss).toMatch(/New South Wales.*bat/);
    expect(sc.closeOfPlay).toMatch(/^day \d+ - /i);
  });
  test("mapSummary returns undefined for a summary with no rosters", () => {
    expect(mapSummary({ header: {}, notes: [] })).toBeUndefined();
  });
  ```

- [ ] **Step 2:** Run `npx vitest run`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `mapSummary`. Build each innings from `rosters[].roster[].linescores`, following the shapes recorded in Task 1. Build the dismissal text from `batting.outDetails`:
  - caught → "c F b B"
  - caught and bowled → "c & b B"
  - lbw → "lbw b B"
  - bowled → "b B"
  - stumped → "st F b B"
  - run out → "run out (F)"
  - not out → "not out"

  Fall back to the `matchcards` dismissal word when no details exist. Order innings by innings number. `teams[].score` uses the same "342 & 88/2 (24.3)" format as `formatInnings` in `lib/cricket.ts`.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat: map ESPN summary to innings scorecards`

---

### Task 4: Fetching, caching and the remembered event id

**Files:**
- Modify: `lib/espn.ts` (server-only fetching part)
- Test: `lib/espn.test.ts` (only the pure `shouldLookUp` path; fetching is covered in Task 5)

**Interfaces:**
- Consumes: `findEspnEvent`, `parseScorepanel`, `mapSummary`, `shouldLookUp`.
- Produces: `getEspnScorecard(match: Match): Promise<EspnScorecard | undefined>`.
  - Never throws: it returns `undefined` on any failure.
  - It returns `undefined` when `process.env.CRICKET_FULL_SCORECARD === "true"`.

- [ ] **Step 1:** Implement:
  - a cached scorepanel (`unstable_cache`, 120 s, key `["espn-scorepanel"]`)
  - a cached summary, keyed by `leagueId` and `id`:
    - one cache entry for live matches (120 s)
    - one for finished matches (86400 s), chosen by our `match.state`
  - a write-once remembered `{ id, leagueId, date, link }` per our match id (21 days). Reuse the write-once pattern from `lib/cricinfo.ts` `rememberedId`.
  - a 5 s timeout on every fetch, and sharing of in-flight requests (the same pattern as `shareInFlight` in `lib/cricket.ts`)
  - remembered ids are used even when the event has left the scorepanel; the date is re-checked to be within 24 h of `match.startTime`
- [ ] **Step 2:** Run `npx tsc --noEmit && npx vitest run`. Expected: pass.
- [ ] **Step 3:** Commit: `feat: cached ESPN scorecard lookup`

---

### Task 5: Match page shows the ESPN scorecard

**Files:**
- Modify: `app/match/[id]/page.tsx`
- Create: `components/MatchNotes.tsx` (toss and close-of-play lines)
- Create: `components/EspnSourceNote.tsx` ("Source: ESPN · More on ESPN ↗")
- Local check script, not committed: the scratchpad fake ESPN server, serving the fixture at `/apis/site/v2/sports/cricket/8043/summary` plus a 1-event scorepanel

**Interfaces:**
- Consumes: `getEspnScorecard(match)`, `EspnScorecard`.
- Produces: no new exports.

- [ ] **Step 1:** In the page, when the CricketData scorecard has no batting rows and a `summary` match exists:
  - call `getEspnScorecard(summary)`
  - if it returns a scorecard, render its innings with `InningsCard` (newest open)
  - use its `teams` for the header scores and its `toss` for the header toss
  - render `MatchNotes` with `closeOfPlay`
  - render `EspnSourceNote` with `link`
  - **don't** render `FullScorecardLink`

  Otherwise the page renders exactly what it does today. Add an env override `ESPN_API_BASE` (default `https://site.web.api.espn.com/apis/site/v2`) for local testing, like `CRICKET_API_BASE`.
- [ ] **Step 2:** Run `npx tsc --noEmit && npm run build`. Expected: pass, with `/match/[id]` still ● (ISR).
- [ ] **Step 3:** Local end-to-end (fake CricketData + fake ESPN), checking each case:
  - a matched live match shows batting rows (for example "100" for Bancroft) and "Source: ESPN"
  - an unmatched match shows the "free data plan" box
  - with the fake ESPN server stopped, an unmatched match still shows today's view and the server log has no "static to dynamic" errors
  - a phone screenshot of the matched page at 390×844
- [ ] **Step 4:** Commit: `feat: show ESPN full scorecard on match pages`

---

### Task 6: Verify on Vercel and confirm the Test label

**Files:**
- Modify: `lib/cricinfoProbe.ts` and `app/api/debug/route.ts` (`?espn=match`: for each of our live or recent matches, show the chosen ESPN event or "none", and every candidate with the reason it was rejected)

- [ ] **Step 1:** Implement `?espn=match` using `findEspnEvent`, with a `reject(match, ev): string | undefined` helper exported from `lib/espn.ts` that gives the first failed rule. Add a test for `reject`.
- [ ] **Step 2:** Run `npx vitest run && npm run build`. Commit, push, and open a PR. Ask the owner to merge it, open a live match page and `/api/debug?espn=match`, and paste the result.
- [ ] **Step 3:** When a men's Test appears in ESPN's panel (NZ tour of Australia, 1st Test, from 9 Dec), confirm its `classCard` and `internationalClassId`, and adjust `formatMatches` plus its test if needed.

## Observed ESPN shapes

From `/api/debug?espn=fixture` on 2026-12-04 (NSW v WA, Sheffield Shield, day 2 stumps). Trimmed copy: `lib/__fixtures__/espn-summary-nsw-wa.json`.

**Players**
- `rosters[i].team.displayName` is the team. `rosters[i].roster[j].athlete` has `displayName` ("Cameron Bancroft") and `battingName` ("CT Bancroft").
- `roster[j].linescores[k].period` is the **match** innings number (1 = NSW 1st innings, 2 = WA 1st innings). `linescores[k].linescores[0]` is that player's entry for that innings.
- **Batting entry:**
  - `statistics.categories[0].stats` has `batted` ("1"/"0"), `battingPosition`, `runs`, `ballsFaced`, `fours`, `sixes`, `strikeRate`, `notouts`.
  - `batting.outDetails.shortText` is the full dismissal text: `"c &dagger;Curtis b Elliott"`, `" b Hardie"`, `"lbw b Elliott"`, `"st &dagger;Hicks b Lyon"`, `"not out"` (`&dagger;` = keeper).
  - A did-not-bat player has `batted` "0" and no `batting`.
- **Bowling entry:** it has a `bowling` key. Its stats have `bowled` "1", `overs` ("12.3"), `maidens`, `conceded`, `wickets`, `economyRate`, and order in `bowling.order`.
- A fielding-only entry has `bowled` "0" and no `batting` or `bowling` key.

**Innings totals** (`header.competitors[c].linescores[k]`)
- The row with `isBatting: true` is the batting team's innings for that `period`.
- It has `runs`, `wickets`, `overs`, and `description` ("all out").
- Its `statistics...stats` hold the extras breakdown: `extras`, `byes`, `legbyes`, `wides`, `noballs`, `penalties`.
- `fow[]` holds `wicketNumber`, `runs`, `wicketOver` and `athlete.shortName`.

**Notes**
- `notes[]` with type `"toss"` has text like `"New South Wales , elected to bat first"`.
- Type `"closeofplay"` entries, in day order, have text like `"day 2 - Western Australia 1st innings 228/4 (...)"`.

**Match cards:** `matchcards` only covers the **current** innings (batting + bowling), so we use `rosters` instead.
