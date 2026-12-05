import { describe, expect, test } from "vitest";
import fixture from "./__fixtures__/espn-summary-nsw-wa.json";
import type { Match } from "./types";
import type { EspnEvent } from "./espnMatch";
import { mapSummaryHeader, type EspnHeader } from "./espnScorecard";
import { breakLabel, dayNumber, situationLine } from "./matchText";
import { espnStatus, freshenLiveDetailed, isLiveCandidate, markStale, overlayEspn, type LiveDeps, type SavedEvent } from "./liveOverlay";

const now = Date.parse("2026-12-05T02:00:00Z");
const MIN = 60_000;

const match = (o: Partial<Match> = {}): Match => ({
  id: "shield-30",
  format: "First-class",
  state: "live",
  series: "Sheffield Shield 2026-27",
  startTime: "2026-12-04T00:00:00Z",
  status: "Day 1: Stumps",
  teams: [
    { name: "New South Wales", score: "405" },
    { name: "Western Australia", score: "150/2" },
  ],
  ...o,
});

const ev = (o: Partial<EspnEvent> = {}): EspnEvent => ({
  id: "1500030",
  leagueId: "77",
  description: "Match 30, Sheffield Shield at Sydney, Dec 4 2026",
  date: "2026-12-04T00:00Z",
  classCard: "First-class",
  internationalClassId: "0",
  teams: ["New South Wales", "Western Australia"],
  state: "in",
  venue: "Sydney Cricket Ground",
  ...o,
});

const header = (): EspnHeader => mapSummaryHeader(fixture)!;

describe("isLiveCandidate", () => {
  test("live, or upcoming whose start has passed within the match length", () => {
    expect(isLiveCandidate(match(), now)).toBe(true);
    expect(isLiveCandidate(match({ state: "upcoming", startTime: new Date(now - 60 * MIN).toISOString() }), now)).toBe(true);
    expect(isLiveCandidate(match({ state: "upcoming", startTime: new Date(now + 60 * MIN).toISOString() }), now)).toBe(false);
    expect(isLiveCandidate(match({ state: "upcoming", startTime: new Date(now - 6 * 24 * 60 * MIN).toISOString() }), now)).toBe(false);
    expect(isLiveCandidate(match({ state: "upcoming", format: "ODI", startTime: new Date(now - 30 * 60 * MIN).toISOString() }), now)).toBe(false);
    expect(isLiveCandidate(match({ state: "result" }), now)).toBe(false);
  });
});

describe("espnStatus", () => {
  test("builds a status the card helpers understand", () => {
    expect(espnStatus({ state: "in", session: "Day 2", statusText: "Stumps", summary: "West Aust trail by 177 runs" })).toBe("Day 2: Stumps - West Aust trail by 177 runs");
    expect(espnStatus({ state: "in", session: "Day 3", statusText: "Live", summary: "NSW lead by 40 runs" })).toBe("Day 3: NSW lead by 40 runs");
    expect(espnStatus({ state: "post", statusText: "Result", summary: "NSW won by 5 wkts" })).toBe("NSW won by 5 wkts");
  });

  test("ODIs: a session that isn't a day is left out", () => {
    expect(espnStatus({ state: "in", session: "1st innings", statusText: "Innings break", summary: "India need 280 runs" })).toBe("Innings break - India need 280 runs");
  });
});

describe("overlayEspn", () => {
  test("NSW v WA: every innings, ground, day, stumps, situation", () => {
    const m = overlayEspn(match(), { header: header(), ev: ev(), venue: "Sydney Cricket Ground", oursFromCurrent: false })!;
    expect(m.state).toBe("live");
    expect(m.venue).toBe("Sydney Cricket Ground");
    expect(m.teams.map((t) => t.score)).toEqual(["405 (96.4)", "228/4 (69.3)"]);
    expect(m.allInnings).toBe(true);
    expect(m.status).toBe("Day 2: Stumps - West Aust trail by 177 runs");
    expect(breakLabel(m.status)).toBe("Stumps");
    expect(dayNumber(m)).toBe(2);
    expect(situationLine(m)).toBe("Stumps · West Aust trail by 177 runs");
  });

  test("assigns scores by team name, not position", () => {
    const h = header();
    h.teams.reverse();
    const m = overlayEspn(match(), { header: h, oursFromCurrent: false })!;
    expect(m.teams[0]).toEqual({ name: "New South Wales", score: "405 (96.4)" });
  });

  test("refuses an event whose teams don't map exactly", () => {
    const h = header();
    h.teams[1] = { name: "Western Australia A", score: "1/0 (0.1)" };
    expect(overlayEspn(match(), { header: h, ev: ev(), oursFromCurrent: false })).toBeUndefined();
  });

  test("keeps our scores when the header has none", () => {
    const h = { ...header(), teams: header().teams.map((t) => ({ name: t.name })) };
    const m = overlayEspn(match(), { header: h, oursFromCurrent: false })!;
    expect(m.teams).toEqual(match().teams);
    expect(m.allInnings).toBeUndefined();
  });

  test("post → result with ESPN summary as status", () => {
    const h: EspnHeader = { ...header(), state: "post", statusText: "Result", summary: "New South Wales won by 5 wickets" };
    const m = overlayEspn(match(), { header: h, oursFromCurrent: false })!;
    expect(m.state).toBe("result");
    expect(m.status).toBe("New South Wales won by 5 wickets");
  });

  test("pre never promotes and changes no score or status", () => {
    const up = match({ state: "upcoming", status: "Match starts at 10:00" });
    const m = overlayEspn(up, { header: { ...header(), state: "pre" }, oursFromCurrent: false })!;
    expect(m.state).toBe("upcoming");
    expect(m.status).toBe("Match starts at 10:00");
    expect(m.teams).toEqual(up.teams);
  });

  test("without a header, the scorepanel score replaces an old cricScore score", () => {
    const m = overlayEspn(match(), { ev: ev({ scores: ["405", "228/4 (69.3 ov)"] }), oursFromCurrent: false })!;
    expect(m.teams.map((t) => t.score)).toEqual(["405", "228/4 (69.3)"]);
  });

  test("without a header, our currentMatches scores (every innings) are kept", () => {
    const ours = match({ teams: [{ name: "New South Wales", score: "405" }, { name: "Western Australia", score: "228/4 (69.3)" }], allInnings: true });
    const m = overlayEspn(ours, { ev: ev({ scores: ["405", "228/4 (69.3 ov)"] }), oursFromCurrent: true })!;
    expect(m.teams).toEqual(ours.teams);
  });
});

describe("markStale", () => {
  test("flags live matches whose shown score is older than 10 min", () => {
    const at = now - 11 * MIN;
    expect(markStale(match(), at, now).staleSince).toBe(new Date(at).toISOString());
    expect(markStale(match(), now - 9 * MIN, now).staleSince).toBeUndefined();
    expect(markStale(match({ state: "result" }), at, now).staleSince).toBeUndefined();
  });
});

describe("freshenLiveDetailed", () => {
  const panelAt = now - 1 * MIN;
  const headerAt = now - 30_000;
  const cricScoreAt = now - 3 * 60 * MIN;

  function deps(o: Partial<LiveDeps> = {}, store = new Map<string, SavedEvent>()): LiveDeps {
    return {
      panel: async () => ({ events: [ev()], fetchedAt: panelAt }),
      datePanel: async () => [],
      header: async () => ({ header: header(), fetchedAt: headerAt }),
      remembered: async (id, value) => {
        if (value) store.set(id, value);
        return store.get(id);
      },
      ...o,
    };
  }
  const freshness = { cricScoreAt, currentIds: new Set<string>() };

  test("matched match gets ESPN data, is remembered and isn't stale", async () => {
    const store = new Map<string, SavedEvent>();
    const [row] = await freshenLiveDetailed([match()], freshness, deps({}, store), now);
    expect(row?.source).toBe("espn");
    expect(row?.match.teams[1].score).toBe("228/4 (69.3)");
    expect(row?.match.staleSince).toBeUndefined();
    expect(store.get("shield-30")?.id).toBe("1500030");
  });

  test("header fails: the current scorepanel is used", async () => {
    const [row] = await freshenLiveDetailed([match()], freshness, deps({ header: async () => { throw new Error("down"); }, panel: async () => ({ events: [ev({ scores: ["405", "228/4 (69.3 ov)"] })], fetchedAt: panelAt }) }), now);
    expect(row?.match.teams[1].score).toBe("228/4 (69.3)");
    expect(row?.match.staleSince).toBeUndefined();
  });

  test("ESPN down entirely: unchanged and marked stale", async () => {
    const fail = async () => {
      throw new Error("down");
    };
    const [row] = await freshenLiveDetailed([match()], freshness, deps({ panel: fail, header: fail, datePanel: fail }), now);
    expect(row?.source).toBe("cricScore");
    expect(row?.match.teams).toEqual(match().teams);
    expect(row?.match.staleSince).toBe(new Date(cricScoreAt).toISOString());
    expect(row?.why).toBe("ESPN unreachable");
  });

  test("two events fit: unchanged, stale, says why", async () => {
    const [row] = await freshenLiveDetailed([match()], freshness, deps({ panel: async () => ({ events: [ev({ id: "a" }), ev({ id: "b" })], fetchedAt: panelAt }) }), now);
    expect(row?.source).toBe("cricScore");
    expect(row?.why).toBe("two events fit");
    expect(row?.match.staleSince).toBeDefined();
  });

  test("busy week: found in the date list, only the header is used", async () => {
    const old = ev({ state: "pre", scores: ["9", "9"] });
    const [row] = await freshenLiveDetailed([match()], freshness, deps({ panel: async () => ({ events: [], fetchedAt: panelAt }), datePanel: async () => [old] }), now);
    expect(row?.source).toBe("espn");
    expect(row?.match.teams[1].score).toBe("228/4 (69.3)");
  });

  test("currentMatches scores fresh enough are not marked stale when ESPN can't match", async () => {
    const [row] = await freshenLiveDetailed([match()], { cricScoreAt, currentAt: now - 2 * MIN, currentIds: new Set(["shield-30"]) }, deps({ panel: async () => ({ events: [], fetchedAt: panelAt }) }), now);
    expect(row?.source).toBe("currentMatches");
    expect(row?.match.staleSince).toBeUndefined();
  });

  test("currentMatches served long after a fetch (CricketData blocked) is marked stale", async () => {
    const [row] = await freshenLiveDetailed([match()], { cricScoreAt, currentAt: now - 40 * MIN, currentIds: new Set(["shield-30"]) }, deps({ panel: async () => ({ events: [], fetchedAt: panelAt }) }), now);
    expect(row?.match.staleSince).toBe(new Date(now - 40 * MIN).toISOString());
  });

  test("header teams differ: nothing applied, not remembered", async () => {
    const store = new Map<string, SavedEvent>();
    const h = header();
    h.teams[1] = { name: "Western Australia A", score: "1/0 (0.1)" };
    const [row] = await freshenLiveDetailed([match()], freshness, deps({ header: async () => ({ header: h, fetchedAt: headerAt }) }, store), now);
    expect(row?.why).toBe("header teams differ");
    expect(row?.match.teams).toEqual(match().teams);
    expect(store.size).toBe(0);
  });

  test("a started 'upcoming' match ESPN still has as pre stays upcoming and isn't remembered", async () => {
    const store = new Map<string, SavedEvent>();
    const up = match({ state: "upcoming", startTime: new Date(now - 10 * MIN).toISOString(), teams: [{ name: "New South Wales" }, { name: "Western Australia" }] });
    const pre = { ...header(), state: "pre" as const, teams: header().teams.map((t) => ({ name: t.name })) };
    const [row] = await freshenLiveDetailed([up], freshness, deps({ panel: async () => ({ events: [ev({ state: "pre", date: up.startTime })], fetchedAt: panelAt }), header: async () => ({ header: pre, fetchedAt: headerAt }) }, store), now);
    expect(row?.match.state).toBe("upcoming");
    expect(store.size).toBe(0);
  });

  test("a remembered event is used even when it has left the current list", async () => {
    const store = new Map<string, SavedEvent>([["shield-30", { id: "1500030", leagueId: "77", date: "2026-12-04T00:00Z" }]]);
    const [row] = await freshenLiveDetailed([match()], freshness, deps({ panel: async () => ({ events: [], fetchedAt: panelAt }) }, store), now);
    expect(row?.source).toBe("espn");
    expect(row?.espnEventId).toBe("1500030");
  });

  test("ESPN status without scores: our old cricScore score is still marked stale", async () => {
    const noScores = { ...header(), teams: header().teams.map((t) => ({ name: t.name })) };
    const [row] = await freshenLiveDetailed([match()], freshness, deps({ header: async () => ({ header: noScores, fetchedAt: headerAt }) }), now);
    expect(row?.source).toBe("espn");
    expect(row?.match.staleSince).toBe(new Date(cricScoreAt).toISOString());
  });

  test("before the first ball (no scores anywhere) isn't stale", async () => {
    const noScores = { ...header(), teams: header().teams.map((t) => ({ name: t.name })) };
    const blank = match({ teams: [{ name: "New South Wales" }, { name: "Western Australia" }] });
    const [row] = await freshenLiveDetailed([blank], freshness, deps({ header: async () => ({ header: noScores, fetchedAt: headerAt }) }), now);
    expect(row?.match.staleSince).toBeUndefined();
  });

  test("non-candidates pass through untouched", async () => {
    const done = match({ state: "result" });
    const [row] = await freshenLiveDetailed([done], freshness, deps(), now);
    expect(row).toBeUndefined();
  });
});
