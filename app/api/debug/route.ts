// GET /api/debug?q=india
// Lists every match the data provider sent and whether the app kept or dropped it.
// Uses the cached data, so it costs at most a couple of API requests. Never shows the API key.
import { NextResponse } from "next/server";
import { getDebugInfo } from "@/lib/cricket";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.toLowerCase();
  const info = await getDebugInfo();
  const rows = q ? info.rows.filter((r) => `${r.name} ${r.id}`.toLowerCase().includes(q)) : info.rows;
  const series = q ? info.series.filter((x) => x.name.toLowerCase().includes(q)) : info.series;
  return NextResponse.json(
    { error: info.error, usage: info.usage, count: rows.length, rows, seriesCount: series.length, series },
    { headers: { "Cache-Control": "no-store" } },
  );
}
