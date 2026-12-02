import { getRecentResults } from "@/lib/cricket";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import ErrorNote from "@/components/ErrorNote";

export const dynamic = "force-dynamic";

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
