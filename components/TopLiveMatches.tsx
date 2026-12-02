"use client";

import { useState } from "react";
import type { Format, Match } from "@/lib/types";
import { useFavourites } from "@/lib/useFavourites";
import MatchCard from "./MatchCard";
import EmptyState from "./EmptyState";

// The Live page's match list: the top few live matches, with a button to show the rest.
// Order: Tests, then ODIs, then first-class. Within a format, favourite teams come
// first, then the match that started earliest.
const FORMAT_ORDER: Record<Format, number> = { Test: 0, ODI: 1, "First-class": 2 };

type Props = {
  matches: Match[];
  limit?: number;
  emptyText: string;
};

export default function TopLiveMatches({ matches, limit = 3, emptyText }: Props) {
  const { favourites } = useFavourites();
  const [showAll, setShowAll] = useState(false);

  if (matches.length === 0) return <EmptyState text={emptyText} />;

  const isFav = (m: Match) => (m.teams.some((t) => favourites.includes(t.name)) ? 0 : 1);
  const sorted = [...matches].sort(
    (a, b) =>
      FORMAT_ORDER[a.format] - FORMAT_ORDER[b.format] || isFav(a) - isFav(b) || a.startTime.localeCompare(b.startTime),
  );
  const shown = showAll ? sorted : sorted.slice(0, limit);
  const hidden = sorted.length - limit;

  return (
    <div>
      <div className="space-y-3">
        {shown.map((m) => (
          <MatchCard key={m.id} match={m} favourites={favourites} />
        ))}
      </div>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full border border-neutral-300 text-sm font-semibold"
        >
          {showAll ? "Show fewer" : `Show all live matches (${sorted.length})`}
        </button>
      )}
    </div>
  );
}
