import { NextResponse } from "next/server";
import { getAudit } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ entries: getAudit() });
}
