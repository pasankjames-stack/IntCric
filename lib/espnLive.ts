// Refreshes live cards from ESPN inside getMatches (lib/cricket.ts). The rules are in
// lib/liveOverlay.ts; this only connects them to the real, cached ESPN calls.
import "server-only";
import type { Match } from "./types";
import { espnLiveDeps } from "./espn";
import { freshenLiveDetailed, type Freshness, type LiveOutcome } from "./liveOverlay";

const espnOff = () => process.env.CRICKET_FULL_SCORECARD?.trim().toLowerCase() === "true";

// The matches with live candidates refreshed, plus what happened to each (for debugging).
// Never throws.
export async function freshenLiveMatches(matches: Match[], freshness: Freshness): Promise<{ matches: Match[]; outcomes: (LiveOutcome | undefined)[] }> {
  if (espnOff()) return { matches, outcomes: [] };
  try {
    const outcomes = await freshenLiveDetailed(matches, freshness, espnLiveDeps);
    return { matches: matches.map((m, i) => outcomes[i]?.match ?? m), outcomes };
  } catch {
    return { matches, outcomes: [] };
  }
}
