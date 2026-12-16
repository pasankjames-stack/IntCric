// GET /api/debug?q=india
// Lists every ESPN match found and whether the app kept or dropped it (and why).
// /api/debug?news=1 shows the news feeds instead.
import { NextResponse } from "next/server";
import { getScopeDebug } from "@/lib/matches";
import { getNewsDebug } from "@/lib/news";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("news")) {
    return NextResponse.json(await getNewsDebug(), { headers: { "Cache-Control": "no-store" } });
  }
  const q = params.get("q")?.toLowerCase();
  const all = await getScopeDebug();
  const rows = q ? all.filter((r) => `${r.teams.join(" ")} ${r.id} ${r.classCard} ${r.description}`.toLowerCase().includes(q)) : all;
  return NextResponse.json({ count: rows.length, rows }, { headers: { "Cache-Control": "no-store" } });
}
