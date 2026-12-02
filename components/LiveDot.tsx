// The corner badge: a pulsing red LIVE, or a grey label during a break
// ("Stumps", "Innings break", "Lunch", "Tea").
export default function LiveDot({ label }: { label?: string }) {
  if (label) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-bold uppercase text-neutral-500">
        <span className="h-2 w-2 rounded-full bg-neutral-400" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold uppercase text-red-600">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
      </span>
      Live
    </span>
  );
}
