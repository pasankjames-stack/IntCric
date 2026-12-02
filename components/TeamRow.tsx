import type { TeamScore } from "@/lib/types";
import { findTestNation } from "@/lib/teams";

// Team name on the left, score on the right. Long Test scores wrap
// onto their own line instead of squashing the team name.
export default function TeamRow({ team, favourite }: { team: TeamScore; favourite?: boolean }) {
  const nation = findTestNation(team.name);
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <span className="flex items-center gap-2 text-base font-semibold">
        {nation && <span aria-hidden>{nation.flag}</span>}
        <span>{team.name}</span>
        {favourite && <span className="text-amber-400" aria-label="favourite">★</span>}
      </span>
      {team.score && <span className="ml-auto text-xl font-bold tabular-nums">{team.score}</span>}
    </div>
  );
}
