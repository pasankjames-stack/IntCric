// GET /api/debug?q=india
// Lists every match the data provider sent and whether the app kept or dropped it.
// Uses the cached data, so it costs at most a couple of API requests. Never shows the API key.
import { NextResponse } from "next/server";
import { getDebugInfo, getLiveMatches, getRecentResults } from "@/lib/cricket";
import { espnMatchDebug } from "@/lib/espn";
import { getNewsDebug } from "@/lib/news";
import { probeCricinfoLinks, probeCricinfoSources, probeEspnCheck, probeEspnFixture, probeEspnScorecards } from "@/lib/cricinfoProbe";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  // /api/debug?news=1 shows the news feeds instead (no CricketData requests).
  if (params.get("news")) {
    return NextResponse.json(await getNewsDebug(), { headers: { "Cache-Control": "no-store" } });
  }
  // /api/debug?cricinfo=1 checks which sources give ESPNcricinfo match numbers.
  // /api/debug?espn=1 checks whether ESPN's match data includes full scorecards.
  // /api/debug?espn=match: which ESPN event each live/recent match is matched to, and why not others.
  if (params.get("espn") === "match") {
    try {
      const [live, results] = await Promise.all([getLiveMatches(), getRecentResults(3)]);
      const matches = [...live.data, ...results.data];
      return NextResponse.json({ matches: await espnMatchDebug(matches) }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      return NextResponse.json({ error: String(e) }, { headers: { "Cache-Control": "no-store" } });
    }
  }
  // /api/debug?espn=check: bowling rows on live data, and ESPN matches by date.
  if (params.get("espn") === "check") {
    return NextResponse.json(await probeEspnCheck(), { headers: { "Cache-Control": "no-store" } });
  }
  // /api/debug?espn=fixture: a cut-down real ESPN match summary (test fixture).
  if (params.get("espn") === "fixture") {
    return NextResponse.json(await probeEspnFixture(), { headers: { "Cache-Control": "no-store" } });
  }
  if (params.get("espn")) {
    return NextResponse.json(await probeEspnScorecards(), { headers: { "Cache-Control": "no-store" } });
  }
  // /api/debug?cricinfo=2 checks where ESPNcricinfo match links actually lead.
  if (params.get("cricinfo") === "2") {
    return NextResponse.json({ matches: await probeCricinfoLinks() }, { headers: { "Cache-Control": "no-store" } });
  }
  if (params.get("cricinfo")) {
    return NextResponse.json({ sources: await probeCricinfoSources() }, { headers: { "Cache-Control": "no-store" } });
  }
  const q = params.get("q")?.toLowerCase();
  const info = await getDebugInfo();
  const rows = q ? info.rows.filter((r) => `${r.name} ${r.id}`.toLowerCase().includes(q)) : info.rows;
  const series = q ? info.series.filter((x) => x.name.toLowerCase().includes(q)) : info.series;
  return NextResponse.json(
    { error: info.error, usage: info.usage, count: rows.length, rows, seriesCount: series.length, series },
    { headers: { "Cache-Control": "no-store" } },
  );
}
