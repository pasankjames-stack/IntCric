// Matching our matches to events in ESPN's scorepanel. Pure functions (no network),
// so they're unit-tested in espnMatch.test.ts. Accuracy first: when in doubt, no match.
// See docs/superpowers/specs/2026-12-04-in-app-scorecard-design.md.
import type { Format, Match, Scorecard } from "./types";
import { cleanTeamName, findTestNation } from "./teams";
import { matchLabel } from "./matchText";

export type EspnEvent = {
  id: string;
  leagueId: string;
  description: string; // "2nd ODI (D/N), Bangladesh tour of South Africa at Gqeberha, Dec 4 2026"
  date: string; // ISO start time
  classCard: string; // ESPN's generalClassCard: "Test", "ODI", "First-class", "T20I", "List A", ...
  internationalClassId: string; // "1" Test, "2" ODI, "3" T20I, "0" not international
  teams: [string, string];
  state: "pre" | "in" | "post";
  link?: string; // ESPN's own page for the match
  venue?: string; // "Sydney Cricket Ground"
  statusText?: string; // "Stumps", "Live", "Result"
  summary?: string; // "West Aust trail by 177 runs"
  session?: string; // "Day 2"
  scores?: [string, string]; // each team's score, same order as teams ("405", "228/4 (69.3 ov)")
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" ? (x as Obj) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");

// Reads ESPN's scorepanel JSON. Events missing anything we need are skipped.
export function parseScorepanel(json: unknown): EspnEvent[] {
  return arr(obj(json).scores).flatMap((group) =>
    arr(obj(group).events).flatMap((raw) => {
      const e = obj(raw);
      const comp = obj(arr(e.competitions)[0]);
      const cls = obj(comp.class);
      const teams = arr(comp.competitors).map((c) => str(obj(obj(c).team).displayName));
      const scores = arr(comp.competitors).map((c) => str(obj(c).score));
      const status = obj(e.status);
      const state = str(obj(status.type).state);
      const id = str(e.id);
      const leagueId = str(e.leagueId);
      if (!id || !leagueId || !str(e.date) || teams.length !== 2 || teams.some((t) => !t)) return [];
      if (state !== "pre" && state !== "in" && state !== "post") return [];
      const link = str(obj(arr(e.links)[0]).href) || undefined;
      const event: EspnEvent = {
        id,
        leagueId,
        description: str(e.description),
        date: str(e.date),
        classCard: str(cls.generalClassCard),
        internationalClassId: str(cls.internationalClassId),
        teams: [teams[0], teams[1]],
        state,
      };
      if (link) event.link = link;
      const extras = {
        venue: str(obj(comp.venue).fullName),
        statusText: str(obj(status.type).description),
        summary: str(status.summary),
        session: str(status.session),
      };
      for (const [k, v] of Object.entries(extras)) if (v) (event as Record<string, unknown>)[k] = v;
      if (scores.length === 2 && scores.some(Boolean)) event.scores = [scores[0], scores[1]];
      return [event];
    }),
  );
}

const normalise = (name: string) => cleanTeamName(name).toLowerCase().replace(/[^a-z]/g, "");

// Exact match after normalising (case, punctuation, known aliases such as "Windies").
// Never partial: "India" is not "India A", "Australia" is not "Western Australia".
export function sameTeamName(a: string, b: string): boolean {
  const nationA = findTestNation(a);
  const nationB = findTestNation(b);
  if (nationA || nationB) return nationA !== undefined && nationA === nationB;
  return normalise(a) !== "" && normalise(a) === normalise(b);
}

// Our format against ESPN's match class. Anything else (T20, List A, ...) never matches.
export function formatMatches(format: Format, ev: Pick<EspnEvent, "classCard" | "internationalClassId">): boolean {
  if (format === "First-class") return ev.classCard === "First-class";
  if (format === "ODI") return ev.classCard === "ODI";
  return ev.classCard === "Test" || ev.internationalClassId === "1";
}

const DAY_MS = 24 * 60 * 60 * 1000;

// ESPN's start time is within a day of ours (also used to re-check a saved match).
export function startsWithinADay(espnDate: string, match: Match): boolean {
  return Math.abs(Date.parse(espnDate) - Date.parse(match.startTime)) <= DAY_MS;
}

// Why an ESPN event isn't our match: the first rule it fails, or undefined if it passes.
export function reject(match: Match, ev: EspnEvent): "format" | "teams" | "date" | "match number" | undefined {
  if (!formatMatches(match.format, ev)) return "format";
  const [ours1, ours2] = match.teams.map((t) => t.name);
  const [a, b] = ev.teams;
  const teamsMatch = (sameTeamName(ours1, a) && sameTeamName(ours2, b)) || (sameTeamName(ours1, b) && sameTeamName(ours2, a));
  if (!teamsMatch) return "teams";
  if (!startsWithinADay(ev.date, match)) return "date";
  if (match.label && !ev.description.toLowerCase().includes(match.label.toLowerCase())) return "match number";
  return undefined;
}

// The one ESPN event that is our match, or undefined if none or more than one fits.
export function findEspnEvent(match: Match, events: EspnEvent[]): EspnEvent | undefined {
  const fits = events.filter((ev) => reject(match, ev) === undefined);
  return fits.length === 1 ? fits[0] : undefined;
}

// Only look matches up once they've started: before that, the previous game between the
// same teams is often still in ESPN's list and could be remembered by mistake.
export function shouldLookUp(match: Match): boolean {
  return match.state !== "upcoming";
}

// A finished match CricketData no longer lists only has its scorecard on the match page.
// This builds enough of a Match from it to use the remembered ESPN event, so finished
// matches keep their ESPN scorecard for the 3 weeks the spec promises.
export function lookupMatchFromScorecard(sc: Pick<Scorecard, "id" | "name" | "format" | "ended" | "status" | "startTime" | "teams">): Match | undefined {
  if (!sc.format || !sc.startTime || sc.teams.length !== 2) return undefined;
  const match: Match = {
    id: sc.id,
    format: sc.format,
    state: sc.ended ? "result" : "live",
    series: sc.name,
    startTime: sc.startTime,
    status: sc.status,
    teams: [{ name: sc.teams[0].name }, { name: sc.teams[1].name }],
  };
  const label = matchLabel(sc.name);
  if (label) match.label = label;
  return match;
}

// ESPN's scorepanel can list the matches of a past date (scorepanel?dates=YYYYMMDD).
// For results no longer in its current list we ask for the start date and the day after.
export function espnDatesFor(match: Match): string[] {
  const start = Date.parse(match.startTime);
  if (!Number.isFinite(start)) return [];
  const ymd = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
  return [ymd(start), ymd(start + DAY_MS)];
}
