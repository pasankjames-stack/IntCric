import { Suspense } from "react";
import { getLiveMatches } from "@/lib/matches";
import PageHeader from "@/components/PageHeader";
import TopLiveMatches from "@/components/TopLiveMatches";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";
import LatestNewsSection from "@/components/LatestNewsSection";
import LatestNewsSkeleton from "@/components/LatestNewsSkeleton";

// Fetched fresh on every open (lib/matches falls back to the last good copy).
export const dynamic = "force-dynamic";

const LIVE_REFRESH_SECONDS = 120;

export default async function LivePage() {
  const { data, error } = await getLiveMatches();
  return (
    <>
      <LiveRefresher seconds={LIVE_REFRESH_SECONDS} />
      <PageHeader title="Live" subtitle="Updates every 2 minutes" />
      {error && data.length === 0 && <ErrorNote message={error} />}
      {!(error && data.length === 0) && (
        <TopLiveMatches matches={data} limit={3} emptyText="No matches in progress right now. Check Fixtures for what's next." />
      )}
      {/* News loads separately so it never holds up the scores. */}
      <div className="mt-2">
        <Suspense fallback={<LatestNewsSkeleton />}>
          <LatestNewsSection />
        </Suspense>
      </div>
    </>
  );
}
