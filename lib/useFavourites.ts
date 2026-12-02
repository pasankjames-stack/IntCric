"use client";

import { useEffect, useState } from "react";
import { DEFAULT_FAVOURITES, FAVOURITES_EVENT, loadFavourites, saveFavourites } from "./favourites";

// React hook: the favourite team names, kept in sync across components.
export function useFavourites() {
  const [favourites, setFavourites] = useState<string[]>(DEFAULT_FAVOURITES);

  useEffect(() => {
    const sync = () => setFavourites(loadFavourites());
    sync();
    window.addEventListener(FAVOURITES_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(FAVOURITES_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function toggle(team: string) {
    const next = favourites.includes(team) ? favourites.filter((t) => t !== team) : [...favourites, team];
    saveFavourites(next);
  }

  return { favourites, toggle };
}
