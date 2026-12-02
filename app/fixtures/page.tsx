import { getUpcomingMatches } from "@/lib/cricket";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import ErrorNote from "@/components/ErrorNote";

export const dynamic = "force-dynamic";

export default async function FixturesPage() {
  const { data, demo, error } = await getUpcomingMatches(7);
  return (
    <>
      <PageHeader title="Fixtures" subtitle="Next 7 days · NZ time" demo={demo} />
      {error && <ErrorNote message={error} />}
      <MatchList matches={data} groupByDay emptyText="No fixtures in the next 7 days." />
    </>
  );
}
