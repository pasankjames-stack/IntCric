// Which ESPN events the app shows. Pure; tested in scope.test.ts.
import type { Format } from "./types";
import type { EspnEvent } from "./espnMatch";
import { FIRST_CLASS_COMPETITIONS } from "./competitions";
import { findTestNation, isWomens } from "./teams";

// ESPN country codes of the four first-class countries ("www" means unknown).
export const FIRST_CLASS_COUNTRY_CODES: string[] = ["AU", "LK", "NZ", "GB", "EN"];

const FOUR = ["England", "Australia", "New Zealand", "Sri Lanka"];

// One of the four national sides, its "A" side, or England Lions.
function isFourSide(name: string): boolean {
  if (/^england lions$/i.test(name.trim())) return true;
  const base = name.trim().replace(/\s+A$/, "");
  const nation = findTestNation(base);
  return nation !== undefined && FOUR.includes(nation.name);
}

export function scopeOf(ev: EspnEvent): { format: Format } | { dropped: string } {
  if (/women/i.test(ev.classCard) || ev.teams.some(isWomens)) return { dropped: "women's" };
  if (ev.classCard === "Test" || ev.internationalClassId === "1") return { format: "Test" };
  if (ev.classCard === "ODI") {
    return ev.teams.some((t) => findTestNation(t)) ? { format: "ODI" } : { dropped: "ODI without a Test nation" };
  }
  if (ev.classCard === "First-class") {
    const ok =
      (ev.countries ?? []).some((c) => FIRST_CLASS_COUNTRY_CODES.includes(c)) ||
      FIRST_CLASS_COMPETITIONS.some((c) => c.match.test(ev.description) || c.match.test(ev.league ?? "")) ||
      ev.teams.some(isFourSide);
    return ok ? { format: "First-class" } : { dropped: "first-class outside the four countries" };
  }
  return { dropped: "not Test/ODI/first-class" };
}
