// ESPN data layer for the in-app scorecard: fetches and caches ESPN's public match data
// (no CricketData requests). Matching and mapping are pure and live in espnMatch.ts and
// espnScorecard.ts. Spec: docs/superpowers/specs/2026-12-04-in-app-scorecard-design.md.
import "server-only";
import { unstable_cache } from "next/cache";
import type { Match } from "./types";
import { espnDatesFor, findEspnEvent, parseScorepanel, reject, sameTeamName, shouldLookUp, startsWithinADay, type EspnEvent } from "./espnMatch";
import { mapSummary, mapSummaryHeader, type EspnHeader, type EspnScorecard } from "./espnScorecard";
import type { LiveDeps } from "./liveOverlay";

// ESPN_API_BASE is only for testing against a fake server.
const ESPN_BASE = process.env.ESPN_API_BASE || "https://site.web.api.espn.com/apis/site/v2";
const TIMEOUT_MS = 5000;
const PANEL_CACHE = 120; // seconds
const DATE_PANEL_CACHE = 6 * 60 * 60; // a past date's match list rarely changes
const LIVE_SUMMARY_CACHE = 120;
const LIVE_HEADER_CACHE = 60;
const FINISHED_SUMMARY_CACHE = 24 * 60 * 60;
const REMEMBER_FOR = 21 * 24 * 60 * 60;

// Identical requests already on their way are shared instead of sent again.
const inFlight = new Map<string, Promise<unknown>>();

function fetchJson(url: string): Promise<unknown> {
  let request = inFlight.get(url);
  if (!request) {
    request = fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) })
      .then((res) => {
        if (!res.ok) throw new Error(`ESPN ${res.status}`);
        return res.json();
      })
      .finally(() => inFlight.delete(url));
    inFlight.set(url, request);
  }
  return request;
}

// All of these go through unstable_cache: ready-made (ISR) pages can't make unsaved
// requests. A thrown error is never saved.
// fetchedAt is the real fetch time (saved with it), so a copy kept while ESPN is down
// can be recognised as old.
const cachedPanelWithTime = unstable_cache(
  async () => ({ events: parseScorepanel(await fetchJson(`${ESPN_BASE}/sports/cricket/scorepanel`)), fetchedAt: Date.now() }),
  ["espn-scorepanel-v2"],
  { revalidate: PANEL_CACHE },
);
const cachedPanel = async () => (await cachedPanelWithTime()).events;

// ESPN's match list for one date (YYYYMMDD), for results no longer in the current list.
const cachedPanelForDate = unstable_cache(
  async (ymd: string) => parseScorepanel(await fetchJson(`${ESPN_BASE}/sports/cricket/scorepanel?dates=${ymd}`)),
  ["espn-scorepanel-date"],
  { revalidate: DATE_PANEL_CACHE },
);

// The ESPN event for our match: the current list first, then the lists for its dates.
async function findEvent(match: Match): Promise<EspnEvent | undefined> {
  const current = findEspnEvent(match, await cachedPanel());
  if (current) return current;
  for (const ymd of espnDatesFor(match)) {
    const found = findEspnEvent(match, await cachedPanelForDate(ymd));
    if (found) return found;
  }
  return undefined;
}

async function summaryScorecard(leagueId: string, eventId: string, link: string): Promise<EspnScorecard> {
  const json = await fetchJson(`${ESPN_BASE}/sports/cricket/${leagueId}/summary?event=${eventId}`);
  const scorecard = mapSummary(json, link || undefined);
  if (!scorecard) throw new Error("No scorecard in ESPN summary");
  return scorecard;
}

const liveScorecard = unstable_cache(summaryScorecard, ["espn-scorecard-live"], { revalidate: LIVE_SUMMARY_CACHE });
const finishedScorecard = unstable_cache(summaryScorecard, ["espn-scorecard-final"], { revalidate: FINISHED_SUMMARY_CACHE });

// Just the summary's header (state, status, every innings) for the Live page's cards.
const cachedHeader = unstable_cache(
  async (leagueId: string, eventId: string): Promise<{ header: EspnHeader; fetchedAt: number }> => {
    const header = mapSummaryHeader(await fetchJson(`${ESPN_BASE}/sports/cricket/${leagueId}/summary?event=${eventId}`));
    if (!header) throw new Error("No header in ESPN summary"); // not saved
    return { header, fetchedAt: Date.now() };
  },
  ["espn-header-live"],
  { revalidate: LIVE_HEADER_CACHE },
);

type SavedEvent = Pick<EspnEvent, "id" | "leagueId" | "date" | "link">;

// Write-once store in the server cache: pass a value to save it, omit it to read.
async function rememberedEvent(matchId: string, value?: SavedEvent): Promise<SavedEvent | undefined> {
  try {
    return await unstable_cache(
      async () => {
        if (!value) throw new Error("not stored");
        return value;
      },
      ["espn-event", matchId],
      { revalidate: REMEMBER_FOR },
    )();
  } catch {
    return undefined;
  }
}

// The real ESPN calls behind the Live page's refresh (lib/liveOverlay.ts).
export const espnLiveDeps: LiveDeps = {
  panel: () => cachedPanelWithTime(),
  datePanel: (ymd) => cachedPanelForDate(ymd),
  header: (leagueId, eventId) => cachedHeader(leagueId, eventId),
  remembered: (matchId, value) => rememberedEvent(matchId, value),
};

// The full ESPN scorecard for one of our matches, or undefined (never throws).
// undefined when: the paid CricketData scorecard is on, the match hasn't started, no
// single ESPN event matches exactly, or ESPN is unreachable.
export async function getEspnScorecard(match: Match): Promise<EspnScorecard | undefined> {
  if (process.env.CRICKET_FULL_SCORECARD?.trim().toLowerCase() === "true") return undefined;
  if (!shouldLookUp(match)) return undefined;
  try {
    let event = await rememberedEvent(match.id);
    if (event && !startsWithinADay(event.date, match)) event = undefined;
    if (!event) {
      const found = await findEvent(match);
      if (!found) return undefined;
      event = { id: found.id, leagueId: found.leagueId, date: found.date, link: found.link };
      await rememberedEvent(match.id, event);
    }
    const load = match.state === "result" ? finishedScorecard : liveScorecard;
    return await load(event.leagueId, event.id, event.link ?? "");
  } catch {
    return undefined;
  }
}

// For /api/debug?espn=match: for each of our matches, which ESPN event was chosen and
// why other plausible ones (sharing at least one team) were rejected.
export async function espnMatchDebug(matches: Match[]) {
  const panel = await cachedPanel().catch((e) => {
    throw new Error(`ESPN scorepanel unavailable: ${e}`);
  });
  return Promise.all(
    matches.map(async (m) => {
      const ours = m.teams.map((t) => t.name);
      const plausible = panel.filter((ev) => ev.teams.some((t) => ours.some((o) => sameTeamName(o, t) || t.toLowerCase().includes(o.toLowerCase()))));
      return {
        id: m.id,
        teams: ours,
        format: m.format,
        label: m.label ?? null,
        startTime: m.startTime,
        state: m.state,
        lookedUp: shouldLookUp(m),
        saved: (await rememberedEvent(m.id)) ?? null,
        chosen: findEspnEvent(m, panel)?.id ?? null,
        candidates: plausible.map((ev) => ({
          id: ev.id,
          teams: ev.teams,
          description: ev.description,
          classCard: ev.classCard,
          internationalClassId: ev.internationalClassId,
          date: ev.date,
          rejectedBecause: reject(m, ev) ?? null,
        })),
      };
    }),
  );
}
