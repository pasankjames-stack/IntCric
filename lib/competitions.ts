// Men's domestic first-class competitions in the Test-playing nations.
// A match counts as first-class if its series name matches one of these.
// To add a competition, add a word or phrase that appears in its series name.

export const FIRST_CLASS_COMPETITIONS: { country: string; match: RegExp }[] = [
  { country: "Australia", match: /sheffield shield/i },
  { country: "England", match: /county championship/i },
  { country: "New Zealand", match: /plunket shield/i },
  { country: "India", match: /ranji trophy|duleep trophy|irani (cup|trophy)/i },
  { country: "Pakistan", match: /quaid-?e-?azam trophy|president'?s trophy/i },
  { country: "South Africa", match: /(4|four)-?day (domestic )?series|csa (4|four)-?day|first-class series/i },
  { country: "Sri Lanka", match: /major (league|clubs).*(tier a|first[- ]class|3[- ]day|4[- ]day)|national super league 4/i },
  { country: "Bangladesh", match: /national cricket league|bangladesh cricket league|\bncl\b/i },
  { country: "West Indies", match: /west indies championship|regional 4-?day|4-?day championship/i },
  { country: "Zimbabwe", match: /logan cup/i },
  { country: "Afghanistan", match: /ahmad shah abdali/i },
  { country: "Ireland", match: /inter-?provincial championship/i },
];

// Touring "A" sides and warm-ups also count when the match is multi-day.
const TOUR_MATCH = /\b(a|lions|xi)\b.*\b(tour|unofficial test|four-?day|4-?day)\b|\bunofficial test\b|tour match/i;

// True for touring A-team / Lions series, which mix first-class and one-day games.
export function isTourSeries(series: string): boolean {
  return TOUR_MATCH.test(series) && !FIRST_CLASS_COMPETITIONS.some((c) => c.match.test(series));
}

export function isFirstClassSeries(series: string): boolean {
  return FIRST_CLASS_COMPETITIONS.some((c) => c.match.test(series)) || TOUR_MATCH.test(series);
}
