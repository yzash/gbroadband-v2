import { NextRequest, NextResponse } from "next/server";
import { getWindowThreshold, setWindowThreshold } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ threshold: getWindowThreshold() });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const hrs = Number(body.threshold);
  if (!Number.isFinite(hrs) || hrs < 1 || hrs > 24) {
    return NextResponse.json(
      { ok: false, error: "threshold must be 1–24 hrs" },
      { status: 400 },
    );
  }
  setWindowThreshold(hrs);
  return NextResponse.json({ ok: true, threshold: hrs });
}
