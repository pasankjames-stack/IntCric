import { getApiUsage, getLiveMatches } from "@/lib/cricket";
import { getTopHeadline } from "@/lib/news";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";
import UsageMeter from "@/components/UsageMeter";
import HeadlineCard from "@/components/HeadlineCard";

export const dynamic = "force-dynamic";

// How often the page refreshes while open. Each refresh can cost 1 API request.
const LIVE_REFRESH_SECONDS = 120;

export default async function LivePage() {
  // News comes from RSS feeds, so the headline costs no CricketData requests.
  const [{ data, demo, error }, usage, headline] = await Promise.all([getLiveMatches(), getApiUsage(), getTopHeadline()]);
  return (
    <>
      <LiveRefresher seconds={LIVE_REFRESH_SECONDS} />
      <PageHeader
        title="Live"
        subtitle={
          <>
            Updates every 2 minutes
            {usage && (
              <>
                {" · "}
                <UsageMeter usage={usage} />
              </>
            )}
          </>
        }
        demo={demo}
      />
      {headline && <HeadlineCard item={headline} />}
      {error && <ErrorNote message={error} />}
      <MatchList matches={data} emptyText="No matches in progress right now. Check Fixtures for what's next." />
    </>
  );
}
