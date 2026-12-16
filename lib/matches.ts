// Server data layer for pages: ESPN events turned into our Match type.
import "server-only";
import type { Match } from "./types";
import type { EspnScorecard } from "./espnScorecard";
import { mapSummary } from "./espnScorecard";
import { eventToMatch, matchFromSummary, parseMatchId } from "./espnToMatch";
import { scopeOf } from "./scope";
import { sortLive } from "./priority";
import { collectEvents, datesFrom, freshOrLastGood, mapLimit } from "./freshness";
import { currentEventsFresh, currentEventsLastGood, eventsForDate, summaryFresh, summaryLastGood } from "./espn";
import type { EspnEvent } from "./espnMatch";

export type Listing = { data: Match[]; error?: string };

const DAY = 86_400_000;
const ERROR_NOTE = "Couldn't load scores — try again shortly.";
const ymdOf = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
const toMatches = (events: EspnEvent[]): Match[] => events.flatMap((ev) => eventToMatch(ev) ?? []);

async function currentEvents() {
  return freshOrLastGood(currentEventsFresh, currentEventsLastGood);
}

// Event lists for the given dates; a failed date is skipped. error only when all failed.
async function listsFor(dates: string[], now: number): Promise<{ events: EspnEvent[]; error?: string }> {
  const today = ymdOf(now);
  let failed = 0;
  const lists = await mapLimit(dates, 10, async (ymd) => {
    try {
      return await eventsForDate(ymd, ymd === today ? "today" : ymd < today ? "past" : "future");
    } catch {
      failed++;
      return [] as EspnEvent[];
    }
  });
  return { events: collectEvents(lists), error: dates.length > 0 && failed === dates.length ? ERROR_NOTE : undefined };
}

export async function getLiveMatches(): Promise<Listing> {
  const r = await currentEvents();
  if ("error" in r) return { data: [], error: ERROR_NOTE };
  const live = sortLive(toMatches(r.value).filter((m) => m.state === "live"));
  return { data: r.staleSince ? live.map((m) => ({ ...m, staleSince: r.staleSince })) : live };
}

export async function getUpcomingMatches(days = 120): Promise<Listing> {
  const now = Date.now();
  const { events, error } = await listsFor(datesFrom(now, days + 1), now);
  const data = toMatches(events)
    .filter((m) => m.state === "upcoming" && Date.parse(m.startTime) >= now - DAY)
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  return error ? { data, error } : { data };
}

export async function getRecentResults(days = 14): Promise<Listing> {
  const now = Date.now();
  const { events, error } = await listsFor(datesFrom(now, -days), now);
  const endOf = (ev: EspnEvent | undefined, m: Match) => Date.parse(ev?.endDate ?? m.startTime);
  const byId = new Map(events.map((ev) => [ev.id, ev]));
  const rows = events.flatMap((ev) => {
    const m = eventToMatch(ev);
    return m && m.state === "result" ? [{ m, end: endOf(byId.get(ev.id), m) }] : [];
  });
  const data = rows
    .filter((r) => r.end >= now - days * DAY)
    .sort((a, b) => b.end - a.end)
    .map((r) => r.m);
  return error ? { data, error } : { data };
}

export async function getMatchPage(id: string): Promise<{ match: Match; scorecard?: EspnScorecard; error?: string } | undefined> {
  const parsed = parseMatchId(id);
  if (!parsed) return undefined;
  const { leagueId, eventId } = parsed;
  const r = await freshOrLastGood(() => summaryFresh(leagueId, eventId), () => summaryLastGood(leagueId, eventId));
  if ("error" in r) return undefined;
  const match = matchFromSummary(r.value, id);
  if (!match) return undefined;
  const links = (r.value as { header?: { links?: { href?: unknown }[] } } | null)?.header?.links;
  const href = links?.[0]?.href;
  const scorecard = mapSummary(r.value, typeof href === "string" ? href : undefined);
  const out = r.staleSince && match.state === "live" ? { ...match, staleSince: r.staleSince } : match;
  return { match: out, scorecard };
}

export async function getScopeDebug(): Promise<{ id: string; teams: string[]; classCard: string; description: string; kept: string | null; dropped: string | null }[]> {
  const now = Date.now();
  const [current, today] = await Promise.all([currentEvents(), listsFor([ymdOf(now)], now)]);
  const events = collectEvents([!("error" in current) ? current.value : [], today.events]);
  return events.map((ev) => {
    const s = scopeOf(ev);
    return {
      id: ev.id,
      teams: ev.teams,
      classCard: ev.classCard,
      description: ev.description,
      kept: "format" in s ? s.format : null,
      dropped: "dropped" in s ? s.dropped : null,
    };
  });
}
