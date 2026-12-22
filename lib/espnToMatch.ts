// ESPN events and match summaries -> our Match type. Pure; tested in espnToMatch.test.ts.
import { decodeText } from "./html";
import type { Match, TeamScore } from "./types";
import type { EspnEvent } from "./espnMatch";
import { headerMatch, mapSummaryHeader } from "./espnScorecard";
import { matchLabel } from "./matchText";
import { scopeOf } from "./scope";

export function matchId(leagueId: string, eventId: string): string {
  return `${leagueId}-${eventId}`;
}

export function parseMatchId(id: string): { leagueId: string; eventId: string } | undefined {
  const m = id.match(/^(\d+)-(\d+)$/);
  return m ? { leagueId: m[1], eventId: m[2] } : undefined;
}

// "127 & 190 (52.1 ov, target 338)" -> "127 & 190 (52.1)"; "149/1 (20.1/50 ov)" -> "149/1 (20.1/50)"
export function normaliseScore(s: string): string {
  return s
    .replace(/,\s*target\s+\d+/gi, "")
    .replace(/\s*ov\)/gi, ")")
    .trim();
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

// "10th Match, Plunket Shield at Napier, Dec 15-18 2026" -> "Plunket Shield"
function seriesOf(description: string): string {
  const afterComma = description.slice(description.indexOf(",") + 1);
  if (!description.includes(",")) return "";
  const at = afterComma.indexOf(" at ");
  return (at >= 0 ? afterComma.slice(0, at) : afterComma).trim();
}

const STATE = { pre: "upcoming", in: "live", post: "result" } as const;

function build(ev: EspnEvent, series: string, scores?: (string | undefined)[]): Match | undefined {
  const scope = scopeOf(ev);
  if ("dropped" in scope) return undefined;
  const status = ev.state === "pre" ? (ev.statusText && ev.statusText !== "Scheduled" ? ev.statusText : "") : espnStatus(ev);
  const teams = ev.teams.map((name, i) => {
    const team: TeamScore = { name };
    const score = scores?.[i] ? normaliseScore(scores[i]!) : "";
    if (score) team.score = score;
    return team;
  }) as [TeamScore, TeamScore];
  const match: Match = {
    id: matchId(ev.leagueId, ev.id),
    format: scope.format,
    state: STATE[ev.state],
    series,
    startTime: ev.date,
    status,
    teams,
    allInnings: true,
  };
  const label = matchLabel(ev.description);
  if (label) match.label = label;
  if (ev.venue) match.venue = ev.venue;
  return match;
}

export function eventToMatch(ev: EspnEvent): Match | undefined {
  return build(ev, seriesOf(ev.description), ev.scores);
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" ? (x as Obj) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");

// A match summary (site.api .../summary?event=) as a Match. `id` is "<leagueId>-<eventId>".
export function matchFromSummary(json: unknown, id: string): Match | undefined {
  const parsed = parseMatchId(id);
  const header = mapSummaryHeader(json);
  if (!parsed || !header) return undefined;
  const summary = obj(json);
  const comp = headerMatch(summary);
  const cls = obj(comp.class);
  const competitors = arr(comp.competitors);
  const countries = competitors.map((c) => str(obj(obj(c).team).countryCode));
  const description = decodeText(str(comp.description));
  const ev: EspnEvent = {
    id: parsed.eventId,
    leagueId: parsed.leagueId,
    description,
    date: str(comp.date),
    classCard: str(cls.generalClassCard),
    internationalClassId: str(cls.internationalClassId),
    teams: [header.teams[0].name, header.teams[1].name],
    state: header.state,
  };
  if (countries.length === 2 && countries.some(Boolean)) ev.countries = [countries[0], countries[1]];
  const venue = decodeText(str(obj(obj(summary.gameInfo).venue).fullName));
  if (venue) ev.venue = venue;
  if (header.statusText) ev.statusText = header.statusText;
  if (header.summary) ev.summary = header.summary;
  if (header.session) ev.session = header.session;
  const league = decodeText(str(obj(obj(summary.header).league).name));
  if (league) ev.league = league;
  const series = league || seriesOf(description);
  return build(ev, series, header.teams.map((t) => t.score));
}
