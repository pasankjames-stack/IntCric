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
