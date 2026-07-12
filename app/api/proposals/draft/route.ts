import { NextRequest, NextResponse } from "next/server";
import {
  draftProposalForLine,
  draftProposalForCabinet,
  draftProposalForZone,
} from "@/lib/proposals";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  let draft = null;
  if (body.lineId) draft = draftProposalForLine(Number(body.lineId));
  else if (body.cabinetId) draft = draftProposalForCabinet(Number(body.cabinetId));
  else if (body.zoneId) draft = draftProposalForZone(Number(body.zoneId));
  if (!draft)
    return NextResponse.json({ error: "could not draft" }, { status: 400 });
  return NextResponse.json(draft);
}
