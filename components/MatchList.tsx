"use client";

import { useState } from "react";
import type { Match } from "@/lib/types";
import { formatDay } from "@/lib/time";
import { PRIORITY_TEAMS, isPriority } from "@/lib/priority";
import FormatFilter, { type FormatChoice } from "./FormatFilter";
import MatchCard from "./MatchCard";
import EmptyState from "./EmptyState";

type Props = {
  matches: Match[];
  emptyText: string;
  groupByDay?: boolean; // used on Fixtures
  showFilter?: boolean;
};

export default function MatchList({ matches, emptyText, groupByDay = false, showFilter = true }: Props) {
  const [format, setFormat] = useState<FormatChoice>("All");

  const filtered = matches.filter((m) => format === "All" || m.format === format);
  const pinned = filtered.filter(isPriority);
  const rest = filtered.filter((m) => !isPriority(m));

  return (
    <div>
      {showFilter && <FormatFilter value={format} onChange={setFormat} />}

      {filtered.length === 0 && <EmptyState text={emptyText} />}

      {pinned.length > 0 && (
        <Section title="★ Your teams">
          <Cards matches={pinned} favourites={PRIORITY_TEAMS} groupByDay={groupByDay} />
        </Section>
      )}

      {rest.length > 0 && (
        <Section title={pinned.length > 0 ? "Everything else" : undefined}>
          <Cards matches={rest} favourites={PRIORITY_TEAMS} groupByDay={groupByDay} />
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      {title && <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-600">{title}</h2>}
      {children}
    </section>
  );
}

function Cards({ matches, favourites, groupByDay }: { matches: Match[]; favourites: string[]; groupByDay: boolean }) {
  if (!groupByDay) {
    return (
      <div className="space-y-3">
        {matches.map((m) => (
          <MatchCard key={m.id} match={m} favourites={PRIORITY_TEAMS} />
        ))}
      </div>
    );
  }

  const days = new Map<string, Match[]>();
  for (const m of matches) {
    const day = formatDay(m.startTime);
    days.set(day, [...(days.get(day) || []), m]);
  }
  return (
    <div className="space-y-5">
      {[...days.entries()].map(([day, list]) => (
        <div key={day}>
          <h3 className="mb-2 text-base font-semibold text-neutral-800">{day}</h3>
          <div className="space-y-3">
            {list.map((m) => (
              <MatchCard key={m.id} match={m} favourites={PRIORITY_TEAMS} timeOnly />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
