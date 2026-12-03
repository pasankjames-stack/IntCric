// News hub: pulls public cricket RSS/Atom feeds on the server and keeps
// stories about the Test nations in a Test/ODI/first-class context.
// We only show the headline, a short summary and a link to the original article.
import "server-only";
import { unstable_cache } from "next/cache";
import { after } from "next/server";
import { XMLParser } from "fast-xml-parser";
import type { NewsItem, Result } from "./types";
import { TEST_NATIONS, type Team } from "./teams";

const NEWS_CACHE = 30 * 60; // 30 minutes

// Add or remove feeds here.
export const FEEDS: { source: string; url: string }[] = [
  { source: "ESPNcricinfo", url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml" },
  { source: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/cricket/rss.xml" },
  { source: "The Guardian", url: "https://www.theguardian.com/sport/cricket/rss" },
];

// Stories mentioning these are dropped (T20 leagues and women's cricket).
const EXCLUDE =
  /\b(t20|t20i|t20s|twenty20|ipl|big bash|bbl|psl|cpl|sa20|ilt20|the hundred|blast|mlc|lpl|bpl|wpl|super smash|women|women's|wbbl)\b/i;

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

function text(x: unknown): string {
  if (typeof x === "string") return x;
  if (x && typeof x === "object" && "#text" in x) return String((x as Record<string, unknown>)["#text"]);
  return "";
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function teamsMentioned(s: string): string[] {
  const words = (t: Team) => [t.name, ...t.aliases];
  return TEST_NATIONS.filter((t) =>
    words(t).some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(s)),
  ).map((t) => t.name);
}

// Feeds put the story's photo in different places. Take the widest one we can find.
function imageFor(it: Record<string, unknown>): string | undefined {
  const list = (x: unknown): Record<string, unknown>[] =>
    (Array.isArray(x) ? x : x ? [x] : []).filter((v): v is Record<string, unknown> => typeof v === "object" && v !== null);
  const candidates: { url: string; width: number }[] = [];
  for (const m of [...list(it["media:content"]), ...list(it["media:thumbnail"])]) {
    const isImage = !m["@_type"] || String(m["@_type"]).startsWith("image") || m["@_medium"] === "image";
    if (m["@_url"] && isImage) candidates.push({ url: String(m["@_url"]), width: Number(m["@_width"]) || 0 });
  }
  for (const e of list(it.enclosure)) {
    if (e["@_url"] && String(e["@_type"] ?? "").startsWith("image")) candidates.push({ url: String(e["@_url"]), width: 0 });
  }
  if (typeof it.coverImages === "string") candidates.push({ url: it.coverImages, width: 0 });
  const html = text(it.description ?? it.summary ?? it["content:encoded"]);
  const inline = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
  if (inline) candidates.push({ url: inline, width: 0 });
  const best = candidates.filter((c) => c.url.startsWith("https://")).sort((a, b) => b.width - a.width)[0];
  return best?.url.replace(/&amp;/g, "&");
}

async function fetchFeed(feed: { source: string; url: string }): Promise<NewsItem[]> {
  const res = await fetch(feed.url, {
    cache: "no-store",
    headers: { "User-Agent": "IntCric/1.0 (cricket news reader)" },
  });
  if (!res.ok) throw new Error(`${feed.source}: ${res.status}`);
  const xml = parser.parse(await res.text());

  // RSS 2.0 uses rss.channel.item; Atom uses feed.entry.
  const rawItems = xml?.rss?.channel?.item ?? xml?.feed?.entry ?? [];
  const items: Record<string, unknown>[] = Array.isArray(rawItems) ? rawItems : [rawItems];

  return items.map((it) => {
    const linkField = it.link as unknown;
    const link =
      typeof linkField === "string"
        ? linkField
        : Array.isArray(linkField)
          ? String((linkField[0] as Record<string, unknown>)?.["@_href"] ?? "")
          : String((linkField as Record<string, unknown>)?.["@_href"] ?? text(linkField));
    const title = stripHtml(text(it.title));
    const summary = stripHtml(text(it.description ?? it.summary)).slice(0, 220);
    const date = text(it.pubDate ?? it.published ?? it.updated);
    const published = date ? new Date(date) : new Date();
    return {
      title,
      link,
      source: feed.source,
      published: (isNaN(published.getTime()) ? new Date() : published).toISOString(),
      summary: summary || undefined,
      image: imageFor(it),
      teams: teamsMentioned(`${title} ${summary}`),
    };
  });
}

async function fetchAllNews(): Promise<NewsItem[]> {
  const results = await Promise.allSettled(FEEDS.map(fetchFeed));
  const all = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (all.length === 0) throw new Error("No news feeds could be loaded");

  const seen = new Set<string>();
  return all
    .filter((n) => n.title && n.link)
    .filter((n) => n.teams.length > 0)
    .filter((n) => !EXCLUDE.test(`${n.title} ${n.summary ?? ""}`))
    .filter((n) => {
      const key = n.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.published.localeCompare(a.published));
}

const cachedNews = unstable_cache(fetchAllNews, ["news"], { revalidate: NEWS_CACHE });

function mockNews(): NewsItem[] {
  const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  return [
    { title: "Williamson century puts New Zealand in control at the Basin", link: "https://example.com/1", source: "Demo", published: ago(2), summary: "Kane Williamson's 33rd Test hundred gave New Zealand the upper hand against Sri Lanka on day two.", teams: ["New Zealand", "Sri Lanka"] },
    { title: "Sri Lanka name unchanged squad for second Test", link: "https://example.com/2", source: "Demo", published: ago(9), summary: "Selectors keep faith with the XI that drew in Christchurch.", teams: ["Sri Lanka"] },
    { title: "England confirm Test squad to face India", link: "https://example.com/3", source: "Demo", published: ago(20), summary: "Uncapped seamer included for the opening Test of the summer.", teams: ["England", "India"] },
    { title: "Pakistan chase down 288 in Durban ODI thriller", link: "https://example.com/4", source: "Demo", published: ago(30), teams: ["Pakistan", "South Africa"] },
    { title: "Zimbabwe seal ODI series win in Bangladesh", link: "https://example.com/5", source: "Demo", published: ago(50), teams: ["Zimbabwe", "Bangladesh"] },
  ];
}

// The share image an article page declares (og:image / twitter:image). Used when the feed
// itself has no photo. Short timeout so the page never waits long.
async function articleImageLookup(link: string): Promise<{ status: number | string; image: string | null }> {
  try {
    const res = await fetch(link, {
      cache: "no-store",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; IntCric/1.0; cricket news reader)" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { status: res.status, image: null };
    const html = (await res.text()).slice(0, 200_000); // the <head> is near the top
    const meta = (name: string) =>
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i"))?.[1] ??
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, "i"))?.[1];
    const url = (meta("og:image") ?? meta("twitter:image") ?? "").replace(/&amp;/g, "&");
    return { status: res.status, image: url.startsWith("https://") ? url : null };
  } catch (e) {
    return { status: e instanceof Error ? e.name : "error", image: null };
  }
}

// Photos found on article pages are kept for a day; "no photo" is remembered for an
// hour, so a temporary failure doesn't stick. Lookups run in the background after the
// page has been sent (next/server's after()), so they never slow a page down: the first
// visit shows what's already known, later visits get the photo.

// Write-once store in the server cache: pass a value to save it, omit it to read.
async function writeOnce<T>(key: string[], ttl: number, value?: T): Promise<T | undefined> {
  try {
    return await unstable_cache(
      async () => {
        if (value === undefined) throw new Error("not stored");
        return value;
      },
      key,
      { revalidate: ttl },
    )();
  } catch {
    return undefined;
  }
}

const hourKey = () => String(Math.floor(Date.now() / 3_600_000));
const foundImage = (link: string, url?: string) => writeOnce(["article-image", link], 24 * 60 * 60, url);
const noImage = (link: string, mark?: true) => writeOnce(["article-image-none", link, hourKey()], 60 * 60, mark);

// url = photo known; null = known to have none (for now); undefined = not looked up yet.
async function knownArticleImage(link: string): Promise<string | null | undefined> {
  const [url, none] = await Promise.all([foundImage(link), noImage(link)]);
  return url ?? (none ? null : undefined);
}

const IS_BUILD = process.env.NEXT_PHASE === "phase-production-build";

function lookUpImageLater(link: string) {
  if (IS_BUILD) return;
  try {
    after(async () => {
      const { image } = await articleImageLookup(link);
      if (image) await foundImage(link, image);
      else await noImage(link, true);
    });
  } catch {
    // Not inside a request (e.g. a script): skip.
  }
}

// Only prefer an older story with a photo if it's from the last day.
const PHOTO_FALLBACK_HOURS = 24;

// The headlines for the front page: the newest stories, preferring ones with a photo.
// 1. Stories without a photo in their feed use one from their article page if we've
//    already found it; otherwise it's looked up in the background for next time.
// 2. Pick the newest `count` stories from the last day that have a photo.
// 3. If there aren't enough, fill up with the newest stories without one.
// Shown newest first.
export async function getTopHeadlines(count = 3): Promise<NewsItem[]> {
  const { data, demo } = await getNews();
  if (demo) return data.slice(0, count);
  const candidates = await Promise.all(
    data.slice(0, count + 2).map(async (n) => {
      if (n.image) return n;
      const known = await knownArticleImage(n.link);
      if (known === undefined) lookUpImageLater(n.link);
      return known ? { ...n, image: known } : n;
    }),
  );
  const pool = [...candidates, ...data.slice(count + 2)];
  const cutoff = Date.now() - PHOTO_FALLBACK_HOURS * 3_600_000;
  const withPhoto = pool.filter((n) => n.image && Date.parse(n.published) >= cutoff).slice(0, count);
  const fill = pool.filter((n) => !withPhoto.includes(n)).slice(0, count - withPhoto.length);
  return [...withPhoto, ...fill].sort((a, b) => b.published.localeCompare(a.published));
}

// For /api/debug: what each feed's first story looks like, to see where photos are,
// and what happened when we tried the top headline's article page.
export async function getNewsDebug() {
  const { data } = await getNews();
  const top = data[0];
  const topHeadline = top
    ? { title: top.title, link: top.link, imageFromFeed: top.image ?? null, articlePage: top.image ? "not needed" : await articleImageLookup(top.link) }
    : null;
  const feeds = await Promise.all(
    FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, { cache: "no-store", headers: { "User-Agent": "IntCric/1.0 (cricket news reader)" } });
        const xml = parser.parse(await res.text());
        const raw = xml?.rss?.channel?.item ?? xml?.feed?.entry ?? [];
        const first = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | undefined;
        return {
          source: feed.source,
          status: res.status,
          firstItemFields: first ? Object.keys(first) : [],
          imageFoundInFeed: first ? (imageFor(first) ?? null) : null,
          firstItemSample: first ? JSON.stringify(first).slice(0, 1500) : null,
        };
      } catch (e) {
        return { source: feed.source, error: String(e) };
      }
    }),
  );
  return { topHeadline, feeds };
}

export async function getNews(team?: string): Promise<Result<NewsItem[]>> {
  const pick = (all: NewsItem[]) => (team ? all.filter((n) => n.teams.includes(team)) : all).slice(0, 60);
  try {
    // News feeds don't need an API key, so we always try the real feeds first.
    return { data: pick(await cachedNews()), demo: false };
  } catch (e) {
    // Without an API key we're in demo mode anyway, so show demo headlines.
    if (!process.env.CRICKET_API_KEY?.trim()) return { data: pick(mockNews()), demo: true };
    return { data: [], demo: false, error: e instanceof Error ? e.message : "Could not load news" };
  }
}
