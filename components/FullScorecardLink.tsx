// On the free CricketData plan we only get innings totals, so this links to the full
// batting and bowling scorecard on ESPNcricinfo.
// href: the exact ESPNcricinfo match page if we found it (see lib/cricinfo.ts);
// otherwise we link to ESPNcricinfo's live scores or results page.
type Props = { href?: string; finished: boolean };

export default function FullScorecardLink({ href, finished }: Props) {
  const fallback = finished
    ? "https://www.espncricinfo.com/live-cricket-match-results"
    : "https://www.espncricinfo.com/live-cricket-score";
  return (
    <div className="mt-4 rounded-2xl border border-neutral-200 p-4">
      <p className="text-sm text-neutral-600">
        Batting and bowling details aren&apos;t included on the free data plan, so only innings totals are shown here.
      </p>
      <a
        href={href ?? fallback}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-black px-4 text-sm font-semibold text-white"
      >
        {href ? "Full scorecard on ESPNcricinfo ↗" : `Find it on ESPNcricinfo ${finished ? "results" : "live scores"} ↗`}
      </a>
    </div>
  );
}
