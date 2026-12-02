// The 12 men's Test-playing nations.
// `aliases` are other names the data provider or news sites might use.

export type Team = {
  name: string;
  slug: string;
  short: string;
  flag: string;
  aliases: string[];
};

export const TEST_NATIONS: Team[] = [
  { name: "New Zealand", slug: "new-zealand", short: "NZ", flag: "🇳🇿", aliases: ["Black Caps", "BLACKCAPS"] },
  { name: "Sri Lanka", slug: "sri-lanka", short: "SL", flag: "🇱🇰", aliases: [] },
  { name: "Australia", slug: "australia", short: "AUS", flag: "🇦🇺", aliases: [] },
  { name: "England", slug: "england", short: "ENG", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", aliases: [] },
  { name: "India", slug: "india", short: "IND", flag: "🇮🇳", aliases: [] },
  { name: "South Africa", slug: "south-africa", short: "SA", flag: "🇿🇦", aliases: ["Proteas"] },
  { name: "Pakistan", slug: "pakistan", short: "PAK", flag: "🇵🇰", aliases: [] },
  { name: "West Indies", slug: "west-indies", short: "WI", flag: "🌴", aliases: ["Windies"] },
  { name: "Bangladesh", slug: "bangladesh", short: "BAN", flag: "🇧🇩", aliases: [] },
  { name: "Zimbabwe", slug: "zimbabwe", short: "ZIM", flag: "🇿🇼", aliases: [] },
  { name: "Afghanistan", slug: "afghanistan", short: "AFG", flag: "🇦🇫", aliases: [] },
  { name: "Ireland", slug: "ireland", short: "IRE", flag: "🇮🇪", aliases: [] },
];

// Strip things like " [NZ]" that some feeds add after a team name.
export function cleanTeamName(name: string): string {
  return name.replace(/\s*\[.*?\]\s*$/, "").trim();
}

// The senior men's national side only. "India A", "India Women" and "India U19" don't count.
export function findTestNation(name: string): Team | undefined {
  const n = cleanTeamName(name).toLowerCase();
  return TEST_NATIONS.find(
    (t) => t.name.toLowerCase() === n || t.aliases.some((a) => a.toLowerCase() === n),
  );
}

export function isTestNation(name: string): boolean {
  return findTestNation(name) !== undefined;
}

export function teamBySlug(slug: string): Team | undefined {
  return TEST_NATIONS.find((t) => t.slug === slug);
}

export function isWomens(text: string): boolean {
  return /\bwomen\b|\bwomen's\b|\bwmn\b/i.test(text);
}
