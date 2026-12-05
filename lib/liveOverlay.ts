// Keeps the Live page's cards up to date from ESPN's free match data (no CricketData
// requests). Pure: the ESPN calls are passed in (lib/espnLive.ts wires the real ones),
// so everything here is unit-tested in liveOverlay.test.ts.
// Plan: docs/superpowers/plans/2026-12-05-fresh-live-scores.md
import type { Format, Match, TeamScore } from "./types";
import { espnDatesFor, findEspnEvent, reject, sameTeamName, startsWithinADay, type EspnEvent } from "./espnMatch";
import type { EspnHeader } from "./espnScorecard";

// A live card whose score is older than this says "As of ..." instead of LIVE.
export const STALE_AFTER_MS = 10 * 60 * 1000;
// How long after its start a match CricketData still calls "upcoming" may be checked.
export const MAX_MATCH_DAYS: Record<Format, number> = { Test: 6, "First-class": 5, ODI: 1 };

const DAY_MS = 24 * 60 * 60 * 1000;

// Matches worth refreshing: live ones, and ones CricketData hasn't noticed have started.
export function isLiveCandidate(match: Match, now: number): boolean {
  if (match.state === "live") return true;
  if (match.state !== "upcoming") return false;
  const start = Date.parse(match.startTime);
  return Number.isFinite(start) && start <= now && now - start <= MAX_MATCH_DAYS[match.format] * DAY_MS;
}

type StatusParts = { state: "pre" | "in" | "post"; statusText?: string; summary?: string; session?: string };

// ESPN's status as one line the card helpers understand:
// "Day 2: Stumps - West Aust trail by 177 runs" (ground · Day 2, STUMPS, "Stumps · West Aust ...").
export function espnStatus(e: StatusParts): string {
  if (e.state === "post") return e.summary || e.statusText || "";
  if (e.state === "pre") return e.statusText || "";
  const text = e.statusText && !/^(live|in progress)$/i.test(e.statusText.trim()) ? e.statusText : undefined;
  const rest = [text, e.summary].filter(Boolean).join(" - ");
  const day = e.session && /^day\s*\d+$/i.test(e.session.trim()) ? e.session.trim() : undefined;
  return day ? (rest ? `${day}: ${rest}` : day) : rest;
}

// For each of our two teams, the index of the ESPN team with exactly the same name.
// undefined unless both map, to different ESPN teams.
function teamOrder(ours: Match["teams"], names: string[]): [number, number] | undefined {
  const idx = ours.map((t) => {
    const hits = names.flatMap((n, i) => (sameTeamName(t.name, n) ? [i] : []));
    return hits.length === 1 ? hits[0] : -1;
  });
  if (names.length !== 2 || idx[0] < 0 || idx[1] < 0 || idx[0] === idx[1]) return undefined;
  return [idx[0], idx[1]];
}

const panelScore = (s: string) => s.replace(/\s*ov\)/i, ")").trim();

export type OverlayInput = {
  header?: EspnHeader; // the match summary's header: every innings (best)
  ev?: EspnEvent; // only when it comes from the current scorepanel (its state and score are recent)
  venue?: string;
  oursFromCurrent: boolean; // our scores come from currentMatches (recent, every innings)
};

// Our match with ESPN's latest state, status, ground and scores. undefined when ESPN's
// teams don't map exactly to ours: then nothing from that event may be used.
export function overlayEspn(match: Match, input: OverlayInput): Match | undefined {
  return applyEspn(match, input)?.match;
}

// espnScores: the scores shown are ESPN's (or nobody has scored yet), so their age is ESPN's.
function applyEspn(match: Match, { header, ev, venue, oursFromCurrent }: OverlayInput): { match: Match; espnScores: boolean } | undefined {
  if (!header && !ev) return undefined;
  const headerOrder = header ? teamOrder(match.teams, header.teams.map((t) => t.name)) : undefined;
  const evOrder = ev ? teamOrder(match.teams, ev.teams) : undefined;
  if ((header && !headerOrder) || (ev && !evOrder)) return undefined;

  const out: Match = { ...match };
  const ground = venue ?? ev?.venue;
  if (ground) out.venue = ground;
  const state = header?.state ?? ev!.state;
  if (state === "pre") return { match: out, espnScores: false }; // not started on ESPN: keep ours

  out.state = state === "post" ? "result" : "live";
  const parts: StatusParts = {
    state,
    statusText: header?.statusText ?? ev?.statusText,
    summary: header?.summary ?? ev?.summary,
    session: header?.session ?? ev?.session,
  };
  const status = espnStatus(parts);
  if (status) out.status = status;
  if (parts.summary) delete out.situation;

  if (header && headerOrder && header.teams.some((t) => t.score)) {
    out.teams = match.teams.map((t, i) => {
      const score = header.teams[headerOrder[i]].score;
      const team: TeamScore = { ...t };
      if (score) team.score = score;
      else delete team.score;
      return team;
    }) as Match["teams"];
    out.allInnings = true;
    return { match: out, espnScores: true };
  } else if (!header?.teams.some((t) => t.score) && ev?.scores && evOrder && !oursFromCurrent) {
    out.teams = match.teams.map((t, i) => {
      const score = ev.scores![evOrder[i]];
      return score ? { ...t, score: panelScore(score) } : t;
    }) as Match["teams"];
    return { match: out, espnScores: true };
  }
  return { match: out, espnScores: match.teams.every((t) => !t.score) };
}

// Marks a live card whose shown score was fetched too long ago.
export function markStale(match: Match, scoreAt: number, now: number): Match {
  if (match.state !== "live" || now - scoreAt <= STALE_AFTER_MS) return match;
  return { ...match, staleSince: new Date(scoreAt).toISOString() };
}

export type SavedEvent = Pick<EspnEvent, "id" | "leagueId" | "date" | "link">;

export type LiveDeps = {
  panel(): Promise<{ events: EspnEvent[]; fetchedAt: number }>;
  datePanel(ymd: string): Promise<EspnEvent[]>;
  header(leagueId: string, eventId: string): Promise<{ header: EspnHeader; fetchedAt: number } | undefined>;
  remembered(matchId: string, value?: SavedEvent): Promise<SavedEvent | undefined>;
};

// When each CricketData list was fetched, and which matches the live feed has.
export type Freshness = { cricScoreAt: number; currentAt?: number; currentIds: Set<string> };

export type LiveOutcome = {
  match: Match;
  source: "espn" | "currentMatches" | "cricScore";
  espnEventId: string | null;
  why?: string;
};

const settle = <T>(p: Promise<T>): Promise<T | undefined> => p.catch(() => undefined);

async function freshenOne(match: Match, freshness: Freshness, deps: LiveDeps, now: number): Promise<LiveOutcome> {
  const inCurrent = freshness.currentIds.has(match.id);
  const fallbackAt = inCurrent ? (freshness.currentAt ?? freshness.cricScoreAt) : freshness.cricScoreAt;
  const fallback = (why: string, espnEventId: string | null = null): LiveOutcome => ({
    match: markStale(match, fallbackAt, now),
    source: inCurrent ? "currentMatches" : "cricScore",
    espnEventId,
    why,
  });

  const panel = await settle(deps.panel());
  const events = panel?.events ?? [];
  let saved = await settle(deps.remembered(match.id));
  if (saved && !startsWithinADay(saved.date, match)) saved = undefined;

  // The event: remembered, else in the current list, else in the lists for its dates.
  let current: EspnEvent | undefined;
  let ref: SavedEvent | undefined = saved;
  if (saved) {
    current = events.find((e) => e.id === saved.id);
  } else {
    current = findEspnEvent(match, events);
    ref = current;
    if (!ref) {
      if (events.filter((e) => reject(match, e) === undefined).length > 1) return fallback("two events fit");
      let datesDown = false;
      for (const ymd of espnDatesFor(match)) {
        const list = await settle(deps.datePanel(ymd));
        if (!list) datesDown = true;
        ref = list ? findEspnEvent(match, list) : undefined;
        if (ref) break;
      }
      if (!ref) return fallback(!panel || (datesDown && events.length === 0) ? "ESPN unreachable" : "not in ESPN's lists");
    }
  }

  if (!ref) return fallback("not in ESPN's lists");
  const head = await settle(deps.header(ref.leagueId, ref.id));
  if (!head && !current) return fallback("ESPN unreachable", ref.id);
  const applied = applyEspn(match, { header: head?.header, ev: current, venue: current?.venue ?? (ref as EspnEvent).venue, oursFromCurrent: inCurrent });
  if (!applied) return fallback("header teams differ", ref.id);
  const overlaid = applied.match;

  const espnState = head?.header.state ?? current!.state;
  if (!saved && espnState !== "pre") {
    await settle(deps.remembered(match.id, { id: ref.id, leagueId: ref.leagueId, date: ref.date, ...(ref.link ? { link: ref.link } : {}) }));
  }
  const espnAt = head ? head.fetchedAt : (panel?.fetchedAt ?? 0);
  // The age of the scores actually shown: ESPN's only when they came from ESPN.
  const scoreAt = applied.espnScores ? Math.max(espnAt, inCurrent ? fallbackAt : 0) : fallbackAt;
  return { match: markStale(overlaid, scoreAt, now), source: "espn", espnEventId: ref.id };
}

// One outcome per match: undefined for matches that aren't live candidates.
// Never throws: a match whose refresh fails keeps its data (and may be marked stale).
export async function freshenLiveDetailed(matches: Match[], freshness: Freshness, deps: LiveDeps, now = Date.now()): Promise<(LiveOutcome | undefined)[]> {
  return Promise.all(
    matches.map(async (m) => {
      if (!isLiveCandidate(m, now)) return undefined;
      try {
        return await freshenOne(m, freshness, deps, now);
      } catch {
        return { match: markStale(m, freshness.cricScoreAt, now), source: "cricScore" as const, espnEventId: null, why: "error" };
      }
    }),
  );
}

export async function freshenLive(matches: Match[], freshness: Freshness, deps: LiveDeps, now = Date.now()): Promise<Match[]> {
  const out = await freshenLiveDetailed(matches, freshness, deps, now);
  return matches.map((m, i) => out[i]?.match ?? m);
}
