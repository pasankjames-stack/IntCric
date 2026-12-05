import Link from "next/link";
import { getMatches, getScorecard } from "@/lib/cricket";
import { cricinfoLinkFor } from "@/lib/cricinfo";
import { getEspnScorecard } from "@/lib/espn";
import { lookupMatchFromScorecard } from "@/lib/espnMatch";
import { formatDateTime } from "@/lib/time";
import type { Result, Scorecard } from "@/lib/types";
import FormatBadge from "@/components/FormatBadge";
import LiveDot from "@/components/LiveDot";
import TeamRow from "@/components/TeamRow";
import InningsCard from "@/components/InningsCard";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";
import EmptyState from "@/components/EmptyState";
import { breakLabel } from "@/lib/matchText";
import DemoBadge from "@/components/DemoBadge";
import FullScorecardLink from "@/components/FullScorecardLink";
import MatchNotes from "@/components/MatchNotes";
import EspnSourceNote from "@/components/EspnSourceNote";

// Served as a ready-made page and rebuilt in the background at most every 60s
// (only when someone visits). Live scores data is cached separately in lib/, so this
// doesn't add any CricketData requests.
// No pages are built in advance; each is built on its first visit, then kept and
// refreshed in the background like the other pages.
export async function generateStaticParams() {
  return [];
}

export const revalidate = 60;

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The match list is cached, so this doesn't cost an extra API request.
  const list = await getMatches();
  const summary = list.data.find((m) => m.id === id);
  // ESPN's full scorecard first: it's free. CricketData's scorecard (which can cost a
  // request) is only loaded when ESPN doesn't have this match.
  const espnFirst = summary ? await getEspnScorecard(summary) : undefined;
  const card: Result<Scorecard | null> = espnFirst ? { data: null, demo: list.demo } : await getScorecard(id);
  const sc = card.data;

  const live = summary ? summary.state === "live" : sc ? !sc.ended : false;
  const format = summary?.format ?? sc?.format;
  const status = summary?.status || sc?.status;
  const title = summary?.series || sc?.name || "Match";

  // Free plan has no batting/bowling: use ESPN's full scorecard when it's exactly this
  // match (lib/espn.ts). Its header scores and toss are used too, so they always agree
  // with the cards. Otherwise the page shows CricketData's innings totals as before.
  const hasDetail = sc?.innings.some((i) => i.batting.length > 0) ?? false;
  // A finished match CricketData no longer lists still uses its remembered ESPN event.
  const lookup = summary ?? (sc ? lookupMatchFromScorecard(sc) : undefined);
  const espn = espnFirst ?? (!hasDetail && lookup && lookup !== summary ? await getEspnScorecard(lookup) : undefined);
  const venue = sc?.venue ?? espn?.venue ?? summary?.venue;

  // Prefer the scorecard's teams: they include every innings, not just the latest.
  const teams = espn?.teams.some((t) => t.score)
    ? espn.teams
    : sc?.teams.some((t) => t.score)
      ? sc.teams
      : (summary?.teams ?? sc?.teams ?? []);
  const toss = espn?.toss ?? sc?.toss;
  const innings = espn?.innings ?? sc?.innings ?? [];
  // The exact ESPNcricinfo page for this match, only needed when ESPN's scorecard isn't shown.
  const cricinfoLink = espn ? undefined : await cricinfoLinkFor(id, teams.map((t) => t.name));

  return (
    <>
      {live && <LiveRefresher seconds={120} />}
      <Link href="/" className="mb-2 inline-flex min-h-10 items-center text-sm text-neutral-600">
        ← Back
      </Link>

      <section className="mb-5 rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {format && <FormatBadge format={format} label={summary?.label} />}
            <span className="truncate text-xs text-neutral-600">{title}</span>
          </div>
          {live && <LiveDot label={breakLabel(status ?? "")} />}
          {card.demo && !live && <DemoBadge />}
        </div>
        <div className="space-y-2">
          {teams.map((t) => (
            <TeamRow key={t.name} team={t} />
          ))}
        </div>
        {status && <p className={`mt-3 text-base font-medium ${live ? "text-black" : "text-neutral-700"}`}>{status}</p>}
        <dl className="mt-3 space-y-0.5 text-xs text-neutral-500">
          {venue && <dd>{venue}</dd>}
          {(summary?.startTime || sc?.startTime) && <dd>{formatDateTime((summary?.startTime || sc?.startTime)!)} NZT</dd>}
          {toss && <dd>Toss: {toss}</dd>}
        </dl>
      </section>

      {card.error && !espn && <ErrorNote message={card.error} />}

      {innings.length > 0 ? (
        <div className="space-y-3">
          {[...innings].reverse().map((inn, i) => (
            <InningsCard key={inn.title + i} innings={inn} open={i === 0} />
          ))}
        </div>
      ) : (
        !card.error && <EmptyState text="Scorecard will appear once the match starts." />
      )}

      {espn ? (
        <>
          <MatchNotes closeOfPlay={espn.closeOfPlay} />
          <EspnSourceNote link={espn.link} />
        </>
      ) : (
        /* Free plan: innings totals only, so offer the full scorecard elsewhere. */
        sc &&
        sc.innings.length > 0 &&
        !hasDetail && <FullScorecardLink href={cricinfoLink} finished={!live} />
      )}

      {live && <p className="mt-4 text-center text-xs text-neutral-500">Scores refresh every 2 minutes.</p>}
    </>
  );
}
