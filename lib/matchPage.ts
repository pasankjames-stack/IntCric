// Turns the fresh-or-last-good summary result into what the match page shows. Pure; tested in matchPage.test.ts.
import type { Match } from "./types";
import { mapSummary, type EspnScorecard } from "./espnScorecard";
import { matchFromSummary } from "./espnToMatch";

export type MatchPage = { match: Match; scorecard?: EspnScorecard } | { error: string };

export const MATCH_ERROR_NOTE = "Couldn't load scores — try again shortly.";

// undefined means "no such match" (not found page); { error } means ESPN is down with no saved copy.
export function matchPageFrom(r: { value: unknown; staleSince?: string } | { error: string }, id: string): MatchPage | undefined {
  if ("error" in r) return { error: MATCH_ERROR_NOTE };
  const match = matchFromSummary(r.value, id);
  if (!match) return undefined;
  const links = (r.value as { header?: { links?: { href?: unknown }[] } } | null)?.header?.links;
  const href = links?.[0]?.href;
  const scorecard = mapSummary(r.value, typeof href === "string" ? href : undefined);
  return { match: r.staleSince && match.state === "live" ? { ...match, staleSince: r.staleSince } : match, scorecard };
}
