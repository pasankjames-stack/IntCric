import Link from "next/link";
import { notFound } from "next/navigation";
import { getMatches } from "@/lib/cricket";
import { getNews } from "@/lib/news";
import { teamBySlug } from "@/lib/teams";
import MatchList from "@/components/MatchList";
import NewsList from "@/components/NewsList";
import FavouriteButton from "@/components/FavouriteButton";
import DemoBadge from "@/components/DemoBadge";

export const dynamic = "force-dynamic";

export default async function TeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const team = teamBySlug(slug);
  if (!team) notFound();

  const [matches, news] = await Promise.all([getMatches(), getNews(team.name)]);
  const mine = matches.data
    // National team only; domestic first-class sides aren't listed here.
    .filter((m) => m.teams.some((t) => t.name === team.name))
    .sort((a, b) => {
      const order = { live: 0, upcoming: 1, result: 2 };
      return order[a.state] - order[b.state] || a.startTime.localeCompare(b.startTime);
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
        <MatchList matches={mine} showFilter={false} pinFavourites={false} emptyText={`No ${team.name} matches this week.`} />
      </div>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-600">News</h2>
      <NewsList items={news.data} showToggle={false} />
    </>
  );
}
