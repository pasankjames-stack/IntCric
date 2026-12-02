import type { ApiUsage } from "@/lib/cricket";

// A quiet note of how many CricketData requests have been used today.
// Grey normally; red once 80% of the daily limit is used.
export default function UsageMeter({ usage }: { usage: ApiUsage }) {
  const low = usage.used >= usage.limit * 0.8;
  return (
    <span className={low ? "text-red-600" : "text-neutral-400"} title="Data requests used today">
      {usage.used}/{usage.limit} requests today
    </span>
  );
}
