import { describe, expect, test } from "vitest";
import preOdi from "./__fixtures__/espn-summary-pre-odi.json";
import { matchPageFrom } from "./matchPage";

describe("matchPageFrom", () => {
  test("error result gives an error", () => {
    expect(matchPageFrom({ error: "ESPN 500" }, "24198-1525674")).toEqual({ error: "Couldn't load scores — try again shortly." });
  });
  test("bad summary is not found", () => {
    expect(matchPageFrom({ value: {} }, "24198-1525674")).toBeUndefined();
  });
  test("good summary gives a match", () => {
    const r = matchPageFrom({ value: preOdi }, "24198-1525674");
    expect(r && "match" in r && r.match.id).toBe("24198-1525674");
  });
});
