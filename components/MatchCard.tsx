import Link from "next/link";
import type { Match } from "@/lib/types";
import { formatDateTime, formatTime } from "@/lib/time";
import FormatBadge from "./FormatBadge";
import LiveDot from "./LiveDot";
import TeamRow from "./TeamRow";
import { breakLabel, dayNumber, groundName, situationLine } from "@/lib/matchText";

type Props = {
  match: Match;
  favourites?: string[];
  timeOnly?: boolean; // on Fixtures the day is already in the heading
  compact?: boolean; // tighter card for the Live page, so it fits on one screen
};

export default function MatchCard({ match, favourites = [], timeOnly = false, compact = false }: Props) {
  const when = (timeOnly ? formatTime(match.startTime) : formatDateTime(match.startTime)) + " NZT";
  // Live page (compact): top line is "Ground · Day N" (just the ground for ODIs);
  // the session and match situation go on a line under the scores.
  const day = match.format === "ODI" ? undefined : dayNumber(match);
  const topLine =
    match.state === "upcoming"
      ? when
      : [groundName(match.venue), day ? `Day ${day}` : undefined].filter(Boolean).join(" · ") || match.series;
  // A live score that couldn't be refreshed says how old it is instead of LIVE.
  const asOf = match.staleSince ? formatTime(match.staleSince) : undefined;
  const bottomLine = asOf ? `Score as of ${asOf} NZT · tap for latest` : match.state === "upcoming" ? undefined : situationLine(match);
  return (
    <Link
      href={`/match/${match.id}`}
      // Don't preload match pages: lists can have dozens, and an unvisited match page
      // can cost a CricketData request. They load when tapped.
      prefetch={false}
      className={`block rounded-2xl border border-neutral-200 bg-neutral-50 active:bg-neutral-100 ${compact ? "px-3.5 py-2" : "p-4"}`}
    >
      <div className={`flex items-center justify-between gap-2 ${compact ? "mb-1.5" : "mb-3"}`}>
        <div className="flex min-w-0 items-center gap-2">
          <FormatBadge format={match.format} label={match.label} />
          {compact ? (
            <span className="truncate text-[13px] font-medium text-black">{topLine}</span>
          ) : (
            <span className="truncate text-xs text-neutral-600">{match.series}</span>
          )}
        </div>
        {match.state === "live" &&
          (asOf ? (
            <span className="shrink-0 whitespace-nowrap text-xs font-bold uppercase text-neutral-500">As of {asOf}</span>
          ) : (
            <LiveDot label={breakLabel(match.status)} />
          ))}
      </div>

      <div className={compact ? "space-y-0.5" : "space-y-1.5"}>
        {match.teams.map((t) => (
          <TeamRow key={t.name} team={t} favourite={favourites.includes(t.name)} compact={compact} />
        ))}
      </div>

      {compact ? (
        bottomLine && <p className="mt-1 truncate text-[13px] text-neutral-600">{bottomLine}</p>
      ) : (
        <p className={`mt-3 text-sm ${match.state === "live" ? "text-black" : "text-neutral-600"}`}>
          {match.state === "upcoming" ? when : match.status}
        </p>
      )}
    </Link>
  );
}
