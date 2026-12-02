import type { Innings } from "@/lib/types";
import BattingTable from "./BattingTable";
import BowlingTable from "./BowlingTable";
import FallOfWickets from "./FallOfWickets";

// One innings, collapsible. The latest innings starts open.
export default function InningsCard({ innings, open }: { innings: Innings; open: boolean }) {
  // Free API plan: totals only, so show a simple row instead of an expandable card.
  if (innings.batting.length === 0 && innings.bowling.length === 0) {
    return (
      <div className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 px-4">
        <span className="min-w-0 font-semibold">{innings.title}</span>
        {innings.total && <span className="shrink-0 whitespace-nowrap text-lg font-bold tabular-nums">{innings.total}</span>}
      </div>
    );
  }

  return (
    <details open={open} className="group rounded-2xl border border-neutral-800 bg-neutral-900">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4">
        <span className="min-w-0 font-semibold">{innings.title}</span>
        <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          {innings.total && <span className="text-lg font-bold tabular-nums">{innings.total}</span>}
          <span className="text-neutral-500 transition group-open:rotate-180">▾</span>
        </span>
      </summary>
      <div className="space-y-4 border-t border-neutral-800 px-4 pb-4 pt-2">
        <BattingTable rows={innings.batting} />
        {innings.extras && <p className="text-sm text-neutral-400">Extras: {innings.extras}</p>}
        <FallOfWickets items={innings.fallOfWickets} />
        <BowlingTable rows={innings.bowling} />
      </div>
    </details>
  );
}
