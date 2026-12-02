// GET /api/match/:id -> full scorecard
import { NextResponse } from "next/server";
import { getScorecard } from "@/lib/cricket";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getScorecard(id);
  return NextResponse.json(result, { status: result.data || result.error ? 200 : 404 });
}
