import { describe, expect, test } from "vitest";
import nswWa from "./__fixtures__/espn-summary-nsw-wa.json";
import preOdi from "./__fixtures__/espn-summary-pre-odi.json";
import plunket from "./__fixtures__/espn-summary-plunket.json";
import type { EspnEvent } from "./espnMatch";
import { breakLabel, dayNumber } from "./matchText";
import { eventToMatch, espnStatus, matchFromSummary, matchId, normaliseScore, parseMatchId } from "./espnToMatch";

const ev = (over: Partial<EspnEvent>): EspnEvent => ({
  id: "1",
  leagueId: "2",
  description: "",
  date: "2026-12-15T21:30Z",
  classCard: "Test",
  internationalClassId: "1",
  teams: ["India", "New Zealand"],
  state: "pre",
  ...over,
});

describe("ids", () => {
  test("matchId round-trips", () => {
    expect(matchId("24198", "1525674")).toBe("24198-1525674");
    expect(parseMatchId("24198-1525674")).toEqual({ leagueId: "24198", eventId: "1525674" });
  });
  test("parseMatchId rejects non-ESPN ids", () => {
    for (const id of ["034c10df-43e2-4f0c-8621-4505a4c3116e", "abc", "12"]) expect(parseMatchId(id)).toBeUndefined();
  });
});

describe("normaliseScore", () => {
  test("drops ov and target", () => {
    expect(normaliseScore("127 & 190 (52.1 ov, target 338)")).toBe("127 & 190 (52.1)");
    expect(normaliseScore("149/1 (20.1/50 ov)")).toBe("149/1 (20.1/50)");
    expect(normaliseScore("405")).toBe("405");
  });
});

describe("eventToMatch", () => {
  test("live Plunket Shield", () => {
    const m = eventToMatch(
      ev({
        id: "1544000",
        leagueId: "9000",
        description: "10th Match, Plunket Shield at Napier, Dec 15-18 2026",
        classCard: "First-class",
        internationalClassId: "0",
        teams: ["Central Districts", "Auckland"],
        countries: ["NZ", "NZ"],
        state: "in",
        session: "Day 2",
        statusText: "Stumps",
        summary: "Auckland lead by 281 runs",
        venue: "McLean Park, Napier",
        scores: ["127", "147 & 261 (83.1 ov)"],
      }),
    )!;
    expect(m.format).toBe("First-class");
    expect(m.state).toBe("live");
    expect(m.series).toBe("Plunket Shield");
    expect(m.venue).toBe("McLean Park, Napier");
    expect(m.status).toBe("Day 2: Stumps - Auckland lead by 281 runs");
    expect(m.teams[0].score).toBe("127");
    expect(m.teams[1].score).toBe("147 & 261 (83.1)");
    expect(m.allInnings).toBe(true);
    expect(breakLabel(m.status)).toBe("Stumps");
    expect(dayNumber(m)).toBe(2);
  });

  test("label and series for a Test", () => {
    const m = eventToMatch(ev({ description: "2nd Test, India tour of New Zealand at Christchurch, Nov 27-Dec 1 2026" }))!;
    expect(m.label).toBe("2nd Test");
    expect(m.series).toBe("India tour of New Zealand");
  });

  test("upcoming has empty Scheduled status", () => {
    const m = eventToMatch(ev({ description: "1st Test, A tour of B at C, Dec 1 2026", statusText: "Scheduled" }))!;
    expect(m.state).toBe("upcoming");
    expect(m.status).toBe("");
    expect(m.teams[0].score).toBeUndefined();
  });

  test("out of scope -> undefined", () => {
    expect(
      eventToMatch(ev({ description: "3rd Match, Logan Cup at Harare, Dec 1 2026", classCard: "First-class", internationalClassId: "0", teams: ["Mashonaland Eagles", "Mid West Rhinos"], countries: ["ZW", "ZW"] })),
    ).toBeUndefined();
  });
});

describe("matchFromSummary", () => {
  test("upcoming ODI", () => {
    const m = matchFromSummary(preOdi, "24198-1525674")!;
    expect(m.id).toBe("24198-1525674");
    expect(m.format).toBe("ODI");
    expect(m.state).toBe("upcoming");
    expect(m.label).toBe("1st ODI");
    expect(m.series).toBe("England tour of South Africa 2026/27");
    expect(m.venue).toBe("Boland Park, Paarl");
    expect(m.status).toBe("");
    expect(m.teams.map((t) => t.name)).toEqual(["South Africa", "England"]);
    expect(m.teams.every((t) => t.score === undefined)).toBe(true);
  });

  test("live Shield from the NSW v WA fixture", () => {
    const json = structuredClone(nswWa) as Record<string, any>;
    Object.assign(json.header, {
      date: "2026-12-02T23:30Z",
      description: "Match 30, Sheffield Shield at Sydney, Dec 4 2026",
      class: { internationalClassId: "0", generalClassCard: "First-class" },
    });
    const m = matchFromSummary(json, "8043-1544879")!;
    expect(m.state).toBe("live");
    expect(m.format).toBe("First-class");
    expect(m.series).toBe("Sheffield Shield");
    expect(m.teams.map((t) => t.score)).toEqual(["405 (96.4)", "228/4 (69.3)"]);
  });

  test("real first-class summary: competition named only in the league, no country codes -> kept", () => {
    const m = matchFromSummary(plunket, "8828-1552542")!;
    expect(m).toBeDefined();
    expect(m.format).toBe("First-class");
    expect(m.series).toBe("Plunket Shield");
    expect(m.teams.map((t) => t.name)).toEqual(["Central Districts", "Auckland"]);
  });

  test("bad id -> undefined", () => {
    expect(matchFromSummary(preOdi, "abc")).toBeUndefined();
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
