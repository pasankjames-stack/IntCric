// Links to ESPNcricinfo match pages.
//
// CricketData doesn't know ESPNcricinfo's own match numbers, so we read them from
// ESPNcricinfo's public live-scores RSS feed and ESPN's scorepanel (current matches),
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

// ESPN's scorepanel lists current matches across all competitions, with the same
// match numbers as ESPNcricinfo. Used as a second source when the RSS feed misses one.
const PANEL_URL = "https://site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel";

type PanelEvent = { id?: string; name?: string; competitions?: { competitors?: { team?: { displayName?: string } }[] }[] };

async function fetchPanel(): Promise<CricinfoEntry[]> {
  const res = await fetch(PANEL_URL, { cache: "no-store", signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`ESPN scorepanel ${res.status}`);
  const json = (await res.json()) as { scores?: { events?: PanelEvent[] }[] };
  return (json.scores ?? []).flatMap((group) =>
    (group.events ?? []).flatMap((e) => {
      const names = (e.competitions?.[0]?.competitors ?? []).map((c) => c.team?.displayName ?? "").filter(Boolean);
      const teams = names.length === 2 ? names : (e.name ?? "").split(/\s+v\s+/i);
      return e.id && teams.length === 2 ? [{ id: String(e.id), teams: [teams[0], teams[1]] as [string, string] }] : [];
    }),
  );
}

async function fetchAllEntries(): Promise<CricinfoEntry[]> {
  const [rss, panel] = await Promise.allSettled([fetchFeed(), fetchPanel()]);
  const all = [rss, panel].flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (all.length === 0) throw new Error("No ESPNcricinfo sources could be loaded");
  return all;
}

const cachedFeed = unstable_cache(fetchAllEntries, ["cricinfo-entries"], { revalidate: FEED_CACHE });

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

// ESPNcricinfo's old-style address. It works, but redirects three times (across two
// domains) and lands on the live-score page, which doesn't open reliably on phones.
export function cricinfoMatchUrl(cricinfoId: string): string {
  return `https://www.espncricinfo.com/ci/engine/match/${cricinfoId}.html`;
}

// "/series/sheffield-shield-2026-27-1544841/nsw-vs-wa-16th-match-1544879/live-cricket-score"
// -> "https://www.espncricinfo.com/series/sheffield-shield-2026-27-1544841/nsw-vs-wa-16th-match-1544879/full-scorecard"
export function scorecardUrlFromPath(path: string, cricinfoId: string): string | undefined {
  const m = path.match(/\/series\/([a-z0-9-]+-\d+)\/([a-z0-9-]+-(\d+))(?:\/|$)/i);
  if (!m || m[3] !== cricinfoId) return undefined;
  return `https://www.espncricinfo.com/series/${m[1]}/${m[2]}/full-scorecard`;
}

// Follow the old-style address's redirects once, on the server, to find the match's real
// page, then point at its full scorecard. Saved for 3 weeks; failures aren't saved.
const resolveScorecardUrl = unstable_cache(
  async (cricinfoId: string): Promise<string> => {
    let url = cricinfoMatchUrl(cricinfoId);
    for (let hop = 0; hop < 6; hop++) {
      const res = await fetch(url, {
        redirect: "manual",
        cache: "no-store",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; IntCric/1.0)" },
        signal: AbortSignal.timeout(4000),
      });
      const location = res.headers.get("location");
      const found = scorecardUrlFromPath(new URL(location ?? url, url).pathname, cricinfoId);
      if (found) return found;
      if (!location) break;
      url = new URL(location, url).toString();
    }
    throw new Error("Couldn't find the ESPNcricinfo page");
  },
  ["cricinfo-scorecard-url"],
  { revalidate: REMEMBER_FOR },
);

// The best link we can give: the full scorecard page if we could resolve it,
// otherwise the old-style address.
async function bestLink(cricinfoId: string): Promise<string> {
  try {
    return await resolveScorecardUrl(cricinfoId);
  } catch {
    return cricinfoMatchUrl(cricinfoId);
  }
}

// The ESPNcricinfo page for one of our matches, or undefined if we can't find it.
export async function cricinfoLinkFor(matchId: string, teams: string[]): Promise<string | undefined> {
  const saved = await rememberedId(matchId);
  if (saved) return bestLink(saved);
  try {
    const entry = findEntry(await cachedFeed(), teams);
    if (!entry) return undefined;
    await rememberedId(matchId, entry.id);
    return bestLink(entry.id);
  } catch {
    return undefined; // sources unreachable: fall back to the general page
  }
}
