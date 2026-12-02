// On the free CricketData plan we only get innings totals, so this links to the full
// batting and bowling scorecard on ESPNcricinfo.
//
// CricketData doesn't know ESPNcricinfo's own match ids, so we can't build the exact
// page address. Instead we use DuckDuckGo's "!ducky" (I'm feeling lucky) search limited
// to espncricinfo.com, which jumps straight to the top result: the match's scorecard.
type Props = {
  teams: string[]; // e.g. ["New Zealand", "India"]
  label?: string; // e.g. "2nd Test"
  format?: string; // used when there's no label, e.g. "Test"
  startTime?: string; // ISO date, for the year
};

export function cricinfoScorecardUrl({ teams, label, format, startTime }: Props): string {
  const year = startTime ? new Date(startTime).getUTCFullYear() : "";
  const query = `${teams.join(" vs ")} ${label ?? format ?? ""} ${year} full scorecard site:espncricinfo.com`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(`!ducky ${query.replace(/\s+/g, " ").trim()}`)}`;
}

export default function FullScorecardLink(props: Props) {
  return (
    <div className="mt-4 rounded-2xl border border-neutral-200 p-4">
      <p className="text-sm text-neutral-600">
        Batting and bowling details aren&apos;t included on the free data plan, so only innings totals are shown here.
      </p>
      <a
        href={cricinfoScorecardUrl(props)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-black px-4 text-sm font-semibold text-white"
      >
        Full scorecard on ESPNcricinfo ↗
      </a>
    </div>
  );
}
