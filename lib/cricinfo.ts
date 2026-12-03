// Links to ESPNcricinfo match pages.
//
// CricketData doesn't know ESPNcricinfo's own match numbers, so we read them from
// ESPNcricinfo's public live-scores RSS feed (current and just-finished matches),
// match entries to our matches by the two team names, and remember each number
// for 3 weeks so links keep working after a match leaves the feed.
// No CricketData requests are used.
import "server-only";
import { unstable_cache } from "next/cache";
import { XMLParser } from "fast-xml-parser";

const FEED_URL = "https://static.cricinfo.com/rss/livescores.xml";
const FEED_CACHE = 2 * 60; // seconds
const REMEMBER_FOR = 21 * 24 * 60 * 60;

export type CricinfoEntry = { id: string; teams: [string, string] };

// "New South Wales 362/8 * v Western Australia" -> ["New South Wales", "Western Australia"]
// Scores can look like "362/8 *", "240 & 120/3d *", "301".
export function teamsFromTitle(title: string): [string, string] | undefined {
  const sides = title.split(/\s+v\s+/i);
  if (sides.length !== 2) return undefined;
  const clean = (s: string) =>
    s
      .replace(/\s+[\d][\d/&\s*d]*$/i, "") // trailing scores
      .replace(/\s*\*\s*$/, "")
      .trim();
  const [a, b] = sides.map(clean);
  return a && b ? [a, b] : undefined;
}

async function fetchFeed(): Promise<CricinfoEntry[]> {
  const res = await fetch(FEED_URL, {
    cache: "no-store",
    headers: { "User-Agent": "Mozilla/5.0 (compatible; IntCric/1.0)" },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`Cricinfo feed ${res.status}`);
  const xml = new XMLParser().parse(await res.text());
  const raw = xml?.rss?.channel?.item ?? [];
  const items: Record<string, unknown>[] = Array.isArray(raw) ? raw : [raw];
  return items.flatMap((it) => {
    const id = String(it.guid ?? it.link ?? "").match(/match\/(\d+)/)?.[1];
    const teams = teamsFromTitle(String(it.title ?? ""));
    return id && teams ? [{ id, teams }] : [];
  });
}

const cachedFeed = unstable_cache(fetchFeed, ["cricinfo-livescores"], { revalidate: FEED_CACHE });

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const sameTeam = (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  return x === y || (x.length > 3 && y.length > 3 && (x.includes(y) || y.includes(x)));
};

export function findEntry(entries: CricinfoEntry[], teams: string[]): CricinfoEntry | undefined {
  if (teams.length < 2) return undefined;
  return entries.find(
    (e) =>
      (sameTeam(e.teams[0], teams[0]) && sameTeam(e.teams[1], teams[1])) ||
      (sameTeam(e.teams[0], teams[1]) && sameTeam(e.teams[1], teams[0])),
  );
}

// Write-once store in the server cache: pass an id to save it, omit it to read.
async function rememberedId(matchId: string, cricinfoId?: string): Promise<string | undefined> {
  try {
    return await unstable_cache(
      async () => {
        if (!cricinfoId) throw new Error("not stored");
        return cricinfoId;
      },
      ["cricinfo-id", matchId],
      { revalidate: REMEMBER_FOR },
    )();
  } catch {
    return undefined;
  }
}

export function cricinfoMatchUrl(cricinfoId: string): string {
  return `https://www.espncricinfo.com/ci/engine/match/${cricinfoId}.html`;
}

// The ESPNcricinfo page for one of our matches, or undefined if we can't find it.
export async function cricinfoLinkFor(matchId: string, teams: string[]): Promise<string | undefined> {
  const saved = await rememberedId(matchId);
  if (saved) return cricinfoMatchUrl(saved);
  try {
    const entry = findEntry(await cachedFeed(), teams);
    if (!entry) return undefined;
    await rememberedId(matchId, entry.id);
    return cricinfoMatchUrl(entry.id);
  } catch {
    return undefined; // feed unreachable: fall back to the general page
  }
}
