import { getApiUsage, getLiveMatches } from "@/lib/cricket";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";
import UsageMeter from "@/components/UsageMeter";

export const dynamic = "force-dynamic";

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
      <MatchList matches={data} emptyText="No matches in progress right now. Check Fixtures for what's next." />
    </>
  );
}
