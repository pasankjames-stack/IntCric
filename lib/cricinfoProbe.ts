// Diagnostics only (/api/debug?cricinfo=1): checks, from the deployed app, which public
// sources can tell us ESPNcricinfo's own match numbers, so the "Full scorecard" button can
// link straight to the right page. Costs no CricketData requests.
import "server-only";

const SOURCES: { name: string; url: string }[] = [
  { name: "Cricinfo live-scores RSS", url: "https://static.cricinfo.com/rss/livescores.xml" },
  { name: "Cricinfo live-scores RSS (http)", url: "http://static.cricinfo.com/rss/livescores.xml" },
  { name: "Cricinfo site data (current matches)", url: "https://hs-consumer-api.espncricinfo.com/v1/pages/matches/current?lang=en&latest=true" },
  { name: "ESPN cricket scorepanel", url: "https://site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel" },
];

export async function probeCricinfoSources() {
  return Promise.all(
    SOURCES.map(async (source) => {
      const started = Date.now();
      try {
        const res = await fetch(source.url, {
          cache: "no-store",
          headers: { "User-Agent": "Mozilla/5.0 (compatible; IntCric/1.0)", Accept: "*/*" },
          signal: AbortSignal.timeout(6000),
        });
        const body = await res.text();
        // Anything that looks like an ESPNcricinfo match number.
        const matchIds = [
          ...new Set(
            [...body.matchAll(/match\/(\d{6,8})|"objectId"\s*:\s*(\d{6,8})|[a-z0-9-]+-(\d{6,8})\/(?:live-cricket-score|full-scorecard)/g)].map(
              (m) => m[1] ?? m[2] ?? m[3],
            ),
          ),
        ];
        return {
          source: source.name,
          url: source.url,
          status: res.status,
          contentType: res.headers.get("content-type"),
          bytes: body.length,
          ms: Date.now() - started,
          matchIdsFound: matchIds.length,
          sampleMatchIds: matchIds.slice(0, 10),
          sample: body.slice(0, 1200),
        };
      } catch (e) {
        return { source: source.name, url: source.url, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e), ms: Date.now() - started };
      }
    }),
  );
}

// /api/debug?cricinfo=2: for a few matches in ESPNcricinfo's live-scores feed, show where
// the old-style match address leads, and what ESPN's scorepanel holds for the same match
// (looking for the series number / full ESPNcricinfo link).
export async function probeCricinfoLinks() {
  const rss = await fetch("https://static.cricinfo.com/rss/livescores.xml", { cache: "no-store" }).then((r) => r.text());
  const ids = [...new Set([...rss.matchAll(/match\/(\d{6,8})\.html/g)].map((m) => m[1]))].slice(0, 3);
  const titles = [...rss.matchAll(/<title>([^<]+)<\/title>/g)].map((m) => m[1]).slice(1, 4);

  const panelText = await fetch("https://site.web.api.espn.com/apis/site/v2/sports/cricket/scorepanel", { cache: "no-store" })
    .then((r) => r.text())
    .catch((e) => `error: ${e}`);

  const ua = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" };
  return Promise.all(
    ids.map(async (id, i) => {
      // 1. Old-style address: follow redirects one step at a time.
      const hops: { url: string; status?: number; location?: string | null; error?: string }[] = [];
      let url = `https://www.espncricinfo.com/ci/engine/match/${id}.html`;
      for (let n = 0; n < 5 && url; n++) {
        try {
          const res = await fetch(url, { redirect: "manual", cache: "no-store", headers: ua, signal: AbortSignal.timeout(5000) });
          const location = res.headers.get("location");
          hops.push({ url, status: res.status, location });
          url = location ? new URL(location, url).toString() : "";
        } catch (e) {
          hops.push({ url, error: String(e) });
          url = "";
        }
      }
      // 2. Where this match number appears in ESPN's scorepanel, with surrounding text.
      const at = panelText.indexOf(`"${id}"`);
      const panelSnippet = at >= 0 ? panelText.slice(Math.max(0, at - 600), at + 1400) : null;
      const linksNearby = at >= 0 ? [...panelText.slice(Math.max(0, at - 3000), at + 6000).matchAll(/https?:\/\/[^"]*(?:espncricinfo|espn\.com)[^"]*/g)].map((m) => m[0]).slice(0, 8) : [];
      return { cricinfoId: id, rssTitle: titles[i] ?? null, oldAddress: hops, foundInEspnPanel: at >= 0, linksNearby, panelSnippet };
    }),
  );
}
