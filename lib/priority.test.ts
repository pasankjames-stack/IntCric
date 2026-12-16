import { describe, expect, test } from "vitest";
import type { Match, Format } from "./types";
import { isPriority, liveGroup, sortLive } from "./priority";

function makeMatch(
  id: string,
  format: Format,
  home: string,
  away: string,
  startTime: string,
  extra: Partial<Match> = {},
): Match {
  return {
    id,
    format,
    state: "live",
    series: "Series",
    startTime,
    status: "",
    teams: [{ name: home }, { name: away }],
    ...extra,
  };
}

const nzIndTest = makeMatch("1", "Test", "New Zealand", "India", "2026-12-20T03:00:00Z");
const ausEngTest = makeMatch("2", "Test", "Australia", "England", "2026-12-18T23:00:00Z");
const slIndOdi = makeMatch("3", "ODI", "Sri Lanka", "India", "2026-12-19T04:00:00Z");
const saEngOdi = makeMatch("4", "ODI", "South Africa", "England", "2026-12-17T10:00:00Z");
const aucklandFc = makeMatch("5", "First-class", "Auckland", "Otago", "2026-12-16T22:00:00Z");
const nzaIndaFc = makeMatch("6", "First-class", "New Zealand A", "India A", "2026-12-16T01:00:00Z");

describe("liveGroup", () => {
  test("liveGroup follows the owner's order", () => {
    expect(liveGroup(nzIndTest)).toBe(0);
    expect(liveGroup(ausEngTest)).toBe(1);
    expect(liveGroup(slIndOdi)).toBe(2);
    expect(liveGroup(saEngOdi)).toBe(3);
    expect(liveGroup(aucklandFc)).toBe(4);
    expect(liveGroup(nzaIndaFc)).toBe(4);
  });
});

describe("isPriority", () => {
  test("isPriority is national sides only", () => {
    expect(isPriority(makeMatch("7", "First-class", "Sri Lanka A", "India A", "2026-12-16T00:00:00Z"))).toBe(false);
    expect(isPriority(makeMatch("8", "First-class", "Colts Cricket Club", "Otago", "2026-12-16T00:00:00Z"))).toBe(false);
    expect(isPriority(slIndOdi)).toBe(true);
    expect(isPriority(nzIndTest)).toBe(true);
  });
});

describe("sortLive", () => {
  test("sortLive orders shuffled matches by group", () => {
    const shuffled = [aucklandFc, saEngOdi, slIndOdi, ausEngTest, nzIndTest];
    const ids = sortLive(shuffled).map((m) => m.id);
    expect(ids).toEqual(["1", "2", "3", "4", "5"]);
  });

  test("two Tests in group 1 are ordered by startTime", () => {
    const later = makeMatch("10", "Test", "Australia", "England", "2026-12-25T23:00:00Z");
    const earlier = makeMatch("11", "Test", "Pakistan", "India", "2026-12-21T23:00:00Z");
    const ids = sortLive([later, earlier]).map((m) => m.id);
    expect(ids).toEqual(["11", "10"]);
  });

  test("fresh comes before stale within a group, then startTime", () => {
    const staleEarly = makeMatch("20", "Test", "Sri Lanka", "Bangladesh", "2026-12-15T00:00:00Z", {
      staleSince: "2026-12-15T01:00:00Z",
    });
    const freshLate = makeMatch("21", "Test", "New Zealand", "Pakistan", "2026-12-22T00:00:00Z");
    expect(sortLive([staleEarly, freshLate]).map((m) => m.id)).toEqual(["21", "20"]);
  });

  test("does not mutate the input array", () => {
    const input = [aucklandFc, nzIndTest, saEngOdi];
    const snapshot = [...input];
    const out = sortLive(input);
    expect(input).toEqual(snapshot);
    expect(out).not.toBe(input);
  });
});
