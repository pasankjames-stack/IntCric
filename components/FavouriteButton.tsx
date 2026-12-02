"use client";

import { useFavourites } from "@/lib/useFavourites";

export default function FavouriteButton({ team }: { team: string }) {
  const { favourites, toggle } = useFavourites();
  const on = favourites.includes(team);
  return (
    <button
      type="button"
      onClick={() => toggle(team)}
      aria-pressed={on}
      aria-label={on ? `Remove ${team} from favourites` : `Add ${team} to favourites`}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl ${
        on ? "text-amber-400" : "text-slate-600"
      }`}
    >
      {on ? "★" : "☆"}
    </button>
  );
}
