// Which ESPN events the app shows. Pure; tested in scope.test.ts.
import type { Format } from "./types";
import type { EspnEvent } from "./espnMatch";
import { FIRST_CLASS_COMPETITIONS } from "./competitions";
import { findTestNation, isWomens } from "./teams";

// ESPN country codes of the eight first-class countries ("www" means unknown).
export const FIRST_CLASS_COUNTRY_CODES: string[] = ["AU", "IN", "LK", "NZ", "PK", "ZA", "GB", "EN", "WI"];

const EIGHT = ["England", "Australia", "New Zealand", "Sri Lanka", "South Africa", "West Indies", "India", "Pakistan"];

// An eight-nation side, its "A" side, or England Lions.
function isEightSide(name: string): boolean {
  if (/^england lions$/i.test(name.trim())) return true;
  const base = name.trim().replace(/\s+A$/, "");
  const nation = findTestNation(base);
  return nation !== undefined && EIGHT.includes(nation.name);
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
      ev.teams.some(isEightSide);
    return ok ? { format: "First-class" } : { dropped: "first-class outside the eight countries" };
  }
  return { dropped: "not Test/ODI/first-class" };
}
