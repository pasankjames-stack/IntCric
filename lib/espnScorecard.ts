// Turns an ESPN match summary (site.web.api.espn.com .../cricket/<league>/summary?event=<id>)
// into our scorecard types. Pure, so it's unit-tested against a real (trimmed) response in
// espnScorecard.test.ts. The data layout is described at the end of
// docs/superpowers/plans/2026-12-04-in-app-scorecard.md ("Observed ESPN shapes").
import type { BattingRow, BowlingRow, Innings, TeamScore } from "./types";

// Just the match header: state, status and every innings' total. Used for live cards.
export type EspnHeader = {
  state: "pre" | "in" | "post";
  statusText?: string; // "Stumps"
  summary?: string; // "West Aust trail by 177 runs"
  session?: string; // "Day 2"
  teams: TeamScore[]; // every innings, as in mapSummary ("405 (96.4)", "228/4 (69.3)")
};

export type EspnScorecard = {
  innings: Innings[]; // in match order (1st innings first)
  teams: TeamScore[]; // header scores, e.g. "342 & 88/2 (24.3)"
  toss?: string; // "New South Wales, elected to bat first"
  closeOfPlay?: string; // latest close-of-play note
  link?: string; // ESPN's own page for the match
  venue?: string; // "Sydney Cricket Ground"
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" ? (x as Obj) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string => (typeof x === "string" ? x : typeof x === "number" ? String(x) : "");
const num = (x: unknown): number => {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
};
// ESPN stats come as { categories: [{ stats: { name: value } }] } (value as string).
// The raw API sends stats as a list of { name, displayValue }; accept both.
const statsOf = (entry: Obj): Record<string, string> => {
  const raw = obj(arr(obj(entry.statistics).categories)[0]).stats;
  if (Array.isArray(raw)) return Object.fromEntries(raw.map((s) => [str(obj(s).name), str(obj(s).displayValue)]));
  return Object.fromEntries(Object.entries(obj(raw)).map(([k, v]) => [k, str(v)]));
};

const decode = (s: string) =>
  s
    .replace(/&dagger;/g, "†")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

type InningsTotal = { period: number; team: string; runs: number; wickets: number; overs: string; declared: boolean; stats: Record<string, string>; fow: unknown[] };

// The live API nests the match under header.competitions[0]; trimmed copies have it on
// header itself. Accept both.
export function headerMatch(summary: Obj): Obj {
  const header = obj(summary.header);
  const comp = obj(arr(header.competitions)[0]);
  return arr(comp.competitors).length ? comp : header;
}

function inningsTotals(summary: Obj): InningsTotal[] {
  const competitors = arr(headerMatch(summary).competitors);
  return competitors
    .flatMap((c) =>
      arr(obj(c).linescores)
        .map(obj)
        .filter((l) => l.isBatting === true)
        .map((l) => ({
          period: num(l.period),
          team: str(obj(obj(c).team).displayName),
          runs: num(l.runs),
          wickets: num(l.wickets),
          overs: str(l.overs),
          declared: /dec/i.test(str(l.description)),
          stats: statsOf(l),
          fow: arr(l.fow),
        })),
    )
    .filter((t) => t.period > 0 && t.team)
    .sort((a, b) => a.period - b.period);
}

const runsText = (t: { runs: number; wickets: number; declared: boolean }) =>
  `${t.runs}${t.wickets < 10 ? `/${t.wickets}` : ""}${t.declared ? "d" : ""}`;

function extrasText(stats: Record<string, string>): string | undefined {
  if (!stats.extras) return undefined;
  const parts = [
    ["b", stats.byes],
    ["lb", stats.legbyes],
    ["w", stats.wides],
    ["nb", stats.noballs],
    ["pen", stats.penalties],
  ]
    .filter(([, v]) => v && v !== "0")
    .map(([k, v]) => `${k} ${v}`);
  return parts.length ? `${stats.extras} (${parts.join(", ")})` : stats.extras;
}

// Header scores: each side's innings joined, overs on its latest innings ("342 & 88/2 (24.3)").
function teamScores(names: string[], totals: InningsTotal[]): TeamScore[] {
  return names.map((name) => {
    const mine = totals.filter((t) => t.team === name);
    const score = mine.map((t, i) => (i === mine.length - 1 ? `${runsText(t)} (${t.overs})` : runsText(t))).join(" & ");
    return score ? { name, score } : { name };
  });
}

export function mapSummaryHeader(json: unknown): EspnHeader | undefined {
  const summary = obj(json);
  const match = headerMatch(summary);
  const status = obj(match.status);
  const state = str(obj(status.type).state);
  if (state !== "pre" && state !== "in" && state !== "post") return undefined;
  const names = arr(match.competitors).map((c) => str(obj(obj(c).team).displayName));
  if (names.length !== 2 || names.some((n) => !n)) return undefined;
  const header: EspnHeader = { state, teams: teamScores(names, inningsTotals(summary)) };
  const statusText = str(obj(status.type).description);
  const summaryText = str(status.summary);
  const session = str(status.session);
  if (statusText) header.statusText = statusText;
  if (summaryText) header.summary = summaryText;
  if (session) header.session = session;
  return header;
}

// How the batter got out. ESPN now sends it under statistics.batting; older summaries had it on the entry.
function dismissalOf(e: Obj): string {
  const now = str(obj(obj(obj(e.statistics).batting).outDetails).shortText);
  const before = str(obj(obj(e.batting).outDetails).shortText);
  return decode(now || before).trim();
}

export function mapSummary(json: unknown, link?: string): EspnScorecard | undefined {
  const summary = obj(json);
  const rosters = arr(summary.rosters).map(obj);
  const totals = inningsTotals(summary);
  if (rosters.length !== 2 || totals.length === 0) return undefined;

  const players = rosters.flatMap((r) =>
    arr(r.roster).map((p) => ({ team: str(obj(r.team).displayName), name: str(obj(obj(p).athlete).displayName), linescores: arr(obj(p).linescores).map(obj) })),
  );
  // All of a player's entries for one innings. Batting and bowling are recognised from the
  // figures themselves, not from where the entry sits or optional markers.
  const entriesFor = (linescores: Obj[], period: number) => arr(linescores.find((l) => num(l.period) === period)?.linescores).map(obj);
  const battingEntry = (linescores: Obj[], period: number) => entriesFor(linescores, period).find((e) => statsOf(e).batted === "1");
  const bowlingEntry = (linescores: Obj[], period: number) =>
    entriesFor(linescores, period).find((e) => {
      const s = statsOf(e);
      return s.conceded !== undefined && (num(s.balls) > 0 || Number.parseFloat(s.overs ?? "0") > 0);
    });

  const teamInningsCount = new Map<string, number>();
  const innings: Innings[] = totals.map((t) => {
    const n = (teamInningsCount.get(t.team) ?? 0) + 1;
    teamInningsCount.set(t.team, n);

    const batting: (BattingRow & { order: number })[] = players
      .filter((p) => p.team === t.team)
      .flatMap((p) => {
        const e = battingEntry(p.linescores, t.period);
        if (!e) return [];
        const s = statsOf(e);
        return [
          {
            order: num(s.battingPosition),
            name: p.name,
            dismissal: dismissalOf(e) || (s.notouts === "1" ? "not out" : ""),
            runs: num(s.runs),
            balls: num(s.ballsFaced),
            fours: num(s.fours),
            sixes: num(s.sixes),
            strikeRate: s.strikeRate ?? "",
          },
        ];
      })
      .sort((a, b) => a.order - b.order);

    const bowling: (BowlingRow & { order: number })[] = players
      .filter((p) => p.team !== t.team)
      .flatMap((p) => {
        const e = bowlingEntry(p.linescores, t.period);
        if (!e) return [];
        const s = statsOf(e);
        return [
          {
            order: num(obj(e.bowling).order) || num(s.bowlingPosition),
            name: p.name,
            overs: s.overs ?? "",
            maidens: num(s.maidens),
            runs: num(s.conceded),
            wickets: num(s.wickets),
            economy: s.economyRate ?? "",
          },
        ];
      })
      .sort((a, b) => a.order - b.order);

    const fallOfWickets = t.fow.map(obj).map((f) => {
      const who = str(obj(f.athlete).shortName) || str(obj(f.athlete).displayName);
      return `${num(f.wicketNumber)}-${num(f.runs)} (${who}, ${str(f.wicketOver)} ov)`;
    });

    return {
      title: `${t.team} ${ordinal(n)} innings`,
      total: `${runsText(t)} (${t.overs} ov)`,
      extras: extrasText(t.stats),
      batting: batting.map(({ order: _order, ...row }) => row),
      bowling: bowling.map(({ order: _order, ...row }) => row),
      fallOfWickets,
    };
  });

  if (!innings.some((i) => i.batting.length > 0)) return undefined;

  const teams = teamScores(
    rosters.map((r) => str(obj(r.team).displayName)),
    totals,
  );

  const notes = arr(summary.notes).map(obj);
  const toss = notes.find((n) => n.type === "toss");
  const closeOfPlay = notes.filter((n) => n.type === "closeofplay").pop();

  const result: EspnScorecard = { innings, teams };
  if (toss) result.toss = decode(str(toss.text)).replace(/\s+,/g, ",");
  if (closeOfPlay) result.closeOfPlay = decode(str(closeOfPlay.text));
  if (link) result.link = link;
  const venue = str(obj(obj(summary.gameInfo).venue).fullName) || str(obj(headerMatch(summary).venue).fullName);
  if (venue) result.venue = venue;
  return result;
}
