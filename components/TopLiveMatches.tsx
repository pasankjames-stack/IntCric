"use client";

import { useState } from "react";
import type { Match } from "@/lib/types";
import { PRIORITY_TEAMS, sortLive } from "@/lib/priority";
import MatchCard from "./MatchCard";
import EmptyState from "./EmptyState";

// The Live page's match list: the top few live matches, with a button to show the rest.
// Order comes from sortLive (SL/NZ Tests, other Tests, SL/NZ ODIs, other ODIs, first-class).

type Props = {
  matches: Match[];
  limit?: number;
  emptyText: string;
};

export default function TopLiveMatches({ matches, limit = 3, emptyText }: Props) {
  const [showAll, setShowAll] = useState(false);

  if (matches.length === 0) return <EmptyState text={emptyText} />;

  const sorted = sortLive(matches);
  const shown = showAll ? sorted : sorted.slice(0, limit);
  const hidden = sorted.length - limit;

  return (
    <div>
      <div className="space-y-2">
        {shown.map((m) => (
          <MatchCard key={m.id} match={m} favourites={PRIORITY_TEAMS} compact />
        ))}
      </div>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="flex min-h-9 w-full items-center justify-center text-sm font-semibold text-neutral-600"
        >
          {showAll ? "Show fewer ▴" : `Show all ${sorted.length} live matches ▾`}
        </button>
      )}
    </div>
  );
}
