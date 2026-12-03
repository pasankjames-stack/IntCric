import Link from "next/link";
import type { Team } from "@/lib/teams";
import FavouriteButton from "./FavouriteButton";

export default function TeamListItem({ team }: { team: Team }) {
  return (
    <li className="flex items-center rounded-2xl border border-neutral-200 bg-neutral-50 pr-1">
      <Link href={`/teams/${team.slug}`} prefetch={false} className="flex min-h-14 flex-1 items-center gap-3 px-4 font-semibold">
        <span className="text-2xl" aria-hidden>
          {team.flag}
        </span>
        {team.name}
      </Link>
      <FavouriteButton team={team.name} />
    </li>
  );
}
