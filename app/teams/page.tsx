import { TEST_NATIONS } from "@/lib/teams";
import PageHeader from "@/components/PageHeader";
import TeamListItem from "@/components/TeamListItem";

export default function TeamsPage() {
  return (
    <>
      <PageHeader title="Teams" subtitle="Tap ★ to pin a team to the top everywhere" />
      <ul className="space-y-2">
        {TEST_NATIONS.map((t) => (
          <TeamListItem key={t.slug} team={t} />
        ))}
      </ul>
      <p className="mt-6 text-center text-xs text-neutral-500">Favourites are saved on this device.</p>
    </>
  );
}
