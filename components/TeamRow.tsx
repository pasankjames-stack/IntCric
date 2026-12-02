import type { TeamScore } from "@/lib/types";
import { findTestNation } from "@/lib/teams";

export default function TeamRow({ team, favourite }: { team: TeamScore; favourite?: boolean }) {
  const nation = findTestNation(team.name);
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2 text-base font-semibold">
        {nation && <span aria-hidden>{nation.flag}</span>}
        <span className="truncate">{team.name}</span>
        {favourite && <span className="text-amber-400" aria-label="favourite">★</span>}
      </span>
      {team.score && <span className="shrink-0 text-xl font-bold tabular-nums">{team.score}</span>}
    </div>
  );
}
