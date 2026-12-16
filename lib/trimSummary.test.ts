import { describe, expect, test } from "vitest";
import nswWa from "./__fixtures__/espn-summary-nsw-wa.json";
import preOdi from "./__fixtures__/espn-summary-pre-odi.json";
import { mapSummary } from "./espnScorecard";
import { matchFromSummary } from "./espnToMatch";
import { trimSummary } from "./espnMatch";

describe("trimSummary", () => {
  test.each([
    ["nsw-wa", nswWa, "1-1"],
    ["pre-odi", preOdi, "1-1"],
  ])("keeps what the mappers read (%s)", (_n, fx, id) => {
    const t = trimSummary({ ...fx, videos: [{ big: "x" }] });
    expect(mapSummary(t)).toEqual(mapSummary(fx));
    expect(matchFromSummary(t, id)).toEqual(matchFromSummary(fx, id));
  });
  test("drops unrelated keys", () => {
    expect(trimSummary({ videos: [1], header: { a: 1 } })).toEqual({ header: { a: 1 } });
  });
  test("passes non-objects through as empty", () => {
    expect(trimSummary(null)).toEqual({});
  });
});
