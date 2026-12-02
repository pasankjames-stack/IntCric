// On the free CricketData plan we only get innings totals, so this explains that
// and links to a web search for the full batting and bowling scorecard.
export default function FullScorecardLink({ query }: { query: string }) {
  const href = `https://www.google.com/search?q=${encodeURIComponent(`${query} full scorecard`)}`;
  return (
    <div className="mt-4 rounded-2xl border border-neutral-200 p-4">
      <p className="text-sm text-neutral-600">
        Batting and bowling details aren&apos;t included on the free data plan, so only innings totals are shown here.
      </p>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-black px-4 text-sm font-semibold text-white"
      >
        Full scorecard on the web ↗
      </a>
    </div>
  );
}
