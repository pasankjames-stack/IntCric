import { getRecentResults } from "@/lib/cricket";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import ErrorNote from "@/components/ErrorNote";

// Served as a ready-made page and rebuilt in the background at most every 120s
// (only when someone visits). Results data is cached separately in lib/, so this
// doesn't add any CricketData requests.
export const revalidate = 120;

export default async function ResultsPage() {
  const { data, demo, error } = await getRecentResults(14);
  return (
    <>
      <PageHeader title="Results" subtitle="Last 14 days" demo={demo} />
      {error && <ErrorNote message={error} />}
      <MatchList matches={data} emptyText="No results in the last 14 days." />
    </>
  );
}
