// Mock data, used when CRICKET_API_KEY isn't set.
// It mimics the raw CricketData.org "cricScore" shape, so it goes through
// exactly the same filtering as real data. Dates are relative to "now".

import type { RawScore, RawScorecard } from "./cricket";

const H = 60 * 60 * 1000;
const D = 24 * H;

function at(offsetMs: number): string {
  // CricketData returns GMT without a "Z" suffix.
  return new Date(Date.now() + offsetMs).toISOString().slice(0, 19);
}

export function mockScores(): RawScore[] {
  return [
    // Live
    { id: "mock-nz-sl-test", series: "Sri Lanka tour of New Zealand, 2nd Test", matchType: "test", ms: "live", dateTimeGMT: at(-1.2 * D), t1: "New Zealand [NZ]", t2: "Sri Lanka [SL]", t1s: "342 & 88/2 (24.3)", t2s: "301 (96.1)", status: "Day 2: Stumps - New Zealand lead by 129 runs" },
    { id: "mock-shield", series: "Sheffield Shield 2026-27", matchType: "test", ms: "live", dateTimeGMT: at(-0.3 * D), t1: "Victoria [VIC]", t2: "New South Wales [NSW]", t1s: "211/4 (68)", t2s: "", status: "Day 1: Victoria chose to bat" },
    { id: "mock-sa-pak-odi", series: "Pakistan tour of South Africa, 1st ODI", matchType: "odi", ms: "live", dateTimeGMT: at(-3 * H), t1: "South Africa [SA]", t2: "Pakistan [PAK]", t1s: "287/7 (50)", t2s: "102/3 (19.4)", status: "Pakistan need 186 runs in 182 balls" },

    // Upcoming
    { id: "mock-eng-ind-test", series: "India tour of England, 1st Test", matchType: "test", ms: "fixture", dateTimeGMT: at(2 * D + 3 * H), t1: "England [ENG]", t2: "India [IND]", t1s: "", t2s: "", status: "Match starts at 10:00 local time" },
    { id: "mock-plunket", series: "Plunket Shield 2026-27", matchType: "test", ms: "fixture", dateTimeGMT: at(1 * D), t1: "Wellington [WEL]", t2: "Canterbury [CANT]", t1s: "", t2s: "", status: "Match not started" },
    { id: "mock-ire-sco-odi", series: "Scotland tour of Ireland, 1st ODI", matchType: "odi", ms: "fixture", dateTimeGMT: at(4 * D), t1: "Ireland [IRE]", t2: "Scotland [SCO]", t1s: "", t2s: "", status: "Match not started" },
    { id: "mock-ban-afg-odi", series: "Afghanistan tour of Bangladesh, 2nd ODI", matchType: "odi", ms: "fixture", dateTimeGMT: at(5 * D + 6 * H), t1: "Bangladesh [BAN]", t2: "Afghanistan [AFG]", t1s: "", t2s: "", status: "Match not started" },

    // Results
    { id: "mock-aus-wi-test", series: "West Indies tour of Australia, 1st Test", matchType: "test", ms: "result", dateTimeGMT: at(-6 * D), t1: "Australia [AUS]", t2: "West Indies [WI]", t1s: "412 & 180/3d", t2s: "250 & 198", status: "Australia won by 144 runs" },
    { id: "mock-zim-ban-odi", series: "Zimbabwe tour of Bangladesh, 3rd ODI", matchType: "odi", ms: "result", dateTimeGMT: at(-2 * D), t1: "Bangladesh [BAN]", t2: "Zimbabwe [ZIM]", t1s: "256/8 (50)", t2s: "257/6 (48.2)", status: "Zimbabwe won by 4 wickets" },
    { id: "mock-ranji", series: "Ranji Trophy 2026-27, Elite Group A", matchType: "test", ms: "result", dateTimeGMT: at(-5 * D), t1: "Mumbai [MUM]", t2: "Karnataka [KAR]", t1s: "455", t2s: "210 & 180", status: "Mumbai won by an innings and 65 runs" },

    // These should be filtered OUT (franchise T20, women's)
    { id: "mock-bbl", series: "Big Bash League 2026-27", matchType: "t20", ms: "live", dateTimeGMT: at(-1 * H), t1: "Sydney Sixers [SIX]", t2: "Perth Scorchers [PS]", t1s: "160/5 (18)", t2s: "", status: "Live" },
    { id: "mock-women", series: "New Zealand Women tour of India, 1st ODI", matchType: "odi", ms: "fixture", dateTimeGMT: at(1 * D), t1: "India Women [INDW]", t2: "New Zealand Women [NZW]", t1s: "", t2s: "", status: "Match not started" },
  ];
}

const NZ_BAT = ["Tom Latham", "Devon Conway", "Kane Williamson", "Rachin Ravindra", "Daryl Mitchell", "Tom Blundell", "Glenn Phillips", "Mitchell Santner", "Matt Henry", "Tim Southee", "Will O'Rourke"];
const SL_BAT = ["Pathum Nissanka", "Dimuth Karunaratne", "Kusal Mendis", "Angelo Mathews", "Dinesh Chandimal", "Kamindu Mendis", "Dhananjaya de Silva", "Prabath Jayasuriya", "Asitha Fernando", "Lahiru Kumara", "Vishwa Fernando"];

function battingCard(names: string[], runs: number[], bowlers: string[], notOut: number[]) {
  return runs.map((r, i) => ({
    batsman: { name: names[i] },
    "dismissal-text": notOut.includes(i) ? "not out" : i % 3 === 0 ? `c & b ${bowlers[i % bowlers.length]}` : i % 3 === 1 ? `lbw b ${bowlers[(i + 1) % bowlers.length]}` : `b ${bowlers[(i + 2) % bowlers.length]}`,
    r,
    b: Math.round(r * 1.8 + 6),
    "4s": Math.floor(r / 9),
    "6s": Math.floor(r / 45),
    sr: ((r / (r * 1.8 + 6)) * 100).toFixed(2),
  }));
}

function bowlingCard(names: string[], figures: [number, number, number, number][]) {
  return figures.map(([o, m, r, w], i) => ({
    bowler: { name: names[i] },
    o,
    m,
    r,
    w,
    eco: (r / Math.max(o, 1)).toFixed(2),
  }));
}

export function mockScorecard(id: string): RawScorecard | undefined {
  const s = mockScores().find((m) => m.id === id);
  if (!s) return undefined;

  const t1 = s.t1.replace(/\s*\[.*\]/, "");
  const t2 = s.t2.replace(/\s*\[.*\]/, "");
  const nzSl = id === "mock-nz-sl-test";
  const bat1 = nzSl ? NZ_BAT : NZ_BAT.map((_, i) => `${t1} Player ${i + 1}`);
  const bat2 = nzSl ? SL_BAT : SL_BAT.map((_, i) => `${t2} Player ${i + 1}`);
  const bowl1 = bat2.slice(7).concat(bat2[5]);
  const bowl2 = bat1.slice(7).concat(bat1[4]);

  const scorecard =
    s.ms === "fixture"
      ? []
      : [
          {
            inning: `${t1} Inning 1`,
            batting: battingCard(bat1, [45, 12, 102, 67, 38, 22, 31, 9, 4, 2, 0], bowl1, [9]),
            bowling: bowlingCard(bowl1, [[24, 5, 88, 3], [21.1, 3, 76, 2], [28, 6, 95, 4], [12, 1, 61, 1]]),
            extras: { r: 10 },
            totals: { r: 342, w: 10, o: 85.1 },
            fow: ["1-58 (Conway, 14.2 ov)", "2-71 (Latham, 19.5 ov)", "3-189 (Ravindra, 48.1 ov)", "4-240 (Mitchell, 61.3 ov)", "5-262 (Blundell, 67.4 ov)", "6-301 (Williamson, 74.2 ov)", "7-322 (Phillips, 79.1 ov)", "8-336 (Henry, 82.5 ov)", "9-340 (Santner, 84.3 ov)", "10-342 (O'Rourke, 85.1 ov)"].map((x) => (nzSl ? x : x.replace(/\(.*?,/, "("))),
          },
          {
            inning: `${t2} Inning 1`,
            batting: battingCard(bat2, [78, 5, 54, 41, 33, 48, 12, 8, 6, 3, 1], bowl2, [10]),
            bowling: bowlingCard(bowl2, [[22, 6, 64, 3], [20.1, 4, 70, 4], [30, 7, 88, 2], [24, 5, 71, 1]]),
            extras: { r: 12 },
            totals: { r: 301, w: 10, o: 96.1 },
          },
        ];

  return {
    id: s.id,
    name: `${t1} vs ${t2}, ${s.series}`,
    matchType: s.matchType,
    status: s.status,
    venue: nzSl ? "Basin Reserve, Wellington" : "Mock Ground",
    dateTimeGMT: s.dateTimeGMT,
    teams: [t1, t2],
    tossWinner: t1,
    tossChoice: "bat",
    matchEnded: s.ms === "result",
    score: [],
    scorecard,
  };
}
