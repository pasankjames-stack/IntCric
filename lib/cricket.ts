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
// "currentMatches" gives live and just-finished matches with every innings, so it drives
// the live scores. "cricScore" is the full fixtures/results list and changes slowly.
const CURRENT_CACHE = 60;
const FIXTURES_CACHE = 10 * 60;
const LIVE_SCORECARD_CACHE = 60;
const FINISHED_SCORECARD_CACHE = 24 * 60 * 60;

// CRICKET_API_BASE is only for testing against a fake server.
const API_BASE = process.env.CRICKET_API_BASE || "https://api.cricapi.com/v1";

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
  matchStarted?: boolean;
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
  revalidate: FIXTURES_CACHE,
});

const cachedCurrent = unstable_cache(
  () => callApi<RawScorecard[]>("currentMatches", { offset: "0" }),
  ["currentMatches"],
  { revalidate: CURRENT_CACHE },
);

const scorecardPath = () => (fullScorecard() ? "match_scorecard" : "match_info");

const cachedLiveScorecard = unstable_cache(
  (id: string, path: string) => callApi<RawScorecard>(path, { id }),
  ["scorecard-live"],
  { revalidate: LIVE_SCORECARD_CACHE },
);

// A finished match never changes, so its innings are looked up once and kept 14 days.
const cachedFinalInfo = unstable_cache(
  (id: string) => callApi<RawScorecard>("match_info", { id }),
  ["final-info"],
  { revalidate: 14 * 24 * 60 * 60 },
);

// Fill in every innings for finished Tests and first-class matches that only have
// the latest score (e.g. they finished before we saw them in currentMatches).
// Costs one API request per match, once.
async function fillMissingInnings(matches: Match[]): Promise<Match[]> {
  const filled = await Promise.all(
    matches.map(async (m) => {
      if (m.state !== "result" || m.format === "ODI" || m.allInnings) return m;
      try {
        return withInnings(m, await cachedFinalInfo(m.id));
      } catch {
        return m; // e.g. daily limit reached: keep the single scores for now
      }
    }),
  );
  return filled.filter((m): m is Match => m !== null);
}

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
  if (/t20|t10|list|one.?day|\bodi/.test(type)) return null;

  // Anything else is (or may be) multi-day.
  if (type === "test" && t1Nation && t2Nation) return "Test";
  if (isFirstClassSeries(series) && !LIMITED_OVERS_NAME.test(series)) return "First-class";
  return null;
}

// Tour series often mix formats, so only first-class matches are checked against this.
const LIMITED_OVERS_NAME = /one-?day|list[- ]?a\b|50[- ]over|\bt20|twenty20/i;

// A finished first-class match always has at least one side batting twice (or a draw).
// A finished "won by" result with one innings each was really a one-day game.
function looksOneDay(status: string, inningsPerTeam: number[]): boolean {
  return /won by/i.test(status) && inningsPerTeam.every((n) => n <= 1);
}

// Fallback when we only have cricScore's single score per side: both under 50 overs.
function looksOneDayFromScores(status: string, scores: (string | undefined)[]): boolean {
  if (!/won by/i.test(status) || scores.some((s) => !s || s.includes("&"))) return false;
  return scores.every((s) => {
    const overs = Number(s!.match(/\(([\d.]+)\)/)?.[1]);
    return Number.isFinite(overs) && overs <= 50;
  });
}

// ---- Innings-by-innings scores ("342 & 215/8 (64.2)") ----

type RawInningsScore = { r?: number; w?: number; o?: number; inning?: string };

function inningsFor(team: string, score: RawInningsScore[]): RawInningsScore[] {
  const name = cleanTeamName(team).toLowerCase();
  return score.filter((s) => {
    const m = (s.inning || "").match(/^(.*?)\s+inning\s*\d+/i);
    return m ? cleanTeamName(m[1]).toLowerCase() === name : false;
  });
}

function formatInnings(list: RawInningsScore[]): string | undefined {
  if (list.length === 0) return undefined;
  return list
    .map((s, i) => {
      const runs = `${s.r ?? 0}${s.w !== undefined && s.w < 10 ? `/${s.w}` : ""}`;
      // Overs only on the team's latest innings, to keep it readable.
      return i === list.length - 1 && s.o !== undefined ? `${runs} (${s.o})` : runs;
    })
    .join(" & ");
}

function stateFrom(raw: RawScorecard): MatchState {
  if (raw.matchEnded) return "result";
  if (raw.matchStarted) return "live";
  return "upcoming";
}

// currentMatches names look like "New Zealand vs Sri Lanka, 2nd Test, Sri Lanka tour of New Zealand, 2026".
function seriesFromName(name: string): string {
  return name.split(",").slice(1).join(",").trim() || name;
}

// Overlay full innings data from currentMatches onto a match from the fixtures list.
function withInnings(match: Match, cur: RawScorecard): Match | null {
  const score = cur.score || [];
  const counts = match.teams.map((t) => inningsFor(t.name, score).length);
  const state = stateFrom(cur);
  if (match.format === "First-class" && state === "result" && looksOneDay(cur.status || match.status, counts)) return null;
  return {
    ...match,
    state,
    status: cur.status || match.status,
    allInnings: score.length > 0,
    teams: match.teams.map((t) => ({ ...t, score: formatInnings(inningsFor(t.name, score)) ?? t.score })) as Match["teams"],
  };
}

// Once a match has finished, currentMatches soon drops it, and cricScore only has one
// score per side. So we remember the full innings for finished matches in the server
// cache (no extra API calls). Throwing means "nothing stored" and isn't cached.
const REMEMBER_FOR = 14 * 24 * 60 * 60;

async function rememberedTeams(id: string, teams?: Match["teams"]): Promise<Match["teams"] | undefined> {
  try {
    return await unstable_cache(
      async () => {
        if (!teams) throw new Error("not stored");
        return teams;
      },
      ["innings", id],
      { revalidate: REMEMBER_FOR },
    )();
  } catch {
    return undefined;
  }
}

function fromCurrent(cur: RawScorecard): Match | null {
  const [t1 = "", t2 = ""] = cur.teams || [];
  const series = seriesFromName(cur.name || "");
  const format = classify({ matchType: cur.matchType, series: `${cur.name} ${series}`, t1, t2 });
  if (!format) return null;
  const base: Match = {
    id: cur.id,
    format,
    state: stateFrom(cur),
    series,
    startTime: toIso(cur.dateTimeGMT || ""),
    status: cur.status || "",
    teams: [{ name: cleanTeamName(t1) }, { name: cleanTeamName(t2) }],
    providerType: cur.matchType,
  };
  return withInnings(base, cur);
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
  if (format === "First-class" && raw.ms === "result" && looksOneDayFromScores(raw.status, [raw.t1s, raw.t2s])) return null;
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
    providerType: raw.matchType,
  };
}

// ---- Public functions used by pages and API routes ----

export async function getMatches(): Promise<Result<Match[]>> {
  const demo = !apiKey();
  if (demo) {
    return { data: mockScores().map(normaliseScore).filter((m): m is Match => m !== null), demo };
  }

  // Two calls, each cached. If one fails we still show what the other gives us.
  const [list, current] = await Promise.allSettled([cachedScores(), cachedCurrent()]);
  if (list.status === "rejected" && current.status === "rejected") {
    const e = list.reason;
    return { data: [], demo, error: e instanceof Error ? e.message : "Could not load matches" };
  }

  const currentById = new Map((current.status === "fulfilled" ? current.value : []).map((c) => [c.id, c]));
  const data: Match[] = [];
  const seen = new Set<string>();

  for (const raw of list.status === "fulfilled" ? list.value : []) {
    seen.add(raw.id);
    const match = normaliseScore(raw);
    if (!match) continue;
    const cur = currentById.get(raw.id);
    const merged = cur ? withInnings(match, cur) : match;
    if (merged) data.push(merged);
  }

  // Matches that are in currentMatches but not (yet) in the fixtures list.
  for (const cur of currentById.values()) {
    if (seen.has(cur.id)) continue;
    const match = fromCurrent(cur);
    if (match) data.push(match);
  }

  // Finished multi-day matches: store their innings while we have them, and fill them
  // back in once currentMatches has dropped the match.
  await Promise.all(
    data
      .filter((m) => m.state === "result" && m.format !== "ODI")
      .map(async (m) => {
        const stored = await rememberedTeams(m.id, currentById.has(m.id) ? m.teams : undefined);
        if (stored && !currentById.has(m.id)) {
          m.teams = stored;
          m.allInnings = true;
        }
      }),
  );
  return { data, demo };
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
  const recent = res.data
    .filter((m) => m.state === "result")
    .filter((m) => {
      // Multi-day matches finish up to 5 days after they start.
      const extra = m.format === "ODI" ? 0 : 5;
      return new Date(m.startTime).getTime() >= now - (days + extra) * DAY_MS;
    })
    .sort((a, b) => byStart(b, a));
  return { ...res, data: res.demo ? recent : await fillMissingInnings(recent) };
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

// ---- Diagnostics (/api/debug): why each match from the provider was kept or dropped ----

export type DebugRow = {
  source: "cricScore" | "currentMatches";
  id: string;
  name: string;
  matchType: string;
  state: string;
  start: string;
  scores: string;
  decision: string;
};

export async function getDebugInfo(): Promise<{ error?: string; rows: DebugRow[] }> {
  if (!apiKey()) return { error: "No API key set (demo mode)", rows: [] };
  const [list, current] = await Promise.allSettled([cachedScores(), cachedCurrent()]);
  const errors = [list, current].filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason));
  const shown = new Set((await getMatches()).data.map((m) => m.id));
  const rows: DebugRow[] = [];

  for (const raw of list.status === "fulfilled" ? list.value : []) {
    const format = classify(raw);
    rows.push({
      source: "cricScore",
      id: raw.id,
      name: `${raw.t1} v ${raw.t2} — ${raw.series ?? ""}`,
      matchType: raw.matchType,
      state: raw.ms,
      start: raw.dateTimeGMT,
      scores: `${raw.t1s ?? ""} | ${raw.t2s ?? ""}`,
      decision: !format ? "dropped: not a men's Test/ODI/first-class match" : shown.has(raw.id) ? `kept as ${format}` : "dropped: looks like a one-day game",
    });
  }
  for (const cur of current.status === "fulfilled" ? current.value : []) {
    const [t1 = "", t2 = ""] = cur.teams || [];
    const format = classify({ matchType: cur.matchType, series: `${cur.name} ${seriesFromName(cur.name || "")}`, t1, t2 });
    rows.push({
      source: "currentMatches",
      id: cur.id,
      name: cur.name,
      matchType: cur.matchType ?? "",
      state: cur.matchEnded ? "ended" : cur.matchStarted ? "started" : "not started",
      start: cur.dateTimeGMT ?? "",
      scores: (cur.score || []).map((s) => `${s.inning}: ${s.r}/${s.w} (${s.o})`).join("; "),
      decision: !format ? "dropped: not a men's Test/ODI/first-class match" : shown.has(cur.id) ? `kept as ${format}` : "dropped: looks like a one-day game",
    });
  }
  return { error: errors.join("; ") || undefined, rows };
}
