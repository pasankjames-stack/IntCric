// GET /api/matches?view=live|upcoming|results|all
import { NextResponse } from "next/server";
import { getLiveMatches, getMatches, getRecentResults, getUpcomingMatches } from "@/lib/cricket";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const view = new URL(request.url).searchParams.get("view") || "all";
  const result =
    view === "live"
      ? await getLiveMatches()
      : view === "upcoming"
        ? await getUpcomingMatches()
        : view === "results"
          ? await getRecentResults()
          : await getMatches();
  return NextResponse.json(result);
}
