import { describe, expect, test } from "vitest";
import { scopeOf } from "./scope";
import type { EspnEvent } from "./espnMatch";

const ev = (o: Partial<EspnEvent>): EspnEvent => ({
  id: "1",
  leagueId: "100",
  description: "1st Match, Some Series at Somewhere, Dec 4 2026",
  date: "2026-12-04T10:00Z",
  classCard: "ODI",
  internationalClassId: "2",
  teams: ["India", "Sri Lanka"],
  state: "in",
  ...o,
});

describe("scopeOf", () => {
  test("Test by class or international id", () => {
    expect(scopeOf(ev({ classCard: "Test", internationalClassId: "1" }))).toEqual({ format: "Test" });
    expect(scopeOf(ev({ classCard: "", internationalClassId: "1" }))).toEqual({ format: "Test" });
  });

  test("ODI needs a Test nation", () => {
    expect(scopeOf(ev({}))).toEqual({ format: "ODI" });
    expect(scopeOf(ev({ teams: ["UAE", "Canada"] }))).toEqual({ dropped: "ODI without a Test nation" });
  });

  test("first-class by country code", () => {
    const fc = { classCard: "First-class", internationalClassId: "0" };
    expect(scopeOf(ev({ ...fc, teams: ["Northern Districts", "Wellington"], countries: ["NZ", "NZ"], description: "10th Match, Plunket Shield at Napier, Dec 15-18 2026" }))).toEqual({ format: "First-class" });
    expect(scopeOf(ev({ ...fc, teams: ["Mashonaland Eagles", "Matabeleland Tuskers"], countries: ["ZW", "ZW"], description: "3rd Match, Logan Cup at Harare, Dec 15-18 2026" }))).toEqual({ dropped: "first-class outside the four countries" });
  });

  test('first-class by competition when codes are "www"', () => {
    const fc = { classCard: "First-class", internationalClassId: "0", countries: ["www", "www"] as [string, string] };
    expect(scopeOf(ev({ ...fc, teams: ["TBA", "TBA"], description: "Final, Sheffield Shield, Mar 20-24 2027" }))).toEqual({ format: "First-class" });
    expect(scopeOf(ev({ ...fc, teams: ["TBA", "TBA"], description: "Final, Ranji Trophy, Feb 27-Mar 3 2027" }))).toEqual({ dropped: "first-class outside the four countries" });
    expect(scopeOf(ev({ ...fc, teams: ["Karachi Whites", "Lahore Blues"], description: "5th Match, Quaid-e-Azam Trophy at Karachi, Dec 4-7 2026" }))).toEqual({ dropped: "first-class outside the four countries" });
    expect(scopeOf(ev({ ...fc, teams: ["Surrey", "Kent"], description: "5th Match, County Championship Division One at The Oval, Apr 1-4 2027" }))).toEqual({ format: "First-class" });
    expect(scopeOf(ev({ ...fc, teams: ["Galle", "Colombo"], description: "Group A, Major League 4-day Tournament at Colombo, Jan 10-13 2027" }))).toEqual({ format: "First-class" });
  });

  test("first-class by touring side", () => {
    const fc = { classCard: "First-class", internationalClassId: "0", description: "Tour match at Somewhere, Dec 4 2026" };
    expect(scopeOf(ev({ ...fc, teams: ["England Lions", "South Africa A"], countries: ["www", "ZA"] }))).toEqual({ format: "First-class" });
    expect(scopeOf(ev({ ...fc, teams: ["India A", "South Africa A"], countries: ["IN", "ZA"] }))).toEqual({ dropped: "first-class outside the four countries" });
    expect(scopeOf(ev({ ...fc, teams: ["Titans", "Lions"], countries: ["ZA", "ZA"], description: "4-Day Series at Centurion, Dec 4-7 2026" }))).toEqual({ dropped: "first-class outside the four countries" });
    expect(scopeOf(ev({ ...fc, teams: ["Bangladesh A", "Zimbabwe A"], countries: ["BD", "ZW"] }))).toEqual({ dropped: "first-class outside the four countries" });
  });

  test("drops women's by class and by team name", () => {
    expect(scopeOf(ev({ classCard: "Women's Test", internationalClassId: "1" }))).toEqual({ dropped: "women's" });
    expect(scopeOf(ev({ classCard: "ODI", teams: ["India Women", "Sri Lanka Women"] }))).toEqual({ dropped: "women's" });
  });

  test("drops other formats", () => {
    for (const classCard of ["List A", "T20I", "Other OD"]) {
      expect(scopeOf(ev({ classCard, internationalClassId: "0" }))).toEqual({ dropped: "not Test/ODI/first-class" });
    }
  });
});
