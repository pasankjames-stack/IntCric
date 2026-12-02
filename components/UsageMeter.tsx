import type { ApiUsage } from "@/lib/cricket";

// Shows how many CricketData requests have been used today, out of the daily limit.
// The bar turns red when 80% or more is used.
export default function UsageMeter({ usage }: { usage: ApiUsage }) {
  const pct = Math.min(100, Math.round((usage.used / usage.limit) * 100));
  const low = pct >= 80;
  const left = Math.max(0, usage.limit - usage.used);
  return (
    <div className="mb-4 rounded-2xl border border-neutral-200 px-4 py-3">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold">Data requests today</span>
        <span className={`tabular-nums ${low ? "font-bold text-red-600" : "text-neutral-600"}`}>
          {usage.used} / {usage.limit}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200" role="meter" aria-valuemin={0} aria-valuemax={usage.limit} aria-valuenow={usage.used} aria-label="Data requests used today">
        <div className={`h-full rounded-full ${low ? "bg-red-600" : "bg-black"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className={`mt-1.5 text-xs ${low ? "text-red-600" : "text-neutral-500"}`}>
        {left === 0 ? "Daily limit reached: scores will stop updating until it resets." : low ? `Running low: ${left} left today.` : `${left} left today.`}
      </p>
    </div>
  );
}
