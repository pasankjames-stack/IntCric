import { getRecentResults } from "@/lib/matches";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import ErrorNote from "@/components/ErrorNote";

// Built ahead and rebuilt in the background at most every 5 minutes.
export const revalidate = 300;

export default async function ResultsPage() {
  const { data, error } = await getRecentResults(14);
  return (
    <>
      <PageHeader title="Results" subtitle="Last 14 days" />
      {error && <ErrorNote message={error} />}
      <MatchList matches={data} emptyText="No results in the last 14 days." />
    </>
  );
}
