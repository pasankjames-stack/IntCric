import Link from "next/link";
import { notFound } from "next/navigation";
import { getMatchPage } from "@/lib/matches";
import { formatDateTime, formatTime } from "@/lib/time";
import FormatBadge from "@/components/FormatBadge";
import LiveDot from "@/components/LiveDot";
import TeamRow from "@/components/TeamRow";
import InningsCard from "@/components/InningsCard";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";
import EmptyState from "@/components/EmptyState";
import { breakLabel } from "@/lib/matchText";
import MatchNotes from "@/components/MatchNotes";
import EspnSourceNote from "@/components/EspnSourceNote";

// Fetched fresh on every open (lib/matches falls back to the last good copy).
export const dynamic = "force-dynamic";

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await getMatchPage(id);
  if (!page) notFound();
  if ("error" in page) {
    return (
      <>
        <LiveRefresher seconds={30} />
        <Link href="/" className="mb-2 inline-flex min-h-10 items-center text-sm text-neutral-600">
          ← Back
        </Link>
        <ErrorNote message={page.error} />
      </>
    );
  }
  const { match, scorecard } = page;

  const live = match.state === "live";
  const asOf = match.staleSince ? formatTime(match.staleSince) : undefined;
  const venue = match.venue ?? scorecard?.venue;
  // The scorecard's teams include every innings, not just the latest.
  const teams = scorecard?.teams.some((t) => t.score) ? scorecard.teams : match.teams;
  const innings = scorecard?.innings ?? [];

  return (
    <>
      {live && <LiveRefresher seconds={120} />}
      <Link href="/" className="mb-2 inline-flex min-h-10 items-center text-sm text-neutral-600">
        ← Back
      </Link>

      <section className="mb-5 rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <FormatBadge format={match.format} label={match.label} />
            <span className="truncate text-xs text-neutral-600">{match.series}</span>
          </div>
          {live &&
            (asOf ? (
              <span className="shrink-0 whitespace-nowrap text-xs font-bold uppercase text-neutral-500">As of {asOf}</span>
            ) : (
              <LiveDot label={breakLabel(match.status)} />
            ))}
        </div>
        <div className="space-y-2">
          {teams.map((t) => (
            <TeamRow key={t.name} team={t} />
          ))}
        </div>
        {match.status && <p className={`mt-3 text-base font-medium ${live ? "text-black" : "text-neutral-700"}`}>{match.status}</p>}
        <dl className="mt-3 space-y-0.5 text-xs text-neutral-500">
          {venue && <dd>{venue}</dd>}
          <dd>{formatDateTime(match.startTime)} NZT</dd>
          {scorecard?.toss && <dd>Toss: {scorecard.toss}</dd>}
        </dl>
      </section>

      {innings.length > 0 ? (
        <div className="space-y-3">
          {[...innings].reverse().map((inn, i) => (
            <InningsCard key={inn.title + i} innings={inn} open={i === 0} />
          ))}
        </div>
      ) : (
        match.state === "upcoming" && <EmptyState text="Scorecard will appear once the match starts." />
      )}

      {scorecard && (
        <>
          <MatchNotes closeOfPlay={scorecard.closeOfPlay} />
          <EspnSourceNote link={scorecard.link} />
        </>
      )}

      {live && <p className="mt-4 text-center text-xs text-neutral-500">Scores refresh every 2 minutes.</p>}
    </>
  );
}
