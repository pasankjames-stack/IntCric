import { describe, expect, test } from "vitest";
import { isScorepanel, parseScorepanel } from "./espnMatch";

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

  test("decodes HTML entities in text ESPN sends", () => {
    const sample = {
      scores: [{ events: [{
        id: "1", leagueId: "2", date: "2026-12-17T04:30Z",
        description: "Final, Trinidad &amp; Tobago v Barbados at Port of Spain",
        status: { type: { state: "post", description: "Result" }, summary: "Colts CC won by an inns &amp; 25 runs" },
        competitions: [{
          class: { generalClassCard: "First-class" },
          venue: { fullName: "Queen&#39;s Park Oval" },
          competitors: [{ team: { displayName: "Trinidad &amp; Tobago" } }, { team: { displayName: "Barbados" } }],
        }],
      }] }],
    };
    expect(parseScorepanel(sample)[0]).toMatchObject({
      description: "Final, Trinidad & Tobago v Barbados at Port of Spain",
      summary: "Colts CC won by an inns & 25 runs",
      venue: "Queen's Park Oval",
      teams: ["Trinidad & Tobago", "Barbados"],
    });
  });

  test("ignores malformed input", () => {
    expect(parseScorepanel(null)).toEqual([]);
    expect(parseScorepanel({ scores: [{ events: [{ id: "x" }] }] })).toEqual([]);
  });

  test("reads country codes and end date", () => {
    const sample = {
      scores: [
        {
          events: [
            {
              id: "5",
              leagueId: "8",
              description: "10th Match, Plunket Shield at Napier, Dec 15-18 2026",
              date: "2026-12-15T21:00Z",
              status: { type: { state: "pre" } },
              competitions: [
                {
                  endDate: "2026-12-18T04:00Z",
                  class: { internationalClassId: "0", generalClassCard: "First-class" },
                  competitors: [{ team: { displayName: "Central Districts", countryCode: "NZ" } }, { team: { displayName: "TBA" } }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(parseScorepanel(sample)[0]).toMatchObject({ countries: ["NZ", ""], endDate: "2026-12-18T04:00Z" });
  });
});

describe("isScorepanel", () => {
  test("needs an array scores", () => {
    expect(isScorepanel({ scores: [] })).toBe(true);
    expect(isScorepanel({ scores: "x" })).toBe(false);
    expect(isScorepanel({})).toBe(false);
    expect(isScorepanel(null)).toBe(false);
    expect(isScorepanel("<html>")).toBe(false);
  });
});
