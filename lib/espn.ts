// ESPN data layer: fetches ESPN's public cricket JSON. Pure parsing lives in espnMatch.ts
// and espnToMatch.ts; fresh-or-last-good logic in freshness.ts. Cached functions throw on
// failure, so a failure is never saved.
import "server-only";
import { unstable_cache } from "next/cache";
import { isScorepanel, parseScorepanel, trimSummary, type EspnEvent } from "./espnMatch";
import { mapSummaryHeader } from "./espnScorecard";
import type { Saved } from "./freshness";

// ESPN_API_BASE is only for testing against a fake server.
const ESPN_BASE = process.env.ESPN_API_BASE || "https://site.web.api.espn.com/apis/site/v2";
const TIMEOUT_MS = 5000;
const LAST_GOOD_SECONDS = 30;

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

// Like fetchJson, but a 200 with an unusable body is a failure too.
async function fetchScorepanel(url: string): Promise<EspnEvent[]> {
  const json = await fetchJson(url);
  if (!isScorepanel(json)) throw new Error("ESPN returned an unusable scorecard list");
  return parseScorepanel(json);
}

async function fetchSummary(url: string): Promise<unknown> {
  const json = await fetchJson(url);
  if (!mapSummaryHeader(json)) throw new Error("ESPN returned an unusable match summary");
  return trimSummary(json);
}

const scorepanelUrl = (ymd?: string) => `${ESPN_BASE}/sports/cricket/scorepanel${ymd ? `?dates=${ymd}` : ""}`;
const summaryUrl = (leagueId: string, eventId: string) => `${ESPN_BASE}/sports/cricket/${leagueId}/summary?event=${eventId}`;

// The current (live and recent) list, straight from ESPN.
export function currentEventsFresh(): Promise<EspnEvent[]> {
  return fetchScorepanel(scorepanelUrl());
}

export const currentEventsLastGood: () => Promise<Saved<EspnEvent[]>> = unstable_cache(
  async () => ({ value: await fetchScorepanel(scorepanelUrl()), fetchedAt: Date.now() }),
  ["espn-current-lastgood"],
  { revalidate: LAST_GOOD_SECONDS },
);

const datePast = unstable_cache(async (ymd: string) => await fetchScorepanel(scorepanelUrl(ymd)), ["espn-date-past"], {
  revalidate: 24 * 60 * 60,
});
const dateToday = unstable_cache(async (ymd: string) => await fetchScorepanel(scorepanelUrl(ymd)), ["espn-date-today"], {
  revalidate: 300,
});
const dateFuture = unstable_cache(async (ymd: string) => await fetchScorepanel(scorepanelUrl(ymd)), ["espn-date-future"], {
  revalidate: 6 * 60 * 60,
});

// One date's event list (ymd = UTC YYYYMMDD). Throws when ESPN fails; nothing is saved then.
export function eventsForDate(ymd: string, kind: "past" | "today" | "future"): Promise<EspnEvent[]> {
  return (kind === "past" ? datePast : kind === "today" ? dateToday : dateFuture)(ymd);
}

export function summaryFresh(leagueId: string, eventId: string): Promise<unknown> {
  return fetchSummary(summaryUrl(leagueId, eventId));
}

export const summaryLastGood: (leagueId: string, eventId: string) => Promise<Saved<unknown>> = unstable_cache(
  async (leagueId: string, eventId: string) => ({ value: await fetchSummary(summaryUrl(leagueId, eventId)), fetchedAt: Date.now() }),
  ["espn-summary-lastgood"],
  { revalidate: LAST_GOOD_SECONDS },
);
