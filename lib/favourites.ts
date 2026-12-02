// Favourite teams are stored in the browser (localStorage).
// Change DEFAULT_FAVOURITES to change what a new phone starts with.

export const DEFAULT_FAVOURITES = ["New Zealand", "Sri Lanka"];

const KEY = "intcric:favourites";
export const FAVOURITES_EVENT = "intcric:favourites-changed";

export function loadFavourites(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string");
    }
  } catch {
    // Private mode or storage blocked: use the defaults.
  }
  return DEFAULT_FAVOURITES;
}

export function saveFavourites(teams: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(teams));
  } catch {
    // Ignore: favourites just won't persist.
  }
  window.dispatchEvent(new Event(FAVOURITES_EVENT));
}
