import { NextResponse } from "next/server";
import { getCareQueue } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = getCareQueue();
  return NextResponse.json(data);
}
