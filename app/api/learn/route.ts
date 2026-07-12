import { NextResponse } from "next/server";
import { getLearnData } from "@/lib/learn";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getLearnData());
}
