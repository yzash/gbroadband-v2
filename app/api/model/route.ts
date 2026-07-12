import { NextResponse } from "next/server";
import { currentModel, metaValue } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  const rankDiffRaw = metaValue("rank_diff");
  const rankDiff = rankDiffRaw ? JSON.parse(rankDiffRaw) : null;
  return NextResponse.json({
    model: currentModel(),
    rankDiff, // { changed, from, to } after a learn cycle, else null
  });
}
