// Reads ESPN's scorepanel JSON into events. Pure (no network), tested in espnMatch.test.ts.
import { decodeText } from "./html";

export type EspnEvent = {
  id: string;
  leagueId: string;
  description: string; // "2nd ODI (D/N), Bangladesh tour of South Africa at Gqeberha, Dec 4 2026"
  league?: string; // competition name, when known separately (match summaries say only "10th Match" in description)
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
  countries?: [string, string]; // competitors[].team.countryCode, "" when missing; same order as teams
  endDate?: string; // competitions[0].endDate when present
  scores?: [string, string]; // each team's score, same order as teams ("405", "228/4 (69.3 ov)")
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" ? (x as Obj) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");
const text = (x: unknown): string => decodeText(str(x));

// Reads ESPN's scorepanel JSON. Events missing anything we need are skipped.
export function parseScorepanel(json: unknown): EspnEvent[] {
  return arr(obj(json).scores).flatMap((group) =>
    arr(obj(group).events).flatMap((raw) => {
      const e = obj(raw);
      const comp = obj(arr(e.competitions)[0]);
      const cls = obj(comp.class);
      const teams = arr(comp.competitors).map((c) => text(obj(obj(c).team).displayName));
      const countries = arr(comp.competitors).map((c) => str(obj(obj(c).team).countryCode));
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
        description: text(e.description),
        date: str(e.date),
        classCard: str(cls.generalClassCard),
        internationalClassId: str(cls.internationalClassId),
        teams: [teams[0], teams[1]],
        state,
      };
      if (link) event.link = link;
      const extras = {
        venue: text(obj(comp.venue).fullName),
        statusText: text(obj(status.type).description),
        summary: text(status.summary),
        session: text(status.session),
      };
      for (const [k, v] of Object.entries(extras)) if (v) (event as Record<string, unknown>)[k] = v;
      if (countries.length === 2 && countries.some(Boolean)) event.countries = [countries[0], countries[1]];
      const endDate = str(comp.endDate);
      if (endDate) event.endDate = endDate;
      if (scores.length === 2 && scores.some(Boolean)) event.scores = [scores[0], scores[1]];
      return [event];
    }),
  );
}

// A usable scorepanel body has an array `scores`; anything else counts as a failed fetch.
export function isScorepanel(json: unknown): boolean {
  return Array.isArray(obj(json).scores);
}

// Keeps only the parts of a summary that matchFromSummary and mapSummary read, so the
// saved copy stays well under Next's 2 MB cache limit.
export function trimSummary(json: unknown): unknown {
  const s = obj(json);
  const out: Obj = {};
  for (const k of ["header", "gameInfo", "rosters", "notes"]) if (k in s) out[k] = s[k];
  return out;
}
