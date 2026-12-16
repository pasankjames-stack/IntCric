// Men's domestic first-class competitions in the four first-class countries (Australia, England, New Zealand, Sri Lanka).
// A match counts as first-class if its series name matches one of these.
// To add a competition, add a word or phrase that appears in its series name.

export const FIRST_CLASS_COMPETITIONS: { country: string; match: RegExp }[] = [
  { country: "Australia", match: /sheffield shield/i },
  { country: "England", match: /county championship/i },
  { country: "New Zealand", match: /plunket shield/i },
  { country: "Sri Lanka", match: /major (league|clubs).*(tier a|first[- ]class|3[- ]day|4[- ]day)|national super league 4/i },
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
