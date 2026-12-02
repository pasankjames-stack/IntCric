// GET /api/news?team=New%20Zealand
import { NextResponse } from "next/server";
import { getNews } from "@/lib/news";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const team = new URL(request.url).searchParams.get("team") || undefined;
  return NextResponse.json(await getNews(team));
}
