import { getApiUsage, getLiveMatches } from "@/lib/cricket";
import { getTopHeadlines } from "@/lib/news";
import PageHeader from "@/components/PageHeader";
import TopLiveMatches from "@/components/TopLiveMatches";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";
import UsageMeter from "@/components/UsageMeter";
import LatestNews from "@/components/LatestNews";

export const dynamic = "force-dynamic";

// How often the page refreshes while open. Each refresh can cost 1 API request.
const LIVE_REFRESH_SECONDS = 120;

export default async function LivePage() {
  // News comes from RSS feeds, so the headline costs no CricketData requests.
  const [{ data, demo, error }, usage, headlines] = await Promise.all([getLiveMatches(), getApiUsage(), getTopHeadlines(3)]);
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
      {error && <ErrorNote message={error} />}
      {/* Top 3 live matches: Tests, then ODIs, then first-class. */}
      <TopLiveMatches matches={data} limit={3} emptyText="No matches in progress right now. Check Fixtures for what's next." />
      <div className="mt-2">
        <LatestNews items={headlines} />
      </div>
    </>
  );
}
