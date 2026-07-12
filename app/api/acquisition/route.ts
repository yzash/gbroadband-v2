import { NextResponse } from "next/server";
import { getAcquisitionData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getAcquisitionData());
}
