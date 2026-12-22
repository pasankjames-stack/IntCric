import { describe, expect, test } from "vitest";
import fixture from "./__fixtures__/espn-summary-nsw-wa.json";
import plunketFull from "./__fixtures__/espn-summary-plunket-full.json";
import { mapSummary, mapSummaryHeader } from "./espnScorecard";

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

  test("reads the ground from the summary", () => {
    const json = structuredClone(fixture) as Record<string, unknown>;
    json.gameInfo = { venue: { fullName: "Sydney Cricket Ground" } };
    expect(mapSummary(json)?.venue).toBe("Sydney Cricket Ground");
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

// On live ESPN data bowling rows came out empty (/api/debug?espn=check, 4 Dec), while
// batting worked. Bowling must be recognised from the figures themselves, wherever the
// entry sits and whether or not ESPN includes the "bowling" marker or "bowled" stat.
function bowlingVariant(change: (entry: Record<string, unknown>) => Record<string, unknown>[]): unknown {
  const copy = JSON.parse(JSON.stringify(fixture));
  for (const roster of copy.rosters) {
    for (const player of roster.roster) {
      for (const period of player.linescores) {
        const entry = period.linescores[0];
        if (entry.bowling) period.linescores = change(entry);
      }
    }
  }
  return copy;
}

describe("mapSummary finds bowling figures in live-data variants", () => {
  const expected = ["Liam Hatcher", "Sean Abbott", "Nathan Lyon"];
  const names = (json: unknown) => mapSummary(json)!.innings[1].bowling.map((b) => b.name);

  test("without the bowling marker", () => {
    expect(names(bowlingVariant(({ bowling: _b, ...rest }) => [rest]))).toEqual(expected);
  });

  test("without the bowled stat", () => {
    const withoutBowled = (e: Record<string, unknown>) => {
      const c = JSON.parse(JSON.stringify(e));
      delete c.statistics.categories[0].stats.bowled;
      return [c];
    };
    expect(names(bowlingVariant(withoutBowled))).toEqual(expected);
  });

  test("when a fielding entry comes first", () => {
    const fieldingFirst = (e: Record<string, unknown>) => {
      const fielding = { order: 0, statistics: { categories: [{ name: "general", stats: { balls: "0", bowled: "0", conceded: "0", overs: "0", wickets: "0" } }] } };
      return [fielding, e];
    };
    expect(names(bowlingVariant(fieldingFirst))).toEqual(expected);
  });

  test("ignores fielders who didn't bowl", () => {
    expect(mapSummary(fixture)!.innings[1].bowling.map((b) => b.name)).not.toContain("Oliver Davies");
  });
});

describe("mapSummaryHeader", () => {
  const teams = [
    { name: "New South Wales", score: "405 (96.4)" },
    { name: "Western Australia", score: "228/4 (69.3)" },
  ];

  test("reads the NSW v WA header", () => {
    expect(mapSummaryHeader(fixture)).toEqual({ state: "in", statusText: "Stumps", summary: "West Aust trail by 177 runs", session: "Day 2", teams });
  });

  test("works without rosters", () => {
    const { rosters: _r, ...noRosters } = fixture as Record<string, unknown>;
    expect(mapSummaryHeader(noRosters)?.teams).toEqual(teams);
  });

  test("reads the live API's header.competitions[0] shape", () => {
    const h = (fixture as { header: Record<string, unknown> }).header;
    const live = { header: { id: h.id, competitions: [{ status: h.status, competitors: h.competitors }] } };
    expect(mapSummaryHeader(live)?.teams).toEqual(teams);
    expect(mapSummaryHeader(live)?.state).toBe("in");
  });

  test("header teams keep ESPN display names", () => {
    const json = structuredClone(fixture) as { header: { competitors: { team: { displayName: string } }[] } };
    json.header.competitors[1].team.displayName = "West Aust";
    expect(mapSummaryHeader(json)?.teams[1].name).toBe("West Aust");
  });

  test("a side that hasn't batted has no score", () => {
    const json = structuredClone(fixture) as { header: { competitors: { linescores: unknown[] }[] } };
    json.header.competitors[1].linescores = [];
    expect(mapSummaryHeader(json)?.teams[1]).toEqual({ name: "Western Australia" });
  });

  test("rejects junk", () => {
    expect(mapSummaryHeader(null)).toBeUndefined();
    expect(mapSummaryHeader({ header: {} })).toBeUndefined();
    const one = structuredClone(fixture) as { header: { competitors: unknown[] } };
    one.header.competitors = one.header.competitors.slice(0, 1);
    expect(mapSummaryHeader(one)).toBeUndefined();
  });

});

describe("mapSummary dismissals", () => {
  test("dismissals in ESPN's current layout (statistics.batting.outDetails)", () => {
    const sc = mapSummary(plunketFull)!;
    const all = sc.innings.flatMap((i) => i.batting);
    const how = (name: string) => all.find((b) => b.name === name)?.dismissal;
    expect(how("Curtis Heaphy")).toBe("c †Fletcher b Keene");
    expect(how("Taylor Bettelheim")).toBe("b Olliver");
    expect(how("Tom Bruce")).toBe("c Sandhu b Olliver");
    expect(how("Raymond Toole")).toBe("not out");
    // every batter has a dismissal line
    expect(all.filter((b) => !b.dismissal)).toEqual([]);
  });

  test("other dismissal kinds, entities, old layout fallback, and new layout winning over old", () => {
    const json = structuredClone(plunketFull) as typeof plunketFull;
    type Entry = { statistics: { categories: unknown[]; batting?: { outDetails: { shortText: string } } }; batting?: unknown };
    const set = (name: string, apply: (e: Entry) => void) => {
      for (const r of json.rosters)
        for (const p of r.roster)
          if (p.athlete.displayName === name)
            for (const l of p.linescores) for (const e of l.linescores as Entry[]) if (e.statistics.batting) apply(e);
    };
    set("Tom Bruce", (e) => { e.statistics.batting!.outDetails.shortText = "lbw b Olliver"; });
    set("Dane Cleaver", (e) => { e.statistics.batting!.outDetails.shortText = "st &dagger;Fletcher b Keene"; });
    set("Josh Clarkson", (e) => { e.statistics.batting!.outDetails.shortText = "&nbsp;run out (Sandhu/&dagger;Fletcher)"; });
    set("Angus Schaw", (e) => { e.statistics.batting!.outDetails.shortText = "c &amp; b Samrath Singh"; });
    set("Brett Randell", (e) => { delete e.statistics.batting; e.batting = { outDetails: { shortText: "retired hurt" } }; });
    set("Jake Gibson", (e) => { e.batting = { outDetails: { shortText: "old text" } }; });
    const all = mapSummary(json)!.innings.flatMap((i) => i.batting);
    const how = (name: string) => all.find((b) => b.name === name)?.dismissal;
    expect(how("Tom Bruce")).toBe("lbw b Olliver");
    expect(how("Dane Cleaver")).toBe("st †Fletcher b Keene");
    expect(how("Josh Clarkson")).toBe("run out (Sandhu/†Fletcher)");
    expect(how("Angus Schaw")).toBe("c & b Samrath Singh");
    expect(how("Brett Randell")).toBe("retired hurt");
    expect(how("Jake Gibson")).toBe("b Sandhu");
  });
});

describe("mapSummaryHeader text", () => {
  test("decodes HTML entities in the result and team names", () => {
    const json = structuredClone(plunketFull) as typeof plunketFull;
    const comp = json.header.competitions[0] as { status: { summary?: string }; competitors: { team: { displayName: string } }[] };
    comp.status.summary = "Auckland won by an inns &amp; 25 runs";
    const h = mapSummaryHeader(json)!;
    expect(h.summary).toBe("Auckland won by an inns & 25 runs");
    // team scores still line up with the innings after decoding
    expect(h.teams.map((t) => t.name)).toEqual(["Central Districts", "Auckland"]);
    expect(h.teams[1].score).toBe("147 & 261 (83.1)");
  });
});
