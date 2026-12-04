// Small text helpers for match cards. Pure functions, safe to use in the browser.
import type { Match } from "./types";

// "Basin Reserve, Wellington" -> "Basin Reserve"
export function groundName(venue?: string): string | undefined {
  return venue?.split(",")[0].trim() || undefined;
}

// Day of a Test or first-class match: from the status ("Day 2: ...") or, failing that,
// counted from the start date.
export function dayNumber(match: Match): number | undefined {
  const fromStatus = match.status.match(/\bday\s*(\d+)/i)?.[1];
  if (fromStatus) return Number(fromStatus);
  if (match.format === "ODI" || match.state !== "live") return undefined;
  const days = Math.floor((Date.now() - Date.parse(match.startTime)) / 86_400_000) + 1;
  return days >= 1 && days <= 5 ? days : undefined;
}

// What the badge in the corner says instead of LIVE during a break.
export function breakLabel(status: string): string | undefined {
  if (/\bstumps\b/i.test(status)) return "Stumps";
  if (/innings break/i.test(status)) return "Innings break";
  if (/\blunch\b/i.test(status)) return "Lunch";
  if (/\btea\b/i.test(status)) return "Tea";
  return undefined;
}

const SITUATION = /\b(lead|trail|need|require|won|win|level|draw|tied)\b/i;

// The line under the scores: session plus the state of the game, e.g.
// "Stumps · New Zealand lead by 129 runs" or "Pakistan need 120 runs in 120 balls".
export function situationLine(match: Match): string | undefined {
  const text = match.status
    .replace(/^\s*day\s*\d+\s*[:\-–]\s*/i, "") // "Day 2: " is shown on the top line
    .split(/\s+[-–]\s+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" · ");
  if (SITUATION.test(text) || !match.situation) return text || match.situation;
  return text ? `${text} · ${match.situation}` : match.situation;
}

// "New Zealand vs India, 2nd Test, India tour of New Zealand" -> "2nd Test".
// Also "Only Test", "3rd ODI", "1st unofficial Test". undefined if there's no number.
export function matchLabel(text: string): string | undefined {
  const m = text.match(/\b(\d+(?:st|nd|rd|th)|only)\s+(unofficial\s+)?(test|odi)\b/i);
  if (!m) return undefined;
  const num = m[1].toLowerCase() === "only" ? "Only" : m[1].toLowerCase();
  return `${num} ${m[2] ? "unofficial " : ""}${m[3].toLowerCase() === "odi" ? "ODI" : "Test"}`;
}
