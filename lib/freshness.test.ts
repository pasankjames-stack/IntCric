import { describe, expect, it } from "vitest";
import { collectEvents, datesFrom, freshOrLastGood, mapLimit } from "./freshness";
import type { EspnEvent } from "./espnMatch";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const ok = <T,>(v: T) => async () => v;
const fail = () => async (): Promise<never> => {
  throw new Error("down");
};

describe("freshOrLastGood", () => {
  it("prefers fresh", async () => {
    const r = await freshOrLastGood(ok("new"), ok({ value: "old", fetchedAt: NOW - 1000 }));
    expect(r).toEqual({ value: "new" });
  });
  it("falls back with staleSince when last good is 11 min old", async () => {
    const at = NOW - 11 * 60 * 1000;
    const r = await freshOrLastGood(fail(), ok({ value: "old", fetchedAt: at }));
    expect(r).toEqual({ value: "old", staleSince: new Date(at).toISOString() });
  });
  it("labels any saved copy used after a failed fetch, even 5 min old", async () => {
    const at = NOW - 5 * 60 * 1000;
    const r = await freshOrLastGood(fail(), ok({ value: "old", fetchedAt: at }));
    expect(r).toEqual({ value: "old", staleSince: new Date(at).toISOString() });
  });
  it("returns error when both fail", async () => {
    const r = await freshOrLastGood(fail(), fail());
    expect("error" in r).toBe(true);
  });
});

describe("collectEvents", () => {
  it("dedupes by id", () => {
    const ev = (id: string, d: string) => ({ id, description: d }) as unknown as EspnEvent;
    const out = collectEvents([[ev("1", "a"), ev("2", "b")], [ev("1", "c"), ev("3", "d")]]);
    expect(out.map((e) => e.id)).toEqual(["1", "2", "3"]);
    expect(out[0].description).toBe("a");
  });
});

describe("datesFrom", () => {
  it("goes forwards and backwards in UTC", () => {
    const s = Date.parse("2026-12-30T12:00Z");
    expect(datesFrom(s, 3)).toEqual(["20261230", "20261231", "20270101"]);
    expect(datesFrom(s, -2)).toEqual(["20261230", "20261229"]);
  });
});

describe("mapLimit", () => {
  it("never runs more than limit at once and keeps order", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5 * (8 - n)));
      running--;
      return n * 2;
    });
    expect(peak).toBeLessThanOrEqual(3);
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
  });
});
