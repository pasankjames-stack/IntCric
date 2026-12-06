// The ONE place that talks to the cricket data provider (CricketData.org / cricapi).
// To switch providers, rewrite this file and keep the exported functions the same:
//   getMatches()        -> all matches we care about (live, upcoming, recent)
//   getLiveMatches()    -> live only
//   getUpcomingMatches()-> next 4 months
//   getRecentResults()  -> last 14 days
//   getScorecard(id)    -> full scorecard for one match
//
// Server-only: the API key never reaches the browser.
import "server-only";
import { unstable_cache } from "next/cache";
import type { BattingRow, BowlingRow, Format, Innings, Match, MatchState, Result, Scorecard } from "./types";
import { TEST_NATIONS, cleanTeamName, isTestNation, isWomens } from "./teams";
import { isFirstClassSeries, isTourSeries } from "./competitions";
import { mockScorecard, mockScores } from "./mock";
import { DAY_MS } from "./time";
import { matchLabel } from "./matchText";
import { freshenLiveMatches } from "./espnLive";
import type { LiveOutcome } from "./liveOverlay";

// ---- Cache times (seconds). Free tier is ~100 requests/day, so be careful. ----
// "currentMatches" gives live and just-finished matches with every innings, so it drives
// the live scores. "cricScore" is the full fixtures/results list and changes slowly, so it
// only refreshes every 8 hours (live scores and results still come from currentMatches).
// Live scores refresh every 2 minutes (pages auto-refresh at the same pace). Change
// both this and LIVE_REFRESH_SECONDS in app/page.tsx together.
const CURRENT_CACHE = 120;
const FIXTURES_CACHE = 8 * 60 * 60;
const LIVE_SCORECARD_CACHE = 120;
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

// Every response also carries "info" with today's request count and the daily limit.
type ApiInfo = { hitsToday?: number; hitsUsed?: number; hitsLimit?: number };

// keepFor: for calls made outside unstable_cache (the occasional lookups of
// slow-changing data), how long the response may be saved. Ready-made pages can't make
// unsaved requests while they rebuild, so those calls must pass this.
async function callApi<T>(path: string, params: Record<string, string> = {}, keepFor?: number): Promise<T> {
  return (await callApiWithInfo<T>(path, params, keepFor)).data;
}

async function callApiWithInfo<T>(
  path: string,
  params: Record<string, string> = {},
  keepFor?: number,
): Promise<{ data: T; info?: ApiInfo }> {
  if (keepFor) {
    // Saved via unstable_cache rather than the fetch cache, so error replies
    // ("Blocked", daily limit) are never saved: a thrown error isn't cached.
    return unstable_cache(() => fetchApi<T>(path, params), ["api-call", path, JSON.stringify(params)], {
      revalidate: keepFor,
    })();
  }
  return fetchApi<T>(path, params);
}

// Identical requests already on their way (e.g. several pages built at once) are shared
// instead of being sent again.
const inFlightRequests = new Map<string, Promise<{ data: unknown; info?: ApiInfo }>>();

function fetchApi<T>(path: string, params: Record<string, string>): Promise<{ data: T; info?: ApiInfo }> {
  const id = `${path}?${new URLSearchParams(params)}`;
  let request = inFlightRequests.get(id);
  if (!request) {
    request = sendApiRequest(path, params).finally(() => inFlightRequests.delete(id));
    inFlightRequests.set(id, request);
  }
  return request as Promise<{ data: T; info?: ApiInfo }>;
}

async function sendApiRequest(path: string, params: Record<string, string>): Promise<{ data: unknown; info?: ApiInfo }> {
  const key = apiKey();
  if (!key) throw new Error("No API key");
  // CricketData blocks the key for a while after too many requests. Don't keep knocking.
  if (await isBlocked()) throw new Error(BLOCKED_MESSAGE);
  const qs = new URLSearchParams({ apikey: key, ...params });
  const res = await fetch(`${API_BASE}/${path}?${qs}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Cricket API error ${res.status}`);
  const json = await res.json();
  // The API returns 200 with status "failure" for things like the daily limit.
  // Throwing here means the cache keeps serving the last good data.
  if (json.status !== "success") {
    const reason = String(json.reason || "Cricket API request failed");
    if (/block|limit|exceed|hits/i.test(reason)) {
      await markBlocked();
      throw new Error(BLOCKED_MESSAGE);
    }
    throw new Error(reason);
  }
  return { data: json.data, info: json.info };
}

// ---- Protecting the free plan ----

const BLOCK_MINUTES = 15;
const BLOCKED_MESSAGE = "CricketData has paused requests for a few minutes (too many, or today's limit reached). Showing the last saved data.";

// A tiny write-once store in the server cache (shared by all visitors, no API cost).
// Reading without a value returns what was stored, or undefined.
async function stored<T>(key: string[], ttlSeconds: number, value?: T): Promise<T | undefined> {
  try {
    return await unstable_cache(
      async () => {
        if (value === undefined) throw new Error("nothing stored");
        return value;
      },
      key,
      { revalidate: ttlSeconds },
    )();
  } catch {
    return undefined;
  }
}

let blockedUntilHere = 0; // fast path for this server instance
const blockWindow = () => Math.floor(Date.now() / (BLOCK_MINUTES * 60_000));

let notBlockedUntil = 0; // "not blocked" is trusted for 20s, to avoid re-checking every request

async function isBlocked(): Promise<boolean> {
  if (Date.now() < blockedUntilHere) return true;
  if (Date.now() < notBlockedUntil) return false;
  const w = blockWindow();
  const untils = await Promise.all([w, w - 1].map((x) => stored<number>(["api-blocked", String(x)], BLOCK_MINUTES * 120)));
  const until = Math.max(0, ...untils.map((u) => u ?? 0));
  if (until > Date.now()) blockedUntilHere = until;
  else notBlockedUntil = Date.now() + 20_000;
  return until > Date.now();
}

async function markBlocked(): Promise<void> {
  notBlockedUntil = 0;
  blockedUntilHere = Date.now() + BLOCK_MINUTES * 60_000;
  await stored(["api-blocked", String(blockWindow())], BLOCK_MINUTES * 120, blockedUntilHere);
}

// Each page load may make at most this many *new* requests for slow-changing data
// (series lists, older results, unlabelled matches). Everything fetched is stored, so
// long lists fill in over a few visits instead of in one burst.
const NEW_REQUESTS_PER_LOAD = 3;
type Budget = { left: number; skipped?: boolean }; // skipped: something wasn't fetched for lack of budget
const newBudget = (): Budget => ({ left: NEW_REQUESTS_PER_LOAD });

// Stored data for the current period; otherwise fetch it if the budget allows; otherwise
// fall back to the previous period's copy so nothing disappears while refreshing.
async function budgeted<T>(name: string, id: string, periodSeconds: number, budget: Budget, fetcher: () => Promise<T>): Promise<T | undefined> {
  const period = Math.floor(Date.now() / (periodSeconds * 1000));
  const ttl = periodSeconds * 2;
  const current = await stored<T>([name, id, String(period)], ttl);
  if (current !== undefined) return current;
  if (budget.left > 0) {
    budget.left--;
    try {
      const value = await fetcher();
      await stored([name, id, String(period)], ttl, value);
      return value;
    } catch {
      // fall through to the previous copy
    }
  }
  budget.skipped = true;
  return stored<T>([name, id, String(period - 1)], ttl);
}

// If the same data is already being fetched (e.g. several pages built at once), wait for
// that instead of making another CricketData request.
function shareInFlight<T>(fn: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    inFlight ??= fn().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}

// fetchedAt is saved with each list (the real fetch time), so the Live page can tell how
// old a score is even when a copy is kept because CricketData couldn't be reached.
const cachedScoresWithTime = shareInFlight(
  unstable_cache(async () => ({ data: await callApi<RawScore[]>("cricScore"), fetchedAt: Date.now() }), ["cricScore-v2"], {
    revalidate: FIXTURES_CACHE,
  }),
);
const cachedScores = async () => (await cachedScoresWithTime()).data;

// Keeps the response's "info" too, which is where the daily usage figures come from.
const cachedCurrentWithInfo = shareInFlight(
  unstable_cache(async () => ({ ...(await callApiWithInfo<RawScorecard[]>("currentMatches", { offset: "0" })), fetchedAt: Date.now() }), ["currentMatches-info-v2"], {
    revalidate: CURRENT_CACHE,
  }),
);

const cachedCurrent = async () => (await cachedCurrentWithInfo()).data;

export type ApiUsage = { used: number; limit: number };

// Today's API usage, as reported with the latest live-scores response (at most a
// minute old). Costs no extra requests. undefined in demo mode or if not reported.
export async function getApiUsage(): Promise<ApiUsage | undefined> {
  if (!apiKey()) return undefined;
  try {
    const { info } = await cachedCurrentWithInfo();
    const used = Number(info?.hitsToday ?? info?.hitsUsed);
    const limit = Number(info?.hitsLimit);
    if (!Number.isFinite(used)) return undefined;
    return { used, limit: Number.isFinite(limit) && limit > 0 ? limit : 100 };
  } catch {
    return undefined;
  }
}

const scorecardPath = () => (fullScorecard() ? "match_scorecard" : "match_info");

const cachedLiveScorecard = unstable_cache(
  (id: string, path: string) => callApi<RawScorecard>(path, { id }),
  ["scorecard-live"],
  { revalidate: LIVE_SCORECARD_CACHE },
);

// Looked up once a day for matches with a blank match type, to read the full name.
async function resolveBlankFormat(raw: RawScore, cur?: RawScorecard, budget: Budget = { left: 0 }): Promise<Format | null> {
  const fromNames = formatFromName(`${raw.series ?? ""} ${cur?.name ?? ""}`, raw.t1, raw.t2);
  if (fromNames !== undefined) return fromNames;
  const fromScores = formatFromScores([raw.t1s, raw.t2s], raw.ms === "result", raw.t1, raw.t2);
  if (fromScores) return fromScores;
  try {
    const info = await budgeted("type-info", raw.id, 24 * 60 * 60, budget, () => callApi<RawScorecard>("match_info", { id: raw.id }, 24 * 60 * 60));
    if (!info) return null;
    const type = (info.matchType || "").toLowerCase();
    if (type) return classify({ matchType: type, series: raw.series, t1: raw.t1, t2: raw.t2 });
    return formatFromName(info.name || "", raw.t1, raw.t2) ?? null;
  } catch {
    return null;
  }
}

// Fill in every innings for finished matches that only have the latest score (or no
// score at all, e.g. older results from the series lists). One match_info request per
// match, once: the result is remembered. Only a few new lookups happen per page load
// (see NEW_REQUESTS_PER_LOAD); the rest fill in on later visits.
async function fillMissingInnings(matches: Match[]): Promise<Match[]> {
  const needs = (m: Match) => m.state === "result" && !m.allInnings && (m.format !== "ODI" || m.teams.every((t) => !t.score));
  const storedTeams = await Promise.all(matches.map((m) => (needs(m) ? rememberedTeams(m.id) : undefined)));
  const budget = newBudget();
  const filled = await Promise.all(
    matches.map(async (m, i) => {
      if (!needs(m)) return m;
      const teams = storedTeams[i];
      if (teams) return { ...m, teams, allInnings: true };
      if (budget.left <= 0) return m;
      budget.left--;
      try {
        const info = await callApi<RawScorecard>("match_info", { id: m.id }, 24 * 60 * 60);
        const result = withInnings(m, info);
        if (result && result.allInnings) await rememberedTeams(m.id, result.teams);
        return result ? { ...result, status: info.status || m.status } : null;
      } catch {
        return m; // e.g. blocked or limit reached: try again on a later visit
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

// Some matches arrive with a blank match type (the NZ v India Test did). For those we
// work out the format from the name, then the scores. undefined = still can't tell.
function isBlankCandidate(raw: { matchType?: string; series?: string; t1: string; t2: string }): boolean {
  if (raw.matchType && raw.matchType.trim()) return false;
  if (isWomens(raw.series || "") || isWomens(raw.t1) || isWomens(raw.t2)) return false;
  return isTestNation(raw.t1) || isTestNation(raw.t2);
}

function formatFromName(name: string, t1: string, t2: string): Format | null | undefined {
  const both = isTestNation(t1) && isTestNation(t2);
  if (/\btest\b/i.test(name)) return both ? "Test" : null;
  if (/\bodi\b|one-?day/i.test(name)) return isTestNation(t1) || isTestNation(t2) ? "ODI" : null;
  if (/\bt20i?\b|twenty20|\bt10\b/i.test(name)) return null;
  return undefined;
}

function formatFromScores(scores: (string | undefined)[], finished: boolean, t1: string, t2: string): Format | undefined {
  const list = scores.filter((x): x is string => !!x);
  const overs = list.flatMap((x) => [...x.matchAll(/\(([\d.]+)\)/g)].map((m) => Number(m[1])));
  if (list.some((x) => x.includes("&")) || overs.some((o) => o > 50)) {
    return isTestNation(t1) && isTestNation(t2) ? "Test" : undefined;
  }
  // A finished match where someone batted more than 20 overs but nobody passed 50.
  if (finished && overs.some((o) => o > 20)) return isTestNation(t1) || isTestNation(t2) ? "ODI" : undefined;
  return undefined;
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

// Which team each innings belongs to, in the original order. The provider sometimes
// labels an innings with both teams ("Team A,Team B Inning 1"); that one goes to the
// team that doesn't already have an innings with that number.
function assignInnings(teams: string[], score: RawInningsScore[]): { team?: string; n: number; s: RawInningsScore }[] {
  const names = teams.map((t) => cleanTeamName(t));
  const find = (label: string) => names.find((n) => n.toLowerCase() === cleanTeamName(label).toLowerCase());
  const rows = score.map((s) => {
    const m = (s.inning || "").match(/^(.*?)\s+inning\s*(\d+)/i);
    const label = m?.[1] ?? "";
    const n = Number(m?.[2] ?? 0);
    return { s, n, candidates: label.split(",").map(find).filter((x): x is string => !!x) };
  });
  const out = rows.map((r) => ({ s: r.s, n: r.n, team: r.candidates.length === 1 ? r.candidates[0] : undefined }));
  out.forEach((row, i) => {
    if (row.team || rows[i].candidates.length < 2) return;
    const taken = new Set(out.filter((o) => o.team && o.n === row.n).map((o) => o.team));
    row.team = rows[i].candidates.find((c) => !taken.has(c)) ?? rows[i].candidates[rows[i].candidates.length - 1];
  });
  return out;
}

function inningsFor(team: string, teams: string[], score: RawInningsScore[]): RawInningsScore[] {
  const name = cleanTeamName(team);
  return assignInnings(teams, score).filter((r) => r.team === name).map((r) => r.s);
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

// Lead, deficit or target, worked out from the innings in case the status doesn't say.
function situationFrom(format: Format, teams: string[], score: RawInningsScore[], status: string): string | undefined {
  const rows = assignInnings(teams, score).filter((r) => r.team);
  if (rows.length === 0) return undefined;
  const total = (team: string) => rows.filter((r) => r.team === team).reduce((sum, r) => sum + (r.s.r ?? 0), 0);
  const batting = rows[rows.length - 1].team!;
  const other = teams.map((t) => cleanTeamName(t)).find((t) => t !== batting);
  if (!other) return undefined;
  const runs = (n: number) => `${n} run${n === 1 ? "" : "s"}`;

  if (format === "ODI") {
    // Innings break: the side that just batted has set the target.
    if (rows.length === 1 && /innings break/i.test(status)) return `${other} need ${runs(total(batting) + 1)} to win`;
    if (rows.length >= 2) {
      const need = total(other) + 1 - total(batting);
      return need > 0 ? `${batting} need ${runs(need)} to win` : undefined;
    }
    return undefined;
  }
  if (rows.length === 1) return undefined;
  if (rows.length >= 4) {
    const need = total(other) + 1 - total(batting);
    return need > 0 ? `${batting} need ${runs(need)} to win` : undefined;
  }
  const lead = total(batting) - total(other);
  if (lead === 0) return "Scores level";
  return lead > 0 ? `${batting} lead by ${runs(lead)}` : `${batting} trail by ${runs(-lead)}`;
}

function withInnings(match: Match, cur: RawScorecard): Match | null {
  const score = cur.score || [];
  const names = match.teams.map((t) => t.name);
  const counts = match.teams.map((t) => inningsFor(t.name, names, score).length);
  const state = stateFrom(cur);
  if (match.format === "First-class") {
    // A-team tours mix formats: an "unofficial ODI" (by name) or a finished game where
    // nobody batted twice was a one-day game. Domestic first-class games are never dropped.
    if (/\bodi\b|one-?day|\bt20/i.test(cur.name || "")) return null;
    if (isTourSeries(match.series) && state === "result" && looksOneDay(cur.status || match.status, counts)) return null;
  }
  return {
    ...match,
    state,
    status: cur.status || match.status,
    label: match.label ?? matchLabel(`${cur.name ?? ""} ${match.series}`),
    venue: match.venue ?? cur.venue,
    situation: state === "live" ? situationFrom(match.format, names, score, cur.status || "") : undefined,
    allInnings: score.length > 0,
    teams: match.teams.map((t) => ({ ...t, score: formatInnings(inningsFor(t.name, names, score)) ?? t.score })) as Match["teams"],
  };
}

// Once a match has finished, currentMatches soon drops it, and cricScore only has one
// score per side. So we remember the full innings for finished matches in the server
// cache (no extra API calls). Throwing means "nothing stored" and isn't cached.
const REMEMBER_FOR = 21 * 24 * 60 * 60;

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
  const raw = { matchType: cur.matchType, series: `${cur.name} ${series}`, t1, t2 };
  const format = classify(raw) ?? (isBlankCandidate(raw) ? formatFromName(cur.name || "", t1, t2) : null);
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

function normaliseScore(raw: RawScore, formatOverride?: Format): Match | null {
  const format = formatOverride ?? classify(raw);
  if (!format) return null;
  if (format === "First-class" && raw.ms === "result" && isTourSeries(raw.series || "") && looksOneDayFromScores(raw.status, [raw.t1s, raw.t2s])) return null;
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
    label: matchLabel(raw.series || ""),
    providerType: raw.matchType,
  };
}

// ---- Long-range schedule from the series lists (fixtures 4 months ahead, older results) ----
// cricScore only covers about a week either side, so the Fixtures and Results pages also
// read the series lists. Each series_info call returns a whole series or season.

const SERIES_PAGES = 4; // 25 series per page
const MAX_SERIES = 25;
const SERIES_LIST_CACHE = 24 * 60 * 60;
const SERIES_INFO_CACHE = 48 * 60 * 60;

type RawSeries = { id: string; name: string; startDate?: string; endDate?: string; odi?: number; t20?: number; test?: number };
type RawSeriesInfo = { matchList?: (RawScorecard & { date?: string })[] };

const seriesPage = (offset: string, budget: Budget) =>
  budgeted("series-list", offset, SERIES_LIST_CACHE, budget, () => callApi<RawSeries[]>("series", { offset }, SERIES_LIST_CACHE));

const seriesInfo = (id: string, budget: Budget) =>
  budgeted("series-info", id, SERIES_INFO_CACHE, budget, () => callApi<RawSeriesInfo>("series_info", { id }, SERIES_INFO_CACHE));

const NOT_FOR_US = /\bu-?19\b|under-?19|softball|legends|masters|veterans|domestic|one-?day cup|one-?day challenge/i;

// "international" (a Test nation playing Tests/ODIs), "first-class" (domestic list), or null.
function seriesKind(s: RawSeries): "international" | "first-class" | null {
  if (isWomens(s.name) || NOT_FOR_US.test(s.name)) return null;
  const start = parseSeriesDate(s.startDate || "");
  if (!Number.isFinite(start) || start > Date.now() + 125 * DAY_MS || start < Date.now() - 240 * DAY_MS) return null;
  if (isFirstClassSeries(s.name) && !LIMITED_OVERS_NAME.test(s.name)) return "first-class";
  const nation = TEST_NATIONS.some((t) => new RegExp(`\\b${t.name}\\b`, "i").test(s.name));
  return nation && ((s.test ?? 0) > 0 || (s.odi ?? 0) > 0) ? "international" : null;
}

// Series start dates are usually "2027-01-16", but sometimes just "Jan 16" with no year.
// For those, pick the year that puts the date closest to today.
function parseSeriesDate(text: string): number {
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return Date.parse(text);
  const year = new Date().getUTCFullYear();
  const options = [year - 1, year, year + 1].map((y) => Date.parse(`${text} ${y} UTC`)).filter(Number.isFinite);
  if (options.length === 0) return NaN;
  return options.reduce((best, t) => (Math.abs(t - Date.now()) < Math.abs(best - Date.now()) ? t : best));
}

// The provider sometimes lists the same series more than once under different ids, so
// the same match can appear twice. Same format, same teams, same day = same match.
function matchKey(m: Match): string {
  const teams = m.teams.map((t) => t.name.toLowerCase()).sort().join("|");
  return `${m.format}|${teams}|${m.startTime.slice(0, 10)}`;
}

const DURATION_DAYS: Record<Format, number> = { Test: 5, "First-class": 4, ODI: 1 };

function fromSeriesMatch(m: RawScorecard & { date?: string }, seriesName: string): Match | null {
  const [t1 = "", t2 = ""] = m.teams || [];
  const raw = { matchType: m.matchType, series: seriesName, t1, t2 };
  let format = classify(raw);
  if (!format && isBlankCandidate(raw)) format = formatFromName(m.name || "", t1, t2) ?? null;
  if (!format) return null;
  // Tour series mix formats: drop one-day games inside "first-class" tours.
  if (format === "First-class" && /\bodi\b|one-?day|\bt20|list[- ]?a/i.test(m.name || "")) return null;

  const startTime = toIso(m.dateTimeGMT || m.date || "");
  const ended = Date.parse(startTime) + DURATION_DAYS[format] * DAY_MS < Date.now();
  return {
    id: m.id,
    format,
    // Series lists are cached for up to 2 days, so trust the calendar for old matches.
    state: m.matchEnded || ended ? "result" : m.matchStarted ? "live" : "upcoming",
    series: seriesName,
    startTime,
    status: m.status || "",
    teams: [{ name: cleanTeamName(t1) }, { name: cleanTeamName(t2) }],
    label: matchLabel(m.name || ""),
    venue: m.venue,
    providerType: m.matchType,
  };
}

async function relevantSeries(budget: Budget): Promise<(RawSeries & { kind: string })[]> {
  const pages = await Promise.all(Array.from({ length: SERIES_PAGES }, (_, i) => seriesPage(String(i * 25), budget)));
  const seen = new Set<string>();
  const list = pages
    .flatMap((p) => (Array.isArray(p) ? p : []))
    .filter((s) => !seen.has(s.id) && seen.add(s.id))
    .map((s) => ({ ...s, kind: seriesKind(s) }))
    .filter((s): s is RawSeries & { kind: "international" | "first-class" } => s.kind !== null);
  // Internationals first, so they win if we hit MAX_SERIES.
  return list.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "international" ? -1 : 1)).slice(0, MAX_SERIES);
}

// oneDayIds: games in A-team tours whose name says they're one-day ("2nd unofficial ODI").
// The fixtures list has no names, so these let us drop them from it too.
// The built schedule is saved as one item for 30 minutes (once it's complete), so most
// page loads read one saved item instead of up to 30 separate series.
const SCHEDULE_PERIOD = 30 * 60;

async function loadSchedule(budget: Budget): Promise<{ matches: Match[]; oneDayIds: Set<string> }> {
  const period = String(Math.floor(Date.now() / (SCHEDULE_PERIOD * 1000)));
  const saved = await stored<{ matches: Match[]; oneDayIds: string[] }>(["schedule", period], SCHEDULE_PERIOD * 2);
  if (saved) return { matches: saved.matches, oneDayIds: new Set(saved.oneDayIds) };
  const built = await buildSchedule(budget);
  if (!budget.skipped) await stored(["schedule", period], SCHEDULE_PERIOD * 2, { matches: built.matches, oneDayIds: [...built.oneDayIds] });
  return built;
}

async function buildSchedule(budget: Budget): Promise<{ matches: Match[]; oneDayIds: Set<string> }> {
  const series = await relevantSeries(budget);
  const infos = await Promise.all(series.map((s) => seriesInfo(s.id, budget)));
  const oneDayIds = new Set<string>();
  const matches = infos.flatMap((info, i) =>
    (info?.matchList || [])
      .map((m) => {
        if (/\bodi\b|one-?day|\bt20/i.test(m.name || "") && isTourSeries(series[i].name)) oneDayIds.add(m.id);
        return fromSeriesMatch(m, series[i].name);
      })
      .filter((m): m is Match => m !== null),
  );
  return { matches, oneDayIds };
}

// ---- Public functions used by pages and API routes ----

// withSchedule: also read the series lists (Fixtures, Results and team pages only, since
// the Live page doesn't need them).
// liveOutcomes: filled in with what the ESPN refresh did to each match (/api/debug?live=1).
export async function getMatches({ withSchedule = false, liveOutcomes }: { withSchedule?: boolean; liveOutcomes?: LiveOutcome[] } = {}): Promise<Result<Match[]>> {
  const demo = !apiKey();
  if (demo) {
    return { data: mockScores().map((r) => normaliseScore(r)).filter((m): m is Match => m !== null), demo };
  }

  // Two calls, each cached. If one fails we still show what the other gives us.
  const [listTimed, currentTimed] = await Promise.allSettled([cachedScoresWithTime(), cachedCurrentWithInfo()]);
  if (listTimed.status === "rejected" && currentTimed.status === "rejected") {
    const e = listTimed.reason;
    return { data: [], demo, error: e instanceof Error ? e.message : "Could not load matches" };
  }
  const list = listTimed.status === "fulfilled" ? { status: "fulfilled" as const, value: listTimed.value.data } : listTimed;
  const current = currentTimed.status === "fulfilled" ? { status: "fulfilled" as const, value: currentTimed.value.data } : currentTimed;

  const currentById = new Map((current.status === "fulfilled" ? current.value : []).map((c) => [c.id, c]));
  let data: Match[] = [];
  const seen = new Set<string>();

  const rawList = list.status === "fulfilled" ? list.value : [];
  const budget = newBudget();
  // Blank match types: work out the format (may cost one cached lookup per match).
  const blankFormats = new Map<string, Format | null>(
    await Promise.all(
      rawList
        .filter((raw) => !classify(raw) && isBlankCandidate(raw))
        .map(async (raw) => [raw.id, await resolveBlankFormat(raw, currentById.get(raw.id), budget)] as const),
    ),
  );

  for (const raw of rawList) {
    seen.add(raw.id);
    const match = normaliseScore(raw, blankFormats.get(raw.id) ?? undefined);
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

  // Live cards: the latest state, status and every innings from ESPN (free), since most
  // first-class games only have CricketData's 8-hour list (lib/liveOverlay.ts).
  const fresh = await freshenLiveMatches(data, {
    cricScoreAt: listTimed.status === "fulfilled" ? listTimed.value.fetchedAt : 0,
    currentAt: currentTimed.status === "fulfilled" ? currentTimed.value.fetchedAt : undefined,
    currentIds: new Set(currentById.keys()),
  });
  data = fresh.matches;
  liveOutcomes?.push(...fresh.outcomes.filter((o): o is LiveOutcome => o !== undefined));

  // Finished multi-day matches: store their innings while we have them (from currentMatches,
  // or from ESPN when it saw the match finish), and fill them back in once currentMatches
  // has dropped the match.
  await Promise.all(
    data
      .filter((m) => m.state === "result" && m.format !== "ODI")
      .map(async (m) => {
        const stored = await rememberedTeams(m.id, currentById.has(m.id) || m.allInnings ? m.teams : undefined);
        if (stored && !currentById.has(m.id)) {
          m.teams = stored;
          m.allInnings = true;
        }
      }),
  );

  if (withSchedule) {
    // Live/recent data wins; schedule entries only fill gaps, without duplicates.
    const known = new Set([...data.map((m) => m.id), ...data.map(matchKey)]);
    try {
      const schedule = await loadSchedule(budget);
      // Drop A-team one-day games the fixtures list couldn't identify.
      for (let i = data.length - 1; i >= 0; i--) {
        if (data[i].format === "First-class" && schedule.oneDayIds.has(data[i].id)) data.splice(i, 1);
      }
      for (const m of schedule.matches) {
        if (!known.has(m.id) && !known.has(matchKey(m))) {
          known.add(m.id);
          known.add(matchKey(m));
          data.push(m);
        }
      }
    } catch {
      // Fixtures beyond a week just won't show; everything else still works.
    }
  }
  return { data, demo };
}

const byStart = (a: Match, b: Match) => a.startTime.localeCompare(b.startTime);

export async function getLiveMatches(): Promise<Result<Match[]>> {
  const res = await getMatches();
  return { ...res, data: res.data.filter((m) => m.state === "live").sort(byStart) };
}

export async function getUpcomingMatches(days = 120): Promise<Result<Match[]>> {
  const res = await getMatches({ withSchedule: true });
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

export async function getRecentResults(days = 14): Promise<Result<Match[]>> {
  const res = await getMatches({ withSchedule: true });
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
      // On the free plan the live feed already has every innings for live and just-finished
      // matches, so use that (no extra request). Otherwise look the match up.
      const current = fullScorecard() ? undefined : (await cachedCurrent().catch(() => [])).find((c) => c.id === id);
      if (current) {
        raw = current;
      } else {
        // Use the cached match list (no extra API call) to decide how long to cache.
        const list = await getMatches();
        const known = list.data.find((m) => m.id === id);
        const finished = !known || known.state === "result";
        raw = finished ? await cachedFinishedScorecard(id, scorecardPath()) : await cachedLiveScorecard(id, scorecardPath());
      }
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
  const names = raw.teams || [];
  const teams = names.map((name) => ({ name: cleanTeamName(name), score: formatInnings(inningsFor(name, names, raw.score || [])) }));
  const t1 = raw.teams?.[0] || "";
  const t2 = raw.teams?.[1] || "";
  const blank = { matchType: raw.matchType, series: raw.name, t1, t2 };
  return {
    id: raw.id,
    name: raw.name,
    format: classify(blank) || (isBlankCandidate(blank) ? formatFromName(raw.name || "", t1, t2) : null) || undefined,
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
  return assignInnings(raw.teams || [], raw.score || []).map(({ s, n, team }) => ({
    title: team && n ? inningsTitle(`${team} Inning ${n}`) : inningsTitle(s.inning || ""),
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

export type DebugSeries = { id: string; name: string; startDate?: string; tests?: number; odis?: number; used: string };

export async function getDebugInfo(): Promise<{ error?: string; usage?: ApiInfo; rows: DebugRow[]; series: DebugSeries[] }> {
  if (!apiKey()) return { error: "No API key set (demo mode)", rows: [], series: [] };
  const usage = await cachedCurrentWithInfo().then((r) => r.info, () => undefined);
  const pages = await Promise.all(Array.from({ length: SERIES_PAGES }, (_, i) => seriesPage(String(i * 25), { left: SERIES_PAGES })));
  const series: DebugSeries[] = pages
    .flatMap((p) => (Array.isArray(p) ? p : []))
    .map((x) => ({ id: x.id, name: x.name, startDate: x.startDate, tests: x.test, odis: x.odi, used: seriesKind(x) ?? "no" }));
  const [list, current] = await Promise.allSettled([cachedScores(), cachedCurrent()]);
  const errors = [list, current].filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason));
  const shown = new Set((await getMatches()).data.map((m) => m.id));
  const rows: DebugRow[] = [];

  for (const raw of list.status === "fulfilled" ? list.value : []) {
    const format = classify(raw) ?? (isBlankCandidate(raw) ? await resolveBlankFormat(raw, undefined, { left: 0 }) : null);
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
  return { error: errors.join("; ") || undefined, usage, rows, series };
}
