import Link from "next/link";
import { notFound } from "next/navigation";
import { getLiveMatches, getRecentResults, getUpcomingMatches } from "@/lib/cricket";
import { getNews } from "@/lib/news";
import { teamBySlug } from "@/lib/teams";
import MatchList from "@/components/MatchList";
import NewsList from "@/components/NewsList";
import FavouriteButton from "@/components/FavouriteButton";
import DemoBadge from "@/components/DemoBadge";

// Served as a ready-made page and rebuilt in the background at most every 120s
// (only when someone visits). Team matches and news data is cached separately in lib/, so this
// doesn't add any CricketData requests.
// No pages are built in advance; each is built on its first visit, then kept and
// refreshed in the background like the other pages.
export async function generateStaticParams() {
  return [];
}

export const revalidate = 120;

export default async function TeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const team = teamBySlug(slug);
  if (!team) notFound();

  // Live now, the next 4 months and the last 14 days.
  const [live, upcoming, results, news] = await Promise.all([
    getLiveMatches(),
    getUpcomingMatches(120),
    getRecentResults(14),
    getNews(team.name),
  ]);
  const matches = { demo: live.demo, data: [...live.data, ...upcoming.data, ...results.data] };
  const mine = matches.data
    // National team only; domestic first-class sides aren't listed here.
    .filter((m) => m.teams.some((t) => t.name === team.name))
    .sort((a, b) => {
      const order = { live: 0, upcoming: 1, result: 2 };
      // Results newest first; everything else soonest first.
      const byTime = a.state === "result" ? b.startTime.localeCompare(a.startTime) : a.startTime.localeCompare(b.startTime);
      return order[a.state] - order[b.state] || byTime;
    });

  return (
    <>
      <Link href="/teams" className="mb-2 inline-flex min-h-10 items-center text-sm text-neutral-600">
        ← Teams
      </Link>
      <header className="mb-5 flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-2xl font-bold">
          <span aria-hidden>{team.flag}</span>
          {team.name}
        </h1>
        <div className="flex items-center gap-2">
          {matches.demo && <DemoBadge />}
          <FavouriteButton team={team.name} />
        </div>
      </header>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-600">Matches</h2>
      <div className="mb-8">
        <MatchList matches={mine} showFilter={false} pinFavourites={false} emptyText={`No ${team.name} matches in the last 2 weeks or next 4 months.`} />
      </div>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-600">News</h2>
      <NewsList items={news.data} showToggle={false} />
    </>
  );
}
