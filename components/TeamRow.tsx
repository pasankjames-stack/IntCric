import type { TeamScore } from "@/lib/types";
import { findTestNation } from "@/lib/teams";

// Team name on the left, score on the right. Long Test scores wrap
// onto their own line instead of squashing the team name.
// compact: one line per team with a slightly smaller score (Live page).
export default function TeamRow({ team, favourite, compact = false }: { team: TeamScore; favourite?: boolean; compact?: boolean }) {
  const nation = findTestNation(team.name);
  return (
    <div className={`flex items-baseline justify-between gap-x-3 ${compact ? "" : "flex-wrap"}`}>
      <span className={`flex min-w-0 items-center gap-2 font-semibold ${compact ? "text-[15px]" : "text-base"}`}>
        {nation && <span aria-hidden>{nation.flag}</span>}
        <span className={compact ? "truncate" : ""}>{team.name}</span>
        {favourite && <span className="text-black" aria-label="favourite">★</span>}
      </span>
      {team.score && (
        <span className={`ml-auto shrink-0 font-bold tabular-nums ${compact ? "text-lg" : "text-xl"}`}>{team.score}</span>
      )}
    </div>
  );
}
