import { Suspense } from "react";
import { getApiUsage, getLiveMatches } from "@/lib/cricket";
import PageHeader from "@/components/PageHeader";
import TopLiveMatches from "@/components/TopLiveMatches";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";
import UsageMeter from "@/components/UsageMeter";
import LatestNewsSection from "@/components/LatestNewsSection";
import LatestNewsSkeleton from "@/components/LatestNewsSkeleton";

// Served as a ready-made page and rebuilt in the background at most every 60s
// (only when someone visits). Live scores data is cached separately in lib/, so this
// doesn't add any CricketData requests.
export const revalidate = 60;

// How often the page refreshes while open. Each refresh can cost 1 API request.
const LIVE_REFRESH_SECONDS = 120;

export default async function LivePage() {
  const [{ data, demo, error }, usage] = await Promise.all([getLiveMatches(), getApiUsage()]);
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
      {/* News loads separately (RSS feeds, no CricketData requests) so it never holds up the scores. */}
      <div className="mt-2">
        <Suspense fallback={<LatestNewsSkeleton />}>
          <LatestNewsSection />
        </Suspense>
      </div>
    </>
  );
}
