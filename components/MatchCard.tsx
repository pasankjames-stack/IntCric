import Link from "next/link";
import type { Match } from "@/lib/types";
import { formatDateTime, formatTime } from "@/lib/time";
import FormatBadge from "./FormatBadge";
import LiveDot from "./LiveDot";
import TeamRow from "./TeamRow";

type Props = {
  match: Match;
  favourites?: string[];
  timeOnly?: boolean; // on Fixtures the day is already in the heading
};

export default function MatchCard({ match, favourites = [], timeOnly = false }: Props) {
  const when = (timeOnly ? formatTime(match.startTime) : formatDateTime(match.startTime)) + " NZT";
  return (
    <Link
      href={`/match/${match.id}`}
      className="block rounded-2xl border border-neutral-800 bg-neutral-900 p-4 active:bg-neutral-800"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <FormatBadge format={match.format} />
          <span className="truncate text-xs text-neutral-400">{match.series}</span>
        </div>
        {match.state === "live" && <LiveDot />}
      </div>

      <div className="space-y-1.5">
        {match.teams.map((t) => (
          <TeamRow key={t.name} team={t} favourite={favourites.includes(t.name)} />
        ))}
      </div>

      <p className={`mt-3 text-sm ${match.state === "live" ? "text-white" : "text-neutral-400"}`}>
        {match.state === "upcoming" ? when : match.status}
      </p>
    </Link>
  );
}
