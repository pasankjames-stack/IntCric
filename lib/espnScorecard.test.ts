import { describe, expect, test } from "vitest";
import fixture from "./__fixtures__/espn-summary-nsw-wa.json";
import { mapSummary } from "./espnScorecard";

describe("mapSummary", () => {
  test("builds both first innings in match order", () => {
    const sc = mapSummary(fixture)!;
    expect(sc.innings.map((i) => i.title)).toEqual(["New South Wales 1st innings", "Western Australia 1st innings"]);
    expect(sc.innings.map((i) => i.total)).toEqual(["405 (96.4 ov)", "228/4 (69.3 ov)"]);
  });

  test("batting rows: figures, full dismissal text, batting order, no did-not-bat rows", () => {
    const wa = mapSummary(fixture)!.innings[1];
    expect(wa.batting[0]).toMatchObject({ name: "Cameron Bancroft", runs: 100, balls: 187, fours: 13, sixes: 0, strikeRate: "53.47" });
    expect(wa.batting[0].dismissal).toBe("c †Hicks b Lyon");
    expect(wa.batting.map((b) => b.name)).toEqual(["Cameron Bancroft", "Jayden Goodwin", "Aaron Hardie", "Corey Wasley"]);
    expect(wa.batting.find((b) => b.name === "Aaron Hardie")?.dismissal).toBe("not out");
    expect(wa.batting.find((b) => b.name === "Corey Wasley")?.dismissal).toBe("st †Hicks b Lyon");
    const nsw = mapSummary(fixture)!.innings[0];
    expect(nsw.batting.find((b) => b.name === "Oliver Davies")?.dismissal).toBe("b Hardie");
  });

  test("bowling rows come from the fielding side, in bowling order", () => {
    const wa = mapSummary(fixture)!.innings[1];
    expect(wa.bowling.map((b) => b.name)).toEqual(["Liam Hatcher", "Sean Abbott", "Nathan Lyon"]);
    expect(wa.bowling[2]).toEqual({ name: "Nathan Lyon", overs: "26", maidens: 4, runs: 74, wickets: 3, economy: "2.84" });
    const nsw = mapSummary(fixture)!.innings[0];
    expect(nsw.bowling.find((b) => b.name === "Kieran Elliott")).toMatchObject({ overs: "19.4", wickets: 5 });
  });

  test("extras and fall of wickets", () => {
    const [nsw, wa] = mapSummary(fixture)!.innings;
    expect(wa.extras).toBe("18 (b 4, lb 5, w 1, nb 8)");
    expect(nsw.extras).toBe("26 (b 12, lb 5, w 7, nb 2)");
    expect(nsw.fallOfWickets[0]).toBe("1-40 (Konstas, 8.5 ov)");
    expect(nsw.fallOfWickets).toHaveLength(4);
  });

  test("team scores join each side's innings", () => {
    expect(mapSummary(fixture)!.teams).toEqual([
      { name: "New South Wales", score: "405 (96.4)" },
      { name: "Western Australia", score: "228/4 (69.3)" },
    ]);
  });

  test("reads toss and latest close of play", () => {
    const sc = mapSummary(fixture)!;
    expect(sc.toss).toBe("New South Wales, elected to bat first");
    expect(sc.closeOfPlay).toBe("day 2 - Western Australia 1st innings 228/4 (AM Hardie 25*, JL Curtis 0*, 69.3 ov)");
  });

  test("passes the ESPN link through", () => {
    expect(mapSummary(fixture, "https://www.espn.in/x")!.link).toBe("https://www.espn.in/x");
  });

  test("returns undefined for a summary with no rosters", () => {
    expect(mapSummary({ header: {}, notes: [] })).toBeUndefined();
    expect(mapSummary(null)).toBeUndefined();
  });
});

// The live API sends stats as lists of { name, value, displayValue }; the fixture was
// compacted to { name: value } by /api/debug. Both must give the same scorecard.
function toRawStats(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(toRawStats);
  if (x && typeof x === "object") {
    return Object.fromEntries(
      Object.entries(x as Record<string, unknown>).map(([k, v]) =>
        k === "stats" && v && typeof v === "object" && !Array.isArray(v)
          ? [k, Object.entries(v as Record<string, string>).map(([name, displayValue]) => ({ name, value: Number(displayValue) || 0, displayValue }))]
          : [k, toRawStats(v)],
      ),
    );
  }
  return x;
}

describe("mapSummary with the live API's stat lists", () => {
  test("gives the same scorecard as the compacted fixture", () => {
    expect(mapSummary(toRawStats(fixture))).toEqual(mapSummary(fixture));
  });
});
