import { getUpcomingMatches } from "@/lib/matches";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import ErrorNote from "@/components/ErrorNote";

// Built ahead and rebuilt in the background at most every 5 minutes.
export const revalidate = 300;

export default async function FixturesPage() {
  const { data, error } = await getUpcomingMatches(120);
  return (
    <>
      <PageHeader title="Fixtures" subtitle="Next 4 months · NZ time" />
      {error && <ErrorNote message={error} />}
      <MatchList matches={data} groupByDay emptyText="No fixtures in the next 4 months." />
    </>
  );
}
