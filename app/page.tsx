import { getLiveMatches } from "@/lib/cricket";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import LiveRefresher from "@/components/LiveRefresher";
import ErrorNote from "@/components/ErrorNote";

export const dynamic = "force-dynamic";

export default async function LivePage() {
  const { data, demo, error } = await getLiveMatches();
  return (
    <>
      <LiveRefresher seconds={60} />
      <PageHeader title="Live" subtitle="Updates every minute" demo={demo} />
      {error && <ErrorNote message={error} />}
      <MatchList matches={data} emptyText="No matches in progress right now. Check Fixtures for what's next." />
    </>
  );
}
