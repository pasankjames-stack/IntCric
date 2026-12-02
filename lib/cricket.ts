// The ONE place that talks to the cricket data provider (CricketData.org / cricapi).
// To switch providers, rewrite this file and keep the exported functions the same:
//   getMatches()        -> all matches we care about (live, upcoming, recent)
//   getLiveMatches()    -> live only
//   getUpcomingMatches()-> next 7 days
//   getRecentResults()  -> last 7 days
//   getScorecard(id)    -> full scorecard for one match
//
// Server-only: the API key never reaches the browser.
import "server-only";
import { unstable_cache } from "next/cache";
import type { BattingRow, BowlingRow, Format, Innings, Match, MatchState, Result, Scorecard } from "./types";
import { cleanTeamName, isTestNation, isWomens } from "./teams";
import { isFirstClassSeries } from "./competitions";
import { mockScorecard, mockScores } from "./mock";
import { DAY_MS } from "./time";

// ---- Cache times (seconds). Free tier is ~100 requests/day, so be careful. ----
const LIST_CACHE = 60; // live/upcoming/recent list (one API call powers all three pages)
const LIVE_SCORECARD_CACHE = 60;
const FINISHED_SCORECARD_CACHE = 24 * 60 * 60;

const API_BASE = "https://api.cricapi.com/v1";

function apiKey(): string | undefined {
  return process.env.CRICKET_API_KEY?.trim() || undefined;
}

// The full batting/bowling scorecard ("match_scorecard") is a paid Fantasy API.
// On the free plan we use "match_info", which gives innings totals only.
// If you subscribe, set CRICKET_FULL_SCORECARD=true in Vercel.
function fullScorecard(): boolean {
  return process.env.CRICKET_FULL_SCORECARD?.trim().toLowerCase() === "true";
}

// ---- Raw provider shapes (only the fields we use) ----

export type RawScore = {
  id: string;
  dateTimeGMT: string;
  matchType: string; // "test" | "odi" | "t20" | ...
  status: string;
  ms: string; // "fixture" | "live" | "result"
  t1: string;
  t2: string;
  t1s?: string;
  t2s?: string;
  series?: string;
};

type RawBatting = {
  batsman?: { name?: string };
  "dismissal-text"?: string;
  r?: number;
  b?: number;
  "4s"?: number;
  "6s"?: number;
  sr?: number | string;
};

type RawBowling = {
  bowler?: { name?: string };
  o?: number | string;
  m?: number;
  r?: number;
  w?: number;
  eco?: number | string;
};

type RawInnings = {
  inning?: string;
  batting?: RawBatting[];
  bowling?: RawBowling[];
  extras?: { r?: number; b?: number };
  totals?: { r?: number; w?: number; o?: number };
  fow?: string[]; // not always provided
};

export type RawScorecard = {
  id: string;
  name: string;
  matchType?: string;
  status: string;
  venue?: string;
  dateTimeGMT?: string;
  teams?: string[];
  tossWinner?: string;
  tossChoice?: string;
  matchEnded?: boolean;
  score?: { r?: number; w?: number; o?: number; inning?: string }[];
  scorecard?: RawInnings[];
};

// ---- Fetching ----

async function callApi<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const key = apiKey();
  if (!key) throw new Error("No API key");
  const qs = new URLSearchParams({ apikey: key, ...params });
  const res = await fetch(`${API_BASE}/${path}?${qs}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Cricket API error ${res.status}`);
  const json = await res.json();
  // The API returns 200 with status "failure" for things like the daily limit.
  // Throwing here means the cache keeps serving the last good data.
  if (json.status !== "success") throw new Error(json.reason || "Cricket API request failed");
  return json.data as T;
}

const cachedScores = unstable_cache(() => callApi<RawScore[]>("cricScore"), ["cricScore"], {
  revalidate: LIST_CACHE,
});

const scorecardPath = () => (fullScorecard() ? "match_scorecard" : "match_info");

const cachedLiveScorecard = unstable_cache(
  (id: string, path: string) => callApi<RawScorecard>(path, { id }),
  ["scorecard-live"],
  { revalidate: LIVE_SCORECARD_CACHE },
);

const cachedFinishedScorecard = unstable_cache(
  (id: string, path: string) => callApi<RawScorecard>(path, { id }),
  ["scorecard-final"],
  { revalidate: FINISHED_SCORECARD_CACHE },
);

// ---- Filtering: men's Tests, ODIs involving a Test nation, first-class ----

function classify(raw: { matchType?: string; series?: string; t1: string; t2: string }): Format | null {
  const type = (raw.matchType || "").toLowerCase();
  const series = raw.series || "";
  if (isWomens(series) || isWomens(raw.t1) || isWomens(raw.t2)) return null;

  const t1Nation = isTestNation(raw.t1);
  const t2Nation = isTestNation(raw.t2);

  if (type === "odi") return t1Nation || t2Nation ? "ODI" : null;
  if (type.startsWith("t20") || type === "t10" || type === "list a" || type === "lista") return null;

  // Anything else is (or may be) multi-day.
  if (type === "test" && t1Nation && t2Nation) return "Test";
  if (isFirstClassSeries(series)) return "First-class";
  return null;
}

function toState(ms: string): MatchState {
  if (ms === "live") return "live";
  if (ms === "result") return "result";
  return "upcoming";
}

function toIso(gmt: string): string {
  if (!gmt) return new Date(0).toISOString();
  return /Z|[+-]\d\d:?\d\d$/.test(gmt) ? gmt : `${gmt}Z`;
}

function short(name: string): string | undefined {
  return name.match(/\[(.*?)\]/)?.[1];
}

function normaliseScore(raw: RawScore): Match | null {
  const format = classify(raw);
  if (!format) return null;
  return {
    id: raw.id,
    format,
    state: toState(raw.ms),
    series: raw.series || "",
    startTime: toIso(raw.dateTimeGMT),
    status: raw.status || "",
    teams: [
      { name: cleanTeamName(raw.t1), short: short(raw.t1), score: raw.t1s || undefined },
      { name: cleanTeamName(raw.t2), short: short(raw.t2), score: raw.t2s || undefined },
    ],
  };
}

// ---- Public functions used by pages and API routes ----

export async function getMatches(): Promise<Result<Match[]>> {
  const demo = !apiKey();
  try {
    const raw = demo ? mockScores() : await cachedScores();
    const data = raw.map(normaliseScore).filter((m): m is Match => m !== null);
    return { data, demo };
  } catch (e) {
    return { data: [], demo, error: e instanceof Error ? e.message : "Could not load matches" };
  }
}

const byStart = (a: Match, b: Match) => a.startTime.localeCompare(b.startTime);

export async function getLiveMatches(): Promise<Result<Match[]>> {
  const res = await getMatches();
  return { ...res, data: res.data.filter((m) => m.state === "live").sort(byStart) };
}

export async function getUpcomingMatches(days = 7): Promise<Result<Match[]>> {
  const res = await getMatches();
  const now = Date.now();
  const until = now + days * DAY_MS;
  return {
    ...res,
    data: res.data
      .filter((m) => m.state === "upcoming")
      .filter((m) => {
        const t = new Date(m.startTime).getTime();
        return t >= now - DAY_MS && t <= until;
      })
      .sort(byStart),
  };
}

export async function getRecentResults(days = 7): Promise<Result<Match[]>> {
  const res = await getMatches();
  const now = Date.now();
  return {
    ...res,
    data: res.data
      .filter((m) => m.state === "result")
      .filter((m) => {
        // Multi-day matches finish up to 5 days after they start.
        const extra = m.format === "ODI" ? 0 : 5;
        return new Date(m.startTime).getTime() >= now - (days + extra) * DAY_MS;
      })
      .sort((a, b) => byStart(b, a)),
  };
}

export async function getScorecard(id: string): Promise<Result<Scorecard | null>> {
  const demo = !apiKey();
  try {
    let raw: RawScorecard | undefined;
    if (demo) {
      raw = mockScorecard(id);
    } else {
      // Use the cached match list (no extra API call) to decide how long to cache.
      const list = await getMatches();
      const known = list.data.find((m) => m.id === id);
      const finished = !known || known.state === "result";
      raw = finished ? await cachedFinishedScorecard(id, scorecardPath()) : await cachedLiveScorecard(id, scorecardPath());
    }
    return { data: raw ? normaliseScorecard(raw) : null, demo };
  } catch (e) {
    return { data: null, demo, error: e instanceof Error ? e.message : "Could not load scorecard" };
  }
}

// ---- Scorecard normalising ----

function num(x: unknown): number {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

function inningsTitle(raw: string): string {
  // "New Zealand Inning 1" -> "New Zealand 1st innings"
  const m = raw.match(/^(.*?)\s+Inning\s+(\d+)$/i);
  if (!m) return raw;
  const n = Number(m[2]);
  const ord = n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
  return `${cleanTeamName(m[1])} ${ord} innings`;
}

function normaliseInnings(raw: RawInnings): Innings {
  const batting: BattingRow[] = (raw.batting || []).map((b) => ({
    name: b.batsman?.name || "Unknown",
    dismissal: b["dismissal-text"] || "",
    runs: num(b.r),
    balls: num(b.b),
    fours: num(b["4s"]),
    sixes: num(b["6s"]),
    strikeRate: String(b.sr ?? ""),
  }));
  const bowling: BowlingRow[] = (raw.bowling || []).map((b) => ({
    name: b.bowler?.name || "Unknown",
    overs: String(b.o ?? ""),
    maidens: num(b.m),
    runs: num(b.r),
    wickets: num(b.w),
    economy: String(b.eco ?? ""),
  }));
  const t = raw.totals;
  const total = t && t.r !== undefined ? `${t.r}${t.w !== undefined && t.w < 10 ? `/${t.w}` : ""}${t.o !== undefined ? ` (${t.o} ov)` : ""}` : undefined;
  return {
    title: inningsTitle(raw.inning || ""),
    total,
    extras: raw.extras?.r !== undefined ? String(raw.extras.r) : undefined,
    batting,
    bowling,
    fallOfWickets: raw.fow || [],
  };
}

function normaliseScorecard(raw: RawScorecard): Scorecard {
  const teams = (raw.teams || []).map((name) => {
    const innings = (raw.score || []).filter((s) => (s.inning || "").toLowerCase().startsWith(name.toLowerCase()));
    const score = innings.map((s) => `${s.r}${s.w !== undefined && s.w < 10 ? `/${s.w}` : ""}`).join(" & ");
    return { name: cleanTeamName(name), score: score || undefined };
  });
  const t1 = raw.teams?.[0] || "";
  const t2 = raw.teams?.[1] || "";
  return {
    id: raw.id,
    name: raw.name,
    format: classify({ matchType: raw.matchType, series: raw.name, t1, t2 }) || undefined,
    ended: Boolean(raw.matchEnded),
    status: raw.status,
    venue: raw.venue,
    startTime: raw.dateTimeGMT ? toIso(raw.dateTimeGMT) : undefined,
    toss: raw.tossWinner ? `${cleanTeamName(raw.tossWinner)} chose to ${raw.tossChoice || "bat"}` : undefined,
    teams,
    innings: raw.scorecard?.length ? raw.scorecard.map(normaliseInnings) : summaryInnings(raw),
  };
}

// Free plan: no batting/bowling detail, just each innings' total from "score".
function summaryInnings(raw: RawScorecard): Innings[] {
  return (raw.score || []).map((s) => ({
    title: inningsTitle(s.inning || ""),
    total: `${s.r ?? 0}${s.w !== undefined && s.w < 10 ? `/${s.w}` : ""}${s.o !== undefined ? ` (${s.o} ov)` : ""}`,
    batting: [],
    bowling: [],
    fallOfWickets: [],
  }));
}
