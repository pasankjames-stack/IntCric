import { getUpcomingMatches } from "@/lib/cricket";
import PageHeader from "@/components/PageHeader";
import MatchList from "@/components/MatchList";
import ErrorNote from "@/components/ErrorNote";

// Served as a ready-made page and rebuilt in the background at most every 120s
// (only when someone visits). Fixtures data is cached separately in lib/, so this
// doesn't add any CricketData requests.
export const revalidate = 120;

export default async function FixturesPage() {
  const { data, demo, error } = await getUpcomingMatches(120);
  return (
    <>
      <PageHeader title="Fixtures" subtitle="Next 4 months · NZ time" demo={demo} />
      {error && <ErrorNote message={error} />}
      <MatchList matches={data} groupByDay emptyText="No fixtures in the next 4 months." />
    </>
  );
}
