import { describe, expect, test } from "vitest";
import type { Match } from "./types";
import { espnDatesFor, findEspnEvent, formatMatches, lookupMatchFromScorecard, parseScorepanel, reject, sameTeamName, shouldLookUp, startsWithinADay, type EspnEvent } from "./espnMatch";

const ev = (o: Partial<EspnEvent>): EspnEvent => ({
  id: "1",
  leagueId: "100",
  description: "1st Match, Some Series at Somewhere, Dec 4 2026",
  date: "2026-12-04T10:00Z",
  classCard: "ODI",
  internationalClassId: "2",
  teams: ["South Africa", "Bangladesh"],
  state: "in",
  ...o,
});

const match = (o: Partial<Match>): Match => ({
  id: "m1",
  format: "ODI",
  state: "live",
  series: "Bangladesh tour of South Africa, 2026",
  startTime: "2026-12-04T11:30:00Z",
  status: "",
  teams: [{ name: "South Africa" }, { name: "Bangladesh" }],
  ...o,
});

describe("sameTeamName", () => {
  test("is exact after normalising", () => {
    expect(sameTeamName("New Zealand", "new zealand")).toBe(true);
    expect(sameTeamName("New Zealand [NZ]", "New Zealand")).toBe(true);
    expect(sameTeamName("India", "India A")).toBe(false);
    expect(sameTeamName("India", "India Women")).toBe(false);
    expect(sameTeamName("India", "India Under-19s")).toBe(false);
    expect(sameTeamName("Australia", "Western Australia")).toBe(false);
    expect(sameTeamName("West Indies", "Windies")).toBe(true);
  });
});

describe("formatMatches", () => {
  test("maps our format to ESPN's match class", () => {
    expect(formatMatches("First-class", { classCard: "First-class", internationalClassId: "0" })).toBe(true);
    expect(formatMatches("ODI", { classCard: "ODI", internationalClassId: "2" })).toBe(true);
    expect(formatMatches("ODI", { classCard: "List A", internationalClassId: "0" })).toBe(false);
    expect(formatMatches("ODI", { classCard: "T20I", internationalClassId: "3" })).toBe(false);
    expect(formatMatches("Test", { classCard: "Test", internationalClassId: "1" })).toBe(true);
    expect(formatMatches("Test", { classCard: "First-class", internationalClassId: "0" })).toBe(false);
    expect(formatMatches("First-class", { classCard: "Other T20", internationalClassId: "0" })).toBe(false);
  });
});

describe("findEspnEvent", () => {
  test("picks 2nd ODI over 1st ODI by label", () => {
    const first = ev({ id: "1st", description: "1st ODI, Bangladesh tour of South Africa at Paarl, Dec 1 2026", date: "2026-12-04T09:00Z", state: "post" });
    const second = ev({ id: "2nd", description: "2nd ODI (D/N), Bangladesh tour of South Africa at Gqeberha, Dec 4 2026", date: "2026-12-04T11:30Z" });
    expect(findEspnEvent(match({ label: "2nd ODI" }), [first, second])?.id).toBe("2nd");
  });

  test("rejects partial team names", () => {
    const shield = ev({ teams: ["Western Australia", "South Australia"], classCard: "First-class", internationalClassId: "0" });
    const m = match({ format: "Test", teams: [{ name: "Australia" }, { name: "South Africa" }] });
    expect(findEspnEvent(m, [shield])).toBeUndefined();
  });

  test("accepts the teams in either order", () => {
    expect(findEspnEvent(match({}), [ev({ teams: ["Bangladesh", "South Africa"] })])?.id).toBe("1");
  });

  test("rejects events more than 24h from startTime", () => {
    expect(findEspnEvent(match({}), [ev({ date: "2026-12-06T11:30Z" })])).toBeUndefined();
  });

  test("rejects the wrong format", () => {
    expect(findEspnEvent(match({}), [ev({ classCard: "T20I", internationalClassId: "3" })])).toBeUndefined();
  });

  test("returns undefined when two events tie", () => {
    expect(findEspnEvent(match({}), [ev({ id: "a" }), ev({ id: "b" })])).toBeUndefined();
  });
});

describe("parseScorepanel", () => {
  test("reads the debug sample", () => {
    // One event, copied from the 2026-12-04 /api/debug?espn=1 output (trimmed).
    const sample = {
      scores: [
        {
          leagues: [],
          events: [
            {
              id: "1525665",
              leagueId: "24484",
              name: "South Africa v Bangladesh",
              description: "2nd ODI (D/N), Bangladesh tour of South Africa at Gqeberha, Dec 4 2026",
              date: "2026-12-04T11:30Z",
              status: { type: { state: "pre" } },
              links: [{ href: "https://www.espn.in/cricket/series/24484/game/1525665/south-africa-vs-bangladesh-2nd-odi-24484" }],
              competitions: [
                {
                  class: { internationalClassId: "2", generalClassId: "5", generalClassCard: "ODI", name: "One-Day Internationals", eventType: "ODI" },
                  competitors: [{ team: { displayName: "South Africa" } }, { team: { displayName: "Bangladesh" } }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(parseScorepanel(sample)).toEqual([
      {
        id: "1525665",
        leagueId: "24484",
        description: "2nd ODI (D/N), Bangladesh tour of South Africa at Gqeberha, Dec 4 2026",
        date: "2026-12-04T11:30Z",
        classCard: "ODI",
        internationalClassId: "2",
        teams: ["South Africa", "Bangladesh"],
        state: "pre",
        link: "https://www.espn.in/cricket/series/24484/game/1525665/south-africa-vs-bangladesh-2nd-odi-24484",
      },
    ]);
  });

  test("reads venue, status and scores", () => {
    const sample = {
      scores: [
        {
          events: [
            {
              id: "9",
              leagueId: "77",
              description: "Match 30, Sheffield Shield at Sydney, Dec 4 2026",
              date: "2026-12-04T00:00Z",
              status: { type: { state: "in", description: "Stumps" }, summary: "West Aust trail by 177 runs", session: "Day 2" },
              competitions: [
                {
                  class: { internationalClassId: "0", generalClassCard: "First-class" },
                  venue: { fullName: "Sydney Cricket Ground" },
                  competitors: [
                    { team: { displayName: "New South Wales" }, score: "405" },
                    { team: { displayName: "Western Australia" }, score: "228/4 (69.3 ov)" },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(parseScorepanel(sample)[0]).toMatchObject({
      venue: "Sydney Cricket Ground",
      statusText: "Stumps",
      summary: "West Aust trail by 177 runs",
      session: "Day 2",
      scores: ["405", "228/4 (69.3 ov)"],
    });
  });

  test("ignores malformed input", () => {
    expect(parseScorepanel(null)).toEqual([]);
    expect(parseScorepanel({ scores: [{ events: [{ id: "x" }] }] })).toEqual([]);
  });
});

describe("shouldLookUp", () => {
  test("is false for upcoming matches", () => {
    expect(shouldLookUp(match({ state: "upcoming" }))).toBe(false);
    expect(shouldLookUp(match({ state: "live" }))).toBe(true);
    expect(shouldLookUp(match({ state: "result" }))).toBe(true);
  });
});

describe("startsWithinADay", () => {
  test("checks a saved ESPN start date against our match", () => {
    expect(startsWithinADay("2026-12-04T11:30Z", match({}))).toBe(true);
    expect(startsWithinADay("2026-12-05T11:00Z", match({}))).toBe(true);
    expect(startsWithinADay("2026-12-06T11:30Z", match({}))).toBe(false);
    expect(startsWithinADay("not a date", match({}))).toBe(false);
  });
});

describe("reject", () => {
  test("names the first rule an event fails, or undefined when it passes", () => {
    expect(reject(match({}), ev({ classCard: "T20I", internationalClassId: "3" }))).toBe("format");
    expect(reject(match({}), ev({ teams: ["South Africa A", "Bangladesh A"] }))).toBe("teams");
    expect(reject(match({}), ev({ date: "2026-12-07T11:30Z" }))).toBe("date");
    expect(reject(match({ label: "3rd ODI" }), ev({ description: "2nd ODI, ..." }))).toBe("match number");
    expect(reject(match({}), ev({}))).toBeUndefined();
  });
});

describe("lookupMatchFromScorecard", () => {
  // A finished match CricketData no longer lists: the page only has its scorecard, but
  // the remembered ESPN event must still be usable (spec: scorecards kept for 3 weeks).
  const sc = {
    id: "m9",
    name: "New Zealand vs India, 2nd Test, India tour of New Zealand 2026",
    format: "Test" as const,
    ended: true,
    status: "Match drawn",
    startTime: "2026-11-27T22:00:00Z",
    teams: [{ name: "New Zealand" }, { name: "India" }],
    innings: [],
  };

  test("builds a finished match that can be looked up", () => {
    const m = lookupMatchFromScorecard(sc)!;
    expect(m).toMatchObject({ id: "m9", format: "Test", state: "result", startTime: "2026-11-27T22:00:00Z", label: "2nd Test" });
    expect(m.teams.map((t) => t.name)).toEqual(["New Zealand", "India"]);
    expect(shouldLookUp(m)).toBe(true);
  });

  test("returns undefined without format, start time or two teams", () => {
    expect(lookupMatchFromScorecard({ ...sc, format: undefined })).toBeUndefined();
    expect(lookupMatchFromScorecard({ ...sc, startTime: undefined })).toBeUndefined();
    expect(lookupMatchFromScorecard({ ...sc, teams: [{ name: "New Zealand" }] })).toBeUndefined();
  });
});

describe("espnDatesFor", () => {
  test("gives the start date and the day after, as ESPN's YYYYMMDD", () => {
    expect(espnDatesFor(match({ startTime: "2026-11-27T22:00:00Z" }))).toEqual(["20261127", "20261128"]);
    expect(espnDatesFor(match({ startTime: "2026-12-31T23:30:00Z" }))).toEqual(["20261231", "20270101"]);
  });
  test("is empty for a bad date", () => {
    expect(espnDatesFor(match({ startTime: "" }))).toEqual([]);
  });
});
